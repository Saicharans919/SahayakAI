"""Unit & API tests for AI Co-Founder orchestrator and hardened Gemini TTS."""

import base64
import json
import re
from decimal import Decimal

import httpx
import pytest
from httpx import AsyncClient

from app.core.config import Settings, get_settings
from app.core.language import sanitize_tts_text
from app.services.cofounder.orchestrator import run_cofounder_turn
from app.services.gateways.factory import get_tts_adapter

RAW_ENUM_RE = re.compile(
    r"\b(applicable|not_applicable|stale_or_paused|missing_facts|udhaar_sale|owner_draw|bank_bc)\b"
)


@pytest.mark.asyncio
@pytest.mark.parametrize("lang", ["te", "hi", "en"])
async def test_cofounder_open_ended_mushroom_and_cooking_options(lang: str) -> None:
    mushroom_prompts = {
        "te": "మా దగ్గర మష్రూమ్ వ్యాపారం మొదలుపెట్టాలి",
        "hi": "मैं अपने पास मशरूम का बिज़नेस शुरू करना चाहता हूँ",
        "en": "I want to start a mushroom business near me",
    }
    res = await run_cofounder_turn(
        message=mushroom_prompts[lang],
        language_code=lang,
        llm_model="mock",
    )
    assert res.intent == "explore_business"
    assert res.proposal is not None
    assert res.proposal.can_approve is True
    assert len(res.proposal.business_options) >= 2
    first_opt = res.proposal.business_options[0]
    assert first_opt.recommended_home_reserve_inr > Decimal("0")
    assert first_opt.recommended_business_budget_inr > Decimal("0")
    assert len(first_opt.first_three_steps) == 3
    assert len(first_opt.schemes) >= 1
    assert any(s.rule_code == "FSSAI_REG_2026" for s in first_opt.schemes)
    assert not RAW_ENUM_RE.search(res.assistant_reply)
    assert not RAW_ENUM_RE.search(res.spoken_reply)
    if lang == "te":
        assert any("\u0c00" <= ch <= "\u0c7f" for ch in res.assistant_reply)
    if lang == "hi":
        assert any("\u0900" <= ch <= "\u097f" for ch in res.assistant_reply)

    cooking_res = await run_cofounder_turn(
        message="I'm good at cooking — help me start with ₹10,000",
        language_code=lang,
        llm_model="mock",
    )
    assert cooking_res.intent == "explore_business"
    assert cooking_res.proposal is not None
    assert len(cooking_res.proposal.business_options) == 3
    assert cooking_res.proposal.business_options[0].recommended_total_savings_inr == Decimal(
        "10000.00"
    )
    assert cooking_res.proposal.business_options[0].recommended_home_reserve_inr == Decimal(
        "6000.00"
    )
    assert cooking_res.proposal.business_options[0].recommended_business_budget_inr == Decimal(
        "4000.00"
    )


@pytest.mark.asyncio
async def test_cofounder_profit_planning_uses_decimal_engine() -> None:
    res = await run_cofounder_turn(
        message="If I sell 15 packs at ₹100, cost ₹60, what's my real profit?",
        language_code="en",
        llm_model="mock",
    )
    assert res.intent == "plan_profit"
    assert res.proposal is not None and res.proposal.profit_plan is not None
    plan = res.proposal.profit_plan
    assert plan.selling_price_per_unit_inr == Decimal("100.00")
    assert plan.unit_cost_inr == Decimal("60.00")
    assert plan.units_per_day == 15
    assert plan.revenue_inr == Decimal("1500.00")
    assert plan.total_operating_cost_inr == Decimal("900.00")
    assert plan.actual_profit_inr == Decimal("600.00")
    assert plan.cash_on_hand_inr == Decimal("600.00")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("phrase", "lang"),
    [
        ("मत लिखो", "hi"),
        ("రాయి వద్దు", "te"),
        ("don't save", "en"),
        ("spent ₹120 on milk, wait don't save", "en"),
    ],
)
async def test_cofounder_negation_cancel_safety(phrase: str, lang: str) -> None:
    res = await run_cofounder_turn(message=phrase, language_code=lang, llm_model="mock")
    assert res.intent == "cancel"
    assert res.proposal is None


@pytest.mark.asyncio
async def test_cofounder_record_money_and_zero_100_fabrication() -> None:
    ok_res = await run_cofounder_turn(
        message="spent ₹120 on milk",
        language_code="en",
        llm_model="mock",
    )
    assert ok_res.intent == "record_money"
    assert ok_res.proposal is not None
    assert ok_res.proposal.can_approve is True
    assert len(ok_res.proposal.money_drafts) == 1
    draft = ok_res.proposal.money_drafts[0]
    assert draft.action_type == "expense"
    assert draft.amount_inr == Decimal("120.00")
    assert "milk" in draft.item.lower()

    ambig_res = await run_cofounder_turn(
        message="hello there",
        language_code="te",
        llm_model="mock",
    )
    assert ambig_res.intent == "clarify"
    assert ambig_res.proposal is not None
    assert ambig_res.proposal.money_drafts == []
    assert "100.00" not in ambig_res.assistant_reply


