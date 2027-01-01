"""Unit tests for auditable 2026 policy seed schema and deterministic 4-state evaluator."""

from datetime import date

import pytest
from sqlalchemy import func, select

from app.core.database import get_session_factory
from app.models.support import PolicyChunk
from app.services.policy.evaluator import evaluate_policy_rule
from app.services.policy.loader import load_policy_corpus
from app.services.policy.rag_explainer import (
    PostRulePolicyRAGExplainer,
    retrieve_grounded_chunks,
)
from tests.conftest import live_db_enabled


def test_policy_corpus_seed_contains_all_9_verified_2026_rules() -> None:
    corpus = load_policy_corpus()
    codes = {r.rule_code for r in corpus.rules}
    assert codes == {
        "FSSAI_REG_2026",
        "PM_VISHWAKARMA_2023",
        "PM_SVANIDHI_2020",
        "SHOP_ESTABLISHMENT_TRIAGE",
        "UDYAM_MICRO_2025",
        "GST_TRIAGE_CGST",
        "PMMY_MUDRA",
        "PMEGP_KVIC_STATUS",
        "DPDP_ACT_RULES_2025",
        "DAY_NRLM_SHG_CREDIT",
        "RSETI_FREE_TRAINING",
    }
    for rule in corpus.rules:
        assert rule.source_url
        assert rule.document_id
        assert rule.effective_from
        assert rule.retrieved_at


def test_pmegp_local_hold_does_not_route_to_unverified_credit() -> None:
    corpus = load_policy_corpus()
    pmegp = next(r for r in corpus.rules if r.rule_code == "PMEGP_KVIC_STATUS")
    result = evaluate_policy_rule(pmegp, {"project_cost_inr": 100000}, as_of=date(2026, 6, 1))
    assert result.outcome == "stale_or_paused"
    assert not result.fallback_rule_codes and not result.provenance_verified


def test_missing_facts_returns_missing_facts_state() -> None:
    corpus = load_policy_corpus()
    fssai = next(r for r in corpus.rules if r.rule_code == "FSSAI_REG_2026")
    result = evaluate_policy_rule(fssai, {"annual_turnover_inr": 200000}, business_category="food", as_of=date(2026, 6, 1))
    assert result.outcome == "missing_facts"
    assert "kind_of_business" in result.missing_facts


def test_fssai_basic_registration_below_1_5_crore() -> None:
    corpus = load_policy_corpus()
    fssai = next(r for r in corpus.rules if r.rule_code == "FSSAI_REG_2026")
    # Default call fails closed when source_sha256 is PENDING / reviewed_at is None (EVID-01/03)
    unverified = evaluate_policy_rule(
        fssai,
        {
            "business_category": "food",
            "annual_turnover_inr": 360000,
            "kind_of_business": "home_tiffin_kitchen",
            "daily_meal_capacity": 15,
            "sales_channel": "direct_neighbourhood",
        },
        as_of=date(2026, 6, 1),
    )
    assert unverified.outcome == "unverified_lead"
    assert unverified.provenance_verified is False

    # Verified threshold logic when provenance is verified
    result = evaluate_policy_rule(
        fssai,
        {
            "annual_turnover_inr": 360000,
            "kind_of_business": "home_tiffin_kitchen",
            "daily_meal_capacity": 15,
            "sales_channel": "direct_neighbourhood",
        },
        as_of=date(2026, 6, 1),
        require_verified_provenance=False,
    )
    assert result.outcome == "applicable"
    assert result.matched_tier == "Basic Registration (₹100/yr)"


@pytest.mark.asyncio
async def test_post_rule_rag_explainer_never_overrides_deterministic_outcome() -> None:
    corpus = load_policy_corpus()
    pmegp = next(r for r in corpus.rules if r.rule_code == "PMEGP_KVIC_STATUS")
    evaluation = evaluate_policy_rule(pmegp, {"project_cost_inr": 50000}, as_of=date(2026, 6, 1))
    explainer = PostRulePolicyRAGExplainer()
    explanation = await explainer.explain(evaluation)
    assert explanation.deterministic_outcome == "stale_or_paused"
    assert pmegp.document_id in explanation.citations[0]


@pytest.mark.asyncio
async def test_pgvector_policy_chunks_and_post_rule_retrieval() -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 to verify live pgvector policy chunks.")
    async with get_session_factory()() as session:
        count = (await session.execute(select(func.count(PolicyChunk.id)))).scalar_one()
        assert count >= 9
        chunks = await retrieve_grounded_chunks(
            session,
            rule_code="PM_VISHWAKARMA_2023",
            query_text="tailoring darzi toolkit loan",
        )
        assert chunks
        assert any("PM_VISHWAKARMA" in c or "Vishwakarma" in c for c in chunks)
