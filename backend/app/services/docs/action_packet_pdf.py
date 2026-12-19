"""Deterministic, stateless preparation sheets. No document is saved or submitted."""
from __future__ import annotations

import re
import unicodedata
from decimal import Decimal

from app.schemas.domain import CoFounderDocumentPdfRequest
from app.services.cofounder.playbooks import (
    build_playbook_guide,
    english_title_for_playbook,
    match_playbook_key,
)
from app.services.finance.decimal_utils import ZERO, quantize_inr
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.location.pincode_router import CURATED_PINCODES, get_confirmed_pincode_state, get_pincode_metadata, resolve_pincode_offices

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


async def generate_action_packet_pdf(payload: CoFounderDocumentPdfRequest) -> bytes:
    # Import lazily: the unrelated turn API remains available when deployment
    # is missing the pinned fpdf2 dependency. The PDF route returns 503 in that case.
    from fpdf import FPDF
    from fpdf.enums import XPos, YPos

    pin = safe_pincode(payload.pincode)
    area = payload.area_type or "metro"
    state = get_confirmed_pincode_state(pin) or (payload.state.strip() if "state" in payload.model_fields_set else "")
    if pin:
        _, mapped_area = get_pincode_metadata(pin)
        area = mapped_area if pin in CURATED_PINCODES else (payload.area_type or mapped_area)
    cat = payload.business_category
    key = payload.business_key
    if key not in _FLAGSHIPS:
        key = match_playbook_key(title=payload.business_title, category=cat)
    # Don't transliterate arbitrary inputs or echo identifiers from a name.
    # When a localized title can't be printed, use the English playbook title.
    fallback = "Micro Business" if not payload.business_title.isascii() else _ascii(payload.business_title)
    title = english_title_for_playbook(key, fallback or "Micro Business")
    loan = payload.doc_type == "loan_project_note"
    max_budget = payload.startup_budget_inr
    if payload.total_savings_inr is not None:
        max_budget = min(max_budget, max(ZERO, payload.total_savings_inr - payload.safe_reserve_inr))
    doc = FPDF()
    doc.set_auto_page_break(auto=True, margin=16)
    doc.set_title("SahayakAI business preparation sheet")
    doc.add_page()

    def line(value: object, *, heading: bool = False) -> None:
        doc.set_font("Helvetica", style="B" if heading else "", size=12 if heading else 10)
        doc.multi_cell(0, 6, text=_ascii(value), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    line("Loan project note" if loan else "Registration preparation kit", heading=True)
    line(title)
    line("Preparation only. This is not an application, approval, or proof of eligibility.")
    line(f"State: {state or 'not confirmed'} | PIN: {pin or 'not supplied'}")
    line("Private IDs: " + PLACEHOLDER)
    # Do not render founder_name, scheme_focus, user-supplied counter_script,
    # or arbitrary user-supplied URLs. Nothing is written to disk or the DB.
    if loan:
        daily, monthly, p, c, n, exceeds = note_figures(
            key=key, category=cat, budget=max_budget, state=state,
            price=payload.selling_price_per_unit_inr, cost=payload.unit_cost_inr,
            units=payload.units_per_day,
        )
        line("Business planning scenario", heading=True)
        line(f"Assumed selling price {_money(p)}; unit cost {_money(c)}; {n} units per day.")
        line(f"Projected daily profit: {_money(daily)}. Projected monthly profit: {_money(monthly)}.")
        marker = quantize_inr(max(ZERO, monthly) * Decimal("0.30"))
        line(f"Illustrative monthly EMI marker (30% of positive projected profit): {_money(marker)}.")
        line("This is a planning cap, not an affordability test, promise, or recommendation to borrow.")
        line(f"Business spending limit: {_money(max_budget)}. Protected household reserve: {_money(payload.safe_reserve_inr)}.")
        if exceeds:
            line("Warning: this scenario exceeds the available business limit. Do not draw on household reserves.")
        if area == "rural_aspirational":
            line("Ask the block office about DAY-NRLM group credit or the RSETI about free training. Confirm local eligibility.")
        else:
            line("Ask the district industries centre or participating bank about options for the business.")
        line("A participating bank can explain MUDRA; final underwriting and sanction are the lender's decision.")
        line("Checklist: pricing and cost assumptions; expected sales volume; budget and reserves; supplier estimates.")
        line("Official PMMY / MUDRA information: " + PMMY_INFO_URL)
    else:
        line("Registration checklist", heading=True)
        line("Udyam registration is 100% free. Do not pay a lookalike website or agent.")
        line("Official Udyam portal: https://udyamregistration.gov.in/")
        if cat == "food":
            line("Food business only: check the correct registration or licence tier and current fee in FoSCoS.")
            line("Official FoSCoS portal: https://foscos.fssai.gov.in/")
        line("Prepare your business name, activity, locality and expected investment/turnover.")
        line("Ask the local office which supporting documents you must bring; do not send ID numbers to this app.")

    if pin:
        loc = await resolve_pincode_offices(pincode=pin, business_category=cat,
            business_title=title, goal="loan" if loan else "registration", language_code="en", area_type_hint=payload.area_type)
        if loc.offices:
            office = loc.offices[0]
            line("Office to contact (confirm location and opening hours before travelling)", heading=True)
            line(f"{office.role_label}: {office.name}")
            line(office.address)
        else:
            line("Office not verified for this PIN; check with the district administration.")
    else:
        line("No PIN supplied; confirm the appropriate local office before travelling.")
    line("Personal verification: " + PLACEHOLDER)
    return bytes(doc.output())

