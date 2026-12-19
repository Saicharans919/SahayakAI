"""Auditable effective-dated policy engine & post-rule pgvector RAG explainer (F02/F05/A21)."""

import time
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.database import get_session_factory
from app.core.rate_limit import rate_limit_dependency
from app.core.trace_store import record_pipeline_trace
from app.schemas.domain import (
    PolicyEvaluateRequest,
    PolicyEvaluateResponse,
    PolicyRuleSummary,
    PolicyScreenAllRequest,
    PolicyScreenAllResponse,
    PolicyScreenedItem,
)
from app.services.domain_registry import get_domain_pack
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.policy.evaluator import evaluate_policy_rule, get_rules_for_category
from app.services.policy.loader import load_policy_corpus
from app.services.policy.rag_explainer import (
    PostRulePolicyRAGExplainer,
    retrieve_grounded_chunks,
)

router = APIRouter(prefix="/policy", tags=["policy"])


@router.get(
    "/rules",
    response_model=list[PolicyRuleSummary],
    summary="List auditable policy & legal seed rules (optionally filtered by business_category)",
)
async def list_policy_rules(
    business_category: str | None = Query(default=None),
) -> list[PolicyRuleSummary]:
    corpus = load_policy_corpus()
    rules = (
        get_rules_for_category(corpus.rules, business_category)
        if business_category
        else corpus.rules
    )
    return [
        PolicyRuleSummary(
            rule_code=rule.rule_code,
            scheme_name=rule.scheme_name,
            authority=rule.authority,
            document_id=rule.document_id,
            source_url=str(rule.source_url),
            effective_from=rule.effective_from,
            retrieved_at=rule.retrieved_at,
            status=rule.status,
            applicable_categories=rule.applicable_categories,
            guardrail=rule.guardrail,
            fallback_rule_codes=rule.fallback_rule_codes,
        )
        for rule in rules
    ]


@router.post(
    "/evaluate",
    response_model=PolicyEvaluateResponse,
    summary="Deterministically evaluate a policy rule strictly before RAG",
)
async def evaluate_rule(payload: PolicyEvaluateRequest) -> PolicyEvaluateResponse:
    corpus = load_policy_corpus()
    matched = next((r for r in corpus.rules if r.rule_code == payload.rule_code), None)
    if matched is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown policy rule_code '{payload.rule_code}'.",
        )
    result = evaluate_policy_rule(
        matched,
        payload.facts,
        as_of=payload.as_of,
        business_category=payload.business_category,
    )
    return PolicyEvaluateResponse(evaluation=result)


@router.post(
    "/screen-all",
    dependencies=[Depends(rate_limit_dependency("policy.screen_all", max_requests=60))],
    response_model=PolicyScreenAllResponse,
    summary="Screen domain-routed schemes strictly BEFORE post-rule RAG (F05, A21)",
)
async def screen_all_schemes(
    payload: PolicyScreenAllRequest,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
) -> PolicyScreenAllResponse:
    t0 = time.perf_counter()
    category = payload.business_category or str(payload.facts.get("business_category") or "food")
    pack = get_domain_pack(category)

    corpus = load_policy_corpus()
    explainer = PostRulePolicyRAGExplainer()
    eval_date = payload.as_of or max(date.today(), date(2026, 4, 1))

    rule_map = {r.rule_code: r for r in corpus.rules}
    items: list[PolicyScreenedItem] = []
    pmegp_paused_alert = False

    for code in pack.compliance_rule_ids:
        rule = rule_map.get(code)
        if rule is None:
            continue
        evaluation = evaluate_policy_rule(
            rule,
            payload.facts,
            as_of=eval_date,
            business_category=pack.business_category,
        )
        retrieved_chunks: list[str] = []
        try:
            async with get_session_factory()() as rag_session:
                retrieved_chunks = await retrieve_grounded_chunks(
                    rag_session,
                    rule_code=code,
                    query_text=f"{pack.business_category} {rule.scheme_name}",
                )
        except Exception:
            # Offline/no-DB tests degrade cleanly to static document_id citation
            retrieved_chunks = []
        cited = await explainer.explain(evaluation, retrieved_chunks=retrieved_chunks)
        if code == "PMEGP_KVIC_STATUS" and evaluation.outcome == "stale_or_paused":
            pmegp_paused_alert = True
        items.append(
            PolicyScreenedItem(
                evaluation=evaluation,
                cited_explanation_te=cited.explanation_te,
                cited_explanation_en=cited.explanation_en,
                citations=cited.citations,
            )
        )

    record_pipeline_trace(
        stage="policy.screen_all",
        business_category=pack.business_category,
        asr_model=models.asr_model,
        llm_model=models.llm_model,
        tts_model=models.tts_model,
        vlm_model=models.vlm_model,
        latency_ms=int((time.perf_counter() - t0) * 1000),
        payload={
            "evaluated_rules": [i.evaluation.rule_code for i in items],
            "outcomes": {i.evaluation.rule_code: i.evaluation.outcome for i in items},
        },
    )

    return PolicyScreenAllResponse(
        business_category=pack.business_category,
        evaluated_as_of=eval_date,
        pmegp_paused_alert=pmegp_paused_alert,
        items=items,
    )
