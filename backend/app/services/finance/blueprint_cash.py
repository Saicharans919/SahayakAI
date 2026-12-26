"""Exact, side-effect-free INR previews for blueprint sections 9, 11 and 12.

All money is integer paise. One period and one currency per calculation; no
rounding other than break-even rounded UP to a whole unit. Inputs come from
confirmed facts or a labelled example, never inferred terms or model arithmetic.
These values are neither approval tokens nor instructions to change any record.
"""

from dataclasses import dataclass

# Common exact wire range for JSON consumers (including JavaScript).
MAX_EXACT = 2**53 - 1


def _integer(name: str, value: object, *, signed: bool = False) -> int:
    minimum = -MAX_EXACT if signed else 0
    if type(value) is not int or not minimum <= value <= MAX_EXACT:
        raise ValueError(f"{name} must be an exact integer in [{minimum}, {MAX_EXACT}]")
    return value


def _optional(name: str, value: int | None) -> None:
    if value is not None:
        _integer(name, value)


def _flag(name: str, value: bool) -> None:
    if type(value) is not bool:
        raise ValueError(f"{name} must be true or false")


@dataclass(frozen=True, slots=True)
class CashCeiling:
    # Signed only in subcalculations; these amounts are never negative.
    available_paise: int | None
    obligations_shortfall_paise: int | None
    reserve_deducted_paise: int | None
    new_commitments_deducted_paise: int | None
    missing_facts: tuple[str, ...]

    @property
    def provisional(self) -> bool:
        return bool(self.missing_facts)


def cash_ceiling(
    *,
    pool: str | None,
    total_paise: int | None,
    reserve_paise: int | None = None,
    commitments_paise: int | None = None,
    already_deducted_paise: int = 0,
    cap_paise: int | None = None,
    commitments_complete: bool = False,
) -> CashCeiling:
    """Available ceiling from the stated balance, never a purchase authorisation.

    'includes_household': reserve is inside the pool. 'business_only': home
    money is already outside it. Commitments are a separate gross amount;
    already_deducted is the part already reflected in the balance or reserve.
    An absent cap means no additional founder-set cap. Unknown commitments
    give an upper bound on spendable cash and lower bound on obligations gap.
    In contrast, unknown cash/basis/required reserve gives NO spendable figure.
    """
    if pool not in (None, "includes_household", "business_only"):
        raise ValueError("unknown cash pool")
    _optional("total_paise", total_paise)
    _optional("reserve_paise", reserve_paise)
    _optional("commitments_paise", commitments_paise)
    _optional("cap_paise", cap_paise)
    _integer("already_deducted_paise", already_deducted_paise)
    _flag("commitments_complete", commitments_complete)
    if commitments_complete and commitments_paise is None:
        raise ValueError("a complete commitments amount must be explicit, including zero")
    if already_deducted_paise > (commitments_paise or 0):
        raise ValueError("already deducted commitments exceed the stated commitments")
    undeducted = None if commitments_paise is None else commitments_paise - already_deducted_paise
    missing = []
    if total_paise is None:
        missing.append("total_paise")
    if pool is None:
        missing.append("pool")
    reserve = {"business_only": 0, "includes_household": reserve_paise, None: None}[pool]
    if pool == "includes_household" and reserve is None:
        missing.append("reserve_paise")
    if not commitments_complete:
        missing.append("remaining_commitments")
    if total_paise is None or reserve is None:
        return CashCeiling(None, None, reserve, undeducted, tuple(missing))
    net = total_paise - reserve - (undeducted or 0)
    shortfall = _integer("obligations_shortfall_paise", max(0, -net))
    available = max(0, net)
    if cap_paise is not None:
        available = min(available, cap_paise)
    return CashCeiling(available, shortfall, reserve, undeducted, tuple(missing))


@dataclass(frozen=True, slots=True)
class BillPreview:
    bill_paise: int
    available_before_bill_paise: int | None
    gap_paise: int | None
    status: str
    next_step: str
    provisional: bool


def bill_preview(
    cash: CashCeiling,
    bill_paise: int,
    *,
    kind: str = "unknown",
    balance_is_before_paid_bill: bool = False,
) -> BillPreview:
    """Compare a quote to available cash; never subtract a paid bill a second time.

    For an already-paid bill only the *pre-payment* snapshot is comparable.
    The route always asks to verify amount and funding, then separately approve
    a truthful record. No payment, posting or reserve mutation occurs here.
    """
    _integer("bill_paise", bill_paise)
    if bill_paise == 0:
        raise ValueError("bill amount must be positive")
    if kind not in ("quote", "reported_paid", "unknown"):
        raise ValueError("unknown bill kind")
    _flag("balance_is_before_paid_bill", balance_is_before_paid_bill)
    available = cash.available_paise
    if kind == "reported_paid" and not balance_is_before_paid_bill:
        available = None
    gap = None if available is None else max(0, bill_paise - available)
    if gap is None:
        status = "insufficient_facts"
    elif gap > 0:
        status = "over_budget"
    else:
        status = "provisional" if cash.provisional else "within_stated_ceiling"
    if kind == "reported_paid":
        next_step = "verify_amount_and_funding_then_separately_approve_record_only"
    elif kind == "unknown":
        next_step = "clarify_quote_or_paid"
    elif status == "over_budget":
        next_step = "reduce_stage_or_cancel"
    elif status == "within_stated_ceiling":
        next_step = "review_quote"
    else:
        next_step = "clarify_cash_facts"
    return BillPreview(
        bill_paise,
        available,
        gap,
        status,
        next_step,
        cash.provisional or available is None,
    )


