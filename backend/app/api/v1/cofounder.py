"""Unified AI Co-Founder API ('AI Proposes, Founder Approves')."""

import json
import time
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Response, UploadFile, status
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import desc, select

from app.api.v1.compiler import (
    _evaluate_reserve_warning,
    _require_voice_consent_if_authenticated,
)
from app.api.v1.context import (
    _upsert_context_fact_in_tx,
    get_active_business_profile_in_tx,
)
from app.core.database import ensure_founder_exists_in_tx, founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.language import (
    localize_action_type,
    normalize_bcp47_lang,
    resolve_request_language,
)
from app.core.ledger import compute_net_expense_spent_inr
from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_optional_founder_id
from app.core.trace_store import record_pipeline_trace
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario, Transaction
from app.models.founder import FounderContext
from app.schemas.domain import (
    CoFounderActiveBusinessInput,
    CoFounderApplyRequest,
    CoFounderApplyResponse,
    CoFounderContextInput,
    CoFounderDocumentPdfRequest,
    CoFounderHistoryTurn,
    CoFounderTurnRequest,
    CoFounderTurnResponse,
)
from app.services.cofounder.orchestrator import run_cofounder_turn
from app.services.docs.action_packet_pdf import contains_private_id, generate_action_packet_pdf, safe_pincode
from app.services.compiler.binding import (
    BoundPreviewPayload,
    compute_preview_hash,
    verify_preview_binding,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import (
    ZERO,
    check_capital_reserve_impact,
    compute_business_limit,
    quantize_inr,
)
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.gateways.factory import get_speech_adapter

router = APIRouter(prefix="/cofounder", tags=["cofounder"])


def _msg(lang: str, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else (hi if lang == "hi" else en)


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
            fw = (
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
            spent = await compute_net_expense_spent_inr(session, founder_id=founder_id)
            savings = ctx.total_savings_inr
            reserve = ctx.household_reserve_inr
            limit = ctx.business_limit_inr
            if fw is not None:
                savings = savings if savings is not None else quantize_inr(fw.fact_value["total_savings_inr"])
                reserve = reserve if reserve is not None else quantize_inr(fw.fact_value["household_reserve_inr"])
                limit = limit if limit is not None else quantize_inr(fw.fact_value["business_limit_inr"])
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
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> CoFounderTurnResponse:
    t0 = time.perf_counter()
    lang_short = resolve_request_language(payload.language_code, accept_language, default="te")
    ctx, spent = await _hydrate_context_for_founder(founder_id, payload.founder_context, lang_short)
    result = await run_cofounder_turn(
        message=payload.message,
        language_code=lang_short,
        llm_model=models.llm_model,
        founder_id=founder_id,
        founder_context=ctx,
        spent_so_far_inr=spent,
        history=payload.history[-6:],
        active_business=payload.active_business,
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
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    file: UploadFile = File(...),
    language_code: str = Form(default="te"),
    founder_context_json: str | None = Form(default=None),
    history_json: str | None = Form(default=None),
    active_business_json: str | None = Form(default=None),
    founder_id: Annotated[UUID | None, Depends(get_optional_founder_id)] = None,
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> CoFounderTurnResponse:
    await _require_voice_consent_if_authenticated(founder_id)
    t0 = time.perf_counter()
    lang_short = resolve_request_language(language_code, accept_language, default="te")
    norm_bcp47 = normalize_bcp47_lang(lang_short)
    raw_bytes = await file.read()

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
) -> CoFounderApplyResponse:
    lang = resolve_request_language(payload.language_code, accept_language, default="te")
    # Reject personal government IDs before any write; do not echo the offending input.
    if _contains_private_field(payload.model_dump(mode="python")):
        raise HTTPException(status_code=422, detail="Do not include personal government ID numbers.")
    can_persist = founder_id is not None and not payload.practice_mode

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
        pack = get_domain_pack(setup.business_category)
        savings = quantize_inr(setup.total_savings_inr)
        reserve = quantize_inr(setup.household_reserve_inr)
        limit = compute_business_limit(total_savings=savings, household_reserve=reserve)

        if can_persist and founder_id is not None:
            async with founder_rls_transaction(founder_id) as session:
                await ensure_founder_exists_in_tx(session, founder_id)
                await _upsert_context_fact_in_tx(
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
                )

        return CoFounderApplyResponse(
            applied=True,
            persisted_remotely=can_persist,
            apply_type="business_setup",
            message=_msg(
                lang,
                f"'{setup.offering_name}' నా వ్యాపారంలో సేవ్ అయింది ✓. సురక్షిత వ్యాపార బడ్జెట్ ₹{limit}.",
                f"'{setup.offering_name}' मेरे बिज़नेस में सेव हो गया ✓। सुरक्षित व्यापार बजट ₹{limit}।",
                f"'{setup.offering_name}' saved to My Business ✓. Safe business budget: ₹{limit}.",
            ),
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
        pack = get_domain_pack(plan.business_category)
        out = calculate_financial_scenario(
            FinanceScenarioInput(
                selling_price_per_meal_inr=quantize_inr(plan.selling_price_per_unit_inr),
                ingredient_cost_per_meal_inr=quantize_inr(plan.unit_cost_inr),
                daily_meals=plan.units_per_day,
                founder_hours_per_day=quantize_inr(plan.founder_hours_per_day),
                fixed_daily_overhead_inr=quantize_inr(plan.fixed_daily_overhead_inr),
                wastage_percent=quantize_inr(plan.wastage_percent),
                economic_archetype=plan.economic_archetype or pack.economic_archetype,
                business_category=pack.business_category,
                unit_label=plan.unit_label or pack.unit_label,
            )
        )
        scenario_id = None
        if can_persist and founder_id is not None:
            async with founder_rls_transaction(founder_id) as session:
                await ensure_founder_exists_in_tx(session, founder_id)
                row = FinancialScenario(
                    founder_id=founder_id,
                    scenario_name=plan.scenario_name,
                    scenario_type="cofounder_profit",
                    business_category=pack.business_category,
                    economic_archetype=out.economic_archetype,
                    unit_label=out.unit_label,
                    offering_name=plan.scenario_name,
                    entry_mode="start_new",
                    inputs_json={k: str(v) for k, v in plan.model_dump().items()},
                    outputs_json={
                        **{k: str(v) for k, v in out.to_decimal_map().items()},
                        "fulfilled_meals": out.fulfilled_meals,
                        "fulfilled_units": out.fulfilled_units,
                        "break_even_units": out.break_even_units,
                    },
                    engine_version="2.0.0-decimal",
                )
                session.add(row)
                await session.flush()
                scenario_id = row.id
                session.add(
                    AuditEvent(
                        founder_id=founder_id,
                        event_type="cofounder_profit_saved",
                        entity_type="financial_scenarios",
                        entity_id=str(row.id),
                        payload_json={"actual_profit_inr": str(out.actual_profit_inr)},
                    )
                )
        return CoFounderApplyResponse(
            applied=True,
            persisted_remotely=can_persist,
            apply_type="profit_plan",
            scenario_id=scenario_id,
            actual_profit_inr=out.actual_profit_inr,
            message=_msg(
                lang,
                f"లాభ అంచనా సేవ్ అయింది ✓. రోజువారీ నికర లాభం ₹{out.actual_profit_inr}.",
                f"मुनाफा जाँच सेव हो गई ✓। रोज़ाना असली मुनाफा ₹{out.actual_profit_inr}।",
                f"Profit check saved to My Business ✓. Verified daily profit: ₹{out.actual_profit_inr}.",
            ),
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
            message=_msg(
                lang,
                f"₹{amt} {action_label} ఈ ఫోన్‌లో సేవ్ అయింది ✓.",
                f"₹{amt} {action_label} इस फ़ोन में सेव हो गया ✓।",
                f"₹{amt} {action_label} saved locally on this phone ✓.",
            ),
        )

    expires_at = entry.expires_at or (datetime.now(UTC) + timedelta(minutes=10))
    items_list = [{"item": entry.item}] if entry.item else []
    bound = BoundPreviewPayload(
        founder_id=founder_id,
        action_id=entry.action_id,
        action_type=entry.action_type,
        expected_record_version=entry.expected_record_version,
        amount_inr=amt,
        items=items_list,
        expires_at=expires_at,
    )
    if entry.preview_hash:
        verification = verify_preview_binding(bound, entry.preview_hash, now=datetime.now(UTC))
        if not verification.ok:
            raise SahayakError(
                code="PREVIEW_HASH_INVALID",
                message_en=f"Preview confirmation failed ({verification.reason}). Refresh and approve again.",
                message_te="వివరాలు మారాయి. మళ్లీ సరిచూసి ఆమోదించండి.",
                message_hi="विवरण बदल गया है। दोबारा जाँचकर मंज़ूर करें।",
                status_code=status.HTTP_409_CONFLICT,
            )
    else:
        raise SahayakError(
            code="PREVIEW_HASH_REQUIRED",
            message_en="preview_hash is required to commit a real ledger entry.",
            message_te="సేవ్ చేయడానికి నిర్ధారణ కోడ్ అవసరం.",
            message_hi="एंट्री सेव करने के लिए सत्यापन कोड ज़रूरी है।",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        existing_txn = (
            await session.execute(
                select(Transaction).where(
                    Transaction.founder_id == founder_id,
                    Transaction.operation_id == entry.operation_id,
                )
            )
        ).scalar_one_or_none()
        if existing_txn is not None:
            return CoFounderApplyResponse(
                applied=True,
                persisted_remotely=True,
                apply_type="money_entry",
                transaction_id=existing_txn.id,
                message=_msg(
                    lang,
                    f"₹{existing_txn.amount_inr} {action_label} ఇప్పటికే సేవ్ అయింది ✓.",
                    f"₹{existing_txn.amount_inr} {action_label} पहले से सेव है ✓।",
                    f"₹{existing_txn.amount_inr} {action_label} already saved ✓.",
                ),
            )
        warn, over_by, warn_te, warn_en, warn_hi = await _evaluate_reserve_warning(
            session,
            founder_id=founder_id,
            action_type=entry.action_type,
            amount_inr=amt,
        )
        txn = Transaction(
            founder_id=founder_id,
            operation_id=entry.operation_id,
            action_type=entry.action_type,
            amount_inr=amt,
            preview_hash=entry.preview_hash,
            counterparty_label=entry.counterparty_label,
            note=entry.note or entry.item or action_label,
            practice_mode=False,
        )
        session.add(txn)
        await session.flush()
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="cofounder_money_committed",
                entity_type="transactions",
                entity_id=str(txn.id),
                payload_json={"action_type": entry.action_type, "amount_inr": str(amt)},
            )
        )
        warn_text = _msg(lang, warn_te or "", warn_hi or "", warn_en or "") if warn else None
        return CoFounderApplyResponse(
            applied=True,
            persisted_remotely=True,
            apply_type="money_entry",
            transaction_id=txn.id,
            capital_reserve_warning=warn,
            over_limit_by_inr=over_by,
            warning_text=warn_text,
            message=_msg(
                lang,
                f"₹{amt} {action_label} నా వ్యాపారంలో సేవ్ అయింది ✓.",
                f"₹{amt} {action_label} मेरे बिज़नेस में सेव हो गया ✓।",
                f"₹{amt} {action_label} saved to My Business ✓.",
            ),
        )

