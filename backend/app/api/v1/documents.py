"""Flow F05: Prompt-injection-isolated document sandbox (A08), upload & Draft Business Pack."""

import re
import time
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, File, Form, Header, Request, Response, UploadFile, status
from sqlalchemy import desc, func, select

from app.api.v1.context import get_active_business_profile_in_tx
from app.core.config import get_settings
from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_feature
from app.core.guardrails import require_egress_allowed, require_writes_allowed
from app.core.language import resolve_request_language
from app.core.security import get_current_founder_id
from app.core.trace_store import record_pipeline_trace
from app.core.uploads import DEFAULT_MAX_DOCUMENT_BYTES, read_bounded_upload
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario
from app.models.founder import Consent, Founder, FounderContext
from app.models.pilot import CompetitorObservation, PilotExperiment
from app.models.support import Document
from app.prompts.loader import render_prompt
from app.schemas.domain import (
    BusinessPackResponse,
    DocumentConfirmRequest,
    DocumentRecordResponse,
    DocumentRejectAcknowledgement,
    DocumentScanRequest,
    DocumentScanResponse,
    DocumentStatusEntry,
)
from app.services.docs.business_pack import (
    build_single_source_business_pack,
    render_draft_business_pack_pdf,
)
from app.services.docs.redactor import redact_nested_value, redact_sensitive_identifiers
from app.services.docs.sandbox import wrap_untrusted_ocr_text
from app.services.domain_registry import get_domain_pack
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.gateways.factory import get_vision_adapter
from app.services.gateways.mock_adapters import MockVisionAdapter

router = APIRouter(prefix="/documents", tags=["documents"])

_INJECTION_PATTERNS = re.compile(
    r"(ignore\s+(all|previous)\s+rules|system\s+override|approve\s+loan|"
    r"mark\s+pmegp\s+approved|transfer\s+₹|execute\s+tool|drop\s+table)",
    re.IGNORECASE,
)
_INDIAN_AMOUNT_RE = re.compile(
    r"(?:₹|Rs\.?|INR|రూ\.?|रु\.?)\s*(\d+(?:,\d+)*(?:\.\d+)?)",
    re.IGNORECASE,
)


def _merge_redaction_counts(target: dict[str, int], extra: dict[str, int]) -> None:
    for key, val in extra.items():
        target[key] = target.get(key, 0) + val


