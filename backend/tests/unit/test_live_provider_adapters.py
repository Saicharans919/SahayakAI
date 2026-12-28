"""Unit tests for live Sarvam, Gemini, Whisper, BHASHINI, OpenAI, Ollama & Embedding adapters."""

import base64
import io
import json
import wave
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.services.gateways.factory import (
    get_embedding_adapter,
    get_llm_gateway,
    get_speech_adapter,
    get_tts_adapter,
    get_vision_adapter,
)
from app.services.gateways.mock_adapters import MockEmbeddingAdapter


def _settings(**overrides: Any) -> Settings:
    defaults = {
        "app_env": "test",
        "sarvam_api_key": "test-sarvam-key",
        "gemini_api_key": "test-gemini-key",
        "openai_api_key": "test-openai-key",
        "bhashini_api_key": "test-bhashini-key",
        "bhashini_user_id": "test-bhashini-user",
        "ollama_base_url": "http://ollama.local:11434",
        "ollama_model": "qwen2.5:7b",
    }
    defaults.update(overrides)
    return Settings(**defaults)


@pytest.mark.asyncio
async def test_sarvam_asr_llm_tts_malayalam_routing_and_vision() -> None:
    clip = io.BytesIO()
    with wave.open(clip, "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", ""))
        out.writeframes(b"\x00\x00" * 160)
    valid_wav = clip.getvalue()
    recorded_requests: list[tuple[str, dict[str, Any]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "/speech-to-text" in url:
            assert request.headers["api-subscription-key"] == "test-sarvam-key"
            recorded_requests.append((url, {}))
            return httpx.Response(
                200,
                json={"transcript": "10 ₹100 tiffins paid", "language_code": "te-IN"},
            )
        if "/text-to-speech" in url:
            body = json.loads(request.content.decode("utf-8"))
            recorded_requests.append((url, body))
            return httpx.Response(200, json={"audios": [base64.b64encode(valid_wav).decode()]})
        body = json.loads(request.content.decode("utf-8"))
        recorded_requests.append((url, body))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": json.dumps({"action": "sale", "amount_inr": "1000"})}}
                ],
                "usage": {"prompt_tokens": 12, "completion_tokens": 8},
            },
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        cfg = _settings()
        asr = get_speech_adapter(cfg, model_override="sarvam:saaras-v4-codemix", http_client=client)
        asr_res = await asr.transcribe(valid_wav, language_hint="unknown")
        assert asr_res.transcript == "10 ₹100 tiffins paid"
        assert asr_res.provider == "sarvam:saaras-v4-codemix"
        assert len(asr_res.detected_numbers) == 2

        llm = get_llm_gateway(cfg, model_override="sarvam:sarvam-105b", http_client=client)
        llm_res = await llm.generate_structured(
            schema_name="ActionDraft", system_prompt="sys", user_input="hi"
        )
        assert llm_res.structured_payload["amount_inr"] == "1000"

        tts = get_tts_adapter(cfg, model_override="sarvam:bulbul-v4-flash", http_client=client)
        tts_te = await tts.synthesize("నమస్కారం", language_code="te-IN", slow_mode=True)
        tts_ml = await tts.synthesize("നമസ്കാരം", language_code="ml-IN", slow_mode=False)
        assert tts_te.provider == "sarvam:bulbul:v4-flash"
        assert tts_ml.provider == "sarvam:bulbul:v3"

        vlm = get_vision_adapter(cfg, model_override="sarvam_vision:2.1", http_client=client)
        vlm_res = await vlm.extract_untrusted_document(
            doc_type="supplier_bill", redacted_text_or_caption="Rice ₹600"
        )
        assert vlm_res.tool_calls_attempted == 0

    tts_bodies = [b for u, b in recorded_requests if "/text-to-speech" in u]
    assert tts_bodies[0]["model"] == "bulbul:v4-flash"
    assert tts_bodies[0]["pace"] == 0.75
    assert tts_bodies[1]["model"] == "bulbul:v3"
    # A08: verify VLM chat completion request never carries tool definitions
    chat_bodies = [b for u, b in recorded_requests if "/chat/completions" in u]
    for body in chat_bodies:
        assert "tools" not in body


