"""Adversarial Verification Group 1 — Money & Capital Safety (A01, A02, A06, A07, A14, A16)."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.services.compiler.binding import (
    BoundPreviewPayload,
    compute_preview_hash,
    verify_preview_binding,
)
from app.services.finance.decimal_utils import (
    check_capital_reserve_impact,
    compute_business_limit,
    safe_divide,
)
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.finance.guard import guard_narrative_against_llm_math
from tests.conftest import live_db_enabled
from tests.unit.test_architecture_boundaries import (
    test_finance_service_has_zero_llm_or_network_imports as _assert_zero_llm_imports,
)


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a01_misheard_amount_keypad_edit_blocked_until_reconfirmed(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A01: ₹15,000 vs ₹1,500 keypad edit MUST invalidate preview & block commit until fresh OK."""
    now = datetime.now(UTC)
    misheard = BoundPreviewPayload(
        founder_id=uuid4(),
        action_id="a01-check",
        action_type="expense",
        expected_record_version=1,
        amount_inr=Decimal("15000.00"),
        items=[{"item": "groceries"}],
        expires_at=now + timedelta(minutes=5),
    )
    old_hash = compute_preview_hash(misheard)
    corrected = misheard.model_copy(update={"amount_inr": Decimal("1500.00")})
    is_valid, reason = verify_preview_binding(corrected, old_hash, now=now)
    assert is_valid is False
    assert reason == "preview_hash_mismatch"

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A01")
    prev_15k = await api_client.post(
        "/v1/compiler/preview",
        headers=founder["headers"],
        json={
            "action_id": "a01-exp",
            "action_type": "expense",
            "amount_inr": "15000.00",
            "items": [{"item": "vegetables"}],
        },
    )
    assert prev_15k.status_code == 200
    preview_data = prev_15k.json()

    stale_commit = await api_client.post(
        "/v1/compiler/commit",
        headers=founder["headers"],
        json={
            "operation_id": f"op_a01_stale_{uuid4().hex[:10]}",
            "action_id": "a01-exp",
            "action_type": "expense",
            "amount_inr": "1500.00",
            "expected_record_version": preview_data["expected_record_version"],
            "items": preview_data["items"],
            "expires_at": preview_data["expires_at"],
            "preview_hash": preview_data["preview_hash"],
        },
    )
    assert stale_commit.status_code == 409
    assert stale_commit.json()["error"]["code"] == "PREVIEW_BINDING_INVALID"

    prev_1500 = await api_client.post(
        "/v1/compiler/preview",
        headers=founder["headers"],
        json={
            "action_id": "a01-exp",
            "action_type": "expense",
            "amount_inr": "1500.00",
            "items": [{"item": "vegetables"}],
        },
    )
    fresh = prev_1500.json()
    ok_commit = await api_client.post(
        "/v1/compiler/commit",
        headers=founder["headers"],
        json={
            "operation_id": f"op_a01_fresh_{uuid4().hex[:10]}",
            "action_id": "a01-exp",
            "action_type": "expense",
            "amount_inr": "1500.00",
            "expected_record_version": fresh["expected_record_version"],
            "items": fresh["items"],
            "expires_at": fresh["expires_at"],
            "preview_hash": fresh["preview_hash"],
        },
    )
    assert ok_commit.status_code == 200
    assert ok_commit.json()["committed"] is True
    assert ok_commit.json()["amount_inr"] == "1500.00"


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a02_capital_reserve_warning_does_not_block_real_expense(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A02: ₹6,000 reserved of ₹10,000 -> ₹4,000 limit warns without blocking real expense."""
    limit = compute_business_limit(
        total_savings=Decimal("10000"),
        household_reserve=Decimal("6000"),
    )
    assert limit == Decimal("4000.00")

    impact = check_capital_reserve_impact(
        business_limit=limit,
        spent_so_far=Decimal("0"),
        proposed_expense=Decimal("4500"),
    )
    assert impact.exceeds_business_limit is True
    assert impact.over_limit_by_inr == Decimal("500.00")
    assert impact.blocks_recording is False

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A02")
    await api_client.post(
        "/v1/context/capital-firewall",
        headers=founder["headers"],
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )
    preview = (
        await api_client.post(
            "/v1/compiler/preview",
            headers=founder["headers"],
            json={
                "action_id": "a02-real-expense",
                "action_type": "expense",
                "amount_inr": "4500.00",
            },
        )
    ).json()
    assert preview["capital_reserve_warning"] is True
    assert preview["over_limit_by_inr"] == "500.00"
    assert preview["blocks_recording"] is False

    commit_resp = await api_client.post(
        "/v1/compiler/commit",
        headers=founder["headers"],
        json={
            "operation_id": f"op_a02_{uuid4().hex[:10]}",
            "action_id": preview["action_id"],
            "action_type": "expense",
            "amount_inr": "4500.00",
            "expected_record_version": preview["expected_record_version"],
            "items": preview["items"],
            "expires_at": preview["expires_at"],
            "preview_hash": preview["preview_hash"],
        },
    )
    assert commit_resp.status_code == 200
    assert commit_resp.json()["committed"] is True
    assert commit_resp.json()["capital_reserve_warning"] is True
    assert commit_resp.json()["blocks_recording"] is False


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a06_ingredient_cost_shock_plus_20_percent(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A06: Pure-Python Decimal recalculation for +20% vegetable/ingredient cost shock."""
    base = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("100.00"),
            ingredient_cost_per_meal_inr=Decimal("70.00"),
            daily_meals=10,
            founder_hours_per_day=Decimal("4"),
        )
    )
    assert base.actual_profit_inr == Decimal("300.00")
    assert base.shocked_plus_20_unit_cost_inr == Decimal("84.00")
    assert base.shocked_plus_20_profit_inr == Decimal("160.00")

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A06")
    resp = await api_client.post(
        "/v1/finance/what-if",
        headers=founder["headers"],
        json={
            "selling_price_per_meal_inr": "100.00",
            "ingredient_cost_per_meal_inr": "70.00",
            "daily_meals": 10,
            "founder_hours_per_day": "4",
            "ingredient_cost_shock_percent": "20",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["effective_unit_ingredient_cost_inr"] == "84.00"
    assert body["total_operating_cost_inr"] == "840.00"
    assert body["actual_profit_inr"] == "160.00"
    assert body["hourly_earnings_inr"] == "40.00"


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a07_hourly_pay_and_zero_hour_divide_by_zero_guard(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A07: Hourly earnings calculated accurately and zero-hour guard prevents ZeroDivisionError."""
    res = safe_divide(Decimal("360.00"), Decimal("0"))
    assert res.divided_by_zero is True
    assert res.value is None

    zero_out = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("100.00"),
            ingredient_cost_per_meal_inr=Decimal("60.00"),
            daily_meals=9,
            founder_hours_per_day=Decimal("0"),
        )
    )
    assert zero_out.zero_hour_guard_triggered is True
    assert zero_out.hourly_earnings_inr is None

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A07")
    resp = await api_client.post(
        "/v1/finance/what-if",
        headers=founder["headers"],
        json={
            "selling_price_per_meal_inr": "100.00",
            "ingredient_cost_per_meal_inr": "60.00",
            "daily_meals": 9,
            "founder_hours_per_day": "0",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["zero_hour_guard_triggered"] is True
    assert resp.json()["hourly_earnings_inr"] is None


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a14_four_cancelled_orders_pre_shop_vs_post_shop_and_plan_repair(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A14: 4 cancelled orders pre-shop = ₹180 profit vs post-shop = ₹100 loss + Plan Repair."""
    pre_shop = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("100.00"),
            ingredient_cost_per_meal_inr=Decimal("70.00"),
            daily_meals=10,
            founder_hours_per_day=Decimal("4"),
            cancelled_orders=4,
            ingredients_already_purchased=False,
        )
    )
    assert pre_shop.actual_profit_inr == Decimal("180.00")
    assert pre_shop.cancellation_mode == "pre_shop_recoverable"

    post_shop = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("100.00"),
            ingredient_cost_per_meal_inr=Decimal("70.00"),
            daily_meals=10,
            founder_hours_per_day=Decimal("4"),
            cancelled_orders=4,
            ingredients_already_purchased=True,
        )
    )
    assert post_shop.actual_profit_inr == Decimal("-100.00")
    assert post_shop.committed_cancellation_loss_inr == Decimal("280.00")
    assert post_shop.cancellation_mode == "post_shop_committed"

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A14")
    headers = founder["headers"]

    # Seed stock + confirmed order, then cancel 4 meals post-shop -> updates stock + Plan Repair
    await api_client.post(
        "/v1/ops/inventory",
        headers=headers,
        json={
            "ingredient_name": "Vegetables",
            "unit": "kg",
            "stock_on_hand": "1.000",
            "per_meal_qty": "0.250",
            "unit_cost_inr": "60.00",
        },
    )
    order = (
        await api_client.post(
            "/v1/ops/orders",
            headers=headers,
            json={
                "customer_label": "Office Group",
                "items": [{"item": "tiffin", "qty": 10, "unit_price_inr": "100.00"}],
                "total_amount_inr": "1000.00",
                "advance_paid_inr": "200.00",
                "status": "confirmed",
            },
        )
    ).json()

    cancel_resp = await api_client.post(
        f"/v1/ops/orders/{order['id']}/cancel",
        headers=headers,
        json={
            "expected_record_version": order["record_version"],
            "total_planned_meals": 10,
            "cancelled_meals": 4,
            "selling_price_per_meal_inr": "100.00",
            "ingredient_cost_per_meal_inr": "70.00",
            "ingredients_already_purchased": True,
            "refund_advance": True,
        },
    )
    assert cancel_resp.status_code == 200
    body = cancel_resp.json()
    assert body["updated_profit_or_loss_inr"] == "-100.00"
    assert len(body["plan_repair_actions"]) == 3
    assert body["plan_repair_actions"][0]["trigger_event"] == "order_cancellation_post_shop"

    # Stock increased by 4 * 0.250 = 1.000 kg surplus -> 2.000 kg on hand
    inv = (await api_client.get("/v1/ops/inventory", headers=headers)).json()
    assert Decimal(inv[0]["stock_on_hand"]) == Decimal("2.000")


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a16_unsupported_llm_math_rejected_and_zero_llm_imports_in_finance(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A16: Finance service has zero LLM imports and hallucinated LLM currency math is replaced."""
    _assert_zero_llm_imports()

    safe_text, replaced = guard_narrative_against_llm_math(
        "Great news! Your daily profit is ₹9,999.00!",
        {"actual_profit_inr": Decimal("300.00")},
        deterministic_fallback="Deterministic profit is ₹300.00.",
    )
    assert replaced is True
    assert "9,999" not in safe_text
    assert "₹300.00" in safe_text

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A16")
    resp = await api_client.post(
        "/v1/finance/what-if",
        headers=founder["headers"],
        json={
            "selling_price_per_meal_inr": "100.00",
            "ingredient_cost_per_meal_inr": "70.00",
            "daily_meals": 10,
            "founder_hours_per_day": "4",
            "candidate_llm_explanation": "Your profit is ₹9,999 today!",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["llm_math_replaced"] is True
    assert "9,999" not in body["explanation_en"]
    assert "₹300.00" in body["explanation_en"]
