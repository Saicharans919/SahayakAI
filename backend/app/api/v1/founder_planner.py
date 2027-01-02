"""Canonical, gated, server-verified Founder Planning Service HTTP API."""

from __future__ import annotations

import json
import re
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from app.core.config import get_settings
from app.core.exceptions import SahayakError
from app.core.guardrails import (
    require_adult_audience,
    require_egress_allowed,
    require_writes_allowed,
)
from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_current_founder_id, hash_session_token
from app.schemas.founder_planner import (
    FounderManagementTransitionRequest,
    FounderManagementTransitionResponse,
    FounderPlannerCaseDetail,
    FounderPlannerEditRequest,
    FounderPlannerResumeRequest,
    FounderPlannerResumeResponse,
    FounderPlannerReviewSaveRequest,
    FounderPlannerReviewSaveResponse,
    FounderPlannerSavedCaseListResponse,
    FounderPlannerStatusResponse,
    FounderPlannerSyntheticSessionStatusResponse,
    PlannerRequest,
    PlannerTurn,
    SyntheticTestSessionCreateRequest,
    is_valid_token,
)
from app.services.cofounder.planner.authority import (
    PlannerAuthorityContext,
    PlannerAuthorityVerifier,
    PostgresPlannerAuthorityVerifier,
)
from app.services.cofounder.planner.budget import (
    PlannerAttemptBudget,
    PostgresPlannerAttemptBudget,
)
from app.services.cofounder.planner.gateway import (
    PinnedGeminiPlannerGateway,
    PlannerGateway,
    PlannerProviderError,
    get_planner_counters,
    validate_pinned_gemini_model,
)
from app.services.cofounder.planner.service import (
    create_synthetic_test_session,
    edit_planner_case,
    get_planner_case_detail,
    get_synthetic_session_status,
    list_saved_planner_cases,
    resume_planner_case_from_venture,
    review_and_save_planner_case,
    revoke_synthetic_test_session,
    run_planner_turn,
    transition_venture_to_management,
)
from app.services.cofounder.planner.store import synthetic_test_session_store
from app.services.gateways.interfaces import strict_founder_json


class _PrivatePlannerRoute(APIRoute):
    """Never echo raw founder utterances or malformed sensitive input in 422 bodies."""

    def get_route_handler(self):
        original = super().get_route_handler()

        async def safe_handle(request: Request):
            try:
                return await original(request)
            except RequestValidationError:
                return JSONResponse(
                    status_code=422,
                    headers={"Cache-Control": "private, no-store"},
                    content={
                        "detail": [
                            {
                                "loc": ["body"],
                                "msg": "Check the submitted planner fields and try again.",
                                "type": "value_error",
                            }
                        ]
                    },
                )

        return safe_handle


router = APIRouter(
    prefix="/cofounder/planner",
    tags=["cofounder-planner"],
    route_class=_PrivatePlannerRoute,
)


async def get_planner_gateway() -> PlannerGateway | None:
    """Dependency-injection seam for tests. Always returns None in normal runtime."""
    return None


async def get_planner_authority_verifier() -> PlannerAuthorityVerifier:
    """Authoritative PostgreSQL verifier (overridable strictly in non-DB unit tests)."""
    return PostgresPlannerAuthorityVerifier()


async def get_planner_budget() -> PlannerAttemptBudget:
    """Durable PostgreSQL bounded attempt budget (overridable strictly in non-DB unit tests)."""
    return PostgresPlannerAttemptBudget()


def _require_planner_enabled() -> None:
    if not get_settings().founder_planner_enabled:
        raise SahayakError(
            code="PLANNER_UNAVAILABLE",
            message_en="The canonical founder planner is not enabled in this environment.",
            message_te="ఈ వాతావరణంలో ప్లానర్ సేవ అందుబాటులో లేదు.",
            message_hi="इस वातावरण में प्लानर सेवा अभी सक्षम नहीं है।",
            status_code=status.HTTP_404_NOT_FOUND,
        )


