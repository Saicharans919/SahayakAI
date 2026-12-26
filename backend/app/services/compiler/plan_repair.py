"""Deterministic stock-aware shopping list & Event-Driven Plan Repair (Flow F04, A14)."""

import re
from collections.abc import Sequence
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.models.ops import DailyAction, InventoryStock
from app.prompts.loader import render_prompt
from app.schemas.domain import ShoppingListItem
from app.services.finance.decimal_utils import quantize_inr


def compute_stock_aware_shopping_list(
    confirmed_meals: int,
    inventory_rows: Sequence[InventoryStock],
) -> list[ShoppingListItem]:
    """Pure Decimal calculation: to_buy = max(0, orders * per_unit_qty - stock_on_hand)."""
    units_dec = Decimal(max(0, confirmed_meals))
    items: list[ShoppingListItem] = []
    for row in inventory_rows:
        required = (units_dec * Decimal(str(row.per_meal_qty))).quantize(Decimal("0.001"))
        on_hand = Decimal(str(row.stock_on_hand)).quantize(Decimal("0.001"))
        to_buy = max(Decimal("0.000"), (required - on_hand).quantize(Decimal("0.001")))
        est_cost = quantize_inr(to_buy * Decimal(str(row.unit_cost)))
        items.append(
            ShoppingListItem(
                ingredient_name=row.ingredient_name,
                unit=row.unit,
                required_qty=required,
                stock_on_hand=on_hand,
                to_buy_qty=to_buy,
                estimated_cost_inr=est_cost,
            )
        )
    return items


_CANCEL = {"order_cancellation_post_shop": "post_next", "order_cancellation_pre_shop": "pre_next"}
_OTHER = {
    "cost_shock_20": ("price_one", "price_two", "price_three"),
    "referral_unresolved": ("referral_one", "referral_two", "referral_three"),
}
_GENERIC = ("generic_one", "generic_two", "generic_three")


def _money_literal(value: Any) -> str | None:
    # Exact nonnegative rupees only; never round a report, interpolate free text,
    # treat an absent amount as zero, or turn it into an actual ledger loss.
    if type(value) not in (str, int, Decimal):
        return None
    if type(value) is int and not 0 <= value <= 999_999_999:
        return None
    raw = str(value)
    if not re.fullmatch(r"(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,2})?", raw, re.ASCII):
        return None
    return f"{Decimal(raw):.2f}"


def _repair_lines(trigger_event: str, context: dict[str, Any] | None,
                  lang: str, *, historical: bool = False) -> tuple[str, str, str]:
    def local(key, **values):
        return render_prompt("plan_repair", key + "_" + lang, **values)[1]
    if trigger_event in _CANCEL:
        if historical:
            # Old rows contain two prose strings and no immutable source inputs.
            # They cannot support a cancellation count, loss, or a Hindi replay.
            return local("historic_orders"), local("historic_loss"), local(_CANCEL[trigger_event])
        ctx = context if type(context) is dict else {}
        count = ctx.get("cancelled_orders")
        if type(count) is str and re.fullmatch(r"(?:0|[1-9][0-9]{0,5})", count, re.ASCII):
            count = int(count)
        amount = _money_literal(ctx.get("loss_inr"))
        return (local("orders_reported", count=count) if type(count) is int and 0 <= count <= 999_999 else local("orders_missing"),
                local("loss_reported", amount=amount) if amount is not None else local("loss_missing"),
                local(_CANCEL[trigger_event]))
    keys = _OTHER.get(trigger_event, _GENERIC)
    return local(keys[0]), local(keys[1]), local(keys[2])


def build_plan_repair_tasks(trigger_event: str, context: dict[str, Any] | None = None) -> list[tuple[str, str]]:
    return list(zip(_repair_lines(trigger_event, context, "te"), _repair_lines(trigger_event, context, "en"), strict=True))


def build_plan_repair_tasks_hi(trigger_event: str, context: dict[str, Any] | None = None) -> list[str]:
    return list(_repair_lines(trigger_event, context, "hi"))


def historical_repair_titles(trigger_event: str | None, rank: int) -> tuple[str, str, str]:
    """Return fresh *verification questions*, not a translation of stored historical claims."""
    idx = rank - 1 if type(rank) is int and 1 <= rank <= 3 else 0
    event = trigger_event or "default"
    return tuple(_repair_lines(event, None, lang, historical=True)[idx] for lang in ("te", "en", "hi"))


async def apply_plan_repair_in_tx(
    session: AsyncSession,
    *,
    founder_id: UUID,
    trigger_event: str,
    target_date: date | None = None,
    context: dict[str, Any] | None = None,
) -> list[DailyAction]:
    """Replace pending daily_actions for tomorrow with 3 freshly repaired actions."""
    action_day = target_date or (date.today() + timedelta(days=1))

    existing_pending = (
        await session.execute(
            select(DailyAction).where(
                DailyAction.founder_id == founder_id,
                DailyAction.action_date == action_day,
                DailyAction.status == "pending",
            )
        )
    ).scalars().all()
    for row in existing_pending:
        row.status = "replaced"

    pairs = build_plan_repair_tasks(trigger_event, context)
    created: list[DailyAction] = []
    for idx, (te_text, en_text) in enumerate(pairs, start=1):
        action = DailyAction(
            founder_id=founder_id,
            action_date=action_day,
            rank=idx,
            title_te=te_text,
            title_en=en_text,
            trigger_event=trigger_event,
            status="pending",
        )
        session.add(action)
        created.append(action)

    await session.flush()
    session.add(
        AuditEvent(
            founder_id=founder_id,
            event_type="plan_repair_triggered",
            entity_type="daily_actions",
            entity_id=str(action_day),
            payload_json={"trigger_event": trigger_event, "tasks_created": len(created)},
        )
    )
    return created