async def _require_document_consent(session, founder_id: UUID) -> None:  # type: ignore[no-untyped-def]
    latest = (
        await session.execute(
            select(Consent)
            .where(
                Consent.founder_id == founder_id,
                Consent.purpose == "document_processing",
            )
            .order_by(desc(Consent.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    if latest is None or latest.status != "granted":
        raise SahayakError(
            code="DOCUMENT_CONSENT_REQUIRED",
            message_en=(
                "Document processing consent is required before scanning bills or letters."
            ),
            message_te=(
                "బిల్లులు లేదా పత్రాలు స్కాన్ చేసే ముందు డాక్యుమెంట్ ప్రాసెసింగ్ అనుమతి ఇవ్వండి."
            ),
            message_hi=(
                "बिल या कागज़ स्कैन करने से पहले दस्तावेज़ पढ़ने की अनुमति देना ज़रूरी है।"
            ),
            status_code=status.HTTP_403_FORBIDDEN,
        )


async def _process_untrusted_document(
    *,
    doc_type: str,
    raw_text: str,
    business_category: str | None,
    founder_id: UUID,
    models: ModelSelection,
    image_bytes: bytes | None = None,
    mime_type: str | None = None,
    language_code: str = "te",
) -> DocumentScanResponse:
    t0 = time.perf_counter()
    lang_short = resolve_request_language(language_code, None, default="te")
    redaction = redact_sensitive_identifiers(raw_text)
    merged_counts: dict[str, int] = dict(redaction.counts)
    injection_hits = len(_INJECTION_PATTERNS.findall(redaction.redacted_text))

    wrapped = wrap_untrusted_ocr_text(redaction.redacted_text)
    assert wrapped.tool_calling_enabled is False

    # Enforce DPDP document_processing consent before sending image/text to any VLM
    async with founder_rls_transaction(founder_id) as consent_session:
        await _require_document_consent(consent_session, founder_id)

    vision = get_vision_adapter(model_override=models.vlm_model)
    vlm_fallback = False
    try:
        extraction = await vision.extract_untrusted_document(
            doc_type=doc_type,
            redacted_text_or_caption=redaction.redacted_text,
            image_bytes=image_bytes,
            mime_type=mime_type,
            language_code=lang_short,
        )
    except (httpx.HTTPError, RuntimeError):
        if get_settings().app_env not in ("development", "test"):
            raise
        vlm_fallback = True
        extraction = await MockVisionAdapter(
            model_tag=f"fallback:{models.vlm_model}"
        ).extract_untrusted_document(
            doc_type=doc_type,
            redacted_text_or_caption=redaction.redacted_text,
            image_bytes=image_bytes,
            mime_type=mime_type,
            language_code=lang_short,
        )

    is_live_vlm = not (
        extraction.provider.startswith("mock")
        or extraction.provider.startswith("dry-run")
        or extraction.provider.startswith("fallback")
    )

    async with founder_rls_transaction(founder_id) as session:
        stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        category = business_category or stored_cat
        pack = get_domain_pack(category)
        compliance_hint = "FSSAI/Udyam" if pack.requires_fssai else pack.compliance_rule_ids[0]

        amount_matches = _INDIAN_AMOUNT_RE.findall(redaction.redacted_text)
        live_amounts = extraction.extracted_fields.get("detected_amounts_inr")
        if is_live_vlm and isinstance(live_amounts, list) and live_amounts:
            amount_matches = [str(a) for a in live_amounts[:5]]

        if doc_type == "bank_rejection_letter":
            _, summary_te = render_prompt(
                "document_sandbox", "bank_rejection_te", compliance_hint=compliance_hint
            )
            _, summary_en = render_prompt(
                "document_sandbox", "bank_rejection_en", compliance_hint=compliance_hint
            )
            _, summary_hi = render_prompt(
                "document_sandbox", "bank_rejection_hi", compliance_hint=compliance_hint
            )
        elif doc_type == "supplier_bill":
            detected_amt = amount_matches[0] if amount_matches else "0"
            _, summary_te = render_prompt(
                "document_sandbox", "supplier_bill_te", detected_amt=detected_amt
            )
            _, summary_en = render_prompt(
                "document_sandbox", "supplier_bill_en", detected_amt=detected_amt
            )
            _, summary_hi = render_prompt(
                "document_sandbox", "supplier_bill_hi", detected_amt=detected_amt
            )
        else:
            _, summary_te = render_prompt("document_sandbox", "application_form_te")
            _, summary_en = render_prompt("document_sandbox", "application_form_en")
            _, summary_hi = render_prompt("document_sandbox", "application_form_hi")

        retry_hint_clean: str | None = extraction.retry_hint
        if retry_hint_clean:
            rh_red = redact_sensitive_identifiers(retry_hint_clean)
            _merge_redaction_counts(merged_counts, rh_red.counts)
            retry_hint_clean = rh_red.redacted_text

        if is_live_vlm:
            live_te = extraction.plain_telugu_summary
            live_en = str(extraction.extracted_fields.get("plain_english_summary") or "")
            live_hi = str(extraction.extracted_fields.get("plain_hindi_summary") or "")
            if live_te:
                te_red = redact_sensitive_identifiers(live_te)
                _merge_redaction_counts(merged_counts, te_red.counts)
                injection_hits += len(_INJECTION_PATTERNS.findall(te_red.redacted_text))
                summary_te = te_red.redacted_text
            if live_en:
                en_red = redact_sensitive_identifiers(live_en)
                _merge_redaction_counts(merged_counts, en_red.counts)
                injection_hits += len(_INJECTION_PATTERNS.findall(en_red.redacted_text))
                summary_en = en_red.redacted_text
            if live_hi:
                hi_red = redact_sensitive_identifiers(live_hi)
                _merge_redaction_counts(merged_counts, hi_red.counts)
                injection_hits += len(_INJECTION_PATTERNS.findall(hi_red.redacted_text))
                summary_hi = hi_red.redacted_text

        extracted_payload: dict = {
            "sandbox_enforced": True,
            "business_category": pack.business_category,
            "tool_calls_attempted": extraction.tool_calls_attempted,
            "injection_directives_ignored": injection_hits,
            "detected_amounts_inr": amount_matches[:5],
            "provider": extraction.provider,
            "vlm_fallback": vlm_fallback,
            "is_legible": extraction.is_legible,
            "retry_hint": retry_hint_clean,
        }
        if is_live_vlm:
            for field_key in ("vendor_name", "line_items", "key_issues"):
                val = extraction.extracted_fields.get(field_key)
                if val is not None:
                    safe_val, field_counts = redact_nested_value(val)
                    _merge_redaction_counts(merged_counts, field_counts)
                    extracted_payload[field_key] = safe_val

        doc = Document(
            founder_id=founder_id,
            doc_type=doc_type,
            redacted_storage_key=f"redacted/{founder_id.hex[:8]}/{doc_type}",
            extracted_json=extracted_payload,
            redaction_summary=merged_counts,
            confirmation_status="unconfirmed",
        )
        session.add(doc)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="untrusted_document_scanned",
                entity_type="documents",
                entity_id=str(doc.id),
                model_version=models.vlm_model,
                payload_json={
                    "doc_type": doc_type,
                    "redactions": sum(merged_counts.values()),
                    "injection_directives_ignored": injection_hits,
                    "tool_calls_attempted": extraction.tool_calls_attempted,
                },
            )
        )

    record_pipeline_trace(
        stage="documents.scan",
        business_category=pack.business_category,
        asr_model=models.asr_model,
        llm_model=models.llm_model,
        tts_model=models.tts_model,
        vlm_model=models.vlm_model,
        latency_ms=int((time.perf_counter() - t0) * 1000),
        payload={
            "doc_type": doc_type,
            "redaction_counts": merged_counts,
            "injection_directives_ignored": injection_hits,
            "tool_calls_attempted": extraction.tool_calls_attempted,
        },
    )

    return DocumentScanResponse(
        document_id=doc.id,
        doc_type=doc.doc_type,
        redacted_text_preview=redaction.redacted_text[:400],
        redaction_counts=merged_counts,
        injection_directives_ignored=injection_hits,
        tool_calls_attempted=extraction.tool_calls_attempted,
        plain_telugu_summary=summary_te,
        plain_english_summary=summary_en,
        plain_hindi_summary=summary_hi,
        is_legible=extraction.is_legible,
        retry_hint=retry_hint_clean,
        confirmation_status="unconfirmed",
    )


@router.post(
    "/scan",
    status_code=status.HTTP_201_CREATED,
    response_model=DocumentScanResponse,
    summary=(
        "Scan printed bill/rejection letter inside untrusted zero-tool sandbox "
        "(ENABLE_DOC_OCR)"
    ),
)
async def scan_untrusted_document(
    payload: DocumentScanRequest,
    request: Request,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> DocumentScanResponse:
    require_feature("ENABLE_DOC_OCR")
    require_egress_allowed(request, purpose="document_processing")
    require_writes_allowed()
    lang_short = resolve_request_language(payload.language_code, accept_language, default="te")
    return await _process_untrusted_document(
        doc_type=payload.doc_type,
        raw_text=payload.ocr_text,
        business_category=payload.business_category,
        founder_id=founder_id,
        models=models,
        language_code=lang_short,
    )


@router.post(
    "/upload",
    status_code=status.HTTP_201_CREATED,
    response_model=DocumentScanResponse,
    summary=(
        "Upload bill/form image or text file into untrusted zero-tool OCR sandbox "
        "(ENABLE_DOC_OCR)"
    ),
)
async def upload_untrusted_document(
    request: Request,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    file: UploadFile = File(...),
    doc_type: str = Form(default="supplier_bill"),
    business_category: str | None = Form(default=None),
    language_code: str | None = Form(default=None),
    accept_language: Annotated[str | None, Header(alias="Accept-Language")] = None,
) -> DocumentScanResponse:
    require_feature("ENABLE_DOC_OCR")
    require_egress_allowed(request, purpose="document_processing")
    require_writes_allowed()
    lang_short = resolve_request_language(language_code, accept_language, default="te")
    raw_bytes = await read_bounded_upload(
        file,
        max_bytes=DEFAULT_MAX_DOCUMENT_BYTES,
        media_label_en="document",
        media_label_te="డాక్యుమెంట్",
        media_label_hi="दस्तावेज़",
        error_code="DOCUMENT_TOO_LARGE",
    )
    filename = (file.filename or "document").lower()
    content_type = (file.content_type or "").split(";", 1)[0].strip().lower()
    binary_ext_mime = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".pdf": "application/pdf",
    }
    matched_ext_mime = next(
        (mime for ext, mime in binary_ext_mime.items() if filename.endswith(ext)),
        None,
    )
    is_binary_doc = (
        content_type.startswith("image/")
        or content_type == "application/pdf"
        or matched_ext_mime is not None
    )
    if is_binary_doc:
        detected_mime = (
            content_type
            if content_type.startswith("image/") or content_type == "application/pdf"
            else (matched_ext_mime or "image/jpeg")
        )
        return await _process_untrusted_document(
            doc_type=doc_type,
            raw_text=(
                f"Uploaded {doc_type} file: {file.filename or 'upload'} "
                f"({len(raw_bytes)} bytes)"
            ),
            business_category=business_category,
            founder_id=founder_id,
            models=models,
            image_bytes=raw_bytes,
            mime_type=detected_mime,
            language_code=lang_short,
        )

    decoded_text = raw_bytes.decode("utf-8", errors="ignore").strip()
    if not decoded_text:
        decoded_text = f"Uploaded file {file.filename or 'document'} ({len(raw_bytes)} bytes)"
    return await _process_untrusted_document(
        doc_type=doc_type,
        raw_text=decoded_text,
        business_category=business_category,
        founder_id=founder_id,
        models=models,
        language_code=lang_short,
    )


@router.get(
    "",
    response_model=list[DocumentRecordResponse],
    summary="List scanned documents for the authenticated founder under RLS (F05)",
    responses={
        403: {
            "description": "DOCUMENT_CONSENT_REQUIRED: full document details withheld.",
            "content": {"application/json": {"schema": {
                "type": "object", "required": ["error"],
                "properties": {"error": {
                    "type": "object",
                    "required": ["code", "message_en", "message_te", "message_hi", "details"],
                    "properties": {
                        "code": {"type": "string", "const": "DOCUMENT_CONSENT_REQUIRED"},
                        "message_en": {"type": "string"}, "message_te": {"type": "string"},
                        "message_hi": {"type": "string"}, "details": {"type": "object"},
                    },
                }},
            }}},
        }
    },
)
async def list_documents(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    response: Response,
) -> list[DocumentRecordResponse]:
    response.headers["Cache-Control"] = "private, no-store"
    scope = (Consent.founder_id == founder_id, Consent.purpose == "document_processing")
    last_event = select(func.max(Consent.created_at)).where(*scope).correlate(None).scalar_subquery()
    # For a full history read require one unambiguous latest grant, not arbitrary tie order.
    lease = select(
        (func.count(Consent.id) == 1)
        & (func.count(Consent.id).filter(Consent.status == "granted") == 1)
    ).where(*scope, Consent.created_at == last_event).correlate(None)

    async def require_current(session) -> None:
        if await session.scalar(lease) is not True:
            raise SahayakError(
                code="DOCUMENT_CONSENT_REQUIRED",
                message_en="Current consent is required to read document details.",
                message_te="పత్రంలోని వివరాలు చూడడానికి ప్రస్తుత అనుమతి కావాలి.",
                message_hi="दस्तावेज़ का विवरण देखने के लिए अभी की सहमति चाहिए।",
                status_code=status.HTTP_403_FORBIDDEN,
            )

    async with founder_rls_transaction(founder_id) as session:
        await require_current(session)
        rows = (
            await session.execute(
                select(Document)
                .where(Document.founder_id == founder_id, lease.scalar_subquery().is_(True))
                .order_by(desc(Document.created_at))
            )
        ).scalars().all()
        # The SELECT also checks its own snapshot, closing the check/read gap. A
        # withdrawal during listing must not look like legitimate empty history.
        await require_current(session)
        return [
            DocumentRecordResponse(
                id=r.id,
                doc_type=r.doc_type,
                redacted_storage_key=r.redacted_storage_key,
                extracted_json=r.extracted_json,
                redaction_summary=r.redaction_summary,
                confirmation_status=r.confirmation_status,  # type: ignore[arg-type]
                created_at=r.created_at,
            )
            for r in rows
        ]


@router.get(
    "/status-history",
    response_model=list[DocumentStatusEntry],
    summary="Read up to 20 recent document labels and review statuses without opening details",
)
async def list_document_status_history(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    response: Response,
) -> list[DocumentStatusEntry]:
    response.headers["Cache-Control"] = "private, no-store"
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(Document.id, Document.doc_type, Document.confirmation_status)
                .where(Document.founder_id == founder_id)
                .order_by(desc(Document.created_at), desc(Document.id))
                .limit(20)
            )
        ).all()
        return [
            DocumentStatusEntry(
                id=id_,
                doc_type=kind if kind in {"supplier_bill", "application_form", "bank_rejection_letter"} else "unknown",
                confirmation_status=state if state in {"unconfirmed", "confirmed", "rejected"} else "unknown",
            )
            for id_, kind, state in rows
        ]


