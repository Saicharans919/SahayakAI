"""FSSAI authority containment with authored synthetic policy rules only."""

import asyncio
from datetime import UTC, date, datetime
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import policy
from app.services.cofounder import orchestrator
from app.services.gateways.arena import ModelSelection
from app.services.policy import evaluator, loader, rag_explainer

DAY = date(2032, 3, 1)
STALE = "SYNTHETIC_FSSAI_STALE_CLAUSE"
OTHER = "SYNTHETIC_OTHER_CLAUSE"
OLD_GUARD = "SYNTHETIC_OBSOLETE_FSSAI_GUARDRAIL"
COMPLETE = {
    "annual_turnover_inr": "15000200",
    "kind_of_business": "synthetic food work",
    "daily_meal_capacity": 50,
    "uses_delivery_aggregator": False,
}
REQUIRED = list(COMPLETE)


def seed(code="FSSAI_REG_2026", **changes):
    food = code == "FSSAI_REG_2026"
    return loader.AuditableRuleSeed.model_validate({
        "rule_code": code, "scheme_name": "Synthetic Food Check" if food else "Synthetic Other Check",
        "authority": "Synthetic authority", "document_id": "Fixture document",
        "clause": STALE if food else OTHER,
        "source_url": "https://synthetic-test.gov.in/not-a-real-source", "jurisdiction": "IN",
        "effective_from": date(2020, 1, 1), "effective_to": date(2040, 1, 1),
        "retrieved_at": datetime(2020, 1, 1, tzinfo=UTC),
        "reviewed_at": datetime(2020, 1, 2, tzinfo=UTC),
        "reviewer": "Synthetic QA reviewer",
        "source_sha256": "a" * 64, "status": "active",
        "applicable_categories": ["food"] if food else ["all"],
        "required_facts": REQUIRED if food else ["annual_turnover_inr", "plant_machinery_investment_inr"],
        "guardrail": OLD_GUARD if food else "Synthetic unrelated guardrail",
        "guardrail_te": OLD_GUARD if food else "Synthetic unrelated Telugu guardrail",
        "guardrail_hi": OLD_GUARD if food else "Synthetic unrelated Hindi guardrail",
        "fallback_rule_codes": ["PMMY_MUDRA"] if food else ["SYNTHETIC_OTHER_FALLBACK"],
        "conditions": {"synthetic_unverified_conditions": True},
        **changes,
    })


@pytest.fixture(autouse=True)
def no_io(monkeypatch):
    denied = []

    def forbidden(*args, **kwargs):
        denied.append(True)
        raise AssertionError("No real seed, provider, embeddings or DB")

    monkeypatch.setattr(loader, "load_policy_corpus", forbidden)
    monkeypatch.setattr(loader, "_load_policy_corpus_cached", forbidden)
    monkeypatch.setattr(policy, "load_policy_corpus", forbidden)
    monkeypatch.setattr(rag_explainer, "load_policy_corpus", forbidden)
    monkeypatch.setattr(orchestrator, "load_policy_corpus", forbidden)
    monkeypatch.setattr(orchestrator, "get_llm_gateway", forbidden)
    monkeypatch.setattr(rag_explainer, "get_embedding_adapter", forbidden)
    monkeypatch.setattr(rag_explainer, "retrieve_grounded_chunks", forbidden)
    monkeypatch.setattr(policy, "record_pipeline_trace", forbidden)
    yield
    assert not denied


def assert_fssai(result, expected):
    assert result.outcome == expected
    assert result.matched_tier is None
    assert not result.fallback_rule_codes
    assert result.source_url == "https://synthetic-test.gov.in/not-a-real-source"
    assert result.document_id == "Fixture document"
    assert result.effective_from == date(2020,1,1)
    assert {key: getattr(result, key) for key in evaluator.FSSAI_UNVERIFIED_GUARDRAILS} == evaluator.FSSAI_UNVERIFIED_GUARDRAILS
    public = result.model_dump_json()
    assert STALE not in public and OLD_GUARD not in public
    assert "Basic Registration" not in public and "State Licence" not in public
    assert "Central Licence" not in public and "PMMY_MUDRA" not in public
    assert "FoSCoS" in result.guardrail


@pytest.mark.parametrize("turnover", ["0", "1", "15000000", "15000001", "500000000", "500000001",
                                    "-1", "synthetic unknown", {"synthetic": True}])
