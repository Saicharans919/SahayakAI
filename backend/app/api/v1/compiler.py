"""Spoken Business Action Compiler: ASR fallback, audio upload, preview, commit & reversal."""

import hashlib
import json
import time
from collections import OrderedDict
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, File, Form, Header, Path, Request, UploadFile, status
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy import desc, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import load_only

from app.api.v1.context import (
    checked_cap_basis,
    current_cap_context_rows,
    get_active_business_profile_in_tx,
)
from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_feature
from app.core.guardrails import (
    deny_unreviewed_trial_speech,
    require_egress_allowed,
    require_writes_allowed,
)
from app.core.language import (
    localize_action_type,
    native_script_lock_instruction,
    normalize_bcp47_lang,
    resolve_request_language,
    sanitize_tts_text,
)
from app.core.ledger import (
    compute_net_expense_spent_inr,
    is_owner_operation_conflict,
    lock_owner_ledger,
)
from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_current_founder_id, get_optional_founder_id
from app.core.trace_store import record_pipeline_trace
from app.core.uploads import DEFAULT_MAX_AUDIO_BYTES, read_bounded_upload
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.founder import Consent, FounderContext
from app.prompts.loader import render_prompt
from app.schemas.domain import (
    ActionCommitRequest,
    ActionCommitResponse,
    ActionDraftRequest,
    ActionDraftResponse,
    ActionPreviewRequest,
    ActionRejectRequest,
    ActionRejectResponse,
    ActionReverseRequest,
    ActionReverseResponse,
    BoundPreviewResponse,
    ExpenseRecoveryStatusRequest,
    ExpenseRecoveryStatusResponse,
    OperationStatusResponse,
    TranscribeRequest,
    TranscribeResponse,
    TTSSynthesizeRequest,
    TTSSynthesizeResponse,
    VoiceTurnResponse,
)
from app.services.compiler.binding import (
    BoundPreviewPayload,
    compute_preview_hash,
    verify_preview_binding,
)
from app.services.compiler.pipeline import (
    build_drafts_from_llm_or_fallback,
    extract_spoken_drafts,
    is_cancel_utterance,
)
from app.services.compiler.recovery_proof import SCHEME as RECOVERY_SCHEME
from app.services.compiler.recovery_proof import expense_recovery_digest
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import (
    ZERO,
    check_capital_reserve_impact,
    quantize_inr,
)
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.gateways.factory import get_llm_gateway, get_speech_adapter, get_tts_adapter
from app.services.gateways.interfaces import TTSSynthesisResult
from app.services.gateways.mock_adapters import MockSpeechAdapter, MockTTSAdapter
from app.services.gateways.providers import ConfiguredModelGateway

router = APIRouter(prefix="/compiler", tags=["compiler"])

_PREVIEW_TTL_MINUTES = 10
_TTS_CACHE: OrderedDict[tuple[str, bool, str], TTSSynthesisResult] = OrderedDict()
_TTS_CACHE_MAX = 256
_ALLOWED_VOICE_ACTION_TYPES = frozenset(
    {"sale", "expense", "advance", "udhaar_sale", "owner_draw", "order_cancel"}
)


def clear_tts_cache() -> None:
    _TTS_CACHE.clear()


def get_tts_cache_stats() -> dict[str, int]:
    """Return current in-memory TTS LRU cache occupancy for /qa preflight."""
    return {"entries": len(_TTS_CACHE), "max_entries": _TTS_CACHE_MAX}


async def _require_voice_consent_if_authenticated(founder_id: UUID | None) -> None:
    if founder_id is None:
        return
    async with founder_rls_transaction(founder_id) as session:
        latest = (
            await session.execute(
                select(Consent)
                .where(
                    Consent.founder_id == founder_id,
                    Consent.purpose == "voice_transcription",
                )
                .order_by(desc(Consent.created_at))
                .limit(1)
            )
        ).scalar_one_or_none()
        if latest is None or latest.status != "granted":
            raise SahayakError(
                code="VOICE_CONSENT_REQUIRED",
                message_en=(
                    "Active voice transcription consent is required. Grant 'voice_transcription' "
                    "consent in Privacy settings before recording."
                ),
                message_te=(
                    "వాయిస్ రికార్డింగ్ అనుమతి అవసరం. దయచేసి గోప్యతా సెట్టింగ్స్‌లో "
                    "వాయిస్ అనుమతి ఇవ్వండి."
                ),
                message_hi=(
                    "आवाज़ लिखने की सक्रिय अनुमति ज़रूरी है। रिकॉर्ड करने से पहले गोपनीयता सेटिंग्स में "
                    "आवाज़ की अनुमति चालू करें।"
                ),
                status_code=status.HTTP_403_FORBIDDEN,
            )


async def _expense_budget_review(
    session,  # type: ignore[no-untyped-def]
    *,
    founder_id: UUID,
    action_type: str,
    amount_inr: Decimal,
) -> tuple[bool, Decimal, str | None, str | None, str | None, bool | None]:
    if action_type != "expense":
        return False, ZERO, None, None, None, None

    query = current_cap_context_rows(founder_id, keys=("capital_firewall",)).options(load_only(
        FounderContext.id, FounderContext.fact_key, FounderContext.version,
        FounderContext.status, FounderContext.fact_value,
    )).limit(2)
    rows = (await session.execute(query)).all()
    basis = checked_cap_basis(*rows[0]) if len(rows) == 1 else None
    if basis is None:
        # This is not a measured zero or an over-budget finding.
        return False, ZERO, None, None, None, True
    _, _, business_limit = basis
    spent_so_far = await compute_net_expense_spent_inr(session, founder_id=founder_id)
    impact = check_capital_reserve_impact(
        business_limit=business_limit,
        spent_so_far=spent_so_far,
        proposed_expense=amount_inr,
    )
    if not impact.exceeds_business_limit:
        return False, ZERO, None, None, None, False

    warn_en = (
        f"Capital Reserve Warning: This expense exceeds your ₹{business_limit} business limit "
        f"by ₹{impact.over_limit_by_inr}. You can still record this real expense."
    )
    warn_te = (
        f"హెచ్చరిక: ఈ ఖర్చు మీ ₹{business_limit} వ్యాపార పరిమితిని "
        f"₹{impact.over_limit_by_inr} మించిపోయింది. అయినప్పటికీ నిజమైన ఖర్చును నమోదు చేయవచ్చు."
    )
    warn_hi = (
        f"चेतावनी: यह खर्च आपकी ₹{business_limit} व्यापार सीमा से "
        f"₹{impact.over_limit_by_inr} अधिक है। फिर भी आप यह असली खर्च दर्ज कर सकते हैं।"
    )
    return True, impact.over_limit_by_inr, warn_te, warn_en, warn_hi, False