def _authority_context(request: Request, founder_id: UUID) -> PlannerAuthorityContext:
    raw_epoch = getattr(request.state, "permission_epoch", 1)
    epoch = raw_epoch if isinstance(raw_epoch, int) and raw_epoch >= 1 else 1
    auth_mode = str(getattr(request.state, "auth_mode", "") or "")
    session_id = ""
    session_token_hash: str | None = None
    if auth_mode == "cookie":
        sid = getattr(request.state, "session_id", None)
        session_id = f"cookie:{sid}" if sid else ""
        tok_hash = getattr(request.state, "session_token_hash", None)
        session_token_hash = str(tok_hash) if tok_hash else None
    elif auth_mode == "bearer":
        jti = getattr(request.state, "jwt_jti", None)
        session_id = f"bearer:{jti}" if jti else ""
    if not session_id:
        raise SahayakError(
            code="SESSION_REQUIRED",
            message_en="An identifiable authenticated session is required.",
            message_te="చెల్లుబాటు అయ్యే లాగిన్ సెషన్ అవసరం.",
            message_hi="मान्य लॉगिन सत्र आवश्यक है।",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    return PlannerAuthorityContext(
        founder_id=founder_id,
        session_id=session_id,
        permission_epoch=epoch,
        auth_mode=auth_mode,
        session_token_hash=session_token_hash,
    )


def _require_private_synthetic_environment(app_env: str) -> None:
    if app_env not in ("development", "test"):
        raise SahayakError(
            code="REAL_FOUNDER_DATA_BLOCKED",
            message_en="Synthetic developer-only planner sessions are restricted to development/test.",
            message_te="ఈ పరీక్ష సెషన్లు డెవలప్‌మెంట్ లేదా టెస్ట్ వాతావరణంలో మాత్రమే అందుబాటులో ఉంటాయి.",
            message_hi="ये परीक्षण सत्र केवल डेवलपमेंट या टेस्ट में उपलब्ध हैं।",
            status_code=status.HTTP_403_FORBIDDEN,
        )


def _synthetic_lease_header(
    request: Request, authority: PlannerAuthorityContext, *, required: bool
) -> str | None:
    """Caller can name a current server-issued lease, never confer authority."""
    values = request.headers.getlist("x-sahayak-synthetic-session-id")
    if not values and not required:
        return None
    if len(values) != 1 or re.fullmatch(r"synth-[a-f0-9]{16}", values[0]) is None:
        raise SahayakError(
            code="SYNTHETIC_SESSION_REQUIRED",
            message_en="The current synthetic session ID is required.",
            message_te="ప్రస్తుత పరీక్ష సెషన్ ఐడీ అవసరం.",
            message_hi="मौजूदा परीक्षण सत्र की आईडी ज़रूरी है।",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    current = synthetic_test_session_store.get(
        authority.founder_id, authority.session_id, authority.permission_epoch
    )
    if current is None or current.synthetic_session_id != values[0]:
        raise SahayakError(
            code="SYNTHETIC_SESSION_MISMATCH",
            message_en="This synthetic test session is no longer current.",
            message_te="ఈ పరీక్ష సెషన్ ఇప్పుడు అమల్లో లేదు.",
            message_hi="यह परीक्षण सत्र अब चालू नहीं है।",
            status_code=status.HTTP_409_CONFLICT,
        )
    return values[0]


def _validate_case_id(case_id: str) -> str:
    if not is_valid_token(case_id):
        raise SahayakError(
            code="PLANNER_CASE_NOT_FOUND",
            message_en="Planner case not found.",
            message_te="ప్లానర్ కేసు కనుగొనబడలేదు.",
            message_hi="प्लानर केस नहीं मिला।",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return case_id


@router.get(
    "/status",
    response_model=FounderPlannerStatusResponse,
    summary="Inspect founder planner activation gates, pinned model ID, and sanitized call counts",
)
async def get_founder_planner_status(
    response: Response,
) -> FounderPlannerStatusResponse:
    cfg = get_settings()
    counters = get_planner_counters()
    response.headers["Cache-Control"] = "no-store"
    return FounderPlannerStatusResponse(
        planner_enabled=cfg.founder_planner_enabled,
        live_model_enabled=cfg.founder_planner_live_model_enabled,
        pinned_model=cfg.founder_planner_pinned_model,
        real_founder_data_allowed=cfg.founder_planner_allow_real_founder_data,
        emergency_stop_egress=cfg.emergency_stop_egress,
        emergency_stop_writes=cfg.emergency_stop_writes,
        real_calls_observed=counters["real_calls"],
        mock_calls_observed=counters["mock_calls"],
        failed_calls_observed=counters["failed_calls"],
    )


@router.post(
    "/synthetic-session",
    status_code=status.HTTP_201_CREATED,
    response_model=FounderPlannerSyntheticSessionStatusResponse,
    summary="Open a server-bound synthetic multi-turn test session (explicit scenario, expiry & durable attempt cap)",
)
async def post_founder_planner_synthetic_session(
    payload: SyntheticTestSessionCreateRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    injected_gateway: Annotated[PlannerGateway | None, Depends(get_planner_gateway)],
    authority_verifier: Annotated[PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)],
    budget: Annotated[PlannerAttemptBudget, Depends(get_planner_budget)],
) -> FounderPlannerSyntheticSessionStatusResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    require_egress_allowed(request, purpose="founder_planner_turn")
    response.headers["Cache-Control"] = "private, no-store"
    cfg = get_settings()
    authority = _authority_context(request, founder_id)
    return await create_synthetic_test_session(
        payload=payload,
        authority=authority,
        authority_verifier=authority_verifier,
        budget=budget,
        pinned_model=cfg.founder_planner_pinned_model,
        live_model_enabled=cfg.founder_planner_live_model_enabled,
        real_founder_data_allowed=cfg.founder_planner_allow_real_founder_data,
        emergency_stop_egress=cfg.emergency_stop_egress,
        app_env=cfg.app_env,
        has_injected_gateway=(injected_gateway is not None),
        max_attempts_per_case=cfg.founder_planner_max_attempts_per_case,
    )


@router.delete(
    "/synthetic-session",
    openapi_extra={
        "parameters": [
            {
                "name": "X-Sahayak-Synthetic-Session-Id",
                "in": "header",
                "required": False,
                "description": "Exact current synthetic session ID; required for a private synthetic turn, scoped close, or case-bound status.",
                "schema": {"type": "string", "pattern": "^synth-[a-f0-9]{16}$"},
            }
        ]
    },
    response_model=FounderPlannerSyntheticSessionStatusResponse,
    summary="Revoke the active server-bound synthetic test session for this owner/session/epoch",
)
async def delete_founder_planner_synthetic_session(
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    injected_gateway: Annotated[PlannerGateway | None, Depends(get_planner_gateway)],
    authority_verifier: Annotated[PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)],
    budget: Annotated[PlannerAttemptBudget, Depends(get_planner_budget)],
) -> FounderPlannerSyntheticSessionStatusResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    cfg = get_settings()
    authority = _authority_context(request, founder_id)
    expected_id = _synthetic_lease_header(request, authority, required=True)
    return await revoke_synthetic_test_session(
        expected_synthetic_session_id=expected_id,
        authority=authority,
        authority_verifier=authority_verifier,
        budget=budget,
        pinned_model=cfg.founder_planner_pinned_model,
        live_model_enabled=cfg.founder_planner_live_model_enabled,
        real_founder_data_allowed=cfg.founder_planner_allow_real_founder_data,
        emergency_stop_egress=cfg.emergency_stop_egress,
        app_env=cfg.app_env,
        has_injected_gateway=(injected_gateway is not None),
    )


@router.get(
    "/synthetic-session-status",
    openapi_extra={
        "parameters": [
            {
                "name": "X-Sahayak-Synthetic-Session-Id",
                "in": "header",
                "required": False,
                "description": "Exact current synthetic session ID; required for a private synthetic turn, scoped close, or case-bound status.",
                "schema": {"type": "string", "pattern": "^synth-[a-f0-9]{16}$"},
            }
        ]
    },
    response_model=FounderPlannerSyntheticSessionStatusResponse,
    summary="Inspect server-bound synthetic test-session model route, authority, cap, allowed next turn, and verified usage",
)
async def get_founder_planner_synthetic_session_status(
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    injected_gateway: Annotated[PlannerGateway | None, Depends(get_planner_gateway)],
    authority_verifier: Annotated[PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)],
    budget: Annotated[PlannerAttemptBudget, Depends(get_planner_budget)],
    case_id: str | None = None,
) -> FounderPlannerSyntheticSessionStatusResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    cfg = get_settings()
    authority = _authority_context(request, founder_id)
    validated_case_id = _validate_case_id(case_id) if case_id is not None else None
    expected_id = _synthetic_lease_header(
        request, authority, required=(validated_case_id is not None)
    )
    return await get_synthetic_session_status(
        expected_synthetic_session_id=expected_id,
        case_id=validated_case_id,
        authority=authority,
        authority_verifier=authority_verifier,
        budget=budget,
        pinned_model=cfg.founder_planner_pinned_model,
        live_model_enabled=cfg.founder_planner_live_model_enabled,
        real_founder_data_allowed=cfg.founder_planner_allow_real_founder_data,
        emergency_stop_egress=cfg.emergency_stop_egress,
        app_env=cfg.app_env,
        has_injected_gateway=(injected_gateway is not None),
    )


