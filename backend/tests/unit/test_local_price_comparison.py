"""Backend app contract for exact fictional price comparison, with no service calls."""

from dataclasses import asdict, replace
from datetime import date, datetime

import pytest

from app.services.finance.blueprint_cash import MAX_EXACT
from app.services.finance.local_price_comparison import (
    Charge,
    FictionalQuote,
    PriceScope,
    QuoteProvenance,
    compare_fictional_quotes,
)

DAY = date(2026, 1, 10)
LAST = date(2026, 1, 20)
SCOPE = PriceScope("box", "food_safe_2l_pack_10", "pack", 3, "delivery", "area_a", "market_a")
LEFT = FictionalQuote(
    SCOPE,
    QuoteProvenance("primary_quote", "issuer_a", "record_a", "area_b", DAY, LAST),
    "per_unit",
    1_250,
    Charge("included"),
    Charge("extra", 0),
    True,
)
RIGHT = FictionalQuote(
    SCOPE,
    QuoteProvenance("authorized_quote", "issuer_b", "record_b", "area_c", DAY, LAST),
    "quoted_quantity",
    2_700,
    Charge("extra", 50),
    Charge("extra", 200),
    True,
)


def compare(left=LEFT, right=RIGHT, **edits):
    args = dict(scope=SCOPE, as_of=DAY, left=left, right=right, enabled=True)
    return compare_fictional_quotes(**(args | edits))


def blocked(result, reason):
    assert asdict(result) == {
        "status": "unavailable",
        "reason": reason,
        "evidence_state": "fictional_not_verified",
        "left": None,
        "right": None,
        "right_minus_left_paise": None,
    }


def test_default_off_and_nonboolean_gates_never_read_quote_inputs():
    assert compare_fictional_quotes(scope=SCOPE, as_of=DAY, left=LEFT, right=RIGHT).reason == (
        "feature_off"
    )
    for gate in (False, None, 1, "true"):
        blocked(compare(left=object(), right=object(), enabled=gate), "feature_off")


def test_exact_bases_and_landed_totals_for_different_origins_serving_one_area():
    result = compare()
    assert result.status == "comparable"
    assert result.reason == "matched_fictional_pair"
    assert result.evidence_state == "fictional_not_verified"
    assert (result.left.base_paise, result.left.total_paise) == (3_750, 3_750)
    assert result.left.tax == Charge("included")
    assert result.left.freight == Charge("extra", 0)
    assert (result.right.base_paise, result.right.total_paise) == (2_700, 2_950)
    assert result.right_minus_left_paise == -800
    assert compare(LEFT, replace(RIGHT, amount_paise=3_500)).right_minus_left_paise == 0
    assert compare(RIGHT, LEFT).right_minus_left_paise == 800
    assert compare(as_of=LAST) == result
    payload = repr(asdict(result))
    assert all(ref not in payload for ref in ("area_a", "market_a", "issuer_a", "record_b"))
    assert all(field not in payload for field in ("winner", "buy", "market_rate"))


def test_zero_is_an_explicit_amount_not_blank_or_included():
    zero = replace(LEFT, amount_paise=0, tax=Charge("extra", 0), freight=Charge("extra", 0))
    comparison = compare(zero)
    assert comparison.left.total_paise == 0
    assert comparison.right_minus_left_paise == 2_950
    assert comparison.left.tax.mode == comparison.left.freight.mode == "extra"
    blocked(compare(replace(zero, amount_paise=None)), "missing_terms")
    blocked(compare(replace(zero, freight=None)), "missing_terms")
    blocked(compare(replace(zero, freight=Charge("extra"))), "missing_terms")
    blocked(compare(replace(zero, freight=Charge("unknown"))), "missing_terms")
    blocked(compare(replace(zero, tax=Charge("included", 0))), "invalid_terms")


@pytest.mark.parametrize(
    "edits",
    [
        {"item_ref": "another"},
        {"spec_ref": "food_safe_2l_pack_25"},
        {"unit_ref": "item"},
        {"unit_ref": "kg"},
        {"quantity": 2},
        {"quantity": 0},
        {"area_role": "selling"},
        {"area_role": "operating"},
        {"area_ref": "area_nearby"},
        {"market_ref": "market_wholesale"},
        {"currency": "USD"},
    ],
)
def test_no_inferred_scope_dim_conversion_or_substitution(edits):
    blocked(compare(right=replace(RIGHT, scope=replace(SCOPE, **edits))), "scope_mismatch")