def test_completed_facts_abstain_not_threshold_classification(turnover):
    result = evaluator.evaluate_policy_rule(seed(), {**COMPLETE, "annual_turnover_inr": turnover},
                                            business_category="food", as_of=DAY)
    assert_fssai(result, "stale_or_paused")
    assert result.missing_facts == []
    assert "need verification" in result.reason_en


@pytest.mark.parametrize("key", REQUIRED)
def test_missing_facts_preserve_existing_precedence(key):
    facts = {**COMPLETE, key: None}
    result = evaluator.evaluate_policy_rule(seed(), facts, business_category="food", as_of=DAY)
    assert_fssai(result, "missing_facts")
    assert result.missing_facts == [key]


@pytest.mark.parametrize("status,day,category,expected", [
    ("paused", DAY, "food", "stale_or_paused"),
    ("superseded", DAY, "food", "stale_or_paused"),
    ("active", date(2019, 12, 31), "food", "stale_or_paused"),
    ("active", date(2040, 1, 2), "food", "stale_or_paused"),
    ("paused", DAY, "tailoring", "not_applicable"),
    ("active", DAY, "tailoring", "not_applicable"),
])
def test_category_status_effective_date_guards_unchanged(status, day, category, expected):
    result = evaluator.evaluate_policy_rule(seed(status=status), {}, business_category=category, as_of=day)
    assert_fssai(result, expected)


@pytest.mark.parametrize("language", ["en","te","hi"])
def test_existing_card_handoff_is_neutral_for_hold_and_missing(monkeypatch, language):
    rule = seed(required_facts=["annual_turnover_inr"])
    synthetic = loader.PolicyCorpusSeed(schema_version="test",vertical="synthetic",rules=[rule])
    monkeypatch.setattr(orchestrator, "load_policy_corpus", lambda: synthetic)
    for amount, expected in [(None,"missing_facts"), (Decimal("100"),"stale_or_paused")]:
        cards = orchestrator._evaluate_verified_schemes(category="food", lang=language,
                                                       annual_turnover_inr=amount)
        assert len(cards) == 1 and cards[0].outcome == expected
        assert cards[0].matched_tier is None
        if expected == "stale_or_paused" or expected == "missing_facts":
            next_step = cards[0].next_step
            assert "FoSCoS" in next_step and "PMMY" not in next_step and "MUDRA" not in next_step
            assert next_step == orchestrator._scheme_next_step(rule.rule_code, expected, language)
    assert "PMMY" not in orchestrator._scheme_next_step("PMEGP_KVIC_STATUS", "stale_or_paused", language)


def test_nonfood_and_unrelated_rule_semantics_unchanged():
    unrelated = seed("UDYAM_MICRO_2025")
    result = evaluator.evaluate_policy_rule(unrelated, {"annual_turnover_inr":"100","plant_machinery_investment_inr":"50"},
                                            business_category="tailoring",as_of=DAY)
    assert result.outcome=="applicable" and result.matched_tier
    assert result.guardrail == unrelated.guardrail and result.guardrail_te == unrelated.guardrail_te
    assert result.guardrail_hi == unrelated.guardrail_hi and result.fallback_rule_codes == unrelated.fallback_rule_codes
    assert result.source_url == str(unrelated.source_url)
    assert evaluator.get_rules_for_category([seed(),unrelated], "tailoring")==[unrelated]


def install_api(monkeypatch, *, rule):
    unrelated = seed("UDYAM_MICRO_2025")
    synthetic = loader.PolicyCorpusSeed(schema_version="test",vertical="synthetic",rules=[rule,unrelated])
    monkeypatch.setattr(policy, "load_policy_corpus", lambda: synthetic)
    monkeypatch.setattr(rag_explainer, "load_policy_corpus", lambda: synthetic)
    monkeypatch.setattr(rag_explainer, "_STATIC_RULE_CHUNKS_CACHE", None)
    monkeypatch.setattr(policy, "get_domain_pack", lambda category: SimpleNamespace(
        business_category=category, compliance_rule_ids=[rule.rule_code, unrelated.rule_code]))
    chunks = []
    traces = []

    def actual_chunks(code):
        chunks.append(code)
        return rag_explainer.get_static_rule_chunks(code)

    monkeypatch.setattr(policy, "get_static_rule_chunks", actual_chunks)
    monkeypatch.setattr(policy, "record_pipeline_trace", lambda **parts: traces.append(parts["stage"]))
    app = FastAPI()
    app.include_router(policy.router, prefix="/v1")
    app.dependency_overrides[policy.resolve_model_selection] = lambda: ModelSelection()
    return app, unrelated, chunks, traces


