"""Legacy compliance must not create paid authority; draft packs do not promote history."""

import asyncio
import base64
from contextlib import asynccontextmanager
from copy import deepcopy
from datetime import date
from types import SimpleNamespace
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import context, pilot
from app.core.exceptions import register_exception_handlers
from app.services.docs import business_pack
from app.services.policy import loader
from app.services.policy.evaluator import PolicyEvaluationResult

OWNER = UUID("708a6bdc-5f00-4a5b-b824-7e15ff56ec02")
FSSAI = "FSSAI_REG_2026"
GST = "GST_TRIAGE_CGST"
OTHER = "UDYAM_MICRO_2025"
MARKERS = ["SYNTHETIC_OLD_FSSAI_TIER", "SYNTHETIC_OLD_GST_TIER", "SYNTHETIC_OLD_PRIMARY_TIER"]


@pytest.fixture(autouse=True)
def no_storage_or_seed(monkeypatch):
    denied = []

    def forbidden(*args, **kwargs):
        denied.append(True)
        raise AssertionError("No real transaction, state write, seed or renderer in this test")

    monkeypatch.setattr(loader, "load_policy_corpus", forbidden)
    monkeypatch.setattr(loader, "_load_policy_corpus_cached", forbidden)
    monkeypatch.setattr(pilot, "load_policy_corpus", forbidden)
    monkeypatch.setattr(pilot, "founder_rls_transaction", forbidden)
    monkeypatch.setattr(context, "_upsert_context_fact_in_tx", forbidden)
    # A retained legacy alias would be unsafe even if a real transaction is not open.
    monkeypatch.setattr(pilot, "_upsert_context_fact_in_tx", forbidden, raising=False)
    monkeypatch.setattr(business_pack, "render_draft_business_pack_pdf", forbidden)
    yield
    assert not denied


def result(code, outcome):
    return PolicyEvaluationResult(
        rule_code=code, scheme_name="Synthetic check", outcome=outcome,
        matched_tier="SYNTHETIC_TIER" if outcome=="applicable" else None,
        missing_facts=["synthetic_detail"] if outcome=="missing_facts" else [],
        reason_en="Synthetic reason", reason_te="Synthetic reason",
        reason_hi="Synthetic reason", guardrail="Synthetic guardrail",
        source_url="https://synthetic-test.gov.in/not-a-real-source", document_id="Synthetic source",
        effective_from=date(2020,1,1), retrieved_at="2030-01-01T00:00:00Z",
    )


def install(monkeypatch, category, fssai, gst, other):
    wanted = [FSSAI,GST,OTHER] if category=="food" else [GST,OTHER]
    statuses = {FSSAI:fssai,GST:gst,OTHER:other}
    rows = [SimpleNamespace(rule_code=k) for k in wanted if statuses[k] is not None]
    events = []
    evaluations = []
    forbidden_access = []

    class NoStorage:
        def __getattr__(self, name):
            forbidden_access.append(name)
            raise AssertionError("Unexpected storage operation")

    @asynccontextmanager
    async def fake_transaction(owner):
        assert owner==OWNER
        events.append("enter")
        try:
            yield NoStorage()
        finally:
            events.append("exit")

    async def profile(session, owner):
        assert type(session) is NoStorage and owner==OWNER
        events.append("profile")
        return category,"make_to_order","pack","synthetic paper idea","start_new"

    def evaluate(rule, facts, *, as_of, business_category):
        assert business_category==category and facts["business_category"]==category
        assert isinstance(as_of,date) and rule.rule_code in statuses
        evaluations.append(rule.rule_code)
        return result(rule.rule_code,statuses[rule.rule_code])

    monkeypatch.setattr(pilot,"founder_rls_transaction",fake_transaction)
    monkeypatch.setattr(pilot,"get_active_business_profile_in_tx",profile)
    monkeypatch.setattr(pilot,"require_domain_enabled",lambda cat: None if cat==category else pytest.fail("unexpected category"))
    monkeypatch.setattr(pilot,"get_domain_pack",lambda cat: SimpleNamespace(
        business_category=cat,requires_fssai=cat=="food",compliance_rule_ids=wanted))
    monkeypatch.setattr(pilot,"load_policy_corpus",lambda: SimpleNamespace(rules=rows))
    monkeypatch.setattr(pilot,"evaluate_policy_rule",evaluate)

    app=FastAPI()
    register_exception_handlers(app)
    app.include_router(pilot.router,prefix="/v1")
    app.dependency_overrides[pilot.get_current_founder_id]=lambda: OWNER
    return app,events,evaluations,forbidden_access