@pytest.mark.parametrize("role", ["selling", "operating", "delivery"])
def test_exact_explicit_roles_are_supported_without_mapping(role):
    scope = replace(SCOPE, area_role=role)
    result = compare(replace(LEFT, scope=scope), replace(RIGHT, scope=scope), scope=scope)
    assert result.status == "comparable"


@pytest.mark.parametrize(
    "edits",
    [
        {"area_role": "generic"},
        {"area_ref": ""},
        {"item_ref": "free text"},
        {"spec_ref": None},
        {"market_ref": None},
        {"quantity": True},
        {"quantity": "3"},
        {"quantity": 3.0},
        {"quantity": MAX_EXACT + 1},
    ],
)
def test_bad_request_context_is_not_inferred_from_two_quotes(edits):
    blocked(compare(scope=replace(SCOPE, **edits)), "invalid_request_scope")


@pytest.mark.parametrize(
    "quote", [None, {"synthetic": True}, replace(LEFT, synthetic=False), replace(LEFT, synthetic=1)]
)
def test_real_or_untyped_input_cannot_enter_fictional_comparison(quote):
    blocked(compare(left=quote), "fictional_pair_required")


@pytest.mark.parametrize(
    "edits",
    [
        {"kind": "market_guess"},
        {"issuer_ref": None},
        {"record_ref": ""},
        {"record_ref": "https://synthetic.invalid/evidence"},
        {"origin_area_ref": ""},
        {"observed_on": "2026-01-10"},
        {"observed_on": datetime(2026, 1, 10)},
        {"valid_through": None},
        {"valid_through": date(2026, 1, 9)},
    ],
)
def test_unfounded_source_and_invalid_date_metadata_yield_no_numbers(edits):
    quote = replace(RIGHT, provenance=replace(RIGHT.provenance, **edits))
    blocked(compare(right=quote), "invalid_provenance")


def test_requested_day_must_be_in_both_dates_and_never_defaults_to_today():
    blocked(compare(as_of="2026-01-10"), "invalid_request_scope")
    blocked(compare(as_of=datetime(2026, 1, 10)), "invalid_request_scope")
    blocked(compare(as_of=date(2026, 1, 9)), "outside_quote_dates")
    blocked(compare(as_of=date(2026, 1, 21)), "outside_quote_dates")
    narrower = replace(RIGHT, provenance=replace(RIGHT.provenance, valid_through=DAY))
    blocked(compare(right=narrower, as_of=LAST), "outside_quote_dates")
    future = replace(RIGHT, provenance=replace(RIGHT.provenance, observed_on=LAST))
    blocked(compare(right=future, as_of=DAY), "outside_quote_dates")


def test_two_offers_are_not_independent_if_record_or_issuer_is_reused():
    blocked(compare(right=LEFT), "duplicate_provenance")
    blocked(compare(right=replace(LEFT, amount_paise=1_251)), "conflicting_provenance")
    reused = replace(RIGHT, provenance=replace(RIGHT.provenance, record_ref="record_a"))
    blocked(compare(right=reused), "conflicting_provenance")
    one_issuer = replace(RIGHT, provenance=replace(RIGHT.provenance, issuer_ref="issuer_a"))
    blocked(compare(right=one_issuer), "duplicate_provenance")


@pytest.mark.parametrize(
    "edits",
    [
        {"basis": ""},
        {"basis": "per_pack_or_order"},
        {"amount_paise": -1},
        {"amount_paise": "0"},
        {"amount_paise": 0.0},
        {"amount_paise": False},
        {"tax": Charge("extra", False)},
        {"tax": Charge("unknown", 0)},
        {"freight": Charge("extra", -1)},
        {"freight": Charge("unknown", 0)},
        {"freight": {"mode": "extra", "total_paise": 0}},
    ],
)
def test_reject_invalid_or_ambiguous_terms_without_using_valid_side(edits):
    blocked(compare(right=replace(RIGHT, **edits)), "invalid_terms")


def test_exact_wire_limit_checks_multiplication_then_landed_addition():
    upper = replace(LEFT, basis="quoted_quantity", amount_paise=MAX_EXACT)
    assert compare(upper).left.total_paise == MAX_EXACT
    blocked(compare(replace(upper, basis="per_unit")), "amount_out_of_range")
    blocked(compare(replace(upper, freight=Charge("extra", 1))), "amount_out_of_range")
