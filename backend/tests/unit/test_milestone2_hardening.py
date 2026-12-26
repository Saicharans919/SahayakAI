"""Milestone 2 regression tests: language lock, resilience, 429 fallback, OCR/PII, and policy accuracy."""

import base64
import io
import json
import time
import wave
from datetime import date
from decimal import Decimal
from uuid import uuid4

import httpx
import pytest
from httpx import AsyncClient

from app.api.v1 import compiler as compiler_api
from app.core.config import Settings
from app.core.exceptions import SahayakError
from app.core.language import (
    localize_action_type,
    native_script_lock_instruction,
    normalize_bcp47_lang,
    normalize_short_lang,
    resolve_request_language,
    sanitize_tts_text,
)
from app.prompts.loader import render_prompt
from app.services.compiler.pipeline import (
    build_drafts_from_llm_or_fallback,
    extract_spoken_drafts,
)
from app.services.compiler.plan_repair import build_plan_repair_tasks_hi
from app.services.docs.business_pack import build_single_source_business_pack
from app.services.docs.redactor import redact_nested_value, redact_sensitive_identifiers
from app.services.domain_registry import get_domain_pack
from app.services.gateways.factory import (
    get_llm_gateway,
    get_tts_adapter,
    get_vision_adapter,
)
from app.services.gateways.mock_adapters import MockTTSAdapter
from app.services.gateways.providers import clear_embedding_cache
from app.services.pilot.scoring import generate_domain_options
from app.services.policy.evaluator import evaluate_policy_rule
from app.services.policy.loader import load_policy_corpus
from app.services.policy.rag_explainer import PostRulePolicyRAGExplainer


def _gemini_settings() -> Settings:
    return Settings(
        app_env="development",
        gemini_api_key="fake-gemini-key",
        asr_model="gemini:gemini-2.5-flash-audio",
        llm_model="gemini:gemini-2.5-flash",
        tts_model="gemini:gemini-2.5-flash-preview-tts",
        vlm_model="gemini:gemini-2.5-flash",
        embedding_model="gemini:gemini-embedding-001",
    )


def test_language_helpers_and_pure_script_readbacks() -> None:
    assert normalize_short_lang("hi-IN,hi;q=0.9,en;q=0.8") == "hi"
    assert normalize_bcp47_lang("hi") == "hi-IN"
    assert resolve_request_language("unknown", "en-IN,en;q=0.9") == "en"
    assert "తెలుగు" in native_script_lock_instruction("te")
    assert "हिन्दी" in native_script_lock_instruction("hi")

    for raw_action in ("expense", "sale", "udhaar_sale", "advance", "owner_draw", "order_cancel"):
        te_label = localize_action_type(raw_action, "te")
        hi_label = localize_action_type(raw_action, "hi")
        assert raw_action not in te_label
        assert raw_action not in hi_label

        _, rb_te = render_prompt("action_compiler", "readback_te", amount="120.00", action_type=te_label)
        _, rb_hi = render_prompt("action_compiler", "readback_hi", amount="120.00", action_type=hi_label)
        assert raw_action not in rb_te
        assert raw_action not in rb_hi

    sanitized_hi = sanitize_tts_text("₹250 udhaar_sale Rs. 100 applicable", "hi-IN")
    assert "udhaar_sale" not in sanitized_hi
    assert "applicable" not in sanitized_hi
    assert "Rs." not in sanitized_hi
    assert "उधार बिक्री" in sanitized_hi

    err = SahayakError(code="TEST_ERR", message_en="Err", message_te="లోపం")
    assert err.message_hi  # Hindi default present


def test_compiler_no_100_fabrication_owner_draw_and_localized_clarification() -> None:
    fid = uuid4()
    # Unparseable / amount-less utterance must NEVER fabricate ₹100.00
    res = extract_spoken_drafts(
        transcript="random hello without any rupees or item",
        founder_id=fid,
        business_category="food",
    )
    assert res.status == "needs_clarification"
    assert res.drafts == []
    assert "amount_inr" in res.missing_clarifications
    assert res.clarification_question_te and res.clarification_question_hi

    # Clarification in Telugu must NOT inject English input_cost_labels
    ambiguous = extract_spoken_drafts(
        transcript="10 tiffins ₹100 and ₹600 vegetables",
        founder_id=fid,
        business_category="food",
    )
    assert ambiguous.status == "needs_clarification"
    assert ambiguous.clarification_question_te is not None
    assert "Fresh Vegetables" not in ambiguous.clarification_question_te
    assert "materials" not in ambiguous.clarification_question_te.lower()

    # owner_draw must be preserved instead of coerced to expense
    live_owner = build_drafts_from_llm_or_fallback(
        llm_payload={
            "status": "drafted",
            "drafts": [{"action_type": "owner_draw", "amount_inr": "500.00", "note": "home"}],
        },
        llm_model_version="gemini:gemini-2.5-flash",
        transcript="took 500 home",
        founder_id=fid,
        business_category="food",
    )
    assert live_owner.status == "drafted"
    assert live_owner.drafts[0].action_type == "owner_draw"
    assert live_owner.drafts[0].amount_inr == Decimal("500.00")

    # parse_error flag falls back cleanly (no ₹100 fabrication)
    bad_json = build_drafts_from_llm_or_fallback(
        llm_payload={"parse_error": True, "raw_text": "not json"},
        llm_model_version="gemini:gemini-2.5-flash",
        transcript="hmm unclear",
        founder_id=fid,
        business_category="food",
    )
    assert bad_json.status == "needs_clarification"
    assert bad_json.drafts == []


