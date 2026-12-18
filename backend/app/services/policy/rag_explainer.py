"""Post-rule pgvector RAG explainer interface.

ARCHITECTURAL RULE: This service ONLY accepts an already-computed `PolicyEvaluationResult`
from the deterministic rule engine. It can never decide or override eligibility.
"""

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.support import PolicyChunk, SchemeRule
from app.prompts.loader import render_prompt
from app.services.gateways.factory import get_embedding_adapter
from app.services.gateways.interfaces import EmbeddingAdapter
from app.services.policy.evaluator import PolicyEvaluationResult


class CitedExplanation(BaseModel):
    rule_code: str
    deterministic_outcome: str
    explanation_te: str
    explanation_en: str
    citations: list[str] = Field(default_factory=list)


async def retrieve_grounded_chunks(
    session: AsyncSession,
    *,
    rule_code: str,
    query_text: str,
    embedding_adapter: EmbeddingAdapter | None = None,
    limit: int = 2,
) -> list[str]:
    """Retrieve pgvector chunks strictly scoped to an already-evaluated rule_code."""
    embedder = embedding_adapter or get_embedding_adapter()
    emb = await embedder.embed(query_text)
    stmt = (
        select(PolicyChunk.content_en, PolicyChunk.citation_ref)
        .join(SchemeRule, PolicyChunk.rule_id == SchemeRule.id)
        .where(SchemeRule.rule_code == rule_code)
        .where(PolicyChunk.embedding.is_not(None))
        .order_by(PolicyChunk.embedding.cosine_distance(emb.vector))
        .limit(limit)
    )
    rows = (await session.execute(stmt)).all()
    return [f"{row.citation_ref}: {row.content_en}" for row in rows]


class PostRulePolicyRAGExplainer:
    """Retrieves verified primary-source chunks strictly after rule evaluation."""

    async def explain(
        self,
        evaluation: PolicyEvaluationResult,
        *,
        retrieved_chunks: list[str] | None = None,
    ) -> CitedExplanation:
        citations = [f"{evaluation.document_id} ({evaluation.source_url})"]
        if retrieved_chunks:
            citations.extend(retrieved_chunks[:3])
        _, exp_te = render_prompt(
            "policy_explainer",
            "cited_te",
            reason_te=evaluation.reason_te,
            guardrail=evaluation.guardrail,
        )
        _, exp_en = render_prompt(
            "policy_explainer",
            "cited_en",
            reason_en=evaluation.reason_en,
            guardrail=evaluation.guardrail,
        )
        return CitedExplanation(
            rule_code=evaluation.rule_code,
            deterministic_outcome=evaluation.outcome,
            explanation_te=exp_te,
            explanation_en=exp_en,
            citations=citations,
        )
