"""Flow F04: Orders, inventory, Udhaar credit ledger, Plan Repair & dynamic Storefront."""

import re
from datetime import date, timedelta
from decimal import Decimal
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select, text

from app.api.v1.context import _upsert_context_fact_in_tx, get_active_business_profile_in_tx
from app.core.database import (
    ensure_founder_exists_in_tx,
    founder_rls_transaction,
    get_session_factory,
)
from app.core.exceptions import SahayakError
from app.core.features import require_feature
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.founder import Founder
from app.models.ops import DailyAction, InventoryStock, Order
from app.schemas.domain import (
    CustomerMessageRequest,
    CustomerMessageResponse,
    DailyActionItem,
    InventoryStockResponse,
    InventoryUpsertRequest,
    OrderCancelRequest,
    OrderCancelResponse,
    OrderCreateRequest,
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
from app.services.compiler.plan_repair import (
    apply_plan_repair_in_tx,
    build_plan_repair_tasks_hi,
    compute_stock_aware_shopping_list,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import ZERO, quantize_inr
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario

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


@router.post(
    "/orders",
    status_code=status.HTTP_201_CREATED,
    response_model=OrderResponse,
    summary="Create customer order with optional advance liability & Udhaar balance (F04)",
)
async def create_order(
    payload: OrderCreateRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OrderResponse:
    total = quantize_inr(payload.total_amount_inr)
    advance = quantize_inr(payload.advance_paid_inr)
    amount_paid = quantize_inr(payload.amount_paid_inr)
    udhaar_due = quantize_inr(payload.udhaar_due_inr)

    async with founder_rls_transaction(founder_id) as session:
        order = Order(
            founder_id=founder_id,
            customer_label=payload.customer_label.strip(),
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
                    operation_id=f"op_adv_{order.id.hex[:12]}",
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
                    operation_id=f"op_udh_{order.id.hex[:12]}",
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
                payload_json={
                    "status": order.status,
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
    response_model=OrderCancelResponse,
    summary="Cancel order with committed-cost math, stock update & Plan Repair refresh (A14)",
)
async def cancel_order(
    order_id: UUID,
    payload: OrderCancelRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OrderCancelResponse:
    async with founder_rls_transaction(founder_id) as session:
        stored_cat, _, stored_unit, _, _ = await get_active_business_profile_in_tx(
            session, founder_id
        )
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
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if order.record_version != payload.expected_record_version:
            raise SahayakError(
                code="VERSION_CONFLICT",
                message_en="Stale order record_version; refresh before cancelling.",
                message_te="ఆర్డర్ వివరాలు మారిపోయాయి. దయచేసి మళ్లీ రిఫ్రెష్ చేసి ప్రయత్నించండి.",
                status_code=status.HTTP_409_CONFLICT,
            )

        order.status = (
            "refunded" if payload.refund_advance and order.advance_paid > ZERO else "cancelled"
        )
        order.record_version += 1

        fin = calculate_financial_scenario(
            FinanceScenarioInput(
                selling_price_per_meal_inr=payload.selling_price_per_meal_inr,
                ingredient_cost_per_meal_inr=payload.ingredient_cost_per_meal_inr,
                daily_meals=payload.total_planned_meals,
                founder_hours_per_day=Decimal("4"),
                cancelled_orders=payload.cancelled_meals,
                ingredients_already_purchased=payload.ingredients_already_purchased,
                business_category=order.business_category or stored_cat,
                unit_label=order.unit_label or stored_unit,
            )
        )

        inv_rows = (
            await session.execute(
                select(InventoryStock).where(InventoryStock.founder_id == founder_id)
            )
        ).scalars().all()
        if payload.ingredients_already_purchased and inv_rows:
            for inv in inv_rows:
                added_surplus = (
                    Decimal(payload.cancelled_meals) * Decimal(str(inv.per_meal_qty))
                ).quantize(Decimal("0.001"))
                inv.stock_on_hand = (Decimal(str(inv.stock_on_hand)) + added_surplus).quantize(
                    Decimal("0.001")
                )
                inv.record_version += 1

        if payload.refund_advance and quantize_inr(order.advance_paid) > ZERO:
            session.add(
                Transaction(
                    founder_id=founder_id,
                    operation_id=f"op_ref_{order.id.hex[:10]}_{uuid4().hex[:6]}",
                    txn_type="reversal",
                    amount=quantize_inr(order.advance_paid),
                    currency="INR",
                    committed_status="reversed",
                    order_id=order.id,
                    note="Refunded advance upon order cancellation",
                )
            )

        trigger = (
            "order_cancellation_post_shop"
            if payload.ingredients_already_purchased
            else "order_cancellation_pre_shop"
        )
        repaired = await apply_plan_repair_in_tx(
            session,
            founder_id=founder_id,
            trigger_event=trigger,
            context={
                "cancelled_orders": payload.cancelled_meals,
                "loss_inr": str(abs(fin.actual_profit_inr)),
                "business_category": order.business_category or stored_cat,
            },
        )

        return OrderCancelResponse(
            order_id=order.id,
            new_status=order.status,
            record_version=order.record_version,
            cancellation_mode=fin.cancellation_mode,
            updated_profit_or_loss_inr=fin.actual_profit_inr,
            committed_cancellation_loss_inr=fin.committed_cancellation_loss_inr,
            plan_repair_actions=[
                DailyActionItem(
                    id=a.id,
                    action_date=a.action_date,
                    rank=a.rank,
                    title_te=a.title_te,
                    title_en=a.title_en,
                    trigger_event=a.trigger_event,
                    status=a.status,  # type: ignore[arg-type]
                )
                for a in repaired
            ],
        )


# --- Append-Only Udhaar (Money Owed to Me) Ledger (Gated by ENABLE_UDHAAR) ---


@router.get(
    "/udhaar",
    response_model=UdhaarSummaryResponse,
    summary="List open Udhaar (Money Owed to Me) balances & polite WhatsApp reminders",
)
async def get_udhaar_summary(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> UdhaarSummaryResponse:
    require_feature("ENABLE_UDHAAR")
    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        lang = founder.preferred_language

        udhaar_txns = (
            await session.execute(
                select(Transaction)
                .where(
                    Transaction.founder_id == founder_id,
                    Transaction.is_udhaar.is_(True),
                )
                .order_by(desc(Transaction.created_at))
            )
        ).scalars().all()

    settlements_by_orig: dict[UUID, Decimal] = {}
    reversed_ids: set[UUID] = set()
    for txn in udhaar_txns:
        if txn.txn_type == "udhaar_settlement" and txn.udhaar_settled_for_txn_id is not None:
            key = txn.udhaar_settled_for_txn_id
            settlements_by_orig[key] = quantize_inr(
                settlements_by_orig.get(key, ZERO) + quantize_inr(txn.amount)
            )
        elif txn.txn_type == "reversal" and txn.reverses_txn_id is not None:
            reversed_ids.add(txn.reverses_txn_id)

    entries: list[UdhaarEntryItem] = []
    total_owed = ZERO
    for txn in udhaar_txns:
        if txn.txn_type != "udhaar_sale" or txn.id in reversed_ids:
            continue
        orig_amt = quantize_inr(txn.amount)
        settled_amt = settlements_by_orig.get(txn.id, ZERO)
        outstanding = quantize_inr(max(ZERO, orig_amt - settled_amt))
        customer = txn.counterparty_label or "Customer"
        total_owed = quantize_inr(total_owed + outstanding)
        entries.append(
            UdhaarEntryItem(
                txn_id=txn.id,
                customer_label=customer,
                original_amount_inr=orig_amt,
                settled_amount_inr=settled_amt,
                outstanding_inr=outstanding,
                created_at=txn.created_at,
                whatsapp_reminder_text=_build_udhaar_whatsapp_reminder(customer, outstanding, lang),
            )
        )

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
    amt = quantize_inr(payload.amount_inr)
    customer = payload.customer_label.strip()
    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        existing = (
            await session.execute(
                select(Transaction).where(
                    Transaction.founder_id == founder_id,
                    Transaction.operation_id == payload.operation_id,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return UdhaarEntryItem(
                txn_id=existing.id,
                customer_label=existing.counterparty_label or customer,
                original_amount_inr=quantize_inr(existing.amount),
                settled_amount_inr=ZERO,
                outstanding_inr=quantize_inr(existing.amount),
                created_at=existing.created_at,
                whatsapp_reminder_text=_build_udhaar_whatsapp_reminder(
                    existing.counterparty_label or customer,
                    quantize_inr(existing.amount),
                    founder.preferred_language,
                ),
            )

        txn = Transaction(
            founder_id=founder_id,
            operation_id=payload.operation_id,
            txn_type="udhaar_sale",
            amount=amt,
            currency="INR",
            committed_status="committed",
            order_id=payload.order_id,
            is_udhaar=True,
            counterparty_label=customer,
            note=payload.note or f"Udhaar due from {customer}",
        )
        session.add(txn)
        await session.flush()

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
        lang = founder.preferred_language

    return UdhaarEntryItem(
        txn_id=txn.id,
        customer_label=customer,
        original_amount_inr=amt,
        settled_amount_inr=ZERO,
        outstanding_inr=amt,
        created_at=txn.created_at,
        whatsapp_reminder_text=_build_udhaar_whatsapp_reminder(customer, amt, lang),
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
    settle_amt = quantize_inr(payload.amount_inr)

    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        orig = (
            await session.execute(
                select(Transaction).where(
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
                message_te="ఉధార్ ఖాతా కనుగొనబడలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        existing_settle = (
            await session.execute(
                select(Transaction).where(
                    Transaction.founder_id == founder_id,
                    Transaction.operation_id == payload.operation_id,
                )
            )
        ).scalar_one_or_none()
        if existing_settle is None:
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
            await session.flush()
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

        prior_settlements = (
            await session.execute(
                select(Transaction).where(
                    Transaction.founder_id == founder_id,
                    Transaction.udhaar_settled_for_txn_id == orig.id,
                    Transaction.txn_type == "udhaar_settlement",
                )
            )
        ).scalars().all()
        total_settled = quantize_inr(sum((quantize_inr(s.amount) for s in prior_settlements), ZERO))
        orig_amt = quantize_inr(orig.amount)
        outstanding = quantize_inr(max(ZERO, orig_amt - total_settled))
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
    summary="Deterministic stock-aware shopping list (orders * recipe - stock_on_hand)",
)
async def get_shopping_list(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    override_meals: int | None = None,
) -> ShoppingListResponse:
    async with founder_rls_transaction(founder_id) as session:
        if override_meals is not None:
            confirmed_meals = max(0, override_meals)
        else:
            orders = (
                await session.execute(
                    select(Order).where(
                        Order.founder_id == founder_id,
                        Order.status == "confirmed",
                    )
                )
            ).scalars().all()
            confirmed_meals = sum(
                int(item.get("qty", 1)) for ord_row in orders for item in ord_row.items_json
            )

        inv_rows = (
            await session.execute(
                select(InventoryStock)
                .where(InventoryStock.founder_id == founder_id)
                .order_by(InventoryStock.ingredient_name)
            )
        ).scalars().all()

    items = compute_stock_aware_shopping_list(confirmed_meals, inv_rows)
    total_cost = quantize_inr(sum((i.estimated_cost_inr for i in items), ZERO))
    return ShoppingListResponse(
        confirmed_meals=confirmed_meals,
        total_estimated_cost_inr=total_cost,
        items=items,
    )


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


def _daily_action_hi_title(trigger_event: str | None, rank: int, category: str) -> str:
    tasks = build_plan_repair_tasks_hi(
        trigger_event or "default",
        {"business_category": category},
    )
    idx = max(0, min(len(tasks) - 1, rank - 1))
    return tasks[idx]


@router.get(
    "/daily-actions",
    response_model=list[DailyActionItem],
    summary="Return tomorrow's top 3 Plan Repair daily actions under RLS (F04)",
)
async def get_daily_actions(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    action_date: date | None = None,
) -> list[DailyActionItem]:
    target = action_date or (date.today() + timedelta(days=1))
    async with founder_rls_transaction(founder_id) as session:
        stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        rows = (
            await session.execute(
                select(DailyAction)
                .where(
                    DailyAction.founder_id == founder_id,
                    DailyAction.action_date == target,
                    DailyAction.status != "replaced",
                )
                .order_by(DailyAction.rank)
            )
        ).scalars().all()
        return [
            DailyActionItem(
                id=r.id,
                action_date=r.action_date,
                rank=r.rank,
                title_te=r.title_te,
                title_en=r.title_en,
                title_hi=_daily_action_hi_title(r.trigger_event, r.rank, stored_cat),
                trigger_event=r.trigger_event,
                status=r.status,  # type: ignore[arg-type]
            )
            for r in rows
        ]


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

    pack = get_domain_pack(payload.business_category)
    menu_payload = {
        "kitchen_title_te": payload.kitchen_title_te,
        "business_category": pack.business_category,
        "offer_card_type": payload.offer_card_type or pack.offer_card_type,
        "unit_label": payload.unit_label or pack.unit_label,
        "items": [item.model_dump(mode="json") for item in payload.items],
        "preorder_cutoff_te": payload.preorder_cutoff_te,
        "hygiene_note_te": payload.hygiene_note_te,
    }

    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        founder.storefront_slug = slug
        await _upsert_context_fact_in_tx(
            session,
            founder_id=founder_id,
            fact_key="public_storefront_menu",
            fact_value=menu_payload,
            fact_status="confirmed",
            provenance="founder_storefront_publish",
            business_category=pack.business_category,
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
        )
        display_name = founder.display_name

    return StorefrontPublicResponse(
        slug=slug,
        founder_display_name=display_name,
        kitchen_title_te=payload.kitchen_title_te,
        business_category=pack.business_category,
        offer_card_type=str(menu_payload["offer_card_type"]),
        unit_label=str(menu_payload["unit_label"]),
        items=payload.items,
        preorder_cutoff_te=payload.preorder_cutoff_te,
        hygiene_note_te=payload.hygiene_note_te,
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
