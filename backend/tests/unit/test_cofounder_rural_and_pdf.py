"""Co-Founder contract regressions. Uses the real router/model/policy in the project."""
import asyncio
import re
import zlib
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import cofounder as api
from app.schemas.domain import CoFounderActiveBusinessInput, CoFounderHistoryTurn
from app.services.cofounder import orchestrator as brain
from app.services.docs.action_packet_pdf import PLACEHOLDER, _ascii, contains_private_id
from app.services.location.pincode_router import get_pincode_metadata
from app.services.policy.evaluator import evaluate_policy_rule
from app.services.policy.loader import load_policy_corpus


class Gateway:
    def __init__(self, payload=None):
        self.payload = payload

    async def generate_structured(self, **_kwargs):
        if self.payload is None:
            return SimpleNamespace(model_version="mock", structured_payload={"note": "mock_structured_output"})
        return SimpleNamespace(model_version="gemini-test-double", structured_payload=self.payload)


def turn(monkeypatch, text, *, active=None, lang="en", llm=None, history=None):
    monkeypatch.setattr(brain, "get_llm_gateway", lambda **_kw: Gateway(llm))
    return asyncio.run(brain.run_cofounder_turn(message=text, language_code=lang,
        llm_model="test", active_business=active, history=history))


@pytest.mark.parametrize("pin", ["504293", "271831", "823001"])
def test_rural_scheme_turn(monkeypatch, pin):
    active = CoFounderActiveBusinessInput(business_category="retail_vending",
        pincode=pin, state="Telangana", area_type="metro")
    out = turn(monkeypatch, "Which schemes can I check?", active=active)
    state, area = get_pincode_metadata(pin)
    assert (out.resolved_state, out.resolved_area_type) == (state, area)
    assert area == "rural_aspirational"
    schemes = out.proposal.schemes
    assert {s.rule_code for s in schemes[:3]} == {"DAY_NRLM_SHG_CREDIT", "RSETI_FREE_TRAINING", "PMMY_MUDRA"}
    by_code = {s.rule_code: s.outcome for s in schemes}
    assert by_code["DAY_NRLM_SHG_CREDIT"] == by_code["RSETI_FREE_TRAINING"] == "unverified_lead"
    assert by_code["PM_SVANIDHI_2020"] == "unverified_lead"  # PIN is not a decision about the vending site
    assert "FSSAI_REG_2026" not in by_code


@pytest.mark.parametrize("pin,state,threshold,above", [
    ("500020", "Telangana", 2_000_000, True),
    ("110001", "Delhi", 4_000_000, False),
    ("400001", "Maharashtra", 4_000_000, False),
])
def test_metro_goods_gst(monkeypatch, pin, state, threshold, above):
    detected, area = get_pincode_metadata(pin)
    assert state.lower() in detected.lower() and area == "metro"
    active = CoFounderActiveBusinessInput(business_category="retail_vending", pincode=pin)
    out = turn(monkeypatch, "Which GST scheme applies?", active=active)
    assert out.resolved_state == detected and out.resolved_area_type == area
    assert any(s.rule_code == "GST_TRIAGE_CGST" for s in out.proposal.schemes)
    rule = next(r for r in load_policy_corpus().rules if r.rule_code == "GST_TRIAGE_CGST")
    facts = {"state": detected, "uses_delivery_aggregator": False, "interstate_supply": False}
    def outcome(turnover):
        return evaluate_policy_rule(rule, {**facts, "annual_turnover_inr": str(turnover)},
                                    as_of=date(2026, 4, 15), business_category="retail_vending",
                                    require_verified_provenance=False)
    assert "Mandatory" not in (outcome(threshold).matched_tier or "")
    assert "Mandatory" in (outcome(threshold + 1).matched_tier or "")
    assert ("Mandatory" in (outcome(3_000_000).matched_tier or "")) is above


