"""Multi-venture isolated case CRUD & scoped revocation API (DATA-02, CASE-01..04)."""

import re
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import desc, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.ops import (
    _create_order_in_tx,
    _order_total_paise,
    _projection_dto,
    _to_ledger_records,
    _validate_order_create,
)
from app.core.auth_test_records import authorized as auth_test_write
from app.core.config import get_settings
from app.core.database import (
    ensure_founder_exists_in_tx,
    founder_rls_transaction,
    founder_venture_rls_transaction,
)
from app.core.exceptions import SahayakError
from app.core.guardrails import require_adult_audience, require_writes_allowed
from app.core.ledger import lock_owner_ledger
from app.core.revocation_barrier import check_barrier_allows
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.founder import AuthSession, Founder
from app.models.ops import Order, OrderLedgerEvent
from app.models.venture_case import (
    VentureCase,
    VentureCaseLink,
    VentureCaseRevision,
    VentureWrittenQuote,
)
from app.schemas.decision_receipt import (
    DecisionFactItem,
    DecisionReceiptBuildRequest,
    DecisionReceiptBuildResponse,
    WrittenQuoteLineInput,
)
from app.schemas.domain import OrderCreateRequest
from app.schemas.founder_planner import is_valid_token
from app.schemas.venture_cases import (
    VentureCaseCreateRequest,
    VentureCaseListResponse,
    VentureCaseResponse,
    VentureCaseRevokeScopeRequest,
    VentureCaseUpdateRequest,
    VentureDecisionReceiptRequest,
    VentureLinkedMaterialLine,
    VentureLinkedOrderDetail,
    VentureOrderChoice,
    VentureOrderCreateRequest,
    VentureOrderCreateResponse,
    VentureOrderLinkRequest,
    VentureOrderLinkResponse,
    VentureOrderWorkspaceResponse,
    VentureQuoteCreateRequest,
    VentureQuoteListResponse,
    VentureQuoteResponse,
    VentureQuoteWithdrawRequest,
)
from app.schemas.venture_reviewed_plan import VentureReviewedPlanResponse
from app.services.cofounder.planner.store import REVIEW_SAVE_AUDIT_EVENT, trusted_ist_today
from app.services.compiler.reviewed_material import _MEASURED, amount, literal
from app.services.decision.receipt_builder import build_deterministic_decision_receipt
from app.services.ops.order_ledger import OrderLedgerRuleError, project_order_ledger

router = APIRouter(prefix="/venture-cases", tags=["venture-cases"])


def _to_response(row: VentureCase) -> VentureCaseResponse:
    return VentureCaseResponse(
        id=row.id,
        venture_id=row.venture_id,
        label=row.label,
        entry_mode=row.entry_mode,  # type: ignore[arg-type]
        business_category=row.business_category,
        status=row.status,  # type: ignore[arg-type]
        case_revision=row.case_revision,
        work_place=row.work_place,
        sell_place=row.sell_place,
        channel=row.channel,
        authored_text=row.authored_text,
        confirmed_facts=dict(row.confirmed_facts_json or {}),
        withdrawn_dependencies=list(row.withdrawn_dependencies_json or []),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _snapshot(row: VentureCase) -> dict[str, Any]:
    return {
        "label": row.label,
        "entry_mode": row.entry_mode,
        "business_category": row.business_category,
        "status": row.status,
        "case_revision": row.case_revision,
        "work_place": row.work_place,
        "sell_place": row.sell_place,
        "channel": row.channel,
        "confirmed_fact_keys": sorted((row.confirmed_facts_json or {}).keys()),
        "withdrawn_count": len(row.withdrawn_dependencies_json or []),
    }


def _not_found() -> SahayakError:
    return SahayakError(
        code="VENTURE_CASE_NOT_FOUND",
        message_en="Venture case not found.",
        message_te="వ్యాపార కేసు కనుగొనబడలేదు.",
        message_hi="कारोबार केस नहीं मिला।",
        status_code=status.HTTP_404_NOT_FOUND,
    )


def _revision_conflict(current_rev: int) -> SahayakError:
    return SahayakError(
        code="CASE_REVISION_CONFLICT",
        message_en=f"Stale case revision. Current revision is {current_rev}.",
        message_te=f"పాత కేసు వెర్షన్. ప్రస్తుత వెర్షన్ {current_rev}.",
        message_hi=f"पुराना केस संस्करण। वर्तमान संस्करण {current_rev} है।",
        status_code=status.HTTP_409_CONFLICT,
        details={"current_case_revision": current_rev},
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=VentureCaseResponse,
    summary="Create an isolated venture case bound to authenticated founder + new venture_id (DATA-02)",
)
async def create_venture_case(
    payload: VentureCaseCreateRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureCaseResponse:
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(UTC)
    venture_id = uuid4()

    # A fresh reviewed test label is a unique, immutable key. On lost reply
    # list the existing case; never append a duplicate case with that label.
    test=auth_test_write(request,founder_id)
    scope = founder_rls_transaction(founder_id) if test else founder_venture_rls_transaction(founder_id, venture_id)
    async with scope as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        if test:
            await lock_owner_ledger(session,founder_id)
            prior=(await session.execute(select(VentureCase.id).where(VentureCase.founder_id==founder_id,VentureCase.label==payload.label.strip()).limit(1))).first()
            if prior is not None:
                raise SahayakError(code="TEST_CASE_ALREADY_RECORDED",status_code=409,message_en="This test case already exists. Refresh the case list before creating another.",message_te="ఈ పరీక్ష కేసు ఇప్పటికే ఉంది. మళ్లీ జాబితాను చూడండి.",message_hi="यह परीक्षण मामला पहले से है। सूची फिर देखें।")
        case = VentureCase(
            id=uuid4(),
            founder_id=founder_id,
            venture_id=venture_id,
            label=payload.label.strip(),
            entry_mode=payload.entry_mode,
            business_category=payload.business_category.strip().lower(),
            status="active",
            case_revision=1,
            work_place=payload.work_place.strip() if payload.work_place else None,
            sell_place=payload.sell_place.strip() if payload.sell_place else None,
            channel=payload.channel.strip() if payload.channel else None,
            authored_text=payload.authored_text,
            confirmed_facts_json=dict(payload.confirmed_facts),
            withdrawn_dependencies_json=[],
            created_at=now,
            updated_at=now,
        )
        session.add(case)
        await session.flush()
        session.add(
            VentureCaseRevision(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=venture_id,
                case_revision=1,
                event_kind="created",
                changed_fields_json=sorted(_snapshot(case).keys()),
                snapshot_json=_snapshot(case),
                created_at=now,
            )
        )
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="venture_case_created",
                entity_type="venture_cases",
                entity_id=str(venture_id),
                payload_json={"case_revision": 1, "entry_mode": case.entry_mode},
            )
        )
        return _to_response(case)


