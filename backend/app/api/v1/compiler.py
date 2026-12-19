"""Spoken Business Action Compiler: ASR fallback, audio upload, preview, commit & reversal."""

import json
import time
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, File, Form, Path, UploadFile, status
from sqlalchemy import desc, select

from app.api.v1.context import get_active_business_profile_in_tx
from app.core.config import get_settings
from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.ledger import compute_net_expense_spent_inr
from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_current_founder_id
from app.core.trace_store import record_pipeline_trace
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.founder import FounderContext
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
    OperationStatusResponse,
    TranscribeRequest,
    TranscribeResponse,
    TTSSynthesizeRequest,
    TTSSynthesizeResponse,
)
from app.services.compiler.binding import (
    BoundPreviewPayload,
    compute_preview_hash,
    verify_preview_binding,
)
from app.services.compiler.pipeline import (
    build_drafts_from_llm_or_fallback,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import (
    ZERO,
    check_capital_reserve_impact,
    quantize_inr,
)
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.gateways.factory import get_llm_gateway, get_speech_adapter, get_tts_adapter
from app.services.gateways.mock_adapters import MockSpeechAdapter, MockTTSAdapter

router = APIRouter(prefix="/compiler", tags=["compiler"])

_PREVIEW_TTL_MINUTES = 10


async def _evaluate_reserve_warning(
    session,  # type: ignore[no-untyped-def]
    *,
    founder_id: UUID,
    action_type: str,
    amount_inr: Decimal,
) -> tuple[bool, Decimal, str | None, str | None, str | None]:
    if action_type != "expense":
        return False, ZERO, None, None, None

    fact = (
        await session.execute(
            select(FounderContext)
            .where(
                FounderContext.founder_id == founder_id,
                FounderContext.fact_key == "capital_firewall",
                FounderContext.superseded_by.is_(None),
            )
            .order_by(desc(FounderContext.version))
            .limit(1)
        )
    ).scalar_one_or_none()
    if fact is None:
        return False, ZERO, None, None, None

    business_limit = quantize_inr(fact.fact_value["business_limit_inr"])
    spent_so_far = await compute_net_expense_spent_inr(session, founder_id=founder_id)
    impact = check_capital_reserve_impact(
        business_limit=business_limit,
        spent_so_far=spent_so_far,
        proposed_expense=amount_inr,
    )
    if not impact.exceeds_business_limit:
        return False, ZERO, None, None, None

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
    return True, impact.over_limit_by_inr, warn_te, warn_en, warn_hi


@router.post(
    "/transcribe",
    dependencies=[Depends(rate_limit_dependency("compiler.transcribe", max_requests=30))],
    response_model=TranscribeResponse,
    summary="Transcribe code-mixed speech with automatic keypad fallback on ASR outage (A17)",
)
async def transcribe_speech(
    payload: TranscribeRequest,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
) -> TranscribeResponse:
    t0 = time.perf_counter()
    adapter = (
        MockSpeechAdapter(simulate_outage=True)
        if payload.simulate_outage
        else get_speech_adapter(model_override=models.asr_model)
    )
    try:
        result = await adapter.transcribe(
            payload.audio_text_stub.encode("utf-8"),
            language_hint=payload.language_hint,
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
    dependencies=[Depends(rate_limit_dependency("compiler.transcribe_audio", max_requests=30))],
    response_model=TranscribeResponse,
    summary=(
        "Upload audio file/clip for code-mixed ASR transcription "
        "(supports language_hint='unknown')"
    ),
)
async def transcribe_uploaded_audio(
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    file: UploadFile = File(...),
    language_hint: str = Form(default="unknown"),
) -> TranscribeResponse:
    t0 = time.perf_counter()
    raw_bytes = await file.read()
    adapter = get_speech_adapter(model_override=models.asr_model)
    try:
        result = await adapter.transcribe(
            raw_bytes,
            language_hint=language_hint,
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
    dependencies=[Depends(rate_limit_dependency("compiler.tts", max_requests=40))],
    response_model=TTSSynthesizeResponse,
    summary="Synthesize regional TTS playback via active Arena adapter (Sarvam/Gemini/BHASHINI)",
)
async def synthesize_tts_playback(
    payload: TTSSynthesizeRequest,
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
) -> TTSSynthesizeResponse:
    t0 = time.perf_counter()
    adapter = get_tts_adapter(model_override=models.tts_model)
    fallback_used = False
    try:
        result = await adapter.synthesize(
            payload.text,
            language_code=payload.language_code,
            slow_mode=payload.slow_mode,
        )
    except (httpx.HTTPError, RuntimeError):
        if get_settings().app_env not in ("development", "test"):
            raise
        fallback_used = True
        result = await MockTTSAdapter(model_tag=f"fallback:{models.tts_model}").synthesize(
            payload.text,
            language_code=payload.language_code,
            slow_mode=payload.slow_mode,
        )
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
        },
    )
    return TTSSynthesizeResponse(
        audio_base64=result.audio_base64,
        mime_type=result.mime_type,
        language_code=result.language_code,
        char_count=result.char_count,
        provider=result.provider,
        slow_mode=result.slow_mode,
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
) -> ActionDraftResponse:
    t0 = time.perf_counter()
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
        prompt_hints=pack.prompt_hints,
    )
    system_prompt = (
        f"{sys_base}\n"
        "Respond with strict JSON only matching this schema:\n"
        '{"status": "drafted" | "needs_clarification", '
        '"missing_clarifications": ["payment_status" | "purchase_status"], '
        '"clarification_question_te": string | null, '
        '"clarification_question_en": string | null, '
        '"clarification_question_hi": string | null, '
        '"drafts": [{"action_type": "sale" | "expense" | "advance" | "udhaar_sale", '
        '"amount_inr": "100.00", "items": [{"item": string, "qty": number}], "note": string}]}'
    )
    user_input = (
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
    )
    preview_hash = compute_preview_hash(bound)

    if payload.practice_mode:
        warn, over_by, warn_te, warn_en, warn_hi = False, ZERO, None, None, None
    else:
        async with founder_rls_transaction(founder_id) as session:
            warn, over_by, warn_te, warn_en, warn_hi = await _evaluate_reserve_warning(
                session,
                founder_id=founder_id,
                action_type=payload.action_type,
                amount_inr=amount,
            )

    _, readback_te = render_prompt(
        "action_compiler", "readback_te", amount=amount, action_type=payload.action_type
    )
    _, readback_en = render_prompt(
        "action_compiler", "readback_en", amount=amount, action_type=payload.action_type
    )
    _, readback_hi = render_prompt(
        "action_compiler", "readback_hi", amount=amount, action_type=payload.action_type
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
        over_limit_by_inr=over_by,
        blocks_recording=False,
        warning_te=warn_te,
        warning_en=warn_en,
        warning_hi=warn_hi,
        readback_te=readback_te,
        readback_en=readback_en,
        readback_hi=readback_hi,
    )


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

    async with founder_rls_transaction(founder_id) as session:
        existing = (
            await session.execute(
                select(Transaction).where(
                    Transaction.founder_id == founder_id,
                    Transaction.operation_id == payload.operation_id,
                )
            )
        ).scalar_one_or_none()

        if existing is not None:
            existing_amt = quantize_inr(existing.amount)
            return ActionCommitResponse(
                committed=True,
                deduplicated=True,
                practice_mode=False,
                transaction_id=existing.id,
                operation_id=payload.operation_id,
                amount_inr=existing_amt,
                capital_reserve_warning=False,
                over_limit_by_inr=ZERO,
                blocks_recording=False,
                receipt_te=f"ఈ ఎంట్రీ ఇప్పటికే సేవ్ చేయబడింది: ₹{existing_amt}.",
                receipt_en=f"Entry already recorded (deduplicated): ₹{existing_amt}.",
                receipt_hi=f"यह एंट्री पहले ही दर्ज है: ₹{existing_amt}।",
            )

        warn, over_by, warn_te, warn_en, warn_hi = await _evaluate_reserve_warning(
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
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="compiler_action_committed",
                entity_type="transactions",
                entity_id=str(txn.id),
                operation_id=payload.operation_id,
                payload_json={
                    "action_id": payload.action_id,
                    "action_type": payload.action_type,
                    "amount_inr": str(amount),
                    "is_udhaar": is_udhaar,
                    "capital_reserve_warning": warn,
                },
            )
        )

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
            over_limit_by_inr=over_by,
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
                status_code=status.HTTP_404_NOT_FOUND,
            )

        already_reversed = (
            await session.execute(
                select(Transaction).where(
                    Transaction.reverses_txn_id == original.id,
                    Transaction.founder_id == founder_id,
                )
            )
        ).scalar_one_or_none()
        if already_reversed is not None:
            raise SahayakError(
                code="ALREADY_REVERSED",
                message_en="This transaction already has a linked reversal entry.",
                message_te="ఈ ఎంట్రీ ఇప్పటికే రివర్స్ చేయబడింది.",
                status_code=status.HTTP_409_CONFLICT,
            )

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
        await session.flush()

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
    if not cleaned_op_id:
        raise SahayakError(
            code="INVALID_OPERATION_ID",
            message_en="operation_id must not be blank.",
            message_te="operation_id ఖాళీగా ఉండకూడదు.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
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
            action_type="udhaar_sale" if txn.is_udhaar else txn.txn_type,
            amount_inr=quantize_inr(txn.amount),
            note=txn.note,
            status="reversed" if rev_id is not None else "committed",
            reversal_txn_id=rev_id,
        )
