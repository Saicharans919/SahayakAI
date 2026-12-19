"""Milestone 1 regression tests: CORS-safe 500s, rate limits, seed dedup, beta flag & config."""

from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings, get_settings
from app.core.features import clear_feature_flags_cache
from app.core.rate_limit import reset_rate_limits
from app.core.security import create_access_token
from app.main import create_app
from app.services.policy.loader import load_district_contacts
from tests.conftest import live_db_enabled, postgres_reachable


@pytest.mark.asyncio
async def test_unhandled_exception_preserves_cors_headers() -> None:
    app = create_app()

    @app.get("/_test_boom")
    async def _boom() -> dict[str, str]:
        raise RuntimeError("Simulated crash")

    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        resp = await client.get(
            "/_test_boom",
            headers={"Origin": "http://127.0.0.1:5173"},
        )
    assert resp.status_code == 500
    assert resp.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"
    body = resp.json()
    assert body["error"]["code"] == "INTERNAL_SERVER_ERROR"
    assert body["error"]["message_en"]
    assert body["error"]["message_te"]


@pytest.mark.asyncio
async def test_orphaned_founder_token_returns_404_not_500(api_client: AsyncClient) -> None:
    if not live_db_enabled() and not postgres_reachable():
        pytest.skip("Postgres (:5432) is not running and RUN_LIVE_DB_TESTS!=1.")
    orphan_token = create_access_token(uuid4())
    headers = {"Authorization": f"Bearer {orphan_token}"}
    for method, path, kwargs in (
        ("GET", "/v1/auth/me", {}),
        ("PATCH", "/v1/auth/preferences", {"json": {"preferred_language": "hi-IN"}}),
        ("GET", "/v1/ops/udhaar", {}),
    ):
        resp = await api_client.request(method, path, headers=headers, **kwargs)
        assert resp.status_code == 404, f"Expected 404 for {method} {path}, got {resp.status_code}"
        assert resp.json()["error"]["code"] == "FOUNDER_NOT_FOUND"


@pytest.mark.asyncio
async def test_guest_transcribe_rate_limit_returns_429(api_client: AsyncClient) -> None:
    reset_rate_limits()
    headers = {"X-Forwarded-For": "203.0.113.42"}
    for _ in range(30):
        resp = await api_client.post(
            "/v1/compiler/transcribe",
            json={"audio_text_stub": "milk 100", "language_hint": "en-IN"},
            headers=headers,
        )
        assert resp.status_code == 200
    blocked = await api_client.post(
        "/v1/compiler/transcribe",
        json={"audio_text_stub": "milk 100", "language_hint": "en-IN"},
        headers=headers,
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
    assert blocked.json()["error"]["details"]["retry_after_sec"] >= 1


def test_district_contacts_single_source_has_no_duplicate_mentor() -> None:
    template = load_district_contacts()
    assert len(template.contacts) == 5
    categories = [c.category for c in template.contacts]
    assert len(set(categories)) == 5
    assert set(categories) == {"mentor", "shg", "csc", "dic", "bank_bc"}
    mentor = next(c for c in template.contacts if c.category == "mentor")
    assert "Food" not in mentor.name


@pytest.mark.asyncio
async def test_beta_languages_hidden_by_default_and_qa_disabled_in_prod(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clear_feature_flags_cache()
    app = create_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
        resp = await client.get("/v1/config/bootstrap")
    assert resp.status_code == 200
    data = resp.json()
    assert data["slices"]["ENABLE_BETA_LANGUAGES"] is False
    assert [lang["short"] for lang in data["supported_languages"]] == ["te", "hi", "en"]

    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()
    try:
        prod_app = create_app()
        async with AsyncClient(
            transport=ASGITransport(app=prod_app), base_url="http://testserver"
        ) as client:
            qa_resp = await client.get("/v1/qa/status")
            boot_resp = await client.get("/v1/config/bootstrap")
        assert qa_resp.status_code == 403
        assert boot_resp.json()["qa_enabled"] is False
    finally:
        get_settings.cache_clear()
        clear_feature_flags_cache()


def test_settings_resolved_model_slots_backward_compat() -> None:
    s_default = Settings(asr_model="mock", asr_provider=None)
    assert s_default.resolved_asr_model == "mock"

    s_legacy = Settings(asr_model="mock", asr_provider="sarvam")
    assert s_legacy.resolved_asr_model == "sarvam"

    s_canonical = Settings(asr_model="gemini:gemini-3.5-flash-lite", asr_provider="sarvam")
    assert s_canonical.resolved_asr_model == "gemini:gemini-3.5-flash-lite"