def test_hindi_parity_pilot_plan_repair_and_business_pack() -> None:
    opts = generate_domain_options(
        business_category="tailoring",
        daily_hours_available=Decimal("4"),
        business_limit_inr=Decimal("4000"),
    )
    assert opts and all(opt.title_hi for opt in opts)

    hi_tasks = build_plan_repair_tasks_hi(
        "order_cancellation_post_shop",
        {"cancelled_orders": 4, "loss_inr": "100.00", "business_category": "food"},
    )
    assert len(hi_tasks) == 3
    assert all(any("\u0900" <= ch <= "\u097f" for ch in line) for line in hi_tasks)

    manifest, pdf_b64 = build_single_source_business_pack(
        founder_name="Anitha",
        confirmed_facts={},
        competitor_count=2,
        pilot_count=1,
        latest_scenario_outputs=None,
        business_category="tailoring",
        render_pdf=False,
    )
    assert pdf_b64 == ""
    assert manifest.hindi_spoken_pitch
    assert manifest.shared_phone_warning_hi
    assert all(sec.body_hi for sec in manifest.sections)


def test_policy_accuracy_gst_svanidhi_vishwakarma_dpdp_and_care_repair() -> None:
    corpus = load_policy_corpus()
    rule_map = {r.rule_code: r for r in corpus.rules}

    # 1. GST Telangana default = ₹20L for retail goods (NOT ₹40L!)
    gst_ts = evaluate_policy_rule(
        rule_map["GST_TRIAGE_CGST"],
        {
            "annual_turnover_inr": "2500000",
            "uses_delivery_aggregator": False,
            "interstate_supply": False,
            "state": "Telangana",
        },
        as_of=date(2026, 6, 1),
        business_category="retail_vending",
        require_verified_provenance=False,
    )
    assert gst_ts.outcome == "applicable"
    assert "₹20 lakh" in gst_ts.reason_en
    assert gst_ts.reason_hi and gst_ts.guardrail_te and gst_ts.guardrail_hi

    # 2. GST Maharashtra opted-in = ₹40L for exclusive goods
    gst_mh = evaluate_policy_rule(
        rule_map["GST_TRIAGE_CGST"],
        {
            "annual_turnover_inr": "2500000",
            "uses_delivery_aggregator": False,
            "interstate_supply": False,
            "state": "Maharashtra",
        },
        as_of=date(2026, 6, 1),
        business_category="retail_vending",
        require_verified_provenance=False,
    )
    assert gst_mh.outcome == "not_applicable"
    assert "₹40 lakh" in gst_mh.reason_en

    # 3. GST Manipur special-category = ₹10L
    gst_mn = evaluate_policy_rule(
        rule_map["GST_TRIAGE_CGST"],
        {
            "annual_turnover_inr": "1200000",
            "uses_delivery_aggregator": False,
            "interstate_supply": False,
            "state": "Manipur",
        },
        as_of=date(2026, 6, 1),
        business_category="retail_vending",
        require_verified_provenance=False,
    )
    assert gst_mn.outcome == "applicable"
    assert "₹10 lakh" in gst_mn.reason_en

    # 4. Retail goods online marketplace must NOT claim Sec 9(5) 5% restaurant GST
    gst_mkt = evaluate_policy_rule(
        rule_map["GST_TRIAGE_CGST"],
        {
            "annual_turnover_inr": "500000",
            "uses_delivery_aggregator": True,
            "interstate_supply": False,
            "state": "Telangana",
        },
        as_of=date(2026, 6, 1),
        business_category="retail_vending",
        require_verified_provenance=False,
    )
    assert "NOT covered by Sec 9(5)" in gst_mkt.reason_en

    # 5. PM SVANidhi 2025 tranches (₹15k/₹25k/₹50k + ₹30k RuPay)
    sv = evaluate_policy_rule(
        rule_map["PM_SVANIDHI_2020"],
        {"is_urban_street_vendor": True, "has_vending_certificate_or_lor": True},
        as_of=date(2026, 6, 1),
        business_category="retail_vending",
        require_verified_provenance=False,
    )
    assert sv.outcome == "applicable"
    assert "15,000" in (sv.matched_tier or "")
    assert "25,000" in (sv.matched_tier or "")
    assert "50,000" in (sv.matched_tier or "")
    assert "30,000" in (sv.matched_tier or "")

    # 6. PM Vishwakarma includes newly added trades & care_repair excludes ineligible ones
    eligible = set(rule_map["PM_VISHWAKARMA_2023"].conditions["eligible_trades"])
    for trade in ("boat_maker", "armourer", "hammer_and_tool_kit_maker", "mason", "fishing_net_maker"):
        assert trade in eligible
    care_chip_ids = {c.id for c in get_domain_pack("care_repair").skill_chips}
    assert care_chip_ids.isdisjoint({"beauty_parlour", "appliance_repair", "elder_child_care"})

    # 7. DPDP evaluator branch wired cleanly
    dpdp_granted = evaluate_policy_rule(
        rule_map["DPDP_ACT_RULES_2025"],
        {"consent_purpose": "document_processing", "consent_status": "granted"},
        as_of=date(2026, 6, 1),
        require_verified_provenance=False,
    )
    assert dpdp_granted.outcome == "applicable"
    assert dpdp_granted.matched_tier == "DPDP Consent Active (document_processing)"
    dpdp_withdrawn = evaluate_policy_rule(
        rule_map["DPDP_ACT_RULES_2025"],
        {"consent_purpose": "document_processing", "consent_status": "withdrawn"},
        as_of=date(2026, 6, 1),
    )
    assert dpdp_withdrawn.outcome == "not_applicable"
    assert dpdp_withdrawn.matched_tier == "Processing Blocked (withdrawn)"


