"""Founder Context CRUD (provenance-guarded A20), Business Profile, & Capital Firewall."""

from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import desc, func, select

from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_domain_enabled
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.founder import FounderContext
from app.schemas.domain import (
    BusinessProfileResponse,
    BusinessProfileUpsertRequest,
    CapitalFirewallRequest,
    CapitalFirewallResponse,
    CapitalFirewallStatusResponse,
    FounderContextResponse,
    FounderContextUpsertRequest,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import (
    ZERO,
    check_capital_reserve_impact,
    compute_business_limit,
    quantize_inr,
)

router = APIRouter(prefix="/context", tags=["context"])

_UNCONFIRMED_STATES = frozenset({"inferred", "proposed"})


async def _upsert_context_fact_in_tx(
    session,  # type: ignore[no-untyped-def]
    *,
    founder_id: UUID,
    fact_key: str,
    fact_value: dict,
    fact_status: str,
    provenance: str,
    source_ref: str | None = None,
    business_category: str = "food",
    economic_archetype: str = "make_to_order",
    unit_label: str = "meal",
    offering_name: str | None = None,
    entry_mode: str = "start_new",
) -> FounderContext:
    existing = (
        await session.execute(
            select(FounderContext)
            .where(
                FounderContext.founder_id == founder_id,
                FounderContext.fact_key == fact_key,
                FounderContext.superseded_by.is_(None),
            )
            .order_by(desc(FounderContext.version))
            .limit(1)
        )
    ).scalar_one_or_none()

    # A20 INVARIANT: AI inference or proposed guesses can NEVER overwrite a confirmed fact
    is_unconfirmed_attempt = fact_status in _UNCONFIRMED_STATES or provenance.startswith("ai_")
    if existing is not None and existing.status == "confirmed" and is_unconfirmed_attempt:
        raise SahayakError(
            code="CONFIRMED_FACT_PROTECTED",
            message_en=(
                f"Confirmed fact '{fact_key}' cannot be overwritten by "
                f"unconfirmed '{fact_status}' inference (A20)."
            ),
            message_te=(
                f"మీరు నిర్ధారించిన '{fact_key}' వివరాలను AI అంచనా మార్చలేదు."
            ),
            status_code=status.HTTP_409_CONFLICT,
            details={
                "fact_key": fact_key,
                "existing_status": existing.status,
                "attempted_status": fact_status,
            },
        )

    next_version = (existing.version + 1) if existing is not None else 1
    new_fact = FounderContext(
        founder_id=founder_id,
        fact_key=fact_key,
        fact_value=fact_value,
        status=fact_status,
        provenance=provenance,
        source_ref=source_ref,
        business_category=business_category,
        economic_archetype=economic_archetype,
        unit_label=unit_label,
        offering_name=offering_name,
        entry_mode=entry_mode,
        version=next_version,
    )
    session.add(new_fact)
    await session.flush()

    if existing is not None:
        existing.superseded_by = new_fact.id

    session.add(
        AuditEvent(
            founder_id=founder_id,
            event_type="founder_context_upserted",
            entity_type="founder_context",
            entity_id=str(new_fact.id),
            payload_json={
                "fact_key": fact_key,
                "status": fact_status,
                "provenance": provenance,
                "business_category": business_category,
                "economic_archetype": economic_archetype,
                "version": next_version,
            },
        )
    )
    return new_fact


async def get_active_business_profile_in_tx(
    session,  # type: ignore[no-untyped-def]
    founder_id: UUID,
) -> tuple[str, str, str, str | None, str]:
    """Return `(business_category, economic_archetype, unit_label, offering_name, entry_mode)`."""
    fact = (
        await session.execute(
            select(FounderContext)
            .where(
                FounderContext.founder_id == founder_id,
                FounderContext.fact_key == "business_profile",
                FounderContext.superseded_by.is_(None),
            )
            .order_by(desc(FounderContext.version))
            .limit(1)
        )
    ).scalar_one_or_none()
    if fact is None:
        return "food", "make_to_order", "meal", None, "start_new"
    return (
        fact.business_category,
        fact.economic_archetype,
        fact.unit_label,
        fact.offering_name,
        fact.entry_mode,
    )


@router.get(
    "/business-profile",
    response_model=BusinessProfileResponse,
    summary="Return founder's active business category, archetype, unit label & entry mode",
)
async def get_business_profile(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> BusinessProfileResponse:
    async with founder_rls_transaction(founder_id) as session:
        fact = (
            await session.execute(
                select(FounderContext)
                .where(
                    FounderContext.founder_id == founder_id,
                    FounderContext.fact_key == "business_profile",
                    FounderContext.superseded_by.is_(None),
                )
                .order_by(desc(FounderContext.version))
                .limit(1)
            )
        ).scalar_one_or_none()

    if fact is None:
        pack = get_domain_pack("food")
        return BusinessProfileResponse(
            business_category=pack.business_category,
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
            offering_name=pack.localized_offering("en"),
            entry_mode="start_new",
            offer_card_type=pack.offer_card_type,
            requires_fssai=pack.requires_fssai,
            daily_hours=Decimal("4"),
            skills=["tiffins"],
            equipment=["gas_stove", "tiffin_boxes"],
            status="proposed",
            version=0,
        )

    pack = get_domain_pack(fact.business_category)
    fv = fact.fact_value
    return BusinessProfileResponse(
        business_category=pack.business_category,
        economic_archetype=pack.economic_archetype,
        unit_label=fact.unit_label or pack.unit_label,
        offering_name=fact.offering_name or pack.localized_offering("en"),
        entry_mode=fact.entry_mode,  # type: ignore[arg-type]
        offer_card_type=pack.offer_card_type,
        requires_fssai=pack.requires_fssai,
        daily_hours=Decimal(str(fv.get("daily_hours", "4"))),
        skills=list(fv.get("skills", [])),
        equipment=list(fv.get("equipment", [])),
        status=fact.status,  # type: ignore[arg-type]
        version=fact.version,
    )


@router.post(
    "/business-profile",
    status_code=status.HTTP_201_CREATED,
    response_model=BusinessProfileResponse,
    summary=(
        "Save founder's business category, Entry Fork "
        "(start_new|already_running), & unit label"
    ),
)
async def upsert_business_profile(
    payload: BusinessProfileUpsertRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> BusinessProfileResponse:
    require_domain_enabled(payload.business_category)
    pack = get_domain_pack(payload.business_category)
    resolved_unit = (payload.unit_label or pack.unit_label).strip()
    resolved_offering = (payload.offering_name or pack.localized_offering("en")).strip()

    async with founder_rls_transaction(founder_id) as session:
        fact = await _upsert_context_fact_in_tx(
            session,
            founder_id=founder_id,
            fact_key="business_profile",
            fact_value={
                "business_category": pack.business_category,
                "economic_archetype": pack.economic_archetype,
                "unit_label": resolved_unit,
                "offering_name": resolved_offering,
                "entry_mode": payload.entry_mode,
                "daily_hours": str(payload.daily_hours),
                "skills": payload.skills,
                "equipment": payload.equipment,
            },
            fact_status=payload.status,
            provenance=payload.provenance,
            business_category=pack.business_category,
            economic_archetype=pack.economic_archetype,
            unit_label=resolved_unit,
            offering_name=resolved_offering,
            entry_mode=payload.entry_mode,
        )

    return BusinessProfileResponse(
        business_category=pack.business_category,
        economic_archetype=pack.economic_archetype,
        unit_label=resolved_unit,
        offering_name=resolved_offering,
        entry_mode=payload.entry_mode,
        offer_card_type=pack.offer_card_type,
        requires_fssai=pack.requires_fssai,
        daily_hours=payload.daily_hours,
        skills=payload.skills,
        equipment=payload.equipment,
        status=fact.status,  # type: ignore[arg-type]
        version=fact.version,
    )


@router.get(
    "/facts",
    response_model=list[FounderContextResponse],
    summary="List active (or full historical) provenance-tracked founder context facts (F01)",
)
async def list_context_facts(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    include_history: bool = Query(default=False),
) -> list[FounderContextResponse]:
    async with founder_rls_transaction(founder_id) as session:
        stmt = select(FounderContext).where(FounderContext.founder_id == founder_id)
        if not include_history:
            stmt = stmt.where(FounderContext.superseded_by.is_(None))
        stmt = stmt.order_by(FounderContext.fact_key, desc(FounderContext.version))
        rows = (await session.execute(stmt)).scalars().all()
        return [
            FounderContextResponse(
                id=row.id,
                fact_key=row.fact_key,
                fact_value=row.fact_value,
                status=row.status,  # type: ignore[arg-type]
                provenance=row.provenance,
                source_ref=row.source_ref,
                business_category=row.business_category,
                economic_archetype=row.economic_archetype,
                unit_label=row.unit_label,
                offering_name=row.offering_name,
                entry_mode=row.entry_mode,
                version=row.version,
                superseded_by=row.superseded_by,
                updated_at=row.updated_at,
            )
            for row in rows
        ]


@router.post(
    "/facts",
    status_code=status.HTTP_201_CREATED,
    response_model=FounderContextResponse,
    summary="Upsert a provenance-tracked founder context fact with A20 protection (F01)",
)
async def upsert_context_fact(
    payload: FounderContextUpsertRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> FounderContextResponse:
    cat = payload.business_category or "food"
    pack = get_domain_pack(cat)
    async with founder_rls_transaction(founder_id) as session:
        fact = await _upsert_context_fact_in_tx(
            session,
            founder_id=founder_id,
            fact_key=payload.fact_key,
            fact_value=payload.fact_value,
            fact_status=payload.status,
            provenance=payload.provenance,
            source_ref=payload.source_ref,
            business_category=pack.business_category,
            economic_archetype=payload.economic_archetype or pack.economic_archetype,
            unit_label=payload.unit_label or pack.unit_label,
            offering_name=payload.offering_name,
            entry_mode=payload.entry_mode or "start_new",
        )
        return FounderContextResponse(
            id=fact.id,
            fact_key=fact.fact_key,
            fact_value=fact.fact_value,
            status=fact.status,  # type: ignore[arg-type]
            provenance=fact.provenance,
            source_ref=fact.source_ref,
            business_category=fact.business_category,
            economic_archetype=fact.economic_archetype,
            unit_label=fact.unit_label,
            offering_name=fact.offering_name,
            entry_mode=fact.entry_mode,
            version=fact.version,
            superseded_by=fact.superseded_by,
            updated_at=fact.updated_at,
        )


@router.post(
    "/capital-firewall",
    response_model=CapitalFirewallResponse,
    summary="Save confirmed Household Capital Firewall (savings minus reserve = business limit)",
)
async def save_capital_firewall(
    payload: CapitalFirewallRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> CapitalFirewallResponse:
    savings = quantize_inr(payload.total_savings_inr)
    reserve = quantize_inr(payload.household_reserve_inr)
    limit = compute_business_limit(total_savings=savings, household_reserve=reserve)

    async with founder_rls_transaction(founder_id) as session:
        cat, arch, unit, offering, entry = await get_active_business_profile_in_tx(
            session, founder_id
        )
        await _upsert_context_fact_in_tx(
            session,
            founder_id=founder_id,
            fact_key="capital_firewall",
            fact_value={
                "total_savings_inr": str(savings),
                "household_reserve_inr": str(reserve),
                "business_limit_inr": str(limit),
            },
            fact_status="confirmed",
            provenance="founder_onboarding",
            business_category=cat,
            economic_archetype=arch,
            unit_label=unit,
            offering_name=offering,
            entry_mode=entry,
        )

    return CapitalFirewallResponse(
        total_savings_inr=savings,
        household_reserve_inr=reserve,
        business_limit_inr=limit,
        reserve_protected=True,
    )


@router.get(
    "/capital-firewall",
    response_model=CapitalFirewallStatusResponse,
    summary="Return active Household Capital Firewall limits and spent-so-far status (F01)",
)
async def get_capital_firewall_status(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> CapitalFirewallStatusResponse:
    async with founder_rls_transaction(founder_id) as session:
        fact = (
            await session.execute(
                select(FounderContext)
                .where(
                    FounderContext.founder_id == founder_id,
                    FounderContext.fact_key == "capital_firewall",
                    FounderContext.superseded_by.is_(None),
                )
                .order_by(desc(FounderContext.version))
                .limit(1)
            )
        ).scalar_one_or_none()
        if fact is None:
            raise SahayakError(
                code="CAPITAL_FIREWALL_NOT_SET",
                message_en="Household Capital Firewall has not been configured yet.",
                message_te="ఇంటి డబ్బు రక్షణ పరిమితి ఇంకా సెట్ చేయబడలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        savings = quantize_inr(fact.fact_value["total_savings_inr"])
        reserve = quantize_inr(fact.fact_value["household_reserve_inr"])
        limit = quantize_inr(fact.fact_value["business_limit_inr"])

        spent_raw = (
            await session.execute(
                select(func.coalesce(func.sum(Transaction.amount), 0)).where(
                    Transaction.founder_id == founder_id,
                    Transaction.txn_type == "expense",
                )
            )
        ).scalar_one()
        spent = quantize_inr(Decimal(str(spent_raw)))
        impact = check_capital_reserve_impact(
            business_limit=limit,
            spent_so_far=spent,
            proposed_expense=ZERO,
        )

        return CapitalFirewallStatusResponse(
            total_savings_inr=savings,
            household_reserve_inr=reserve,
            business_limit_inr=limit,
            reserve_protected=True,
            spent_so_far_inr=spent,
            remaining_limit_inr=impact.remaining_limit_inr,
            exceeds_business_limit=impact.exceeds_business_limit,
            over_limit_by_inr=impact.over_limit_by_inr,
        )


@router.post(
    "/capital-firewall/preview",
    response_model=CapitalFirewallResponse,
    summary="Deterministic Household Capital Firewall calculation (Pure Decimal)",
)
async def preview_capital_firewall(payload: CapitalFirewallRequest) -> CapitalFirewallResponse:
    limit = compute_business_limit(
        total_savings=payload.total_savings_inr,
        household_reserve=payload.household_reserve_inr,
    )
    return CapitalFirewallResponse(
        total_savings_inr=quantize_inr(payload.total_savings_inr),
        household_reserve_inr=quantize_inr(payload.household_reserve_inr),
        business_limit_inr=limit,
        reserve_protected=True,
    )