@router.post(
    "/turn",
    openapi_extra={
        "parameters": [
            {
                "name": "X-Sahayak-Synthetic-Session-Id",
                "in": "header",
                "required": False,
                "description": "Exact current synthetic session ID; required for a private synthetic turn, scoped close, or case-bound status.",
                "schema": {"type": "string", "pattern": "^synth-[a-f0-9]{16}$"},
            }
        ]
    },
    dependencies=[Depends(rate_limit_dependency("cofounder.planner.turn", max_requests=40))],
    response_model=PlannerTurn,
    summary="Run one canonical single-attempt model-backed founder planning turn (exact founder-planner-ui-v1)",
)
async def post_founder_planner_turn(
    payload: PlannerRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    injected_gateway: Annotated[PlannerGateway | None, Depends(get_planner_gateway)],
    authority_verifier: Annotated[PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)],
    budget: Annotated[PlannerAttemptBudget, Depends(get_planner_budget)],
) -> PlannerTurn | JSONResponse:
    _require_planner_enabled()
    # Caller headers may ONLY narrow/deny, NEVER grant access.
    require_adult_audience(request)
    require_egress_allowed(request, purpose="founder_planner_turn")
    response.headers["Cache-Control"] = "private, no-store"

    authority = _authority_context(request, founder_id)
    cfg = get_settings()
    pinned_model = cfg.founder_planner_pinned_model
    current_synthetic = synthetic_test_session_store.get(
        authority.founder_id, authority.session_id, authority.permission_epoch
    )
    enforce_synthetic_only = (
        (injected_gateway is None and cfg.founder_planner_live_model_enabled
         and not cfg.founder_planner_allow_real_founder_data)
        or current_synthetic is not None
        or bool(request.headers.getlist("x-sahayak-synthetic-session-id"))
    )
    expected_id = _synthetic_lease_header(
        request, authority, required=enforce_synthetic_only
    )
    if enforce_synthetic_only:
        _require_private_synthetic_environment(cfg.app_env)

    if injected_gateway is not None:
        gateway = injected_gateway
    else:
        if not cfg.founder_planner_live_model_enabled:
            raise SahayakError(
                code="PLANNER_LIVE_MODEL_DISABLED",
                message_en="Live model reasoning is disabled in this environment.",
                message_te="ఈ వాతావరణంలో లైవ్ మోడల్ ఆపివేయబడింది.",
                message_hi="इस वातावरण में लाइव मॉडल बंद है।",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        try:
            pinned_model = validate_pinned_gemini_model(cfg.founder_planner_pinned_model)
        except ValueError as exc:
            raise SahayakError(
                code="PLANNER_MODEL_PIN_INVALID",
                message_en=str(exc),
                message_te="మోడల్ పిన్ సెట్టింగ్ సరైనది కాదు.",
                message_hi="मॉडल पिन सेटिंग सही नहीं है।",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from exc
        gateway = PinnedGeminiPlannerGateway(cfg, pinned_model=pinned_model)

    def check_authorized() -> None:
        require_adult_audience(request)
        require_egress_allowed(request, purpose="founder_planner_turn")

    try:
        turn = await run_planner_turn(
            payload=payload,
            authority=authority,
            authority_verifier=authority_verifier,
            budget=budget,
            pinned_model=pinned_model,
            max_attempts_per_case=cfg.founder_planner_max_attempts_per_case,
            max_attempts_per_owner_hour=cfg.founder_planner_max_attempts_per_owner_hour,
            gateway=gateway,
            check_authorized=check_authorized,
            enforce_synthetic_only=enforce_synthetic_only,
            expected_synthetic_session_id=expected_id,
        )
    except PlannerProviderError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            headers={"Cache-Control": "private, no-store"},
            content={
                "error_code": exc.code,
                "status": "hold",
                "message": exc.localized_message(payload.locale),
                "retryable": exc.retryable,
                "requested_model": exc.requested_model,
                "observed_model": exc.observed_model,
                "finish_reason": exc.finish_reason,
                "rejection_reason": exc.rejection_reason,
                "diagnostics": exc.diagnostics,
                "attempts": exc.attempts,
                "budget_remaining": exc.budget_remaining,
                "provider_status": exc.provider_status,
                "state_mutated": False,
            },
        )
    return turn


@router.get(
    "/cases/{case_id}",
    openapi_extra={
        "parameters": [
            {
                "name": "X-Sahayak-Synthetic-Session-Id",
                "in": "header",
                "required": False,
                "description": "When supplied, the exact current private synthetic session bound to this case is required.",
                "schema": {"type": "string", "pattern": "^synth-[a-f0-9]{16}$"},
            }
        ]
    },
    response_model=FounderPlannerCaseDetail,
    summary="Read full server-owned planner case state, draft suggestions, roadmap, receipt, and telemetry",
)
async def get_founder_planner_case(
    case_id: str,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    authority_verifier: Annotated[PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)],
) -> FounderPlannerCaseDetail:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    authority = _authority_context(request, founder_id)
    expected_id = _synthetic_lease_header(request, authority, required=False)
    if expected_id is not None:
        _require_private_synthetic_environment(get_settings().app_env)
    return await get_planner_case_detail(
        expected_synthetic_session_id=expected_id,
        case_id=_validate_case_id(case_id),
        authority=authority,
        authority_verifier=authority_verifier,
    )