@pytest.mark.asyncio
async def test_policy_explainer_pure_script_guardrails() -> None:
    corpus = load_policy_corpus()
    rule = next(r for r in corpus.rules if r.rule_code == "PM_SVANIDHI_2020")
    ev = evaluate_policy_rule(
        rule,
        {"is_urban_street_vendor": True, "has_vending_certificate_or_lor": True},
        as_of=date(2026, 6, 1),
        business_category="retail_vending",
    )
    explainer = PostRulePolicyRAGExplainer()
    cited = await explainer.explain(ev)
    assert rule.guardrail not in cited.explanation_te
    assert rule.guardrail not in cited.explanation_hi
    assert cited.explanation_hi


@pytest.mark.asyncio
async def test_redactor_formatted_phone_and_nested_ocr_fields() -> None:
    raw = "Call +91-98765-43210 or 91234 56789, PAN ABCDE1234F, Aadhaar 1234-5678-9012"
    res = redact_sensitive_identifiers(raw)
    assert "98765" not in res.redacted_text
    assert "91234" not in res.redacted_text
    assert "ABCDE1234F" not in res.redacted_text
    assert "1234-5678-9012" not in res.redacted_text
    assert res.counts.get("phone", 0) == 2

    nested, counts = redact_nested_value(
        {
            "vendor_name": "Ramesh Store +91-98765-43210",
            "line_items": [{"item": "A/C 987654321098", "amount_inr": "500"}],
            "key_issues": ["PAN ABCDE1234F exposed"],
        }
    )
    assert "98765" not in nested["vendor_name"]
    assert "987654321098" not in nested["line_items"][0]["item"]
    assert "ABCDE1234F" not in nested["key_issues"][0]
    assert counts["phone"] == 1 and counts["pan"] == 1


