"""Deterministic LLM-math guard (A16) & domain-aware financial explanation builder.

Pure Python standard library + Decimal only (zero LLM imports, zero PyYAML/network imports).
Rejects and replaces any narrative containing currency figures not backed by
exact Python Decimal outputs.
"""

import re
from decimal import Decimal

from app.services.finance.decimal_utils import quantize_inr
from app.services.finance.engine import FinanceScenarioOutput

_CURRENCY_CLAIM_RE = re.compile(r"₹\s*(-?\d+(?:,\d+)*(?:\.\d+)?)")

_UNIT_PLURALS_EN: dict[str, str] = {
    "meal": "meals",
    "garment": "garments",
    "unit": "units",
    "job": "jobs",
    "session": "sessions",
    "piece": "pieces",
}

_UNIT_PLURALS_TE: dict[str, str] = {
    "meal": "భోజనాలకు",
    "garment": "వస్త్రాలకు",
    "unit": "వస్తువులకు",
    "job": "సర్వీసులకు",
    "session": "సెషన్లకు",
    "piece": "కళా వస్తువులకు",
}

_UNIT_SINGULAR_TE: dict[str, str] = {
    "meal": "భోజనం",
    "garment": "వస్త్రం",
    "unit": "వస్తువు",
    "job": "సర్వీసు",
    "session": "సెషన్",
    "piece": "వస్తువు",
}


def extract_currency_claims(text: str) -> list[Decimal]:
    claims: list[Decimal] = []
    for match in _CURRENCY_CLAIM_RE.finditer(text):
        cleaned = match.group(1).replace(",", "")
        claims.append(quantize_inr(cleaned))
    return claims


def guard_narrative_against_llm_math(
    candidate_text: str,
    deterministic_outputs: dict[str, Decimal],
    *,
    deterministic_fallback: str,
) -> tuple[str, bool]:
    """Ensure ZERO unsupported LLM-computed currency figures reach the UI (A16)."""
    allowed: set[Decimal] = set()
    for val in deterministic_outputs.values():
        q = quantize_inr(val)
        allowed.add(q)
        allowed.add(abs(q))

    claims = extract_currency_claims(candidate_text)
    for claim in claims:
        if claim not in allowed and abs(claim) not in allowed:
            return deterministic_fallback, True
    return candidate_text, False


def build_bilingual_finance_explanation(
    out: FinanceScenarioOutput,
) -> tuple[str, str, str, str]:
    """Generate deterministic domain-aware Telugu & English explanations + Teach-Back prompt."""
    unit_en = _UNIT_PLURALS_EN.get(out.unit_label, f"{out.unit_label}s")
    unit_te = _UNIT_PLURALS_TE.get(out.unit_label, "యూనిట్లకు")
    unit_single_te = _UNIT_SINGULAR_TE.get(out.unit_label, "యూనిట్")

    profit_word_te = "లాభం" if out.actual_profit_inr >= Decimal("0") else "నష్టం"
    profit_abs = abs(out.actual_profit_inr)

    hourly_te = (
        "పని గంటలు 0 కాబట్టి గంటకు సంపాదన లెక్కించలేదు."
        if out.zero_hour_guard_triggered or out.hourly_earnings_inr is None
        else f"మీ గంటకు సంపాదన ₹{out.hourly_earnings_inr}."
    )
    hourly_en = (
        "Founder hours are 0, so hourly earnings were safely skipped."
        if out.zero_hour_guard_triggered or out.hourly_earnings_inr is None
        else f"Your hourly earnings are ₹{out.hourly_earnings_inr}/hr."
    )

    debt_te = (
        f" హెచ్చరిక: నెలకు ₹{out.proposed_monthly_emi_inr} EMI మీ అంచనా నెలవారీ లాభం "
        f"₹{out.estimated_monthly_profit_inr} తో పోలిస్తే రిస్క్ ఎక్కువగా ఉంది."
        if out.high_debt_risk
        else ""
    )
    debt_en = (
        f" Debt Risk Warning: Monthly EMI ₹{out.proposed_monthly_emi_inr} is high relative "
        f"to estimated monthly profit ₹{out.estimated_monthly_profit_inr} "
        "(loan terms shown transparently)."
        if out.high_debt_risk
        else ""
    )

    capacity_note_en = (
        f" Capacity capped at {out.fulfilled_units} {unit_en} "
        f"within {out.founder_hours_per_day}h/day."
        if out.capacity_cap_exceeded
        else ""
    )
    turnover_note_en = (
        f" Working-capital turnover: {out.working_capital_turnover}x."
        if out.working_capital_turnover is not None
        else ""
    )

    explanation_te = (
        f"{out.fulfilled_units} {unit_te} ఆదాయం ₹{out.revenue_inr}, "
        f"మొత్తం ఖర్చు ₹{out.total_operating_cost_inr}, "
        f"నికర {profit_word_te} ₹{profit_abs}. "
        f"చేతిలో నగదు ₹{out.cash_on_hand_inr}. {hourly_te} "
        f"ఖర్చులు +20% పెరిగితే లాభం ₹{out.shocked_plus_20_profit_inr} అవుతుంది.{debt_te}"
    )
    explanation_en = (
        f"For {out.fulfilled_units} fulfilled {unit_en}: revenue ₹{out.revenue_inr}, "
        f"operating cost ₹{out.total_operating_cost_inr}, actual profit ₹{out.actual_profit_inr}, "
        f"cash on hand ₹{out.cash_on_hand_inr}. {hourly_en} "
        f"At +20% input cost shock, profit becomes ₹{out.shocked_plus_20_profit_inr}."
        f"{capacity_note_en}{turnover_note_en}{debt_en}"
    )

    teach_back_q_te = (
        f"చిన్న తనిఖీ (ఐచ్ఛికం): కస్టమర్ ముందుగా ఇచ్చిన ₹200 అడ్వాన్స్ మన లాభమా లేక "
        f"{unit_single_te} అందించే వరకు మన బాధ్యతా?"
    )
    teach_back_q_en = (
        f"Quick optional check: Is a customer's ₹200 advance already profit, "
        f"or a liability until the {out.unit_label} is delivered?"
    )
    return explanation_te, explanation_en, teach_back_q_te, teach_back_q_en
