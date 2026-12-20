"""Public evidence lookup is intentionally distinct from eligibility and approvals."""
from datetime import date

import pytest
from pydantic import ValidationError

from app.services.knowledge import EvidenceQuery, retrieve_evidence
from app.services.knowledge import retrieval as kb


DAY = date(2026, 12, 19)


def query(**overrides):
    return EvidenceQuery(**({"topic": "business_support", "language": "te"} | overrides))


@pytest.mark.parametrize("locale", ["en", "te", "hi"])
def test_checked_in_source_and_locale_are_both_returned(locale):
    out = retrieve_evidence(query(language=locale), as_of=DAY)
    assert out.status == "found"
    assert out.snapshot == "2026-12-19.1"
    assert [(i.record_id, i.locale, i.locale_fallback, i.jurisdiction) for i in out.items] == [
        ("champions_support", locale, False, "IN")]
    assert out.items[0].source_url.startswith("https://ramp.msme.gov.in/")
    assert out.items[0].checked_on <= DAY <= out.items[0].review_by


def test_district_requires_known_state_and_never_inferred_from_pin():
    hit = retrieve_evidence(query(state="  Telangana ", district="HYDERABAD"), as_of=DAY)
    assert [i.jurisdiction for i in hit.items] == ["IN/telangana/hyderabad", "IN"]
    for s, d in [("telangana", None), ("telangana", "rangareddy"), ("bihar", "gaya")]:
        assert [i.jurisdiction for i in retrieve_evidence(query(state=s, district=d), as_of=DAY).items] == ["IN"]
    for fields in ({"district": "hyderabad"}, {"state": "500020"}, {"transcript": "not accepted"},
                   {"limit": 100}, {"state": "bad/"}, {"topic": "loan_approved"}):
        with pytest.raises(ValidationError):
            query(**fields)


def test_food_never_suggested_for_unknown_or_non_food():
    for sector in ("unknown", "nonfood"):
        assert retrieve_evidence(query(topic="food_safety", sector=sector), as_of=DAY).status == "no_match"
    out = retrieve_evidence(query(topic="food_safety", sector="food"), as_of=DAY)
    assert [x.record_id for x in out.items] == ["foscos_food_channel"]


def test_opt_in_locale_fallback_not_silent():
    no = retrieve_evidence(query(language="bn"), as_of=DAY)
    yes = retrieve_evidence(query(language="bn", allow_english_fallback=True), as_of=DAY)
    assert (no.status, no.items) == ("language_unavailable", ())
    assert (yes.items[0].locale, yes.items[0].locale_fallback) == ("en", True)


def base():
    return kb._read_snapshot().records[0]


def revised(rec, **fields):
    return kb.EvidenceRecord.model_validate(rec.model_dump() | fields)


def corpus(*records):
    return kb.Corpus(schema_version=1, snapshot="2026-12-19.1", records=records)


def lookup(records, **overrides):
    return kb.select_evidence(query(topic="registration", **overrides), corpus(*records), as_of=DAY)


def test_abstains_for_stale_future_and_superseded_records():
    q = query(topic="registration")
    assert retrieve_evidence(q, as_of=date(2027, 3, 20)).status == "needs_review"
    assert retrieve_evidence(q, as_of=date(2026, 12, 18)).status == "no_match"
    original = base()
    assert lookup([original, revised(original, revision=2, withdrawn=True)]).status == "needs_review"
    assert lookup([original, revised(original, revision=2, effective_until=date(2026, 12, 18))]).items == ()
    assert lookup([revised(original, effective_from=date(2027, 1, 1))]).status == "no_match"
    assert lookup([original, revised(original, revision=2, effective_from=date(2027, 1, 1))]).items[0].revision == 1


def test_conflicted_equal_authority_never_chooses_by_lexical_order():
    first = base()
    other = revised(first, record_id="alternative", assertion_code="different_finding")
    for rows in ([first, other], [other, first]):
        assert lookup(rows).status == "needs_review"
        assert lookup(rows).items == ()


def test_more_specific_caution_cannot_resurrect_national_fact():
    first = base()
    district = revised(first, record_id="local_record", state="telangana", district="hyderabad", withdrawn=True)
    assert lookup([first, district], state="telangana", district="hyderabad").status == "needs_review"
    assert lookup([first, district], state="bihar").items[0].jurisdiction == "IN"


def test_record_validation_excludes_misdirected_and_parameterised_sources():
    for bad in ("http://example.gov.in/a", "https://example.com/", "https://a.gov.in/?x=private",
                "https://example.gov.in#fragment", "https://u@foo.gov.in/help"):
        with pytest.raises(ValidationError):
            revised(base(), source_url=bad)
    with pytest.raises(ValidationError):
        corpus(base(), base())
    with pytest.raises(ValidationError):
        corpus(base(), revised(base(), revision=2, state="telangana"))


def test_missing_seed_is_safe_abstention(monkeypatch):
    def absent():
        raise FileNotFoundError
    monkeypatch.setattr(kb, "_read_snapshot", absent)
    out = retrieve_evidence(query())
    assert out.status == "unavailable" and not out.items


def test_each_national_reference_has_one_concrete_preparation_step():
    for topic in ("registration", "finance_preparation", "food_safety", "business_support"):
        for locale in ("en", "hi", "te"):
            out = retrieve_evidence(query(topic=topic, sector="food", language=locale, limit=1), as_of=DAY)
            assert len(out.items) == 1
            item = out.items[0]
            assert item.title and item.guidance and item.source_url.startswith("https://")
            assert item.locale == locale and item.jurisdiction == "IN"