@pytest.mark.asyncio
async def test_mock_tts_valid_wav_and_gemini_429_fallback_and_empty_candidates() -> None:
    mock_tts = await MockTTSAdapter().synthesize("नमस्ते", language_code="hi-IN")
    assert mock_tts.fallback_to_browser is True
    wav_bytes = base64.b64decode(mock_tts.audio_base64)
    assert len(wav_bytes) > 44
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        assert wf.getnframes() > 0

    seen_urls: list[str] = []
    seen_bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        body = json.loads(request.content.decode("utf-8"))
        seen_bodies.append(body)
        # Primary gemini-2.5-flash always returns 429 -> should retry & fallback to 2.5-flash-lite
        if "gemini-2.5-flash:generateContent" in str(request.url):
            return httpx.Response(429, headers={"Retry-After": "0.01"}, json={"error": "quota"})
        if "gemini-2.5-flash-lite:generateContent" in str(request.url):
            return httpx.Response(
                200,
                json={"candidates": []},  # Empty candidates must NEVER raise IndexError
            )
        if "gemini-2.5-flash-preview-tts:generateContent" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "inlineData": {
                                            "mimeType": "audio/L16;rate=24000",
                                            "data": base64.b64encode(b"\x00\x00" * 100).decode(),
                                        }
                                    }
                                ]
                            }
                        }
                    ]
                },
            )
        return httpx.Response(200, json={"candidates": []})

    clear_embedding_cache()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        cfg = _gemini_settings()
        llm = get_llm_gateway(cfg, model_override="gemini:gemini-2.5-flash", http_client=client)
        res = await llm.generate_structured(
            schema_name="Test", system_prompt="sys", user_input="hi"
        )
        assert res.structured_payload.get("parse_error") is True
        assert any("gemini-2.5-flash-lite:generateContent" in u for u in seen_urls)

        tts = get_tts_adapter(cfg, model_override="gemini:gemini-2.5-flash-preview-tts", http_client=client)
        tts_res = await tts.synthesize("₹100 udhaar_sale", language_code="hi-IN", slow_mode=True)
        assert tts_res.fallback_to_browser is False
        assert tts_res.slow_mode is True
        tts_body = seen_bodies[-1]
        spoken_text = tts_body["contents"][0]["parts"][0]["text"]
        assert "Speak slowly" not in spoken_text
        assert "udhaar_sale" not in spoken_text
        assert "speech_metadata" not in tts_body
        assert tts_body["generationConfig"]["responseModalities"] == ["AUDIO"]
        assert (
            tts_body["generationConfig"]["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"][
                "voiceName"
            ]
            == "Kore"
        )

        # OCR requests ONLY active language summary & enforces responseSchema
        vlm = get_vision_adapter(cfg, model_override="gemini:gemini-2.5-flash", http_client=client)
        vlm_res = await vlm.extract_untrusted_document(
            doc_type="supplier_bill",
            redacted_text_or_caption="Bill ₹500",
            language_code="hi",
        )
        assert vlm_res.is_legible is False
        assert vlm_res.retry_hint


@pytest.mark.asyncio
async def test_screen_all_fast_no_embeddings_and_voice_turn_and_tts_cache(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.gateways import factory as gateway_factory

    def _forbid_embedding(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("screen-all must not call external embeddings")

    monkeypatch.setattr(gateway_factory, "get_embedding_adapter", _forbid_embedding)
    load_policy_corpus()
    compiler_api.clear_tts_cache()
    t0 = time.perf_counter()
    screen = await api_client.post(
        "/v1/policy/screen-all",
        headers={"Accept-Language": "hi-IN"},
        json={
            "business_category": "retail_vending",
            "facts": {
                "annual_turnover_inr": "2500000",
                "uses_delivery_aggregator": False,
                "interstate_supply": False,
                "state": "Telangana",
            },
        },
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000
    assert screen.status_code == 200
    assert elapsed_ms < 500  # zero external embedding calls; static chunk cache
    data = screen.json()
    assert all(item["cited_explanation_hi"] for item in data["items"])
    gst_item = next(i for i in data["items"] if i["evaluation"]["rule_code"] == "GST_TRIAGE_CGST")
    assert gst_item["evaluation"]["outcome"] == "unverified_lead"
    assert gst_item["evaluation"]["provenance_verified"] is False

    # Voice turn cancel intent (Hindi negation)
    cancel_resp = await api_client.post(
        "/v1/compiler/voice-turn",
        files={"file": ("note.txt", "मत लिखो".encode(), "text/plain")},
        data={"language_code": "hi"},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancel"
    assert cancel_resp.json()["drafts"] == []

    # Voice turn unparseable text -> needs_clarification (NO ₹100.00 fabrication)
    clar_resp = await api_client.post(
        "/v1/compiler/voice-turn",
        files={"file": ("note.txt", b"hello world", "text/plain")},
        data={"language_code": "en"},
    )
    assert clar_resp.status_code == 200
    assert clar_resp.json()["status"] == "needs_clarification"
    assert clar_resp.json()["drafts"] == []

    # Mock TTS returns valid WAV & fallback_to_browser=True
    tts_resp = await api_client.post(
        "/v1/compiler/tts",
        json={"text": "नमस्ते", "language_code": "hi-IN", "slow_mode": False},
    )
    assert tts_resp.status_code == 200
    tts_body = tts_resp.json()
    assert tts_body["fallback_to_browser"] is True
    assert len(base64.b64decode(tts_body["audio_base64"])) > 44
