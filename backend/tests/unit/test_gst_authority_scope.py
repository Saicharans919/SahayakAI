"""Conservative GST authority containment using authored synthetic seeds only."""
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
RAW_STATE = "SYNTHETIC_UNVERIFIED_REGION"
OLD_GUARD = "SYNTHETIC_OBSOLETE_GST_GUARDRAIL"
OLD_CLAUSE = "SYNTHETIC_OBSOLETE_GST_CLAUSE"
OTHER = "SYNTHETIC_UNRELATED_CLAUSE"
REQUIRED = ["annual_turnover_inr", "uses_delivery_aggregator", "interstate_supply"]
COMPLETE = {
    "annual_turnover_inr": "2500100",
    "uses_delivery_aggregator": False,
    "interstate_supply": False,
    "state": RAW_STATE,
}


def seed(code="GST_TRIAGE_CGST", **changes):
    gst = code == "GST_TRIAGE_CGST"
    return loader.AuditableRuleSeed.model_validate({
        "rule_code": code, "scheme_name": "Synthetic GST Check" if gst else "Synthetic Other Check",
        "authority": "Synthetic authority", "document_id": "Fixture document",
        "clause": OLD_CLAUSE if gst else OTHER,
        "source_url": "https://synthetic-test.gov.in/not-a-real-source", "jurisdiction": "IN",
        "effective_from": date(2020,1,1), "effective_to": date(2040,1,1),
        "retrieved_at": datetime(2020,1,1,tzinfo=UTC),
        "reviewed_at": datetime(2020,1,2,tzinfo=UTC),
        "reviewer": "Synthetic QA reviewer",
        "source_sha256": "a"*64, "status": "active", "applicable_categories": ["all"],
        "required_facts": REQUIRED if gst else ["annual_turnover_inr","plant_machinery_investment_inr"],
        "guardrail": OLD_GUARD if gst else "Synthetic unrelated guardrail",
        "guardrail_te": OLD_GUARD if gst else "Synthetic unrelated Telugu guardrail",
        "guardrail_hi": OLD_GUARD if gst else "Synthetic unrelated Hindi guardrail",
        "fallback_rule_codes": ["PMMY_MUDRA"] if gst else ["SYNTHETIC_OTHER_FALLBACK"],
        "conditions": {"synthetic_unverified_conditions": True},
        **changes,
    })


@pytest.fixture(autouse=True)
def no_external_authority(monkeypatch):
    denied = []
    def forbidden(*args,**kwargs):
        denied.append(True)
        raise AssertionError("No actual policy corpus, provider, embeddings, DB or trace")
    monkeypatch.setattr(loader,"load_policy_corpus",forbidden)
    monkeypatch.setattr(loader,"_load_policy_corpus_cached",forbidden)
    monkeypatch.setattr(policy,"load_policy_corpus",forbidden)
    monkeypatch.setattr(rag_explainer,"load_policy_corpus",forbidden)
    monkeypatch.setattr(orchestrator,"load_policy_corpus",forbidden)
    monkeypatch.setattr(orchestrator,"get_llm_gateway",forbidden)
    monkeypatch.setattr(rag_explainer,"get_embedding_adapter",forbidden)
    monkeypatch.setattr(rag_explainer,"retrieve_grounded_chunks",forbidden)
    monkeypatch.setattr(policy,"record_pipeline_trace",forbidden)
    yield
    assert not denied


def assert_neutral(result, expected, *, effective_from=date(2020,1,1)):
    assert result.outcome==expected and result.matched_tier is None
    assert not result.fallback_rule_codes
    assert result.source_url=="https://synthetic-test.gov.in/not-a-real-source"
    assert result.document_id=="Fixture document" and result.effective_from==effective_from
    assert {k:getattr(result,k) for k in evaluator.GST_UNVERIFIED_GUARDRAILS}==evaluator.GST_UNVERIFIED_GUARDRAILS
    content=result.model_dump_json()
    for forbidden in (RAW_STATE, OLD_GUARD, OLD_CLAUSE, "PMMY_MUDRA", "Mandatory GST",
                      "Below ₹", "Sec 9(5)", "5%", "₹10 lakh", "₹20 lakh", "₹40 lakh"):
        assert forbidden not in content
    assert "GST" in result.guardrail and "tax adviser" in result.guardrail
    assert any("\u0c00"<=c<="\u0c7f" for c in result.guardrail_te)
    assert any("\u0900"<=c<="\u097f" for c in result.guardrail_hi)


