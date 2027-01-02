"""Unified AI Co-Founder API ('AI Proposes, Founder Approves')."""

import asyncio
import hashlib
import json
import os
import re
import time
from datetime import UTC, datetime
from decimal import Decimal
from hmac import compare_digest
from typing import Annotated
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.routing import APIRoute
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import desc, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.api.v1.compiler import (
    _evaluate_reserve_warning,
    _require_voice_consent_if_authenticated,
)
from app.api.v1.context import (
    TYPED_PROFILE_REVIEW_EVENT,
    _upsert_context_fact_in_tx,
    get_active_business_profile_in_tx,
)
from app.core.config import get_settings
from app.core.database import (
    ensure_founder_exists_in_tx,
    founder_rls_transaction,
    founder_venture_rls_transaction,
)
from app.core.exceptions import SahayakError
from app.core.features import require_domain_enabled, require_feature
from app.core.guardrails import (
    require_adult_audience,
    require_egress_allowed,
    require_writes_allowed,
    resolve_audience_mode,
)
from app.core.language import (
    localize_action_type,
    normalize_bcp47_lang,
    resolve_request_language,
)
from app.core.ledger import compute_net_expense_spent_inr, lock_owner_ledger
from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_optional_founder_id
from app.core.trace_store import record_pipeline_trace
from app.core.uploads import DEFAULT_MAX_AUDIO_BYTES, read_bounded_upload
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario, Transaction
from app.models.founder import Consent, FounderContext
from app.models.venture_case import VentureCase, VentureCaseRevision
from app.schemas.decision_receipt import DecisionReceiptV1, enforce_decision_receipt_invariants
from app.schemas.domain import (
    CoFounderActiveBusinessInput,
    CoFounderApplyRequest,
    CoFounderApplyResponse,
    CoFounderContextInput,
    CoFounderDocumentPdfRequest,
    CoFounderHistoryTurn,
    CoFounderRehearsalRequest,
    CoFounderRehearsalResponse,
    CoFounderReviewedIntentRequest,
    CoFounderStreamEvent,
    CoFounderStreamRequest,
    CoFounderTextStreamWithCritiqueV2,
    CoFounderTurnRequest,
    CoFounderTurnResponse,
    ReviewedCritiqueRequestV2,
)
from app.services.cofounder.orchestrator import VerifiedCapitalContext, run_cofounder_turn
from app.services.cofounder.rehearsal import rehearse
from app.services.cofounder.reviewed_intent_gateway import get_reviewed_intent_gateway
from app.services.cofounder.reviewed_intent_preview import reviewed_intent_frames
from app.services.cofounder.streaming import (
    _has_private_input,
    cancelled,
    interruptible_frames,
    stream_frames,
)
from app.services.compiler.binding import (
    BoundPreviewPayload,
    compute_preview_hash,
    verify_preview_binding,
)
from app.services.docs.action_packet_pdf import (
    contains_private_id,
    generate_action_packet_pdf,
    safe_pincode,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import (
    ZERO,
    compute_business_limit,
    quantize_inr,
)
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.gateways.factory import get_speech_adapter
from app.services.gateways.interfaces import ModelGateway


class _PrivateCoFounderRoute(APIRoute):
    """Do not reflect malformed personal data into FastAPI's validation response."""

    def get_route_handler(self):
        handle = super().get_route_handler()

        async def safe_handle(request: Request):
            try:
                return await handle(request)
            except RequestValidationError as exc:
                lang = resolve_request_language(None, request.headers.get("Accept-Language"), default="te")
                message = _msg(lang, "పంపిన వివరాలు సరిచూడండి.",
                               "भेजी गई जानकारी जाँचें।", "Check the submitted details.")
                allowed = {"body", "header", "query", "path", "cookie"}
                roots = []
                for error in exc.errors():
                    loc = error.get("loc") or ()
                    root = loc[0] if loc and loc[0] in allowed else "body"
                    if root not in roots:
                        roots.append(root)
                return JSONResponse(status_code=422, content={"detail":[
                    {"loc":[root],"msg":message,"type":"value_error"}
                    for root in roots or ["body"]
                ]})

        return safe_handle


router = APIRouter(prefix="/cofounder", tags=["cofounder"], route_class=_PrivateCoFounderRoute)


def _msg(lang: str, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else (hi if lang == "hi" else en)


def _local_approval(lang: str, practice: bool) -> str:
    # Only the client can verify whether it actually persisted a local copy.
    if practice:
        return _msg(lang, "సాధనలో మాత్రమే ఆమోదించారు. ఖాతాలో సేవ్ కాలేదు.",
                    "सिर्फ़ अभ्यास में मंज़ूर हुआ। खाते में सेव नहीं हुआ।",
                    "Approved for practice only. Nothing was saved to an account.")
    return _msg(lang, "ఈసారి ఆమోదించారు. ఖాతాలో సేవ్ కాలేదు.",
                "इस बार मंज़ूर हुआ। खाते में सेव नहीं हुआ।",
                "Approved for this session. Nothing was saved to an account.")


async def _require_explicit_voice_consent(founder_id: UUID | None, lang: str) -> None:
    """Recording permission alone cannot authorize sending a founder clip to ASR."""
    if founder_id is None:
        return  # Preserve the guest path; no signed-in voice consent is implied.
    async with founder_rls_transaction(founder_id) as session:
        latest = (await session.execute(
            select(Consent.status)
            .where(Consent.founder_id == founder_id, Consent.purpose == "voice_transcription")
            .order_by(desc(Consent.created_at), desc(Consent.id)).limit(1)
        )).scalar_one_or_none()
    if latest != "granted":
        raise HTTPException(status_code=403, detail=_msg(lang,
            "మాటలను వచనంగా మార్చడానికి గోప్యతా సెట్టింగ్‌లలో అనుమతి ఇవ్వండి.",
            "आवाज़ को लिखने की अनुमति गोपनीयता सेटिंग में दें।",
            "Allow voice transcription in Privacy settings before sending audio."))


async def _confirmed_firewall(session, founder_id: UUID, *, for_update: bool = False):
    stmt = (select(FounderContext).where(
        FounderContext.founder_id == founder_id, FounderContext.fact_key == "capital_firewall",
        FounderContext.status == "confirmed", FounderContext.superseded_by.is_(None),
    ).order_by(desc(FounderContext.version)).limit(1))
    if for_update:
        stmt = stmt.with_for_update()
    return (await session.execute(stmt)).scalar_one_or_none()


def _firewall_values(row) -> tuple[Decimal, Decimal, Decimal]:
    values = row.fact_value
    savings = quantize_inr(values["total_savings_inr"])
    reserve = quantize_inr(values["household_reserve_inr"])
    cap = quantize_inr(values["business_limit_inr"])
    if savings < ZERO or reserve < ZERO or reserve > savings or cap < ZERO:
        raise ValueError("Invalid confirmed capital limits")
    return savings, reserve, min(cap, compute_business_limit(total_savings=savings, household_reserve=reserve))


async def _hydrate_context_for_founder(
    founder_id: UUID | None,
    provided: CoFounderContextInput | None,
    lang: str = "en",
) -> tuple[CoFounderContextInput, Decimal]:
    ctx = provided or CoFounderContextInput()
    spent = ZERO
    if founder_id is None:
        return ctx, spent
    try:
        async with founder_rls_transaction(founder_id) as session:
            cat, _, _, offering, _ = await get_active_business_profile_in_tx(session, founder_id)
            fw = await _confirmed_firewall(session, founder_id)
            spent = await compute_net_expense_spent_inr(session, founder_id=founder_id)
            savings = ctx.total_savings_inr
            reserve = ctx.household_reserve_inr
            limit = ctx.business_limit_inr
            if fw is not None:
                savings, reserve, limit = _firewall_values(fw)
                ctx = VerifiedCapitalContext.model_validate(ctx.model_dump(exclude_unset=True))
            ctx = ctx.model_copy(
                update={
                    "business_category": ctx.business_category or cat,
                    "offering_name": ctx.offering_name or offering,
                    "total_savings_inr": savings,
                    "household_reserve_inr": reserve,
                    "business_limit_inr": limit,
                }
            )
    except Exception:
        # A caller-selected mock model is not proof that the ledger can be ignored.
        # Never produce a signed preview using an unverified or zero expense balance.
        raise HTTPException(status_code=503, detail=_msg(lang,
            "మీ ఖర్చుల రికార్డు ఇప్పుడు అందుబాటులో లేదు. కాసేపటి తర్వాత మళ్లీ ప్రయత్నించండి.",
            "अभी खर्चों का रिकॉर्ड नहीं खुल रहा है। थोड़ी देर बाद फिर कोशिश करें।",
            "The expense ledger is temporarily unavailable. Try again shortly.")) from None
    return ctx, spent


@router.post(
    "/turn",
    dependencies=[Depends(rate_limit_dependency("cofounder.turn", max_requests=40))],
    response_model=CoFounderTurnResponse,
    summary="Single-call AI Co-Founder turn returning verified Proposal Card ('AI Proposes, Founder Approves')",
)
async def handle_cofounder_turn(
    payload: CoFounderTurnRequest,
    request: Request,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> CoFounderTurnResponse:
    t0 = time.perf_counter()
    audience_mode = resolve_audience_mode(request)
    if audience_mode == "adult":
        # Explicit denial/revocation is an egress hold even when no emergency stop is active.
        require_egress_allowed(request, purpose="cofounder_turn")
    local_only = audience_mode != "adult"
    lang_short = resolve_request_language(payload.language_code, accept_language, default="te")
    if local_only or cancelled(payload.message) or _has_private_input(payload):
        ctx, spent = payload.founder_context or CoFounderContextInput(), ZERO
    else:
        ctx, spent = await _hydrate_context_for_founder(founder_id, payload.founder_context, lang_short)
    result = await run_cofounder_turn(
        message=payload.message,
        language_code=lang_short,
        llm_model=models.llm_model,
        founder_id=None if local_only else founder_id,
        founder_context=ctx,
        spent_so_far_inr=spent,
        history=payload.history[-6:],
        active_business=payload.active_business,
        _local_only=local_only,
    )
    record_pipeline_trace(
        stage="cofounder.turn",
        business_category=ctx.business_category or "food",
        asr_model=models.asr_model,
        llm_model=result.provider,
        tts_model=models.tts_model,
        vlm_model=models.vlm_model,
        latency_ms=int((time.perf_counter() - t0) * 1000),
        payload={"intent": result.intent, "lang": lang_short, "has_proposal": bool(result.proposal)},
    )
    return result


@router.post(
    "/voice-turn",
    dependencies=[Depends(rate_limit_dependency("cofounder.voice_turn", max_requests=30))],
    response_model=CoFounderTurnResponse,
    summary="Audio-enabled AI Co-Founder turn (transcribes speech -> verified Proposal Card)",
)
async def handle_cofounder_voice_turn(
    request: Request,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    file: UploadFile = File(...),
    language_code: str = Form(default="te"),
    founder_context_json: str | None = Form(default=None),
    history_json: str | None = Form(default=None),
    active_business_json: str | None = Form(default=None),
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> CoFounderTurnResponse:
    require_egress_allowed(request, purpose="voice_transcription")
    await _require_voice_consent_if_authenticated(founder_id)
    t0 = time.perf_counter()
    lang_short = resolve_request_language(language_code, accept_language, default="te")
    norm_bcp47 = normalize_bcp47_lang(lang_short)
    raw_bytes = await read_bounded_upload(
        file,
        max_bytes=DEFAULT_MAX_AUDIO_BYTES,
        media_label_en="audio recording",
        media_label_te="ఆడియో రికార్డింగ్",
        media_label_hi="ऑडियो रिकॉर्डिंग",
        error_code="AUDIO_TOO_LARGE",
    )

    # Validate before passing any context to the provider; never log raw JSON.
    try:
        parsed_ctx = CoFounderContextInput.model_validate_json(founder_context_json) if founder_context_json else None
        parsed_business = CoFounderActiveBusinessInput.model_validate_json(active_business_json) if active_business_json else None
        history = TypeAdapter(list[CoFounderHistoryTurn]).validate_json(history_json) if history_json else []
    except (ValueError, ValidationError):
        raise HTTPException(status_code=422, detail="Invalid Co-Founder context or history.") from None
    if len(history) > 12:
        raise HTTPException(status_code=422, detail="History is too long.")

    transcript = ""
    adapter = get_speech_adapter(model_override=models.asr_model)
    try:
        asr_res = await adapter.transcribe(
            raw_bytes,
            language_hint=norm_bcp47,
            mime_type=file.content_type or "audio/webm",
        )
        transcript = (asr_res.transcript or "").strip()
        if asr_res.provider.startswith("mock") or asr_res.provider.startswith("dry-run"):
            # In mock/dry-run tests, prefer UTF-8 text stub when uploaded
            if (file.content_type or "").startswith("text/") or b"RIFF" not in raw_bytes[:8]:
                decoded = raw_bytes.decode("utf-8", errors="ignore").strip()
                if decoded:
                    transcript = decoded
    except Exception:
        transcript = raw_bytes.decode("utf-8", errors="ignore").strip() if (file.content_type or "").startswith("text/") else ""

    if not transcript:
        transcript = raw_bytes.decode("utf-8", errors="ignore").strip() if (file.content_type or "").startswith("text/") else ""

    if not transcript or len(transcript) > 1000:
        raise HTTPException(status_code=422, detail="A short, clear utterance is required.")
    if cancelled(transcript) or contains_private_id(transcript):
        ctx, spent = parsed_ctx or CoFounderContextInput(), ZERO
    else:
        ctx, spent = await _hydrate_context_for_founder(founder_id, parsed_ctx, lang_short)
    result = await run_cofounder_turn(
        message=transcript,
        language_code=lang_short,
        llm_model=models.llm_model,
        founder_id=founder_id,
        founder_context=ctx,
        spent_so_far_inr=spent,
        history=history[-6:],
        active_business=parsed_business,
    )
    record_pipeline_trace(
        stage="cofounder.voice_turn",
        business_category=ctx.business_category or "food",
        asr_model=models.asr_model,
        llm_model=result.provider,
        tts_model=models.tts_model,
        vlm_model=models.vlm_model,
        latency_ms=int((time.perf_counter() - t0) * 1000),
        payload={"intent": result.intent, "lang": lang_short, "byte_count": len(raw_bytes)},
    )
    return result


@router.post(
    "/stream",
    dependencies=[Depends(rate_limit_dependency("cofounder.stream", max_requests=40))],
    response_class=StreamingResponse,
    response_model=CoFounderTextStreamWithCritiqueV2,
    responses={200: {"description": "UTF-8 SSE; each data field contains one CoFounderTextStreamWithCritiqueV2.",
        "content": {"text/event-stream": {"schema": {"type":"string"},
            "x-sse-data-schema": {"$ref":"#/components/schemas/CoFounderTextStreamWithCritiqueV2"}}}}},
    summary="Stream verified, read-only Co-Founder proposals",
)
async def handle_cofounder_stream(
    payload: CoFounderReviewedIntentRequest | ReviewedCritiqueRequestV2 | CoFounderStreamRequest,
    request: Request,
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
    x_asr_model: Annotated[str | None, Header(alias="X-ASR-Model")] = None,
    x_llm_model: Annotated[str | None, Header(alias="X-LLM-Model")] = None,
    x_tts_model: Annotated[str | None, Header(alias="X-TTS-Model")] = None,
    x_vlm_model: Annotated[str | None, Header(alias="X-VLM-Model")] = None,
    reviewed_gateway: Annotated[ModelGateway | None, Depends(get_reviewed_intent_gateway)] = None,
) -> StreamingResponse:
    # Use the same audience and purpose authority as the ordinary text turn.
    # Never let the SSE transport become an alternate external model route.
    local_only = resolve_audience_mode(request) != "adult"
    if isinstance(payload, (CoFounderReviewedIntentRequest, ReviewedCritiqueRequestV2)):
        if founder_id is None:
            raise HTTPException(status_code=401, detail="Authentication required.")
        if not get_settings().cofounder_reviewed_intent_stream_enabled:
            raise HTTPException(status_code=404, detail="This check is unavailable.")
        if (not local_only and isinstance(payload, ReviewedCritiqueRequestV2)
                and get_settings().cofounder_reviewed_intent_gateway_enabled):
            require_egress_allowed(request, purpose="cofounder_turn")
            events = reviewed_intent_frames(payload, use_gateway=True, gateway=reviewed_gateway)
        else:
            # Reviewed facts may be evaluated locally, never by an external
            # gateway for a child or unknown audience.
            events = reviewed_intent_frames(payload)
    else:
        if not local_only:
            require_egress_allowed(request, purpose="cofounder_turn")
        models = resolve_model_selection(x_asr_model, x_llm_model, x_tts_model, x_vlm_model)
        lang = resolve_request_language(payload.language_code, accept_language, default="te")
        events = stream_frames(payload, lang=lang, llm_model=models.llm_model,
                               founder_id=None if local_only else founder_id,
                               hydrate=_hydrate_context_for_founder, local_only=local_only)
    spec_version = tuple(map(int, request.scope.get("asgi", {}).get("spec_version", "2.0").split(".")))
    # Modern ASGI relies on a failed send to reveal disconnects. An idle/slow
    # upstream might not send for some time, so watch the receive side too.
    # Older Starlette transports already have a disconnect listener; never race it.
    if spec_version >= (2, 4):
        events = interruptible_frames(events, request.receive)
    return StreamingResponse(events, media_type="text/event-stream", headers={
        "Cache-Control":"no-store", "X-Accel-Buffering":"no", "X-Content-Type-Options":"nosniff"})


@router.post(
    "/voice-stream",
    dependencies=[Depends(rate_limit_dependency("cofounder.voice_stream", max_requests=30))],
    response_class=StreamingResponse,
    response_model=CoFounderStreamEvent,
    responses={200: {"description": "After a single ASR pass, UTF-8 SSE with the same checked event DTO as /stream.",
        "content": {"text/event-stream": {"schema": {"type":"string"},
            "x-sse-data-schema": {"$ref":"#/components/schemas/CoFounderStreamEvent"}}}}},
    summary="Transcribe one consented clip and stream verified, read-only Co-Founder proposals",
)
async def handle_cofounder_voice_stream(
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    request: Request,
    file: UploadFile = File(...),
    language_code: str = Form(default="te"),
    founder_context_json: str | None = Form(default=None),
    history_json: str | None = Form(default=None),
    active_business_json: str | None = Form(default=None),
    hide_amounts: bool = Form(default=False),
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> StreamingResponse:
    lang = resolve_request_language(language_code, accept_language, default="te")
    await _require_explicit_voice_consent(founder_id, lang)
    norm = normalize_bcp47_lang(lang)
    try:
        values = (founder_context_json, history_json, active_business_json)
        if any(s and len(s) > 24_000 for s in values):
            raise ValueError("context length")
        # Nested strict DTOs + explicit cap before ASR; the message is replaced below.
        context = CoFounderStreamRequest.model_validate({
            "message":"…","language_code":language_code,"hide_amounts":hide_amounts,
            "founder_context":json.loads(founder_context_json) if founder_context_json else None,
            "history":json.loads(history_json) if history_json else [],
            "active_business":json.loads(active_business_json) if active_business_json else None,
        })
    except (ValueError, ValidationError):
        raise HTTPException(status_code=422, detail=_msg(lang,"వ్యాపార వివరాలు సరిచూడండి.","कारोबार का विवरण जाँचें।","Check the business context and try again.")) from None
    if _has_private_input(context):
        # The same guard returns a localized message without invoking ASR or the LLM.
        return await handle_cofounder_stream(
            context,
            request=request,
            founder_id=founder_id,
            accept_language=accept_language,
            x_asr_model=models.asr_model,
            x_llm_model=models.llm_model,
            x_tts_model=models.tts_model,
            x_vlm_model=models.vlm_model,
        )
    cap = 8 * 1024 * 1024
    if file.size is not None and file.size > cap:
        raise HTTPException(status_code=413, detail="Audio exceeds the upload limit.")
    clip = await file.read(cap+1)
    if len(clip) > cap:
        raise HTTPException(status_code=413, detail="Audio exceeds the upload limit.")
    if not clip:
        raise HTTPException(status_code=422, detail=_msg(lang,"ఆడియో ఖాళీగా ఉంది.","रिकॉर्डिंग खाली है।","The recording is empty."))
    mime = (file.content_type or "").split(";", 1)[0].strip().lower()
    if mime != "text/plain" and not mime.startswith("audio/") and mime != "video/webm":
        raise HTTPException(status_code=415, detail="An audio clip is required.")
    unavailable = _msg(lang, "ప్రస్తుతం ఈ ఆడియో వినలేకపోయాను. టైప్ చేయండి.",
                       "अभी आवाज़ नहीं सुन पाया। कृपया लिखकर बताइए।",
                       "Voice recognition is unavailable. Please type instead.")
    try:
        asr = get_speech_adapter(model_override=models.asr_model)
        mock = str(getattr(asr, "provider_name", "")).startswith(("mock", "dry-run"))
    except Exception:
        # Provider exceptions can carry raw request detail. Do not log or return them.
        raise HTTPException(status_code=503, detail=unavailable) from None
    if mime == "text/plain" and not mock:
        raise HTTPException(status_code=415, detail="An audio clip is required.")
    if mime != "text/plain" and mock:
        # A mock transcriber cannot understand recorded audio.
        raise HTTPException(status_code=503, detail=unavailable)
    try:
        result = await asyncio.wait_for(asr.transcribe(clip, language_hint=norm, mime_type=mime), timeout=35)
        if mime != "text/plain" and str(getattr(result, "provider", "")).startswith(("mock", "dry-run")):
            raise RuntimeError("not transcribed")
        transcript = (result.transcript or "").strip()
    except Exception:
        # Cancellation is not an Exception; propagate it without a false result.
        raise HTTPException(status_code=503, detail=unavailable) from None
    if not 0 < len(transcript) <= 1000:
        raise HTTPException(status_code=422, detail=_msg(lang,"చిన్న వాక్యంగా మళ్లీ చెప్పండి.","एक छोटे वाक्य में फिर बोलिए।","Please try a short, clear utterance."))
    return await handle_cofounder_stream(
        context.model_copy(update={"message": transcript}),
        request=request,
        founder_id=founder_id,
        accept_language=accept_language,
        x_asr_model=models.asr_model,
        x_llm_model=models.llm_model,
        x_tts_model=models.tts_model,
        x_vlm_model=models.vlm_model,
    )


@router.post(
    "/decision-receipt/validate",
    dependencies=[Depends(rate_limit_dependency("cofounder.decision_receipt", max_requests=120))],
    response_model=DecisionReceiptV1,
    summary="Validate and enforce fail-closed invariants on a canonical Blueprint v3 Decision Receipt v1 (REASON-04)",
)
async def validate_decision_receipt_endpoint(
    payload: DecisionReceiptV1,
    response: Response,
) -> DecisionReceiptV1:
    response.headers["Cache-Control"] = "no-store"
    return enforce_decision_receipt_invariants(payload)


@router.post(
    "/rehearse",
    dependencies=[Depends(rate_limit_dependency("cofounder.rehearse", max_requests=40))],
    response_model=CoFounderRehearsalResponse,
    summary="Practice a counter conversation locally without contacting an office",
)
async def handle_cofounder_rehearsal(
    payload: CoFounderRehearsalRequest,
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> CoFounderRehearsalResponse:
    lang = resolve_request_language(payload.language_code, accept_language, default="te")
    return rehearse(payload, lang)


@router.post(
    "/document-pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}},
                     "headers": {"Content-Disposition": {"schema": {"type": "string"},
                                                         "description": "Attachment filename"}}}},
    dependencies=[Depends(rate_limit_dependency("cofounder.document_pdf", max_requests=20))],
    summary="Download an in-memory, non-persisting preparation sheet",
)
async def handle_cofounder_document_pdf(
    payload: CoFounderDocumentPdfRequest,
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
) -> Response:
    if payload.hide_amounts:
        raise HTTPException(status_code=403, detail=_msg(payload.language_code,
            "డబ్బు వివరాలు దాచి ఉన్నప్పుడు పత్రం డౌన్‌లోడ్ చేయలేరు.",
            "रकम छिपी होने पर दस्तावेज़ डाउनलोड नहीं कर सकते।",
            "PDF export is disabled while amounts are hidden."))
    pin = safe_pincode(payload.pincode)
    if payload.pincode and not pin:
        raise HTTPException(status_code=422, detail="Provide a six-digit postal PIN or omit it.")
    try:
        content = await generate_action_packet_pdf(payload)
    except ModuleNotFoundError as exc:
        if exc.name not in {"fpdf", "fpdf.enums"}:
            raise
        raise HTTPException(status_code=503, detail="PDF generation is unavailable.") from None
    return Response(content=content, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="sahayak_{payload.doc_type}_{pin or "no_pin"}.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    })


def _contains_private_field(value: object) -> bool:
    if isinstance(value, str):
        return contains_private_id(value)
    if isinstance(value, list):
        return any(_contains_private_field(v) for v in value)
    if isinstance(value, dict):
        return any(_contains_private_field(v) for k, v in value.items()
                   if k not in {"preview_hash", "expires_at"})
    return False


def _money_conflict() -> SahayakError:
    return SahayakError(
        code="OPERATION_CONFLICT",
        message_en="This approval code is already linked to another entry. Review your ledger before retrying.",
        message_te="ఈ ఆమోదం మరో ఎంట్రీకి ఉంది. మళ్లీ ప్రయత్నించే ముందు ఖాతా చూడండి.",
        message_hi="यह मंज़ूरी दूसरी एंट्री से जुड़ी है। फिर कोशिश करने से पहले खाता देखिए।",
        status_code=status.HTTP_409_CONFLICT,
    )


def _money_receipt(txn: Transaction, lang: str, *, repeated=False, warn=False, over_by=ZERO, warning=None):
    amount = quantize_inr(txn.amount)
    label = localize_action_type(txn.txn_type, lang)
    message = _msg(lang,
        f"₹{amount} {label} ఇప్పటికే సేవ్ అయింది.",
        f"₹{amount} {label} पहले से सेव है।",
        f"₹{amount} {label} already saved.") if repeated else _msg(lang,
        f"₹{amount} {label} నా వ్యాపారంలో సేవ్ అయింది.",
        f"₹{amount} {label} मेरे बिज़नेस में सेव हो गया।",
        f"₹{amount} {label} saved to My Business.")
    return CoFounderApplyResponse(
        applied=True, persisted_remotely=True, apply_type="money_entry", transaction_id=txn.id,
        capital_reserve_warning=warn, over_limit_by_inr=over_by, warning_text=warning, message=message,
        money_receipt={"operation_id":txn.operation_id, "action_type":txn.txn_type, "amount_inr":amount},
    )


def _profit_inputs(plan) -> dict:
    """Use the same numeric resolution used by the Decimal calculation."""
    values = plan.model_dump(mode="json")
    for field in ("selling_price_per_unit_inr", "unit_cost_inr", "founder_hours_per_day",
                  "fixed_daily_overhead_inr", "wastage_percent"):
        values[field] = str(quantize_inr(getattr(plan, field)))
    return values


async def _save_profit_approval(session, founder_id, plan, pack, out, lang):
    values = _profit_inputs(plan)
    operation_id = plan.operation_id
    scope_id = uuid5(NAMESPACE_URL, f"sahayakai:cofounder-profit:{founder_id}:{operation_id}") if operation_id else None

    async def saved():
        row = (await session.execute(select(FinancialScenario).where(
            FinancialScenario.founder_id == founder_id, FinancialScenario.id == scope_id,
        ))).scalar_one_or_none()
        if row is None:
            return None
        if row.scenario_type != "cofounder_profit" or row.inputs_json != values:
            raise _money_conflict()
        return row.id, quantize_inr(row.outputs_json["actual_profit_inr"])

    if scope_id is not None and (previous := await saved()) is not None:
        return previous
    firewall = await _confirmed_firewall(session, founder_id, for_update=True)
    if firewall is not None:
        _, _, confirmed_limit = _firewall_values(firewall)
        spent = await compute_net_expense_spent_inr(session, founder_id=founder_id)
        if out.working_capital_needed_inr > max(ZERO, confirmed_limit - spent):
            if scope_id is not None and (previous := await saved()) is not None:
                return previous
            raise HTTPException(status_code=409, detail=_msg(lang,
                "ఇంటి డబ్బు పక్కన పెట్టాక మిగిలిన పరిమితికి ఈ ప్లాన్ సరిపోదు.",
                "घर की रकम अलग रखने के बाद बची सीमा में यह योजना नहीं आती।",
                "This plan needs more working capital than remains after your confirmed household reserve."))
    row_values = dict(
        founder_id=founder_id, scenario_name=plan.scenario_name, scenario_type="cofounder_profit",
        business_category=pack.business_category, economic_archetype=out.economic_archetype,
        unit_label=out.unit_label, offering_name=plan.scenario_name, entry_mode="start_new",
        inputs_json=values, outputs_json={
            **{k: str(v) for k, v in out.to_decimal_map().items()},
            "fulfilled_meals":out.fulfilled_meals, "fulfilled_units":out.fulfilled_units,
            "break_even_units":out.break_even_units,
        }, engine_version="2.0.0-decimal",
    )
    if scope_id is None:
        # Legacy callers have no durable operation identifier. Do not merge
        # independently approved scenarios just because their inputs match.
        row = FinancialScenario(**row_values)
        session.add(row)
        await session.flush()
    else:
        row = (await session.execute(pg_insert(FinancialScenario).values(id=scope_id, **row_values)
            .on_conflict_do_nothing(index_elements=[FinancialScenario.id])
            .returning(FinancialScenario))).scalar_one_or_none()
        if row is None:
            previous = await saved()
            if previous is None:
                raise _money_conflict()
            return previous
    session.add(AuditEvent(
        founder_id=founder_id, event_type="cofounder_profit_saved", entity_type="financial_scenarios",
        entity_id=str(row.id), operation_id=operation_id,
        payload_json={"actual_profit_inr":str(out.actual_profit_inr)},
    ))
    return row.id, out.actual_profit_inr


def _setup_venture_conflict() -> SahayakError:
    return SahayakError(
        code="VENTURE_SETUP_CONFLICT",
        message_en="This business approval is already recorded or has changed. Open My Business and review it before trying again.",
        message_te="ఈ వ్యాపార ఆమోదం ఇప్పటికే సేవ్ అయింది లేదా మారింది. మళ్లీ ప్రయత్నించే ముందు నా వ్యాపారం చూడండి.",
        message_hi="यह कारोबार मंज़ूरी पहले से दर्ज है या बदल गई है। फिर कोशिश करने से पहले मेरा कारोबार देखें।",
        status_code=409,
    )


def _setup_venture_digest(setup, savings, reserve) -> str:
    reviewed = setup.model_dump(mode="json", exclude={"venture_operation_id"})
    # Decimal equivalence across JSON number/string and differing trailing zeroes.
    reviewed.update(
        daily_hours=format(setup.daily_hours.normalize(), "f"),
        total_savings_inr=str(savings),
        household_reserve_inr=str(reserve),
    )
    encoded = json.dumps(reviewed, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(("sahayak.legacy-setup.v1\0" + encoded).encode()).hexdigest()


async def _prior_setup_venture(session, founder_id, venture_id, digest):
    row = (await session.execute(select(VentureCase).where(
        VentureCase.founder_id == founder_id, VentureCase.venture_id == venture_id,
    ).with_for_update())).scalar_one_or_none()
    if row is None:
        return None
    rev = (await session.execute(select(VentureCaseRevision).where(
        VentureCaseRevision.founder_id == founder_id,
        VentureCaseRevision.venture_id == venture_id,
        VentureCaseRevision.case_revision == 1,
    ))).scalar_one_or_none()
    snapshot = rev.snapshot_json if rev is not None else {}
    if (row.status != "active" or row.case_revision != 1 or rev is None
            or rev.event_kind != "created"
            or snapshot.get("legacy_setup_digest") != digest):
        raise _setup_venture_conflict()
    try:
        prior_limit = quantize_inr(snapshot["approval_business_limit_inr"])
    except (KeyError, TypeError, ValueError, ArithmeticError):
        raise _setup_venture_conflict() from None
    if not prior_limit.is_finite() or prior_limit < ZERO:
        raise _setup_venture_conflict()
    return prior_limit


async def _create_setup_venture(session, founder_id, venture_id, setup, pack, digest, limit):
    now = datetime.now(UTC)
    entry = "existing_operator" if setup.entry_mode == "already_running" else "challenge_idea"
    facts = {
        "offering_name": setup.offering_name,
        "business_category": pack.business_category,
        "unit_label": setup.unit_label or pack.unit_label,
        "daily_hours": format(setup.daily_hours.normalize(), "f"),
        "skills": list(setup.skills),
        "equipment": list(setup.equipment),
    }
    case = VentureCase(
        id=uuid4(), founder_id=founder_id, venture_id=venture_id, label=setup.offering_name.strip(),
        entry_mode=entry, business_category=pack.business_category, status="active",
        case_revision=1, confirmed_facts_json=facts, withdrawn_dependencies_json=[],
        work_place=None, sell_place=None, channel=None, authored_text=None,
        created_at=now, updated_at=now,
    )
    session.add(case)
    await session.flush()
    snapshot = {
        "label": case.label, "entry_mode": entry, "business_category": case.business_category,
        "status": "active", "case_revision": 1, "work_place": None, "sell_place": None,
        "channel": None, "confirmed_fact_keys": sorted(facts), "withdrawn_count": 0,
        "legacy_setup_digest": digest, "approval_business_limit_inr": str(limit),
    }
    session.add(VentureCaseRevision(
        id=uuid4(), founder_id=founder_id, venture_id=venture_id, case_revision=1,
        event_kind="created", changed_fields_json=sorted(snapshot), snapshot_json=snapshot,
        created_at=now,
    ))
    session.add(AuditEvent(
        founder_id=founder_id, event_type="venture_case_created", entity_type="venture_cases",
        entity_id=str(venture_id), operation_id=str(setup.venture_operation_id),
        payload_json={"case_revision": 1, "entry_mode": entry, "source": "legacy_business_setup",
                      "setup_digest": digest},
    ))


@router.post(
    "/apply",
    dependencies=[Depends(rate_limit_dependency("cofounder.apply", max_requests=40))],
    response_model=CoFounderApplyResponse,
    summary="One-tap atomic approval for Co-Founder Business Setup, Profit Plan, or Ledger Entry",
)
async def apply_cofounder_proposal(
    payload: CoFounderApplyRequest,
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
    request: Request = None,
) -> CoFounderApplyResponse:
    lang = resolve_request_language(payload.language_code, accept_language, default="te")
    # Reject personal government IDs before any write; do not echo the offending input.
    if _contains_private_field(payload.model_dump(mode="python")):
        raise HTTPException(status_code=422, detail="Do not include personal government ID numbers.")
    can_persist = founder_id is not None and not payload.practice_mode
    if can_persist:
        if request is None or request.headers.get("X-Sahayak-Audience", "").strip().lower() != "adult":
            raise SahayakError(code="AUDIENCE_RESTRICTED", status_code=403,
                message_en="Choose adult mode before saving actual business records.",
                message_te="నిజమైన వ్యాపార వివరాలు సేవ్ చేయడానికి పెద్దల మోడ్ ఎంచుకోండి.",
                message_hi="असली कारोबार रिकॉर्ड सेव करने से पहले वयस्क मोड चुनें।")
        require_adult_audience(request)
        require_writes_allowed(request, founder_id)

    if payload.apply_type == "business_setup":
        setup = payload.business_setup
        if setup is None:
            raise SahayakError(
                code="MISSING_BUSINESS_SETUP",
                message_en="business_setup payload is required.",
                message_te="వ్యాపార వివరాలు అవసరం.",
                message_hi="व्यापार विवरण आवश्यक है।",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        require_domain_enabled(setup.business_category)
        pack = get_domain_pack(setup.business_category)
        savings = quantize_inr(setup.total_savings_inr)
        reserve = quantize_inr(setup.household_reserve_inr)
        limit = compute_business_limit(total_savings=savings, household_reserve=reserve)

        venture_id = None
        digest = None
        if setup.venture_operation_id is not None and can_persist and founder_id is not None:
            if os.getenv("RENDER_AUTH_TEST_MODE") or get_settings().staging_demo_enabled:
                raise SahayakError(code="VENTURE_SETUP_UNAVAILABLE", status_code=403,
                    message_en="A real business cannot be saved in this test or demo.",
                    message_te="ఈ పరీక్షలో నిజమైన వ్యాపారం సేవ్ చేయలేరు.",
                    message_hi="इस परीक्षण में असली कारोबार सेव नहीं हो सकता।")
            if reserve > savings:
                raise SahayakError(code="CAPITAL_REVIEW_REQUIRED", status_code=422,
                    message_en="Household reserve cannot exceed your total reported savings. Review the amounts.",
                    message_te="ఇంటి కోసం ఉంచే మొత్తం మీ పొదుపు కంటే ఎక్కువ కాకూడదు. మొత్తాలు సరిచూడండి.",
                    message_hi="घर के लिए रखी राशि कुल बचत से अधिक नहीं हो सकती। रकम जाँचें।")
            if not 1 <= len(setup.offering_name.strip()) <= 80:
                raise SahayakError(code="VENTURE_LABEL_REVIEW", status_code=422,
                    message_en="Please use a business name of 80 characters or less.",
                    message_te="దయచేసి 80 అక్షరాలకు మించని వ్యాపార పేరు ఇవ్వండి.",
                    message_hi="कृपया 80 अक्षरों तक का कारोबार नाम दें।")
            venture_id = uuid5(NAMESPACE_URL,
                f"sahayakai:legacy-business-setup:v1:{founder_id}:{setup.venture_operation_id}")
            digest = _setup_venture_digest(setup, savings, reserve)

        if can_persist and founder_id is not None:
            scope = (founder_venture_rls_transaction(founder_id, venture_id)
                     if venture_id is not None else founder_rls_transaction(founder_id))
            async with scope as session:
                if venture_id is not None:
                    await ensure_founder_exists_in_tx(session, founder_id)
                    await lock_owner_ledger(session, founder_id)
                    prior_limit = await _prior_setup_venture(session, founder_id, venture_id, digest)
                    if prior_limit is not None:
                        return CoFounderApplyResponse(
                            applied=True, persisted_remotely=True, apply_type="business_setup",
                            venture_id=venture_id, venture_case_revision=1,
                            message=_msg(lang, "వ్యాపారం ఇప్పటికే సేవ్ అయింది.",
                                         "कारोबार पहले से सेव है।", "Business already saved."),
                            total_savings_inr=savings, household_reserve_inr=reserve,
                            business_limit_inr=prior_limit,
                        )
                existing = await _confirmed_firewall(session, founder_id, for_update=True)
                if existing is not None:
                    saved_savings, saved_reserve, saved_limit = _firewall_values(existing)
                    if savings != saved_savings or reserve != saved_reserve:
                        raise HTTPException(status_code=409, detail=_msg(lang,
                            "ఇంటి భద్రత కోసం సేవ్ చేసిన పరిమితులు మారాయి. సరిచూసి మళ్లీ ప్రారంభించండి.",
                            "घर की बचत की तय सीमा अलग है। पहले उसे जाँचकर फिर शुरू करें।",
                            "This setup differs from your confirmed household protection. Review your capital settings first."))
                    limit = min(limit, saved_limit)
                await ensure_founder_exists_in_tx(session, founder_id)
                bp_fact = await _upsert_context_fact_in_tx(
                    session,
                    founder_id=founder_id,
                    fact_key="business_profile",
                    fact_value={
                        "business_category": pack.business_category,
                        "economic_archetype": pack.economic_archetype,
                        "unit_label": setup.unit_label or pack.unit_label,
                        "offering_name": setup.offering_name,
                        "entry_mode": setup.entry_mode,
                        "daily_hours": str(setup.daily_hours),
                        "skills": setup.skills,
                        "equipment": setup.equipment,
                    },
                    fact_status="confirmed",
                    provenance="founder_cofounder_approved",
                    business_category=pack.business_category,
                    economic_archetype=pack.economic_archetype,
                    unit_label=setup.unit_label or pack.unit_label,
                    offering_name=setup.offering_name,
                    entry_mode=setup.entry_mode,
                )
                session.add(
                    AuditEvent(
                        founder_id=founder_id,
                        event_type=TYPED_PROFILE_REVIEW_EVENT,
                        entity_type="founder_context",
                        entity_id=str(bp_fact.id),
                        payload_json={"fact_key": "business_profile", "version": bp_fact.version},
                    )
                )
                await _upsert_context_fact_in_tx(
                    session,
                    founder_id=founder_id,
                    fact_key="capital_firewall",
                    fact_value={
                        "total_savings_inr": str(savings),
                        "household_reserve_inr": str(reserve),
                        "business_limit_inr": str(limit),
                    },
                    fact_status="confirmed",
                    provenance="founder_cofounder_approved",
                    business_category=pack.business_category,
                    economic_archetype=pack.economic_archetype,
                    unit_label=setup.unit_label or pack.unit_label,
                    offering_name=setup.offering_name,
                    entry_mode=setup.entry_mode,
                    typed_cap_review=True,
                )
                if venture_id is not None:
                    await _create_setup_venture(
                        session, founder_id, venture_id, setup, pack, digest, limit,
                    )

        return CoFounderApplyResponse(
            applied=True,
            persisted_remotely=can_persist,
            apply_type="business_setup",
            venture_id=venture_id,
            venture_case_revision=1 if venture_id is not None else None,
            message=_msg(
                lang,
                f"'{setup.offering_name}' నా వ్యాపారంలో సేవ్ అయింది ✓. సురక్షిత వ్యాపార బడ్జెట్ ₹{limit}.",
                f"'{setup.offering_name}' मेरे बिज़नेस में सेव हो गया ✓। सुरक्षित व्यापार बजट ₹{limit}।",
                f"'{setup.offering_name}' saved to My Business ✓. Safe business budget: ₹{limit}.",
            ) if can_persist else _local_approval(lang, payload.practice_mode),
            total_savings_inr=savings,
            household_reserve_inr=reserve,
            business_limit_inr=limit,
        )

    if payload.apply_type == "profit_plan":
        plan = payload.profit_plan
        if plan is None:
            raise SahayakError(
                code="MISSING_PROFIT_PLAN",
                message_en="profit_plan payload is required.",
                message_te="లాభ అంచనా వివరాలు అవసరం.",
                message_hi="मुनाफा योजना विवरण आवश्यक है।",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        # A reviewed actual profit record must not turn unreported inputs
        # into default hours or zero costs/wastage. Explicit zero remains valid.
        if can_persist and not {
            "founder_hours_per_day", "fixed_daily_overhead_inr", "wastage_percent",
        }.issubset(plan.model_fields_set):
            raise SahayakError(
                code="PROFIT_REVIEW_REQUIRED",
                message_en="Review working hours, daily overhead and wastage before saving. Enter zero for costs or wastage if none.",
                message_te="సేవ్ చేసే ముందు పని గంటలు, రోజువారీ అదనపు ఖర్చులు, వృథా వివరాలు నిర్ధారించండి. ఖర్చులు లేదా వృథా లేకపోతే సున్నా నమోదు చేయండి.",
                message_hi="सेव करने से पहले काम के घंटे, रोज़ का अतिरिक्त खर्च और बर्बादी की पुष्टि करें। खर्च या बर्बादी न हो तो शून्य भरें।",
                status_code=422,
            )
        require_domain_enabled(plan.business_category)
        pack = get_domain_pack(plan.business_category)
        business_limit = Decimal("4000.00")
        if can_persist and founder_id is not None:
            async with founder_rls_transaction(founder_id) as session:
                await ensure_founder_exists_in_tx(session, founder_id)
                fw = await _confirmed_firewall(session, founder_id, for_update=False)
                if fw is not None:
                    _, _, business_limit = _firewall_values(fw)
                out = calculate_financial_scenario(
                    FinanceScenarioInput(
                        selling_price_per_meal_inr=quantize_inr(plan.selling_price_per_unit_inr),
                        ingredient_cost_per_meal_inr=quantize_inr(plan.unit_cost_inr),
                        daily_meals=plan.units_per_day,
                        founder_hours_per_day=quantize_inr(plan.founder_hours_per_day),
                        fixed_daily_overhead_inr=quantize_inr(plan.fixed_daily_overhead_inr),
                        wastage_percent=quantize_inr(plan.wastage_percent),
                        business_limit_inr=business_limit,
                        economic_archetype=plan.economic_archetype or pack.economic_archetype,
                        business_category=pack.business_category,
                        unit_label=plan.unit_label or pack.unit_label,
                    )
                )
                scenario_id, actual_profit = await _save_profit_approval(session, founder_id, plan, pack, out, lang)
        else:
            out = calculate_financial_scenario(
                FinanceScenarioInput(
                    selling_price_per_meal_inr=quantize_inr(plan.selling_price_per_unit_inr),
                    ingredient_cost_per_meal_inr=quantize_inr(plan.unit_cost_inr),
                    daily_meals=plan.units_per_day,
                    founder_hours_per_day=quantize_inr(plan.founder_hours_per_day),
                    fixed_daily_overhead_inr=quantize_inr(plan.fixed_daily_overhead_inr),
                    wastage_percent=quantize_inr(plan.wastage_percent),
                    business_limit_inr=business_limit,
                    economic_archetype=plan.economic_archetype or pack.economic_archetype,
                    business_category=pack.business_category,
                    unit_label=plan.unit_label or pack.unit_label,
                )
            )
            scenario_id, actual_profit = None, out.actual_profit_inr
        return CoFounderApplyResponse(
            applied=True,
            persisted_remotely=can_persist,
            apply_type="profit_plan",
            scenario_id=scenario_id,
            actual_profit_inr=actual_profit,
            message=_msg(
                lang,
                f"లాభ అంచనా సేవ్ అయింది ✓. రోజువారీ నికర లాభం ₹{actual_profit}.",
                f"मुनाफा जाँच सेव हो गई ✓। रोज़ाना असली मुनाफा ₹{actual_profit}।",
                f"Profit check saved to My Business ✓. Verified daily profit: ₹{actual_profit}.",
            ) if can_persist else _local_approval(lang, payload.practice_mode),
        )

    # money_entry (strict preview-hash binding when authenticated!)
    entry = payload.money_entry
    if entry is None:
        raise SahayakError(
            code="MISSING_MONEY_ENTRY",
            message_en="money_entry payload is required.",
            message_te="డబ్బు ఎంట్రీ వివరాలు అవసరం.",
            message_hi="लेन-देन विवरण आवश्यक है।",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    amt = quantize_inr(entry.amount_inr)
    action_label = localize_action_type(entry.action_type, lang)

    if not can_persist or founder_id is None:
        return CoFounderApplyResponse(
            applied=True,
            persisted_remotely=False,
            apply_type="money_entry",
            message=_local_approval(lang, payload.practice_mode),
        )

    if entry.action_type == "order_cancel":
        # A ledger reversal must link to the original saved transaction/order.
        # This request has no such target; use the order cancellation flow instead.
        raise HTTPException(status_code=422, detail=_msg(lang,
            "రద్దు చేయడానికి మొదట ఆర్డర్‌ను తెరవండి.",
            "रद्द करने के लिए पहले ऑर्डर खोलें।",
            "Open the saved order to cancel it."))
    if entry.action_type == "udhaar_sale":
        require_feature("ENABLE_UDHAAR")
    if amt <= ZERO or amt > Decimal("9999999999.99"):
        raise HTTPException(status_code=422, detail=_msg(lang,
            "సరైన మొత్తాన్ని నమోదు చేయండి.", "सही रकम दर्ज करें।", "Enter a valid, positive INR amount."))
    if not entry.preview_hash:
        raise SahayakError(
            code="PREVIEW_HASH_REQUIRED",
            message_en="preview_hash is required to commit a real ledger entry.",
            message_te="సేవ్ చేయడానికి నిర్ధారణ కోడ్ అవసరం.",
            message_hi="एंट्री सेव करने के लिए सत्यापन कोड ज़रूरी है।",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if not re.fullmatch(r"[a-f0-9]{64}", entry.preview_hash):
        raise HTTPException(status_code=409, detail=_msg(lang,
            "ఎంట్రీ వివరాలు మళ్లీ సరిచూడండి.", "एंट्री का पहले दोबारा पूर्वावलोकन करें।",
            "Refresh and review the entry preview first."))
    if entry.expires_at is None or entry.expires_at.utcoffset() is None:
        raise HTTPException(status_code=422, detail=_msg(lang,
            "ఎంట్రీ వివరాలు మళ్లీ సరిచూడండి.", "एंट्री का पहले दोबारा पूर्वावलोकन करें।",
            "Refresh and review the entry preview first."))
    bound = BoundPreviewPayload(
        founder_id=founder_id,
        action_id=entry.action_id,
        action_type=entry.action_type,
        expected_record_version=entry.expected_record_version,
        amount_inr=amt,
        items=[{"item": entry.item}] if entry.item else [],
        expires_at=entry.expires_at,
    )
    valid, reason = verify_preview_binding(bound, entry.preview_hash, now=datetime.now(UTC))
    # An expired preview can read a prior receipt only if it is the same approved
    # payload recorded by this endpoint. It cannot create a new transaction.
    exact_digest = compare_digest(compute_preview_hash(bound), entry.preview_hash)

    def preview_error():
        return SahayakError(
            code="PREVIEW_HASH_INVALID",
            message_en=f"Preview confirmation failed ({reason}). Refresh and approve again.",
            message_te="వివరాలు మారాయి. మళ్లీ సరిచూసి ఆమోదించండి.",
            message_hi="विवरण बदल गया है। दोबारा जाँचकर मंज़ूर करें।",
            status_code=status.HTTP_409_CONFLICT,
        )

    async with founder_rls_transaction(founder_id) as session:
        await lock_owner_ledger(session, founder_id)
        await ensure_founder_exists_in_tx(session, founder_id)
        key = select(Transaction).where(
            Transaction.founder_id == founder_id, Transaction.operation_id == entry.operation_id,
        )

        async def receipt_for_existing(txn):
            if (txn.txn_type != entry.action_type or quantize_inr(txn.amount) != amt
                    or txn.currency != "INR" or txn.committed_status != "committed"
                    or txn.is_udhaar != (entry.action_type == "udhaar_sale")):
                raise _money_conflict()
            if not exact_digest:
                raise preview_error()
            audit = (await session.execute(select(AuditEvent).where(
                AuditEvent.founder_id == founder_id,
                AuditEvent.event_type == "cofounder_money_committed",
                AuditEvent.entity_id == str(txn.id),
                AuditEvent.operation_id == entry.operation_id,
            ).order_by(desc(AuditEvent.created_at)).limit(1))).scalar_one_or_none()
            recorded = audit.payload_json if audit is not None else {}
            digest = recorded.get("preview_digest")
            if digest is not None and not compare_digest(digest, entry.preview_hash):
                raise _money_conflict()
            if not valid and (reason != "preview_expired" or digest is None):
                raise preview_error()
            over = quantize_inr(recorded.get("over_limit_by_inr", "0"))
            warning = _msg(lang, recorded.get("warning_te") or "",
                           recorded.get("warning_hi") or "", recorded.get("warning_en") or "") or None
            return _money_receipt(txn, lang, repeated=True,
                                  warn=bool(recorded.get("capital_reserve_warning")), over_by=over, warning=warning)

        existing = (await session.execute(key)).scalar_one_or_none()
        if existing is not None:
            return await receipt_for_existing(existing)
        if not valid:
            raise preview_error()
        warn, over_by, warn_te, warn_en, warn_hi = await _evaluate_reserve_warning(
            session, founder_id=founder_id, action_type=entry.action_type, amount_inr=amt,
        )
        # The uniqueness constraint also handles collisions with other ledger
        # entry paths. No ORM insert that relies on an unsynchronized precheck.
        txn = (await session.execute(pg_insert(Transaction).values(
            founder_id=founder_id, operation_id=entry.operation_id,
            txn_type=entry.action_type, amount=amt, currency="INR", committed_status="committed",
            is_udhaar=(entry.action_type == "udhaar_sale"), counterparty_label=entry.counterparty_label,
            note=entry.note or entry.item or action_label,
        ).on_conflict_do_nothing(constraint="uq_transactions_founder_operation")
            .returning(Transaction))).scalar_one_or_none()
        if txn is None:
            existing = (await session.execute(key)).scalar_one_or_none()
            if existing is None:
                raise _money_conflict()
            return await receipt_for_existing(existing)
        session.add(AuditEvent(
            founder_id=founder_id, event_type="cofounder_money_committed", entity_type="transactions",
            entity_id=str(txn.id), operation_id=entry.operation_id,
            payload_json={"action_type":txn.txn_type, "amount_inr":str(txn.amount),
                          "preview_digest":entry.preview_hash, "capital_reserve_warning":warn,
                          "over_limit_by_inr":str(over_by), "warning_te":warn_te,
                          "warning_hi":warn_hi, "warning_en":warn_en},
        ))
        warning = _msg(lang, warn_te or "", warn_hi or "", warn_en or "") or None
        return _money_receipt(txn, lang, warn=warn, over_by=over_by, warning=warning)

# Registered only on the interpretation endpoint: bounded raw JSON before the
# normal FastAPI DTO parser. Duplicate keys and malformed inputs must not be
# normalized into a valid consent or reflected to the caller.
from app.core.config import Settings  # noqa: E402
from app.core.security import get_current_founder_id  # noqa: E402
from app.schemas.founder_turn_interpretation import FTInput, FTManual, FTProposal, FTReady  # noqa: E402
from app.services.cofounder import founder_turn_interpretation as _ft  # noqa: E402
from app.services.gateways.interfaces import StrictFounderTurnGateway, strict_founder_json  # noqa: E402


class _FounderInterpretationRoute(_PrivateCoFounderRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def private(request: Request):
            try:
                raw = bytearray()
                async for part in request.stream():
                    if len(raw) + len(part) > 2048:
                        raise ValueError("size")
                    raw.extend(part)
                if request.method == "POST":
                    if request.headers.get("content-type", "").split(";", 1)[0].lower() != "application/json":
                        raise ValueError("format")
                    strict_founder_json(bytes(raw), 2048)
                elif raw:
                    raise ValueError("unexpected body")
                request._body = bytes(raw)  # cache bounded original for FastAPI's typed validation
            except (ValueError, RecursionError):
                return JSONResponse(status_code=422, content={"detail":"Invalid interpretation request."},
                                    headers={"Cache-Control":"no-store"})
            response = await handle(request)
            response.headers["Cache-Control"] = "no-store"
            return response
        return private


_ft_router = APIRouter(route_class=_FounderInterpretationRoute)


def _ft_extra(request):
    # Model overrides and query parameters do not belong to this route.
    return bool(request.url.query) or any(k.startswith("x-") and
        ("model" in k or "provider" in k or "purpose" in k) for k in request.headers)


@_ft_router.get("/founder-turn/interpretation", response_model=FTReady | FTManual)
async def founder_turn_readiness(request: Request, _owner: Annotated[UUID, Depends(get_current_founder_id)],
        cfg: Annotated[Settings, Depends(get_settings)],
        supplier: Annotated[StrictFounderTurnGateway | None, Depends(_ft.get_founder_turn_supplier)]):
    return FTManual() if _ft_extra(request) else _ft.readiness(cfg, supplier)


@_ft_router.post("/founder-turn/interpretation", response_model=FTProposal | FTManual)
async def founder_turn_interpretation(body: FTInput, request: Request,
        _owner: Annotated[UUID, Depends(get_current_founder_id)], cfg: Annotated[Settings, Depends(get_settings)],
        supplier: Annotated[StrictFounderTurnGateway | None, Depends(_ft.get_founder_turn_supplier)]):
    if _ft_extra(request):
        return FTManual()
    # Body already consumed. Monitor the ASGI disconnect alongside the single
    # cooperative call, and always join/cancel both tasks before returning.
    async def disconnected():
        while True:
            if (await request.receive())["type"] == "http.disconnect":
                return

    if await request.is_disconnected():
        return FTManual()
    watch = asyncio.create_task(disconnected())
    work = asyncio.create_task(_ft.interpret(cfg, body, supplier))
    try:
        done, _ = await asyncio.wait((watch, work), return_when=asyncio.FIRST_COMPLETED)
        return FTManual() if watch in done else work.result()
    finally:
        for child in (work, watch):
            if not child.done():
                child.cancel()
        await asyncio.gather(work, watch, return_exceptions=True)


router.include_router(_ft_router)

