"""TTS playback must honor the same stop/audience/grant boundary as ASR."""
import socket

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1 import compiler
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.services.gateways.mock_adapters import MockTTSAdapter


@pytest.mark.asyncio
async def test_tts_rejects_before_adapter_and_cache(monkeypatch):
    def no_network(*args, **kwargs):
        raise AssertionError("Unexpected network dispatch")

    monkeypatch.setattr(socket.socket, "connect", no_network)
    monkeypatch.setattr(socket.socket, "connect_ex", no_network)
    monkeypatch.setattr(socket, "create_connection", no_network)
    monkeypatch.setattr(socket, "getaddrinfo", no_network)
    monkeypatch.setenv("REQUIRE_EXPLICIT_AUDIENCE_GATE", "true")
    calls = []

    class OfflineProbe:
        async def synthesize(self, text, **kwargs):
            calls.append("adapter")
            result = await MockTTSAdapter().synthesize(text, **kwargs)
            return result.model_copy(update={"fallback_to_browser": False})

    monkeypatch.setattr(compiler, "get_tts_adapter", lambda **kwargs: OfflineProbe())
    compiler.clear_tts_cache()
    web = FastAPI()
    register_exception_handlers(web)
    web.include_router(compiler.router, prefix="/v1")
    payload = {"text": "Synthetic test", "language_code": "en-IN"}

    async with AsyncClient(transport=ASGITransport(app=web), base_url="http://testserver") as client:
        async def check(stop, audience, grant, expected_calls, expected_status):
            monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "true" if stop else "false")
            get_settings.cache_clear()
            headers = {}
            if audience:
                headers["X-Sahayak-Audience"] = audience
            if grant:
                headers["X-Sahayak-Purpose-Grant"] = grant
            response = await client.post("/v1/compiler/tts", json=payload, headers=headers)
            assert response.status_code == expected_status
            assert len(calls) == expected_calls
            return response

        try:
            await check(True, "adult", None, 0, 503)
            await check(False, "child", None, 0, 403)
            await check(False, None, None, 0, 403)
            await check(False, "adult", "denied", 0, 403)
            allowed = await check(False, "adult", None, 1, 200)
            assert allowed.json()["fallback_to_browser"] is False
            cached = await check(False, "adult", None, 1, 200)
            assert cached.json()["provider"] == "cache:mock"
            assert compiler.get_tts_cache_stats()["entries"] == 1
            # A real cache hit must not bypass any of the same gates.
            await check(True, "adult", None, 1, 503)
            await check(False, "child", None, 1, 403)
            await check(False, "adult", "revoked", 1, 403)
        finally:
            compiler.clear_tts_cache()
            get_settings.cache_clear()
