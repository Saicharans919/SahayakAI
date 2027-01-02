"""Flow F04: Orders, inventory, Udhaar credit ledger, Plan Repair & dynamic Storefront."""

import re
from datetime import date, timedelta
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import desc, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.context import get_active_business_profile_in_tx
from app.core.auth_test_records import authorized as auth_test_write
from app.core.database import (
    ensure_founder_exists_in_tx,
    founder_rls_transaction,
    get_session_factory,
)
from app.core.exceptions import SahayakError
from app.core.features import require_feature
from app.core.guardrails import require_adult_audience, require_writes_allowed
from app.core.ledger import lock_owner_ledger
from app.core.reviewed_transport import (
    CREDIT_BASIS,
    CREDIT_BASIS_HEADER,
    DAILY_ACTION_BASIS,
    DAILY_ACTION_BASIS_HEADER,
)
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.ops import DailyAction, InventoryStock, Order, OrderLedgerEvent
from app.schemas.domain import (
    CustomerMessageRequest,
    CustomerMessageResponse,
    DailyActionItem,
    InventoryStockResponse,
    InventoryUpsertRequest,
    OrderCancelRequest,
    OrderCreateRequest,
    OrderLedgerEventReceipt,
    OrderLedgerEventRequest,
    OrderLedgerProjectionResponse,
    OrderLedgerReconcileResponse,
    OrderResponse,
    PlanRepairRequest,
    ShoppingListResponse,
    StorefrontPublicResponse,
    StorefrontPublishRequest,
    UdhaarEntryItem,
    UdhaarRecordRequest,
    UdhaarSettleRequest,
    UdhaarSummaryResponse,
)
from app.schemas.reviewed_material import ReviewedMaterialRequest, ReviewedMaterialResponse
from app.services.compiler.plan_repair import (
    apply_plan_repair_in_tx,
    build_plan_repair_tasks_hi,
    historical_repair_titles,
)
from app.services.compiler.reviewed_material import (
    MaterialHold,
    MaterialRow,
    OutputLine,
    reviewed_material,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.credit_read_projection import (
    CreditBasisUnclear,
    credit_rows_statement,
    project_credit_rows,
)
from app.services.finance.decimal_utils import ZERO, quantize_inr
from app.services.ops.order_ledger import (
    LedgerEventRecord,
    OrderLedgerRuleError,
    compute_order_event_digest,
    project_order_ledger,
    validate_new_order_event,
)

router = APIRouter(prefix="/ops", tags=["ops"])


def _build_udhaar_whatsapp_reminder(customer: str, outstanding: Decimal, lang_code: str) -> str:
    short = lang_code.split("-")[0].lower()
    if short == "hi":
        return (
            f"नमस्ते {customer} जी! आपके ₹{outstanding} बकाया (उधार) के लिए विनम्र अनुस्मारक। "
            "सुविधा अनुसार UPI या नकद भुगतान कर दें। धन्यवाद!"
        )
    if short == "kn":
        return (
            f"ನಮಸ್ಕಾರ {customer} ಅವರಿಗೆ! ₹{outstanding} ಬಾಕಿ ಮೊತ್ತವನ್ನು ದಯವಿಟ್ಟು ಅನುಕೂಲವಾದಾಗ "
            "UPI ಅಥವಾ ನಗದು ಮೂಲಕ ಪಾವತಿಸಿ. ಧನ್ಯವಾದಗಳು!"
        )
    if short == "ta":
        return (
            f"வணக்கம் {customer}! ₹{outstanding} நிலுவைத் தொகையை வசதியான நேரத்தில் "
            "UPI அல்லது பணமாக செலுத்தவும். நன்றி!"
        )
    if short == "ml":
        return (
            f"നമസ്കാരം {customer}! ₹{outstanding} ബാക്കി തുക സൗകര്യപ്രദമായ സമയത്ത് "
            "UPI വഴിയോ പണമായോ നൽകണമെന്ന് അഭ്യർത്ഥിക്കുന്നു. നന്ദി!"
        )
    if short == "en":
        return (
            f"Namaskaram {customer}! Gentle reminder for your pending balance of ₹{outstanding}. "
            "Please pay via UPI or cash at your convenience. Thank you!"
        )
    return (
        f"నమస్కారం {customer} గారు! మీ ₹{outstanding} బకాయి (ఉధార్) కోసం చిన్న రిమైండర్. "
        "వీలైనప్పుడు UPI లేదా నగదు ద్వారా చెల్లించండి. ధన్యవాదాలు!"
    )


@router.post(
    "/inventory",
    status_code=status.HTTP_201_CREATED,
    response_model=InventoryStockResponse,
    summary="Add or update material/ingredient stock-on-hand and per-unit quantity (F04)",
)
async def upsert_inventory_item(
    payload: InventoryUpsertRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> InventoryStockResponse:
    async with founder_rls_transaction(founder_id) as session:
        existing = (
            await session.execute(
                select(InventoryStock).where(
                    InventoryStock.founder_id == founder_id,
                    InventoryStock.ingredient_name == payload.ingredient_name.strip(),
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            row = InventoryStock(
                founder_id=founder_id,
                ingredient_name=payload.ingredient_name.strip(),
                unit=payload.unit.strip(),
                stock_on_hand=payload.stock_on_hand,
                per_meal_qty=payload.per_meal_qty,
                unit_cost=quantize_inr(payload.unit_cost_inr),
            )
            session.add(row)
            await session.flush()
        else:
            existing.unit = payload.unit.strip()
            existing.stock_on_hand = payload.stock_on_hand
            existing.per_meal_qty = payload.per_meal_qty
            existing.unit_cost = quantize_inr(payload.unit_cost_inr)
            existing.record_version += 1
            row = existing

        return InventoryStockResponse(
            id=row.id,
            ingredient_name=row.ingredient_name,
            unit=row.unit,
            stock_on_hand=Decimal(str(row.stock_on_hand)),
            per_meal_qty=Decimal(str(row.per_meal_qty)),
            unit_cost_inr=quantize_inr(row.unit_cost),
            record_version=row.record_version,
        )


@router.get(
    "/inventory",
    response_model=list[InventoryStockResponse],
    summary="List material/ingredient stock-on-hand and unit quantities under RLS (F04)",
)
async def list_inventory(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> list[InventoryStockResponse]:
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(InventoryStock)
                .where(InventoryStock.founder_id == founder_id)
                .order_by(InventoryStock.ingredient_name)
            )
        ).scalars().all()
        return [
            InventoryStockResponse(
                id=r.id,
                ingredient_name=r.ingredient_name,
                unit=r.unit,
                stock_on_hand=Decimal(str(r.stock_on_hand)),
                per_meal_qty=Decimal(str(r.per_meal_qty)),
                unit_cost_inr=quantize_inr(r.unit_cost),
                record_version=r.record_version,
            )
            for r in rows
        ]


def _order_operation_conflict() -> SahayakError:
    return SahayakError(
        code="ORDER_OPERATION_CONFLICT",
        message_en="This order reference already belongs to a different order.",
        message_te="ఈ ఆర్డర్ గుర్తింపు వేరే ఆర్డర్‌కు చెందినది.",
        message_hi="यह ऑर्डर संदर्भ किसी दूसरे ऑर्डर का है।",
        status_code=status.HTTP_409_CONFLICT,
    )


def _same_order_items(stored: object, requested: object) -> bool:
    # Compare JSONB values, not their serialized number representations. JSON
    # object key order is immaterial, array order matters, and booleans are
    # distinct from numbers (unlike Python equality, where True == 1).
    def same(left: object, right: object) -> bool:
        if isinstance(left, bool) or isinstance(right, bool):
            return isinstance(left, bool) and isinstance(right, bool) and left == right
        if isinstance(left, (int, float)) and isinstance(right, (int, float)):
            a, b = Decimal(str(left)), Decimal(str(right))
            return a.is_finite() and b.is_finite() and a == b
        if isinstance(left, dict) and isinstance(right, dict):
            return left.keys() == right.keys() and all(same(left[k], right[k]) for k in left)
        if isinstance(left, list) and isinstance(right, list):
            return len(left) == len(right) and all(same(a, b) for a, b in zip(left, right, strict=True))
        return (left is None and right is None) or (
            isinstance(left, str) and isinstance(right, str) and left == right
        )

    try:
        return same(stored, requested)
    except (ArithmeticError, RecursionError, TypeError, ValueError):
        return False


@router.post(
    "/orders",
    status_code=status.HTTP_201_CREATED,
    response_model=OrderResponse,
    summary="Create customer order with optional advance liability & Udhaar balance (F04)",
)
async def create_order(
    payload: OrderCreateRequest,
    request: Request,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OrderResponse:
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    amounts = _validate_order_create(payload)
    _, advance, _, udhaar_due = amounts
    op_id = payload.operation_id.strip() if payload.operation_id else None
    owner_ledger_locked = False
    async with founder_rls_transaction(founder_id) as session:
        if advance > ZERO or udhaar_due > ZERO or op_id is not None:
            await lock_owner_ledger(session, founder_id)
            owner_ledger_locked = True
        return await _create_order_in_tx(session, payload, request, founder_id, amounts,
                                          owner_ledger_locked=owner_ledger_locked)


def _validate_order_create(payload: OrderCreateRequest) -> tuple[Decimal, Decimal, Decimal, Decimal]:
    total = quantize_inr(payload.total_amount_inr)
    advance = quantize_inr(payload.advance_paid_inr)
    amount_paid = quantize_inr(payload.amount_paid_inr)
    udhaar_due = quantize_inr(payload.udhaar_due_inr)
    if udhaar_due > ZERO:
        require_feature("ENABLE_UDHAAR")
    if advance + amount_paid + udhaar_due > total:
        raise SahayakError(
            code="ORDER_PAYMENT_EXCEEDS_TOTAL",
            message_en="Advance, paid amount, and Udhaar due cannot exceed the order total.",
            message_te="అడ్వాన్స్, చెల్లించిన మొత్తం, బాకీ కలిపి ఆర్డర్ మొత్తం కంటే ఎక్కువ కాకూడదు.",
            message_hi="एडवांस, भुगतान और उधार का जोड़ ऑर्डर की कुल रकम से अधिक नहीं हो सकता।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    return total, advance, amount_paid, udhaar_due


async def _create_order_in_tx(
    session: AsyncSession, payload: OrderCreateRequest, request: Request, founder_id: UUID,
    amounts: tuple[Decimal, Decimal, Decimal, Decimal], *, owner_ledger_locked: bool,
) -> OrderResponse:
    """Canonical order creation/replay inside a caller-owned atomic transaction.

    Caller acquires the owner ledger lock before shared monetary/idempotent work.
    """
    total, advance, amount_paid, udhaar_due = amounts
    customer_label = payload.customer_label.strip()
    op_id = payload.operation_id.strip() if payload.operation_id else None
    requested_schedule = payload.scheduled_for.isoformat() if payload.scheduled_for is not None else None
    if (advance > ZERO or udhaar_due > ZERO or op_id is not None) and not owner_ledger_locked:
        raise RuntimeError("Canonical monetary/idempotent order creation requires the owner ledger lock")

    if op_id is not None:
        prior_audits = (
            await session.execute(
                select(AuditEvent)
                .where(
                    AuditEvent.founder_id == founder_id,
                    AuditEvent.event_type == "order_created",
                    AuditEvent.operation_id == op_id,
                )
                .limit(2)
            )
        ).scalars().all()
        if prior_audits:
            if len(prior_audits) != 1:
                raise _order_operation_conflict()
            prior_audit = prior_audits[0]
            prior_payload = prior_audit.payload_json
            if (
                prior_audit.entity_type != "orders"
                or not isinstance(prior_audit.entity_id, str)
                or not isinstance(prior_payload, dict)
                or prior_payload.get("status") != payload.status
            ):
                raise _order_operation_conflict()
            try:
                prior_order_id = UUID(prior_audit.entity_id)
            except ValueError:
                raise _order_operation_conflict() from None
            existing_order = (
                await session.execute(
                    select(Order).where(
                        Order.founder_id == founder_id,
                        Order.id == prior_order_id,
                    )
                )
            ).scalar_one_or_none()
            if existing_order is None:
                raise _order_operation_conflict()
            try:
                same_amounts = (
                    quantize_inr(existing_order.total_amount) == total
                    and quantize_inr(existing_order.advance_paid) == advance
                    and quantize_inr(existing_order.amount_paid) == amount_paid
                    and quantize_inr(existing_order.udhaar_due) == udhaar_due
                )
            except (ArithmeticError, TypeError, ValueError):
                raise _order_operation_conflict() from None
            if (
                existing_order.id != prior_order_id
                or existing_order.founder_id != founder_id
                or existing_order.customer_label != customer_label
                or not same_amounts
                or not _same_order_items(existing_order.items_json, payload.items)
                or existing_order.unit_label != payload.unit_label
                or existing_order.business_category != payload.business_category
                or existing_order.udhaar_due_date != payload.udhaar_due_date
                or existing_order.customer_phone_hint != payload.customer_phone_hint
                or existing_order.status not in ("draft", "confirmed", "fulfilled", "cancelled", "refunded")
                # Older audit rows lack the original nullable requested date.
                # Match explicit dates to the stored date, but preserve legacy
                # ordinary omitted-date retries without deriving today's date.
                or ("scheduled_for_requested" in prior_payload
                    and prior_payload["scheduled_for_requested"] != requested_schedule)
                or ((payload.scheduled_for is not None or auth_test_write(request, founder_id))
                    and existing_order.scheduled_for != payload.scheduled_for)
            ):
                raise _order_operation_conflict()
            return OrderResponse(
                id=existing_order.id,
                customer_label=existing_order.customer_label,
                items=existing_order.items_json,
                total_amount_inr=quantize_inr(existing_order.total_amount),
                advance_paid_inr=quantize_inr(existing_order.advance_paid),
                business_category=existing_order.business_category,
                unit_label=existing_order.unit_label,
                amount_paid_inr=quantize_inr(existing_order.amount_paid),
                udhaar_due_inr=quantize_inr(existing_order.udhaar_due),
                udhaar_due_date=existing_order.udhaar_due_date,
                status=existing_order.status,  # type: ignore[arg-type]
                record_version=existing_order.record_version,
                scheduled_for=existing_order.scheduled_for,
            )
    order = Order(
        founder_id=founder_id,
        customer_label=customer_label,
        items_json=payload.items,
        total_amount=total,
        advance_paid=advance,
        business_category=payload.business_category,
        unit_label=payload.unit_label,
        amount_paid=amount_paid,
        udhaar_due=udhaar_due,
        udhaar_due_date=payload.udhaar_due_date,
        customer_phone_hint=payload.customer_phone_hint,
        status=payload.status,
        scheduled_for=payload.scheduled_for or date.today(),
    )
    session.add(order)
    await session.flush()

    if advance > ZERO:
        session.add(
            Transaction(
                founder_id=founder_id,
                operation_id=f"op_adv_{op_id[:100]}" if op_id else f"op_adv_{order.id.hex[:12]}",
                txn_type="advance",
                amount=advance,
                currency="INR",
                committed_status="committed",
                order_id=order.id,
                counterparty_label=order.customer_label,
                note=f"Customer advance liability ({order.customer_label})",
            )
        )

    if udhaar_due > ZERO:
        session.add(
            Transaction(
                founder_id=founder_id,
                operation_id=f"op_udh_{op_id[:100]}" if op_id else f"op_udh_{order.id.hex[:12]}",
                txn_type="udhaar_sale",
                amount=udhaar_due,
                currency="INR",
                committed_status="committed",
                order_id=order.id,
                is_udhaar=True,
                counterparty_label=order.customer_label,
                note=f"Credit sale (Udhaar) for {order.customer_label}",
            )
        )

    session.add(
        AuditEvent(
            founder_id=founder_id,
            event_type="order_created",
            entity_type="orders",
            entity_id=str(order.id),
            operation_id=op_id,
            payload_json={
                "status": order.status,
                "scheduled_for_requested": requested_schedule,
                "business_category": order.business_category,
                "total_amount_inr": str(total),
                "udhaar_due_inr": str(udhaar_due),
            },
        )
    )

    return OrderResponse(
        id=order.id,
        customer_label=order.customer_label,
        items=order.items_json,
        total_amount_inr=total,
        advance_paid_inr=advance,
        business_category=order.business_category,
        unit_label=order.unit_label,
        amount_paid_inr=amount_paid,
        udhaar_due_inr=udhaar_due,
        udhaar_due_date=order.udhaar_due_date,
        status=order.status,  # type: ignore[arg-type]
        record_version=order.record_version,
        scheduled_for=order.scheduled_for,
    )


@router.get(
    "/orders",
    response_model=list[OrderResponse],
    summary="List founder's customer orders under RLS (F04)",
)
async def list_orders(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> list[OrderResponse]:
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(Order)
                .where(Order.founder_id == founder_id)
                .order_by(desc(Order.created_at))
            )
        ).scalars().all()
        return [
            OrderResponse(
                id=r.id,
                customer_label=r.customer_label,
                items=r.items_json,
                total_amount_inr=quantize_inr(r.total_amount),
                advance_paid_inr=quantize_inr(r.advance_paid),
                business_category=r.business_category,
                unit_label=r.unit_label,
                amount_paid_inr=quantize_inr(r.amount_paid),
                udhaar_due_inr=quantize_inr(r.udhaar_due),
                udhaar_due_date=r.udhaar_due_date,
                status=r.status,  # type: ignore[arg-type]
                record_version=r.record_version,
                scheduled_for=r.scheduled_for,
            )
            for r in rows
        ]


@router.post(
    "/orders/{order_id}/cancel",
    response_model=None,
    status_code=status.HTTP_409_CONFLICT,
    summary="Legacy cancellation: review required; no order or stock changes",
    responses={
        409: {"description": "ORDER_CANCEL_REVIEW_REQUIRED; no records are inspected or changed."}
    },
)
async def cancel_order(
    order_id: UUID,
    payload: OrderCancelRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> None:
    # Clients may still send the former shape. It is not evidence of a payment allocation,
    # a refund decision or a stock disposition. Do not inspect the order or mutate anything.
    raise SahayakError(
        code="ORDER_CANCEL_REVIEW_REQUIRED",
        message_en="Cancellation is unavailable. Review the order; nothing was changed.",
        message_te="ఇక్కడ ఆర్డర్ రద్దు చేయలేరు. వివరాలు చూసుకోండి. ఏమీ మారలేదు.",
        message_hi="यहाँ ऑर्डर रद्द नहीं किया जा सकता। ऑर्डर की जानकारी देखें। कुछ भी नहीं बदला।",
        status_code=status.HTTP_409_CONFLICT,
    )


# --- Append-Only Udhaar (Money Owed to Me) Ledger (Gated by ENABLE_UDHAAR) ---


@router.get(
    "/udhaar",
    response_model=UdhaarSummaryResponse,
    summary="List open Udhaar (Money Owed to Me) balances & polite WhatsApp reminders",
)
async def get_udhaar_summary(
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> UdhaarSummaryResponse:
    require_feature("ENABLE_UDHAAR")
    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        rows = (await session.execute(credit_rows_statement(founder_id))).all()
    try:
        balances = project_credit_rows(founder_id, rows)
    except CreditBasisUnclear:
        raise SahayakError(
            code="UDHAAR_BALANCE_REVIEW_REQUIRED",
            message_en="The recorded payments and reversals do not establish the outstanding amounts. Check the original entries.",
            message_te="చెల్లింపులు, వెనక్కి తీసుకున్న నమోదులు సరిపోలడం లేదు. అసలు నమోదులు చూడండి.",
            message_hi="दर्ज भुगतान और वापस ली गई प्रविष्टियों से बकाया साफ़ नहीं है। मूल प्रविष्टियाँ जाँचें।",
            status_code=status.HTTP_409_CONFLICT,
        ) from None

    entries: list[UdhaarEntryItem] = []
    total_owed = ZERO
    for txn, settled_amt, outstanding in balances:
        customer = txn.counterparty_label or "Customer"
        total_owed += outstanding
        entries.append(
            UdhaarEntryItem(
                txn_id=txn.id,
                customer_label=customer,
                original_amount_inr=txn.amount,
                settled_amount_inr=settled_amt,
                outstanding_inr=outstanding,
                created_at=txn.created_at,
                needs_review=False,
                over_settled_discrepancy_inr=ZERO,
                # Read-only historical balances never create collection instructions.
                whatsapp_reminder_text="",
            )
        )
    response.headers[CREDIT_BASIS_HEADER] = CREDIT_BASIS

    open_count = sum(1 for e in entries if e.outstanding_inr > ZERO)
    return UdhaarSummaryResponse(
        total_owed_to_me_inr=total_owed,
        open_accounts_count=open_count,
        entries=entries,
    )


@router.post(
    "/udhaar/record",
    status_code=status.HTTP_201_CREATED,
    response_model=UdhaarEntryItem,
    summary="Record append-only customer Udhaar (credit sale) entry (gated by ENABLE_UDHAAR)",
)
async def record_udhaar_credit(
    payload: UdhaarRecordRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> UdhaarEntryItem:
    require_feature("ENABLE_UDHAAR")
    def exact_paise(value: Decimal) -> bool:
        return (
            isinstance(value, Decimal)
            and value.is_finite()
            and ZERO < value <= Decimal("9999999999.99")
            and value == value.quantize(Decimal("0.01"))
        )

    def conflict() -> SahayakError:
        return SahayakError(
            code="UDHAAR_OPERATION_CONFLICT",
            message_en="This reference belongs to a different entry. Nothing was changed.",
            message_te="ఈ గుర్తింపు ఇంకో నమోదుకు ఉంది. ఏ మార్పూ చేయలేదు.",
            message_hi="यह संदर्भ किसी दूसरी प्रविष्टि का है। कुछ नहीं बदला।",
            status_code=status.HTTP_409_CONFLICT,
        )

    def balance_hold() -> SahayakError:
        return SahayakError(
            code="UDHAAR_BALANCE_REVIEW_REQUIRED",
            message_en="The linked records need checking before showing a balance.",
            message_te="బాకీ మొత్తం చెప్పే ముందు చెల్లింపు వివరాలు చూసుకోవాలి.",
            message_hi="बकाया बताने से पहले भुगतान की प्रविष्टियाँ जाँचनी होंगी।",
            status_code=status.HTTP_409_CONFLICT,
        )

    customer = payload.customer_label.strip()
    if not customer or not exact_paise(payload.amount_inr):
        raise SahayakError(
            code="UDHAAR_RECORD_INPUT_REQUIRED",
            message_en="Enter a customer label and an exact positive amount in rupees and paise.",
            message_te="కస్టమర్ పేరు, ఇవ్వాల్సిన మొత్తం రూపాయలు, పైసల్లో నమోదు చేయండి.",
            message_hi="ग्राहक का नाम और सही रकम रुपये और पैसे में लिखें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )
    amt = quantize_inr(payload.amount_inr)
    note = (payload.note or "").strip() or f"Udhaar due from {customer}"

    async with founder_rls_transaction(founder_id) as session:
        await lock_owner_ledger(session, founder_id)
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        existing = (
            await session.execute(
                select(Transaction)
                .where(
                    Transaction.founder_id == founder_id,
                    Transaction.operation_id == payload.operation_id,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            if not (
                existing.founder_id == founder_id
                and existing.txn_type == "udhaar_sale"
                and existing.order_id == payload.order_id
                and existing.amount == amt
                and existing.counterparty_label == customer
                and existing.note is not None
                and existing.note.strip() == note
            ):
                raise conflict()
            if not (
                existing.is_udhaar is True
                and existing.currency == "INR"
                and existing.committed_status == "committed"
                and existing.reverses_txn_id is None
                and existing.udhaar_settled_for_txn_id is None
            ):
                raise balance_hold()

            # A retry is a read of this sale now, not a replay of its original face value.
            # An owner-local old settlement with no target cannot be allocated by customer name.
            linked = (
                await session.execute(
                    select(Transaction)
                    .where(
                        Transaction.founder_id == founder_id,
                        (Transaction.udhaar_settled_for_txn_id == existing.id)
                        | (
                            (Transaction.txn_type == "udhaar_settlement")
                            & Transaction.udhaar_settled_for_txn_id.is_(None)
                        ),
                    )
                )
            ).scalars().all()
            if any(
                row.founder_id != founder_id
                or row.txn_type != "udhaar_settlement"
                or row.udhaar_settled_for_txn_id != existing.id
                or row.order_id != existing.order_id
                or row.is_udhaar is not True
                or row.currency != "INR"
                or row.committed_status != "committed"
                or row.reverses_txn_id is not None
                or not exact_paise(row.amount)
                for row in linked
            ):
                raise balance_hold()
            reversal = (
                await session.execute(
                    select(Transaction.id).where(
                        Transaction.founder_id == founder_id,
                        Transaction.reverses_txn_id.in_([existing.id, *(row.id for row in linked)]),
                    ).limit(1)
                )
            ).scalar_one_or_none()
            settled = sum((row.amount for row in linked), ZERO)
            if reversal is not None or settled > amt:
                raise balance_hold()
            txn = existing
        else:
            if payload.order_id is not None:
                # This contract has no line allocation or reviewed order version. Do not
                # look up the submitted order, guess it is owed, or expose its existence.
                raise SahayakError(
                    code="UDHAAR_ORDER_ALLOCATION_REVIEW_REQUIRED",
                    message_en="Review the order and its credit allocation first. No entry was made.",
                    message_te="ముందుగా ఆర్డర్‌లో ఎంత బాకీ ఉందో చూసుకోండి. కొత్త నమోదు చేయలేదు.",
                    message_hi="पहले ऑर्डर में दर्ज उधार का हिस्सा जाँचें। कोई प्रविष्टि नहीं हुई।",
                    status_code=status.HTTP_428_PRECONDITION_REQUIRED,
                )
            txn = Transaction(
                founder_id=founder_id,
                operation_id=payload.operation_id,
                txn_type="udhaar_sale",
                amount=amt,
                currency="INR",
                committed_status="committed",
                order_id=None,
                is_udhaar=True,
                counterparty_label=customer,
                note=note,
            )
            session.add(txn)
            try:
                await session.flush()
            except IntegrityError as exc:
                diagnostics = (exc.orig, getattr(exc.orig, "__cause__", None))
                if not any(
                    getattr(err, "constraint_name", None) == "uq_transactions_founder_operation"
                    or getattr(getattr(err, "diag", None), "constraint_name", None)
                    == "uq_transactions_founder_operation"
                    for err in diagnostics
                ):
                    raise
                raise conflict() from exc
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type="udhaar_recorded",
                    entity_type="transactions",
                    entity_id=str(txn.id),
                    operation_id=payload.operation_id,
                    payload_json={"customer_label": customer, "amount_inr": str(amt)},
                )
            )
            settled = ZERO
        # Build this review in the transaction from the selected owner's current row.
        outstanding = amt - settled
        return UdhaarEntryItem(
            txn_id=txn.id,
            customer_label=customer,
            original_amount_inr=amt,
            settled_amount_inr=settled,
            outstanding_inr=outstanding,
            created_at=txn.created_at,
            whatsapp_reminder_text=_build_udhaar_whatsapp_reminder(
                customer, outstanding, founder.preferred_language
            ),
        )


@router.post(
    "/udhaar/{txn_id}/settle",
    status_code=status.HTTP_201_CREATED,
    response_model=UdhaarEntryItem,
    summary="Append linked Udhaar settlement transaction (preserves append-only ledger)",
)
async def settle_udhaar_credit(
    txn_id: UUID,
    payload: UdhaarSettleRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> UdhaarEntryItem:
    require_feature("ENABLE_UDHAAR")

    def exact_paise(value: Decimal) -> bool:
        # Same envelope as Numeric(12, 2); do not round an unreviewed amount.
        return (
            isinstance(value, Decimal)
            and value.is_finite()
            and ZERO < value <= Decimal("9999999999.99")
            and value == value.quantize(Decimal("0.01"))
        )

    def review_hold() -> SahayakError:
        return SahayakError(
            code="UDHAAR_BALANCE_REVIEW_REQUIRED",
            message_en="Check the linked credit and payment records. No new settlement was recorded.",
            message_te="బాకీ, చెల్లింపు వివరాలు చూసుకోండి. కొత్త చెల్లింపు నమోదు కాలేదు.",
            message_hi="उधार और भुगतान का हिसाब जाँचें। नया भुगतान दर्ज नहीं हुआ।",
            status_code=status.HTTP_409_CONFLICT,
        )

    if not exact_paise(payload.amount_inr):
        raise SahayakError(
            code="UDHAAR_INVALID_AMOUNT",
            message_en="Enter a positive amount in rupees and paise without rounding.",
            message_te="చెల్లింపు మొత్తాన్ని రూపాయలు, పైసల్లో సరిగ్గా నమోదు చేయండి.",
            message_hi="रकम सही रुपये और पैसे में दर्ज करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )
    settle_amt = quantize_inr(payload.amount_inr)

    async with founder_rls_transaction(founder_id) as session:
        await lock_owner_ledger(session, founder_id)
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        orig = (
            await session.execute(
                select(Transaction)
                .where(
                    Transaction.id == txn_id,
                    Transaction.founder_id == founder_id,
                    Transaction.txn_type == "udhaar_sale",
                )
            )
        ).scalar_one_or_none()
        if orig is None:
            raise SahayakError(
                code="UDHAAR_NOT_FOUND",
                message_en="Udhaar credit entry not found.",
                message_te="బాకీ వివరాలు కనిపించలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        def valid_money_row(row: Transaction) -> bool:
            return (
                row.founder_id == founder_id
                and row.is_udhaar is True
                and row.currency == "INR"
                and row.committed_status == "committed"
                and row.reverses_txn_id is None
                and exact_paise(row.amount)
            )

        if not valid_money_row(orig) or orig.udhaar_settled_for_txn_id is not None:
            raise review_hold()
        existing = (
            await session.execute(
                select(Transaction).where(
                    Transaction.founder_id == founder_id,
                    Transaction.operation_id == payload.operation_id,
                )
            )
        ).scalar_one_or_none()
        if existing is not None and not (
            valid_money_row(existing)
            and existing.txn_type == "udhaar_settlement"
            and existing.udhaar_settled_for_txn_id == orig.id
            and existing.order_id == orig.order_id
            and existing.amount == settle_amt
        ):
            raise SahayakError(
                code="UDHAAR_OPERATION_CONFLICT",
                message_en="This reference already belongs to a different entry. Nothing was changed.",
                message_te="ఈ గుర్తింపు ఇంకో నమోదుకు ఉంది. ఏ మార్పూ చేయలేదు.",
                message_hi="यह संदर्भ किसी दूसरी प्रविष्टि का है। कुछ नहीं बदला।",
                status_code=status.HTTP_409_CONFLICT,
            )

        # Null-linked historical settlements cannot safely be assigned by label or order.
        # Deliberately hold this owner's new append rather than guessing which sale they reduced.
        linked = (
            await session.execute(
                select(Transaction)
                .where(
                    Transaction.founder_id == founder_id,
                    (
                        (Transaction.udhaar_settled_for_txn_id == orig.id)
                        | (
                            (Transaction.txn_type == "udhaar_settlement")
                            & Transaction.udhaar_settled_for_txn_id.is_(None)
                        )
                    ),
                )
            )
        ).scalars().all()
        if any(
            not valid_money_row(row)
            or row.txn_type != "udhaar_settlement"
            or row.udhaar_settled_for_txn_id != orig.id
            or row.order_id != orig.order_id
            for row in linked
        ):
            raise review_hold()
        # Reversal writers need not mark a reversal is_udhaar=True. Look up actual links.
        reversed_row = (
            await session.execute(
                select(Transaction.id)
                .where(
                    Transaction.founder_id == founder_id,
                    Transaction.reverses_txn_id.in_([orig.id, *(row.id for row in linked)]),
                )
                .limit(1)
            )
        ).scalar_one_or_none()
        orig_amt = quantize_inr(orig.amount)
        total_settled = sum((row.amount for row in linked), ZERO)
        if (
            reversed_row is not None
            or total_settled > orig_amt
            or (existing is not None and not any(row.id == existing.id for row in linked))
        ):
            raise review_hold()
        outstanding = orig_amt - total_settled
        if existing is None:
            if settle_amt > outstanding:
                raise SahayakError(
                    code="UDHAAR_EXCEEDS_OUTSTANDING",
                    message_en="This amount exceeds the remaining recorded balance. Nothing was changed.",
                    message_te="ఈ మొత్తం మిగిలిన బాకీ కంటే ఎక్కువ. ఏ మార్పూ చేయలేదు.",
                    message_hi="यह रकम दर्ज बाकी से ज़्यादा है। कुछ नहीं बदला।",
                    status_code=status.HTTP_409_CONFLICT,
                )
            session.add(
                Transaction(
                    founder_id=founder_id,
                    operation_id=payload.operation_id,
                    txn_type="udhaar_settlement",
                    amount=settle_amt,
                    currency="INR",
                    committed_status="committed",
                    order_id=orig.order_id,
                    is_udhaar=True,
                    counterparty_label=orig.counterparty_label,
                    udhaar_settled_for_txn_id=orig.id,
                    note=payload.note or f"Udhaar payment received from {orig.counterparty_label}",
                )
            )
            try:
                await session.flush()
            except IntegrityError as exc:
                # A writer outside this locked path might have taken the same unique reference.
                # Let the transaction roll back; never turn an unverified race into a success.
                diagnostics = (exc.orig, getattr(exc.orig, "__cause__", None))
                if not any(
                    getattr(err, "constraint_name", None) == "uq_transactions_founder_operation"
                    or getattr(getattr(err, "diag", None), "constraint_name", None)
                    == "uq_transactions_founder_operation"
                    for err in diagnostics
                ):
                    raise
                raise SahayakError(
                    code="UDHAAR_OPERATION_CONFLICT",
                    message_en="This payment reference has changed. Review the recorded entry.",
                    message_te="ఈ చెల్లింపు గుర్తింపును మళ్లీ చూసుకోండి.",
                    message_hi="इस भुगतान के संदर्भ को दोबारा जाँचें।",
                    status_code=status.HTTP_409_CONFLICT,
                ) from exc
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type="udhaar_settled",
                    entity_type="transactions",
                    entity_id=str(orig.id),
                    operation_id=payload.operation_id,
                    payload_json={"settled_amount_inr": str(settle_amt)},
                )
            )
            total_settled += settle_amt
            outstanding -= settle_amt
        customer = orig.counterparty_label or "Customer"
        lang = founder.preferred_language

    return UdhaarEntryItem(
        txn_id=orig.id,
        customer_label=customer,
        original_amount_inr=orig_amt,
        settled_amount_inr=total_settled,
        outstanding_inr=outstanding,
        created_at=orig.created_at,
        whatsapp_reminder_text=_build_udhaar_whatsapp_reminder(customer, outstanding, lang),
    )


@router.get(
    "/shopping-list",
    response_model=ShoppingListResponse,
    summary="Legacy shopping list: review required; no aggregate or estimate is returned",
    deprecated=True,
    responses={409: {"description": "Use a deliberately scoped material preview. No total or items are returned."}},
)
async def get_shopping_list(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    override_meals: int | None = None,
) -> ShoppingListResponse:
    # The legacy response cannot distinguish no need from unverified scope.
    # Neither override_meals nor unrelated confirmed orders witness a recipe.
    raise _shopping_review("SHOPPING_TARGET_AND_RECIPE_REQUIRED")


def _shopping_review(reason: str) -> SahayakError:
    return SahayakError(code=reason, status_code=409,
        message_en="Review the dated order line, material and recipe together before calculating a need.",
        message_te="అవసరాన్ని లెక్కించే ముందు తేదీ, ఆర్డర్‌లోని వస్తువు, సామగ్రి, ఒక్కో వస్తువుకు కావాల్సిన పరిమాణం చూసుకోండి.",
        message_hi="ज़रूरत की गणना से पहले तारीख, ऑर्डर की चीज़, सामग्री और उसके लिए सही अनुपात जाँचें।")


@router.post("/shopping-list", response_model=ReviewedMaterialResponse,
             responses={409: {"description": "The selected records, units, or exact recipe cannot support this comparison."}},
             summary="Read-only material check for an explicitly selected order line and stated recipe")
async def preview_material_need(body: ReviewedMaterialRequest,
        founder_id: Annotated[UUID, Depends(get_current_founder_id)], response: Response) -> ReviewedMaterialResponse:
    # One owner and two exact current revision witnesses. This does NOT establish
    # a venture relationship; the material/recipe/site alignment is founder-reported.
    async with founder_rls_transaction(founder_id) as session:
        line = Order.items_json[body.line_index]
        # Read both witnesses in one statement: no half-new, half-old projection.
        found = (await session.execute(select(line["name"].astext.label("item"),line["unit"].astext.label("output_unit"),
            line["qty"].astext.label("qty"),InventoryStock.ingredient_name.label("material_name"),
            InventoryStock.unit.label("material_unit"),InventoryStock.stock_on_hand)
            .select_from(Order).join(InventoryStock, InventoryStock.founder_id==Order.founder_id)
            .where(Order.founder_id==founder_id,Order.id==body.order_id,
                   Order.record_version==body.order_version,Order.status=="confirmed",Order.scheduled_for==body.work_day,
                   # Ordinary event-ledger handover need not update the legacy
                   # Order.status. Never admit a preparation check afterward.
                   ~select(OrderLedgerEvent.id).where(
                       OrderLedgerEvent.founder_id==founder_id, OrderLedgerEvent.order_id==Order.id,
                       OrderLedgerEvent.event_type=="handover_settlement",
                   ).exists(),
                   InventoryStock.founder_id==founder_id,InventoryStock.id==body.stock_id,
                   InventoryStock.record_version==body.stock_version))).one_or_none()
        if found is None:raise _shopping_review("SHOPPING_RECORDS_REVIEW_REQUIRED")
    try:
        result=reviewed_material(body,OutputLine(found.item,found.output_unit,found.qty),
                                MaterialRow(found.material_name,found.material_unit,found.stock_on_hand))
    except MaterialHold as exc:
        raise _shopping_review(str(exc)) from exc
    response.headers["Cache-Control"]="private, no-store"
    return result


@router.post(
    "/messages",
    response_model=CustomerMessageResponse,
    summary="Generate ready-to-share domain-aware Telugu/English customer messages (F04)",
)
async def generate_customer_message(
    payload: CustomerMessageRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> CustomerMessageResponse:
    _ = founder_id
    pack = get_domain_pack(payload.business_category)
    unit_en = pack.unit_label
    unit_te = pack.localized_unit("te")
    unit_hi = pack.localized_unit("hi")
    amt = quantize_inr(payload.amount_inr)

    if payload.message_type == "order_confirmed":
        te = (
            f"నమస్కారం {payload.customer_name} గారు! మీ {payload.qty} {unit_te} ఆర్డర్ "
            f"(₹{amt}) నిర్ధారించబడింది."
        )
        en = (
            f"Namaskaram {payload.customer_name}! Your order of {payload.qty} {unit_en}(s) "
            f"(₹{amt}) is confirmed."
        )
        hi = (
            f"नमस्ते {payload.customer_name} जी! आपका {payload.qty} {unit_hi} का ऑर्डर "
            f"(₹{amt}) पक्का हो गया है।"
        )
    elif payload.message_type == "advance_receipt":
        te = (
            f"ధన్యవాదాలు {payload.customer_name} గారు! మీ ₹{amt} అడ్వాన్స్ అందింది. "
            f"సమయానికి మీ {unit_te} సిద్ధంగా ఉంటుంది."
        )
        en = f"Thank you {payload.customer_name}! Received ₹{amt} advance for your {unit_en}(s)."
        hi = (
            f"धन्यवाद {payload.customer_name} जी! आपका ₹{amt} एडवांस मिल गया है। "
            f"समय पर आपका {unit_hi} तैयार मिलेगा।"
        )
    else:
        te = (
            f"నమస్కారం {payload.customer_name} గారు! మీ {payload.qty} {unit_te} సిద్ధంగా ఉన్నాయి. "
            "దయచేసి తీసుకువెళ్లండి."
        )
        en = f"Namaskaram {payload.customer_name}! Your {payload.qty} {unit_en}(s) are ready."
        hi = (
            f"नमस्ते {payload.customer_name} जी! आपका {payload.qty} {unit_hi} तैयार है। "
            "कृपया आकर ले जाएँ।"
        )

    return CustomerMessageResponse(message_te=te, message_en=en, message_hi=hi)


@router.get(
    "/daily-actions",
    response_model=list[DailyActionItem],
    summary="Return tomorrow's top 3 Plan Repair daily actions under RLS (F04)",
)
async def get_daily_actions(
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    action_date: date | None = None,
) -> list[DailyActionItem]:
    target = action_date or (date.today() + timedelta(days=1))
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(DailyAction.id, DailyAction.action_date, DailyAction.rank, DailyAction.trigger_event, DailyAction.status)
                .where(
                    DailyAction.founder_id == founder_id,
                    DailyAction.action_date == target,
                    DailyAction.status != "replaced",
                )
                .order_by(DailyAction.rank)
            )
        ).all()
        result = []
        for r in rows:
            te_title, en_title, hi_title = historical_repair_titles(r.trigger_event, r.rank)
            result.append(DailyActionItem(
                id=r.id,
                action_date=r.action_date,
                rank=r.rank,
                title_te=te_title,
                title_en=en_title,
                title_hi=hi_title,
                trigger_event=r.trigger_event,
                status=r.status,  # type: ignore[arg-type]
            ))
        response.headers[DAILY_ACTION_BASIS_HEADER] = DAILY_ACTION_BASIS
        response.headers["Cache-Control"] = "private, no-store"
        return result


@router.post(
    "/plan-repair",
    response_model=list[DailyActionItem],
    summary="Trigger event-driven Plan Repair to refresh tomorrow's top 3 actions (F04)",
)
async def trigger_plan_repair(
    payload: PlanRepairRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> list[DailyActionItem]:
    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        ctx = dict(payload.context)
        ctx.setdefault("business_category", stored_cat)
        repaired = await apply_plan_repair_in_tx(
            session,
            founder_id=founder_id,
            trigger_event=payload.trigger_event,
            target_date=payload.target_date,
            context=ctx,
        )
        hi_tasks = build_plan_repair_tasks_hi(payload.trigger_event, ctx)
        return [
            DailyActionItem(
                id=a.id,
                action_date=a.action_date,
                rank=a.rank,
                title_te=a.title_te,
                title_en=a.title_en,
                title_hi=hi_tasks[max(0, min(len(hi_tasks) - 1, a.rank - 1))],
                trigger_event=a.trigger_event,
                status=a.status,  # type: ignore[arg-type]
            )
            for a in repaired
        ]


@router.post(
    "/storefront/publish",
    response_model=StorefrontPublicResponse,
    summary="Publish dynamic Offer/Rate/Catalogue/Batch storefront (gated by ENABLE_STOREFRONT)",
)
async def publish_storefront(
    payload: StorefrontPublishRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> StorefrontPublicResponse:
    require_feature("ENABLE_STOREFRONT")
    slug = re.sub(r"[^a-z0-9-]+", "-", payload.slug.lower().strip()).strip("-")
    if len(slug) < 3:
        raise SahayakError(
            code="INVALID_SLUG",
            message_en="Storefront slug must be at least 3 URL-safe characters.",
            message_te="మెనూ లింక్ పేరు కనీసం 3 అక్షరాలు ఉండాలి.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    # An authenticated draft is not consent to publish its exact public contents.
    raise SahayakError(
        code="STOREFRONT_PUBLICATION_REVIEW_REQUIRED",
        message_en="Nothing was published. Review exactly what would be public first.",
        message_te="ఏదీ ప్రచురించలేదు. బయట కనిపించే వివరాలను ముందుగా చూసి నిర్ధారించాలి.",
        message_hi="कुछ भी प्रकाशित नहीं हुआ। पहले उन विवरणों की समीक्षा करें जो सार्वजनिक होंगे।",
        status_code=status.HTTP_428_PRECONDITION_REQUIRED,
    )


@router.get(
    "/storefront/{slug}",
    response_model=StorefrontPublicResponse,
    summary="Public lightweight storefront via narrow SECURITY DEFINER lookup (F04)",
)
async def get_public_storefront(slug: str) -> StorefrontPublicResponse:
    require_feature("ENABLE_STOREFRONT")
    factory = get_session_factory()
    async with factory() as session:
        row = (
            await session.execute(
                text(
                    "SELECT storefront_slug, display_name, menu_payload "
                    "FROM public_lookup_storefront_menu(:slug)"
                ),
                {"slug": slug},
            )
        ).mappings().first()

    if row is None:
        raise SahayakError(
            code="STOREFRONT_NOT_FOUND",
            message_en="Public storefront not found.",
            message_te="ఈ స్టోర్‌ఫ్రంట్ పేజీ కనుగొనబడలేదు.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    mp = row["menu_payload"]
    return StorefrontPublicResponse(
        slug=str(row["storefront_slug"]),
        founder_display_name=str(row["display_name"]),
        kitchen_title_te=str(mp["kitchen_title_te"]),
        business_category=str(mp.get("business_category", "food")),
        offer_card_type=str(mp.get("offer_card_type", "menu")),
        unit_label=str(mp.get("unit_label", "meal")),
        items=mp["items"],
        preorder_cutoff_te=str(mp["preorder_cutoff_te"]),
        hygiene_note_te=str(mp["hygiene_note_te"]),
    )


# --- Append-Only Kurnool Kirana Order Accounting & Reconciliation (OPS-04..08) ---


def _order_total_paise(order: Order) -> int:
    return int((quantize_inr(order.total_amount) * Decimal(100)).to_integral_exact())


def _to_ledger_records(rows: list[OrderLedgerEvent]) -> list[LedgerEventRecord]:
    return [
        LedgerEventRecord(
            id=r.id,
            event_type=r.event_type,
            amount_paise=int(r.amount_paise),
            payment_channel=r.payment_channel,
            allocation_json=dict(r.allocation_json or {}),
            linked_event_id=r.linked_event_id,
        )
        for r in rows
    ]


def _projection_dto(order_id: UUID, proj) -> OrderLedgerProjectionResponse:
    return OrderLedgerProjectionResponse(
        order_id=order_id,
        order_total_paise=proj.order_total_paise,
        recognized_sales_paise=proj.recognized_sales_paise,
        advance_liability_paise=proj.advance_liability_paise,
        physical_cash_received_paise=proj.physical_cash_received_paise,
        digital_received_paise=proj.digital_received_paise,
        outstanding_credit_paise=proj.outstanding_credit_paise,
        net_returns_paise=proj.net_returns_paise,
        handover_completed=proj.handover_completed,
        event_count=proj.event_count,
        conservation_balanced=proj.conservation_balanced,
    )


@router.post(
    "/orders/{order_id}/events",
    response_model=OrderLedgerEventReceipt,
    status_code=status.HTTP_201_CREATED,
    summary="Append idempotent order ledger event (advance/handover/return/collection/reversal/replacement) with exact paise conservation (OPS-04..08)",
)
async def append_order_ledger_event(
    order_id: UUID,
    payload: OrderLedgerEventRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OrderLedgerEventReceipt:
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"

    digest = compute_order_event_digest(
        order_id=order_id,
        operation_id=payload.operation_id,
        event_type=payload.event_type,
        amount_paise=payload.amount_paise,
        payment_channel=payload.payment_channel,
        allocation=payload.allocation,
        linked_event_id=payload.linked_event_id,
    )

    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        await lock_owner_ledger(session, founder_id)
        order = (
            await session.execute(
                select(Order).where(Order.id == order_id, Order.founder_id == founder_id)
            )
        ).scalar_one_or_none()
        if order is None:
            raise SahayakError(
                code="ORDER_NOT_FOUND",
                message_en="Order not found.",
                message_te="ఆర్డర్ కనుగొనబడలేదు.",
                message_hi="ऑर्डर नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        existing = (
            await session.execute(
                select(OrderLedgerEvent).where(
                    OrderLedgerEvent.founder_id == founder_id,
                    OrderLedgerEvent.operation_id == payload.operation_id,
                )
            )
        ).scalar_one_or_none()

        all_events = (
            await session.execute(
                select(OrderLedgerEvent)
                .where(
                    OrderLedgerEvent.founder_id == founder_id,
                    OrderLedgerEvent.order_id == order_id,
                )
                .order_by(OrderLedgerEvent.created_at.asc(), OrderLedgerEvent.id.asc())
            )
        ).scalars().all()
        total_paise = _order_total_paise(order)

        if existing is not None:
            if existing.order_id != order_id or existing.payload_digest != digest:
                raise SahayakError(
                    code="OPERATION_PAYLOAD_CONFLICT",
                    message_en="This operation_id already belongs to a different event payload.",
                    message_te="ఈ ఆపరేషన్ ఐడి వేరే నమోదుకు చెందింది.",
                    message_hi="यह operation_id किसी दूसरे विवरण से पहले ही जुड़ा है।",
                    status_code=status.HTTP_409_CONFLICT,
                )
            proj = project_order_ledger(
                order_total_paise=total_paise,
                events=_to_ledger_records(list(all_events)),
            )
            response.status_code = status.HTTP_200_OK
            return OrderLedgerEventReceipt(
                event_id=existing.id,
                order_id=order_id,
                operation_id=existing.operation_id,
                event_type=existing.event_type,  # type: ignore[arg-type]
                amount_paise=int(existing.amount_paise),
                payment_channel=existing.payment_channel,  # type: ignore[arg-type]
                linked_event_id=existing.linked_event_id,
                payload_digest=existing.payload_digest,
                deduplicated=True,
                created_at=existing.created_at,
                projection=_projection_dto(order_id, proj),
            )

        records = _to_ledger_records(list(all_events))
        current_proj = project_order_ledger(order_total_paise=total_paise, events=records)
        if auth_test_write(request,founder_id) and payload.event_type=="collection_replacement":
            target=next((ev for ev in all_events if ev.id==payload.linked_event_id),None)
            original=target.linked_event_id if target is not None and target.event_type=="collection_reversal" else payload.linked_event_id
            linked_ids={original}|{ev.id for ev in all_events if ev.event_type=="collection_reversal" and ev.linked_event_id==original}
            if any(ev.event_type=="collection_replacement" and ev.linked_event_id in linked_ids for ev in all_events):
                raise SahayakError(code="TEST_COLLECTION_ALREADY_CORRECTED",status_code=409,message_en="That reversed collection already has a corrected entry.",message_te="ఈ సేకరణకు సరిచేసిన నమోదు ఇప్పటికే ఉంది.",message_hi="इस वसूली में संशोधित प्रविष्टि पहले से है।")
        if auth_test_write(request,founder_id) and payload.event_type=="handover_settlement" and payload.allocation.get("advance_applied_paise")!=current_proj.advance_liability_paise:
            raise SahayakError(code="TEST_ADVANCE_REVIEW_REQUIRED",status_code=409,message_en="Apply the entire recorded advance when settling this test handover.",message_te="ఈ పరీక్ష అందజేతలో నమోదైన ముందస్తు మొత్తాన్ని పూర్తిగా వర్తింపజేయండి.",message_hi="परीक्षण सुपुर्दगी में पूरा दर्ज अग्रिम लगाएँ।")
        try:
            validate_new_order_event(
                projection=current_proj,
                existing_events=records,
                event_type=payload.event_type,
                amount_paise=payload.amount_paise,
                payment_channel=payload.payment_channel,
                allocation=payload.allocation,
                linked_event_id=payload.linked_event_id,
            )
        except OrderLedgerRuleError as exc:
            raise SahayakError(
                code=exc.code,
                message_en=str(exc),
                message_te="ఆర్డర్ లెడ్జర్ నియమాలు సరిపోలలేదు. ఏ మార్పూ చేయలేదు.",
                message_hi="ऑर्डर लेज़र के नियम पूरे नहीं हुए। कुछ नहीं बदला गया।",
                status_code=exc.status_code,
            ) from exc

        ev = OrderLedgerEvent(
            founder_id=founder_id,
            order_id=order_id,
            operation_id=payload.operation_id,
            payload_digest=digest,
            event_type=payload.event_type,
            amount_paise=payload.amount_paise,
            payment_channel=payload.payment_channel,
            allocation_json=dict(payload.allocation),
            linked_event_id=payload.linked_event_id,
            note=payload.note,
        )
        session.add(ev)
        await session.flush()

        updated_proj = project_order_ledger(
            order_total_paise=total_paise,
            events=[*records, *_to_ledger_records([ev])],
        )
        if auth_test_write(request,founder_id) and not updated_proj.conservation_balanced:
            raise SahayakError(code="TEST_LEDGER_REVIEW_REQUIRED",status_code=409,message_en="This test entry would make the totals inconsistent. Nothing was recorded.",message_te="ఈ పరీక్ష నమోదు మొత్తాలను అసమతుల్యం చేస్తుంది. ఏదీ నమోదు కాలేదు.",message_hi="यह परीक्षण प्रविष्टि कुल को असंगत करेगी। कुछ दर्ज नहीं हुआ।")
        if auth_test_write(request,founder_id) and payload.event_type=="handover_settlement":
            # Actual test order and its reviewed ledger handover share the same
            # transaction. Retire material-preparation eligibility on handover;
            # do not make an inferred stock write or duplicate credit sale.
            order.status="fulfilled"
            order.record_version+=1
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type=f"order_ledger_{payload.event_type}",
                entity_type="order_ledger_events",
                entity_id=str(ev.id),
                operation_id=payload.operation_id,
                payload_json={
                    "order_id": str(order_id),
                    "event_type": payload.event_type,
                    "amount_paise": payload.amount_paise,
                    "payment_channel": payload.payment_channel,
                    "conservation_balanced": updated_proj.conservation_balanced,
                },
            )
        )
        return OrderLedgerEventReceipt(
            event_id=ev.id,
            order_id=order_id,
            operation_id=ev.operation_id,
            event_type=ev.event_type,  # type: ignore[arg-type]
            amount_paise=int(ev.amount_paise),
            payment_channel=ev.payment_channel,  # type: ignore[arg-type]
            linked_event_id=ev.linked_event_id,
            payload_digest=ev.payload_digest,
            deduplicated=False,
            created_at=ev.created_at,
            projection=_projection_dto(order_id, updated_proj),
        )


@router.get(
    "/orders/{order_id}/projection",
    response_model=OrderLedgerProjectionResponse,
    summary="Read authoritative exact-paise order projection from append-only events (OPS-06/07)",
)
async def get_order_ledger_projection(
    order_id: UUID,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OrderLedgerProjectionResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        order = (
            await session.execute(
                select(Order).where(Order.id == order_id, Order.founder_id == founder_id)
            )
        ).scalar_one_or_none()
        if order is None:
            raise SahayakError(
                code="ORDER_NOT_FOUND",
                message_en="Order not found.",
                message_te="ఆర్డర్ కనుగొనబడలేదు.",
                message_hi="ऑर्डर नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        rows = (
            await session.execute(
                select(OrderLedgerEvent)
                .where(
                    OrderLedgerEvent.founder_id == founder_id,
                    OrderLedgerEvent.order_id == order_id,
                )
                .order_by(OrderLedgerEvent.created_at.asc(), OrderLedgerEvent.id.asc())
            )
        ).scalars().all()
        proj = project_order_ledger(
            order_total_paise=_order_total_paise(order),
            events=_to_ledger_records(list(rows)),
        )
        return _projection_dto(order_id, proj)


@router.get(
    "/orders/{order_id}/events/{operation_id}",
    response_model=OrderLedgerReconcileResponse,
    summary="Reconcile an operation_id without retrying or creating duplicate ledger entries (OPS-05)",
)
async def reconcile_order_ledger_event(
    order_id: UUID,
    operation_id: str,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OrderLedgerReconcileResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        order = (
            await session.execute(
                select(Order).where(Order.id == order_id, Order.founder_id == founder_id)
            )
        ).scalar_one_or_none()
        if order is None:
            raise SahayakError(
                code="ORDER_NOT_FOUND",
                message_en="Order not found.",
                message_te="ఆర్డర్ కనుగొనబడలేదు.",
                message_hi="ऑर्डर नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        ev = (
            await session.execute(
                select(OrderLedgerEvent).where(
                    OrderLedgerEvent.founder_id == founder_id,
                    OrderLedgerEvent.order_id == order_id,
                    OrderLedgerEvent.operation_id == operation_id,
                )
            )
        ).scalar_one_or_none()
        if ev is None:
            return OrderLedgerReconcileResponse(
                reconciliation_status="status_unknown",
                operation_id=operation_id,
                receipt=None,
            )
        rows = (
            await session.execute(
                select(OrderLedgerEvent)
                .where(
                    OrderLedgerEvent.founder_id == founder_id,
                    OrderLedgerEvent.order_id == order_id,
                )
                .order_by(OrderLedgerEvent.created_at.asc(), OrderLedgerEvent.id.asc())
            )
        ).scalars().all()
        proj = project_order_ledger(
            order_total_paise=_order_total_paise(order),
            events=_to_ledger_records(list(rows)),
        )
        return OrderLedgerReconcileResponse(
            reconciliation_status="committed",
            operation_id=operation_id,
            receipt=OrderLedgerEventReceipt(
                event_id=ev.id,
                order_id=order_id,
                operation_id=ev.operation_id,
                event_type=ev.event_type,  # type: ignore[arg-type]
                amount_paise=int(ev.amount_paise),
                payment_channel=ev.payment_channel,  # type: ignore[arg-type]
                linked_event_id=ev.linked_event_id,
                payload_digest=ev.payload_digest,
                deduplicated=True,
                created_at=ev.created_at,
                projection=_projection_dto(order_id, proj),
            ),
        )
