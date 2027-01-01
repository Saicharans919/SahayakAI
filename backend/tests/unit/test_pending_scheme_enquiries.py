"""Real seed and registered routes: a catalogue lead cannot promise or deny benefits."""
from datetime import UTC, date, datetime
from pathlib import Path

import pytest

from app.services.policy.evaluator import evaluate_policy_rule, is_rule_provenance_verified
from app.services.policy.loader import load_policy_corpus
from app.services.policy.rag_explainer import PostRulePolicyRAGExplainer

ROOT = Path(__file__).resolve().parents[3]
RULES = load_policy_corpus(ROOT / "policy_corpus").rules
HELD = [r for r in RULES if r.rule_code not in {"FSSAI_REG_2026", "GST_TRIAGE_CGST", "UDYAM_MICRO_2025"}]
DAY = date(2027, 1, 1)
MARKER = "SYNTHETIC_C3_NEVER_ECHO"


@pytest.mark.parametrize("rule", HELD, ids=lambda r: r.rule_code)
@pytest.mark.parametrize("reviewer", [None, " ", "QA2_PENDING_STEWARD", "Revoked"])
def test_unsigned_or_revoked_metadata_cannot_admit_rule(rule, reviewer):
    pretend = rule.model_copy(update={
        "source_sha256": "1"*64, "reviewed_at": datetime(2026, 12, 31, tzinfo=UTC), "reviewer": reviewer,
    })
    assert not is_rule_provenance_verified(pretend)
    ev = evaluate_policy_rule(pretend, dict.fromkeys(rule.required_facts, -1), as_of=DAY)
    assert not ev.provenance_verified and not ev.fallback_rule_codes and ev.matched_tier is None
    assert ev.outcome in {"unverified_lead", "stale_or_paused"}


@pytest.mark.parametrize("rule", HELD, ids=lambda r: r.rule_code)
@pytest.mark.asyncio
async def test_held_seed_listing_evaluate_and_screen_only_publish_pointer(api_client, monkeypatch, rule):
    from app.api.v1 import policy

    def forbidden(*_):
        pytest.fail("Unadmitted seed clause retrieval")

    monkeypatch.setattr(policy, "get_static_rule_chunks", forbidden)
    assert len(RULES) == 11 and len(HELD) == 8
    listed = (await api_client.get("/v1/policy/rules")).json()
    row = next(row for row in listed if row["rule_code"] == rule.rule_code)
    assert row["guardrail"] != rule.guardrail
    assert not row["provenance_verified"] and row["fallback_rule_codes"] == []
    for value in (False, -1, MARKER, {MARKER: True}):
        facts = dict.fromkeys(rule.required_facts, value)
        ev = (await api_client.post("/v1/policy/evaluate", json={
            "facts": facts, "rule_code": rule.rule_code, "as_of": DAY.isoformat(),
        })).json()["evaluation"]
        assert ev["outcome"] in {"unverified_lead", "stale_or_paused"}
        assert ev["guardrail"] == row["guardrail"] and ev["matched_tier"] is None
        assert ev["fallback_rule_codes"] == [] and not ev["provenance_verified"]
        assert MARKER not in str(ev) and "₹" not in str(ev)
        assert ev["source_url"] == str(rule.source_url)

    # Use actual domain packs, never force a scheme into a user journey where it isn't routed.
    from app.services.domain_registry import get_domain_pack
    categories = ["food", "tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"]
    category = next((k for k in categories if rule.rule_code in get_domain_pack(k).compliance_rule_ids), None)
    if category:
        resp = await api_client.post("/v1/policy/screen-all", json={
            "business_category": category, "facts": {}, "as_of": DAY.isoformat(), "language_code": "hi",
        })
        assert resp.status_code == 200
        item = next(x for x in resp.json()["items"] if x["evaluation"]["rule_code"] == rule.rule_code)
        assert item["citations"] == [f"{rule.document_id} ({rule.source_url})"]
        assert not item["evaluation"]["fallback_rule_codes"] and rule.clause not in str(item)
        assert rule.guardrail not in str(item)
    # Defense in depth: another caller inadvertently supplying raw chunks still cannot leak them.
    ev = evaluate_policy_rule(rule, {}, as_of=DAY)
    cited = await PostRulePolicyRAGExplainer().explain(ev, retrieved_chunks=[MARKER])
    assert MARKER not in cited.model_dump_json()