def test_fee_routing_and_live_priority(monkeypatch):
    tuition = CoFounderActiveBusinessInput(business_key="home_tuition", business_category="tuition")
    assert turn(monkeypatch, "How should I set tuition fees and attract students?", active=tuition).intent == "business_playbook_guide"
    for phrase in ["What is the FSSAI registration fee?", "application fee", "loan fee", "FSSAI fee"]:
        out = turn(monkeypatch, phrase, active=tuition)
        assert out.intent != "business_playbook_guide"
        assert not any(x.rule_code == "FSSAI_REG_2026" for x in out.proposal.schemes)
    raw = {"intent": "business_playbook_guide", "assistant_reply": "Try speaking to nearby parents first."}
    out = turn(monkeypatch, "Discuss marketing near PIN 110001.", active=tuition, llm=raw)
    assert out.intent == raw["intent"] and out.assistant_reply == raw["assistant_reply"]
    native = {"intent": "clarify", "assistant_reply": "మీకు ఏ సహాయం కావాలి?"}
    assert turn(monkeypatch, "సహాయం కావాలి", llm=native, lang="te").assistant_reply == native["assistant_reply"]
    for invalid in ["మీకు help కావాలా?", "udhaar_sale", "שלום"]:
        out = turn(monkeypatch, "సహాయం", llm={**native, "assistant_reply": invalid}, lang="te")
        assert out.assistant_reply != invalid and not re.search("[A-Za-z_]", out.assistant_reply)


def test_pin_followup_and_pdf_override(monkeypatch):
    history = [CoFounderHistoryTurn(role="assistant", text="Here are the schemes.", intent="check_schemes")]
    out = turn(monkeypatch, "504293", llm={"intent": "check_schemes"}, history=history)
    assert out.intent == "locate_office" and out.resolved_area_type == "rural_aspirational"
    out = turn(monkeypatch, "Download a loan project note PDF for PIN 500020", llm={"intent": "locate_office"})
    assert out.intent == "generate_document" and out.proposal.document_packet.doc_type == "loan_project_note"


@pytest.mark.parametrize("phrase", ["मत लिखो", "రాయి వద్దు", "don't save"])
def test_cancel_has_no_drafts(monkeypatch, phrase):
    def unexpected(**_kw):
        pytest.fail("cancel must not call an LLM")
    monkeypatch.setattr(brain, "get_llm_gateway", unexpected)
    out = asyncio.run(brain.run_cofounder_turn(message=phrase, language_code="en", llm_model="test"))
    assert out.intent == "cancel" and out.proposal is None


def test_ambiguous_entry_never_fabricates(monkeypatch):
    out = turn(monkeypatch, "please record my expense", llm={"intent": "record_money",
        "money_drafts": [{"action_type": "expense", "amount_inr": "100", "item": "supplies"}]})
    assert not out.proposal.money_drafts and out.intent == "clarify"


def make_client(identity):
    app = FastAPI()
    app.include_router(api.router, prefix="/v1")
    app.dependency_overrides[api.get_optional_founder_id] = lambda: identity
    route = next(r for r in api.router.routes if r.path.endswith("/document-pdf"))
    # Isolate the stateless HTTP endpoint, not the deployment's rate-limit service.
    for dependency in route.dependencies:
        app.dependency_overrides[dependency.dependency] = lambda: None
    return TestClient(app)


@pytest.mark.parametrize("lang,title,kind,key,cat", [
    ("te", "ఇంటి ట్యూషన్", "loan_project_note", "home_tuition", "tuition"),
    ("hi", "घर का टिफिन", "registration_prep_kit", "home_tiffin", "food"),
])
@pytest.mark.parametrize("identity", [None, UUID(int=1)])
def test_pdf_route(lang, title, kind, key, cat, identity):
    # Deliberately synthetic fixtures, not personal IDs.
    id_digits = "1234" + "5678" + "9012"
    pan = "ABCDE" + "1234F"
    assert contains_private_id(id_digits) and contains_private_id(pan)
    assert _ascii("Reference: " + id_digits + " " + pan).count(PLACEHOLDER) == 2
    with make_client(identity) as client:
        response = client.post("/v1/cofounder/document-pdf", json={
            "doc_type": kind, "language_code": lang, "business_title": title,
            "business_key": key, "business_category": cat, "pincode": "504293",
            "area_type": "rural_aspirational", "founder_name": id_digits, "counter_script": pan,
        })
    assert response.status_code == 200 and response.content.startswith(b"%PDF-")
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == f'attachment; filename="sahayak_{kind}_504293.pdf"'
    # Checking only the container bytes misses text in Flate-encoded content streams.
    streams = []
    for match in re.finditer(rb"\bstream\r?\n(.*?)\r?\nendstream", response.content, re.S):
        part = match[1]
        try:
            part = zlib.decompress(part)
        except zlib.error:
            pass
        streams.append(part)
    contents = response.content + b"\n" + b"\n".join(streams)
    assert PLACEHOLDER.encode() in contents
    assert id_digits.encode() not in contents and pan.encode() not in contents
    if cat != "food":
        assert b"FSSAI" not in contents


