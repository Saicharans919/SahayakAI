"""Deterministic, stateless preparation sheets. No document is saved or submitted."""
from __future__ import annotations

import re
import unicodedata
from decimal import Decimal

from app.schemas.domain import CoFounderDocumentPdfRequest
from app.services.finance.decimal_utils import ZERO, quantize_inr
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.location.pincode_router import (
    CURATED_PINCODES,
    get_confirmed_pincode_state,
    resolve_pincode_offices,
)

PMMY_INFO_URL = "https://www.financialservices.gov.in/node/3467"
PLACEHOLDER = "[Carry ORIGINAL in person to Bank / CSC]"
_ID12 = re.compile(r"(?<!\d)\d(?:[\s-]*\d){11}(?!\d)")
_PAN = re.compile(r"(?i)(?<![A-Za-z0-9])[A-Z](?:[\s-]*[A-Z]){4}(?:[\s-]*\d){4}[\s-]*[A-Z](?![A-Za-z0-9])")
_PIN = re.compile(r"[1-9][0-9]{5}")
_FLAGSHIPS = {"home_tiffin", "home_tuition", "mushroom_farming"}


def safe_pincode(value: str | None) -> str | None:
    pin = (value or "").strip()
    return pin if _PIN.fullmatch(pin) else None


def contains_private_id(value: str) -> bool:
    value = unicodedata.normalize("NFKC", value)
    return bool(_ID12.search(value) or _PAN.search(value))


def _ascii(value: object) -> str:
    s = unicodedata.normalize("NFKC", str(value))
    # Test both before and after normalizing to printable ASCII.
    s = _PAN.sub(PLACEHOLDER, _ID12.sub(PLACEHOLDER, s))
    s = s.replace("₹", "Rs. ").replace("—", "-").replace("–", "-")
    s = " ".join("".join(c if 32 <= ord(c) <= 126 else " " for c in s).split())
    return _PAN.sub(PLACEHOLDER, _ID12.sub(PLACEHOLDER, s))


def _money(value: Decimal) -> str:
    return f"Rs. {quantize_inr(value):,.2f}"


def note_figures(
    *, key: str, category: str, budget: Decimal, state: str,
    price: Decimal | None, cost: Decimal | None, units: int | None,
) -> tuple[Decimal, Decimal, Decimal, Decimal, int, bool]:
    """One engine and identical pricing assumptions for preview and download."""
    from app.services.cofounder.playbooks import build_playbook_guide

    guide = build_playbook_guide(business_key=key, business_category=category,
                                 business_limit_inr=budget, state=state, language_code="en")
    plan = guide.verified_profit_plan
    if plan is None:
        raise ValueError("A verified pricing scenario is required.")
    p = plan.selling_price_per_unit_inr if price is None else price
    c = plan.unit_cost_inr if cost is None else cost
    n = plan.units_per_day if units is None else units
    outcome = calculate_financial_scenario(FinanceScenarioInput(
        selling_price_per_meal_inr=quantize_inr(p), ingredient_cost_per_meal_inr=quantize_inr(c),
        daily_meals=n, founder_hours_per_day=plan.founder_hours_per_day,
        fixed_daily_overhead_inr=plan.fixed_daily_overhead_inr, business_limit_inr=budget,
        business_category=plan.business_category, economic_archetype=plan.economic_archetype,
        unit_label=plan.unit_label, hours_per_unit={
            "home_tuition": Decimal("0.25"), "home_tiffin": Decimal("0.25"),
            "mushroom_farming": Decimal("0.50"),
        }.get(key, Decimal("0.40")),
    ))
    return (outcome.actual_profit_inr, outcome.estimated_monthly_profit_inr,
            p, c, n, outcome.exceeds_business_limit)


def _checked_copy(value: object, *, limit: int = 160) -> str:
    """Clean BEFORE shortening so a number cannot survive as a partial identifier."""
    normalized = unicodedata.normalize("NFKC", str(value))
    cleaned = "".join(c for c in normalized if unicodedata.category(c) != "Cf")
    return _ascii(cleaned)[:limit].strip()


def _explicit_amount(payload: CoFounderDocumentPdfRequest, key: str) -> Decimal | None:
    value = getattr(payload, key) if key in payload.model_fields_set else None
    # Unbounded external numerals must not cause huge quantizations or wrap a printed cell.
    if not isinstance(value, Decimal) or not value.is_finite() or value < ZERO or value > Decimal("9999999999.99"):
        return None
    return value