@router.get(
    "",
    response_model=VentureCaseListResponse,
    summary="List all venture cases owned by the authenticated founder (DATA-02)",
)
async def list_venture_cases(
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureCaseListResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        rows = (
            await session.execute(
                select(VentureCase)
                .where(VentureCase.founder_id == founder_id)
                .order_by(desc(VentureCase.updated_at))
            )
        ).scalars().all()
        return VentureCaseListResponse(cases=[_to_response(r) for r in rows])


@router.get(
    "/{venture_id}",
    response_model=VentureCaseResponse,
    summary="Read a single venture case under composite founder+venture RLS (DATA-02)",
)
async def get_venture_case(
    venture_id: UUID,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureCaseResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        row = (
            await session.execute(
                select(VentureCase).where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise _not_found()
        return _to_response(row)


def _reviewed_plan_cookie_scope(request: Request) -> tuple[UUID, str, int]:
    session_id = getattr(request.state, "session_id", None)
    token_hash = getattr(request.state, "session_token_hash", None)
    epoch = getattr(request.state, "permission_epoch", None)
    if (
        getattr(request.state, "auth_mode", None) != "cookie"
        or not isinstance(session_id, UUID)
        or not isinstance(token_hash, str)
        or not re.fullmatch(r"[0-9a-f]{64}", token_hash)
        or type(epoch) is not int
        or epoch < 1
    ):
        raise _not_found()
    return session_id, token_hash, epoch


async def _current_reviewed_plan_scope(
    session: AsyncSession, founder_id: UUID, venture_id: UUID, scope: tuple[UUID, str, int],
) -> tuple[int, str]:
    """Point-in-time read fence, not authority for an action or later read.

    Query scalar columns (not a previously loaded ORM identity) with exact
    owner/session binding. No row locks, durable mutation, or resumed planner.
    """
    session_id, token_hash, epoch = scope
    row = (await session.execute(
        select(
            VentureCase.case_revision, VentureCase.status, Founder.erased_at,
            Founder.practice_mode_enabled, Founder.permission_epoch,
            AuthSession.revoked_at, AuthSession.expires_at, AuthSession.permission_epoch,
        )
        .join(Founder, Founder.id == VentureCase.founder_id)
        .join(AuthSession, AuthSession.founder_id == Founder.id)
        .where(
            VentureCase.founder_id == founder_id, VentureCase.venture_id == venture_id,
            AuthSession.id == session_id, AuthSession.session_token_hash == token_hash,
        )
    )).one_or_none()
    if row is None:
        raise _not_found()
    revision, venture_status, erased, practice, founder_epoch, revoked, expires, session_epoch = row
    if (
        venture_status == "revoked" or erased is not None or practice is not False
        or founder_epoch != epoch or session_epoch != epoch or revoked is not None
        or expires is None or expires <= datetime.now(UTC)
    ):
        raise _not_found()
    allowed, _ = check_barrier_allows(
        founder_id, epoch=epoch, session_token_hash=token_hash,
        require_existing_file=get_settings().revocation_barrier_required,
    )
    if not allowed:
        raise _not_found()
    return revision, venture_status


@router.get(
    "/{venture_id}/reviewed-plan",
    response_model=VentureReviewedPlanResponse,
    summary="Read a saved provisional founder plan without writes or action authority",
)
async def get_venture_reviewed_plan(
    venture_id: UUID,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureReviewedPlanResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    scope = _reviewed_plan_cookie_scope(request)
    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        if founder.practice_mode_enabled:
            raise _not_found()
        owned = (await session.execute(select(VentureCase.venture_id).where(
            VentureCase.founder_id == founder_id, VentureCase.venture_id == venture_id,
        ))).scalar_one_or_none()
        if owned is None:
            raise _not_found()
        revision = (await session.execute(select(VentureCaseRevision).where(
            VentureCaseRevision.founder_id == founder_id, VentureCaseRevision.venture_id == venture_id,
            VentureCaseRevision.case_revision == 1, VentureCaseRevision.event_kind == "created",
        ))).scalar_one_or_none()
        audits = (await session.execute(select(AuditEvent).where(
            AuditEvent.founder_id == founder_id, AuditEvent.event_type == REVIEW_SAVE_AUDIT_EVENT,
            AuditEvent.entity_type == "venture_cases", AuditEvent.entity_id == str(venture_id),
        ).limit(2))).scalars().all()
        if revision is None or len(audits) != 1:
            raise _not_found()
        snapshot = revision.snapshot_json
        meta = audits[0].payload_json
        if not isinstance(snapshot, dict) or not isinstance(meta, dict):
            raise _not_found()
        plan = snapshot.get("planner_review")
        if (not isinstance(plan, dict) or plan.get("status") != "provisional"
                or type(meta.get("version")) is not int or meta["version"] != 2
                or type(meta.get("venture_case_revision")) is not int or meta["venture_case_revision"] != 1
                or not isinstance(meta.get("save_digest"), str)
                or not re.fullmatch(r"[0-9a-f]{64}", meta["save_digest"])
                or not is_valid_token(audits[0].operation_id)
                or not 4 <= len(audits[0].operation_id) <= 80
                or not isinstance(plan.get("case_ref"), dict)
                or plan.get("case_ref") != meta.get("planner_ref")
                or meta.get("planner_case_id") != plan["case_ref"].get("case_id")
                or plan.get("roadmap_phase_count") != 12):
            raise _not_found()
        # Last database read binds the current owner/session, not just the
        # initial auth dependency. The strict barrier is checked synchronously.
        current = await _current_reviewed_plan_scope(session, founder_id, venture_id, scope)
        today = trusted_ist_today().isoformat()
        try:
            if plan["case_ref"]["as_of"] > today:
                raise ValueError("future snapshot")
            return VentureReviewedPlanResponse.model_validate({
                "venture_id": venture_id, "saved_venture_revision": 1, "current_venture_revision": current[0],
                "planner_ref": plan["case_ref"], "locale": meta["locale"], "status": "provisional",
                "chosen_model_title": plan["chosen_model_title"], "phases": plan["phases"],
                "next_task": plan["next_task"], "action_authorized": False,
                "stale": current[0] != 1 or current[1] != "active" or plan["case_ref"]["as_of"] != today,
            })
        except (KeyError, ValueError, TypeError):
            # An old/malformed snapshot is not a synthetic or inferred plan.
            raise _not_found() from None


# Only an explicitly selected, existing order can be attributed. This is not
# a per-venture ledger, money calculation, inventory movement or launch approval.
_ORDER_LINK_TYPE = "order"
_ORDER_LINK_LIMIT = 100


def _order_link_conflict() -> SahayakError:
    return SahayakError(
        code="VENTURE_ORDER_LINK_CONFLICT",
        message_en="This order or plan changed or is unavailable. Refresh before reviewing again.",
        message_te="ఈ ఆర్డర్ లేదా ప్లాన్ మారింది లేదా అందుబాటులో లేదు. మళ్లీ తెరిచి చూడండి.",
        message_hi="ऑर्डर या प्लान बदल गया है या उपलब्ध नहीं है। फिर से खोलकर देखें।",
        status_code=409,
    )


def _order_choice(order: Order, revision: int | None) -> VentureOrderChoice:
    return VentureOrderChoice(
        order_id=order.id, customer_label=order.customer_label,
        scheduled_for=order.scheduled_for, order_status=order.status,
        order_version=order.record_version, linked_case_revision=revision,
    )


@router.get("/{venture_id}/order-workspace", response_model=VentureOrderWorkspaceResponse)
async def get_venture_order_workspace(
    venture_id: UUID, request: Request, response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureOrderWorkspaceResponse:
    """Read linked and unassigned existing orders, under owner RLS, without moving anything."""
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    scope = _reviewed_plan_cookie_scope(request)
    # Owner scope is necessary to exclude orders already assigned to any
    # other venture; never return the identity or name of another venture.
    async with founder_rls_transaction(founder_id) as session:
        revision, case_status = await _current_reviewed_plan_scope(session, founder_id, venture_id, scope)
        if case_status != "active":
            raise _order_link_conflict()
        links = VentureCaseLink
        rows = (await session.execute(
            select(Order, links.case_revision, links.venture_id)
            .outerjoin(links, (links.founder_id == Order.founder_id)
                       & (links.entity_type == _ORDER_LINK_TYPE)
                       & (links.entity_id == Order.id))
            .where(Order.founder_id == founder_id,
                   ((links.venture_id == venture_id)
                    | ((links.id.is_(None)) & (Order.status.in_(("confirmed", "fulfilled"))))))
            .order_by(desc(Order.created_at), Order.id)
            .limit(_ORDER_LINK_LIMIT + 1)
        )).all()
        current = await _current_reviewed_plan_scope(session, founder_id, venture_id, scope)
        if current != (revision, "active"):
            raise _order_link_conflict()
        return VentureOrderWorkspaceResponse(
            venture_id=venture_id, case_revision=revision,
            linked_orders=[_order_choice(order, rev) for order, rev, linked in rows[:_ORDER_LINK_LIMIT]
                           if linked == venture_id],
            available_orders=[_order_choice(order, None) for order, _, linked in rows[:_ORDER_LINK_LIMIT]
                              if linked is None],
            limited=len(rows) > _ORDER_LINK_LIMIT,
        )


def _linked_material_lines(order: Order) -> list[VentureLinkedMaterialLine]:
    """Use the existing reviewed-material literal, amount and unit admission.
    Only a dated, confirmed order can provide candidate output lines.
    The stock, recipe, site and usable quantity still require explicit review.
    """
    if (order.status != "confirmed" or order.scheduled_for is None
            or type(order.record_version) is not int or not 1 <= order.record_version <= 2**31 - 1
            or not isinstance(order.items_json, list)):
        return []
    result = []
    for index, row in enumerate(order.items_json[:500]):
        if not isinstance(row, dict) or not literal(row.get("name"), 160) or not literal(row.get("unit"), 30):
            continue
        quantity = row.get("qty")
        # json/jsonb numbers can be strings or real numeric JSON values.
        # Never coerce booleans, structures, noncanonical numerals, or units.
        if type(quantity) not in (str, int, float):
            continue
        text = str(quantity)
        q = amount(text)
        if q is None or q <= 0 or (row["unit"] not in _MEASURED and q.denominator != 1):
            continue
        result.append(VentureLinkedMaterialLine(line_index=index, item=row["name"], unit=row["unit"], quantity=text))
    return result


def _linked_order_detail(order: Order, link: VentureCaseLink, events: list[OrderLedgerEvent],
                         venture_id: UUID, revision: int) -> VentureLinkedOrderDetail:
    # The append-only projection intentionally excludes legacy order payment
    # fields. If those fields contain amounts, do not publish a false zero or
    # sum overlapping bases. The original owner order remains available.
    if any(value != 0 for value in (order.advance_paid, order.amount_paid, order.udhaar_due)):
        return VentureLinkedOrderDetail(venture_id=venture_id, case_revision=revision,
            order=_order_choice(order, link.case_revision), ledger_basis="legacy_payment_fields_held",
            projection=None, material_lines=[])
    try:
        projected = project_order_ledger(order_total_paise=_order_total_paise(order), events=_to_ledger_records(events))
        numeric = (projected.order_total_paise, projected.recognized_sales_paise, projected.advance_liability_paise,
                   projected.physical_cash_received_paise, projected.digital_received_paise,
                   projected.outstanding_credit_paise, projected.net_returns_paise, projected.event_count)
        # Require exact nonnegative JS-safe paise, plus canonical conservation.
        if not projected.conservation_balanced or not all(type(v) is int and 0 <= v <= 2**53 - 1 for v in numeric):
            raise ValueError("projection not balanced")
        if projected.handover_completed:
            if projected.recognized_sales_paise + projected.net_returns_paise != projected.order_total_paise:
                raise ValueError("sales basis not balanced")
        elif (projected.outstanding_credit_paise or projected.net_returns_paise
              or projected.advance_liability_paise > projected.order_total_paise):
            raise ValueError("handover not settled")
    except (OrderLedgerRuleError, TypeError, ValueError, ArithmeticError):
        return VentureLinkedOrderDetail(venture_id=venture_id, case_revision=revision,
            order=_order_choice(order, link.case_revision), ledger_basis="projection_held",
            projection=None, material_lines=[])
    return VentureLinkedOrderDetail(venture_id=venture_id, case_revision=revision,
        order=_order_choice(order, link.case_revision), ledger_basis="event_ledger",
        projection=_projection_dto(order.id, projected),
        material_lines=[] if projected.handover_completed else _linked_material_lines(order))


@router.get("/{venture_id}/order-workspace/{order_id}", response_model=VentureLinkedOrderDetail)
async def get_venture_linked_order_detail(
    venture_id: UUID, order_id: UUID, request: Request, response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureLinkedOrderDetail:
    """Read a real linked order and events in one SQL snapshot; never mutate records."""
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    scope = _reviewed_plan_cookie_scope(request)
    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        revision, case_status = await _current_reviewed_plan_scope(session, founder_id, venture_id, scope)
        if case_status != "active":
            raise _order_link_conflict()
        link = VentureCaseLink
        rows = (await session.execute(
            select(Order, link, OrderLedgerEvent)
            .select_from(link)
            .join(Order, (Order.founder_id == link.founder_id) & (Order.id == link.entity_id))
            .outerjoin(OrderLedgerEvent, (OrderLedgerEvent.founder_id == Order.founder_id)
                       & (OrderLedgerEvent.order_id == Order.id))
            .where(link.founder_id == founder_id, link.venture_id == venture_id,
                   link.entity_type == _ORDER_LINK_TYPE, link.entity_id == order_id,
                   Order.founder_id == founder_id, Order.id == order_id)
            .order_by(OrderLedgerEvent.created_at.asc(), OrderLedgerEvent.id.asc())
        )).all()
        if not rows:
            raise _not_found()
        order, owned_link, _ = rows[0]
        if owned_link.case_revision > revision or order.id != order_id:
            raise _order_link_conflict()
        result = _linked_order_detail(order, owned_link, [event for _, _, event in rows if event is not None],
                                      venture_id, revision)
        # Final scope/revision fence after the snapshot was read.
        if await _current_reviewed_plan_scope(session, founder_id, venture_id, scope) != (revision, "active"):
            raise _order_link_conflict()
        return result


@router.post("/{venture_id}/order-links", response_model=VentureOrderLinkResponse)
async def link_venture_order(
    venture_id: UUID, payload: VentureOrderLinkRequest, request: Request, response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureOrderLinkResponse:
    """Confirm an immutable case/order association; create no order or ledger record."""
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    scope = _reviewed_plan_cookie_scope(request)
    if payload.founder_confirmed is not True:
        raise _order_link_conflict()
    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await lock_owner_ledger(session, founder_id)
        # Serialize account closure, logout and epoch changes with this write,
        # then recheck the exact authenticated cookie and revocation barrier.
        sid, digest, _ = scope
        await session.execute(select(Founder.id).where(Founder.id == founder_id).with_for_update())
        await session.execute(select(AuthSession.id).where(
            AuthSession.id == sid, AuthSession.founder_id == founder_id,
            AuthSession.session_token_hash == digest,
        ).with_for_update())
        case = (await session.execute(select(VentureCase).where(
            VentureCase.founder_id == founder_id, VentureCase.venture_id == venture_id,
        ).with_for_update())).scalar_one_or_none()
        if case is None:
            raise _not_found()
        if await _current_reviewed_plan_scope(session, founder_id, venture_id, scope) != (payload.expected_case_revision, "active"):
            raise _order_link_conflict()
        order = (await session.execute(select(Order).where(
            Order.founder_id == founder_id, Order.id == payload.order_id,
        ).with_for_update())).scalar_one_or_none()
        if order is None:
            raise _not_found()
        if order.record_version != payload.expected_order_version:
            raise _order_link_conflict()
        if order.status not in ("confirmed", "fulfilled"):
            raise _order_link_conflict()
        statement = insert(VentureCaseLink).values(
            id=uuid4(), founder_id=founder_id, venture_id=venture_id,
            entity_type=_ORDER_LINK_TYPE, entity_id=order.id,
            case_revision=case.case_revision,
        ).on_conflict_do_nothing(constraint="uq_venture_case_links_entity").returning(VentureCaseLink.id)
        inserted = (await session.execute(statement)).scalar_one_or_none()
        link = (await session.execute(select(VentureCaseLink).where(
            VentureCaseLink.founder_id == founder_id, VentureCaseLink.venture_id == venture_id,
            VentureCaseLink.entity_type == _ORDER_LINK_TYPE, VentureCaseLink.entity_id == order.id,
        ))).scalar_one_or_none()
        # A link to another case remains hidden by composite RLS. Never
        # reassign it, disclose it, or silently treat it as a successful replay.
        if link is None:
            raise _order_link_conflict()
        if inserted is not None:
            session.add(AuditEvent(
                founder_id=founder_id, event_type="venture_order_linked", entity_type="venture_case_links",
                entity_id=str(link.id), payload_json={"case_revision": link.case_revision},
            ))
            await session.flush()
        if await _current_reviewed_plan_scope(session, founder_id, venture_id, scope) != (payload.expected_case_revision, "active"):
            raise _order_link_conflict()
        return VentureOrderLinkResponse(
            venture_id=venture_id, order_id=order.id, linked_case_revision=link.case_revision,
            already_linked=inserted is None,
        )


@router.post("/{venture_id}/orders", status_code=201, response_model=VentureOrderCreateResponse)
async def create_linked_venture_order(
    venture_id: UUID, payload: VentureOrderCreateRequest, request: Request, response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureOrderCreateResponse:
    """Atomically create an actual confirmed order and its reviewed saved-plan link."""
    require_adult_audience(request)
    # No synthetic hosted exception: this route is ordinary owner-only even
    # if a different test capability is ever present on the request.
    require_writes_allowed()
    if auth_test_write(request, founder_id):
        raise _order_link_conflict()
    response.headers["Cache-Control"] = "private, no-store"
    scope = _reviewed_plan_cookie_scope(request)
    if payload.founder_confirmed is not True:
        raise _order_link_conflict()
    for field, limit in ((payload.customer_label, 120), (payload.item, 160), (payload.unit, 30)):
        if not literal(field, limit) or re.search(r"https?://|www\.|[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|\d{7,}", field, re.I):
            raise _order_link_conflict()

    # Namespace by operation only, NOT case: replaying the same operation
    # against a different case must conflict, not generate a second order.
    op_id = f"case-order-{payload.operation_id.hex}"
    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await lock_owner_ledger(session, founder_id)
        sid, digest, _ = scope
        await session.execute(select(Founder.id).where(Founder.id == founder_id).with_for_update())
        await session.execute(select(AuthSession.id).where(
            AuthSession.id == sid, AuthSession.founder_id == founder_id,
            AuthSession.session_token_hash == digest,
        ).with_for_update())
        case = (await session.execute(select(VentureCase).where(
            VentureCase.founder_id == founder_id, VentureCase.venture_id == venture_id,
        ).with_for_update())).scalar_one_or_none()
        if case is None:
            raise _not_found()
        if await _current_reviewed_plan_scope(session, founder_id, venture_id, scope) != (payload.expected_case_revision, "active"):
            raise _order_link_conflict()
        if case.business_category not in {"food", "tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"}:
            raise _order_link_conflict()
        body = OrderCreateRequest(
            customer_label=payload.customer_label,
            items=[{"name": payload.item, "qty": payload.quantity, "unit": payload.unit}],
            total_amount_inr=Decimal(payload.total_paise) / Decimal(100),
            business_category=case.business_category,
            unit_label=payload.unit,
            status="confirmed",
            scheduled_for=payload.scheduled_for,
            operation_id=op_id,
        )
        # Canonical creator retains its exact replay comparison and audit
        # rules, including conflicts for divergent payloads or changed order.
        prior = (await session.execute(select(AuditEvent.id).where(
            AuditEvent.founder_id == founder_id, AuditEvent.event_type == "order_created",
            AuditEvent.operation_id == op_id,
        ).limit(2))).scalars().all()
        order = await _create_order_in_tx(session, body, request, founder_id,
                                          _validate_order_create(body), owner_ledger_locked=True)
        if order.status != "confirmed" or order.record_version != 1:
            raise _order_link_conflict()
        statement = insert(VentureCaseLink).values(
            id=uuid4(), founder_id=founder_id, venture_id=venture_id,
            entity_type=_ORDER_LINK_TYPE, entity_id=order.id, case_revision=case.case_revision,
        ).on_conflict_do_nothing(constraint="uq_venture_case_links_entity").returning(VentureCaseLink.id)
        # New creation and link share one transaction. A replay requires the
        # original link to exactly this case and revision; never reassign.
        inserted = None if prior else (await session.execute(statement)).scalar_one_or_none()
        if not prior and inserted is None:
            raise _order_link_conflict()
        link = (await session.execute(select(VentureCaseLink).where(
            VentureCaseLink.founder_id == founder_id, VentureCaseLink.venture_id == venture_id,
            VentureCaseLink.entity_type == _ORDER_LINK_TYPE, VentureCaseLink.entity_id == order.id,
        ))).scalar_one_or_none()
        if link is None or link.case_revision != payload.expected_case_revision:
            raise _order_link_conflict()
        if inserted is not None:
            session.add(AuditEvent(
                founder_id=founder_id, event_type="venture_order_linked", entity_type="venture_case_links",
                entity_id=str(link.id), payload_json={"case_revision": link.case_revision},
            ))
            await session.flush()
        if await _current_reviewed_plan_scope(session, founder_id, venture_id, scope) != (payload.expected_case_revision, "active"):
            raise _order_link_conflict()
        return VentureOrderCreateResponse(
            venture_id=venture_id, linked_case_revision=link.case_revision,
            order=order, already_linked=inserted is None,
        )


@router.patch(
    "/{venture_id}",
    response_model=VentureCaseResponse,
    summary="Update explicitly provided fields with optimistic case_revision concurrency (CASE-04/06)",
)
async def update_venture_case(
    venture_id: UUID,
    payload: VentureCaseUpdateRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureCaseResponse:
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(UTC)

    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        row = (
            await session.execute(
                select(VentureCase)
                .where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if row is None:
            raise _not_found()
        if row.case_revision != payload.expected_case_revision:
            raise _revision_conflict(row.case_revision)

        changed: list[str] = []
        if payload.label is not None:
            row.label = payload.label.strip()
            changed.append("label")
        if payload.entry_mode is not None:
            row.entry_mode = payload.entry_mode
            changed.append("entry_mode")
        if payload.business_category is not None:
            row.business_category = payload.business_category.strip().lower()
            changed.append("business_category")
        if payload.status is not None:
            row.status = payload.status
            changed.append("status")
        if "work_place" in payload.model_fields_set:
            row.work_place = payload.work_place.strip() if payload.work_place else None
            changed.append("work_place")
        if "sell_place" in payload.model_fields_set:
            row.sell_place = payload.sell_place.strip() if payload.sell_place else None
            changed.append("sell_place")
        if "channel" in payload.model_fields_set:
            row.channel = payload.channel.strip() if payload.channel else None
            changed.append("channel")
        if "authored_text" in payload.model_fields_set:
            row.authored_text = payload.authored_text
            changed.append("authored_text")
        if payload.confirmed_facts_patch is not None:
            merged = dict(row.confirmed_facts_json or {})
            merged.update(payload.confirmed_facts_patch)
            row.confirmed_facts_json = merged
            changed.append("confirmed_facts")

        row.case_revision += 1
        row.updated_at = now
        session.add(
            VentureCaseRevision(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=venture_id,
                case_revision=row.case_revision,
                event_kind="updated",
                changed_fields_json=sorted(changed),
                snapshot_json=_snapshot(row),
                created_at=now,
            )
        )
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="venture_case_updated",
                entity_type="venture_cases",
                entity_id=str(venture_id),
                payload_json={"case_revision": row.case_revision, "changed_fields": sorted(changed)},
            )
        )
        return _to_response(row)


@router.post(
    "/{venture_id}/revoke-scope",
    response_model=VentureCaseResponse,
    summary="Record withdrawn dependencies or pause/revoke a venture scope without wiping unrelated facts (CASE-06)",
)
async def revoke_venture_case_scope(
    venture_id: UUID,
    payload: VentureCaseRevokeScopeRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureCaseResponse:
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(UTC)

    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        row = (
            await session.execute(
                select(VentureCase)
                .where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if row is None:
            raise _not_found()
        if row.case_revision != payload.expected_case_revision:
            raise _revision_conflict(row.case_revision)

        withdrawn = list(row.withdrawn_dependencies_json or [])
        withdrawn.append(
            {
                "dependency_ids": list(dict.fromkeys(payload.withdrawn_dependency_ids)),
                "reason": payload.reason,
                "revoked_at": now.isoformat(),
                "at_revision": row.case_revision + 1,
            }
        )
        row.withdrawn_dependencies_json = withdrawn
        changed = ["withdrawn_dependencies"]
        if payload.next_status is not None:
            row.status = payload.next_status
            changed.append("status")
        row.case_revision += 1
        row.updated_at = now
        session.add(
            VentureCaseRevision(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=venture_id,
                case_revision=row.case_revision,
                event_kind="scope_revoked",
                changed_fields_json=sorted(changed),
                snapshot_json=_snapshot(row),
                created_at=now,
            )
        )
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="venture_case_scope_revoked",
                entity_type="venture_cases",
                entity_id=str(venture_id),
                payload_json={
                    "case_revision": row.case_revision,
                    "withdrawn_count": len(payload.withdrawn_dependency_ids),
                    "status": row.status,
                },
            )
        )
        return _to_response(row)


# --- Private Venture-Scoped Written Quotes & Bound Decision Receipt (EVID-06, EVID-10) ---


def _quote_effective_status(q: VentureWrittenQuote, as_of: date) -> str:
    if q.status == "withdrawn":
        return "withdrawn"
    if q.expires_on is not None and q.expires_on < as_of:
        return "expired"
    return q.status


def _quote_to_response(q: VentureWrittenQuote, as_of: date) -> VentureQuoteResponse:
    return VentureQuoteResponse(
        id=q.id,
        venture_id=q.venture_id,
        quote_code=q.quote_code,
        label=q.label,
        amount_paise=int(q.amount_paise),
        unit_label=q.unit_label,
        moq_packs=q.moq_packs,
        scope_district=q.scope_district,
        issued_on=q.issued_on,
        expires_on=q.expires_on,
        required=q.required,
        status=q.status,  # type: ignore[arg-type]
        effective_status=_quote_effective_status(q, as_of),  # type: ignore[arg-type]
        withdrawn_at=q.withdrawn_at,
        withdrawn_reason=q.withdrawn_reason,
        created_at=q.created_at,
    )


@router.post(
    "/{venture_id}/quotes",
    status_code=status.HTTP_201_CREATED,
    response_model=VentureQuoteResponse,
    summary="Persist a private written quote bound to owner + venture RLS (EVID-06)",
)
async def create_venture_quote(
    venture_id: UUID,
    payload: VentureQuoteCreateRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureQuoteResponse:
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(UTC)
    today = now.date()

    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        if auth_test_write(request, founder_id):
            await lock_owner_ledger(session, founder_id)
        case = (
            await session.execute(
                select(VentureCase).where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
            )
        ).scalar_one_or_none()
        if case is None:
            raise _not_found()
        if auth_test_write(request,founder_id) and case.status!="active":
            raise SahayakError(code="TEST_CASE_SCOPE_PAUSED",status_code=409,message_en="This test case is paused or revoked. Do not add a new quote.",message_te="ఈ పరీక్ష కేసు నిలిపివేయబడింది. కొత్త కోట్ నమోదు చేయవద్దు.",message_hi="यह परीक्षण मामला रोका गया है। नया भाव दर्ज न करें।")

        existing = (
            await session.execute(
                select(VentureWrittenQuote).where(
                    VentureWrittenQuote.founder_id == founder_id,
                    VentureWrittenQuote.venture_id == venture_id,
                    VentureWrittenQuote.quote_code == payload.quote_code.strip(),
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            if auth_test_write(request,founder_id) and existing.status=="active" and (existing.label,existing.amount_paise,existing.unit_label,existing.moq_packs,existing.scope_district,existing.issued_on,existing.expires_on,existing.required)==(payload.label.strip(),payload.amount_paise,payload.unit_label.strip() if payload.unit_label else None,payload.moq_packs,payload.scope_district.strip() if payload.scope_district else None,payload.issued_on or today,payload.expires_on,payload.required):
                return _quote_to_response(existing,today)
            raise SahayakError(
                code="QUOTE_CODE_EXISTS",
                message_en="A quote with this quote_code already exists for this venture.",
                message_te="ఈ వ్యాపార కేసులో ఈ కోడ్‌తో కోటేషన్ ఇప్పటికే ఉంది.",
                message_hi="इस कारोबार केस में इस कोड का कोटेशन पहले से मौजूद है।",
                status_code=status.HTTP_409_CONFLICT,
            )

        q = VentureWrittenQuote(
            id=uuid4(),
            founder_id=founder_id,
            venture_id=venture_id,
            quote_code=payload.quote_code.strip(),
            label=payload.label.strip(),
            amount_paise=payload.amount_paise,
            unit_label=payload.unit_label.strip() if payload.unit_label else None,
            moq_packs=payload.moq_packs,
            scope_district=payload.scope_district.strip() if payload.scope_district else None,
            issued_on=payload.issued_on or today,
            expires_on=payload.expires_on,
            required=payload.required,
            status="active",
            created_at=now,
            updated_at=now,
        )
        session.add(q)
        await session.flush()
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="venture_quote_recorded",
                entity_type="venture_written_quotes",
                entity_id=str(q.id),
                payload_json={"venture_id": str(venture_id), "quote_code": q.quote_code},
            )
        )
        return _quote_to_response(q, today)


@router.get(
    "/{venture_id}/quotes",
    response_model=VentureQuoteListResponse,
    summary="List venture-scoped written quotes with live expiry status (EVID-06/10)",
)
async def list_venture_quotes(
    venture_id: UUID,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureQuoteListResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    today = datetime.now(UTC).date()
    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        case = (
            await session.execute(
                select(VentureCase).where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
            )
        ).scalar_one_or_none()
        if case is None:
            raise _not_found()
        rows = (
            await session.execute(
                select(VentureWrittenQuote)
                .where(
                    VentureWrittenQuote.founder_id == founder_id,
                    VentureWrittenQuote.venture_id == venture_id,
                )
                .order_by(desc(VentureWrittenQuote.created_at))
            )
        ).scalars().all()
        return VentureQuoteListResponse(quotes=[_quote_to_response(r, today) for r in rows])


@router.post(
    "/{venture_id}/quotes/{quote_id}/withdraw",
    response_model=VentureQuoteResponse,
    summary="Withdraw a written quote and bump venture case_revision (EVID-10)",
)
async def withdraw_venture_quote(
    venture_id: UUID,
    quote_id: UUID,
    payload: VentureQuoteWithdrawRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> VentureQuoteResponse:
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(UTC)

    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        case = (
            await session.execute(
                select(VentureCase)
                .where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if case is None:
            raise _not_found()
        q = (
            await session.execute(
                select(VentureWrittenQuote)
                .where(
                    VentureWrittenQuote.id == quote_id,
                    VentureWrittenQuote.founder_id == founder_id,
                    VentureWrittenQuote.venture_id == venture_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if q is None:
            raise SahayakError(
                code="QUOTE_NOT_FOUND",
                message_en="Written quote not found.",
                message_te="కోటేషన్ కనుగొనబడలేదు.",
                message_hi="कोटेशन नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if auth_test_write(request,founder_id) and q.status=="withdrawn":
            if q.withdrawn_reason==payload.reason:
                return _quote_to_response(q,now.date())
            raise SahayakError(code="QUOTE_WITHDRAWAL_CONFLICT",status_code=409,message_en="This test quote was already withdrawn.",message_te="ఈ పరీక్ష కోట్ ఇప్పటికే తీసివేయబడింది.",message_hi="यह परीक्षण भाव पहले ही हटाया गया है।")
        q.status = "withdrawn"
        q.withdrawn_at = now
        q.withdrawn_reason = payload.reason
        q.updated_at = now

        withdrawn = list(case.withdrawn_dependencies_json or [])
        withdrawn.append(
            {
                "dependency_ids": [q.quote_code],
                "reason": payload.reason,
                "revoked_at": now.isoformat(),
                "at_revision": case.case_revision + 1,
            }
        )
        case.withdrawn_dependencies_json = withdrawn
        case.case_revision += 1
        case.updated_at = now
        session.add(
            VentureCaseRevision(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=venture_id,
                case_revision=case.case_revision,
                event_kind="scope_revoked",
                changed_fields_json=["withdrawn_dependencies"],
                snapshot_json=_snapshot(case),
                created_at=now,
            )
        )
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="venture_quote_withdrawn",
                entity_type="venture_written_quotes",
                entity_id=str(q.id),
                payload_json={
                    "venture_id": str(venture_id),
                    "quote_code": q.quote_code,
                    "case_revision": case.case_revision,
                },
            )
        )
        return _quote_to_response(q, now.date())


@router.post(
    "/{venture_id}/decision-receipt",
    response_model=DecisionReceiptBuildResponse,
    summary="Build a deterministic DecisionReceiptV1 bound directly to persisted venture facts & written quotes (EVID-06, EVID-10)",
)
async def build_venture_decision_receipt(
    venture_id: UUID,
    payload: VentureDecisionReceiptRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> DecisionReceiptBuildResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    eval_date = payload.as_of or datetime.now(UTC).date()

    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        case = (
            await session.execute(
                select(VentureCase).where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
            )
        ).scalar_one_or_none()
        if case is None:
            raise _not_found()
        quotes = (
            await session.execute(
                select(VentureWrittenQuote)
                .where(
                    VentureWrittenQuote.founder_id == founder_id,
                    VentureWrittenQuote.venture_id == venture_id,
                )
                .order_by(VentureWrittenQuote.created_at.asc())
            )
        ).scalars().all()

        confirmed_items: list[DecisionFactItem] = []
        for k, v in (case.confirmed_facts_json or {}).items():
            val_str = ", ".join(str(x) for x in v) if isinstance(v, list) else str(v)
            confirmed_items.append(
                DecisionFactItem(
                    key=str(k),
                    label=str(k).replace("_", " ").title(),
                    value=val_str[:240],
                    source="founder_stated",
                )
            )
        quote_inputs = [
            WrittenQuoteLineInput(
                quote_id=q.quote_code,
                label=q.label,
                amount_paise=int(q.amount_paise),
                scope_district=q.scope_district,
                expires_on=q.expires_on,
                status=_quote_effective_status(q, eval_date),  # type: ignore[arg-type]
                required=q.required,
            )
            for q in quotes
        ]
        build_req = DecisionReceiptBuildRequest(
            language_code=payload.language_code,
            entry_mode=case.entry_mode,  # type: ignore[arg-type]
            business_category=case.business_category,
            case_revision=case.case_revision,
            authored_text=case.authored_text,
            confirmed_facts=confirmed_items,
            policy_facts=payload.policy_facts,
            policy_rule_codes=payload.policy_rule_codes,
            include_category_rules=payload.include_category_rules,
            as_of=eval_date,
            written_quotes=quote_inputs,
            scenario=payload.scenario,
        )
    return build_deterministic_decision_receipt(build_req)
