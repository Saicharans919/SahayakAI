"""Shared pytest fixtures for async FastAPI client, live-DB gating, and founder cleanup."""

import os
import random
import socket
from collections.abc import AsyncGenerator, Callable, Coroutine
from typing import Any
from urllib.parse import urlparse
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.core.database import dispose_engine
from app.core.rate_limit import reset_rate_limits
from app.main import create_app


@pytest.fixture(autouse=True)
def _reset_rate_limiter_state() -> Any:
    reset_rate_limits()
    yield
    reset_rate_limits()


def live_db_enabled() -> bool:
    return os.getenv("RUN_LIVE_DB_TESTS", "0") == "1"


def postgres_reachable(timeout_sec: float = 0.25) -> bool:
    """Return True if the configured Postgres host:port accepts a TCP connection."""
    parsed = urlparse(get_settings().database_url.replace("+asyncpg", ""))
    host = parsed.hostname or "localhost"
    port = parsed.port or 5432
    try:
        with socket.create_connection((host, port), timeout=timeout_sec):
            return True
    except OSError:
        return False


@pytest.fixture(scope="session", autouse=True)
def _force_mock_adapters_for_pytest() -> Any:
    """Keep pytest deterministic & ₹0 even when repo-root .env enables live Gemini."""
    if os.getenv("RUN_LIVE_GEMINI_TESTS", "0") == "1":
        yield
        return

    keys = (
        "ASR_PROVIDER",
        "TTS_PROVIDER",
        "LLM_PROVIDER",
        "VLM_PROVIDER",
        "ASR_MODEL",
        "LLM_MODEL",
        "TTS_MODEL",
        "VLM_MODEL",
        "EMBEDDING_MODEL",
    )
    previous = {k: os.environ.get(k) for k in keys}
    for k in keys:
        os.environ[k] = "mock"
    get_settings.cache_clear()
    try:
        yield
    finally:
        for k, v in previous.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        get_settings.cache_clear()


@pytest.fixture
async def api_client() -> AsyncGenerator[AsyncClient, None]:
    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client
    await dispose_engine()


@pytest.fixture
async def register_test_founder(
    api_client: AsyncClient,
) -> AsyncGenerator[
    Callable[..., Coroutine[Any, Any, dict[str, Any]]],
    None,
]:
    """Register isolated test founders via /v1/auth/register and clean up via admin role."""
    created_ids: list[UUID] = []

    async def _create(
        *,
        display_name: str = "Lakshmi Test",
        password: str = "safePass123",
        pin: str | None = "2468",
    ) -> dict[str, Any]:
        phone = f"9{random.randint(100_000_000, 999_999_999)}"
        payload: dict[str, Any] = {
            "phone": phone,
            "display_name": display_name,
            "password": password,
            "preferred_language": "te",
        }
        if pin is not None:
            payload["pin"] = pin
        resp = await api_client.post("/v1/auth/register", json=payload)
        assert resp.status_code == 201, resp.text
        data = resp.json()
        # Clear auto-stored session cookies so guest-mode requests on the shared
        # client are not treated as cookie-authenticated CSRF writes.
        api_client.cookies.clear()
        fid = UUID(data["founder_id"])
        created_ids.append(fid)
        return {
            "founder_id": fid,
            "phone": phone,
            "password": password,
            "token": data["access_token"],
            "headers": {"Authorization": f"Bearer {data['access_token']}"},
        }

    yield _create

    if created_ids and live_db_enabled():
        settings = get_settings()
        admin_engine = create_async_engine(settings.database_admin_url)
        try:
            async with admin_engine.begin() as conn:
                await conn.execute(text("SELECT set_config('app.allow_admin_purge', 'on', true)"))
                for fid in created_ids:
                    await conn.execute(
                        text("DELETE FROM founders WHERE id = :fid"),
                        {"fid": fid},
                    )
        finally:
            await admin_engine.dispose()
