"""Pure-Python exact dated cash schedule and unit/MOQ calculator (Blueprint v3 MATH-01/02/03).

HARD BOUNDARY (enforced by AST test A16):
Uses ONLY Python standard library (`dataclasses`, `decimal`, `typing`).
Zero LLM imports, zero network imports, zero DB imports, zero float currency math.
All money is exact integer paise; all quantities use exact Decimal / scaled integers.
"""

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Literal

from app.services.finance.blueprint_cash import MAX_EXACT

CashEventKind = Literal["inflow", "outflow", "reserve_hold"]

# Exact rational conversion factors to canonical base unit inside each dimension.
# Never use float; every factor is an exact Decimal string.
_UNIT_CONVERSIONS: dict[str, tuple[str, Decimal]] = {
    # Area -> m2
    "m2": ("area", Decimal("1")),
    "sqm": ("area", Decimal("1")),
    "sq_m": ("area", Decimal("1")),
    "sqft": ("area", Decimal("0.09290304")),
    "sq_ft": ("area", Decimal("0.09290304")),
    # Mass -> g
    "g": ("mass", Decimal("1")),
    "gram": ("mass", Decimal("1")),
    "kg": ("mass", Decimal("1000")),
    # Volume -> ml
    "ml": ("volume", Decimal("1")),
    "l": ("volume", Decimal("1000")),
    "litre": ("volume", Decimal("1000")),
    "liter": ("volume", Decimal("1000")),
    # Count -> piece
    "piece": ("count", Decimal("1")),
    "unit": ("count", Decimal("1")),
    "dozen": ("count", Decimal("12")),
}


def _check_int(name: str, value: object, *, signed: bool = False) -> int:
    minimum = -MAX_EXACT if signed else 0
    if type(value) is not int or not minimum <= value <= MAX_EXACT:
        raise ValueError(f"{name} must be an exact integer in [{minimum}, {MAX_EXACT}]")
    return value


def _check_positive_decimal(name: str, value: Decimal | int | str) -> Decimal:
    if isinstance(value, (bool, float)):
        raise ValueError(f"{name} must be an exact Decimal, integer, or numeric string")
    try:
        dec = value if isinstance(value, Decimal) else Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"{name} is not a valid decimal number") from exc
    if not dec.is_finite() or dec <= Decimal("0"):
        raise ValueError(f"{name} must be finite and greater than zero")
    return dec


@dataclass(frozen=True, slots=True)
class DatedCashEvent:
    day_index: int
    label: str
    kind: CashEventKind
    amount_paise: int
    sequence: int = 0


@dataclass(frozen=True, slots=True)
class DatedCashStep:
    day_index: int
    label: str
    kind: CashEventKind
    delta_paise: int
    balance_after_paise: int
    is_shortfall: bool


@dataclass(frozen=True, slots=True)
class DatedCashSchedule:
    opening_cash_paise: int
    ending_balance_paise: int
    lowest_balance_paise: int
    lowest_balance_day: int | None
    has_shortfall: bool
    first_shortfall_day: int | None
    first_shortfall_event_label: str | None
    first_shortfall_paise: int
    peak_shortfall_paise: int
    minimum_extra_cash_needed_paise: int
    steps: tuple[DatedCashStep, ...]


def project_dated_cash_schedule(
    *,
    opening_cash_paise: int,
    events: tuple[DatedCashEvent, ...] | list[DatedCashEvent],
    outflows_before_inflows: bool = True,
) -> DatedCashSchedule:
    """Project exact running cash balance chronologically in integer paise.

    Identifies the FIRST cash deficit (never masked by later inflows) and the
    peak deficit across the horizon. When `outflows_before_inflows=True` (default),
    same-day outflows and reserve holds are applied before same-day inflows so
    intraday timing gaps are surfaced conservatively.
    """
    opening = _check_int("opening_cash_paise", opening_cash_paise, signed=True)
    if type(outflows_before_inflows) is not bool:
        raise ValueError("outflows_before_inflows must be true or false")

    validated: list[DatedCashEvent] = []
    for idx, ev in enumerate(events):
        day = _check_int(f"events[{idx}].day_index", ev.day_index)
        amt = _check_int(f"events[{idx}].amount_paise", ev.amount_paise)
        seq = _check_int(f"events[{idx}].sequence", ev.sequence)
        if ev.kind not in ("inflow", "outflow", "reserve_hold"):
            raise ValueError(f"Unknown cash event kind: {ev.kind}")
        validated.append(
            DatedCashEvent(
                day_index=day,
                label=ev.label.strip() or f"Event {idx + 1}",
                kind=ev.kind,
                amount_paise=amt,
                sequence=seq,
            )
        )

    def _kind_priority(kind: CashEventKind) -> int:
        if outflows_before_inflows:
            return 0 if kind in ("reserve_hold", "outflow") else 1
        return 0 if kind == "inflow" else 1

    ordered = sorted(
        enumerate(validated),
        key=lambda item: (
            item[1].day_index,
            _kind_priority(item[1].kind),
            item[1].sequence,
            item[0],
        ),
    )

    balance = opening
    lowest_balance = opening
    lowest_day: int | None = 0 if opening < 0 else None
    first_shortfall_day: int | None = 0 if opening < 0 else None
    first_shortfall_label: str | None = "opening_balance" if opening < 0 else None
    first_shortfall_paise = -opening if opening < 0 else 0
    steps: list[DatedCashStep] = []

    for _, ev in ordered:
        delta = ev.amount_paise if ev.kind == "inflow" else -ev.amount_paise
        balance = _check_int("running_balance_paise", balance + delta, signed=True)
        is_short = balance < 0
        steps.append(
            DatedCashStep(
                day_index=ev.day_index,
                label=ev.label,
                kind=ev.kind,
                delta_paise=delta,
                balance_after_paise=balance,
                is_shortfall=is_short,
            )
        )
        if is_short and first_shortfall_day is None:
            first_shortfall_day = ev.day_index
            first_shortfall_label = ev.label
            first_shortfall_paise = -balance
        if balance < lowest_balance:
            lowest_balance = balance
            lowest_day = ev.day_index

    peak_shortfall = max(0, -lowest_balance)
    return DatedCashSchedule(
        opening_cash_paise=opening,
        ending_balance_paise=balance,
        lowest_balance_paise=lowest_balance,
        lowest_balance_day=lowest_day,
        has_shortfall=peak_shortfall > 0,
        first_shortfall_day=first_shortfall_day,
        first_shortfall_event_label=first_shortfall_label,
        first_shortfall_paise=first_shortfall_paise,
        peak_shortfall_paise=peak_shortfall,
        minimum_extra_cash_needed_paise=peak_shortfall,
        steps=tuple(steps),
    )