def break_even_units(fixed_paise: int, unit_contribution_paise: int) -> int | None:
    """Minimum whole units covering stated costs. Zero fixed cost breaks even at zero."""
    _integer("fixed_paise", fixed_paise)
    _integer("unit_contribution_paise", unit_contribution_paise, signed=True)
    if fixed_paise == 0:
        return 0
    if unit_contribution_paise <= 0:
        return None
    return -(-fixed_paise // unit_contribution_paise)


@dataclass(frozen=True, slots=True)
class SalesSummary:
    revenue_paise: int
    unpaid_paise: int | None
    receipts_paise: int | None
    variable_cost_paise: int
    unit_contribution_paise: int
    contribution_paise: int
    surplus_after_stated_costs_paise: int | None
    break_even_units: int | None
    missing_facts: tuple[str, ...]


def sales_summary(
    *,
    units_sold: int,
    price_each_paise: int,
    cost_each_paise: int,
    fixed_paise: int | None = None,
    unpaid_paise: int | None = None,
    labour_accounted: bool = False,
    delivery_accounted: bool = False,
) -> SalesSummary:
    """One period: receivables are not receipts. No loan/draw/advance counts as sales.

    Missing labour or delivery is exposed, never silently costed at zero. Costs
    passed in are the *stated* costs, not an assertion of fully costed profit.
    Set an accounted flag only if included or confirmed not applicable.
    """
    _integer("units_sold", units_sold)
    _integer("price_each_paise", price_each_paise)
    _integer("cost_each_paise", cost_each_paise)
    _optional("fixed_paise", fixed_paise)
    _optional("unpaid_paise", unpaid_paise)
    _flag("labour_accounted", labour_accounted)
    _flag("delivery_accounted", delivery_accounted)
    revenue = _integer("revenue_paise", units_sold * price_each_paise)
    cost = _integer("variable_cost_paise", units_sold * cost_each_paise)
    if unpaid_paise is not None and unpaid_paise > revenue:
        raise ValueError("unpaid current-period sales exceed those sales")
    contribution = revenue - cost
    unit_contribution = price_each_paise - cost_each_paise
    missing = tuple(
        name
        for name, unknown in (
            ("fixed_cost", fixed_paise is None),
            ("unpaid_sales", unpaid_paise is None),
            ("labour", not labour_accounted),
            ("delivery", not delivery_accounted),
        )
        if unknown
    )
    surplus = (
        None
        if fixed_paise is None
        else _integer(
            "surplus",
            contribution - fixed_paise,
            signed=True,
        )
    )
    return SalesSummary(
        revenue,
        unpaid_paise,
        None if unpaid_paise is None else revenue - unpaid_paise,
        cost,
        unit_contribution,
        contribution,
        surplus,
        None if fixed_paise is None else break_even_units(fixed_paise, unit_contribution),
        missing,
    )


@dataclass(frozen=True, slots=True)
class ExtraSalesScenario:
    extra_units: int
    break_even_extra_units: int | None
    surplus_before_unstated_costs_paise: int
    missing_costs: tuple[str, ...]


def extra_sales_scenario(
    *,
    fee_paise: int,
    unit_contribution_paise: int,
    extra_units: int,
    travel_accounted: bool = False,
    labour_accounted: bool = False,
) -> ExtraSalesScenario:
    """A caller-specified 'what if', not demand evidence or a borrowing recommendation.

    Repeat with weak sales and a higher count. Each additional unit's
    contribution is after stated variable costs. No implied sales forecast.
    """
    threshold = break_even_units(fee_paise, unit_contribution_paise)
    _integer("extra_units", extra_units)
    _flag("travel_accounted", travel_accounted)
    _flag("labour_accounted", labour_accounted)
    delta = _integer(
        "incremental_surplus",
        extra_units * unit_contribution_paise - fee_paise,
        signed=True,
    )
    missing = tuple(
        name
        for name, accounted in (("travel", travel_accounted), ("labour", labour_accounted))
        if not accounted
    )
    return ExtraSalesScenario(extra_units, threshold, delta, missing)