@pytest.mark.parametrize("status", ["withdrawn", "deletion_requested"])
def test_local_privacy_stop_is_not_a_law_opinion_or_a_purpose_echo(status):
    rule = next(r for r in RULES if r.rule_code == "DPDP_ACT_RULES_2025")
    ev = evaluate_policy_rule(rule, {"consent_status": status, "consent_purpose": MARKER}, as_of=DAY)
    assert ev.outcome == "not_applicable" and ev.matched_tier == f"Processing Blocked ({status})"
    assert not ev.provenance_verified and MARKER not in ev.model_dump_json()


@pytest.mark.parametrize("mutation", [{"status":"paused"}, {"status":"superseded"},
                                       {"effective_to":date(2026,12,31)}, {"effective_from":date(2027,1,2)}])
def test_lapsed_rule_never_advertises_another_credit_product(mutation):
    rule = next(r for r in RULES if r.rule_code == "PM_VISHWAKARMA_2023").model_copy(update=mutation)
    out = evaluate_policy_rule(rule, {}, as_of=DAY, business_category="retail_vending")
    assert out.outcome == "stale_or_paused" and not out.fallback_rule_codes and out.matched_tier is None
    assert "Our information" in out.reason_en


@pytest.mark.asyncio
@pytest.mark.parametrize("fact", [{}, {"business_category": None}, {"business_category": MARKER},
                                  {"business_category": {MARKER: True}}, {"business_category": []}])
async def test_unconfirmed_activity_cannot_default_to_food_deny_or_echo(api_client, fact):
    for code in ("FSSAI_REG_2026", "GST_TRIAGE_CGST", "UDYAM_MICRO_2025"):
        reply = await api_client.post("/v1/policy/evaluate", json={
            "facts": fact, "rule_code": code, "as_of": DAY.isoformat(),
        })
        assert reply.status_code == 200 and MARKER not in reply.text
        ev = reply.json()["evaluation"]
        assert ev["outcome"] == "missing_facts" and ev["missing_facts"] == ["business_category"]
        assert not ev["fallback_rule_codes"] and not ev["provenance_verified"]
        reply = await api_client.post("/v1/policy/evaluate", json={
            "facts": fact, "rule_code": code, "as_of": "2000-01-01",
        })
        assert reply.status_code == 200 and reply.json()["evaluation"]["outcome"] == "stale_or_paused"
        assert MARKER not in reply.text
    screen = await api_client.post("/v1/policy/screen-all", json={"facts": fact})
    assert screen.status_code == 422 and MARKER not in screen.text


@pytest.mark.asyncio
async def test_conflicting_categories_are_unconfirmed_and_nonfood_routing_is_not_legal_exemption(api_client):
    reply = await api_client.post("/v1/policy/screen-all", json={
        "business_category": "food", "facts": {"business_category": "tailoring"},
    })
    assert reply.status_code == 422
    reply = await api_client.post("/v1/policy/evaluate", json={
        "business_category": "tailoring", "rule_code": "FSSAI_REG_2026",
    })
    assert reply.status_code == 200
    ev = reply.json()["evaluation"]
    assert ev["outcome"] == "not_applicable" and "not a legal exemption" in ev["reason_en"]
    assert not ev["provenance_verified"] and not ev["fallback_rule_codes"]


