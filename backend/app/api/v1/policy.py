"""Auditable effective-dated policy engine & post-rule pgvector RAG explainer (F02/F05/A21)."""

import time
from datetime import date, datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status

from app.api.v1.context import get_reviewed_profile_basis
from app.core.exceptions import SahayakError
from app.core.rate_limit import rate_limit_dependency
from app.core.reviewed_transport import DISPLAY_DAY_HEADER
from app.core.security import get_current_founder_id
from app.core.trace_store import record_pipeline_trace
from app.schemas.domain import (
    PolicyEvaluateRequest,
    PolicyEvaluateResponse,
    PolicyRuleSummary,
    PolicyScreenAllRequest,
    PolicyScreenAllResponse,
    PolicyScreenedItem,
)
from app.services.blueprint.scoped_decision_advice import scoped_decision_advice
from app.services.domain_registry import get_domain_pack
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.knowledge.reviewed_desk_evidence import ReleaseStatus, load_desk_evidence
from app.services.knowledge.reviewed_work_catalogue import AreaKey, Catalogue, load_catalogue
from app.services.policy.authority_gate import (
    AuthorityAdmissionRequest,
    AuthorityAdmissionResponse,
    ChannelClaimCheckRequest,
    ChannelClaimCheckResponse,
    admit_competing_claims,
    evaluate_channel_claims,
)
from app.services.policy.evaluator import (
    FSSAI_UNVERIFIED_GUARDRAILS,
    GST_UNVERIFIED_GUARDRAILS,
    UDYAM_UNVERIFIED_GUARDRAILS,
    evaluate_policy_rule,
    get_rules_for_category,
    is_rule_provenance_verified,
    rule_uses_unverified_guardrails,
)
from app.services.policy.loader import load_policy_corpus
from app.services.policy.rag_explainer import (
    PostRulePolicyRAGExplainer,
    get_static_rule_chunks,
)
from app.services.policy.reviewed_desk_preview import (
    CatalogueActivityName,
    CatalogueAreaName,
    CatalogueDeskRequest,
    CatalogueDeskResponse,
    DeskCatalogueOptions,
    DeskSnapshot,
    Language,
    ReviewedDeskRequest,
    ReviewedDeskResponse,
    desk_snapshot,
    preview_desk,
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
            guardrail=(
                FSSAI_UNVERIFIED_GUARDRAILS["guardrail"]
                if rule.rule_code == "FSSAI_REG_2026" and rule_uses_unverified_guardrails(rule)
                else GST_UNVERIFIED_GUARDRAILS["guardrail"]
                if rule.rule_code == "GST_TRIAGE_CGST" and rule_uses_unverified_guardrails(rule)
                else UDYAM_UNVERIFIED_GUARDRAILS["guardrail"]
                if rule.rule_code == "UDYAM_MICRO_2025" and rule_uses_unverified_guardrails(rule)
                else rule.guardrail
            ),
            fallback_rule_codes=(
                [] if rule_uses_unverified_guardrails(rule) else rule.fallback_rule_codes
            ),
            provenance_verified=is_rule_provenance_verified(rule),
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
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> PolicyScreenAllResponse:
    _ = accept_language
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
        # Zero external embedding calls on routine turnover changes: use cached rule chunks
        # Retain the source pointer, not obsolete static assertions for a
        # held, incomplete or out-of-category FSSAI, GST or Udyam classification.
        retrieved_chunks = ([] if code in ("FSSAI_REG_2026", "GST_TRIAGE_CGST", "UDYAM_MICRO_2025") and evaluation.outcome != "applicable"
                            else get_static_rule_chunks(code))
        cited = await explainer.explain(evaluation, retrieved_chunks=retrieved_chunks)
        if code == "PMEGP_KVIC_STATUS" and evaluation.outcome == "stale_or_paused":
            pmegp_paused_alert = True
        items.append(
            PolicyScreenedItem(
                evaluation=evaluation,
                cited_explanation_te=cited.explanation_te,
                cited_explanation_en=cited.explanation_en,
                cited_explanation_hi=cited.explanation_hi,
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


async def _require_reviewed_desk_profile(payload: ReviewedDeskRequest, founder_id: UUID) -> None:
    # The existing owner-scoped, read-only query also refuses ambiguous or unwitnessed profiles.
    # Never derive work location or exact activity from its category, label or household data.
    current = await get_reviewed_profile_basis(founder_id)
    if current.profile_basis != payload.expected_profile:
        raise SahayakError(code="DESK_PROFILE_REVIEW_REQUIRED", status_code=409,
            message_en="Your business profile changed. Review it before checking the desk again.",
            message_hi="कारोबार की जानकारी बदल गई है। काउंटर फिर से जाँचने से पहले उसे देख लें।",
            message_te="మీ వ్యాపార వివరాలు మారాయి. కౌంటర్ గురించి మళ్లీ చూసే ముందు వాటిని చూసుకోండి.")


@router.post("/work-area/desk-preview", response_model=ReviewedDeskResponse,
             summary="Compare reviewed evidence for the desk associated with a founder-selected work area")
async def work_area_desk_preview(
    payload: ReviewedDeskRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    snapshot: Annotated[DeskSnapshot, Depends(desk_snapshot)],
) -> ReviewedDeskResponse:
    await _require_reviewed_desk_profile(payload, founder_id)
    return preview_desk(payload, snapshot)


def desk_display_day() -> date:
    """Current civil day for the India pilot, never the caller's requested business day."""
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


def _mark_desk_read(response: Response, display_on: date) -> None:
    response.headers["Cache-Control"] = "private, no-store"
    response.headers[DISPLAY_DAY_HEADER] = display_on.isoformat()


@router.get("/work-area/catalogue", response_model=DeskCatalogueOptions,
            summary="List reviewed public vocabulary for the selected date and language")
async def work_catalogue_options(
    as_of: Annotated[str, Query(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")],
    language: Language,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    catalogue: Annotated[Catalogue, Depends(load_catalogue)],
    display_on: Annotated[date, Depends(desk_display_day)],
    response: Response,
) -> DeskCatalogueOptions:
    # Authentication only. No founder profile, ledger or desk evidence lookup for public names.
    try:
        day = date.fromisoformat(as_of)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Choose a valid calendar date.") from exc
    _mark_desk_read(response, display_on)
    options = catalogue.options(day, language, display_on=display_on)
    state = options.status.value
    if state != "ready" or not options.areas or not options.activities:
        return DeskCatalogueOptions(status="incomplete" if state == "ready" else state, as_of=day, language=language,
                                    release_revision=None, areas=(), activities=())
    return DeskCatalogueOptions(status="ready", as_of=day, language=language, release_revision=options.release_revision,
        areas=tuple(CatalogueAreaName(state_key=r.key.state_key, civil_area_key=r.key.civil_area_key,
                    state_label=r.state_label, civil_area_label=r.civil_area_label) for r in options.areas),
        activities=tuple(CatalogueActivityName(key=a.key,label=a.label) for a in options.activities))


@router.post("/work-area/catalogue/desk-preview", response_model=CatalogueDeskResponse,
             summary="Check one reviewed desk field for an explicitly selected current catalogue revision")
async def catalogue_work_area_desk(
    body: CatalogueDeskRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    catalogue: Annotated[Catalogue, Depends(load_catalogue)],
    display_on: Annotated[date, Depends(desk_display_day)],
    response: Response,
) -> CatalogueDeskResponse:
    _mark_desk_read(response, display_on)
    ref, req = body.catalogue, body.request
    selected = (catalogue.select(ref.release_revision, AreaKey(req.work_area.state_key, req.work_area.civil_area_key),
                req.activity_key, as_of=ref.as_of, locale=ref.language, display_on=display_on)
                if req.founder_confirmed_scope and req.work_area is not None and req.activity_key is not None
                and req.as_of == ref.as_of and req.language == ref.language else None)
    if selected is None:
        raise SahayakError(code="WORK_CATALOGUE_REVIEW_REQUIRED", status_code=409,
            message_en="Reload the public names for this date, or use the paper question.",
            message_hi="इस तारीख के सार्वजनिक नाम फिर से देखें या कागज़ वाला सवाल इस्तेमाल करें।",
            message_te="ఈ తేదీకి ప్రజలకు అందుబాటులో ఉన్న పేర్లను మళ్లీ చూడండి లేదా కాగితంపై ప్రశ్న రాసుకోండి.")
    # Gate the fixed source read behind BOTH the exact dated catalogue selection and
    # current owner/profile review. A public name never implies desk evidence.
    await _require_reviewed_desk_profile(req, founder_id)
    release = load_desk_evidence(as_of=ref.as_of, display_on=display_on)
    snapshot = (DeskSnapshot(release.revision, release.registry, release.claims, release.displayable)
                if release.status is ReleaseStatus.READY else DeskSnapshot(release.revision, (), ()))
    result = preview_desk(req, snapshot)
    result = scoped_decision_advice(req, ref, snapshot, result)
    return CatalogueDeskResponse(catalogue=ref,
        work_area=CatalogueAreaName(state_key=selected.area.key.state_key, civil_area_key=selected.area.key.civil_area_key,
            state_label=selected.area.state_label, civil_area_label=selected.area.civil_area_label),
        activity=CatalogueActivityName(key=selected.activity.key,label=selected.activity.label),desk=result)


@router.post(
    "/authority-admit",
    response_model=AuthorityAdmissionResponse,
    summary="Resolve competing governing/advisory claims; HOLD on unresolved equal-authority conflicts (EVID-04)",
)
async def check_authority_admission(
    payload: AuthorityAdmissionRequest,
    response: Response,
) -> AuthorityAdmissionResponse:
    response.headers["Cache-Control"] = "no-store"
    return admit_competing_claims(payload)


@router.post(
    "/channel-claims",
    response_model=ChannelClaimCheckResponse,
    summary="Evaluate buyer delivery vs merchant onboarding strictly independently (EVID-08)",
)
async def check_channel_claims(
    payload: ChannelClaimCheckRequest,
    response: Response,
) -> ChannelClaimCheckResponse:
    response.headers["Cache-Control"] = "no-store"
    return evaluate_channel_claims(payload)
