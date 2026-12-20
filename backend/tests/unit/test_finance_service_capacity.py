"""Synthetic local scenarios: capacity is an input, not an observed sale."""

from dataclasses import replace
from decimal import Decimal as D

import pytest

from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario


SCENARIO = FinanceScenarioInput(
    selling_price_per_meal_inr=D("12.30"),
    ingredient_cost_per_meal_inr=D("2.07"),
    daily_meals=3,
    founder_hours_per_day=D("0"),
    hours_per_unit=D("0.50"),
    fixed_daily_overhead_inr=D("1.01"),
    economic_archetype="service_time",
    unit_label="illustrative-session",
)


def test_explicit_zero_service_hours_permits_no_fulfilment_or_revenue():
    out = calculate_financial_scenario(SCENARIO)
    assert out.max_daily_units_by_hours == 0
    assert out.capacity_cap_exceeded is True
    assert out.fulfilled_units == out.fulfilled_meals == 0
    assert out.revenue_inr == out.ingredient_cost_inr == D("0.00")
    assert out.total_operating_cost_inr == D("1.01")
    assert out.actual_profit_inr == D("-1.01")
    assert out.hourly_earnings_inr is None and out.zero_hour_guard_triggered
    assert out.unit_contribution_margin_inr == D("10.23")


@pytest.mark.parametrize(("hours", "cap", "revenue", "surplus"), [
    ("0.49", 0, "0.00", "-1.01"),
    ("0.50", 1, "12.30", "9.22"),
    ("0.99", 1, "12.30", "9.22"),
    ("1.50", 3, "36.90", "29.68"),
])
def test_positive_service_capacity_still_floors_to_whole_units(hours, cap, revenue, surplus):
    out = calculate_financial_scenario(replace(SCENARIO, founder_hours_per_day=D(hours)))
    assert out.max_daily_units_by_hours == out.fulfilled_units == cap
    assert out.capacity_cap_exceeded is (cap < 3)
    assert out.revenue_inr == D(revenue)
    assert out.actual_profit_inr == D(surplus)
    assert out.zero_hour_guard_triggered is False


@pytest.mark.parametrize("duration", [D("0"), D("-0.01"), D("NaN"), D("Infinity")])
def test_invalid_service_duration_does_not_become_unbounded_capacity(duration):
    for hours in (D("0"), D("1")):
        with pytest.raises(ValueError, match="hours_per_unit must be finite and positive"):
            calculate_financial_scenario(replace(SCENARIO, founder_hours_per_day=hours, hours_per_unit=duration))


def test_missing_inputs_are_not_interpreted_as_explicit_zero():
    for missing in ("founder_hours_per_day", "hours_per_unit"):
        with pytest.raises(ValueError, match="Invalid decimal value"):
            calculate_financial_scenario(replace(SCENARIO, **{missing: None}))


@pytest.mark.parametrize("archetype", ["make_to_order", "buy_resell"])
def test_other_archetypes_keep_their_existing_zero_hour_semantics(archetype):
    out = calculate_financial_scenario(replace(SCENARIO, economic_archetype=archetype, hours_per_unit=D("0")))
    assert out.max_daily_units_by_hours is None
    assert out.capacity_cap_exceeded is False
    assert out.fulfilled_units == 3
    assert out.revenue_inr == D("36.90")
    assert out.hourly_earnings_inr is None and out.zero_hour_guard_triggered


def test_zero_capacity_does_not_erase_committed_costs_or_make_advance_a_sale():
    out = calculate_financial_scenario(replace(
        SCENARIO, cancelled_orders=1, ingredients_already_purchased=True, recoverable_ingredient_value_inr=D("0.40"),
        customer_advances_inr=D("0.51"), owner_draw_inr=D("0.11"), supplier_credit_payable_inr=D("0.20"),
    ))
    assert out.fulfilled_units == 0 and out.revenue_inr == D("0.00")
    assert out.cancellation_mode == "post_shop_committed"
    assert out.committed_cancellation_loss_inr == D("1.67")
    assert out.ingredient_cost_inr == D("6.21") and out.fixed_overhead_inr == D("1.01")
    assert out.actual_profit_inr == D("-7.22") and out.cash_on_hand_inr == D("-6.62")
    assert out.customer_advances_liability_inr == D("0.51")
    assert out.supplier_credit_payable_inr == D("0.20")


@pytest.mark.parametrize(("price", "margin"), [("2.07", "0.00"), ("1.98", "-0.09")])
def test_known_zero_or_negative_contribution_stays_separate_from_hours(price, margin):
    out = calculate_financial_scenario(replace(SCENARIO, selling_price_per_meal_inr=D(price)))
    assert out.unit_contribution_margin_inr == D(margin)
    assert out.break_even_units is None and out.break_even_achievable is False
    assert out.revenue_inr == D("0.00") and out.actual_profit_inr == D("-1.01")


def test_positive_capped_service_keeps_credit_receivables_separate_from_cash():
    out = calculate_financial_scenario(replace(
        SCENARIO, founder_hours_per_day=D("0.50"), credit_sales_unpaid_inr=D("3.01"),
    ))
    assert out.fulfilled_units == 1 and out.revenue_inr == D("12.30")
    assert out.credit_receivables_inr == D("3.01")
    assert out.cash_on_hand_inr == D("6.21") and out.actual_profit_inr == D("9.22")