@pytest.mark.asyncio
async def test_cofounder_api_endpoints_guest_and_schemes(api_client: AsyncClient) -> None:
    # 1. Guest turn for schemes in Telugu
    schemes_resp = await api_client.post(
        "/v1/cofounder/turn",
        json={
            "message": "నాకు ఏ ప్రభుత్వ పథకాలు అవసరం?",
            "language_code": "te",
            "founder_context": {"business_category": "retail_vending", "state": "Telangana"},
        },
    )
    assert schemes_resp.status_code == 200
    body = schemes_resp.json()
    assert body["intent"] == "check_schemes"
    assert len(body["proposal"]["schemes"]) >= 1
    assert not RAW_ENUM_RE.search(body["assistant_reply"])
    assert not RAW_ENUM_RE.search(body["spoken_reply"])

    # 2. Guest voice turn with text stub
    voice_resp = await api_client.post(
        "/v1/cofounder/voice-turn",
        files={"file": ("note.txt", "spent ₹120 on milk".encode(), "text/plain")},
        data={"language_code": "en"},
    )
    assert voice_resp.status_code == 200
    assert voice_resp.json()["intent"] == "record_money"

    # 3. Guest apply returns applied=True, persisted_remotely=False cleanly
    apply_resp = await api_client.post(
        "/v1/cofounder/apply",
        json={
            "apply_type": "business_setup",
            "language_code": "en",
            "business_setup": {
                "business_category": "food",
                "offering_name": "Home Oyster Mushroom Grow Bags",
                "unit_label": "pack",
                "total_savings_inr": "10000",
                "household_reserve_inr": "6000",
            },
        },
    )
    assert apply_resp.status_code == 200
    app_data = apply_resp.json()
    assert app_data["applied"] is True
    assert app_data["persisted_remotely"] is False
    assert app_data["business_limit_inr"] == "4000.00"


@pytest.mark.asyncio
async def test_gemini_tts_fallback_multipart_audio_and_preflight_badge(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Telugu TTS sanitizer converts SahayakAI & ₹ cleanly
    cleaned_te = sanitize_tts_text("SahayakAI ₹1,200 udhaar_sale", "te-IN")
    assert "SahayakAI" not in cleaned_te
    assert "₹" not in cleaned_te
    assert "రూపాయలు" in cleaned_te
    assert "ఉధార్ అమ్మకం" in cleaned_te

    seen_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        body = json.loads(request.content.decode("utf-8"))
        assert "speech_metadata" not in body
        assert "languageCode" not in body.get("generationConfig", {}).get("speechConfig", {})
        if "gemini-2.5-flash-preview-tts:generateContent" in str(request.url):
            return httpx.Response(400, json={"error": {"message": "unsupported"}})
        # Return audio in parts[1] (multi-part candidate) using snake_case inline_data
        pcm = b"\x00\x00" * 80
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {"text": "audio"},
                                {
                                    "inline_data": {
                                        "mime_type": "audio/L16;rate=24000",
                                        "data": base64.b64encode(pcm).decode("ascii"),
                                    }
                                },
                            ]
                        }
                    }
                ]
            },
        )

    cfg = Settings(
        app_env="test",
        gemini_api_key="fake-tts-key",
        tts_model="gemini:gemini-2.5-flash-preview-tts",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        adapter = get_tts_adapter(cfg, model_override="gemini:gemini-2.5-flash-preview-tts", http_client=client)
        res = await adapter.synthesize("నమస్కారం ₹100", language_code="te-IN", slow_mode=True)
    assert res.fallback_to_browser is False
    assert res.mime_type == "audio/wav"
    assert res.provider == "gemini_tts:gemini-2.5-pro-preview-tts"
    assert any("gemini-2.5-pro-preview-tts:generateContent" in u for u in seen_urls)
    assert base64.b64decode(res.audio_base64)[:4] == b"RIFF"

    # /v1/qa/preflight surfaces live_gemini vs mock tts_mode metadata
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("TTS_MODEL", "gemini:gemini-2.5-flash-preview-tts")
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key-for-preflight")
    get_settings.cache_clear()
    try:
        pf = await api_client.get("/v1/qa/preflight")
        assert pf.status_code == 200
        tts_check = next(c for c in pf.json()["checks"] if c["key"] == "tts_cache")
        assert tts_check["meta"]["tts_mode"] == "live_gemini"
        assert "LIVE GEMINI" in tts_check["detail"]
    finally:
        get_settings.cache_clear()