@pytest.mark.parametrize("category",["food","retail_vending","crafts","tailoring","tuition","unknown"])
@pytest.mark.parametrize("state",[None,"Telangana","Andhra Pradesh",RAW_STATE])
def test_complete_unverified_scope_never_classifies_or_defaults(category,state):
    facts=COMPLETE.copy()
    if state is None:
        facts.pop("state")
    else:
        facts["state"]=state
    result=evaluator.evaluate_policy_rule(seed(),facts,business_category=category,as_of=DAY)
    assert_neutral(result,"stale_or_paused")
    assert result.missing_facts==[]
    assert "actually work" in result.reason_en and "goods or services" in result.reason_en
    assert "where and how" in result.reason_en and "other states" in result.reason_en
    if state is not None: assert state not in result.reason_en


@pytest.mark.parametrize("value",["0","-1","1000000","2000000","4000000","9000000000000",
                                  "NaN","Infinity","-Infinity","not-a-decimal",True,[],{"synthetic":True},
                                  Decimal("NaN"),Decimal("Infinity")])
def test_turnover_values_never_gain_rule_authority(value):
    result=evaluator.evaluate_policy_rule(seed(),{**COMPLETE,"annual_turnover_inr":value},business_category="retail_vending",as_of=DAY)
    assert_neutral(result,"stale_or_paused")


@pytest.mark.parametrize("agg,interstate",[(True,True),(True,False),(False,True),("false","false"),
                                          ("true","0"),([],{}),({"synthetic":True},"unknown")])
def test_channels_do_not_become_truthy_law_facts(agg,interstate):
    r=evaluator.evaluate_policy_rule(seed(),{**COMPLETE,"uses_delivery_aggregator":agg,
                                            "interstate_supply":interstate},business_category="food",as_of=DAY)
    assert_neutral(r,"stale_or_paused")


@pytest.mark.parametrize("key",REQUIRED)
@pytest.mark.parametrize("missing_kind",["absent","null"])
def test_missing_fact_precedence_retained(key,missing_kind):
    facts=COMPLETE.copy()
    if missing_kind=="absent":facts.pop(key)
    else:facts[key]=None
    result=evaluator.evaluate_policy_rule(seed(),facts,business_category="food",as_of=DAY)
    assert_neutral(result,"missing_facts")
    assert result.missing_facts==[key]
    assert key not in result.reason_en


@pytest.mark.parametrize("status,day,category,expected",[
    ("paused",DAY,"food","stale_or_paused"),("superseded",DAY,"food","stale_or_paused"),
    ("active",date(2019,12,31),"food","stale_or_paused"),("active",date(2040,1,2),"food","stale_or_paused"),
    ("paused",DAY,"crafts","not_applicable"),("active",DAY,"crafts","not_applicable"),
])
def test_category_status_effective_precedence_with_missing_facts(status,day,category,expected):
    result=evaluator.evaluate_policy_rule(seed(status=status,applicable_categories=["food"]),{},
                                          business_category=category,as_of=day)
    assert_neutral(result,expected)
    assert not result.missing_facts


@pytest.mark.parametrize("lang",["en","te","hi"])
def test_existing_card_handoff_and_other_scheme_order(monkeypatch,lang):
    rule=seed(required_facts=["annual_turnover_inr"])
    corpus=loader.PolicyCorpusSeed(schema_version="test",vertical="synthetic",rules=[rule])
    monkeypatch.setattr(orchestrator,"load_policy_corpus",lambda:corpus)
    for value,expected in [(None,"missing_facts"),(Decimal("100"),"stale_or_paused")]:
        cards=orchestrator._evaluate_verified_schemes(category="food",lang=lang,state=RAW_STATE,annual_turnover_inr=value)
        assert len(cards)==1 and cards[0].outcome==expected and cards[0].matched_tier is None
        step=cards[0].next_step
        assert step==orchestrator._scheme_next_step("GST_TRIAGE_CGST",expected,lang)
        assert "PMMY" not in step and "MUDRA" not in step and RAW_STATE not in cards[0].summary
    assert orchestrator._scheme_next_step("GST_TRIAGE_CGST","not_applicable",lang)==orchestrator._scheme_next_step("PMMY_MUDRA","not_applicable",lang)
    assert "PMMY" not in orchestrator._scheme_next_step("PMEGP_KVIC_STATUS","stale_or_paused",lang)