def convert_quantity(
    *,
    quantity: Decimal | int | str,
    from_unit: str,
    to_unit: str,
) -> Decimal:
    """Convert an exact Decimal quantity between compatible physical or count units."""
    qty = _check_positive_decimal("quantity", quantity)
    src = from_unit.strip().lower()
    dst = to_unit.strip().lower()
    if src == dst:
        return qty
    src_entry = _UNIT_CONVERSIONS.get(src)
    dst_entry = _UNIT_CONVERSIONS.get(dst)
    if src_entry is None or dst_entry is None or src_entry[0] != dst_entry[0]:
        raise ValueError(f"Incompatible or unknown units: '{from_unit}' -> '{to_unit}'")
    return (qty * src_entry[1]) / dst_entry[1]


def _ceil_decimal_ratio(numerator: Decimal, denominator: Decimal) -> int:
    """Exact ceiling of numerator / denominator using integer arithmetic (zero float drift)."""
    # Scale both exact Decimals to integers via common exponent.
    n_tup = numerator.as_tuple()
    d_tup = denominator.as_tuple()
    n_exp = int(n_tup.exponent)  # type: ignore[arg-type]
    d_exp = int(d_tup.exponent)  # type: ignore[arg-type]
    shift = max(0, -n_exp, -d_exp)
    scale = Decimal(10) ** shift
    n_int = int((numerator * scale).to_integral_exact())
    d_int = int((denominator * scale).to_integral_exact())
    if d_int <= 0:
        raise ValueError("denominator must be positive")
    return -(-n_int // d_int)


@dataclass(frozen=True, slots=True)
class MoqPurchasePlan:
    required_quantity_in_pack_unit: Decimal
    pack_unit: str
    packs_needed_before_moq: int
    packs_to_order: int
    moq_binding: bool
    excess_packs: int
    total_delivered_quantity: Decimal
    price_per_pack_paise: int
    total_cost_paise: int
    available_cash_paise: int | None
    cash_gap_paise: int | None
    within_budget: bool | None


def compute_moq_purchase_plan(
    *,
    required_quantity: Decimal | int | str,
    required_unit: str,
    coverage_per_pack: Decimal | int | str,
    pack_unit: str,
    price_per_pack_paise: int,
    moq_packs: int = 1,
    pack_increment: int = 1,
    available_cash_paise: int | None = None,
) -> MoqPurchasePlan:
    """Compute exact pack count, MOQ/increment rounding, total paise cost, and cash gap.

    Example (Kurnool Tile Job Card 2):
      22 m2 needed, 2 m2/box -> 11 boxes needed, supplier MOQ = 12 boxes, ₹210/box
      -> order 12 boxes, total ₹2,520 (252000 paise); with ₹2,000 available -> gap ₹520 (52000 paise).
    """
    converted_req = convert_quantity(
        quantity=required_quantity,
        from_unit=required_unit,
        to_unit=pack_unit,
    )
    cov = _check_positive_decimal("coverage_per_pack", coverage_per_pack)
    unit_price = _check_int("price_per_pack_paise", price_per_pack_paise)
    moq = _check_int("moq_packs", moq_packs)
    inc = _check_int("pack_increment", pack_increment)
    if moq < 1:
        raise ValueError("moq_packs must be at least 1")
    if inc < 1:
        raise ValueError("pack_increment must be at least 1")
    if available_cash_paise is not None:
        _check_int("available_cash_paise", available_cash_paise)

    needed = _ceil_decimal_ratio(converted_req, cov)
    after_moq = max(needed, moq)
    # Round up to supplier pack_increment multiple
    packs_to_order = -(-after_moq // inc) * inc
    total_cost = _check_int("total_cost_paise", packs_to_order * unit_price)
    delivered = Decimal(packs_to_order) * cov

    if available_cash_paise is None:
        gap = None
        within = None
    else:
        gap = max(0, total_cost - available_cash_paise)
        within = gap == 0

    return MoqPurchasePlan(
        required_quantity_in_pack_unit=converted_req,
        pack_unit=pack_unit.strip(),
        packs_needed_before_moq=needed,
        packs_to_order=packs_to_order,
        moq_binding=packs_to_order > needed,
        excess_packs=packs_to_order - needed,
        total_delivered_quantity=delivered,
        price_per_pack_paise=unit_price,
        total_cost_paise=total_cost,
        available_cash_paise=available_cash_paise,
        cash_gap_paise=gap,
        within_budget=within,
    )