def test_exploration_parses_only_explicit_amounts():
    assert brain._read_entered_budget("Start tuition in 500020 with ₹2,000") == Decimal("2000")
    assert brain._read_entered_budget("My budget is ₹200") == Decimal("200")
    assert brain._read_entered_budget("Start tuition in PIN 500020") is None
    assert brain._read_entered_savings("Start tuition in 500020 with ₹2,000") is None
    assert brain._read_entered_savings("Savings: ₹0") == Decimal("0")
    assert brain._safe_split_for_budget(Decimal("200")) == (Decimal("200"), Decimal("120"), Decimal("80"))
    assert brain._safe_split_for_budget(Decimal("0")) == (Decimal("0"), Decimal("0"), Decimal("0"))


def test_explore_cannot_approve_option_above_actual_savings(monkeypatch):
    active = CoFounderActiveBusinessInput(business_category="tuition",
        total_savings_inr=Decimal("200"))
    llm = {"intent": "explore_business", "assistant_reply": "Go ahead and buy equipment.",
           "business_options": [{"startup_cost_inr": "3000", "title": "Tuition"}]}
    out = turn(monkeypatch, "Start tuition in 500020 with ₹2,000", active=active, llm=llm)
    assert out.proposal.can_approve is False
    assert not out.proposal.business_options
    assert out.assistant_reply != llm["assistant_reply"]


def test_unset_location_is_not_a_gst_fact(monkeypatch):
    out = turn(monkeypatch, "Which tax schemes apply?",
               active=CoFounderActiveBusinessInput(business_category="retail_vending", pincode="501111"))
    assert out.resolved_state is None  # the 50 prefix is not confirmed Telangana
    by_code = {x.rule_code: x for x in out.proposal.schemes}
    assert by_code["GST_TRIAGE_CGST"].outcome == "missing_facts"
    assert not by_code["GST_TRIAGE_CGST"].matched_tier


def test_zero_headroom_expense_warns():
    [draft] = brain._build_money_draft_proposals(
        raw_drafts=[{"action_type": "expense", "amount_inr": "200", "item": "supplies"}],
        founder_id=None, business_limit=Decimal("0"), spent_so_far=Decimal("0"), lang="en")
    assert draft.capital_reserve_warning and draft.over_limit_by_inr == Decimal("200")


def test_authenticated_preview_fails_closed_when_ledger_unavailable(monkeypatch):
    def offline(_founder_id):
        raise RuntimeError("storage not available")
    monkeypatch.setattr(api, "founder_rls_transaction", offline)
    with pytest.raises(api.HTTPException) as exc:
        asyncio.run(api._hydrate_context_for_founder(UUID(int=1), None, "en"))
    assert exc.value.status_code == 503
    guest, spent = asyncio.run(api._hydrate_context_for_founder(None, None, "en"))
    assert spent == Decimal("0") and "state" not in guest.model_fields_set


