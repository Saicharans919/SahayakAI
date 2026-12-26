"""Unit tests for pure-Python Decimal finance utilities."""

from decimal import Decimal

import pytest

from app.services.finance.decimal_utils import (
    compute_business_limit,
    quantize_inr,
    safe_divide,
    to_decimal,
)


def test_to_decimal_rejects_floats_and_booleans() -> None:
    with pytest.raises(TypeError):
        to_decimal(100.5)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        to_decimal(True)  # type: ignore[arg-type]


def test_quantize_inr_uses_round_half_up() -> None:
    assert quantize_inr("123.455") == Decimal("123.46")
    assert quantize_inr("123.454") == Decimal("123.45")
    assert quantize_inr(4000) == Decimal("4000.00")


def test_safe_divide_handles_zero_hours_without_crashing() -> None:
    zero_res = safe_divide(Decimal("450.00"), Decimal("0"))
    assert zero_res.divided_by_zero is True
    assert zero_res.value is None

    normal_res = safe_divide(Decimal("450.00"), Decimal("3"))
    assert normal_res.divided_by_zero is False
    assert normal_res.value == Decimal("150.00")


def test_capital_firewall_business_limit() -> None:
    assert compute_business_limit(
        total_savings=Decimal("10000"),
        household_reserve=Decimal("6000"),
    ) == Decimal("4000.00")

    # Reserve exceeding total savings clamps cleanly at ₹0.00
    assert compute_business_limit(
        total_savings=Decimal("5000"),
        household_reserve=Decimal("6000"),
    ) == Decimal("0.00")


def test_buy_resell_and_service_time_subtract_recoverable_from_shock_and_profit() -> None:
    from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario

    # buy_resell: 10 stocked @ ₹60 = ₹600; 4 cancelled after purchase, ₹120 recoverable.
    # Base effective wholesale = 600 - 120 = ₹480; +20% shock = (72 * 10) - 120 = ₹600.
    br = calculate_financial_scenario(
        FinanceScenarioInput(
            economic_archetype="buy_resell",
            business_category="retail_vending",
            unit_label="unit",
            selling_price_per_meal_inr=Decimal("100"),
            ingredient_cost_per_meal_inr=Decimal("60"),
            daily_meals=10,
            cancelled_orders=4,
            ingredients_already_purchased=True,
            recoverable_ingredient_value_inr=Decimal("120"),
            founder_hours_per_day=Decimal("4"),
            ingredient_cost_shock_percent=Decimal("0"),
        )
    )
    assert br.revenue_inr == Decimal("600.00")
    assert br.actual_profit_inr == Decimal("120.00")
    assert br.shocked_plus_20_profit_inr == Decimal("0.00")

    # service_time: 10 billed @ ₹20 consumable = ₹200 gross (committed_cancellation_loss = 4*20 - 50 = ₹30).
    # Actual profit uses gross billed consumables (600 - 200 = ₹400); +20% shock = 600 - 240 = ₹360.
    st = calculate_financial_scenario(
        FinanceScenarioInput(
            economic_archetype="service_time",
            business_category="care_repair",
            unit_label="job",
            selling_price_per_meal_inr=Decimal("100"),
            ingredient_cost_per_meal_inr=Decimal("20"),
            daily_meals=10,
            cancelled_orders=4,
            ingredients_already_purchased=True,
            recoverable_ingredient_value_inr=Decimal("50"),
            founder_hours_per_day=Decimal("10"),
            hours_per_unit=Decimal("1"),
            ingredient_cost_shock_percent=Decimal("0"),
        )
    )
    assert st.revenue_inr == Decimal("600.00")
    assert st.ingredient_cost_inr == Decimal("200.00")
    assert st.committed_cancellation_loss_inr == Decimal("30.00")
    assert st.actual_profit_inr == Decimal("400.00")
    assert st.shocked_plus_20_profit_inr == Decimal("360.00")