def _signed_test_rule():
    baseline = next(r for r in RULES if r.rule_code == "PM_VISHWAKARMA_2023")
    return baseline.model_copy(update={
        "source_sha256":"a"*64, "reviewer":"Synthetic content reviewer",
        "retrieved_at":datetime(2025,1,1,tzinfo=UTC), "reviewed_at":datetime(2025,1,2,tzinfo=UTC),
    })


@pytest.mark.parametrize("change", [
    {"reviewer": "N/A"}, {"reviewer": "n.a."}, {"reviewer": "TBD"}, {"reviewer": None},
    {"reviewer": "not applicable"}, {"reviewer": "no reviewer"}, {"reviewer": "—"},
    {"reviewed_at": datetime(2099,1,1,tzinfo=UTC)}, {"reviewed_at": datetime(2025,1,2)},
    {"retrieved_at": datetime(2025,1,1)}, {"reviewed_at": datetime(2024,12,31,tzinfo=UTC)},
])
def test_nominal_or_impossible_witness_is_not_eligibility_authority(change):
    rule = _signed_test_rule().model_copy(update=change)
    assert not is_rule_provenance_verified(rule, as_of=date(2099,12,31))
    ev = evaluate_policy_rule(rule, {"trade_category": "tailor", "applicant_age_years": 35},
                              business_category="tailoring", as_of=date(2099,12,31))
    assert not ev.provenance_verified and ev.outcome != "applicable" and ev.matched_tier is None


def test_actual_synthetic_review_is_recognized_only_after_its_india_local_day():
    rule = _signed_test_rule().model_copy(update={"reviewed_at": datetime(2025,1,2,19,tzinfo=UTC)})
    assert not is_rule_provenance_verified(rule, as_of=date(2025,1,2))
    assert is_rule_provenance_verified(rule, as_of=date(2025,1,3))
    ev = evaluate_policy_rule(rule, {"trade_category":"tailor", "applicant_age_years":35},
                              business_category="tailoring", as_of=date(2025,1,3))
    assert ev.provenance_verified and ev.outcome == "applicable"


@pytest.mark.asyncio
@pytest.mark.parametrize("raw,normal", [("  wItHdRaWn  ","withdrawn"),
                                        (" DeLeTiOn_ReQuEsTeD ","deletion_requested")])
@pytest.mark.parametrize("day", ["2000-01-01", "2027-01-01"])
async def test_actual_route_local_stop_survives_effective_window_and_input_case(api_client, raw, normal, day):
    reply = await api_client.post("/v1/policy/evaluate", json={
        "rule_code":"DPDP_ACT_RULES_2025", "as_of":day, "facts":{"consent_status":raw, "consent_purpose":MARKER},
    })
    assert reply.status_code == 200 and MARKER not in reply.text
    ev = reply.json()["evaluation"]
    assert ev["outcome"] == "not_applicable" and ev["matched_tier"] == f"Processing Blocked ({normal})"
    assert not ev["missing_facts"] and not ev["fallback_rule_codes"]
    assert not ev["provenance_verified"] and "does not confirm" in ev["guardrail"]


@pytest.mark.parametrize("changes", [{"status":"paused"}, {"status":"superseded"},
                                     {"effective_to":date(2026,12,31)}, {"effective_from":date(2027,1,2)}])
def test_local_privacy_stop_not_displaced_by_even_historically_reviewed_seed(changes):
    raw = next(r for r in RULES if r.rule_code=="DPDP_ACT_RULES_2025")
    reviewed = raw.model_copy(update={**changes, "source_sha256":"b"*64, "reviewer":"Synthetic reviewer",
                                      "reviewed_at":datetime(2026,12,30,tzinfo=UTC)})
    ev = evaluate_policy_rule(reviewed, {"consent_status":" withdrawn ", "consent_purpose":MARKER}, as_of=DAY)
    assert ev.outcome == "not_applicable" and ev.matched_tier == "Processing Blocked (withdrawn)"
    assert ev.provenance_verified and MARKER not in ev.model_dump_json()
    assert "Local stop only" in ev.provenance_note