async def _evaluate_reserve_warning(
    session,
    *,
    founder_id: UUID,
    action_type: str,
    amount_inr: Decimal,
) -> tuple[bool, Decimal, str | None, str | None, str | None]:
    """Compatibility surface: only a witnessed numeric overage is a legacy warning."""
    result = await _expense_budget_review(
        session, founder_id=founder_id, action_type=action_type, amount_inr=amount_inr
    )
    return result[:5]


@router.post(
    "/transcribe",
    dependencies=[Depends(deny_unreviewed_trial_speech), Depends(rate_limit_dependency("compiler.transcribe", max_requests=30))],
    response_model=TranscribeResponse,
    summary="Transcribe code-mixed speech with automatic keypad fallback on ASR outage (A17)",
)
async def transcribe_speech(
    payload: TranscribeRequest,
    request: Request,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> TranscribeResponse:
    require_egress_allowed(request, purpose="voice_transcription")
    await _require_voice_consent_if_authenticated(founder_id)
    effective_hint = (
        "unknown"
        if payload.language_hint == "unknown"
        else normalize_bcp47_lang(
            payload.language_hint,
            default=normalize_bcp47_lang(accept_language, default="te-IN"),
        )
    )
    t0 = time.perf_counter()
    adapter = (
        MockSpeechAdapter(simulate_outage=True)
        if payload.simulate_outage
        else get_speech_adapter(model_override=models.asr_model)
    )
    try:
        result = await adapter.transcribe(
            payload.audio_text_stub.encode("utf-8"),
            language_hint=effective_hint,
        )
        record_pipeline_trace(
            stage="compiler.transcribe",
            asr_model=models.asr_model,
            llm_model=models.llm_model,
            tts_model=models.tts_model,
            vlm_model=models.vlm_model,
            latency_ms=int((time.perf_counter() - t0) * 1000),
            payload={
                "transcript_len": len(result.transcript or ""),
                "language_code": result.language_code,
                "provider": result.provider,
                "detected_number_count": len(result.detected_numbers),
                "status": "ok",
            },
        )
        return TranscribeResponse(
            transcript=result.transcript,
            confidence=result.confidence,
            language_code=result.language_code,
            detected_numbers=[n.model_dump() for n in result.detected_numbers],
            requires_readback_confirmation=result.requires_readback_confirmation,
            fallback_required=False,
            fallback_mode="none",
            provider=result.provider,
            message_te="మాట విజయవంతంగా వినబడింది. దయచేసి మొత్తాన్ని సరిచూడండి.",
            message_en="Speech captured cleanly. Please verify the readback amount.",
            message_hi="आपकी बात स्पष्ट सुनी गई। कृपया राशि की जाँच करें।",
        )
    except RuntimeError:
        return TranscribeResponse(
            transcript=None,
            confidence=None,
            language_code=payload.language_hint,
            detected_numbers=[],
            requires_readback_confirmation=True,
            fallback_required=True,
            fallback_mode="keypad",
            provider=adapter.provider_name,
            message_te="వాయిస్ సేవ తాత్కాలికంగా అందుబాటులో లేదు. దయచేసి కీప్యాడ్ ద్వారా నమోదు చేయండి.",
            message_en="Voice service temporarily unavailable. Please use the keypad fallback.",
            message_hi="आवाज़ सेवा अभी उपलब्ध नहीं है। कृपया कीपैड से राशि दर्ज करें।",
        )


@router.post(
    "/transcribe-audio",
    dependencies=[Depends(deny_unreviewed_trial_speech), Depends(rate_limit_dependency("compiler.transcribe_audio", max_requests=30))],
    response_model=TranscribeResponse,
    summary=(
        "Upload audio file/clip for code-mixed ASR transcription "
        "(supports language_hint='unknown')"
    ),
)
async def transcribe_uploaded_audio(
    request: Request,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    file: UploadFile = File(...),
    language_hint: str = Form(default="unknown"),
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> TranscribeResponse:
    require_egress_allowed(request, purpose="voice_transcription")
    await _require_voice_consent_if_authenticated(founder_id)
    effective_hint = (
        "unknown"
        if language_hint == "unknown"
        else normalize_bcp47_lang(
            language_hint,
            default=normalize_bcp47_lang(accept_language, default="te-IN"),
        )
    )
    t0 = time.perf_counter()
    raw_bytes = await read_bounded_upload(
        file,
        max_bytes=DEFAULT_MAX_AUDIO_BYTES,
        media_label_en="audio recording",
        media_label_te="ఆడియో రికార్డింగ్",
        media_label_hi="ऑडियो रिकॉर्डिंग",
        error_code="AUDIO_TOO_LARGE",
    )
    adapter = get_speech_adapter(model_override=models.asr_model)
    try:
        result = await adapter.transcribe(
            raw_bytes,
            language_hint=effective_hint,
            mime_type=file.content_type or "audio/wav",
        )
        record_pipeline_trace(
            stage="compiler.transcribe_audio",
            asr_model=models.asr_model,
            llm_model=models.llm_model,
            tts_model=models.tts_model,
            vlm_model=models.vlm_model,
            latency_ms=int((time.perf_counter() - t0) * 1000),
            payload={
                "byte_count": len(raw_bytes),
                "language_hint": language_hint,
                "transcript_len": len(result.transcript or ""),
                "provider": result.provider,
                "status": "ok",
            },
        )
        return TranscribeResponse(
            transcript=result.transcript,
            confidence=result.confidence,
            language_code=result.language_code,
            detected_numbers=[n.model_dump() for n in result.detected_numbers],
            requires_readback_confirmation=result.requires_readback_confirmation,
            fallback_required=False,
            fallback_mode="none",
            provider=result.provider,
            message_te="ఆడియో విజయవంతంగా వినబడింది. దయచేసి మొత్తాన్ని సరిచూడండి.",
            message_en="Audio transcribed cleanly. Please verify the readback amount.",
            message_hi="ऑडियो स्पष्ट सुना गया। कृपया राशि की जाँच करें।",
        )
    except RuntimeError:
        return TranscribeResponse(
            transcript=None,
            confidence=None,
            language_code=language_hint,
            detected_numbers=[],
            requires_readback_confirmation=True,
            fallback_required=True,
            fallback_mode="keypad",
            provider=adapter.provider_name,
            message_te="వాయిస్ సేవ అందుబాటులో లేదు. కీప్యాడ్ ద్వారా నమోదు చేయండి.",
            message_en="Voice service unavailable. Please use the keypad fallback.",
            message_hi="आवाज़ सेवा उपलब्ध नहीं है। कृपया कीपैड से राशि दर्ज करें।",
        )


@router.post(
    "/tts",
    dependencies=[Depends(deny_unreviewed_trial_speech), Depends(rate_limit_dependency("compiler.tts", max_requests=40))],
    response_model=TTSSynthesizeResponse,
    summary="Synthesize regional TTS playback with LRU cache & browser fallback on 429/error",
)
async def synthesize_tts_playback(
    payload: TTSSynthesizeRequest,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> TTSSynthesizeResponse:
    t0 = time.perf_counter()
    norm_lang = normalize_bcp47_lang(
        payload.language_code,
        default=normalize_bcp47_lang(accept_language, default="te-IN"),
    )
    sanitized_text = sanitize_tts_text(payload.text, norm_lang)
    cache_key = (
        norm_lang,
        bool(payload.slow_mode),
        hashlib.sha256(sanitized_text.encode("utf-8")).hexdigest(),
    )
    cached = _TTS_CACHE.get(cache_key)
    if cached is not None:
        _TTS_CACHE.move_to_end(cache_key)
        return TTSSynthesizeResponse(
            audio_base64=cached.audio_base64,
            mime_type=cached.mime_type,
            language_code=cached.language_code,
            char_count=cached.char_count,
            provider=f"cache:{cached.provider}",
            slow_mode=cached.slow_mode,
            fallback_to_browser=cached.fallback_to_browser,
        )

    adapter = get_tts_adapter(model_override=models.tts_model)
    fallback_used = False
    try:
        result = await adapter.synthesize(
            sanitized_text,
            language_code=norm_lang,
            slow_mode=payload.slow_mode,
        )
    except (httpx.HTTPError, RuntimeError, ValueError):
        fallback_used = True
        result = await MockTTSAdapter(model_tag=f"fallback:{models.tts_model}").synthesize(
            sanitized_text,
            language_code=norm_lang,
            slow_mode=payload.slow_mode,
        )
    if not fallback_used and result.audio_base64 and not result.fallback_to_browser:
        _TTS_CACHE[cache_key] = result
        while len(_TTS_CACHE) > _TTS_CACHE_MAX:
            _TTS_CACHE.popitem(last=False)

    record_pipeline_trace(
        stage="compiler.tts",
        asr_model=models.asr_model,
        llm_model=models.llm_model,
        tts_model=models.tts_model,
        vlm_model=models.vlm_model,
        latency_ms=int((time.perf_counter() - t0) * 1000),
        payload={
            "language_code": result.language_code,
            "slow_mode": result.slow_mode,
            "provider": result.provider,
            "char_count": result.char_count,
            "fallback_used": fallback_used,
            "fallback_to_browser": result.fallback_to_browser,
        },
    )
    return TTSSynthesizeResponse(
        audio_base64=result.audio_base64,
        mime_type=result.mime_type,
        language_code=result.language_code,
        char_count=result.char_count,
        provider=result.provider,
        slow_mode=result.slow_mode,
        fallback_to_browser=result.fallback_to_browser,
    )


@router.post(
    "/voice-turn",
    dependencies=[Depends(deny_unreviewed_trial_speech), Depends(rate_limit_dependency("compiler.voice_turn", max_requests=30))],
    response_model=VoiceTurnResponse,
    summary="Single-hop multimodal voice turn (audio -> transcript, intent, drafts, field_updates)",
)
async def handle_voice_turn(
    request: Request,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    file: UploadFile = File(...),
    language_code: str = Form(default="te"),
    active_screen: str | None = Form(default=None),
    field_schema: str | None = Form(default=None),
    business_category: str | None = Form(default=None),
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> VoiceTurnResponse:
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
    parsed_schema: dict | None = None
    if field_schema and field_schema.strip():
        try:
            loaded = json.loads(field_schema)
            if isinstance(loaded, dict):
                parsed_schema = loaded
        except Exception:
            parsed_schema = None

    category = business_category or "food"
    if founder_id is not None and business_category is None:
        async with founder_rls_transaction(founder_id) as session:
            stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
            category = stored_cat

    llm = get_llm_gateway(model_override=models.llm_model)
    llm_payload: dict | None = None
    used_provider = models.llm_model
    if isinstance(llm, ConfiguredModelGateway):
        try:
            res = await llm.generate_multimodal_voice_turn(
                audio_bytes=raw_bytes,
                mime_type=file.content_type or "audio/webm",
                language_code=lang_short,
                business_category=category,
                active_screen=active_screen,
                field_schema=parsed_schema,
            )
            if not res.structured_payload.get("dry_run") and not res.structured_payload.get(
                "parse_error"
            ):
                llm_payload = res.structured_payload
                used_provider = res.model_version
        except (httpx.HTTPError, RuntimeError, ValueError):
            llm_payload = None
            used_provider = f"fallback:{models.llm_model}"

    def _msg(te: str, hi: str, en: str) -> str:
        return te if lang_short == "te" else (hi if lang_short == "hi" else en)

    if llm_payload is not None:
        transcript = str(llm_payload.get("transcript") or "").strip()
        raw_status = str(llm_payload.get("status") or "needs_clarification").strip().lower()
        status_val = (
            raw_status
            if raw_status in ("ready", "needs_clarification", "cancel")
            else "needs_clarification"
        )
        intent = str(llm_payload.get("intent") or "unknown").strip()
        field_updates = (
            llm_payload.get("field_updates")
            if isinstance(llm_payload.get("field_updates"), dict)
            else {}
        )
        validated_drafts: list[dict] = []
        raw_drafts = llm_payload.get("drafts")
        if status_val != "cancel" and isinstance(raw_drafts, list):
            for entry in raw_drafts:
                if not isinstance(entry, dict):
                    continue
                act = str(entry.get("action_type") or "expense").strip().lower()
                if act not in _ALLOWED_VOICE_ACTION_TYPES:
                    act = "expense"
                raw_amt = str(entry.get("amount_inr") or "").replace("₹", "").replace(",", "").strip()
                try:
                    amt = quantize_inr(raw_amt)
                except Exception:
                    continue
                if amt <= ZERO:
                    continue
                validated_drafts.append(
                    {
                        "action_type": act,
                        "amount_inr": str(amt),
                        "note": str(entry.get("note") or transcript[:120]),
                    }
                )
        if status_val == "ready" and not validated_drafts and not field_updates:
            status_val = "needs_clarification"
        clar_text = (
            str(llm_payload.get("clarification_text"))
            if llm_payload.get("clarification_text")
            else (
                _msg(
                    "దయచేసి మొత్తం (₹) మరియు వివరాలను మళ్లీ స్పష్టంగా చెప్పండి.",
                    "कृपया राशि (₹) और विवरण फिर से साफ बताएं।",
                    "Please say the amount in ₹ and item clearly.",
                )
                if status_val == "needs_clarification"
                else None
            )
        )
        spoken = sanitize_tts_text(
            str(llm_payload.get("spoken_confirmation") or clar_text or ""),
            norm_bcp47,
        )
        record_pipeline_trace(
            stage="compiler.voice_turn",
            business_category=category,
            asr_model=models.asr_model,
            llm_model=used_provider,
            tts_model=models.tts_model,
            vlm_model=models.vlm_model,
            latency_ms=int((time.perf_counter() - t0) * 1000),
            payload={"status": status_val, "draft_count": len(validated_drafts), "lang": lang_short},
        )
        return VoiceTurnResponse(
            transcript=transcript,
            intent=intent,
            drafts=validated_drafts,
            field_updates=field_updates,
            status=status_val,  # type: ignore[arg-type]
            clarification_text=clar_text,
            spoken_confirmation=spoken,
            language_code=norm_bcp47,
            provider=used_provider,
        )

    # Deterministic dry-run / 429 fallback path (never fabricates ₹100.00!)
    decoded = raw_bytes.decode("utf-8", errors="ignore").strip()
    if is_cancel_utterance(decoded):
        cancel_msg = _msg(
            "రద్దు చేయబడింది. ఏదీ సేవ్ కాలేదు.",
            "रद्द कर दिया गया। कुछ भी सेव नहीं हुआ।",
            "Cancelled. Nothing was saved.",
        )
        return VoiceTurnResponse(
            transcript=decoded,
            intent="cancel",
            drafts=[],
            field_updates={},
            status="cancel",
            clarification_text=None,
            spoken_confirmation=cancel_msg,
            language_code=norm_bcp47,
            provider=used_provider,
        )

    extracted = extract_spoken_drafts(
        transcript=decoded,
        founder_id=founder_id or UUID("00000000-0000-0000-0000-000000000000"),
        business_category=category,
    )
    if extracted.status == "needs_clarification" or not extracted.drafts:
        clar = _msg(
            extracted.clarification_question_te or "దయచేసి మొత్తం (₹) మళ్లీ స్పష్టంగా చెప్పండి.",
            extracted.clarification_question_hi or "कृपया राशि (₹) फिर से साफ बताएं।",
            extracted.clarification_question_en or "Please say the amount in ₹ clearly.",
        )
        return VoiceTurnResponse(
            transcript=decoded,
            intent="clarify",
            drafts=[],
            field_updates={},
            status="needs_clarification",
            clarification_text=clar,
            spoken_confirmation=clar,
            language_code=norm_bcp47,
            provider=used_provider,
        )

    first = extracted.drafts[0]
    action_label = localize_action_type(first.action_type, lang_short)
    spoken_ok = _msg(
        f"₹{first.amount_inr} {action_label} సిద్ధమైంది. నిర్ధారించాలా?",
        f"₹{first.amount_inr} {action_label} तैयार है। क्या सेव करें?",
        f"Ready to record ₹{first.amount_inr} {action_label}. Confirm?",
    )
    return VoiceTurnResponse(
        transcript=decoded,
        intent=first.action_type,
        drafts=[
            {
                "action_type": d.action_type,
                "amount_inr": str(d.amount_inr),
                "items": d.items,
                "note": d.note,
            }
            for d in extracted.drafts
        ],
        field_updates={},
        status="ready",
        clarification_text=None,
        spoken_confirmation=spoken_ok,
        language_code=norm_bcp47,
        provider=used_provider,
    )


@router.post(
    "/draft",
    response_model=ActionDraftResponse,
    summary="Extract domain-aware typed drafts & check ambiguity (zero DB writes)",
)
async def create_action_draft(
    payload: ActionDraftRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> ActionDraftResponse:
    t0 = time.perf_counter()
    lang_short = resolve_request_language(payload.language_code, accept_language, default="te")
    norm_bcp47 = normalize_bcp47_lang(lang_short)
    category = payload.business_category
    if category is None:
        async with founder_rls_transaction(founder_id) as session:
            stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
            category = stored_cat  # type: ignore[assignment]

    pack = get_domain_pack(category or "food")
    prompt_ver, sys_base = render_prompt(
        "action_compiler",
        "system_extract_draft",
        business_category=pack.business_category,
        economic_archetype=pack.economic_archetype,
        unit_label=pack.unit_label,
        language_code=norm_bcp47,
        script_lock=native_script_lock_instruction(lang_short),
        prompt_hints=pack.prompt_hints,
    )
    system_prompt = (
        f"{sys_base}\n"
        "Respond with strict JSON only matching this schema:\n"
        '{"status": "drafted" | "needs_clarification", '
        '"missing_clarifications": ["payment_status" | "purchase_status" | "amount_inr"], '
        '"clarification_question_te": string | null, '
        '"clarification_question_en": string | null, '
        '"clarification_question_hi": string | null, '
        '"drafts": [{"action_type": "sale" | "expense" | "advance" | "udhaar_sale" | "owner_draw", '
        '"amount_inr": "250.00", "items": [{"item": string, "qty": number}], "note": string}]}'
    )
    draft_schema = {
        "type": "OBJECT",
        "properties": {
            "status": {"type": "STRING", "enum": ["drafted", "needs_clarification"]},
            "missing_clarifications": {"type": "ARRAY", "items": {"type": "STRING"}},
            "clarification_question_te": {"type": "STRING", "nullable": True},
            "clarification_question_en": {"type": "STRING", "nullable": True},
            "clarification_question_hi": {"type": "STRING", "nullable": True},
            "drafts": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "action_type": {
                            "type": "STRING",
                            "enum": ["sale", "expense", "advance", "udhaar_sale", "owner_draw"],
                        },
                        "amount_inr": {"type": "STRING"},
                        "items": {
                            "type": "ARRAY",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "item": {"type": "STRING"},
                                    "qty": {"type": "NUMBER"},
                                },
                            },
                        },
                        "note": {"type": "STRING"},
                    },
                    "required": ["action_type", "amount_inr"],
                },
            },
        },
        "required": ["status", "drafts"],
    }
    user_input = (
        f"Target language: {norm_bcp47}\n"
        f"Transcript: {payload.transcript}\n"
        f"Clarification answers: {json.dumps(payload.clarification_answers or {})}"
    )

    llm = get_llm_gateway(model_override=models.llm_model)
    llm_payload: dict | None = None
    llm_model_ver = models.llm_model
    llm_fallback = False
    try:
        llm_res = await llm.generate_structured(
            schema_name="ActionDraft",
            system_prompt=system_prompt,
            user_input=user_input,
            prompt_version=prompt_ver,
            response_schema=draft_schema,
        )
        llm_payload = llm_res.structured_payload
        llm_model_ver = llm_res.model_version
    except (httpx.HTTPError, RuntimeError):
        llm_fallback = True
        llm_model_ver = f"fallback:{models.llm_model}"

    extracted = build_drafts_from_llm_or_fallback(
        llm_payload=llm_payload,
        llm_model_version=llm_model_ver,
        transcript=payload.transcript,
        founder_id=founder_id,
        clarification_answers=payload.clarification_answers,
        business_category=pack.business_category,
        prompt_version=prompt_ver,
    )

    record_pipeline_trace(
        stage="compiler.draft",
        business_category=pack.business_category,
        asr_model=models.asr_model,
        llm_model=llm_model_ver,
        tts_model=models.tts_model,
        vlm_model=models.vlm_model,
        latency_ms=int((time.perf_counter() - t0) * 1000),
        payload={
            "status": extracted.status,
            "missing_clarifications": extracted.missing_clarifications,
            "draft_count": len(extracted.drafts),
            "llm_fallback": llm_fallback,
        },
    )

    return ActionDraftResponse(
        status=extracted.status,  # type: ignore[arg-type]
        clarification_question_te=extracted.clarification_question_te,
        clarification_question_en=extracted.clarification_question_en,
        clarification_question_hi=extracted.clarification_question_hi,
        missing_clarifications=extracted.missing_clarifications,
        drafts=[d.model_dump() for d in extracted.drafts],
        practice_mode=payload.practice_mode,
    )