def post(app, path, body):
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://synthetic.invalid") as client:
            return await client.post("/v1/pilot"+path,json=body)
    return asyncio.run(run())


@pytest.mark.parametrize("category,fssai,gst,other,ack", [
    ("food","stale_or_paused","applicable","applicable",True),
    ("food","missing_facts","applicable","applicable",True),
    ("food","applicable","applicable","applicable",True),
    ("food","not_applicable","not_applicable","applicable",True),
    ("food",None,"applicable","applicable",True),
    ("food","stale_or_paused","missing_facts","applicable",True),
    ("food","stale_or_paused","stale_or_paused","applicable",False),
    ("tailoring",None,"missing_facts","applicable",True),
    ("tailoring",None,"stale_or_paused","applicable",True),
    ("tailoring",None,"applicable","applicable",True),
    ("tailoring",None,"applicable",None,False),
])
def test_actual_registered_compliance_never_publishes_paid_clearance_or_writes(monkeypatch,category,fssai,gst,other,ack):
    app,events,evaluations,forbidden_access=install(monkeypatch,category,fssai,gst,other)
    response=post(app,"/compliance-check",{"business_category":category,"annual_turnover_inr":"25.50",
                    "kind_of_business":"synthetic activity","daily_meal_capacity":3,
                    "sales_channel":"direct_neighbourhood","acknowledge_compliance":ack})
    assert response.status_code==200
    body=response.json()
    assert body["can_proceed_to_paid_sales"] is False and body["acknowledged"] is False
    assert body["business_category"]==category and body["requires_fssai"]==(category=="food")
    assert body["gst"]==result(GST,gst).model_dump(mode="json")
    assert body["fssai"]==(result(FSSAI,fssai).model_dump(mode="json") if fssai is not None else None)
    statuses={FSSAI:fssai,GST:gst,OTHER:other}
    assert body["domain_evaluations"]==[result(c,statuses[c]).model_dump(mode="json") for c in evaluations]
    assert "This check does not clear paid" in body["alert_en"] and "no-spend" in body["alert_en"]
    assert "FSSAI" in body["alert_en"] if category=="food" else "FSSAI" not in body["alert_en"]
    assert "\u0c38\u0c3e\u0c27\u0c28" in body["alert_te"] and "\u0905\u092d\u094d\u092f\u093e\u0938" in body["alert_hi"]
    assert "\u20b9100" not in body["alert_en"]+body["alert_te"]+body["alert_hi"]
    assert "unlock" not in body["alert_en"].lower() and "acknowledged" not in body["alert_en"].lower()
    assert events==["enter","profile","exit"] and forbidden_access==[]


@pytest.mark.parametrize("category",["food","tailoring"])
def test_absent_mandatory_gst_returns_localized_redacted_hold(monkeypatch,category):
    app,events,_,forbidden_access=install(monkeypatch,category,"stale_or_paused",None,"applicable")
    response=post(app,"/compliance-check",{"business_category":category,"acknowledge_compliance":True})
    assert response.status_code==428
    error=response.json()["error"]
    assert error["code"]=="COMPLIANCE_REVIEW_REQUIRED" and error["details"]=={}
    assert "no-spend" in error["message_en"]
    assert error["message_te"] and error["message_hi"]
    assert OWNER.hex not in response.text
    assert events==["enter","profile","exit"] and forbidden_access==[]


