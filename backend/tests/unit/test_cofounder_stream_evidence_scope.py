"""Actual legacy stream boundary with synthetic, pure reviewed-record fixtures only."""

import asyncio
import json
from datetime import date
from decimal import Decimal
from uuid import UUID

import pytest

from app.schemas.domain import CoFounderContextInput, CoFounderStreamRequest, CoFounderTurnResponse
from app.services.cofounder import orchestrator, streaming
from app.services.knowledge import retrieval as kb

DAY = date(2032, 1, 2)
OWNER = UUID("e40edb22-8de8-41f0-ab67-abb415c278c0")
COPY = {
    "en": {"title": "Synthetic question", "guidance": "Synthetic general guidance."},
    "te": {"title": "\u0c2a\u0c4d\u0c30\u0c36\u0c4d\u0c28", "guidance": "\u0c12\u0c15 \u0c2a\u0c4d\u0c30\u0c36\u0c4d\u0c28."},
    "hi": {"title": "\u0938\u0935\u093e\u0932", "guidance": "\u090f\u0915 \u0938\u0935\u093e\u0932."},
}


def record(key, topic, **changes):
    return kb.EvidenceRecord.model_validate({
        "record_id": key, "revision": 1, "claim_key": key, "assertion_code": "synthetic",
        "topic": topic, "sector": "all", "tags": ["synthetic"],
        "source_url": "https://synthetic-test.gov.in/not-a-real-source",
        "source_label": "Synthetic fixture only", "checked_on": date(2032, 1, 1),
        "review_by": date(2032, 2, 1), "evidence_limit": "Synthetic test only",
        "translations": COPY, **changes,
    })


def corpus(*records):
    return kb.Corpus(schema_version=1, snapshot="2032-01-02.1", records=records)


@pytest.fixture(autouse=True)
def private_boundary(monkeypatch):
    denied = []

    def forbidden(*args, **kwargs):
        denied.append(True)
        raise AssertionError("No model, corpus, or inherited provider access in this test")

    monkeypatch.setattr(orchestrator, "get_llm_gateway", forbidden)
    monkeypatch.setattr(kb, "_read_snapshot", forbidden)
    yield
    assert not denied


@pytest.fixture
def researched(monkeypatch):
    rows = []
    for topic in ("registration", "finance_preparation", "business_support", "food_safety"):
        rows.extend([
            record("general_" + topic, topic),
            record("state_" + topic, topic, state="telangana"),
            record("district_" + topic, topic, state="telangana", district="hyderabad"),
            record("food_" + topic, topic, sector="food"),
            record("nonfood_" + topic, topic, sector="nonfood"),
        ])
    data = corpus(*rows)
    seen = []

    def retrieve(query):
        seen.append(query)
        return kb.select_evidence(query, data, as_of=DAY)

    monkeypatch.setattr(streaming, "retrieve_evidence", retrieve)
    return seen


def turn(intent, *, lang="en", provider="synthetic_no_model"):
    return CoFounderTurnResponse(
        turn_id="synthetic-turn", transcript="", language_code=lang,
        intent=intent, assistant_reply=COPY[lang]["guidance"],
        spoken_reply=COPY[lang]["guidance"], provider=provider,
    )


def check_queries(queries, topics, lang):
    assert [q.topic for q in queries] == topics
    for query in queries:
        assert query.model_dump() == {
            "state": None, "district": None, "topic": query.topic, "sector": "unknown",
            "language": lang, "allow_english_fallback": False, "limit": 2,
        }


def check_resources(items, topics, lang):
    assert {item["record_id"] for item in items} == {"general_" + topic for topic in topics}
    assert len(items) == len(topics)
    for item in items:
        assert item["jurisdiction"] == "IN" and item["locale"] == lang
        assert item["locale_fallback"] is False
        assert item["title"] == COPY[lang]["title"]


def collect(payload, *, lang, founder_id, hydrate):
    async def run():
        frames = [
            json.loads(next(line[6:] for line in frame.splitlines() if line.startswith("data: ")))
            async for frame in streaming.stream_frames(
                payload, lang=lang, llm_model="synthetic_not_a_model", founder_id=founder_id,
                hydrate=hydrate,
            )
        ]
        assert [frame["seq"] for frame in frames] == list(range(1, len(frames) + 1))
        assert len({frame["turn_id"] for frame in frames}) == 1
        assert [frame["type"] for frame in frames].count("final_turn") == 1
        assert frames[-1]["type"] == "final_turn"
        assert frames[-1]["payload"].get("error") is None
        return frames[-1]["payload"]
    return asyncio.run(run())


