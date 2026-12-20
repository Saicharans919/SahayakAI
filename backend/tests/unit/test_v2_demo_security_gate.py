"""Default-closed QA/demo capability matrix using isolated synthetic requests."""

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.main import create_app


@pytest.mark.asyncio
@pytest.mark.parametrize(("app_env", "opt_in", "expected"), [
    ("development", False, True),
    ("test", False, True),
    ("staging", False, False),
    ("staging", True, True),
    ("production", False, False),
    ("production", True, False),
])
async def test_demo_bootstrap_and_qa_api_agree(
    monkeypatch: pytest.MonkeyPatch, app_env: str, opt_in: bool, expected: bool,
) -> None:
    monkeypatch.setenv("APP_ENV", app_env)
    monkeypatch.setenv("STAGING_DEMO_ENABLED", str(opt_in).lower())
    get_settings.cache_clear()
    try:
        transport = ASGITransport(app=create_app())
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            bootstrap = await client.get("/v1/config/bootstrap")
            arena = await client.get("/v1/qa/arena")
        assert bootstrap.status_code == 200
        assert bootstrap.json()["qa_enabled"] is expected
        assert arena.status_code == (200 if expected else 403)
        if not expected:
            assert arena.json()["error"]["code"] == "QA_INSPECTOR_DISABLED"
        else:
            assert arena.headers["cache-control"] == "no-store"
    finally:
        get_settings.cache_clear()
