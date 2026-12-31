"""Central Udyam and retail source pointers must not become authority."""
import asyncio
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.api.v1 import policy
from app.services.cofounder import orchestrator
from app.services.domain_registry.loader import load_all_domain_packs
from app.services.pilot import scoring
from app.services.policy import evaluator, loader

DAY = date(2026, 12, 31)
ROOT = Path(__file__).resolve().parents[3]


def raw_seed():
    import json
    rows = json.loads((ROOT / "policy_corpus/rules_seed.json").read_text())["rules"]
    return loader.AuditableRuleSeed.model_validate(next(r for r in rows if r["rule_code"] == "UDYAM_MICRO_2025"))


@pytest.mark.parametrize("category", ["food", "retail_vending"])
@pytest.mark.parametrize("facts", [
    {"plant_machinery_investment_inr": "0", "annual_turnover_inr": "0"},
    {"plant_machinery_investment_inr": "25000000", "annual_turnover_inr": "100000000"},
    {"plant_machinery_investment_inr": "25000000.01", "annual_turnover_inr": "100000000.01"},
])
@pytest.mark.parametrize("populated", [False, True])
def test_udyam_held_on_both_sides_even_with_unadmitted_hash(category, facts, populated):
    seed = raw_seed()
    if populated:
        seed = seed.model_copy(update={"source_sha256":"a"*64, "reviewed_at":datetime(2026,1,1,tzinfo=UTC), "reviewer":"QA2_PENDING_STEWARD"})
    ev = evaluator.evaluate_policy_rule(seed, facts, business_category=category, as_of=DAY)
    assert ev.outcome == "unverified_lead" and ev.matched_tier is None
    assert not ev.provenance_verified and not ev.fallback_rule_codes
    assert ev.guardrail == evaluator.UDYAM_UNVERIFIED_GUARDRAILS["guardrail"]
    for token in ("₹2.5", "₹10", "Qualifies", "Optional", "Free Online", "No Renewal"):
        assert token not in ev.model_dump_json()
    assert ev.source_url == "https://udyamregistration.gov.in/"


@pytest.mark.parametrize("bad", [None, "", "bad", "NaN", "Infinity", "-1", True, [], {}])
@pytest.mark.parametrize("key", ["annual_turnover_inr", "plant_machinery_investment_inr"])
def test_invalid_numeric_holds_without_exception_or_negative_classification(bad, key):
    facts = {"annual_turnover_inr":"500", "plant_machinery_investment_inr":"5"}
    facts[key] = bad
    ev = evaluator.evaluate_policy_rule(raw_seed(), facts, as_of=DAY, business_category="food")
    assert ev.outcome == "missing_facts" and key in ev.missing_facts
    assert ev.matched_tier is None and not ev.provenance_verified
    assert ev.guardrail == evaluator.UDYAM_UNVERIFIED_GUARDRAILS["guardrail"]


@pytest.mark.parametrize("changes", [{"status":"paused"}, {"status":"superseded"}, {"effective_to":date(2026,12,30)}, {"effective_from":date(2027,1,1)}])
def test_withdrawn_or_outside_effective_window_stays_held(changes):
    seed = raw_seed().model_copy(update=changes)
    ev = evaluator.evaluate_policy_rule(seed, {}, as_of=DAY, business_category="retail_vending")
    assert ev.outcome == "stale_or_paused" and ev.matched_tier is None and not ev.fallback_rule_codes
    assert ev.guardrail == evaluator.UDYAM_UNVERIFIED_GUARDRAILS["guardrail"]


def test_udyam_listing_and_cofounder_next_step_are_neutral(monkeypatch):
    monkeypatch.setattr(policy, "load_policy_corpus", lambda: SimpleNamespace(rules=[raw_seed()]))
    row = asyncio.run(policy.list_policy_rules("retail_vending"))[0]
    assert not row.provenance_verified and not row.fallback_rule_codes
    assert row.guardrail == evaluator.UDYAM_UNVERIFIED_GUARDRAILS["guardrail"]
    for outcome in ("unverified_lead", "missing_facts", "stale_or_paused", "not_applicable"):
        for locale in ("en", "te", "hi"):
            msg = orchestrator._scheme_next_step("UDYAM_MICRO_2025", outcome, locale)
            assert "PMMY" not in msg and "MUDRA" not in msg and "free online registration" not in msg.lower()


