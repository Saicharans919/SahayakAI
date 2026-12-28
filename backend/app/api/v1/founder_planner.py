"""Canonical, gated, owner-bound Founder Planning Service HTTP API."""

from __future__ import annotations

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
from app.core.security import get_current_founder_id
from app.schemas.founder_planner import (
    FounderPlannerCaseDetail,
    FounderPlannerEditRequest,
    FounderPlannerReviewSaveRequest,
    FounderPlannerReviewSaveResponse,
    FounderPlannerStatusResponse,
    PlannerRequest,
    PlannerTurn,
    is_valid_token,
)
from app.services.cofounder.planner.gateway import (
    PinnedGeminiPlannerGateway,
    PlannerGateway,
    PlannerProviderError,
    get_planner_counters,
    validate_pinned_gemini_model,
)
from app.services.cofounder.planner.service import (
    edit_planner_case,
    get_planner_case_detail,
    review_and_save_planner_case,
    run_planner_turn,
)

INPUT_CLASSIFICATION_HEADER = "X-Sahayak-Input-Classification"
SYNTHETIC_DEV_ONLY_VALUE = "synthetic_dev_only"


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


def _require_planner_enabled() -> None:
    if not get_settings().founder_planner_enabled:
        raise SahayakError(
            code="PLANNER_UNAVAILABLE",
            message_en="The canonical founder planner is not enabled in this environment.",
            message_te="ఈ వాతావరణంలో ప్లానర్ సేవ అందుబాటులో లేదు.",
            message_hi="इस वातावरण में प्लानर सेवा अभी सक्षम नहीं है।",
            status_code=status.HTTP_404_NOT_FOUND,
        )


def _permission_epoch(request: Request) -> int:
    raw = getattr(request.state, "permission_epoch", 1)
    return raw if isinstance(raw, int) and raw >= 1 else 1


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
    "/turn",
    dependencies=[Depends(rate_limit_dependency("cofounder.planner.turn", max_requests=40))],
    response_model=PlannerTurn,
    summary="Run one canonical model-backed founder planning turn (exact founder-planner-ui-v1 contract)",
)
async def post_founder_planner_turn(
    payload: PlannerRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    injected_gateway: Annotated[PlannerGateway | None, Depends(get_planner_gateway)],
) -> PlannerTurn | JSONResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    require_egress_allowed(request, purpose="founder_planner_turn")
    response.headers["Cache-Control"] = "private, no-store"

    cfg = get_settings()
    gateway: PlannerGateway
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
        if not cfg.founder_planner_allow_real_founder_data:
            classification = (request.headers.get(INPUT_CLASSIFICATION_HEADER) or "").strip().lower()
            if classification != SYNTHETIC_DEV_ONLY_VALUE:
                raise SahayakError(
                    code="REAL_FOUNDER_DATA_BLOCKED",
                    message_en=(
                        "Real founder data egress is gated off. Supply synthetic developer-only "
                        f"inputs with header '{INPUT_CLASSIFICATION_HEADER}: {SYNTHETIC_DEV_ONLY_VALUE}'."
                    ),
                    message_te="నిజమైన వ్యక్తిగత డేటా పంపడం ప్రస్తుతం నిలిపివేయబడింది.",
                    message_hi="असली संस्थापक डेटा भेजना अभी बंद है।",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
        try:
            pinned = validate_pinned_gemini_model(cfg.founder_planner_pinned_model)
        except ValueError as exc:
            raise SahayakError(
                code="PLANNER_MODEL_PIN_INVALID",
                message_en=str(exc),
                message_te="మోడల్ పిన్ సెట్టింగ్ సరైనది కాదు.",
                message_hi="मॉडल पिन सेटिंग सही नहीं है।",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from exc
        gateway = PinnedGeminiPlannerGateway(cfg, pinned_model=pinned)

    def check_authorized() -> None:
        require_egress_allowed(request, purpose="founder_planner_turn")

    try:
        turn = await run_planner_turn(
            payload=payload,
            founder_id=founder_id,
            permission_epoch=_permission_epoch(request),
            gateway=gateway,
            check_authorized=check_authorized,
        )
    except PlannerProviderError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            headers={"Cache-Control": "private, no-store"},
            content={
                "error_code": exc.code,
                "message": exc.localized_message(payload.locale),
                "retryable": exc.retryable,
                "requested_model": exc.requested_model,
                "attempts": exc.attempts,
                "provider_status": exc.provider_status,
                "state_mutated": False,
            },
        )
    return turn


@router.get(
    "/cases/{case_id}",
    response_model=FounderPlannerCaseDetail,
    summary="Read full server-owned planner case state, phased roadmap, receipt, and telemetry",
)
async def get_founder_planner_case(
    case_id: str,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> FounderPlannerCaseDetail:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    return get_planner_case_detail(
        case_id=_validate_case_id(case_id),
        founder_id=founder_id,
        permission_epoch=_permission_epoch(request),
    )


@router.post(
    "/cases/{case_id}/edit",
    response_model=FounderPlannerCaseDetail,
    summary="Apply scoped edits or withdrawals to founder statements without wiping independent facts",
)
async def post_founder_planner_edit(
    case_id: str,
    payload: FounderPlannerEditRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> FounderPlannerCaseDetail:
    _require_planner_enabled()
    require_adult_audience(request)
    response.headers["Cache-Control"] = "private, no-store"
    return edit_planner_case(
        case_id=_validate_case_id(case_id),
        payload=payload,
        founder_id=founder_id,
        permission_epoch=_permission_epoch(request),
    )


@router.post(
    "/cases/{case_id}/review-save",
    response_model=FounderPlannerReviewSaveResponse,
    summary="Explicitly save a founder-reviewed plan into VentureCase and return downstream operation handoff",
)
async def post_founder_planner_review_save(
    case_id: str,
    payload: FounderPlannerReviewSaveRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> FounderPlannerReviewSaveResponse:
    _require_planner_enabled()
    require_adult_audience(request)
    require_writes_allowed(request, founder_id)
    response.headers["Cache-Control"] = "private, no-store"
    return await review_and_save_planner_case(
        case_id=_validate_case_id(case_id),
        payload=payload,
        founder_id=founder_id,
        permission_epoch=_permission_epoch(request),
    )
