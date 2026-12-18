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