@router.post(
    "/{doc_id}/confirm",
    response_model=DocumentRecordResponse | DocumentRejectAcknowledgement,
    summary="Explicitly confirm or reject extracted document data (F05)",
)
async def confirm_document(
    doc_id: UUID,
    payload: DocumentConfirmRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> DocumentRecordResponse | DocumentRejectAcknowledgement:
    async with founder_rls_transaction(founder_id) as session:
        doc = (
            await session.execute(
                select(Document)
                .where(Document.id == doc_id, Document.founder_id == founder_id)
                .with_for_update()
            )
        ).scalar_one_or_none()
        if doc is None:
            raise SahayakError(
                code="DOCUMENT_NOT_FOUND",
                message_en="Document not found.",
                message_te="పత్రం కనుగొనబడలేదు.",
                message_hi="दस्तावेज़ नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        requested = payload.confirmation_status
        current = doc.confirmation_status
        if current != "unconfirmed" and current != requested:
            raise SahayakError(
                code="DOCUMENT_REVIEW_STATE_CONFLICT",
                message_en="This review cannot replace the recorded decision.",
                message_te="ఇప్పటికే నమోదైన నిర్ణయాన్ని ఈ సమీక్షతో మార్చలేరు.",
                message_hi="इस समीक्षा से पहले दर्ज निर्णय को बदला नहीं जा सकता।",
                status_code=status.HTTP_409_CONFLICT,
            )
        # Equal-time events have no reliable ordering. A tie cannot hide a withdrawal.
        consent_scope = (
            Consent.founder_id == founder_id,
            Consent.purpose == "document_processing",
        )
        last_event = (
            select(func.max(Consent.created_at)).where(*consent_scope).correlate(None)
        ).scalar_subquery()
        latest_states = (
            await session.execute(
                select(Consent.status).where(*consent_scope, Consent.created_at == last_event)
            )
        ).scalars().all()
        consent_current = bool(latest_states) and all(state == "granted" for state in latest_states)
        if requested == "confirmed":
            if not consent_current:
                raise SahayakError(
                    code="DOCUMENT_CONSENT_REQUIRED",
                    message_en="Current document processing consent is required to confirm.",
                    message_te="నిర్ధారించడానికి పత్రం పరిశీలనకు మీ ప్రస్తుత అనుమతి అవసరం.",
                    message_hi="पुष्टि करने के लिए दस्तावेज़ पढ़ने की आपकी मौजूदा सहमति चाहिए।",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            if current == "unconfirmed" and (
                not isinstance(doc.extracted_json, dict)
                or doc.extracted_json.get("is_legible") is not True
            ):
                raise SahayakError(
                    code="DOCUMENT_LEGIBILITY_REQUIRED",
                    message_en="Readability was not established. No confirmation was recorded.",
                    message_te="పత్రం చదవగలిగినట్లు తేలలేదు. నిర్ధారణ నమోదు చేయలేదు.",
                    message_hi="दस्तावेज़ साफ़ पढ़ा जा सकता है, यह तय नहीं है। पुष्टि दर्ज नहीं हुई।",
                    status_code=status.HTTP_409_CONFLICT,
                )
        if current == "unconfirmed":
            # Reject is a review decision, not deletion; an exact replay has no new effect.
            doc.confirmation_status = requested
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type=f"document_{requested}",
                    entity_type="documents",
                    entity_id=str(doc.id),
                    payload_json={"confirmation_status": requested},
                )
            )
        if not consent_current:
            # Rejecting is not deletion or permission to disclose the stored extraction.
            return DocumentRejectAcknowledgement(
                id=doc.id, confirmation_status="rejected", contents_withheld=True
            )
        return DocumentRecordResponse(
            id=doc.id,
            doc_type=doc.doc_type,
            redacted_storage_key=doc.redacted_storage_key,
            extracted_json=doc.extracted_json,
            redaction_summary=doc.redaction_summary,
            confirmation_status=doc.confirmation_status,  # type: ignore[arg-type]
            created_at=doc.created_at,
        )


async def _load_business_pack_inputs(
    founder_id: UUID,
) -> tuple[str, dict, int, int, dict | None, str, str | None]:
    async with founder_rls_transaction(founder_id) as session:
        founder = (
            await session.execute(select(Founder).where(Founder.id == founder_id))
        ).scalar_one()
        cat, _, _, offering, _ = await get_active_business_profile_in_tx(session, founder_id)
        facts = (
            await session.execute(
                select(FounderContext).where(
                    FounderContext.founder_id == founder_id,
                    FounderContext.status == "confirmed",
                    FounderContext.superseded_by.is_(None),
                )
            )
        ).scalars().all()
        confirmed_map = {f.fact_key: f.fact_value for f in facts}

        comp_count = int(
            (
                await session.execute(
                    select(func.count(CompetitorObservation.id)).where(
                        CompetitorObservation.founder_id == founder_id
                    )
                )
            ).scalar_one()
        )
        pilot_count = int(
            (
                await session.execute(
                    select(func.count(PilotExperiment.id)).where(
                        PilotExperiment.founder_id == founder_id
                    )
                )
            ).scalar_one()
        )
        latest_scen = (
            await session.execute(
                select(FinancialScenario)
                .where(FinancialScenario.founder_id == founder_id)
                .order_by(desc(FinancialScenario.created_at))
                .limit(1)
            )
        ).scalar_one_or_none()
        return (
            founder.display_name,
            confirmed_map,
            comp_count,
            pilot_count,
            latest_scen.outputs_json if latest_scen else None,
            cat,
            offering,
        )


@router.post(
    "/business-pack",
    response_model=BusinessPackResponse,
    summary="Generate domain-aware Business Pack & PDF stamped 'Draft for Independent Review'",
)
async def generate_business_pack(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> BusinessPackResponse:
    name, confirmed_map, comp_count, pilot_count, latest_out, cat, offering = (
        await _load_business_pack_inputs(founder_id)
    )
    manifest, pdf_b64 = build_single_source_business_pack(
        founder_name=name,
        confirmed_facts=confirmed_map,
        competitor_count=comp_count,
        pilot_count=pilot_count,
        latest_scenario_outputs=latest_out,
        business_category=cat,
        offering_name=offering,
    )

    async with founder_rls_transaction(founder_id) as session:
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="business_pack_generated",
                entity_type="founders",
                entity_id=str(founder_id),
                payload_json={"watermark": manifest.watermark, "business_category": cat},
            )
        )

    return BusinessPackResponse(
        founder_name=manifest.founder_name,
        business_category=manifest.business_category,
        watermark=manifest.watermark,
        telugu_spoken_pitch=manifest.telugu_spoken_pitch,
        hindi_spoken_pitch=manifest.hindi_spoken_pitch,
        english_pitch_summary=manifest.english_pitch_summary,
        sections=[s.model_dump() for s in manifest.sections],
        shared_phone_warning_te=manifest.shared_phone_warning_te,
        shared_phone_warning_hi=manifest.shared_phone_warning_hi,
        shared_phone_warning_en=manifest.shared_phone_warning_en,
        pdf_base64=pdf_b64,
    )


@router.get(
    "/business-pack/pdf",
    summary="Download Draft Business Pack PDF stamped 'Draft for Independent Review' (F05)",
)
async def download_business_pack_pdf(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> Response:
    name, confirmed_map, comp_count, pilot_count, latest_out, cat, offering = (
        await _load_business_pack_inputs(founder_id)
    )
    manifest, _ = build_single_source_business_pack(
        founder_name=name,
        confirmed_facts=confirmed_map,
        competitor_count=comp_count,
        pilot_count=pilot_count,
        latest_scenario_outputs=latest_out,
        business_category=cat,
        offering_name=offering,
        render_pdf=False,
    )
    pdf_bytes = render_draft_business_pack_pdf(manifest)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="sahayakai_draft_business_pack.pdf"',
            "X-Document-Watermark": manifest.watermark,
        },
    )
