"""Founder-authored money is never a model default, and each row is grounded."""
from decimal import Decimal
from uuid import uuid4

import pytest

from app.services.cofounder.orchestrator import (
    _extract_flexible_money_drafts,
    _read_entered_budget,
    _read_entered_savings,
    _verify_business_option,
    run_cofounder_turn,
)
from app.services.compiler.pipeline import extract_spoken_drafts, reported_transactions
from app.services.money_lexicon import exact_digit_rupees


@pytest.mark.parametrize("utterance", [
    "నా దగ్గర 5000 రూపాయలు ఉన్నాయి. కర్నూలులో టీ స్టాల్ పెట్టాలనుకుంటున్నాను",
    "నా దగ్గర ౫,౦౦౦ రూపాయలు ఉన్నాయి",
    "నా దగ్గర ఐదు వేల రూపాయలు ఉన్నాయి",
    "naa daggara aidu velu rupayalu unnayi",
    "I have ₹5,000",
])
def test_explicit_five_thousand_savings(utterance: str) -> None:
    assert _read_entered_savings(utterance) == Decimal("5000")


@pytest.mark.parametrize("utterance", [
    "నా దగ్గర ౫0౦౦ రూపాయలు ఉన్నాయి",
    "నా దగ్గర 5,00 రూపాయలు ఉన్నాయి",
    "నా దగ్గర 5000 రూపాయలు లేవు",
    "నా దగ్గర 5000 రూపాయలు ఉన్నాయి, నా దగ్గర 10000 రూపాయలు ఉన్నాయి",
    "కర్నూలు 518001",
])
def test_unspecified_conflicting_or_invalid_savings_hold(utterance: str) -> None:
    assert _read_entered_savings(utterance) is None


def test_budget_is_not_savings_and_grouping_is_exact() -> None:
    assert _read_entered_budget("బడ్జెట్ ౫,౦౦౦") == Decimal("5000")
    assert _read_entered_savings("బడ్జెట్ ౫,౦౦౦") is None
    assert _read_entered_budget("budget 5,00,000") == Decimal("500000")
    assert exact_digit_rupees("5,00") is None
    assert exact_digit_rupees("౫0౦౦") is None
    assert exact_digit_rupees("5,000.25") == Decimal("5000.25")


@pytest.mark.parametrize("utterance", [
    "ఇవాళ టీ అమ్మకాలు 700 రూపాయలు",
    "టీ అమ్మాను ౭౦౦ రూపాయలు",
    "టీ అమ్మాను ఏడు వందల రూపాయలు",
    "70 టీలు అమ్మాను, 700 రూపాయలు వచ్చాయి",
    "tea ammanu 700 rupayalu",
])
def test_native_and_roman_sale_totals(utterance: str) -> None:
    rows, missing = reported_transactions(utterance) or ([], {"missing"})
    assert not missing
    assert [(r["action_type"], r["amount_inr"]) for r in rows] == [("sale", "700.00")]
    result = extract_spoken_drafts(transcript=utterance, founder_id=uuid4())
    assert result.status == "drafted" and len(result.drafts) == 1
    assert result.drafts[0].amount_inr == Decimal(700)
    assert result.drafts[0].action_type == "sale"


@pytest.mark.parametrize(("utterance", "expected"), [
    ("ఈరోజు పాలు 300, టీ పొడి 150 ఖర్చు అయ్యింది", [("పాలు", "300.00"), ("టీ పొడి", "150.00")]),
    ("ఈరోజు పాలు 300, టీ పొడి 150, చక్కెర 100 ఖర్చు అయ్యింది", [("పాలు", "300.00"), ("టీ పొడి", "150.00"), ("చక్కెర", "100.00")]),
    ("పాలు ₹౩౦౦, టీ పొడి ₹150, చక్కెర ₹100 ఖర్చు", [("పాలు", "300.00"), ("టీ పొడి", "150.00"), ("చక్కెర", "100.00")]),
    ("paalu 300, tea podi 150, chakkera 100 kharchu", [("paalu", "300.00"), ("tea podi", "150.00"), ("chakkera", "100.00")]),
])
def test_list_items_remain_distinct(utterance: str, expected: list[tuple[str, str]]) -> None:
    rows, missing = reported_transactions(utterance) or ([], {"missing"})
    assert not missing
    assert [(r["item"], r["amount_inr"]) for r in rows] == expected
    assert all(r["action_type"] == "expense" for r in rows)
    drafts = _extract_flexible_money_drafts(message=utterance, founder_id=uuid4(), category="food", lang="te")
    assert [(r["item"], r["amount_inr"]) for r in drafts] == expected
    compiled = extract_spoken_drafts(transcript=utterance, founder_id=uuid4())
    assert [(r.items[0]["item"], str(r.amount_inr)) for r in compiled.drafts] == expected
    assert len({r.action_id for r in compiled.drafts}) == len(expected)


