"""Conformance for the read-only financial calculations; no DB, model or network."""

import json
from decimal import Decimal
from pathlib import Path

import pytest

from app.services.finance.blueprint_cash import (
    MAX_EXACT,
    bill_preview,
    break_even_units,
    cash_ceiling,
    extra_sales_scenario,
    sales_summary,
)

FIXTURE = Path(__file__).resolve().parents[3] / "contracts/blueprint-v3/fixtures/home_idli.v1.json"


def all_cash(**edits):
    args = dict(
        pool="includes_household",
        total_paise=600000,
        reserve_paise=200000,
        commitments_paise=0,
        commitments_complete=True,
    )
    return cash_ceiling(**(args | edits))


def test_shared_idli_fixture_recomputed_from_operands():
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    money, bill = fixture["money"], fixture["bill"]
    assert (money["currency"], money["scale"]) == ("INR", 2)
    amounts = {r["id"]: r["quantity"] * r["unit_paise"] for r in bill["rows"]}
    assert len(amounts) == len(bill["rows"])
    assert all(amounts[row["id"]] == row["line_paise"] for row in bill["rows"])
    total = sum(amounts.values())
    assert total == bill["total_paise"] == 906700
    cases = {case["id"]: case["expect"] for case in fixture["cases"]}
    baseline = cash_ceiling(
        pool=money["pool"],
        total_paise=money["total_paise"],
        reserve_paise=money["reserve_paise"],
        commitments_paise=money["commitments_paise"],
    )
    assert baseline.provisional
    assert baseline.available_paise == money["available_paise"] == 400000
    base_bill = bill_preview(baseline, total, kind="quote")
    assert base_bill.gap_paise == cases["bill_warning"]["gap_paise"]
    corrected = cash_ceiling(
        pool=money["pool"],
        total_paise=money["total_paise"],
        reserve_paise=money["corrected_reserve_paise"],
        commitments_paise=money["commitments_paise"],
    )
    assert corrected.available_paise == money["corrected_available_paise"] == 300000
    assert bill_preview(corrected, total, kind="quote").gap_paise == 606700
    assert bill["gap_after_reserve_correction_paise"] == 606700
    assert bill_preview(baseline, total, kind="quote").gap_paise == bill["gap_paise"] == 506700
    assert cases["reserve_correction"]["approval_valid"] is False
    assert cases["reported_paid"]["reserve_released_automatically"] is False
    row = next(r for r in bill["rows"] if r["id"] == "packaging")
    ocr = bill["ocr_rehearsal"]
    wrong_sum = total + (ocr["misread_unit_paise"] - row["unit_paise"]) * row["quantity"]
    assert wrong_sum == ocr["reported_sum_paise"] == 1041700
    assert ocr["can_confirm_while_mismatched"] is False
    assert sum(amounts.values()) == ocr["corrected_sum_paise"]


def test_business_only_never_deducts_reserve_twice():
    cash = cash_ceiling(pool="business_only", total_paise=400000, reserve_paise=200000)
    assert (cash.available_paise, cash.reserve_deducted_paise) == (400000, 0)
    assert cash.new_commitments_deducted_paise is None
    assert cash.missing_facts == ("remaining_commitments",)


def test_count_commitments_only_once_and_apply_lower_founder_cap():
    gross = all_cash(commitments_paise=100000, already_deducted_paise=25000)
    assert gross.new_commitments_deducted_paise == 75000
    assert gross.available_paise == 325000
    assert not gross.provisional
    for cap, want in [(None, 325000), (400000, 325000), (300000, 300000), (0, 0)]:
        value = all_cash(commitments_paise=100000, already_deducted_paise=25000, cap_paise=cap)
        assert (value.available_paise, value.obligations_shortfall_paise) == (want, 0)


def test_floor_zero_and_separate_deficit_not_inflated_by_cap():
    cash = all_cash(reserve_paise=550000, commitments_paise=90000, cap_paise=10000)
    assert cash.available_paise == 0
    assert cash.obligations_shortfall_paise == 40000
    preview = bill_preview(cash, 5000, kind="quote")
    assert preview.gap_paise == 5000  # the existing obligations deficit is separate
    assert preview.status == "over_budget"


@pytest.mark.parametrize(
    ("edits", "fact"),
    [
        ({"pool": None}, "pool"),
        ({"total_paise": None}, "total_paise"),
        ({"reserve_paise": None}, "reserve_paise"),
    ],
)
def test_unknown_balance_basis_or_protected_reserve_has_no_ceiling(edits, fact):
    result = all_cash(**edits)
    assert fact in result.missing_facts
    assert result.available_paise is result.obligations_shortfall_paise is None
    bill = bill_preview(result, 100, kind="quote")
    assert bill.gap_paise is None and bill.next_step == "clarify_cash_facts"


def test_provisional_never_declares_affordability():
    cash = all_cash(commitments_complete=False)
    assert cash.available_paise == 400000
    assert bill_preview(cash, 400000, kind="quote").status == "provisional"
    assert bill_preview(cash, 400000, kind="quote").next_step == "clarify_cash_facts"
    over = bill_preview(cash, 906700, kind="quote")
    assert (over.status, over.next_step, over.provisional) == (
        "over_budget",
        "reduce_stage_or_cancel",
        True,
    )


