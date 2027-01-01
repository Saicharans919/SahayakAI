"""Offline source/catalogue regressions. Public legacy options stay behind their existing hold."""

import json
from decimal import Decimal
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.services.domain_registry import loader
from app.services.domain_registry.models import StarterOptionTemplate
from app.services.pilot import scoring

PACKS = Path(__file__).resolve().parents[3] / "domain_packs"
RETIRED = (
    "₹100", "₹20L", "₹10k", "₹15,000", "₹25,000", "₹30,000", "₹50,000",
    "Basic Registration", "18 eligible trades", "zero food licensing", "Eligible for",
    "బేసిక్ రిజిస్ట్రేషన్", "100/సంవత్సరం", "20 లక్షల", "अर्ह हैं", "पात्र हैं", "₹२०",
)


@pytest.mark.parametrize("category", loader.REQUIRED_CATEGORIES)
def test_all_starter_notes_survive_actual_producer_in_three_languages(monkeypatch, category):
    packs = loader.load_all_domain_packs(packs_dir=PACKS, validate_policy_refs=False)
    pack = packs[category]
    monkeypatch.setattr(scoring, "get_domain_pack", packs.__getitem__)
    rows = scoring.generate_domain_options(
        business_category=category, daily_hours_available=Decimal("2"), business_limit_inr=Decimal("0"),
    )
    assert len(rows) == len(pack.starter_options) == 3
    assert not any(phrase.casefold() in pack.prompt_hints.casefold() for phrase in RETIRED)
    for record, template in zip(rows, pack.starter_options, strict=True):
        assert record.option_code == template.option_code
        assert record.compliance_note_hi == template.compliance_note_hi != record.compliance_note_en
        assert record.compliance_note_te == template.compliance_note_te != record.compliance_note_en
        assert record.compliance_note_en == template.compliance_note_en
        assert any("अ" <= c <= "ह" for c in record.compliance_note_hi)
        assert any("అ" <= c <= "హ" for c in record.compliance_note_te)
        combined = " ".join((record.compliance_note_en, record.compliance_note_te, record.compliance_note_hi))
        assert not any(phrase.casefold() in combined.casefold() for phrase in RETIRED)
        assert record.estimated_startup_inr == Decimal("0")


@pytest.mark.parametrize("value", (None, "", "  ", "Please confirm first", "₹१००"))
def test_missing_hindi_or_english_only_fallback_is_not_a_pack_note(value):
    row = json.loads((PACKS / "food.json").read_text())["starter_options"][0]
    if value is None:
        row.pop("compliance_note_hi")
    else:
        row["compliance_note_hi"] = value
    with pytest.raises(ValidationError, match="compliance_note_hi"):
        StarterOptionTemplate.model_validate(row)


@pytest.mark.parametrize("category", loader.REQUIRED_CATEGORIES)
def test_nonfood_guard_rejects_food_terms_not_teaching_or_factory_words(category):
    pack = loader.load_all_domain_packs(packs_dir=PACKS, validate_policy_refs=False)[category]
    for term in ("टिफिन", "भोजन", "खाना"):
        expected = category != "food"
        assert loader.contains_forbidden_terms(pack, f"यहाँ {term} तैयार करें।") is expected
        assert not loader.contains_forbidden_terms(pack, f"“{term}”")  # a noun alone is not industry drift
    for term in ("सिलाई सिखाना", "कपड़े का कारखाना", "जूते का दवाखाना"):
        assert not loader.contains_forbidden_terms(pack, term)


@pytest.mark.parametrize("term", ("टिफिन", "भोजन", "खाना"))
def test_startup_rejects_partial_hindi_guard_configuration(tmp_path, term):
    data = json.loads((PACKS / "tuition.json").read_text())
    data["forbidden_terms"].remove(term)
    (tmp_path / "tuition.json").write_text(json.dumps(data))
    with pytest.raises(ValueError, match="Missing Hindi food guard terms in tuition.json"):
        loader.load_all_domain_packs(packs_dir=tmp_path, validate_policy_refs=False)


