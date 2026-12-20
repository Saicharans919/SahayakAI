"""Pure comparison of two explicitly selected fictional local quotes.

No provider, configuration, clock, persistence, entitlement, or market-rate
claim. The caller must supply the reviewed scope and comparison date, not
derive them from a quote. The default gate is off; do not wire it to client input.

Authority is deliberately NOT inferred from a source kind or reference here.
A future server-owned adapter must separately resolve approved publishers,
canonical market/area roles, as-of freshness, source conflicts, and consent
before enabling any non-fictional source. Unsupported scope has no estimate.
"""

import re
from dataclasses import dataclass
from datetime import date
from typing import Literal

from app.services.finance.blueprint_cash import MAX_EXACT

_REF = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}")

Currency = Literal["INR"]
AreaRole = Literal["selling", "operating", "delivery"]
EvidenceKind = Literal["primary_quote", "authorized_quote"]
PriceBasis = Literal["per_unit", "quoted_quantity"]
ChargeMode = Literal["included", "extra", "unknown"]
Reason = Literal[
    "feature_off",
    "invalid_request_scope",
    "fictional_pair_required",
    "invalid_provenance",
    "duplicate_provenance",
    "conflicting_provenance",
    "scope_mismatch",
    "outside_quote_dates",
    "missing_terms",
    "invalid_terms",
    "amount_out_of_range",
    "matched_fictional_pair",
]


@dataclass(frozen=True, slots=True, repr=False)
class PriceScope:
    """Canonical opaque refs, not free-form text, locations, or postal guesses.

    spec_ref represents grade, size or exact pack contents when material;
    unit_ref compares literally. No kg/pack/each conversion or quantity scaling.
    """

    item_ref: str
    spec_ref: str
    unit_ref: str
    quantity: int
    area_role: AreaRole
    area_ref: str
    market_ref: str
    currency: Currency = "INR"


@dataclass(frozen=True, slots=True, repr=False)
class QuoteProvenance:
    kind: EvidenceKind
    issuer_ref: str
    record_ref: str  # A globally canonical reference to one source record.
    origin_area_ref: str  # Where sent from, not the scope area where terms apply.
    observed_on: date
    valid_through: date  # Inclusive. No missing date may be imputed.


@dataclass(frozen=True, slots=True)
class Charge:
    mode: ChargeMode
    total_paise: int | None = None  # Whole quoted quantity; never per unit.


@dataclass(frozen=True, slots=True, repr=False)
class FictionalQuote:
    scope: PriceScope
    provenance: QuoteProvenance
    basis: PriceBasis
    amount_paise: int | None
    tax: Charge | None
    freight: Charge | None
    synthetic: Literal[True]


@dataclass(frozen=True, slots=True)
class QuoteTotal:
    base_paise: int
    tax: Charge  # Included is not a statement of zero tax.
    freight: Charge
    total_paise: int


@dataclass(frozen=True, slots=True)
class PriceComparison:
    status: Literal["unavailable", "comparable"]
    reason: Reason
    evidence_state: Literal["fictional_not_verified"] = "fictional_not_verified"
    left: QuoteTotal | None = None
    right: QuoteTotal | None = None
    right_minus_left_paise: int | None = None


def _ref(value: object) -> bool:
    return type(value) is str and _REF.fullmatch(value) is not None


def _one_of(value: object, *options: str) -> bool:
    return type(value) is str and value in options


def _amount(value: object) -> bool:
    return type(value) is int and 0 <= value <= MAX_EXACT


def _valid_scope(value: object) -> bool:
    return (
        type(value) is PriceScope
        and all(
            _ref(ref)
            for ref in (
                value.item_ref,
                value.spec_ref,
                value.unit_ref,
                value.area_ref,
                value.market_ref,
            )
        )
        and _one_of(value.area_role, "selling", "operating", "delivery")
        and _one_of(value.currency, "INR")
        and _amount(value.quantity)
        and value.quantity > 0
    )