def test_bill_reported_paid_is_truthful_record_only_and_not_deducted_again():
    cash = all_cash()
    before = bill_preview(cash, 906700, kind="reported_paid", balance_is_before_paid_bill=True)
    now = bill_preview(cash, 906700, kind="reported_paid")
    assert before.status == "over_budget" and before.gap_paise == 506700
    assert now.status == "insufficient_facts" and now.gap_paise is None
    assert (
        before.next_step
        == now.next_step
        == ("verify_amount_and_funding_then_separately_approve_record_only")
    )
    assert cash == all_cash()
    assert bill_preview(cash, 906700).next_step == "clarify_quote_or_paid"
    assert bill_preview(cash, 400000, kind="quote").next_step == "review_quote"


@pytest.mark.parametrize(
    "value",
    [-1, 1.0, float("inf"), float("nan"), True, "2000", Decimal("250"), MAX_EXACT + 1, {}, []],
)
def test_money_only_accepts_json_safe_exact_nonnegative_integers(value):
    with pytest.raises(ValueError):
        all_cash(total_paise=value)
    with pytest.raises(ValueError):
        bill_preview(all_cash(), value)
    with pytest.raises(ValueError):
        sales_summary(units_sold=1, price_each_paise=value, cost_each_paise=1)


@pytest.mark.parametrize(
    "edits",
    [
        {"pool": "unclear"},
        {"commitments_complete": 1},
        {"commitments_paise": None},
        {"already_deducted_paise": 1},
        {"cap_paise": False},
        {"reserve_paise": -1},
        {"commitments_paise": None, "already_deducted_paise": 1, "commitments_complete": False},
        {"reserve_paise": MAX_EXACT, "commitments_paise": MAX_EXACT, "total_paise": 0},
    ],
)
def test_reject_invalid_or_unrepresentable_cash_contexts(edits):
    with pytest.raises(ValueError):
        all_cash(**edits)


@pytest.mark.parametrize(
    "bill,kind,timing",
    [
        (0, "quote", False),
        (1, "executed", False),
        (1, "reported_paid", 1),
    ],
)
def test_reject_malformed_bill(bill, kind, timing):
    with pytest.raises(ValueError):
        bill_preview(all_cash(), bill, kind=kind, balance_is_before_paid_bill=timing)


def test_sales_margin_not_cash_receipts_or_profit():
    sale = sales_summary(
        units_sold=10,
        price_each_paise=5000,
        cost_each_paise=3000,
        fixed_paise=12000,
        unpaid_paise=10000,
    )
    assert (sale.revenue_paise, sale.unpaid_paise, sale.receipts_paise) == (50000, 10000, 40000)
    assert sale.unit_contribution_paise == 2000 and sale.contribution_paise == 20000
    assert sale.break_even_units == 6 and sale.surplus_after_stated_costs_paise == 8000
    assert sale.missing_facts == ("labour", "delivery")
    assert not hasattr(sale, "profit_paise")


def test_sales_missing_unpaid_or_fixed_not_assumed_zero():
    sale = sales_summary(units_sold=10, price_each_paise=5000, cost_each_paise=3000)
    assert sale.break_even_units is sale.surplus_after_stated_costs_paise is None
    assert sale.receipts_paise is None
    assert sale.missing_facts == ("fixed_cost", "unpaid_sales", "labour", "delivery")


@pytest.mark.parametrize(
    "fixed,contribution,want",
    [
        (12001, 2000, 7),
        (12000, 2000, 6),
        (100, -1, None),
        (100, 0, None),
        (0, -1, 0),
        (0, 0, 0),
        (MAX_EXACT, 2, 4503599627370496),
    ],
)
def test_break_even_rounds_up_or_is_unattainable(fixed, contribution, want):
    assert break_even_units(fixed, contribution) == want


def test_loss_per_sale_visible():
    sale = sales_summary(
        units_sold=3,
        price_each_paise=20,
        cost_each_paise=30,
        fixed_paise=1,
        unpaid_paise=0,
        labour_accounted=True,
        delivery_accounted=True,
    )
    assert sale.unit_contribution_paise == -10
    assert sale.surplus_after_stated_costs_paise == -31 and sale.break_even_units is None
    assert sale.missing_facts == ()


@pytest.mark.parametrize(
    "input_changes",
    [
        {"unpaid_paise": 51},
        {"units_sold": 2, "price_each_paise": MAX_EXACT},
        {"units_sold": 2, "cost_each_paise": MAX_EXACT},
        {"unpaid_paise": -100},
        {"price_each_paise": 0, "cost_each_paise": MAX_EXACT, "fixed_paise": 1},
        {"labour_accounted": "yes"},
    ],
)
def test_sales_validation_and_wire_range(input_changes):
    defaults = dict(units_sold=1, price_each_paise=50, cost_each_paise=30, unpaid_paise=0)
    with pytest.raises(ValueError):
        sales_summary(**(defaults | input_changes))


@pytest.mark.parametrize("units,delta", [(0, -60000), (12, -24000), (20, 0), (30, 30000)])
def test_market_stall_known_input_downside_is_not_a_forecast(units, delta):
    result = extra_sales_scenario(fee_paise=60000, unit_contribution_paise=3000, extra_units=units)
    assert result.break_even_extra_units == 20
    assert result.surplus_before_unstated_costs_paise == delta
    assert result.missing_costs == ("travel", "labour")


def test_stall_negative_contribution_and_invalid_units():
    scenario = dict(fee_paise=1000, unit_contribution_paise=-20)
    result = extra_sales_scenario(**scenario, extra_units=2)
    assert result.break_even_extra_units is None
    assert result.surplus_before_unstated_costs_paise == -1040
    with pytest.raises(ValueError):
        extra_sales_scenario(**scenario, extra_units=-1)
