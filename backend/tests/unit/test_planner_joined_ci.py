"""Offline readiness of the public browser proof; not the actual PG/browser proof."""

import httpx
import pytest
from starlette.responses import JSONResponse

from app.core.config import get_settings
from app.services.cofounder.planner.budget import InMemoryPlannerAttemptBudget
from app.services.cofounder.planner.gateway import reset_planner_counters
from app.services.cofounder.planner.store import planner_session_store
from tests.contract.test_founder_planner import (
    _auth_headers,
    _FakeAuthorityVerifier,
    _make_unit_client,
)
from tests.fixtures.planner_joined_ci import (
    ACTIONS,
    DATABASE,
    LABEL,
    ClosedIngress,
    _assert_disposable_target,
    make_gateway,
)


@pytest.mark.asyncio
async def test_exact_browser_mock_turns_pass_real_planner_projection(monkeypatch):
    for key, value in {
        "FOUNDER_PLANNER_ENABLED": "true", "FOUNDER_PLANNER_LIVE_MODEL_ENABLED": "false",
        "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA": "false", "EMERGENCY_STOP_EGRESS": "false",
        "EMERGENCY_STOP_WRITES": "false", "APP_ENV": "test", "REQUIRE_COOKIE_SESSION_AUTH": "false",
    }.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()
    planner_session_store.clear()
    reset_planner_counters()
    gw = make_gateway()
    _, headers = _auth_headers()
    try:
        async with _make_unit_client(gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget()) as client:
            ref = None
            for action, kind in zip(ACTIONS, ("question", "options", "task"), strict=True):
                r = await client.post("/v1/cofounder/planner/turn", headers=headers, json={
                    "version": "founder-planner-ui-v1", "locale": "en", "case_ref": ref, "action": action,
                })
                assert r.status_code == 200, r.text
                turn = r.json()
                assert turn["interaction"]["kind"] == kind
                ref = turn["case_ref"]
            detail = await client.get(f"/v1/cofounder/planner/cases/{ref['case_id']}", headers=headers)
            assert detail.status_code == 200
            d = detail.json()
            assert len(d["establishment_roadmap"]["phases"]) == 12
            assert any(p["field"] == "premises" and p["status"] == "unconfirmed_model_suggestion" for p in d["proposed_fact_extractions"])
            assert not any(p["field"] == "premises" and p["provenance"] == "founder_confirmed_edit" for p in d["founder_statements"])
    finally:
        planner_session_store.clear()
        reset_planner_counters()
        get_settings.cache_clear()


def test_only_explicit_dedicated_ci_database_target(monkeypatch):
    for key, value in {
        "GITHUB_ACTIONS": "true", "SAHAYAK_RUN_BROWSER_PROOF": "1",
        "DATABASE_URL": f"postgresql+asyncpg://sahayak_app:test@127.0.0.1:55432/{DATABASE}",
        "DATABASE_ADMIN_URL": f"postgresql+asyncpg://postgres:test@127.0.0.1:55432/{DATABASE}",
    }.items():
        monkeypatch.setenv(key, value)
    _assert_disposable_target()
    monkeypatch.setenv("DATABASE_URL", f"postgresql+asyncpg://sahayak_app:test@127.0.0.1:55432/{DATABASE}?host=other")
    with pytest.raises(RuntimeError):
        _assert_disposable_target()
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://sahayak_app:test@127.0.0.1:5432/sahayakai")
    with pytest.raises(RuntimeError):
        _assert_disposable_target()


@pytest.mark.asyncio
async def test_fixture_ingress_one_exact_save_without_other_mutations():
    received = []

    async def inner(scope, receive, send):
        incoming = await receive()
        received.append(incoming.get("body"))
        await JSONResponse({"test": True})(scope, receive, send)

    path = "/v1/cofounder/planner/cases/plan-example/review-save"
    ingress = ClosedIngress(inner)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=ingress), base_url="http://127.0.0.1") as client:
        for other in ("/v1/ops/orders", "/v1/finance/scenario-estimate", "/v1/venture-cases", "/v1/cofounder/planner/synthetic-session"):
            assert (await client.post(other, json={})).status_code == 403
        body = {"plan_label": LABEL, "founder_confirmed": True}
        assert (await client.post(path, json=body)).status_code == 200
        assert (await client.post(path, json=body)).status_code == 403
        assert len(received) == 1 and ingress.save_requests == 1

    ingress = ClosedIngress(inner)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=ingress), base_url="http://127.0.0.1") as client:
        assert (await client.post(path, json={"plan_label": "Anything else", "founder_confirmed": True})).status_code == 403
        assert len(received) == 1
