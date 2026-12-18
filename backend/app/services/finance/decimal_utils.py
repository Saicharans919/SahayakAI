"""Deterministic Decimal arithmetic primitives for INR accounting and safety guards.

Pure Python standard library only (`decimal`, `dataclasses`). Never uses float arithmetic.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

ZERO = Decimal("0.00")
ONE_HUNDRED = Decimal("100")
INR_QUANT = Decimal("0.01")


@dataclass(frozen=True, slots=True)
class SafeDivisionResult:
    value: Decimal | None
    divided_by_zero: bool
    note: str = ""


def to_decimal(raw: Decimal | int | str) -> Decimal:
    """Convert strict numeric input (Decimal, int, or numeric string) into exact Decimal.

    Explicitly rejects `float` to prevent IEEE-754 binary rounding drift in money math.
    """
    if isinstance(raw, bool) or isinstance(raw, float):
        raise TypeError("Currency and quantity math must not accept float or bool inputs.")
    if isinstance(raw, Decimal):
        return raw
    try:
        return Decimal(str(raw).strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid decimal value: {raw!r}") from exc


def quantize_inr(amount: Decimal | int | str) -> Decimal:
    """Round an exact Decimal amount to INR paise precision using ROUND_HALF_UP."""
    return to_decimal(amount).quantize(INR_QUANT, rounding=ROUND_HALF_UP)


def safe_divide(
    numerator: Decimal | int | str,
    denominator: Decimal | int | str,
    *,
    quantize: bool = True,
) -> SafeDivisionResult:
    """Divide two Decimals with an explicit zero/non-positive denominator guard (A07)."""
    num = to_decimal(numerator)
    den = to_decimal(denominator)
    if den == Decimal("0"):
        return SafeDivisionResult(
            value=None,
            divided_by_zero=True,
            note="Denominator is zero; division skipped safely.",
        )
    quotient = num / den
    return SafeDivisionResult(
        value=quantize_inr(quotient) if quantize else quotient,
        divided_by_zero=False,
    )


@dataclass(frozen=True, slots=True)
class CapitalReserveImpact:
    business_limit_inr: Decimal
    spent_so_far_inr: Decimal
    proposed_expense_inr: Decimal
    projected_total_spend_inr: Decimal
    remaining_limit_inr: Decimal
    exceeds_business_limit: bool
    over_limit_by_inr: Decimal
    # A02 invariant: Capital reserve warnings NEVER block recording an actual incurred expense
    blocks_recording: bool = False


def compute_business_limit(
    *,
    total_savings: Decimal | int | str,
    household_reserve: Decimal | int | str,
) -> Decimal:
    """Household Capital Firewall calculation (e.g., ₹10,000 - ₹6,000 = ₹4,000).

    Never returns a negative limit; if reserve exceeds savings, business limit is ₹0.00.
    """
    savings = quantize_inr(total_savings)
    reserve = quantize_inr(household_reserve)
    if savings < ZERO or reserve < ZERO:
        raise ValueError("Total savings and household reserve cannot be negative.")
    remaining = savings - reserve
    return quantize_inr(remaining if remaining > ZERO else ZERO)


def check_capital_reserve_impact(
    *,
    business_limit: Decimal | int | str,
    spent_so_far: Decimal | int | str,
    proposed_expense: Decimal | int | str,
) -> CapitalReserveImpact:
    """Evaluate whether an expense crosses the protected business capital limit (A02).

    Returns a non-blocking warning payload (`blocks_recording=False`) so actual expenses
    are always recorded accurately while warning the founder clearly.
    """
    limit_val = quantize_inr(business_limit)
    spent_val = quantize_inr(spent_so_far)
    expense_val = quantize_inr(proposed_expense)
    if expense_val < ZERO:
        raise ValueError("Expense amount cannot be negative.")

    projected = quantize_inr(spent_val + expense_val)
    exceeds = projected > limit_val
    over_by = quantize_inr(projected - limit_val) if exceeds else ZERO
    remaining = quantize_inr(limit_val - projected) if not exceeds else ZERO
    return CapitalReserveImpact(
        business_limit_inr=limit_val,
        spent_so_far_inr=spent_val,
        proposed_expense_inr=expense_val,
        projected_total_spend_inr=projected,
        remaining_limit_inr=remaining,
        exceeds_business_limit=exceeds,
        over_limit_by_inr=over_by,
        blocks_recording=False,
    )
