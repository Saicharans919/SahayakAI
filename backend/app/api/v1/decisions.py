"""Deterministic Decision Receipt v1 & withdrawal invalidation API (REASON-01..04, EVID-04/05)."""

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.exceptions import SahayakError
from app.core.guardrails import require_adult_audience
from app.core.rate_limit import rate_limit_dependency
from app.schemas.decision_receipt import (
    DecisionReceiptBuildRequest,
    DecisionReceiptBuildResponse,
    DecisionWithdrawalCheckRequest,
    DecisionWithdrawalCheckResponse,
    RehearsalBridgeRequest,
    RehearsalBridgeResponse,
)
from app.services.decision.receipt_builder import (
    apply_withdrawal_invalidation,
    build_deterministic_decision_receipt,
)
from app.services.decision.rehearsal_bridge import run_rehearsal_bridge

router = APIRouter(prefix="/decisions", tags=["decisions"])


@router.post(
    "/receipt",
    dependencies=[Depends(rate_limit_dependency("decisions.receipt", max_requests=120))],
    response_model=DecisionReceiptBuildResponse,
    summary="Build a pure deterministic DecisionReceiptV1 from confirmed facts, exact cash math & fail-closed policy (REASON-01..04)",
)
async def create_decision_receipt(
    payload: DecisionReceiptBuildRequest,
    request: Request,
    response: Response,
) -> DecisionReceiptBuildResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "no-store"
    try:
        return build_deterministic_decision_receipt(payload)
    except ValueError as exc:
        raise SahayakError(
            code="DECISION_RECEIPT_INVALID_INPUT",
            message_en=str(exc),
            message_te="నిర్ణయ రసీదు వివరాలను సరిచూసి మళ్లీ నమోదు చేయండి.",
            message_hi="निर्णय रसीद के विवरण जाँचकर फिर से दर्ज करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        ) from exc


@router.post(
    "/receipt/withdraw-check",
    dependencies=[Depends(rate_limit_dependency("decisions.withdraw_check", max_requests=120))],
    response_model=DecisionWithdrawalCheckResponse,
    summary="Invalidate quote/rule-dependent cost lines while preserving independent skills and buyer notes (EVID-04/05)",
)
async def check_decision_withdrawal(
    payload: DecisionWithdrawalCheckRequest,
    request: Request,
    response: Response,
) -> DecisionWithdrawalCheckResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "no-store"
    try:
        return apply_withdrawal_invalidation(payload)
    except ValueError as exc:
        raise SahayakError(
            code="DECISION_WITHDRAWAL_INVALID_INPUT",
            message_en=str(exc),
            message_te="ఉపసంహరణ వివరాలను సరిచూసి మళ్లీ ప్రయత్నించండి.",
            message_hi="वापसी के विवरण जाँचकर फिर से प्रयास करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        ) from exc


@router.post(
    "/rehearsal-bridge",
    dependencies=[Depends(rate_limit_dependency("decisions.rehearsal_bridge", max_requests=120))],
    response_model=RehearsalBridgeResponse,
    summary="Stateless typed no-write practice bridge: offer -> capacity/cash -> handover -> next DecisionReceiptV1 (OPS-01, ENTRY-03)",
)
async def execute_rehearsal_bridge(
    payload: RehearsalBridgeRequest,
    request: Request,
    response: Response,
) -> RehearsalBridgeResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "no-store"
    try:
        return run_rehearsal_bridge(payload)
    except ValueError as exc:
        raise SahayakError(
            code="REHEARSAL_BRIDGE_INVALID_INPUT",
            message_en=str(exc),
            message_te="అభ్యాస వివరాలను సరిచూసి మళ్లీ ప్రయత్నించండి.",
            message_hi="अभ्यास के विवरण जाँचकर फिर से प्रयास करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        ) from exc