def test_retail_opportunity_api_producer_no_unadmitted_entitlements(monkeypatch):
    pack = load_all_domain_packs(packs_dir=ROOT / "domain_packs", validate_policy_refs=False)["retail_vending"]
    monkeypatch.setattr(scoring, "get_domain_pack", lambda _: pack)
    rows = scoring.generate_domain_options(business_category="retail_vending", daily_hours_available=Decimal("4"), business_limit_inr=Decimal("3000"))
    assert len(rows) == 3
    for row in rows:
        text = " ".join((row.compliance_note_en, row.compliance_note_te,row.compliance_note_hi))
        for legacy in ("₹10k", "₹20k", "₹50k", "₹40L", "₹40 లక్షలు", "Eligible for", "free online"):
            assert legacy not in text
        assert row.compliance_note_hi != row.compliance_note_en


def test_registered_udyam_routes_never_fetch_or_cite_stale_clause(monkeypatch):
    import httpx
    from fastapi import FastAPI

    from app.services.gateways.arena import ModelSelection

    seed = raw_seed()
    monkeypatch.setattr(policy, "load_policy_corpus", lambda: SimpleNamespace(rules=[seed]))
    monkeypatch.setattr(policy, "get_domain_pack", lambda category: SimpleNamespace(
        business_category=category, compliance_rule_ids=[seed.rule_code]))
    def forbidden(_):
        raise AssertionError("Held Udyam must not retrieve stale authority clauses")
    monkeypatch.setattr(policy, "get_static_rule_chunks", forbidden)
    monkeypatch.setattr(policy, "record_pipeline_trace", lambda **_: None)
    app = FastAPI()
    app.include_router(policy.router, prefix="/v1")
    app.dependency_overrides[policy.resolve_model_selection] = lambda: ModelSelection()

    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://synthetic.invalid", trust_env=False) as client:
            listing = await client.get("/v1/policy/rules", params={"business_category":"retail_vending"})
            for facts, outcome in (({"annual_turnover_inr":"100000001","plant_machinery_investment_inr":"25000001"},"unverified_lead"),
                                   ({"annual_turnover_inr":"NaN","plant_machinery_investment_inr":"1"},"missing_facts")):
                common = {"facts":facts,"business_category":"retail_vending","as_of":DAY.isoformat()}
                ev = await client.post("/v1/policy/evaluate", json={**common,"rule_code":seed.rule_code})
                screened = await client.post("/v1/policy/screen-all", json={**common,"language_code":"en"})
                assert listing.status_code == ev.status_code == screened.status_code == 200
                item = screened.json()["items"][0]
                assert ev.json()["evaluation"]["outcome"] == item["evaluation"]["outcome"] == outcome
                assert item["evaluation"]["matched_tier"] is None and not item["evaluation"]["provenance_verified"]
                assert item["citations"] == [f"{seed.document_id} ({seed.source_url})"]
                assert "₹2.5" not in screened.text and "Qualifies" not in screened.text
            for raw in ("SYNTHETIC_UNKNOWN_REGION", {"PRIVATE_MARKER":"secret"}, True, 42, None):
                facts = {"business_category":raw,"annual_turnover_inr":"1","plant_machinery_investment_inr":"1"}
                ev = await client.post("/v1/policy/evaluate", json={"facts":facts,"as_of":DAY.isoformat(),"rule_code":seed.rule_code})
                assert ev.status_code == 200
                result = ev.json()["evaluation"]
                assert result["outcome"] == "missing_facts" and result["missing_facts"] == ["business_category"]
                assert result["matched_tier"] is None and not result["provenance_verified"]
                assert "SYNTHETIC_UNKNOWN_REGION" not in ev.text and "PRIVATE_MARKER" not in ev.text
    asyncio.run(run())


def test_pending_unknown_category_cannot_mask_expired_or_paused_authority():
    for changes in ({"status":"paused"},{"status":"superseded"},{"effective_to":date(2026,1,1)},{"effective_from":date(2027,1,1)}):
        ev = evaluator.evaluate_policy_rule(raw_seed().model_copy(update=changes), {"business_category":{"marker":"unknown"}}, as_of=DAY)
        assert ev.outcome == "stale_or_paused" and ev.matched_tier is None and not ev.provenance_verified
        assert "marker" not in ev.model_dump_json()


@pytest.mark.parametrize("reviewer", [None,"", " ", "RIGHTS_HOLD", "QA2_PENDING_STEWARD", "UNVERIFIED", "Withdrawn", "REVOKED", "not verified"])
def test_reviewer_hold_metadata_cannot_admit_udyam(reviewer):
    seed = raw_seed().model_copy(update={"source_sha256":"a"*64,"reviewed_at":datetime(2026, 4, 1, tzinfo=UTC),"reviewer":reviewer})
    assert not evaluator.is_rule_provenance_verified(seed)
    ev = evaluator.evaluate_policy_rule(seed, {"annual_turnover_inr":"1","plant_machinery_investment_inr":"1"}, as_of=DAY, business_category="food")
    assert ev.outcome == "unverified_lead" and ev.matched_tier is None and not ev.provenance_verified