def test_unrelated_rule_behavior_retained():
    other=seed("UDYAM_MICRO_2025")
    facts={"annual_turnover_inr":"100","plant_machinery_investment_inr":"50"}
    result=evaluator.evaluate_policy_rule(other,facts,business_category="tailoring",as_of=DAY)
    assert result.outcome=="applicable" and result.matched_tier
    assert result.guardrail==other.guardrail and result.guardrail_te==other.guardrail_te
    assert result.guardrail_hi==other.guardrail_hi and result.fallback_rule_codes==other.fallback_rule_codes
    assert evaluator.get_rules_for_category([seed(applicable_categories=["food"]),other],"tailoring")==[other]


def install_app(monkeypatch,rule,*,other=True):
    unrelated=seed("UDYAM_MICRO_2025")
    rules=[rule,unrelated] if other else [rule]
    corpus=loader.PolicyCorpusSeed(schema_version="test",vertical="synthetic",rules=rules)
    monkeypatch.setattr(policy,"load_policy_corpus",lambda:corpus)
    monkeypatch.setattr(rag_explainer,"load_policy_corpus",lambda:corpus)
    monkeypatch.setattr(rag_explainer,"_STATIC_RULE_CHUNKS_CACHE",None)
    monkeypatch.setattr(policy,"get_domain_pack",lambda category:SimpleNamespace(
        business_category=category,compliance_rule_ids=[r.rule_code for r in rules]))
    chunks=[];traces=[]
    def retrieve(code):
        chunks.append(code)
        return rag_explainer.get_static_rule_chunks(code)
    monkeypatch.setattr(policy,"get_static_rule_chunks",retrieve)
    monkeypatch.setattr(policy,"record_pipeline_trace",lambda **parts:traces.append(parts["stage"]))
    app=FastAPI();app.include_router(policy.router,prefix="/v1")
    app.dependency_overrides[policy.resolve_model_selection]=lambda:ModelSelection()
    return app,unrelated,chunks,traces