@pytest.mark.parametrize("lang,message,context,active,owner", [
    ("en", "I sell to 500020, but work elsewhere. Tell me about schemes.", None, None, None),
    ("en", 'A buyer said "500020". I need registration guidance.', {"state": "Telangana", "business_category": "food"}, None, OWNER),
    ("te", "\u0c28\u0c47\u0c28\u0c41 500020 \u0c15\u0c3e\u0c26\u0c41", {"state": "Telangana", "pincode": "500020"}, None, OWNER),
    ("hi", "\u092e\u0948\u0902 500020 \u0928\u0939\u0940\u0902", None, {"state": "Telangana", "pincode": "500020", "business_category": "food"}, None),
    ("te", "500020 nundi delivery only, work vere chota", {"state": "Andhra Pradesh", "business_category": "food"}, {"state": "Telangana", "pincode": "500020"}, OWNER),
    ("hi", "500020 se saman, kaam kahin aur; food", None, {"state": "Telangana", "pincode": "500020", "business_category": "food"}, OWNER),
])
def test_actual_stream_inferred_location_and_sector_never_authorize_research(monkeypatch, researched, lang, message, context, active, owner):
    calls = []

    async def hydrate(founder, provided, requested_language):
        assert founder == owner and requested_language == lang
        # Even a hydrated stored profile is a hint here, not a reviewed WORK scope.
        return provided or CoFounderContextInput(state="Telangana", pincode="500020", business_category="food"), Decimal(0)

    async def fake_turn(**kwargs):
        calls.append(kwargs)
        assert kwargs["message"] == message
        return turn("check_schemes", lang=lang)

    monkeypatch.setattr(streaming, "run_cofounder_turn", fake_turn)
    payload = CoFounderStreamRequest.model_validate({
        "message": message, "language_code": lang, "founder_context": context, "active_business": active,
        "history": [{"role": "user", "text": "500020 food business"}],
    })
    final = collect(payload, lang=lang, founder_id=owner, hydrate=hydrate)
    assert calls and final["turn"]["intent"] == "check_schemes"
    # Preserve the legacy navigation case without using it for publication.
    assert final["founder_case"]["pincode"] == "500020"
    topics = ["registration", "finance_preparation"]
    check_queries(researched, topics, lang)
    check_resources(final["research_resources"], topics, lang)


@pytest.mark.parametrize("intent,topics", [
    ("check_schemes", ["registration", "finance_preparation"]),
    ("generate_document", ["registration", "finance_preparation"]),
    ("explore_business", ["business_support"]),
    ("business_playbook_guide", ["business_support"]),
    ("clarify", []),
    ("locate_office", []),
    ("plan_profit", []),
])
def test_existing_generic_topic_scope(researched, intent, topics):
    result = streaming._research_resources([turn(intent)], "en", hidden=False)
    check_queries(researched, topics, "en")
    check_resources(result, topics, "en")


@pytest.mark.parametrize("mode", ["hidden", "cancel", "privacy"])
def test_resource_lookup_skipped_before_retrieval(researched, mode):
    t = turn("cancel" if mode == "cancel" else "check_schemes",
             provider="privacy_guard" if mode == "privacy" else "synthetic_no_model")
    assert streaming._research_resources([t], "en", hidden=mode == "hidden") == []
    assert researched == []


@pytest.mark.parametrize("mode", ["hidden", "cancel", "privacy"])
def test_actual_stream_privacy_and_cancel(monkeypatch, researched, mode):
    called = []

    async def hydrate(*args):
        called.append("hydrate")
        return CoFounderContextInput(pincode="500020", business_category="food"), Decimal(0)

    async def fake_turn(**kwargs):
        called.append("turn")
        return turn("check_schemes")

    monkeypatch.setattr(streaming, "run_cofounder_turn", fake_turn)
    if mode == "privacy":
        # Trigger existing guard without supplying any identity number.
        monkeypatch.setattr(streaming, "_has_private_input", lambda _: True)
    payload = CoFounderStreamRequest(message="cancel" if mode == "cancel" else "scheme guidance",
                                      language_code="en", hide_amounts=mode == "hidden")
    final = collect(payload, lang="en", founder_id=None, hydrate=hydrate)
    assert final.get("research_resources", []) == []
    assert researched == []
    assert called == (["hydrate", "turn"] if mode == "hidden" else [])
    if mode != "hidden":
        assert final["turn"]["intent"] == ("cancel" if mode == "cancel" else "clarify")


@pytest.mark.parametrize("kind", ["wrong_jurisdiction", "wrong_language", "fallback", "excess",
                                  "unexpected", "malformed_status", "nonfound_items", "empty_found", "exception",
                                  "invalid_title", "invalid_revision", "mixed_case_host"])
