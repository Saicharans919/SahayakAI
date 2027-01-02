"""Synthetic owner-consistency fence: it never grants auth or identifies another owner."""

from uuid import UUID

import pytest
from fastapi import Request
from httpx import AsyncClient

from app.core.config import Settings, get_settings
from app.core.exceptions import SahayakError
from app.core.security import _require_expected_cookie_owner
from tests.conftest import live_db_enabled

_OWNER_A = UUID("d93cee9e-602b-436b-b95c-f28b2ded62d7")
_OWNER_B = UUID("1d5f4ba2-5bac-4d9e-bc37-571e9d64ee28")


def _request(*values: str, method: str = "GET", path: str = "/v1/ops/orders") -> Request:
    return Request({
        "type": "http",
        "method": method,
        "path": path,
        "headers": [(b"x-sahayak-expected-owner", value.encode()) for value in values],
    })


def test_cookie_owner_binding_is_default():
    assert Settings.model_fields["require_cookie_owner_binding"].default is True


@pytest.mark.parametrize("values", [(_OWNER_A,), ("not-a-uuid",), ("",), (_OWNER_B, _OWNER_B)])
def test_supplied_invalid_or_mismatched_binding_never_grants(monkeypatch, values):
    # Even an explicit compatibility configuration cannot bypass a supplied disagreement.
    monkeypatch.setattr(get_settings(), "require_cookie_owner_binding", False)
    with pytest.raises(SahayakError) as caught:
        _require_expected_cookie_owner(_request(*(str(value) for value in values)), _OWNER_B)
    assert caught.value.code == "SESSION_OWNER_MISMATCH"
    assert caught.value.status_code == 409
    assert caught.value.details == {}


def test_strict_missing_only_allows_exact_bootstrap_reads(monkeypatch):
    monkeypatch.setattr(get_settings(), "require_cookie_owner_binding", True)
    for method, path in (
        ("GET", "/v1/ops/orders"),
        ("POST", "/v1/auth/me"),
        ("GET", "/v1/auth/session/other"),
    ):
        with pytest.raises(SahayakError) as caught:
            _require_expected_cookie_owner(_request(method=method, path=path), _OWNER_B)
        assert caught.value.code == "EXPECTED_OWNER_REQUIRED"
    for path in ("/v1/auth/me", "/v1/auth/session"):
        _require_expected_cookie_owner(_request(path=path), _OWNER_B)
        with pytest.raises(SahayakError) as caught:
            _require_expected_cookie_owner(_request(str(_OWNER_A), path=path), _OWNER_B)
        assert caught.value.code == "SESSION_OWNER_MISMATCH"
    _require_expected_cookie_owner(_request(str(_OWNER_B)), _OWNER_B)


@pytest.mark.skipif(not live_db_enabled(), reason="requires isolated live PostgreSQL fixture")
@pytest.mark.asyncio
async def test_registered_cookie_reads_and_writes_require_expected_owner(
    api_client: AsyncClient, register_test_founder, monkeypatch,
):
    monkeypatch.setattr(get_settings(), "require_cookie_owner_binding", True)
    a = await register_test_founder(display_name="Synthetic owner A")
    b = await register_test_founder(display_name="Synthetic owner B")

    login = await api_client.post("/v1/auth/login", json={
        "phone": b["phone"], "password": b["password"],
    })
    assert login.status_code == 200
    assert login.json()["founder_id"] == str(b["founder_id"])
    csrf = api_client.cookies.get("sahayak_csrf")
    assert csrf and api_client.cookies.get("sahayak_session")
    stale = {"X-Sahayak-Expected-Owner": str(a["founder_id"])}
    current = {"X-Sahayak-Expected-Owner": str(b["founder_id"])}
    proof = {"X-CSRF-Token": csrf}
    for path in ("/v1/auth/me", "/v1/auth/session", "/v1/ops/orders"):
        denied = await api_client.get(path, headers=stale)
        assert denied.status_code == 409
        assert denied.json()["error"]["code"] == "SESSION_OWNER_MISMATCH"
        assert denied.json()["error"]["details"] == {}
        assert str(b["founder_id"]) not in denied.text
        assert "no-store" in denied.headers["cache-control"]

    assert (await api_client.get("/v1/auth/me")).status_code == 200
    bootstrap = await api_client.get("/v1/auth/session")
    assert bootstrap.status_code == 200
    assert bootstrap.json()["founder_id"] == str(b["founder_id"])
    missing = await api_client.get("/v1/ops/orders")
    assert missing.status_code == 409
    assert missing.json()["error"]["code"] == "EXPECTED_OWNER_REQUIRED"
    before = await api_client.get("/v1/auth/me", headers=current)
    assert before.status_code == 200
    assert before.json()["preferred_language"] == "te"
    patch = {"preferred_language": "hi"}
    for headers, expected in (
        ({**stale, **proof}, "SESSION_OWNER_MISMATCH"),
        (proof, "EXPECTED_OWNER_REQUIRED"),
        (current, "CSRF_VALIDATION_FAILED"),
    ):
        denied = await api_client.patch("/v1/auth/preferences", headers=headers, json=patch)
        assert denied.status_code == (403 if expected == "CSRF_VALIDATION_FAILED" else 409)
        assert denied.json()["error"]["code"] == expected
    unchanged = await api_client.get("/v1/auth/me", headers=current)
    assert unchanged.json()["preferred_language"] == "te"
    assert (await api_client.get("/v1/ops/orders", headers=current)).status_code == 200
    changed = await api_client.patch("/v1/auth/preferences", headers={**current, **proof}, json=patch)
    assert changed.status_code == 200
    assert changed.json()["preferred_language"] == "hi"

    monkeypatch.setattr(get_settings(), "require_cookie_owner_binding", False)
    assert (await api_client.get("/v1/ops/orders")).status_code == 200
    denied = await api_client.get("/v1/ops/orders", headers=stale)
    assert denied.status_code == 409
    assert denied.json()["error"]["code"] == "SESSION_OWNER_MISMATCH"