@pytest.mark.parametrize("pending_populated", [False, True])
@pytest.mark.parametrize("mode", ["complete","missing","nonapplicable","paused","expired"])
def test_registered_policy_routes_keep_metadata_but_not_stale_raw_clauses(monkeypatch, mode, pending_populated):
    authority = {"source_sha256": "PENDING_QA2_PDF_HASH", "reviewed_at": None,
                 "conditions": {"tiers": [{}]}} if pending_populated else {}
    rule = seed(status="paused" if mode=="paused" else "active", **(
        {"effective_to":date(2021,1,1)} if mode=="expired" else {}), **authority)
    app, unrelated, chunks, traces = install_api(monkeypatch, rule=rule)
    category = "tailoring" if mode=="nonapplicable" else "food"
    facts = {**COMPLETE,"plant_machinery_investment_inr": "50"}
    if mode=="missing":
        facts.pop("kind_of_business")
    expected = {"complete":"stale_or_paused","missing":"missing_facts","nonapplicable":"not_applicable",
                "paused":"stale_or_paused","expired":"stale_or_paused"}[mode]
    if pending_populated and mode == "complete":
        expected = "unverified_lead"
    async def run():
        # Pure ASGI transport: no listener, network or real authentication.
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://synthetic.invalid") as client:
            listing = await client.get("/v1/policy/rules")
            evaluation = await client.post("/v1/policy/evaluate",json={"rule_code":rule.rule_code,
                "business_category":category,"facts":facts,"as_of":DAY.isoformat()})
            screen = await client.post("/v1/policy/screen-all",json={"business_category":category,
                "facts":facts,"as_of":DAY.isoformat(),"language_code":"te"})
            assert listing.status_code == evaluation.status_code == screen.status_code == 200
            return listing.json(),evaluation.json(),screen.json()
    listing,evaluated,screen=asyncio.run(run())
    assert len(listing)==len(screen["items"])==2
    first, second = listing
    assert first["status"]==rule.status and first["scheme_name"]==rule.scheme_name
    assert first["authority"]==rule.authority and first["document_id"]==rule.document_id
    assert first["source_url"]==str(rule.source_url) and first["effective_from"]==rule.effective_from.isoformat()
    assert first["guardrail"]==evaluator.FSSAI_UNVERIFIED_GUARDRAILS["guardrail"] and first["fallback_rule_codes"]==[]
    if pending_populated:
        assert not first["provenance_verified"]
        assert not evaluated["evaluation"]["provenance_verified"]
    assert second["guardrail"]==unrelated.guardrail and second["fallback_rule_codes"]==unrelated.fallback_rule_codes
    assert_fssai(evaluator.PolicyEvaluationResult.model_validate(evaluated["evaluation"]),expected)
    fssai,other=screen["items"]
    assert_fssai(evaluator.PolicyEvaluationResult.model_validate(fssai["evaluation"]),expected)
    assert len(fssai["citations"])==1 and fssai["citations"][0]==f"{rule.document_id} ({rule.source_url})"
    assert STALE not in str(fssai) and OLD_GUARD not in str(fssai)
    assert "FoSCoS" in fssai["cited_explanation_en"]
    assert chunks==[unrelated.rule_code] and traces==["policy.screen_all"]
    assert OTHER in other["citations"][1]
    assert other["evaluation"]==evaluator.evaluate_policy_rule(unrelated,facts,as_of=DAY,
        business_category=category).model_dump(mode="json")


def test_populated_pending_fssai_synthetic_opt_out_preserves_fixture_triage():
    rule = seed(source_sha256="PENDING_QA2_PDF_HASH", reviewed_at=None, conditions={"tiers": [{}]})
    result = evaluator.evaluate_policy_rule(rule, COMPLETE, business_category="food", as_of=DAY,
                                            require_verified_provenance=False)
    assert result.outcome == "applicable" and result.matched_tier == "State Licence"
    assert not result.provenance_verified
