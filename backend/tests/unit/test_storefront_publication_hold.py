"""Legacy publication cannot promote a private draft. No live network, account or database."""

import socket
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1 import context, ops
from app.core import features
from app.core.exceptions import register_exception_handlers


def make_app(monkeypatch, *, enabled=True):  # type: ignore[no-untyped-def]
    attempted = []

    def forbidden(*args, **kwargs):
        attempted.append("unexpected backend dependency")
        pytest.fail("A publication hold must not touch business data or connect to a service")

    for target, name in (
        (ops, "founder_rls_transaction"),
        (ops, "get_session_factory"),
        (ops, "ensure_founder_exists_in_tx"),
        (ops, "get_domain_pack"),
        (ops, "AuditEvent"),
        (context, "_upsert_context_fact_in_tx"),
        (socket.socket, "connect"),
        (socket.socket, "connect_ex"),
    ):
        monkeypatch.setattr(target, name, forbidden)
    flags = features.FeatureFlags(slices=features.SliceFlags(ENABLE_STOREFRONT=enabled))
    monkeypatch.setattr(features, "get_feature_flags", lambda: flags)
    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(ops.router, prefix="/v1")
    return app, attempted


def identity(owner):  # type: ignore[no-untyped-def]
    def current_owner():
        return UUID(int=owner)

    return current_owner


def draft(case):  # type: ignore[no-untyped-def]
    return {
        "slug": f"fictional-private-{case}",
        "kitchen_title_te": f"Unpublished private draft {case}",
        "items": [{"name_te": f"item-{case}", "name_en": "paper item", "price_inr": "18.50"}],
    }


URL = "/v1/ops/storefront/publish"


@pytest.mark.asyncio
async def test_publish_requires_review_before_any_lookups_or_write(monkeypatch):
    with monkeypatch.context() as scoped:
        app, attempted = make_app(scoped)
        baseline = None
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.post(URL, json=draft(1))).status_code == 401
            for owner in (1, 2):
                app.dependency_overrides[ops.get_current_founder_id] = identity(owner)
                for case in (3, 4):
                    body = draft(case)
                    response = await client.post(URL, json=body)
                    assert response.status_code == 428
                    error = response.json()["error"]
                    assert error["code"] == "STOREFRONT_PUBLICATION_REVIEW_REQUIRED"
                    assert all(error[f"message_{lang}"] for lang in ("en", "te", "hi"))
                    assert not error.get("details")
                    assert body["slug"] not in response.text
                    assert body["kitchen_title_te"] not in response.text
                    assert str(UUID(int=owner)) not in response.text
                    if baseline is None:
                        baseline = error
                    assert baseline == error
            assert (await client.post(URL, json={**draft(1), "items": []})).status_code == 422
            malformed = await client.post(URL, json={**draft(1), "slug": "---"})
            assert malformed.status_code == 400
            assert malformed.json()["error"]["code"] == "INVALID_SLUG"
        assert not attempted


@pytest.mark.asyncio
async def test_disabled_flag_retains_existing_boundary(monkeypatch):
    with monkeypatch.context() as scoped:
        app, attempted = make_app(scoped, enabled=False)
        app.dependency_overrides[ops.get_current_founder_id] = identity(3)
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(URL, json=draft(2))
            assert response.status_code == 403
            assert response.json()["error"]["code"] == "feature_disabled"
        assert not attempted