@pytest.mark.parametrize("path,body,code",[
    ("/competitors",{"competitor_label":"Synthetic","item_name":"Paper","observed_price_inr":"1",
       "service_radius_km":"1","reachable_customers":1,"daily_capacity_bound":1},"COMPETITOR_OBSERVATION_REVIEW_REQUIRED"),
    ("/options",{"daily_hours_available":"1","business_limit_inr":"0"},"PILOT_OPTIONS_EVIDENCE_REQUIRED"),
    ("/experiments",{"option_title":"Synthetic paper plan","spend_cap_inr":"1","item_price_inr":"1",
       "accepts_paid_orders":False,"menu_items_te":["synthetic"]},"PILOT_LAUNCH_REVIEW_REQUIRED"),
])
def test_existing_unreviewed_post_routes_stay_428_before_storage(monkeypatch,path,body,code):
    app,events,_,forbidden_access=install(monkeypatch,"food","stale_or_paused","applicable","applicable")
    response=post(app,path,body)
    assert response.status_code==428 and response.json()["error"]["code"]==code
    assert events==[] and forbidden_access==[]


@pytest.mark.parametrize("category",["food","tailoring"])
@pytest.mark.parametrize("legacy", [
    None, {"acknowledged":True,"fssai_tier":MARKERS[0],"gst_tier":MARKERS[1],"primary_rule_tier":MARKERS[2]},
    [MARKERS[0],MARKERS[1]], MARKERS[2],
])
def test_pack_current_facing_outputs_recheck_without_erasing_history(monkeypatch,category,legacy):
    mockpack=SimpleNamespace(business_category=category,requires_fssai=category=="food",
        economic_archetype="make_to_order",unit_label="pack",
        localized_offering=lambda lang: "Synthetic offering",
        localized_name=lambda lang: "Synthetic business",
        localized_unit=lambda lang: "Synthetic unit")
    monkeypatch.setattr(business_pack,"get_domain_pack",lambda cat: mockpack)
    facts={"capital_firewall":{"total_savings_inr":"33.33","household_reserve_inr":"11.11","business_limit_inr":"22.22"}}
    if legacy is not None:
        facts["pre_activity_compliance_checked"]=deepcopy(legacy)
    snapshot=deepcopy(facts)
    rendered=[]
    def renderer(manifest):
        rendered.append(manifest.model_dump_json())
        return b"synthetic renderer output"
    monkeypatch.setattr(business_pack,"render_draft_business_pack_pdf",renderer)
    args=dict(founder_name="Synthetic founder",confirmed_facts=facts,competitor_count=2,pilot_count=1,
        latest_scenario_outputs={"actual_profit_inr":"4.50","shocked_plus_20_profit_inr":"3.25"},
        business_category=category)
    manifest,encoded=business_pack.build_single_source_business_pack(**args,render_pdf=True)
    assert facts==snapshot and len(rendered)==1
    assert base64.b64decode(encoded)==b"synthetic renderer output"
    assert manifest.watermark==business_pack.DRAFT_WATERMARK=="Draft for Independent Review"
    assert manifest.includes_shared_phone_warning is True and len(manifest.sections)==3
    assert all(marker not in rendered[0] for marker in MARKERS)
    assert "Domain rules checked" not in rendered[0]
    assert "paid sales are not cleared" in manifest.english_pitch_summary
    comp=manifest.sections[1]
    assert "need verification" in comp.body_en and "GST Triage:" in comp.body_en
    assert "\u0c28\u0c3f\u0c30\u0c4d\u0c27\u0c3e\u0c30\u0c23" in comp.body_te and "\u092a\u0941\u0937\u094d\u091f\u093f" in comp.body_hi
    assert ("FSSAI" in comp.body_en)==(category=="food")
    assert "33.33" in manifest.sections[0].body_en and "22.22" in manifest.sections[0].body_en
    assert "4.50" in manifest.sections[2].body_en and "3.25" in manifest.sections[2].body_en
    plain,empty=business_pack.build_single_source_business_pack(**args,render_pdf=False)
    assert empty=="" and plain.model_dump()==manifest.model_dump() and len(rendered)==1
