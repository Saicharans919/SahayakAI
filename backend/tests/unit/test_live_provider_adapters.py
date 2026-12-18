"""Unit tests for live Sarvam, Gemini, Whisper, BHASHINI, OpenAI, Ollama & Embedding adapters."""

import base64
import json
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
            return httpx.Response(200, json={"audios": [base64.b64encode(b"WAV").decode()]})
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
        asr_res = await asr.transcribe(b"stub-audio", language_hint="unknown")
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

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        seen_urls.append(url)
        body = json.loads(request.content.decode("utf-8"))
        assert "tools" not in body
        if ":embedContent" in url:
            return httpx.Response(200, json={"embedding": {"values": [0.25] * 768}})
        if body.get("generationConfig", {}).get("responseModalities") == ["AUDIO"]:
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "inlineData": {
                                            "mimeType": "audio/wav",
                                            "data": base64.b64encode(b"GEM").decode(),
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
        asr = get_speech_adapter(
            cfg, model_override="gemini_audio:gemini-3.8-flash", http_client=client
        )
        assert "qty" in (await asr.transcribe(b"bytes")).transcript

        llm = get_llm_gateway(cfg, model_override="gemini:gemini-3.8-flash", http_client=client)
        llm_res = await llm.generate_structured(
            schema_name="Test", system_prompt="sys", user_input="hi"
        )
        assert llm_res.structured_payload["qty"] == 4

        tts = get_tts_adapter(
            cfg, model_override="gemini_tts:gemini-3.8-flash-lite-tts", http_client=client
        )
        assert (await tts.synthesize("hello", language_code="kn-IN")).provider.startswith(
            "gemini_tts"
        )

        vlm = get_vision_adapter(cfg, model_override="gemini:gemini-3.8-flash", http_client=client)
        assert (
            await vlm.extract_untrusted_document(
                doc_type="udyam_pdf", redacted_text_or_caption="Udyam"
            )
        ).tool_calls_attempted == 0

        emb = get_embedding_adapter(
            cfg, model_override="gemini:text-embedding-004", http_client=client
        )
        vec = await emb.embed("PM Vishwakarma tailor scheme")
        assert vec.dimensions == 768
        assert len(vec.vector) == 768

    assert any(":embedContent" in u for u in seen_urls)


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
