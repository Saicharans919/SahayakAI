"""Synthetic, offline regression cases for the versioned playbook data and renderer."""
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.services.cofounder.playbook_registry import Catalog, registry
from app.services.cofounder.playbooks import (
    build_playbook_guide,
    build_playbook_prompt_context,
    match_playbook_key,
)


@pytest.mark.parametrize("key,unit_price", [
    ("home_tuition", "38.46"), ("home_tiffin", "100.00"), ("mushroom_farming", "220.00"),
])
@pytest.mark.parametrize("lang", ["te", "hi", "en"])
def test_flagship_guide_separates_local_action_from_example_price(key, unit_price, lang):
    row = registry()[key]
    variants = {}
    for area in (None, "metro", "rural_aspirational"):
        guide = build_playbook_guide(business_key=key, language_code=lang, area_type=area,
                                    business_limit_inr=Decimal("0"))
        assert guide.business_key == key
        assert guide.verified_profit_plan.selling_price_per_unit_inr == Decimal(unit_price)
        assert guide.verified_profit_plan.exceeds_business_limit
        assert guide.verified_profit_plan.actual_profit_inr == (
            guide.verified_profit_plan.revenue_inr - guide.verified_profit_plan.total_operating_cost_inr
        )
        assert guide.marketing_script == row.pitch.in_lang(lang)
        assert all(row.sample_note.in_lang(lang) in t.notes for t in guide.fee_tiers)
        assert guide.customer_acquisition_steps[0] == row.first_step.for_area(area).in_lang(lang)
        assert guide.customer_acquisition_steps[-1] == row.steps[-1].in_lang(lang)
        variants[area] = guide.customer_acquisition_steps[0]
        if key == "home_tuition":
            assert all("fssai" not in text.lower() for text in guide.compliance_notes)
    assert len(set(variants.values())) == 3


@pytest.mark.parametrize("message,expected", [
    ("I can cook for students", "home_tiffin"),
    ("పుట్టగొడుగులు అమ్మాలి", "mushroom_farming"),
    ("मुझे ट्यूशन पढ़ाना है", "home_tuition"),
    ("I want to cook or teach; I don't know which", "custom"),
    ("I can mend clothes", "custom"),
])
def test_match_respects_explicit_message_and_ambiguity(message, expected):
    assert match_playbook_key(message=message, category="custom") == expected


def test_unlisted_business_uses_domain_model_not_dict_or_food_rules():
    guide = build_playbook_guide(business_key="not_in_catalog", business_category="tailoring",
                                business_title="Blouse alterations", language_code="en")
    assert guide.business_key == "custom" and guide.business_title == "Blouse alterations"
    assert guide.verified_profit_plan.business_category == "tailoring"
    assert guide.fee_tiers[0].suggested_price_inr > 0
    assert "Example rates" in guide.fee_tiers[0].notes
    assert "is now open" not in guide.marketing_script
    assert "FSSAI" not in str(guide.compliance_notes)
    assert "do not invent" in build_playbook_prompt_context("not_in_catalog")


def _new_row():
    row = registry()["home_tuition"].model_dump(mode="json")
    row.update(key="after_school_reading", aliases=["reading club"], category_default=None)
    return row


def test_new_venture_is_data_only(monkeypatch):
    base = [r.model_dump(mode="json") for r in registry().values()]
    cat = Catalog.model_validate({"version": 1, "playbooks": [*base, _new_row()]})
    by_key = {r.key: r for r in cat.playbooks}
    monkeypatch.setattr("app.services.cofounder.playbook_registry.registry", lambda: by_key)
    monkeypatch.setattr("app.services.cofounder.playbooks.registry", lambda: by_key)
    key = match_playbook_key(message="Can I start a reading club?")
    assert key == "after_school_reading"
    assert build_playbook_guide(business_key=key, language_code="hi").business_key == key


def test_invalid_records_rejected_instead_of_guessing():
    row = _new_row()
    row["scenario"]["selling_price"] = 38.46  # JSON float prohibited, not finance math
    with pytest.raises(ValidationError):
        Catalog.model_validate({"version": 1, "playbooks": [row]})
    row = _new_row()
    row["aliases"] = ["Reading Club", "reading   club"]
    with pytest.raises(ValidationError):
        Catalog.model_validate({"version": 1, "playbooks": [row]})