@router.post(
    "/cases/{case_id}/edit",
    response_model=FounderPlannerCaseDetail,
    summary="Apply explicit founder confirmations, edits, or withdrawals with atomic CAS",
)
async def post_founder_planner_edit(
    case_id: str,
    payload: FounderPlannerEditRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    authority_verifier: Annotated[PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)],
) -> FounderPlannerCaseDetail:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    return await edit_planner_case(
        case_id=_validate_case_id(case_id),
        payload=payload,
        authority=_authority_context(request, founder_id),
        authority_verifier=authority_verifier,
    )


@router.post(
    "/cases/{case_id}/review-save",
    response_model=FounderPlannerReviewSaveResponse,
    summary="Explicitly save a founder-reviewed plan with durable transactional idempotency",
)
async def post_founder_planner_review_save(
    case_id: str,
    payload: FounderPlannerReviewSaveRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    authority_verifier: Annotated[
        PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)
    ],
) -> FounderPlannerReviewSaveResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    # FastAPI's decoded model alone cannot establish unambiguous explicit
    # confirmation: JSON duplicate keys and coerced boolean/number values
    # must not turn an earlier refusal into a save.
    try:
        raw = strict_founder_json(await request.body(), 4096)
        json.dumps(raw, ensure_ascii=False).encode("utf-8")
        if (
            raw.get("founder_confirmed") is not True
            or type(raw.get("expected_revision")) is not int
        ):
            raise ValueError("ambiguous confirmation")
    except (ValueError, UnicodeError, RecursionError):
        raise SahayakError(
            code="CONFIRMATION_REQUIRED",
            message_en="Check the current plan and explicitly confirm the save.",
            message_te="ఇప్పటి ప్లాన్ చూసి స్పష్టంగా సేవ్ చేయడానికి అంగీకరించండి.",
            message_hi="मौजूदा योजना जाँचें और सेव करने की स्पष्ट पुष्टि करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        ) from None
    # This is the normal reviewed handoff, never a private diagnostic lease.
    # Cookie auth already checked origin/header/cookie; bind that exact CSRF
    # witness again inside the locked save transaction.
    authority = _authority_context(request, founder_id)
    csrf = request.headers.get("x-csrf-token", "").strip()
    if authority.auth_mode != "cookie" or not csrf or request.headers.getlist("x-sahayak-synthetic-session-id"):
        raise SahayakError(
            code="PLANNER_SAVE_COOKIE_REQUIRED",
            message_en="Sign in normally and explicitly review the plan before saving.",
            message_te="సాధారణంగా లాగిన్ అయి, ప్లాన్‌ను చూసి సేవ్ చేయండి.",
            message_hi="सामान्य तौर पर साइन इन करके योजना जाँचें और सेव करें।",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    return await review_and_save_planner_case(
        case_id=_validate_case_id(case_id), payload=payload, authority=authority,
        authority_verifier=authority_verifier, csrf_hash=hash_session_token(csrf),
    )


@router.get(
    "/saved-cases",
    response_model=FounderPlannerSavedCaseListResponse,
    summary="List persisted reviewed founder cases owned by the authenticated founder",
)
async def get_founder_planner_saved_cases(
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    authority_verifier: Annotated[
        PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)
    ],
) -> FounderPlannerSavedCaseListResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    return await list_saved_planner_cases(
        authority=_authority_context(request, founder_id),
        authority_verifier=authority_verifier,
    )


@router.post(
    "/ventures/{venture_id}/resume",
    response_model=FounderPlannerResumeResponse,
    summary="Resume a persisted reviewed founder case into an active session without creating financial records",
)
async def post_founder_planner_resume_venture(
    venture_id: UUID,
    payload: FounderPlannerResumeRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    authority_verifier: Annotated[
        PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)
    ],
) -> FounderPlannerResumeResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    return await resume_planner_case_from_venture(
        venture_id=venture_id,
        payload=payload,
        authority=_authority_context(request, founder_id),
        authority_verifier=authority_verifier,
    )


