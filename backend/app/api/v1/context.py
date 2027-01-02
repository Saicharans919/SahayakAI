"""Founder Context CRUD (provenance-guarded A20), Business Profile, & Capital Firewall."""

import hmac
import json
import re
import secrets
import time
from decimal import Decimal, InvalidOperation
from typing import Annotated
from unicodedata import normalize
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, status
from pydantic import ValidationError
from sqlalchemy import String, and_, cast, desc, func, or_, select
from sqlalchemy.orm import load_only

from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_domain_enabled
from app.core.ledger import compute_net_expense_spent_inr
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.founder import Founder, FounderContext
from app.schemas.domain import (
    BusinessProfileResponse,
    BusinessProfileReviewPreview,
    BusinessProfileReviewRequest,
    BusinessProfileUpsertRequest,
    CapitalFirewallRequest,
    CapitalFirewallResponse,
    CapitalFirewallStatusResponse,
    FounderContextResponse,
    FounderContextUpsertRequest,
    ProfileBasisReference,
    ReviewedBusinessProfileBasis,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import (
    ZERO,
    check_capital_reserve_impact,
    compute_business_limit,
    quantize_inr,
)

router = APIRouter(prefix="/context", tags=["context"])

TYPED_CAP_REVIEW_EVENT = "capital_firewall_review_saved_v1"

TYPED_PROFILE_REVIEW_EVENT = "business_profile_review_saved_v1"
# Process-local by design. A restart or another worker requires a fresh preview.
# This is a review precondition, not an authentication credential or a session.
_PROFILE_REVIEW_KEY = secrets.token_bytes(32)
_PROFILE_REVIEW_TTL = 300


def _profile_hold(*, missing: bool = False) -> SahayakError:
    return SahayakError(
        code="BUSINESS_PROFILE_PREVIEW_REQUIRED" if missing else "BUSINESS_PROFILE_REVIEW_REQUIRED",
        message_en="Review these profile details again before saving.",
        message_te="భద్రపరచే ముందు ఈ వివరాలు మళ్లీ చూడండి.",
        message_hi="सहेजने से पहले ये जानकारी फिर से देखें।",
        status_code=428 if missing else 409,
    )


async def _current_profile(session, founder_id: UUID, *, lock_writer: bool):
    # An absent profile row cannot be locked. All application writers share the
    # existing founder row, then read active rows in a fresh READ COMMITTED statement.
    if lock_writer:
        guard = (await session.execute(
            select(Founder.id, func.current_setting("transaction_isolation"))
            .where(Founder.id == founder_id).with_for_update()
        )).one_or_none()
        if guard is None or guard[0] != founder_id or guard[1] != "read committed":
            raise _profile_hold()
    rows = (await session.execute(
        select(FounderContext).options(load_only(
            FounderContext.id, FounderContext.founder_id, FounderContext.fact_key,
            FounderContext.version, FounderContext.status, FounderContext.superseded_by,
        )).where(
            FounderContext.founder_id == founder_id, FounderContext.fact_key == "business_profile",
            FounderContext.superseded_by.is_(None),
        ).limit(2)
    )).scalars().all()
    if not rows:
        return None
    row = rows[0]
    if (len(rows) != 1 or not isinstance(row.id, UUID) or row.founder_id != founder_id
            or row.fact_key != "business_profile" or row.superseded_by is not None
            or type(row.version) is not int or row.version < 1):
        raise _profile_hold()
    return row


def _profile_key(owner, row, body: BusinessProfileReviewRequest, expiry: int) -> str:
    basis = ["profile-review-v1", str(owner), None if row is None else [str(row.id), row.version],
             expiry, body.model_dump(mode="json")]
    encoded = json.dumps(basis, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    tag = hmac.digest(_PROFILE_REVIEW_KEY, encoded, "sha256").hex()
    return f"pr1.{expiry}.{tag}"


def _profile_condition(request: Request, header: str | None) -> tuple[int, str]:
    if len(request.headers.getlist("if-match")) != 1 or not header:
        raise _profile_hold(missing=True)
    # Accept exactly one strong entity tag from this preview, not a wildcard or list.
    match = re.fullmatch(r'"(pr1\.([0-9]{1,12})\.[0-9a-f]{64})"', header)
    if match is None:
        raise _profile_hold(missing=True)
    return int(match[2]), match[1]


_UNCONFIRMED_STATES = frozenset({"inferred", "proposed"})

# These claims have specific typed writers or server projections. A generic fact
# label, even with confirmed status and an official-looking source, is not one.
_RESERVED_AUTHORITY_KEYS = frozenset({
    "capitalfirewall", "businessprofile", "preactivitycompliancechecked", "publicstorefrontmenu",
})


def current_cap_context_rows(founder_id: UUID, *, keys: tuple[str, ...]):
    """One owner-scoped snapshot of the requested active facts and their server-side witness."""
    return (
        # An outer join retains an unwitnessed row; duplicate rows are never collapsed.
        select(FounderContext, AuditEvent.payload_json)
        .outerjoin(
            AuditEvent,
            and_(
                FounderContext.fact_key == "capital_firewall",
                AuditEvent.founder_id == FounderContext.founder_id,
                AuditEvent.event_type == TYPED_CAP_REVIEW_EVENT,
                AuditEvent.entity_type == "founder_context",
                AuditEvent.entity_id == cast(FounderContext.id, String),
            ),
        )
        .where(
            FounderContext.founder_id == founder_id,
            FounderContext.superseded_by.is_(None),
            FounderContext.fact_key.in_(keys),
        )
        .order_by(FounderContext.fact_key, FounderContext.version)
    )


def checked_cap_basis(row: FounderContext, witness: object) -> tuple[Decimal, Decimal, Decimal] | None:
    """Return reviewed savings, reserve and limit, not proof of today's cash on hand."""
    if (
        row.fact_key != "capital_firewall"
        or row.status != "confirmed"
        or type(row.version) is not int
        or row.version < 1
        or not row.id
        or not isinstance(witness, dict)
        or type(witness.get("version")) is not int
        or witness != {"fact_key": "capital_firewall", "version": row.version}
    ):
        return None
    values = row.fact_value

    # Typed saves persist canonical fixed-paise strings, never guessed historical defaults.
    def amount(field: str) -> Decimal:
        text = values[field]
        if not isinstance(text, str):
            raise ValueError("amount not authored by the typed writer")
        parsed = Decimal(text)
        if not parsed.is_finite() or parsed < 0:
            raise ValueError("invalid amount")
        exact = quantize_inr(parsed)
        if parsed != exact or text != format(exact, "f") or (exact == 0 and exact.is_signed()):
            raise ValueError("invalid paise")
        return exact

    try:
        savings = amount("total_savings_inr")
        reserve = amount("household_reserve_inr")
        limit = amount("business_limit_inr")
        if reserve > savings or limit != savings - reserve:
            raise ValueError("inconsistent cap arithmetic")
    except (KeyError, TypeError, ValueError, InvalidOperation):
        return None
    return savings, reserve, limit


def _reserved_authority_key(key: str) -> bool:
    # This spelling is only for the guard; ordinary authored keys are stored as supplied.
    folded = normalize("NFKC", key).casefold()
    return "".join(c for c in folded if not c.isspace() and c not in "_-") in _RESERVED_AUTHORITY_KEYS


def _checked_cap_amount(value: Decimal) -> Decimal:
    if value.is_finite() and value >= ZERO:
        try:
            precise = quantize_inr(value)
        except InvalidOperation:
            pass
        else:
            if precise == value:
                return ZERO if precise == ZERO else precise
    raise SahayakError(
        code="CAPITAL_AMOUNT_INVALID",
        message_en="Enter a non-negative amount in exact rupees and paise.",
        message_te="మైనస్ కాకుండా, మొత్తాన్ని రూపాయలు, పైసల్లో సరిగ్గా నమోదు చేయండి.",
        message_hi="रकम सही रुपये और पैसे में लिखें। यह शून्य से कम नहीं हो सकती।",
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
    )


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
    typed_cap_review: bool = False,
    profile_review: tuple[BusinessProfileReviewRequest, int, str] | None = None,
) -> FounderContext:
    if fact_key == "business_profile":
        existing = await _current_profile(session, founder_id, lock_writer=True)
        if profile_review is not None:
            reviewed, expiry, supplied_key = profile_review
            now = int(time.time())
            if not now < expiry <= now + _PROFILE_REVIEW_TTL or not hmac.compare_digest(
                supplied_key, _profile_key(founder_id, existing, reviewed, expiry)
            ):
                raise _profile_hold()
    else:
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

    typed_profile = fact_key == "business_profile" and profile_review is not None
    event = (TYPED_PROFILE_REVIEW_EVENT if typed_profile else
             TYPED_CAP_REVIEW_EVENT if typed_cap_review else "founder_context_upserted")
    session.add(
        AuditEvent(
            founder_id=founder_id,
            event_type=event,
            entity_type="founder_context",
            entity_id=str(new_fact.id),
            # Neither typed witness includes any founder-authored values.
            payload_json={"fact_key": fact_key, "version": next_version} if (typed_cap_review or typed_profile) else {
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
            skills=[],
            equipment=[],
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


def profile_witness_query(founder_id: UUID, *, include_cap: bool):
    """One current owner snapshot, retaining absence or ambiguity of each writer marker."""
    events = and_(FounderContext.fact_key == "business_profile", AuditEvent.event_type == TYPED_PROFILE_REVIEW_EVENT)
    keys = ("business_profile",)
    if include_cap:
        events = or_(events, and_(FounderContext.fact_key == "capital_firewall",
                                  AuditEvent.event_type == TYPED_CAP_REVIEW_EVENT))
        keys = ("business_profile", "capital_firewall")
    query = (
        select(FounderContext, AuditEvent.payload_json).outerjoin(AuditEvent, and_(
            AuditEvent.founder_id == FounderContext.founder_id,
            AuditEvent.entity_type == "founder_context",
            AuditEvent.entity_id == cast(FounderContext.id, String), events,
        )).where(FounderContext.founder_id == founder_id, FounderContext.superseded_by.is_(None),
                 FounderContext.fact_key.in_(keys))
        .order_by(FounderContext.fact_key, FounderContext.version)
    )
    if not include_cap:
        # Don't materialize skill/equipment text, activity name, hours or full profile to show a unit.
        query = query.options(load_only(FounderContext.id, FounderContext.founder_id, FounderContext.fact_key,
                              FounderContext.version, FounderContext.superseded_by, FounderContext.status,
                              FounderContext.unit_label, FounderContext.economic_archetype, FounderContext.business_category))
    return query


def reviewed_basis(row, marker, owner: UUID) -> ReviewedBusinessProfileBasis | None:
    if (row.founder_id != owner or row.fact_key != "business_profile" or row.superseded_by is not None
            or row.status != "confirmed" or type(row.version) is not int or row.version < 1 or not isinstance(row.id, UUID)
            or not isinstance(marker, dict) or type(marker.get("version")) is not int
            or marker != {"fact_key": "business_profile", "version": row.version}
            or not isinstance(row.unit_label, str) or not row.unit_label or row.unit_label.strip() != row.unit_label
            or len(row.unit_label) > 40):
        return None
    try:
        return ReviewedBusinessProfileBasis(business_category=row.business_category,
            economic_archetype=row.economic_archetype, unit_label=row.unit_label,
            profile_basis=ProfileBasisReference(profile_id=row.id, version=row.version))
    except ValidationError:
        return None


@router.get("/business-profile/reviewed-basis", response_model=ReviewedBusinessProfileBasis)
async def get_reviewed_profile_basis(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ReviewedBusinessProfileBasis:
    async with founder_rls_transaction(founder_id) as session:
        rows = (await session.execute(profile_witness_query(founder_id, include_cap=False).limit(2))).all()
        if not rows:
            raise SahayakError(code="BUSINESS_PROFILE_NOT_SET", status_code=404,
                message_en="No current business profile was found. Review the details in Plan first.",
                message_hi="अभी कारोबार की प्रोफ़ाइल नहीं है। पहले योजना में जानकारी जाँचें।",
                message_te="ప్రస్తుతం వ్యాపార వివరాలు లేవు. ముందు ప్లాన్‌లో వివరాలు చూడండి.")
        basis = reviewed_basis(*rows[0], founder_id) if len(rows) == 1 else None
        if basis is None:
            raise _profile_hold()
        return basis


@router.post("/business-profile/preview", response_model=BusinessProfileReviewPreview)
async def preview_business_profile(
    payload: BusinessProfileReviewRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> BusinessProfileReviewPreview:
    require_domain_enabled(payload.business_category)
    async with founder_rls_transaction(founder_id) as session:
        row = await _current_profile(session, founder_id, lock_writer=False)
        expiry = int(time.time()) + _PROFILE_REVIEW_TTL
        return BusinessProfileReviewPreview(
            saved=False, reviewed=payload, expires_at_epoch_s=expiry,
            review_key=_profile_key(founder_id, row, payload, expiry),
        )


@router.post("/business-profile/checked-save", status_code=201, response_model=BusinessProfileResponse)
async def save_reviewed_business_profile(
    payload: BusinessProfileReviewRequest,
    request: Request,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    if_match: Annotated[str | None, Header(alias="If-Match")] = None,
) -> BusinessProfileResponse:
    expiry, key = _profile_condition(request, if_match)
    require_domain_enabled(payload.business_category)
    pack = get_domain_pack(payload.business_category)
    async with founder_rls_transaction(founder_id) as session:
        fact = await _upsert_context_fact_in_tx(
            session, founder_id=founder_id, fact_key="business_profile",
            fact_value={**payload.model_dump(mode="json"), "economic_archetype": pack.economic_archetype},
            fact_status="confirmed", provenance="founder_reviewed_profile",
            business_category=payload.business_category, economic_archetype=pack.economic_archetype,
            unit_label=payload.unit_label, offering_name=payload.offering_name, entry_mode=payload.entry_mode,
            profile_review=(payload, expiry, key),
        )
        return BusinessProfileResponse(
            business_category=payload.business_category, economic_archetype=pack.economic_archetype,
            unit_label=payload.unit_label, offering_name=payload.offering_name, entry_mode=payload.entry_mode,
            offer_card_type=pack.offer_card_type, requires_fssai=pack.requires_fssai,
            daily_hours=Decimal(payload.daily_hours), skills=payload.skills, equipment=payload.equipment,
            status="confirmed", version=fact.version,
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
    if _reserved_authority_key(payload.fact_key):
        raise SahayakError(
            code="CONTEXT_FACT_REQUIRES_TYPED_REVIEW",
            message_en="This entry belongs to its own review flow. A general note cannot change it.",
            message_te="ఈ వివరాన్ని సంబంధిత సమీక్షలోనే మార్చాలి. సాధారణ నోటుతో మార్చలేరు.",
            message_hi="यह जानकारी उसके तय समीक्षा चरण में बदलें। सामान्य नोट से यह नहीं बदलती।",
            status_code=status.HTTP_409_CONFLICT,
        )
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
    savings = _checked_cap_amount(payload.total_savings_inr)
    reserve = _checked_cap_amount(payload.household_reserve_inr)
    pool = payload.pool or "includes_household"
    if pool == "includes_household":
        if reserve > savings:
            raise SahayakError(
                code="CAPITAL_RESERVE_EXCEEDS_SAVINGS",
                message_en="Household reserve cannot exceed the stated savings. No limit was saved.",
                message_te="ఇంటి కోసం పక్కన పెట్టే మొత్తం పొదుపు కంటే ఎక్కువ కాకూడదు. పరిమితి నమోదు కాలేదు.",
                message_hi="घर के लिए रखी रकम बताई गई बचत से अधिक नहीं हो सकती। सीमा दर्ज नहीं हुई।",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        limit = compute_business_limit(total_savings=savings, household_reserve=reserve)
    else:
        # 'business_only': household money is already kept outside this pool; never double-deduct.
        limit = savings

    effective_reserve = ZERO if pool == "business_only" else reserve
    fact_payload: dict[str, str] = {
        "total_savings_inr": str(savings),
        "household_reserve_inr": str(effective_reserve),
        "business_limit_inr": str(limit),
    }
    if pool == "business_only":
        fact_payload["pool"] = "business_only"
        fact_payload["stated_household_reserve_inr"] = str(reserve)

    async with founder_rls_transaction(founder_id) as session:
        cat, arch, unit, offering, entry = await get_active_business_profile_in_tx(
            session, founder_id
        )
        await _upsert_context_fact_in_tx(
            session,
            founder_id=founder_id,
            fact_key="capital_firewall",
            typed_cap_review=True,
            fact_value=fact_payload,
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
        pool=pool,
        reserve_protected=True,
    )


@router.get(
    "/capital-firewall",
    response_model=CapitalFirewallStatusResponse | None,
    summary="Return active Household Capital Firewall limits and spent-so-far status (F01)",
)
async def get_capital_firewall_status(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    missing_as_null: bool = False,
) -> CapitalFirewallStatusResponse | None:
    async with founder_rls_transaction(founder_id) as session:
        query = current_cap_context_rows(founder_id, keys=("capital_firewall",)).limit(2)
        rows = (await session.execute(query)).all()
        if not rows:
            if missing_as_null:
                return None
            raise SahayakError(
                code="CAPITAL_FIREWALL_NOT_SET",
                message_en="Household Capital Firewall has not been configured yet.",
                message_te="ఇంటి డబ్బు రక్షణ పరిమితి ఇంకా సెట్ చేయబడలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        basis = checked_cap_basis(*rows[0]) if len(rows) == 1 else None
        if basis is None:
            raise SahayakError(
                code="WHAT_IF_CONTEXT_REVIEW_REQUIRED",
                message_en="Review your savings and household reserve in Plan before using this limit.",
                message_te="ఈ పరిమితిని వాడే ముందు ప్లాన్‌లో మీ పొదుపు, ఇంటి ఖర్చులకు దాచిన మొత్తాన్ని చూసుకోండి.",
                message_hi="इस सीमा का इस्तेमाल करने से पहले प्लान में अपनी बचत और घर के लिए रखी रकम जाँचें।",
                status_code=status.HTTP_409_CONFLICT,
            )
        savings, reserve, limit = basis
        pool_val = (rows[0][0].fact_value or {}).get("pool") or "includes_household"
        if pool_val not in ("includes_household", "business_only"):
            pool_val = "includes_household"

        spent = await compute_net_expense_spent_inr(session, founder_id=founder_id)
        impact = check_capital_reserve_impact(
            business_limit=limit,
            spent_so_far=spent,
            proposed_expense=ZERO,
        )

        return CapitalFirewallStatusResponse(
            total_savings_inr=savings,
            household_reserve_inr=reserve,
            business_limit_inr=limit,
            pool=pool_val,  # type: ignore[arg-type]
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
    savings = _checked_cap_amount(payload.total_savings_inr)
    reserve = _checked_cap_amount(payload.household_reserve_inr)
    pool = payload.pool or "includes_household"
    if pool == "includes_household":
        if reserve > savings:
            raise SahayakError(
                code="CAPITAL_RESERVE_EXCEEDS_SAVINGS",
                message_en="Household reserve cannot exceed the stated savings.",
                message_te="ఇంటి కోసం పక్కన పెట్టే మొత్తం పొదుపు కంటే ఎక్కువ కాకూడదు.",
                message_hi="घर के लिए रखी रकम बताई गई बचत से अधिक नहीं हो सकती।",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        limit = compute_business_limit(total_savings=savings, household_reserve=reserve)
    else:
        limit = savings
    return CapitalFirewallResponse(
        total_savings_inr=savings,
        household_reserve_inr=reserve,
        business_limit_inr=limit,
        pool=pool,
        reserve_protected=True,
    )