@pytest.mark.parametrize("pending_populated", [False, True])
@pytest.mark.parametrize("mode",["complete","missing","nonapplicable","paused","superseded","expired","future"])
def test_registered_policy_routes_hold_and_preserve_unrelated(monkeypatch,mode,pending_populated):
    authority = {"source_sha256": "PENDING_QA2_PDF_HASH", "reviewed_at": None,
                 "conditions": {"general_state_goods_threshold_inr": 4000000,
                                "general_state_service_threshold_inr": 2000000,
                                "opt_out_20l_states": ["Telangana"]}} if pending_populated else {}
    rule=seed(
        status=mode if mode in {"paused","superseded"} else "active",
        applicable_categories=["food"] if mode=="nonapplicable" else ["all"],
        **({"effective_to":date(2021,1,1)} if mode=="expired" else
           {"effective_from":date(2033,1,1)} if mode=="future" else {}), **authority,
    )
    app,other,chunks,traces=install_app(monkeypatch,rule)
    category="crafts" if mode=="nonapplicable" else "food"
    facts={**COMPLETE,"plant_machinery_investment_inr":"50"}
    if pending_populated:
        facts.update(state="Telangana", annual_turnover_inr="1500000")
    if mode=="missing":facts.pop("uses_delivery_aggregator")
    expected={"complete":"stale_or_paused","missing":"missing_facts","nonapplicable":"not_applicable",
              "paused":"stale_or_paused","superseded":"stale_or_paused","expired":"stale_or_paused",
              "future":"stale_or_paused"}[mode]
    if pending_populated and mode == "complete":
        expected = "unverified_lead"
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://synthetic.invalid",trust_env=False) as client:
            listing=await client.get("/v1/policy/rules")
            evaluated=await client.post("/v1/policy/evaluate",json={"rule_code":rule.rule_code,
                "business_category":category,"facts":facts,"as_of":DAY.isoformat()})
            screened=await client.post("/v1/policy/screen-all",json={"business_category":category,
                "facts":facts,"as_of":DAY.isoformat(),"language_code":"te"})
            assert listing.status_code==evaluated.status_code==screened.status_code==200
            return listing.json(),evaluated.json(),screened.json()
    listing,evaluated,screened=asyncio.run(run())
    first,second=listing
    assert first["source_url"]==str(rule.source_url) and first["document_id"]==rule.document_id
    assert first["effective_from"]==rule.effective_from.isoformat() and first["status"]==rule.status
    assert first["guardrail"]==evaluator.GST_UNVERIFIED_GUARDRAILS["guardrail"] and first["fallback_rule_codes"]==[]
    assert second["guardrail"]==other.guardrail and second["fallback_rule_codes"]==other.fallback_rule_codes
    eval_result=evaluator.PolicyEvaluationResult.model_validate(evaluated["evaluation"])
    if pending_populated:
        assert not first["provenance_verified"] and not eval_result.provenance_verified
        assert_neutral(eval_result, expected, effective_from=rule.effective_from)
    assert eval_result.outcome==expected
    assert eval_result.guardrail==evaluator.GST_UNVERIFIED_GUARDRAILS["guardrail"]
    assert eval_result.matched_tier is None and not eval_result.fallback_rule_codes
    gst,unrelated=screened["items"]
    assert gst["evaluation"]==eval_result.model_dump(mode="json")
    assert gst["citations"]==[f"{rule.document_id} ({rule.source_url})"]
    assert OLD_CLAUSE not in str(gst) and OLD_GUARD not in str(gst) and RAW_STATE not in str(gst)
    assert "tax adviser" in gst["cited_explanation_en"]
    assert chunks==[other.rule_code] and traces==["policy.screen_all"]
    assert OTHER in unrelated["citations"][1]
    assert unrelated["evaluation"]==evaluator.evaluate_policy_rule(other,facts,as_of=DAY,business_category=category).model_dump(mode="json")


def test_registered_legacy_malformed_values_are_neutral_without_raw_echo(monkeypatch):
    rule=seed()
    app,_,chunks,_=install_app(monkeypatch,rule,other=False)
    facts={**COMPLETE,"annual_turnover_inr":{"synthetic":"not-decimal"},
           "uses_delivery_aggregator":"false","interstate_supply":"true"}
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://synthetic.invalid",trust_env=False) as client:
            r=await client.post("/v1/policy/screen-all",json={"business_category":"retail_vending",
                "facts":facts,"as_of":DAY.isoformat(),"language_code":"en"})
            assert r.status_code==200
            return r.json()["items"][0]
    item=asyncio.run(run())
    assert_neutral(evaluator.PolicyEvaluationResult.model_validate(item["evaluation"]),"stale_or_paused")
    assert item["citations"]==[f"{rule.document_id} ({rule.source_url})"] and not chunks
    assert "not-decimal" not in str(item) and RAW_STATE not in str(item)


@pytest.mark.parametrize("turnover,old_outcome", [("1500000", "not_applicable"), ("2500000", "applicable")])
def test_populated_pending_gst_holds_both_tiers_but_preserves_synthetic_opt_out(turnover, old_outcome):
    rule = seed(source_sha256="PENDING_QA2_PDF_HASH", reviewed_at=None,
                conditions={"general_state_goods_threshold_inr": 4000000,
                            "general_state_service_threshold_inr": 2000000,
                            "opt_out_20l_states": ["Telangana"]})
    facts = {**COMPLETE, "state": "Telangana", "annual_turnover_inr": turnover}
    held = evaluator.evaluate_policy_rule(rule, facts, business_category="retail_vending", as_of=DAY)
    assert_neutral(held, "unverified_lead")
    assert not held.provenance_verified
    synthetic = evaluator.evaluate_policy_rule(rule, facts, business_category="retail_vending", as_of=DAY,
                                               require_verified_provenance=False)
    assert synthetic.outcome == old_outcome and synthetic.matched_tier
    assert not synthetic.provenance_verified