@pytest.mark.parametrize("utterance", [
    "పాలు ౩0౦, చక్కెర 100 ఖర్చు",
    "పాలు 2 లీటర్లు, చక్కెర 100 ఖర్చు",
    "పాలు 300, టీ పొడి ఖర్చు",
    "పాలు 3,00, చక్కెర 100 ఖర్చు",
    "70 టీలు అమ్మాను 700 రూపాయలు",
    "పాలు 300, చక్కెర 100 ఖర్చు చేయలేదు",
    "రేపు టీ అమ్మకాలు 700 రూపాయలు అవుతాయి",
    "టీ అమ్మకాలు 700 రూపాయలు ఎలా పెంచాలి?",
])
def test_no_partial_or_ambiguous_money_write(utterance: str) -> None:
    result = extract_spoken_drafts(transcript=utterance, founder_id=uuid4())
    assert not result.drafts
    assert result.status == "needs_clarification"


def test_untrusted_missing_economics_and_truncated_title_are_not_admitted() -> None:
    raw = {"title": "Tea stall", "business_category": "food", "startup_cost_inr": "100",
           "suggested_price_inr": "10", "suggested_unit_cost_inr": "6", "suggested_daily_units": 10}
    kwargs = {"total_savings_hint": Decimal("5000"), "lang": "en", "state": None, "idx": 0, "untrusted_text": True}
    for missing in ("suggested_price_inr", "suggested_unit_cost_inr", "suggested_daily_units"):
        assert _verify_business_option(raw={k: v for k,v in raw.items() if k != missing}, **kwargs) is None
    assert _verify_business_option(raw={**raw, "suggested_unit_cost_inr": "0"}, **kwargs) is None
    for language, title in (("en", "Tea stall " * 20), ("te", "టీ దుకాణం " * 20)):
        checked = _verify_business_option(raw={**raw, "title": title}, **{**kwargs, "lang": language})
        assert checked is not None and len(checked.title) <= 120
        assert checked.title != title.strip()[:120]


@pytest.mark.asyncio
async def test_turn_preserves_actual_amount_and_separate_money_drafts() -> None:
    budget = await run_cofounder_turn(
        message="నా దగ్గర 5000 రూపాయలు ఉన్నాయి. కర్నూలులో టీ స్టాల్ పెట్టాలనుకుంటున్నాను",
        language_code="te", llm_model="mock", _local_only=True,
    )
    assert budget.intent == "explore_business" and budget.proposal is not None
    assert budget.proposal.business_options
    assert all(o.recommended_total_savings_inr == Decimal(5000) for o in budget.proposal.business_options)
    sale = await run_cofounder_turn(message="ఇవాళ టీ అమ్మకాలు 700 రూపాయలు", language_code="te", llm_model="mock", _local_only=True)
    assert sale.proposal is not None and sale.proposal.money_drafts
    assert [(r.action_type, r.amount_inr) for r in sale.proposal.money_drafts] == [("sale", Decimal(700))]
    expenses = await run_cofounder_turn(message="ఈరోజు పాలు 300, టీ పొడి 150 ఖర్చు అయ్యింది", language_code="te", llm_model="mock", _local_only=True)
    assert expenses.proposal is not None
    assert [(r.item, r.amount_inr) for r in expenses.proposal.money_drafts] == [("పాలు", Decimal(300)), ("టీ పొడి", Decimal(150))]


@pytest.mark.parametrize(("utterance", "expected"), [
    ("పది ₹100 టిఫిన్లు చెల్లించారు, ₹600 కూరగాయలు కొన్నాను", ["sale:1000.00", "expense:600.00"]),
    ("12 packets ₹100 each नगद, ₹900 सब्जी खरीदा", ["sale:1200.00", "expense:900.00"]),
    ("10 ₹100 tiffins paid, ₹600 vegetables bought", ["sale:1000.00", "expense:600.00"]),
    ("4 blouses ₹350 each cash, ₹360 lining bought", ["sale:1400.00", "expense:360.00"]),
])
def test_completed_tender_sale_does_not_get_absorbed_by_expense_list(utterance: str, expected: list[str]) -> None:
    rows, missing = reported_transactions(utterance) or ([], {"missing"})
    assert not missing
    assert [f'{r["action_type"]}:{r["amount_inr"]}' for r in rows] == expected
