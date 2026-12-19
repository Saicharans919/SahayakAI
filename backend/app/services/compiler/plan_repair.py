"""Deterministic stock-aware shopping list & Event-Driven Plan Repair (Flow F04, A14)."""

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
from app.services.domain_registry import get_domain_pack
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


def build_plan_repair_tasks(
    trigger_event: str,
    context: dict[str, Any] | None = None,
) -> list[tuple[str, str]]:
    """Return tomorrow's top 3 bilingual (Telugu, English) domain-aware Plan Repair tasks."""
    ctx = context or {}
    cancelled = int(ctx.get("cancelled_orders", 4))
    loss_inr = str(ctx.get("loss_inr", "100.00"))
    category = str(ctx.get("business_category", "food"))
    pack = get_domain_pack(category)
    unit_label = pack.unit_label
    unit_plural = f"{unit_label}s"
    unit_plural_te = pack.localized_unit("te")

    if trigger_event == "order_cancellation_post_shop":
        return [
            (
                render_prompt(
                    "plan_repair",
                    "post_shop_1_te",
                    cancelled=cancelled,
                    unit_plural_te=unit_plural_te,
                    loss_inr=loss_inr,
                )[1],
                render_prompt(
                    "plan_repair",
                    "post_shop_1_en",
                    cancelled=cancelled,
                    unit_plural=unit_plural,
                    loss_inr=loss_inr,
                )[1],
            ),
            (
                render_prompt("plan_repair", "post_shop_2_te", unit_plural_te=unit_plural_te)[1],
                render_prompt("plan_repair", "post_shop_2_en", unit_plural=unit_plural)[1],
            ),
            (
                render_prompt("plan_repair", "post_shop_3_te")[1],
                render_prompt("plan_repair", "post_shop_3_en")[1],
            ),
        ]

    if trigger_event == "order_cancellation_pre_shop":
        return [
            (
                render_prompt("plan_repair", "pre_shop_1_te", cancelled=cancelled)[1],
                render_prompt("plan_repair", "pre_shop_1_en", cancelled=cancelled)[1],
            ),
            (
                render_prompt("plan_repair", "pre_shop_2_te")[1],
                render_prompt("plan_repair", "pre_shop_2_en", unit_label=unit_label)[1],
            ),
            (
                render_prompt("plan_repair", "pre_shop_3_te")[1],
                render_prompt("plan_repair", "pre_shop_3_en")[1],
            ),
        ]

    if trigger_event == "cost_shock_20":
        return [
            (
                render_prompt("plan_repair", "cost_shock_1_te")[1],
                render_prompt("plan_repair", "cost_shock_1_en")[1],
            ),
            (
                render_prompt("plan_repair", "cost_shock_2_te")[1],
                render_prompt("plan_repair", "cost_shock_2_en")[1],
            ),
            (
                render_prompt("plan_repair", "cost_shock_3_te")[1],
                render_prompt("plan_repair", "cost_shock_3_en")[1],
            ),
        ]

    if trigger_event == "referral_unresolved":
        fallback_name = str(ctx.get("fallback_name", "verified backup local contact"))
        return [
            (
                render_prompt("plan_repair", "referral_1_te", fallback_name=fallback_name)[1],
                render_prompt("plan_repair", "referral_1_en", fallback_name=fallback_name)[1],
            ),
            (
                render_prompt("plan_repair", "referral_2_te")[1],
                render_prompt("plan_repair", "referral_2_en")[1],
            ),
            (
                render_prompt("plan_repair", "referral_3_te")[1],
                render_prompt("plan_repair", "referral_3_en")[1],
            ),
        ]

    return [
        (
            render_prompt("plan_repair", "default_1_te", unit_plural_te=unit_plural_te)[1],
            render_prompt("plan_repair", "default_1_en", unit_label=unit_label)[1],
        ),
        (
            render_prompt("plan_repair", "default_2_te")[1],
            render_prompt("plan_repair", "default_2_en")[1],
        ),
        (
            render_prompt("plan_repair", "default_3_te")[1],
            render_prompt("plan_repair", "default_3_en")[1],
        ),
    ]


def build_plan_repair_tasks_hi(
    trigger_event: str,
    context: dict[str, Any] | None = None,
) -> list[str]:
    """Return tomorrow's top 3 Hindi (Devanagari) domain-aware Plan Repair tasks."""
    ctx = context or {}
    cancelled = int(ctx.get("cancelled_orders", 4))
    loss_inr = str(ctx.get("loss_inr", "100.00"))
    category = str(ctx.get("business_category", "food"))
    pack = get_domain_pack(category)
    unit_plural_hi = pack.localized_unit("hi")

    if trigger_event == "order_cancellation_post_shop":
        return [
            render_prompt(
                "plan_repair",
                "post_shop_1_hi",
                cancelled=cancelled,
                unit_plural_hi=unit_plural_hi,
                loss_inr=loss_inr,
            )[1],
            render_prompt("plan_repair", "post_shop_2_hi", unit_plural_hi=unit_plural_hi)[1],
            render_prompt("plan_repair", "post_shop_3_hi")[1],
        ]
    if trigger_event == "order_cancellation_pre_shop":
        return [
            render_prompt("plan_repair", "pre_shop_1_hi", cancelled=cancelled)[1],
            render_prompt("plan_repair", "pre_shop_2_hi")[1],
            render_prompt("plan_repair", "pre_shop_3_hi")[1],
        ]
    if trigger_event == "cost_shock_20":
        return [
            render_prompt("plan_repair", "cost_shock_1_hi")[1],
            render_prompt("plan_repair", "cost_shock_2_hi")[1],
            render_prompt("plan_repair", "cost_shock_3_hi")[1],
        ]
    if trigger_event == "referral_unresolved":
        fallback_name = str(ctx.get("fallback_name", "स्थानीय सहायता केंद्र"))
        return [
            render_prompt("plan_repair", "referral_1_hi", fallback_name=fallback_name)[1],
            render_prompt("plan_repair", "referral_2_hi")[1],
            render_prompt("plan_repair", "referral_3_hi")[1],
        ]
    return [
        render_prompt("plan_repair", "default_1_hi", unit_plural_hi=unit_plural_hi)[1],
        render_prompt("plan_repair", "default_2_hi")[1],
        render_prompt("plan_repair", "default_3_hi")[1],
    ]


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