def test_generated_labels_and_marketing_prose_are_filtered(monkeypatch):
    original = brain.build_playbook_guide
    seen = []
    def observe(**kwargs):
        seen.append(kwargs)
        return original(**kwargs)
    monkeypatch.setattr(brain, "build_playbook_guide", observe)
    active = CoFounderActiveBusinessInput(business_key="home_tuition", business_category="tuition",
        total_savings_inr=Decimal("10000"))
    llm = {"intent": "business_playbook_guide",
           "marketing_script": "రండి udhaar_sale",
           "customer_acquisition_steps": ["ఇరుగుపొరుగున అడగండి.", "Contact parents", "ఇది చూడండి ABCDE1234F"]}
    turn(monkeypatch, "పాఠాల గురించి చెప్పండి", active=active, llm=llm, lang="te")
    assert seen and seen[0]["override_steps"] is None and seen[0]["override_pitch"] is None
    llm_option = {"intent": "explore_business", "proposal_title": "udhaar_sale",
                  "business_options": [{"startup_cost_inr": "400", "title": "ABCDE1234F",
                    "why_it_fits": "uyuy_hello"}]}
    out = turn(monkeypatch, "ఇంటి బడి మొదలుపెట్టాలి", active=active, llm=llm_option, lang="te")
    assert out.proposal.business_options
    assert "ABCDE1234F" not in out.proposal.model_dump_json() and "udhaar_sale" not in out.proposal.title
    # An incomplete unsafe model option is now rejected rather than filled
    # with guessed ₹100/₹55/10 economics. Any deterministic example must be
    # clearly labeled hypothetical and contain no unsafe generated prose.
    assert "uyuy_hello" not in out.proposal.model_dump_json()
    assert "ఊహా లెక్కలు" in out.assistant_reply
    assert all(option.startup_cost_inr != Decimal("400") for option in out.proposal.business_options)




def test_prospective_tea_cost_question_is_guidance_not_money(monkeypatch):
    text = "ఉదయం టీ అమ్మడానికి ఎక్కడ మొదలు పెట్టాలి? ముందుగా ఏ ఖర్చులు చూడాలి?"
    active = CoFounderActiveBusinessInput(title="టీ దుకాణం", business_category="food")
    from app.services.compiler.pipeline import reported_transactions

    assert reported_transactions(text) == ([], {"unconfirmed"})
    contextual = "ముందుగా మార్కెట్ దగ్గర ఉదయం టీ కొనేవాళ్లను అడగండి."
    guide = turn(monkeypatch, text, active=active, lang="te", llm={
        "intent": "business_playbook_guide", "assistant_reply": contextual,
    })
    assert guide.intent == "business_playbook_guide" and guide.proposal is not None
    assert not guide.proposal.can_approve and not guide.proposal.money_drafts
    assert contextual in guide.assistant_reply
    assert all(term in guide.assistant_reply for term in ("పాలు", "టీ పొడి", "చక్కెర", "ఇంధనం", "కప్పుల"))
    malicious = turn(monkeypatch, text, active=active, lang="te", llm={
        "intent": "record_money", "assistant_reply": "₹999 సేవ్ చేశాను.",
        "money_drafts": [{"amount_inr": "999", "action_type": "expense"}],
    })
    assert malicious.intent == "business_playbook_guide" and malicious.proposal is not None
    assert not malicious.proposal.can_approve and not malicious.proposal.money_drafts
    assert "999" not in malicious.assistant_reply
    actual_q = turn(monkeypatch, "ఈరోజు టీ అమ్మాను 700 రూపాయలు వచ్చాయా?", active=active, lang="te", llm={
        "intent": "business_playbook_guide", "assistant_reply": contextual,
    })
    assert actual_q.intent == "clarify"
    assert actual_q.proposal is not None and not actual_q.proposal.money_drafts


def test_provisional_profit_model_copy_cannot_imply_actual_zero_cost(monkeypatch):
    raw = {
        "intent": "plan_profit", "assistant_reply": "Your actual profit is ₹600 and fixed costs are zero.",
        "profit_inputs": {"selling_price_per_unit_inr": "100", "unit_cost_inr": "60", "units_per_day": 15,
                          "founder_hours_per_day": "2", "fixed_daily_overhead_inr": "0"},
    }
    out = turn(monkeypatch, "If I sell 15 packs at ₹100, cost ₹60, what is the profit?", llm=raw)
    assert out.intent == "plan_profit" and out.proposal is not None and out.proposal.profit_plan is not None
    assert out.proposal.title == "Review profit inputs"
    assert "provisional example" in out.proposal.summary
    assert "Review your price" in out.assistant_reply
    assert "₹600" not in out.assistant_reply
    assert "actual profit" not in out.proposal.profit_plan.explanation