@router.post(
    "/reject",
    response_model=ActionRejectResponse,
    summary="Reject an AI draft/recommendation leaving all business DB tables unchanged (A18)",
)
async def reject_action_draft(
    payload: ActionRejectRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ActionRejectResponse:
    _ = founder_id
    return ActionRejectResponse(
        action_id=payload.action_id,
        rejected=True,
        database_modified=False,
        message_te="డ్రాఫ్ట్ రద్దు చేయబడింది. మీ ఖాతాలు లేదా ఆర్డర్లు ఏవీ మారలేదు.",
        message_en="Draft discarded cleanly. Zero database records were modified.",
        message_hi="ड्राफ्ट रद्द कर दिया गया। आपके खाते में कोई बदलाव नहीं हुआ।",
    )


@router.post(
    "/preview",
    response_model=BoundPreviewResponse,
    summary="Compute deterministic Decimal bound preview with SHA-256 preview_hash (A01/A02)",
)
async def create_bound_preview(
    payload: ActionPreviewRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> BoundPreviewResponse:
    if payload.action_type == "order_cancel":
        raise SahayakError(
            code="ORDER_CANCEL_REVIEW_REQUIRED",
            message_en="Order cancellation requires reviewing the linked order before any ledger entry.",
            message_te="ఆర్డర్ రద్దు చేయడానికి ముందు సంబంధిత ఆర్డర్‌ను పరిశీలించాలి.",
            message_hi="ऑर्डर रद्द करने से पहले संबंधित ऑर्डर की समीक्षा ज़रूरी है।",
            status_code=status.HTTP_409_CONFLICT,
        )
    if payload.action_type == "udhaar_sale":
        require_feature("ENABLE_UDHAAR")
    amount = quantize_inr(payload.amount_inr)
    expires_at = datetime.now(UTC) + timedelta(minutes=_PREVIEW_TTL_MINUTES)

    bound = BoundPreviewPayload(
        founder_id=founder_id,
        action_id=payload.action_id,
        action_type=payload.action_type,
        expected_record_version=payload.expected_record_version,
        amount_inr=amount,
        items=payload.items,
        expires_at=expires_at,
        counterparty_label=payload.counterparty_label,
        note=payload.note,
    )
    preview_hash = compute_preview_hash(bound)

    if payload.practice_mode:
        warn, over_by, warn_te, warn_en, warn_hi, review_needed = False, ZERO, None, None, None, None
    else:
        async with founder_rls_transaction(founder_id) as session:
            warn, over_by, warn_te, warn_en, warn_hi, review_needed = await _expense_budget_review(
                session,
                founder_id=founder_id,
                action_type=payload.action_type,
                amount_inr=amount,
            )

    _, readback_te = render_prompt(
        "action_compiler",
        "readback_te",
        amount=amount,
        action_type=localize_action_type(payload.action_type, "te"),
    )
    _, readback_en = render_prompt(
        "action_compiler",
        "readback_en",
        amount=amount,
        action_type=localize_action_type(payload.action_type, "en"),
    )
    _, readback_hi = render_prompt(
        "action_compiler",
        "readback_hi",
        amount=amount,
        action_type=localize_action_type(payload.action_type, "hi"),
    )

    return BoundPreviewResponse(
        action_id=payload.action_id,
        action_type=payload.action_type,
        amount_inr=amount,
        expected_record_version=payload.expected_record_version,
        items=payload.items,
        preview_hash=preview_hash,
        expires_at=expires_at,
        practice_mode=payload.practice_mode,
        capital_reserve_warning=warn,
        budget_review_needed=review_needed,
        over_limit_by_inr=None if review_needed else over_by,
        blocks_recording=False,
        warning_te=warn_te,
        warning_en=warn_en,
        warning_hi=warn_hi,
        readback_te=readback_te,
        readback_en=readback_en,
        readback_hi=readback_hi,
    )


def _commit_identity(
    owner: UUID, txn: Transaction, payload: ActionCommitRequest, amount: Decimal,
) -> dict[str, str]:
    # Server-generated equality label, not a credential or proof of an external payment.
    body = [str(owner), str(txn.id), payload.operation_id, payload.action_id, payload.action_type,
            payload.expected_record_version, format(amount, ".2f"), payload.items,
            payload.counterparty_label, payload.note]
    encoded = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
                         allow_nan=False).encode("ascii")
    return {"compiler_replay_version": "1", "request_digest": hashlib.sha256(encoded).hexdigest()}


def _commit_content_conflict() -> SahayakError:
    return SahayakError(
        code="OPERATION_CONTENT_CONFLICT",
        message_en="This entry could not be matched to the reviewed details. Check its status before recording anything else.",
        message_te="ఈ నమోదు మీరు చూసిన వివరాలతో సరిపోలలేదు. ఇంకో నమోదు చేసే ముందు దీని స్థితి చూడండి.",
        message_hi="इस एंट्री का जाँचे गए विवरण से मिलान नहीं हुआ। कुछ और दर्ज करने से पहले इसकी स्थिति देखें।",
        status_code=status.HTTP_409_CONFLICT,
    )


async def _same_compiler_commit(session, owner: UUID, txn: Transaction,
                                payload: ActionCommitRequest, amount: Decimal) -> bool:
    kind = "reversal" if payload.action_type == "order_cancel" else payload.action_type
    if (txn.id is None or txn.founder_id != owner or txn.operation_id != payload.operation_id
        or txn.currency != "INR" or txn.committed_status != "committed" or txn.txn_type != kind
        or txn.amount != amount or txn.is_udhaar is not (payload.action_type == "udhaar_sale")
        or txn.note != payload.note or txn.counterparty_label != payload.counterparty_label
        or txn.order_id is not None or txn.reverses_txn_id is not None
        or txn.udhaar_settled_for_txn_id is not None):
        return False
    reversal = (await session.execute(select(Transaction.id).where(
        Transaction.founder_id == owner, Transaction.reverses_txn_id == txn.id,
    ).limit(1))).scalar_one_or_none()
    if reversal is not None:
        return False
    markers = list((await session.execute(select(AuditEvent.payload_json).where(
        AuditEvent.founder_id == owner, AuditEvent.operation_id == payload.operation_id,
        AuditEvent.entity_type == "transactions", AuditEvent.entity_id == str(txn.id),
        AuditEvent.event_type == "compiler_action_committed",
    ).limit(2))).scalars())
    return len(markers) == 1 and markers[0] == _commit_identity(owner, txn, payload, amount)


@router.post(
    "/commit",
    response_model=ActionCommitResponse,
    summary=(
        "Atomically commit bound preview "
        "(blocks unconfirmed edits A01; isolates ₹100 practice)"
    ),
)
async def commit_bound_action(
    payload: ActionCommitRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ActionCommitResponse:
    require_writes_allowed()
    if payload.action_type == "order_cancel":
        raise SahayakError(
            code="ORDER_CANCEL_REVIEW_REQUIRED",
            message_en="Order cancellation cannot be committed as an unlinked ledger reversal.",
            message_te="సంబంధిత ఆర్డర్ లేకుండా ఆర్డర్ రద్దును ఖాతాలో నమోదు చేయలేరు.",
            message_hi="बिना संबंधित ऑर्डर की समीक्षा के ऑर्डर रद्दीकरण खाते में दर्ज नहीं हो सकता।",
            status_code=status.HTTP_409_CONFLICT,
        )
    if payload.action_type == "udhaar_sale":
        require_feature("ENABLE_UDHAAR")
    # Reserved selected-venture operations require their exact scoped signer
    # and live visit. The ordinary wrapper must not even enter its replay rail.
    if payload.operation_id.startswith("vexp1_"):
        raise _commit_content_conflict()
    amount = quantize_inr(payload.amount_inr)
    now = datetime.now(UTC)

    bound = BoundPreviewPayload(
        founder_id=founder_id,
        action_id=payload.action_id,
        action_type=payload.action_type,
        expected_record_version=payload.expected_record_version,
        amount_inr=amount,
        items=payload.items,
        expires_at=payload.expires_at,
        counterparty_label=payload.counterparty_label,
        note=payload.note,
    )
    is_valid, reason = verify_preview_binding(bound, payload.preview_hash, now=now)
    if not is_valid:
        raise SahayakError(
            code="PREVIEW_BINDING_INVALID",
            message_en=(
                f"Commit blocked ({reason}). Exact amount/items must match the confirmed preview."
            ),
            message_te=(
                "మార్చిన మొత్తానికి కొత్త ప్రివ్యూ నిర్ధారణ అవసరం. దయచేసి మళ్లీ నిర్ధారించండి."
            ),
            message_hi="बदली गई राशि के लिए नई जाँच और पुष्टि ज़रूरी है। कृपया दोबारा पुष्टि करें।",
            status_code=status.HTTP_409_CONFLICT,
            details={"reason": reason},
        )

    if payload.practice_mode:
        _, p_te = render_prompt("action_compiler", "practice_receipt_te", amount=amount)
        _, p_en = render_prompt("action_compiler", "practice_receipt_en", amount=amount)
        _, p_hi = render_prompt("action_compiler", "practice_receipt_hi", amount=amount)
        return ActionCommitResponse(
            committed=False,
            deduplicated=False,
            practice_mode=True,
            transaction_id=None,
            operation_id=payload.operation_id,
            amount_inr=amount,
            capital_reserve_warning=False,
            over_limit_by_inr=ZERO,
            blocks_recording=False,
            receipt_te=p_te,
            receipt_en=p_en,
            receipt_hi=p_hi,
        )

    if amount != payload.amount_inr:
        raise _commit_content_conflict()
    try:
        json.dumps(payload.items, sort_keys=True, allow_nan=False)
    except (TypeError, ValueError, RecursionError):
        raise _commit_content_conflict() from None

    recovery_digest = None
    if payload.recovery_nonce is not None:
        try:
            recovery_digest = expense_recovery_digest(
                owner=founder_id, nonce=payload.recovery_nonce, operation_id=payload.operation_id,
                action_id=payload.action_id, action_type=payload.action_type,
                revision=payload.expected_record_version, amount=amount, items=payload.items,
                counterparty=payload.counterparty_label, note=payload.note,
            )
        except (ValueError, UnicodeError):
            raise _recovery_not_matched() from None

    async with founder_rls_transaction(founder_id) as session:
        await lock_owner_ledger(session, founder_id)
        return await _commit_bound_in_locked_tx(session, founder_id=founder_id,
            payload=payload, amount=amount, recovery_digest=recovery_digest)


async def _commit_bound_in_locked_tx(
    session, *, founder_id: UUID, payload: ActionCommitRequest, amount: Decimal,
    recovery_digest: str | None = None, on_append=None,
) -> ActionCommitResponse:
    """Existing semantic rail, in caller's authenticated READ COMMITTED owner-locked unit.

    The outer caller owns preview/consent validation, ledger lock, transaction
    and commit acknowledgement. on_append is internal notification immediately
    before the first actual flush; it cannot create or change entry content.
    """
    existing = (
        await session.execute(
            select(Transaction).where(
                Transaction.founder_id == founder_id,
                Transaction.operation_id == payload.operation_id,
            )
        )
    ).scalar_one_or_none()

    if existing is not None:
        if not await _same_compiler_commit(session, founder_id, existing, payload, amount):
            raise _commit_content_conflict()
        existing_amt = quantize_inr(existing.amount)
        return ActionCommitResponse(
            committed=True,
            deduplicated=True,
            practice_mode=False,
            transaction_id=existing.id,
            operation_id=payload.operation_id,
            amount_inr=existing_amt,
            capital_reserve_warning=False,
            # An existing receipt proves the record, not its past or current budget comparison.
            budget_review_needed=None,
            over_limit_by_inr=None if existing.txn_type == "expense" else ZERO,
            blocks_recording=False,
            receipt_te=f"ఈ ఎంట్రీ ఇప్పటికే సేవ్ చేయబడింది: ₹{existing_amt}.",
            receipt_en=f"Entry already recorded (deduplicated): ₹{existing_amt}.",
            receipt_hi=f"यह एंट्री पहले ही दर्ज है: ₹{existing_amt}।",
        )

    warn, over_by, warn_te, warn_en, warn_hi, review_needed = await _expense_budget_review(
        session,
        founder_id=founder_id,
        action_type=payload.action_type,
        amount_inr=amount,
    )

    txn_type = "reversal" if payload.action_type == "order_cancel" else payload.action_type
    is_udhaar = payload.action_type == "udhaar_sale"
    txn = Transaction(
        founder_id=founder_id,
        operation_id=payload.operation_id,
        txn_type=txn_type,
        amount=amount,
        currency="INR",
        committed_status="committed",
        is_udhaar=is_udhaar,
        counterparty_label=payload.counterparty_label,
        note=payload.note,
    )
    session.add(txn)
    if on_append is not None:
        on_append()
    try:
        await session.flush()
    except IntegrityError as exc:
        if not is_owner_operation_conflict(exc):
            raise
        raise _commit_content_conflict() from exc

    session.add(
        AuditEvent(
            founder_id=founder_id,
            event_type="compiler_action_committed",
            entity_type="transactions",
            entity_id=str(txn.id),
            operation_id=payload.operation_id,
            payload_json=_commit_identity(founder_id, txn, payload, amount),
        )
    )

    if recovery_digest is not None:
        session.add(AuditEvent(
            founder_id=founder_id, event_type="compiler_recovery_proof_v1",
            entity_type="transactions", entity_id=str(txn.id), operation_id=payload.operation_id,
            payload_json={"scheme": RECOVERY_SCHEME, "digest": recovery_digest},
        ))

    _, c_te = render_prompt("action_compiler", "commit_receipt_te", amount=amount)
    _, c_en = render_prompt("action_compiler", "commit_receipt_en", amount=amount)
    _, c_hi = render_prompt("action_compiler", "commit_receipt_hi", amount=amount)
    return ActionCommitResponse(
        committed=True,
        deduplicated=False,
        practice_mode=False,
        transaction_id=txn.id,
        operation_id=payload.operation_id,
        amount_inr=amount,
        capital_reserve_warning=warn,
        budget_review_needed=review_needed,
        over_limit_by_inr=None if review_needed else over_by,
        blocks_recording=False,
        warning_te=warn_te,
        warning_en=warn_en,
        warning_hi=warn_hi,
        receipt_te=c_te,
        receipt_en=c_en,
        receipt_hi=c_hi,
    )


@router.post(
    "/reverse",
    response_model=ActionReverseResponse,
    summary="Create append-only linked reversal row (never destructive edits to transactions)",
)
async def reverse_committed_transaction(
    payload: ActionReverseRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ActionReverseResponse:
    async with founder_rls_transaction(founder_id) as session:
        await lock_owner_ledger(session, founder_id)
        original = (
            await session.execute(
                select(Transaction).where(
                    Transaction.id == payload.original_txn_id,
                    Transaction.founder_id == founder_id,
                )
            )
        ).scalar_one_or_none()
        if original is None:
            raise SahayakError(
                code="TRANSACTION_NOT_FOUND",
                message_en="Original transaction not found for reversal.",
                message_te="రివర్స్ చేయాల్సిన అసలు ఎంట్రీ కనుగొనబడలేదు.",
                message_hi="रिवर्स करने के लिए मूल एंट्री नहीं मिली।",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if (
            original.committed_status != "committed"
            or original.txn_type == "reversal"
            or original.reverses_txn_id is not None
        ):
            raise _commit_content_conflict()

        edges = (
            await session.execute(
                select(Transaction.txn_type, Transaction.committed_status).where(
                    Transaction.reverses_txn_id == original.id,
                    Transaction.founder_id == founder_id,
                ).limit(2)
            )
        ).all()
        if edges and (len(edges) != 1 or tuple(edges[0]) != ("reversal", "reversed")):
            # Duplicate or malformed historical links require review, not another append.
            raise _commit_content_conflict()
        if edges:
            raise SahayakError(
                code="ALREADY_REVERSED",
                message_en="This transaction already has a linked reversal entry.",
                message_te="ఈ ఎంట్రీ ఇప్పటికే రివర్స్ చేయబడింది.",
                message_hi="यह एंट्री पहले ही रिवर्स की जा चुकी है।",
                status_code=status.HTTP_409_CONFLICT,
            )

        existing_op = (
            await session.execute(
                select(Transaction.id).where(
                    Transaction.operation_id == payload.operation_id,
                    Transaction.founder_id == founder_id,
                )
            )
        ).scalar_one_or_none()
        if existing_op is not None:
            raise _commit_content_conflict()

        rev = Transaction(
            founder_id=founder_id,
            operation_id=payload.operation_id,
            txn_type="reversal",
            amount=quantize_inr(original.amount),
            currency=original.currency,
            committed_status="reversed",
            reverses_txn_id=original.id,
            order_id=original.order_id,
            note=f"Reversal: {payload.reason}",
        )
        session.add(rev)
        try:
            await session.flush()
        except IntegrityError as exc:
            if not is_owner_operation_conflict(exc):
                raise
            raise _commit_content_conflict() from exc

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="transaction_reversed",
                entity_type="transactions",
                entity_id=str(rev.id),
                operation_id=payload.operation_id,
                payload_json={
                    "reverses_txn_id": str(original.id),
                    "amount_inr": str(quantize_inr(original.amount)),
                    "reason": payload.reason,
                },
            )
        )

        rev_amt = quantize_inr(original.amount)
        return ActionReverseResponse(
            reversal_txn_id=rev.id,
            reverses_txn_id=original.id,
            amount_inr=rev_amt,
            receipt_te=f"₹{rev_amt} కు లింక్డ్ రివర్సల్ నమోదు చేయబడింది.",
            receipt_en=f"Linked reversal recorded for ₹{rev_amt}.",
            receipt_hi=f"₹{rev_amt} की लिंक्ड रिवर्सल एंट्री दर्ज हो गई।",
        )


def _recovery_not_matched() -> SahayakError:
    return SahayakError(
        code="OPERATION_RECOVERY_UNPROVEN", status_code=status.HTTP_409_CONFLICT,
        message_en=(
            "This saved status does not establish your original expense. Keep the entry for review."
        ),
        message_te="మీ అసలు ఖర్చుతో ఈ వివరాలు సరిపోలలేదు. నమోదును మళ్లీ చూసుకోండి.",
        message_hi="इस स्थिति से आपके मूल खर्च की पुष्टि नहीं होती। प्रविष्टि जाँचने के लिए रखें।",
    )


class _MinimalRecoveryStatusRoute(APIRoute):
    """Do not reflect an invalid submitted status payload in FastAPI's validation response."""

    def get_route_handler(self):
        original = super().get_route_handler()

        async def status_handler(request):
            try:
                return await original(request)
            except RequestValidationError:
                raise SahayakError(
                    code="INVALID_RECOVERY_STATUS_REQUEST",
                    status_code=422,
                    message_en="Check the expense status request.",
                    message_te="ఖర్చు స్థితి అభ్యర్థనను తనిఖీ చేయండి.",
                    message_hi="खर्च की स्थिति का अनुरोध जाँचें।",
                ) from None

        return status_handler


async def check_expense_recovery_status(
    payload: ExpenseRecoveryStatusRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ExpenseRecoveryStatusResponse:
    async with founder_rls_transaction(founder_id) as session:
        rows = (await session.execute(select(
            Transaction.id, Transaction.txn_type, Transaction.currency, Transaction.committed_status,
            Transaction.is_udhaar, Transaction.order_id, Transaction.udhaar_settled_for_txn_id,
            Transaction.reverses_txn_id,
        ).where(Transaction.founder_id == founder_id,
                Transaction.operation_id == payload.operation_id).limit(2))).all()
        if len(rows) != 1:
            raise _recovery_not_matched()
        txn_id, kind, currency, state, udhaar, order, settlement, reverse = rows[0]
        if (txn_id is None or (kind, currency, state, udhaar, order, settlement, reverse)
                != ("expense", "INR", "committed", False, None, None, None)):
            raise _recovery_not_matched()
        markers = (await session.execute(select(
            AuditEvent.entity_type, AuditEvent.entity_id, AuditEvent.payload_json,
        ).where(AuditEvent.founder_id == founder_id,
                AuditEvent.operation_id == payload.operation_id,
                AuditEvent.event_type == "compiler_recovery_proof_v1").limit(2))).all()
        expected = {"scheme": RECOVERY_SCHEME, "digest": payload.expected_proof}
        if len(markers) != 1 or tuple(markers[0]) != ("transactions", str(txn_id), expected):
            raise _recovery_not_matched()
        links = (await session.execute(select(
            Transaction.id, Transaction.txn_type, Transaction.committed_status,
        ).where(Transaction.founder_id == founder_id,
                Transaction.reverses_txn_id == txn_id).limit(2))).all()
        if (len(links) > 1 or (links and (
            links[0][0] in (None, txn_id) or tuple(links[0][1:]) != ("reversal", "reversed")
        ))):
            raise _recovery_not_matched()
        return ExpenseRecoveryStatusResponse(
            operation_id=payload.operation_id, transaction_id=txn_id,
            status="reversed" if links else "committed",
            reversal_txn_id=links[0][0] if links else None,
        )


router.add_api_route(
    "/operations/status-proof",
    check_expense_recovery_status,
    methods=["POST"],
    response_model=ExpenseRecoveryStatusResponse,
    route_class_override=_MinimalRecoveryStatusRoute,
    summary="Look up one exact previously recorded expense, without recording anything",
)


@router.get(
    "/operations/{operation_id}",
    response_model=OperationStatusResponse,
    summary="Reconcile committed or reversed transaction by client operation_id (B1)",
)
async def get_operation_status(
    operation_id: Annotated[str, Path(min_length=1, max_length=64)],
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OperationStatusResponse:
    cleaned_op_id = operation_id.strip()
    if cleaned_op_id.startswith("vexp1_"):
        raise _commit_content_conflict()
    if not cleaned_op_id:
        raise SahayakError(
            code="INVALID_OPERATION_ID",
            message_en="operation_id must not be blank.",
            message_te="operation_id ఖాళీగా ఉండకూడదు.",
            message_hi="ऑपरेशन आईडी खाली नहीं हो सकती।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    async with founder_rls_transaction(founder_id) as session:
        txn = (
            await session.execute(
                select(Transaction).where(
                    Transaction.founder_id == founder_id,
                    Transaction.operation_id == cleaned_op_id,
                )
            )
        ).scalar_one_or_none()
        if txn is None:
            raise SahayakError(
                code="OPERATION_NOT_FOUND",
                message_en="Operation not found.",
                message_te="ఈ ఆపరేషన్ కనుగొనబడలేదు.",
                message_hi="यह ऑपरेशन नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        rev_id = (
            await session.execute(
                select(Transaction.id)
                .where(
                    Transaction.founder_id == founder_id,
                    Transaction.reverses_txn_id == txn.id,
                )
                .limit(1)
            )
        ).scalar_one_or_none()

        return OperationStatusResponse(
            operation_id=txn.operation_id,
            transaction_id=txn.id,
            action_type=(
                txn.txn_type
                if txn.txn_type in ("udhaar_sale", "udhaar_settlement")
                else ("udhaar_sale" if txn.is_udhaar else txn.txn_type)
            ),
            amount_inr=quantize_inr(txn.amount),
            note=txn.note,
            status="reversed" if rev_id is not None else "committed",
            reversal_txn_id=rev_id,
        )