@router.post(
    "/ventures/{venture_id}/transition-to-management",
    response_model=FounderManagementTransitionResponse,
    summary="Explicitly confirm transition from a reviewed founder case into business management (zero financial records created)",
)
async def post_founder_planner_transition_to_management(
    venture_id: UUID,
    payload: FounderManagementTransitionRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    authority_verifier: Annotated[
        PlannerAuthorityVerifier, Depends(get_planner_authority_verifier)
    ],
) -> FounderManagementTransitionResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    try:
        raw = strict_founder_json(await request.body(), 4096)
        json.dumps(raw, ensure_ascii=False).encode("utf-8")
        if (
            raw.get("founder_confirmed") is not True
            or type(raw.get("expected_venture_case_revision")) is not int
        ):
            raise ValueError("ambiguous confirmation")
    except (ValueError, UnicodeError, RecursionError):
        raise SahayakError(
            code="CONFIRMATION_REQUIRED",
            message_en="Check the current plan revision and explicitly confirm before entering business management.",
            message_te="ప్రస్తుత ప్లాన్ వెర్షన్ చూసి స్పష్టంగా నిర్ధారించండి.",
            message_hi="मौजूदा योजना संस्करण जाँचें और स्पष्ट पुष्टि करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        ) from None
    authority = _authority_context(request, founder_id)
    csrf = request.headers.get("x-csrf-token", "").strip()
    if authority.auth_mode != "cookie" or not csrf:
        raise SahayakError(
            code="PLANNER_SAVE_COOKIE_REQUIRED",
            message_en="Sign in normally and explicitly confirm before entering business management.",
            message_te="సాధారణంగా లాగిన్ అయి స్పష్టంగా నిర్ధారించండి.",
            message_hi="सामान्य तौर पर साइन इन करके स्पष्ट पुष्टि करें।",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    return await transition_venture_to_management(
        venture_id=venture_id,
        payload=payload,
        authority=authority,
        authority_verifier=authority_verifier,
        csrf_hash=hash_session_token(csrf),
    )