@pytest.mark.asyncio
async def test_gemini_asr_llm_tts_vision_and_768d_embeddings() -> None:
    seen_urls: list[str] = []
    seen_bodies: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        seen_urls.append(url)
        assert "key=" not in url
        assert request.headers.get("x-goog-api-key") == "test-gemini-key"
        body = json.loads(request.content.decode("utf-8"))
        seen_bodies.append(body)
        assert "tools" not in body
        if ":embedContent" in url:
            return httpx.Response(200, json={"embedding": {"values": [0.25] * 768}})
        if body.get("generationConfig", {}).get("responseModalities") == ["AUDIO"]:
            pcm_bytes = b"\x00\x00" * 120
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "inlineData": {
                                            "mimeType": "audio/L16;codec=pcm;rate=24000",
                                            "data": base64.b64encode(pcm_bytes).decode(),
                                        }
                                    }
                                ]
                            }
                        }
                    ]
                },
            )
        return httpx.Response(
            200,
            json={
                "candidates": [{"content": {"parts": [{"text": '{"ok": true, "qty": 4}'}]}}],
                "usageMetadata": {"promptTokenCount": 15, "candidatesTokenCount": 5},
            },
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        cfg = _settings()
        # Arena slot IDs use `gemini:` prefix with `-audio` suffix & webm MIME normalization
        asr = get_speech_adapter(
            cfg, model_override="gemini:gemini-2.5-flash-audio", http_client=client
        )
        asr_res = await asr.transcribe(b"bytes", mime_type="audio/webm;codecs=opus")
        assert "qty" in asr_res.transcript

        llm = get_llm_gateway(cfg, model_override="gemini:gemini-2.5-flash", http_client=client)
        llm_res = await llm.generate_structured(
            schema_name="Test", system_prompt="sys", user_input="hi"
        )
        assert llm_res.structured_payload["qty"] == 4

        # Arena slot ID uses `gemini:` prefix; raw L16 PCM wrapped into RIFF/WAVE
        tts = get_tts_adapter(
            cfg, model_override="gemini:gemini-2.5-flash-preview-tts", http_client=client
        )
        tts_res = await tts.synthesize("hello", language_code="kn-IN", slow_mode=True)
        assert tts_res.provider.startswith("gemini_tts")
        assert tts_res.mime_type == "audio/wav"
        decoded_wav = base64.b64decode(tts_res.audio_base64)
        assert decoded_wav[:4] == b"RIFF" and decoded_wav[8:12] == b"WAVE"

        # Vision sends binary image inlineData with zero tools (A08)
        vlm = get_vision_adapter(cfg, model_override="gemini:gemini-2.5-flash", http_client=client)
        vlm_res = await vlm.extract_untrusted_document(
            doc_type="supplier_bill",
            redacted_text_or_caption="Bill image",
            image_bytes=b"\xff\xd8\xff\xe0stubjpeg",
            mime_type="image/jpeg",
        )
        assert vlm_res.tool_calls_attempted == 0

        emb = get_embedding_adapter(
            cfg, model_override="gemini:gemini-embedding-001", http_client=client
        )
        vec = await emb.embed("PM Vishwakarma tailor scheme")
        assert vec.dimensions == 768
        assert len(vec.vector) == 768

    assert any("gemini-2.5-flash:generateContent" in u for u in seen_urls)
    assert any(":embedContent" in u for u in seen_urls)
    assert seen_bodies[0]["contents"][0]["parts"][1]["inlineData"]["mimeType"] == "audio/webm"
    assert seen_bodies[3]["contents"][0]["parts"][1]["inlineData"]["mimeType"] == "image/jpeg"


@pytest.mark.asyncio
async def test_sarvam_and_openai_vlm_attach_image_bytes_with_zero_tools() -> None:
    captured: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "is_legible": True,
                                    "detected_amounts_inr": ["250.00"],
                                    "plain_summary": "Bill ₹250",
                                }
                            )
                        }
                    }
                ]
            },
        )

    cfg = Settings(
        app_env="test",
        sarvam_api_key="fake-sarvam",
        openai_api_key="fake-openai",
    )
    img = b"\xff\xd8\xff\xe0fakejpeg"
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        for slot in ("sarvam:sarvam-vision-2.1", "openai:gpt-4o-mini"):
            vlm = get_vision_adapter(cfg, model_override=slot, http_client=client)
            res = await vlm.extract_untrusted_document(
                doc_type="supplier_bill",
                redacted_text_or_caption="Bill image",
                image_bytes=img,
                mime_type="image/jpeg",
            )
            assert res.tool_calls_attempted == 0

    assert len(captured) == 2
    for body in captured:
        assert "tools" not in body
        msg_content = body["messages"][0]["content"]  # type: ignore[index]
        assert isinstance(msg_content, list)
        assert msg_content[1]["type"] == "image_url"
        assert msg_content[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


def test_build_drafts_from_llm_or_fallback() -> None:
    from uuid import uuid4

    from app.services.compiler.pipeline import build_drafts_from_llm_or_fallback

    fid = uuid4()
    live = build_drafts_from_llm_or_fallback(
        llm_payload={
            "status": "drafted",
            "drafts": [
                {
                    "action_type": "sale",
                    "amount_inr": "1,250.5",
                    "items": [{"item": "meal", "qty": 10}],
                    "note": "10 meals paid UPI",
                }
            ],
        },
        llm_model_version="gemini:gemini-2.5-flash",
        transcript="ten meals 1250.50 paid",
        founder_id=fid,
        business_category="food",
    )
    assert live.status == "drafted"
    assert str(live.drafts[0].amount_inr) == "1250.50"
    assert live.drafts[0].action_type == "sale"

    # Malformed live output safely falls back to deterministic extractor
    fb = build_drafts_from_llm_or_fallback(
        llm_payload={"unexpected": True},
        llm_model_version="gemini:gemini-2.5-flash",
        transcript="10 tiffins ₹100 each paid",
        founder_id=fid,
        business_category="food",
    )
    assert fb.status == "drafted"
    assert str(fb.drafts[0].amount_inr) == "1000.00"


@pytest.mark.asyncio
async def test_ollama_whisper_bhashini_openai_and_production_credential_gate() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "/api/chat" in url:
            return httpx.Response(
                200,
                json={
                    "message": {"content": json.dumps({"status": "drafted"})},
                    "prompt_eval_count": 9,
                    "eval_count": 7,
                },
            )
        if "/api/embeddings" in url:
            return httpx.Response(200, json={"embedding": [0.1] * 384})
        if "/audio/transcriptions" in url:
            return httpx.Response(200, json={"text": "4 blouses ₹350 each"})
        if "/services/inference/pipeline" in url:
            body = json.loads(request.content.decode("utf-8"))
            task = body["pipelineTasks"][0]["taskType"]
            if task == "asr":
                return httpx.Response(
                    200, json={"pipelineResponse": [{"output": [{"source": "padi ₹100"}]}]}
                )
            return httpx.Response(
                200,
                json={"pipelineResponse": [{"audio": [{"audioContent": "QUJD"}]}]},
            )
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"field": "value"}'}}]},
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        cfg = _settings()
        ollama_llm = get_llm_gateway(cfg, model_override="ollama:qwen2.5:7b", http_client=client)
        assert (
            await ollama_llm.generate_structured(
                schema_name="S", system_prompt="sys", user_input="u"
            )
        ).model_version == "ollama:qwen2.5:7b"

        ollama_emb = get_embedding_adapter(
            cfg, model_override="ollama:nomic-embed-text", http_client=client
        )
        emb_res = await ollama_emb.embed("Kirana shop")
        assert emb_res.dimensions == 768
        assert len(emb_res.vector) == 768

        whisper = get_speech_adapter(
            cfg, model_override="whisper:large-v3-turbo", http_client=client
        )
        assert "350" in (await whisper.transcribe(b"wav")).transcript

        bhashini_asr = get_speech_adapter(
            cfg, model_override="bhashini:conformer", http_client=client
        )
        assert (await bhashini_asr.transcribe(b"wav")).transcript == "padi ₹100"

        bhashini_tts = get_tts_adapter(cfg, model_override="bhashini:tts", http_client=client)
        assert (await bhashini_tts.synthesize("hi")).audio_base64 == "QUJD"

        openai_vlm = get_vision_adapter(
            cfg, model_override="openai:gpt-4o-mini", http_client=client
        )
        assert (
            await openai_vlm.extract_untrusted_document(
                doc_type="bill", redacted_text_or_caption="ok"
            )
        ).tool_calls_attempted == 0

    # Production missing key MUST raise RuntimeError
    prod_cfg = Settings(app_env="production", sarvam_api_key="")
    with pytest.raises(RuntimeError, match="SARVAM_API_KEY"):
        await get_speech_adapter(prod_cfg, model_override="sarvam:saaras-v4").transcribe(b"audio")

    # Offline mock embedding returns deterministic normalized 768-dim vector
    mock_vec = await MockEmbeddingAdapter().embed("tailoring rate card")
    assert mock_vec.dimensions == 768
    assert len(mock_vec.vector) == 768