def test_unexpected_second_retrieval_holds_resources_without_dropping_safe_turn(monkeypatch, kind):
    seen = []
    data = corpus(record("one", "registration"), record("two", "finance_preparation"))

    def retrieve(query):
        seen.append(query.topic)
        valid = kb.select_evidence(query, data, as_of=DAY)
        if len(seen) == 1:
            return valid
        item = valid.items[0]
        if kind == "wrong_jurisdiction":
            return valid.model_copy(update={"items": (item.model_copy(update={"jurisdiction": "IN/telangana"}),)})
        if kind == "wrong_language":
            return valid.model_copy(update={"items": (item.model_copy(update={"locale": "en"}),)})
        if kind == "fallback":
            return valid.model_copy(update={"items": (item.model_copy(update={"locale_fallback": True}),)})
        if kind == "excess":
            return valid.model_copy(update={"items": (item, item, item)})
        if kind == "invalid_title":
            return valid.model_copy(update={"items": (item.model_copy(update={"title": ""}),)})
        if kind == "invalid_revision":
            return valid.model_copy(update={"items": (item.model_copy(update={"revision": 0}),)})
        if kind == "mixed_case_host":
            # Real strict corpus model and selector, but a noncanonical public
            # wire hostname. No lookup or network is ever performed.
            mixed = corpus(record("mixed_host", "finance_preparation",
                                  source_url="https://Synthetic-Test.gov.in/not-a-real-source"))
            matched = kb.select_evidence(query, mixed, as_of=DAY)
            assert matched.status == "found" and len(matched.items) == 1
            return matched
        if kind == "unexpected":
            return {"status": "found", "items": []}
        if kind == "malformed_status":
            return kb.EvidenceResult.model_construct(status="unexpected", items=())
        if kind == "nonfound_items":
            return valid.model_copy(update={"status": "no_match"})
        if kind == "empty_found":
            return valid.model_copy(update={"items": ()})
        raise RuntimeError("synthetic evidence unavailable")

    async def hydrate(*args):
        return CoFounderContextInput(), Decimal(0)

    async def fake_turn(**kwargs):
        return turn("check_schemes", lang="te")

    monkeypatch.setattr(streaming, "retrieve_evidence", retrieve)
    monkeypatch.setattr(streaming, "run_cofounder_turn", fake_turn)
    final = collect(CoFounderStreamRequest(message="scheme", language_code="te"),
                    lang="te", founder_id=None, hydrate=hydrate)
    assert seen == ["registration", "finance_preparation"]
    assert final["research_resources"] == [] and final["turn"]["intent"] == "check_schemes"


@pytest.mark.parametrize("kind", ["missing_language", "expired", "withdrawn", "conflict", "specific_only"])
def test_real_selector_honors_existing_reviewed_record_guards(monkeypatch, kind):
    topic = "business_support"
    base = record("one", topic)
    if kind == "missing_language":
        rows = [base.model_copy(update={"translations": {"en": base.translations["en"]}})]
    elif kind == "expired":
        rows = [base.model_copy(update={"checked_on": date(2031, 12, 31), "review_by": date(2032, 1, 1)})]
    elif kind == "withdrawn":
        rows = [base, base.model_copy(update={"revision": 2, "withdrawn": True})]
    elif kind == "conflict":
        rows = [base, record("two", topic, claim_key=base.claim_key, assertion_code="other")]
    else:
        rows = [record("one", topic, sector="food"), record("two", topic, state="telangana")]
    data = corpus(*rows)
    monkeypatch.setattr(streaming, "retrieve_evidence", lambda query: kb.select_evidence(query, data, as_of=DAY))
    assert streaming._research_resources([turn("explore_business", lang="te")], "te", hidden=False) == []


def test_existing_dedupe_and_three_item_cap(monkeypatch):
    data = corpus(record("a", "registration"), record("b", "registration"),
                  record("c", "finance_preparation"), record("d", "finance_preparation"))
    monkeypatch.setattr(streaming, "retrieve_evidence", lambda q: kb.select_evidence(q, data, as_of=DAY))
    items = streaming._research_resources([turn("generate_document"), turn("check_schemes")], "en", hidden=False)
    assert [r["record_id"] for r in items] == ["a", "b", "c"]
    item = kb.select_evidence(kb.EvidenceQuery(topic="registration"), data, as_of=DAY).items[0]
    monkeypatch.setattr(streaming, "retrieve_evidence", lambda q: kb.EvidenceResult(status="found", items=(item,)))
    assert len(streaming._research_resources([turn("check_schemes")], "en", hidden=False)) == 1