def _valid_provenance(value: object) -> bool:
    return (
        type(value) is QuoteProvenance
        and _one_of(value.kind, "primary_quote", "authorized_quote")
        and _ref(value.issuer_ref)
        and _ref(value.record_ref)
        and _ref(value.origin_area_ref)
        and type(value.observed_on) is date
        and type(value.valid_through) is date
        and value.observed_on <= value.valid_through
    )


def _charge_reason(value: Charge | None) -> Reason | None:
    if value is None:
        return "missing_terms"
    if type(value) is not Charge or not _one_of(value.mode, "included", "extra", "unknown"):
        return "invalid_terms"
    if value.mode == "extra":
        if value.total_paise is None:
            return "missing_terms"
        return None if _amount(value.total_paise) else "invalid_terms"
    if value.total_paise is not None:  # Contradictory (including zero).
        return "invalid_terms"
    return "missing_terms" if value.mode == "unknown" else None


def _total(quote: FictionalQuote) -> tuple[QuoteTotal | None, Reason | None]:
    price = quote.amount_paise
    if not _one_of(quote.basis, "per_unit", "quoted_quantity"):
        return None, "invalid_terms"
    if price is not None and not _amount(price):
        return None, "invalid_terms"
    tax, freight = quote.tax, quote.freight
    reasons = (_charge_reason(tax), _charge_reason(freight))
    if "invalid_terms" in reasons:
        return None, "invalid_terms"
    if "missing_terms" in reasons or price is None or tax is None or freight is None:
        return None, "missing_terms"
    base = price * quote.scope.quantity if quote.basis == "per_unit" else price
    # Included contributes no *extra* amount. Extra 0 was explicitly written.
    total = base + (tax.total_paise or 0) + (freight.total_paise or 0)
    if not _amount(base) or not _amount(total):
        return None, "amount_out_of_range"
    return QuoteTotal(base, tax, freight, total), None


def compare_fictional_quotes(
    *,
    scope: PriceScope,
    as_of: date,
    left: FictionalQuote,
    right: FictionalQuote,
    enabled: bool = False,
) -> PriceComparison:
    """Compare independently sourced alternatives, not a market estimate.

    Only the same explicitly quoted scope, exact quantity, market and date
    compare. Strict expiry applies; origin may differ if the written areas
    covered match. A repeated record with conflicting metadata or amounts is
    not competing evidence. No source refs, arithmetic, partial totals, or
    best-price claim leak on an unavailable result.
    """

    def unavailable(reason: Reason) -> PriceComparison:
        return PriceComparison("unavailable", reason)

    if enabled is not True:
        return unavailable("feature_off")
    if not _valid_scope(scope) or type(as_of) is not date:
        return unavailable("invalid_request_scope")
    for quote in (left, right):
        if type(quote) is not FictionalQuote or quote.synthetic is not True:
            return unavailable("fictional_pair_required")
        if not _valid_provenance(quote.provenance):
            return unavailable("invalid_provenance")
        if not _valid_scope(quote.scope) or quote.scope != scope:
            return unavailable("scope_mismatch")
        if not quote.provenance.observed_on <= as_of <= quote.provenance.valid_through:
            return unavailable("outside_quote_dates")
    a, b = left.provenance, right.provenance
    left_total, left_error = _total(left)
    right_total, right_error = _total(right)
    for error in (left_error, right_error):
        if error is not None:
            return unavailable(error)
    if a.record_ref == b.record_ref:
        # Match only fully validated data, never compare untyped raw values.
        return unavailable("duplicate_provenance" if left == right else "conflicting_provenance")
    if a.issuer_ref == b.issuer_ref:
        return unavailable("duplicate_provenance")
    assert left_total is not None and right_total is not None
    return PriceComparison(
        "comparable",
        "matched_fictional_pair",
        left=left_total,
        right=right_total,
        right_minus_left_paise=right_total.total_paise - left_total.total_paise,
    )