async def generate_action_packet_pdf(payload: CoFounderDocumentPdfRequest) -> bytes:
    # Do not initialize any renderer, look up an address, or calculate financials when private.
    if getattr(payload, "hide_amounts", False):
        raise ValueError("PDF export is disabled while amounts are hidden.")
    from fpdf import FPDF

    from app.services.cofounder.playbooks import english_title_for_playbook, match_playbook_key

    from .packet_layout import LABELS, Sheet

    pin = safe_pincode(payload.pincode)
    cat = payload.business_category
    key = payload.business_key if payload.business_key in _FLAGSHIPS else match_playbook_key(
        title=payload.business_title, category=cat)
    # A contradictory client category is not evidence that a tuition venture handles food.
    if key == "home_tuition" and cat == "food":
        cat = "tuition"
    title = english_title_for_playbook(key, "Micro Business")
    loan = payload.doc_type == "loan_project_note"
    # A validated postal PIN is a routing hint, not proof of eligibility or of residence.
    state = get_confirmed_pincode_state(pin) or (
        _checked_copy(payload.state, limit=50) if "state" in payload.model_fields_set else "")
    budget = _explicit_amount(payload, "startup_budget_inr")
    reserve = _explicit_amount(payload, "safe_reserve_inr")
    savings = _explicit_amount(payload, "total_savings_inr")
    cap = budget
    if savings is not None and reserve is not None:
        remaining = max(ZERO, savings - reserve)
        cap = min(budget, remaining) if budget is not None else remaining
    elif payload.total_savings_inr is not None:
        # Do not certify a budget against an unknown reserve or an invalid savings input.
        cap = None

    price = _explicit_amount(payload, "selling_price_per_unit_inr")
    cost = _explicit_amount(payload, "unit_cost_inr")
    units = payload.units_per_day if "units_per_day" in payload.model_fields_set else None
    if units is not None and not 1 <= units <= 1000000:
        units = None
    daily = monthly = marker = None
    exceeds = False
    if loan and cap is not None and price is not None and cost is not None and units is not None:
        daily, monthly, _, _, _, exceeds = note_figures(
            key=key, category=cat, budget=cap, state=state, price=price, cost=cost, units=units)
        marker = quantize_inr(max(ZERO, monthly) * Decimal("0.30"))

    doc = FPDF(format="A4")
    doc.set_title("SahayakAI | Business preparation sheet")
    doc.set_subject("Local preparation sheet, not a submitted application")
    sheet = Sheet(doc, payload.language_code)
    sheet.text(14, 10, 96, "SAHAYAKAI  /  FOUNDER DAYBOOK", 9, bold=True, color=(13, 83, 74))
    sheet.text(111, 10, 85, "BANK / CSC  |  PREPARATION COPY", 8, align="R")
    head = "loan" if loan else "registration"
    sheet.text(14, 20, 182, LABELS[head][0], 20, bold=True)
    if sheet.native:
        sheet.text(14, 30, 182, sheet.local(head), 14, native=True)
    else:
        subtitle = ("English print copy: a supported local-script font or shaping engine is unavailable."
                    if payload.language_code in ("hi", "te") else "English print copy.")
        sheet.text(14, 30, 182, subtitle, 9)
    sheet.text(14, 40, 182, f"{title}  |  PIN: {pin or 'not supplied'}  |  State: {state or 'not confirmed'}", 10)
    sheet.pair(48, "draft")

    def fmt(v: Decimal | None) -> str | None:
        return _money(v) if v is not None else None
    sheet.band(63, "firewall")
    sheet.metric(73, "reserve", fmt(reserve))
    sheet.metric(82, "budget", fmt(cap))

    sheet.band(94, "economics")
    sheet.metric(104, "price", fmt(price))
    sheet.metric(113, "cost", fmt(cost))
    sheet.metric(122, "volume", str(units) if units is not None else None)
    if loan:
        # Large valid values get their own row each; never trim or mislabel amounts to fit.
        sheet.text(15, 133, 66, LABELS["profit"][0], 9)
        if sheet.native:
            sheet.text(80, 133, 75, sheet.local("profit"), 9.5, native=True)
        sheet.text(15, 140, 178, (f"Day: {_money(daily)}    /    Month: {_money(monthly)}"
            if daily is not None and monthly is not None else "Not calculated: confirm price, cost, volume and budget."), 9)
        sheet.metric(149, "emi", fmt(marker))
        sheet.pair(159, "overspend" if exceeds else "assumptions")
        sheet.text(15, 170, 178, "EMI marker: 30% of positive projected monthly profit. Not a borrowing or affordability assessment.", 8)
    else:
        sheet.pair(133, "free")
        sheet.text(15, 146, 178, "Official portal: https://udyamregistration.gov.in/", 9)
        if cat == "food":
            sheet.pair(153, "food")
            sheet.text(15, 166, 178, "Official portal: https://foscos.fssai.gov.in/", 9)

    sheet.band(178, "referral")
    # PDF generation does not need a network lookup. A verified directory row may be
    # printed; for uncurated PINs the caller can use the separate live office search.
    office_name = "Confirm the appropriate bank / CSC or district office for your locality."
    address = "Exact branch details not verified. Use the app's Local Offices search before travel."
    if pin and pin in CURATED_PINCODES:
        loc = await resolve_pincode_offices(pincode=pin, business_category=cat,
            business_title=title, goal="loan" if loan else "registration", language_code="en",
            area_type_hint=payload.area_type)
        if loc.offices:
            office_name = _checked_copy(loc.offices[0].name, limit=130)
            address = _checked_copy(loc.offices[0].address, limit=230)
    sheet.text(15, 187, 178, office_name, 10, bold=True)
    # Directory addresses contain spaces, but must still be bounded to fit the page.
    from textwrap import wrap
    addr = wrap(address, width=98, break_long_words=True, break_on_hyphens=False)
    for i, part in enumerate(addr[:3]):
        sheet.text(15, 193 + i * 4.5, 178, part, 9)
    sheet.pair(207, "visit")

    sheet.band(221, "safety", warning=True)
    sheet.pair(231, "noid")
    sheet.text(15, 244, 178, "Personal verification: " + PLACEHOLDER, 9, bold=True)
    sheet.band(254, "bring")
    sheet.pair(264, "docs")
    if loan:
        sheet.text(15, 277, 179, "Official PMMY / MUDRA information: " + PMMY_INFO_URL, 8)
    doc.set_draw_color(180, 197, 187)
    doc.line(14, 286, 196, 286)
    sheet.text(14, 286, 182, "DISCUSSION COPY   /   NOTHING SUBMITTED                                      SAHAYAKAI   /   1 OF 1", 8, color=(13, 83, 74))
    return bytes(doc.output())
