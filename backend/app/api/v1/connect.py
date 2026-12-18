"""Flow F05: SahayakAI Connect — verified district directory & 7-step referral lifecycle."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import desc, select

from app.api.v1.context import get_active_business_profile_in_tx
from app.core.database import founder_rls_transaction, get_session_factory
from app.core.exceptions import SahayakError
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.founder import Consent
from app.models.support import Referral, SupportResource
from app.schemas.domain import (
    ReferralCreateRequest,
    ReferralResponse,
    ReferralTransitionRequest,
    SupportResourceResponse,
)
from app.services.compiler.plan_repair import apply_plan_repair_in_tx
from app.services.domain_registry import get_domain_pack

router = APIRouter(prefix="/connect", tags=["connect"])

_LIFECYCLE_ORDER: tuple[str, ...] = (
    "prepared",
    "consent_confirmed",
    "shared",
    "scheduled",
    "visited",
    "outcome_logged",
    "closed",
)


def _resource_to_schema(res: SupportResource) -> SupportResourceResponse:
    return SupportResourceResponse(
        id=res.id,
        category=res.category,  # type: ignore[arg-type]
        name=res.name,
        district=res.district,
        state=res.state,
        contact_channel=res.contact_channel,
        address_or_portal=res.address_or_portal,
        verified_at=res.verified_at,
        verified_by=res.verified_by,
        is_active=res.is_active,
    )


async def _require_active_sharing_consent(
    session,  # type: ignore[no-untyped-def]
    founder_id: UUID,
) -> Consent:
    latest = (
        await session.execute(
            select(Consent)
            .where(
                Consent.founder_id == founder_id,
                Consent.purpose == "referral_sharing",
            )
            .order_by(desc(Consent.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    if latest is None or latest.status != "granted":
        raise SahayakError(
            code="SHARING_CONSENT_REQUIRED",
            message_en=(
                "Sharing blocked (A11): Active 'referral_sharing' consent is required "
                "and must not be withdrawn."
            ),
            message_te=(
                "సమాచారం పంచుకోవడానికి మీ అనుమతి అవసరం (లేదా రద్దు చేయబడింది). "
                "అనుమతి ఇచ్చిన తర్వాతే రిఫరల్ పంపబడుతుంది."
            ),
            status_code=status.HTTP_403_FORBIDDEN,
        )
    return latest


@router.get(
    "/resources",
    response_model=list[SupportResourceResponse],
    summary="List verified district support resources (mentor, SHG, CSC, DIC, bank BC) (F05)",
)
async def list_support_resources(
    category: str | None = Query(default=None),
    district: str | None = Query(default=None),
) -> list[SupportResourceResponse]:
    factory = get_session_factory()
    async with factory() as session:
        stmt = select(SupportResource).where(SupportResource.is_active.is_(True))
        if category:
            stmt = stmt.where(SupportResource.category == category)
        if district:
            stmt = stmt.where(SupportResource.district.ilike(f"%{district}%"))
        stmt = stmt.order_by(SupportResource.category, SupportResource.name)
        rows = (await session.execute(stmt)).scalars().all()
    return [_resource_to_schema(r) for r in rows]


@router.post(
    "/referrals",
    status_code=status.HTTP_201_CREATED,
    response_model=ReferralResponse,
    summary="Prepare consent-gated 7-step Connect referral with verified fallback (A11, A12)",
)
async def create_referral(
    payload: ReferralCreateRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ReferralResponse:
    async with founder_rls_transaction(founder_id) as session:
        active_consent = await _require_active_sharing_consent(session, founder_id)

        primary = (
            await session.execute(
                select(SupportResource).where(
                    SupportResource.id == payload.resource_id,
                    SupportResource.is_active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if primary is None:
            raise SahayakError(
                code="SUPPORT_RESOURCE_NOT_FOUND",
                message_en="Primary verified support resource not found.",
                message_te="స్థానిక సహాయ కేంద్రం కనుగొనబడలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fallback_id = payload.fallback_resource_id
        fallback_obj: SupportResource | None = None
        if fallback_id is not None:
            fallback_obj = (
                await session.execute(
                    select(SupportResource).where(
                        SupportResource.id == fallback_id,
                        SupportResource.is_active.is_(True),
                    )
                )
            ).scalar_one_or_none()
        else:
            fallback_obj = (
                await session.execute(
                    select(SupportResource)
                    .where(
                        SupportResource.id != primary.id,
                        SupportResource.is_active.is_(True),
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            fallback_id = fallback_obj.id if fallback_obj is not None else None

        stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        pack = get_domain_pack(stored_cat)
        first_question = (
            "నా ఇంటి ఆహార వ్యాపారానికి FSSAI ప్రాథమిక నమోదుకు ఏ పత్రాలు కావాలి?"
            if pack.requires_fssai
            else (
                f"నా {pack.localized_name('te')} వ్యాపారానికి "
                f"({pack.compliance_rule_ids[0]}) ఏ పత్రాలు కావాలి?"
            )
        )
        questions = payload.questions_te or [
            first_question,
            "PMMY శిశు లోన్ (₹50,000 లోపు) దరఖాస్తు ప్రక్రియ మరియు వడ్డీ నిబంధనలు ఏమిటి?",
            "మా జిల్లాలో మహిళా స్వయం సహాయక సంఘం (SHG) లేదా DIC సహాయం ఎలా పొందాలి?",
        ]

        ref = Referral(
            founder_id=founder_id,
            resource_id=primary.id,
            fallback_resource_id=fallback_id,
            consent_id=active_consent.id,
            status="prepared",
            summary_payload=payload.summary_payload,
            questions_te=questions,
        )
        session.add(ref)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="connect_referral_prepared",
                entity_type="referrals",
                entity_id=str(ref.id),
                payload_json={
                    "resource_id": str(primary.id),
                    "fallback_resource_id": str(fallback_id) if fallback_id else None,
                    "consent_id": str(active_consent.id),
                },
            )
        )

        return ReferralResponse(
            id=ref.id,
            resource=_resource_to_schema(primary),
            fallback_resource=_resource_to_schema(fallback_obj) if fallback_obj else None,
            consent_id=ref.consent_id,
            status=ref.status,  # type: ignore[arg-type]
            summary_payload=ref.summary_payload,
            questions_te=ref.questions_te,
            outcome_notes=ref.outcome_notes,
            fallback_surfaced=False,
        )


@router.get(
    "/referrals",
    response_model=list[ReferralResponse],
    summary="List founder's Connect referrals under RLS (F05)",
)
async def list_referrals(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> list[ReferralResponse]:
    async with founder_rls_transaction(founder_id) as session:
        refs = (
            await session.execute(
                select(Referral)
                .where(Referral.founder_id == founder_id)
                .order_by(desc(Referral.created_at))
            )
        ).scalars().all()
        res_map = {
            r.id: r
            for r in (await session.execute(select(SupportResource))).scalars().all()
        }
        output: list[ReferralResponse] = []
        for ref in refs:
            primary = res_map[ref.resource_id]
            fb = res_map.get(ref.fallback_resource_id) if ref.fallback_resource_id else None
            output.append(
                ReferralResponse(
                    id=ref.id,
                    resource=_resource_to_schema(primary),
                    fallback_resource=_resource_to_schema(fb) if fb else None,
                    consent_id=ref.consent_id,
                    status=ref.status,  # type: ignore[arg-type]
                    summary_payload=ref.summary_payload,
                    questions_te=ref.questions_te,
                    outcome_notes=ref.outcome_notes,
                    fallback_surfaced=(
                        ref.status == "outcome_logged"
                        and bool(ref.outcome_notes and "unresolved" in ref.outcome_notes.lower())
                    ),
                )
            )
        return output


@router.patch(
    "/referrals/{referral_id}/transition",
    response_model=ReferralResponse,
    summary="Advance 7-step Connect referral; enforces A11 consent & A12 verified fallback",
)
async def transition_referral(
    referral_id: UUID,
    payload: ReferralTransitionRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ReferralResponse:
    async with founder_rls_transaction(founder_id) as session:
        ref = (
            await session.execute(
                select(Referral).where(
                    Referral.id == referral_id,
                    Referral.founder_id == founder_id,
                )
            )
        ).scalar_one_or_none()
        if ref is None:
            raise SahayakError(
                code="REFERRAL_NOT_FOUND",
                message_en="Referral record not found.",
                message_te="రిఫరల్ రికార్డు కనుగొనబడలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        current_idx = _LIFECYCLE_ORDER.index(ref.status)
        target_idx = _LIFECYCLE_ORDER.index(payload.target_status)
        if target_idx < current_idx:
            raise SahayakError(
                code="INVALID_REFERRAL_TRANSITION",
                message_en=(
                    f"Cannot transition backwards from '{ref.status}' "
                    f"to '{payload.target_status}'."
                ),
                message_te="రిఫరల్ దశను వెనక్కి మార్చలేము.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        # A11: Re-verify active sharing consent right before transmitting/sharing referral
        if payload.target_status in ("consent_confirmed", "shared"):
            await _require_active_sharing_consent(session, founder_id)

        ref.status = payload.target_status
        if payload.outcome_notes is not None:
            ref.outcome_notes = payload.outcome_notes

        primary = (
            await session.execute(
                select(SupportResource).where(SupportResource.id == ref.resource_id)
            )
        ).scalar_one()

        fallback_obj: SupportResource | None = None
        if ref.fallback_resource_id is not None:
            fallback_obj = (
                await session.execute(
                    select(SupportResource).where(
                        SupportResource.id == ref.fallback_resource_id,
                        SupportResource.is_active.is_(True),
                    )
                )
            ).scalar_one_or_none()

        # A12: Unresolved/failed referral automatically surfaces verified fallback & Plan Repair
        fallback_surfaced = False
        if payload.target_status == "outcome_logged" and payload.resolved is False:
            if fallback_obj is None:
                fallback_obj = (
                    await session.execute(
                        select(SupportResource)
                        .where(
                            SupportResource.id != primary.id,
                            SupportResource.is_active.is_(True),
                        )
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if fallback_obj is not None:
                    ref.fallback_resource_id = fallback_obj.id
            fallback_surfaced = fallback_obj is not None
            await apply_plan_repair_in_tx(
                session,
                founder_id=founder_id,
                trigger_event="referral_unresolved",
                context={
                    "fallback_name": fallback_obj.name if fallback_obj else "verified backup",
                },
            )

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type=f"referral_transitioned_{payload.target_status}",
                entity_type="referrals",
                entity_id=str(ref.id),
                payload_json={
                    "target_status": payload.target_status,
                    "resolved": payload.resolved,
                    "fallback_surfaced": fallback_surfaced,
                },
            )
        )

        return ReferralResponse(
            id=ref.id,
            resource=_resource_to_schema(primary),
            fallback_resource=_resource_to_schema(fallback_obj) if fallback_obj else None,
            consent_id=ref.consent_id,
            status=ref.status,  # type: ignore[arg-type]
            summary_payload=ref.summary_payload,
            questions_te=ref.questions_te,
            outcome_notes=ref.outcome_notes,
            fallback_surfaced=fallback_surfaced,
        )