@pytest.mark.parametrize("category", loader.REQUIRED_CATEGORIES)
def test_local_hindi_reply_selection_uses_guard_without_provider(monkeypatch, category):
    from app.services.cofounder import orchestrator

    pack = loader.load_all_domain_packs(packs_dir=PACKS, validate_policy_refs=False)[category]
    monkeypatch.setattr(orchestrator, "get_domain_pack", lambda _: pack)
    fallback = "आगे का काम चुनें।"

    def select(raw):
        return orchestrator._prefer_llm_reply(
            {"intent": "clarify", "assistant_reply": raw}, lang="hi", intent="clarify",
            fallback=fallback, proposal=None, business_category=category,
        )

    for word in ("टिफिन", "भोजन", "खाना"):
        sample = f"कपड़ा छोड़कर {word} तैयार करें।"
        assert select(sample) == (sample if category == "food" else fallback)
    legitimate = "सिलाई सिखाना आपका काम है?"
    assert select(legitimate) == legitimate


@pytest.mark.parametrize(("category", "raw", "displaced"), (
    ("tailoring", "पैसे का हिसाब लिखें ताकि ग्राहक से धोखा खाना न पड़े।", False),
    ("tailoring", "टिफिन बैग सिलने से पहले कपड़े और सिलाई का खर्च लिख लें।", False),
    ("retail_vending", "किराने की दुकान में पैक खाना बेचने से पहले पैक पर लिखी तारीख देखें।", False),
    ("retail_vending", "डिब्बाबंद भोजन बेचें।", False),
    ("retail_vending", "टिफिन डिब्बे बेचने से पहले खरीदार से आकार पूछें।", False),
    ("retail_vending", "भोजन की थाली बेचने के लिए खरीदार से उनकी पसंद का आकार पूछें।", False),
    ("care_repair", "भोजनालय में पंखे की मरम्मत करने के लिए आने जाने का खर्च जोड़ें।", False),
    ("care_repair", "खाना पकाने के बर्तन की मरम्मत करना आपका काम है?", False),
    ("tuition", "स्कूल में खाना खाने के बाद पढ़ाने का समय तय करें।", False),
    ("tuition", "कपड़े का कारखाना खोलने के खर्च को समझाना आपका काम है?", False),
    ("crafts", "भोजन की थाली सजाने के लिए कागज की कलाकारी करते हैं?", False),
    ("custom", "सामान दिखाने से पहले जगह साफ रखें।", False),
    ("custom", "असल ग्राहक से धोखा खाना नहीं चाहते तो लिखित पुष्टि लें।", False),
    ("tailoring", "सिलाई छोड़कर खाना बेचें।", True),
    ("tailoring", "सिलाई छोड़कर गर्मागर्मखाना बेचें।", True),
    ("tailoring", "सिलाई के बजायटिफिन बेचें।", True),
    ("tailoring", "सिलाई छोड़कर भोजन तैयार करें।", True),
    ("tailoring", "कपड़ा सिखाना आपका काम है?", False),
    ("food", "टिफिन तैयार करने का खर्च लिख लें।", False),
    ("tailoring", "अभी टिफ़िन बनाकर बेचें।", True),
    ("retail_vending", "किराना छोड़कर भोजन पकाकर बेचें।", True),
    ("retail_vending", "बंद डिब्बे बेचें। फिर खाना तैयार करें।", True),
    ("tuition", "खाना न बेचें।", False),
    ("tailoring", "खाना बेचें नहीं, कपड़े सिलें।", False),
    ("retail_vending", "पैक किया हुआ खाना बेचें। फिर भोजन पकाएँ।", True),
    ("care_repair", "खाना बनाना सिखाने वाली जगह की मरम्मत करें।", False),
))
def test_food_adjacent_work_and_explicit_food_pivots_use_actual_selector(monkeypatch, category, raw, displaced):
    from app.services.cofounder import orchestrator

    pack = loader.load_all_domain_packs(packs_dir=PACKS, validate_policy_refs=False)[category]
    monkeypatch.setattr(orchestrator, "get_domain_pack", lambda _: pack)
    fallback = "आगे का काम चुनें।"
    selected = orchestrator._prefer_llm_reply(
        {"intent": "clarify", "assistant_reply": raw}, lang="hi", intent="clarify",
        fallback=fallback, proposal=None, business_category=category,
    )
    assert selected == (fallback if displaced else raw)
