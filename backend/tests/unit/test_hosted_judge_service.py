"""Mounted synthetic judge route tests; no network, provider or live PostgreSQL."""
import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

import httpx
import pytest
from fastapi import Request

from app import judge_service as service
from app.core.config import Settings
from app.core.security import hash_session_token
from app.services.cofounder.planner import judge_event as j
from app.services.cofounder.planner.budget import InMemoryPlannerAttemptBudget
from app.services.cofounder.planner.gateway import PlannerGatewayResult
from app.services.cofounder.planner.store import planner_session_store, synthetic_test_session_store
from app.services.cofounder.planner.synthetic_corpus import APPROVED_SYNTHETIC_SCENARIOS_BY_ID
from tests.unit.test_judge_event import proof  # noqa: F401 -- reuse the existing scoped DB/event fixture


def settings(tmp_path):
    barrier = tmp_path / "judge-revocations"
    barrier.touch(mode=0o600)
    return Settings(_env_file=None, app_env="staging", require_cookie_session_auth=True,
        require_explicit_audience_gate=True, emergency_stop_writes=True, emergency_stop_egress=True,
        revocation_barrier_required=True, revocation_barrier_path=str(barrier),
        arena_allow_header_override=False, gemini_api_key="", jwt_expire_minutes=15,
        asr_provider="",tts_provider="",llm_provider="",vlm_provider="",
        jwt_secret_key="synthetic-jwt-fixture-only-at-least-32-characters",
        cors_origins=j.HOSTED_JUDGE_ORIGIN, database_admin_url="",
        database_url=f"postgresql+asyncpg://{j.HOSTED_JUDGE_ROLE}:fixture@127.0.0.1:1/{j.HOSTED_JUDGE_DB}?ssl=require",
        founder_planner_max_attempts_per_case=3, founder_planner_max_attempts_per_owner_hour=3)


@pytest.mark.parametrize("field,value", [
    ("database_url", f"postgresql+asyncpg://{j.JUDGE_ROLE}:fixture@127.0.0.1:1/{j.JUDGE_DB}"),
    ("cors_origins", j.JUDGE_ORIGIN),
    ("app_env", "test"),
    ("gemini_api_key", "synthetic-wrong-key"),
    ("founder_planner_enabled", True),
    ("founder_planner_live_model_enabled", True),
    ("founder_planner_allow_real_founder_data", True),
    ("emergency_stop_writes", False),
    ("require_cookie_session_auth", False),
    ("revocation_barrier_required", False),
])
def test_profile_rejects_ordinary_g2_and_real_provider_settings(tmp_path, monkeypatch, field, value):
    monkeypatch.setenv("JUDGE_PROFILE_MODE", service.MODE)
    cfg = settings(tmp_path)
    service._profile(cfg)
    with pytest.raises(RuntimeError):
        service._profile(cfg.model_copy(update={field: value}))


@pytest.mark.asyncio
async def test_actual_asgi_held_default_has_no_general_routes_or_child_access(tmp_path, monkeypatch):
    cfg = settings(tmp_path)
    monkeypatch.setattr(service, "get_settings", lambda: cfg)
    monkeypatch.setenv("JUDGE_PROFILE_MODE", service.MODE)
    monkeypatch.delenv("JUDGE_ACTUAL_ENABLED", raising=False)
    monkeypatch.delenv("JUDGE_GEMINI_API_KEY", raising=False)
    app = service.create_judge_app()
    headers = {"X-Sahayak-Audience":"adult", "Origin":j.HOSTED_JUDGE_ORIGIN}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=j.HOSTED_JUDGE_ORIGIN) as client:
        assert (await client.get("/ready")).json()["status"] == "held"
        assert (await client.get(service.PREFIX+"/status", headers=headers)).status_code == 401
        for path in ("/v1/auth/register", "/v1/compiler/tts", "/v1/ops/orders",
                     service.PREFIX+"/cases/abc/review-save", "/v1/consents", "/v1/finance/scenario-estimate"):
            assert (await client.post(path, json={}, headers=headers)).status_code == (405 if path == "/v1/consents" else 404)
        assert (await client.post("/v1/auth/login", json={"phone":service.PHONE,"password":"fixture-only"},
                                  headers=headers)).status_code == 403
        assert (await client.post(service.PREFIX+"/turn",json={"text":"never echo secret"},headers={
            **headers,"X-Sahayak-Audience":"child"})).status_code == 403
        assert (await client.post(service.PREFIX+"/turn",json={},headers={**headers,"Origin":j.JUDGE_ORIGIN})).status_code == 403
        assert (await client.get(service.PREFIX+"/status",headers={**headers,"Authorization":"Bearer wrong"})).status_code == 403
        bad = await client.post(service.PREFIX+"/synthetic-session", json={"private":"not echo this"},
                                headers=headers)
        assert bad.status_code in (401,422) and "not echo this" not in bad.text


@pytest.mark.asyncio
async def test_actual_mounted_fixed_lease_turn_dispatch_and_close(proof, monkeypatch):  # noqa: F811
    """ASGI routes and canonical service executed, mocked DB & provider only."""
    p = proof
    p.cfg.cors_origins = j.HOSTED_JUDGE_ORIGIN
    p.cfg.database_url = (f"postgresql+asyncpg://{j.HOSTED_JUDGE_ROLE}:fixture@127.0.0.1:1/{j.HOSTED_JUDGE_DB}?ssl=require")
    p.cfg.jwt_secret_key = "synthetic-jwt-fixture-only-at-least-32-characters"
    p.cfg.jwt_expire_minutes = 15
    p.authority = replace(p.authority, session_token_hash=hash_session_token("synthetic-cookie-token"))
    p.auth.csrf_token_hash = hash_session_token("synthetic-csrf-token")
    p.cfg.founder_planner_max_attempts_per_case = p.cfg.founder_planner_max_attempts_per_owner_hour = 3
    monkeypatch.setattr(service, "get_settings", lambda: p.cfg)
    monkeypatch.setenv("JUDGE_PROFILE_MODE", service.MODE)
    monkeypatch.setenv("JUDGE_ACTUAL_ENABLED", "true")
    monkeypatch.setenv("JUDGE_INVITATION_EXPIRES_AT",(datetime.now(UTC)+timedelta(minutes=10)).isoformat())
    monkeypatch.setenv("JUDGE_GEMINI_API_KEY", "fake-key-never-egressed")
    calls = []
    entered = asyncio.Event()
    release = asyncio.Event()

    class Budget(InMemoryPlannerAttemptBudget):
        async def reserve_attempt(self, **kw):
            result = await super().reserve_attempt(**kw)
            p.canonical[kw["case_id"]] = [{
                "synthetic_session_id": kw["synthetic_session_id"],
                "synthetic_session_attempt": result.synthetic_session_attempts_used,
                "max_per_synthetic_session": kw["max_per_synthetic_session"],
            }]
            return result
    budget = Budget()
    monkeypatch.setattr(j, "PostgresPlannerAttemptBudget", lambda: budget)
    monkeypatch.setattr(service, "PostgresPlannerAttemptBudget", lambda: budget)

    class Gateway:
        def __init__(self, settings, **_kw):
            assert settings.gemini_api_key == "fake-key-never-egressed"
            assert p.cfg.gemini_api_key == ""
        async def generate_plan_turn(self, *,check_authorized,**_kw):
            await check_authorized()
            calls.append(1)
            if len(calls) == 2:
                entered.set()
                await release.wait()
            return PlannerGatewayResult(
                raw_payload={"entry_mode":"challenge_idea","business_category":"retail_vending","stage":"discover",
                    "reply":"पहले पता करते हैं कि दुकान कहाँ खोलेंगे।","interaction_kind":"question",
                    "question":{"id":"q-place","text":"आप दुकान कहाँ खोलेंगे?","target_field":"premises"},
                    "unknowns":["दुकान की जगह तय नहीं है।"],"fact_updates":[]},
                requested_model=j.JUDGE_MODEL, actual_model_id="mock-fixture",finish_reason="STOP",
                execution_mode="mock_injected",attempts=1,input_tokens=30,output_tokens=20,latency_ms=1
            )
    monkeypatch.setattr(service, "PinnedGeminiPlannerGateway", Gateway)
    app = service.create_judge_app()

    async def fake_cookie(request: Request):
        request.state.auth_mode="cookie"
        request.state.session_id=UUID(p.authority.session_id.removeprefix("cookie:"))
        request.state.session_token_hash=p.authority.session_token_hash
        request.state.permission_epoch=p.authority.permission_epoch
        return j.JUDGE_OWNER
    app.dependency_overrides[service.get_current_founder_id]=fake_cookie
    headers={"X-Sahayak-Audience":"adult","Origin":j.HOSTED_JUDGE_ORIGIN,
             "X-CSRF-Token":"synthetic-csrf-token",
             "Cookie":"sahayak_session=synthetic-cookie-token; sahayak_csrf=synthetic-csrf-token"}
    planner_session_store.clear()
    synthetic_test_session_store.clear()
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url=j.HOSTED_JUDGE_ORIGIN,
                                     headers=headers) as client:
            base=service.PREFIX
            first = await client.get(base+"/synthetic-session-status")
            assert first.status_code==200, first.text
            wrong=await client.post(base+"/synthetic-session",json={"scenario_id":"dairy_en_operating","ttl_seconds":900,"max_attempts":3})
            assert wrong.status_code==403 and not p.records
            opened=await client.post(base+"/synthetic-session",json={"scenario_id":j.JUDGE_SCENARIO,"ttl_seconds":900,"max_attempts":3})
            assert opened.status_code==201, opened.text
            body=opened.json()
            assert body["approved_synthetic_scenario_ids"]==[j.JUDGE_SCENARIO]
            sid=body["synthetic_session"]["synthetic_session_id"]
            assert body["active_model_route"]=="live_gemini_synthetic_only"
            assert body["synthetic_session"]["remaining_seconds"]<=600
            lease={"X-Sahayak-Synthetic-Session-Id":sid}
            bad_action={"version":"founder-planner-ui-v1","locale":"hi","case_ref":None,
                        "action":{"kind":"start","text":"An unapproved string"}}
            rejected=await client.post(base+"/turn",json=bad_action,headers=lease)
            assert rejected.status_code==403 and not calls
            assert len([r for r in p.records if r[0]==j._SLOT])==0
            action={**bad_action,"action":{"kind":"start","text":APPROVED_SYNTHETIC_SCENARIOS_BY_ID[j.JUDGE_SCENARIO].start_utterance}}
            result=await client.post(base+"/turn",json=action,headers=lease)
            assert result.status_code==200, result.text
            assert len(calls)==1 and len([r for r in p.records if r[0]==j._DISPATCH])==1
            case=result.json()["case_ref"]["case_id"]
            assert (await client.get(base+"/cases/"+case,headers=lease)).status_code==200
            status=await client.get(base+"/synthetic-session-status",headers=lease)
            assert status.status_code==200
            assert status.json()["mock_injected_turns"]==1
            assert status.json()["synthetic_session"]["attempts_used"]==1
            # Close while a second fake provider response is still in flight.
            # The route must not wait behind the provider lock or admit a late turn.
            scenario=APPROVED_SYNTHETIC_SCENARIOS_BY_ID[j.JUDGE_SCENARIO]
            followup={"version":"founder-planner-ui-v1","locale":"hi","case_ref":result.json()["case_ref"],
                      "action":{"kind":"answer","question_id":"q-place","text":sorted(scenario.allowed_followups)[0]}}
            pending=asyncio.create_task(client.post(base+"/turn",json=followup,headers=lease))
            await asyncio.wait_for(entered.wait(),timeout=5)
            closed=await asyncio.wait_for(client.delete(base+"/synthetic-session",headers={**lease,"Content-Length":"0"}),timeout=5)
            release.set()
            late=await pending
            assert late.status_code==403,late.text
            assert closed.status_code==200, closed.text
            assert closed.json()["synthetic_session"]["status"]=="revoked"
            assert (await client.post(base+"/turn",json=action,headers=lease)).status_code==403
            assert len(calls)==2
    finally:
        release.set()
        planner_session_store.clear()
        synthetic_test_session_store.clear()


@pytest.mark.asyncio
async def test_unexpected_service_exception_never_bubbles_to_server_log(tmp_path, monkeypatch):
    cfg = settings(tmp_path)
    cfg.emergency_stop_egress = False
    monkeypatch.setattr(service, "get_settings", lambda: cfg)
    monkeypatch.setenv("JUDGE_PROFILE_MODE", service.MODE)
    monkeypatch.setenv("JUDGE_ACTUAL_ENABLED", "true")
    monkeypatch.setenv("JUDGE_GEMINI_API_KEY", "fixture-key-never-egressed")
    monkeypatch.setenv("JUDGE_INVITATION_EXPIRES_AT",
                       (datetime.now(UTC)+timedelta(minutes=10)).isoformat())
    async def internal(*_args, **_kwargs):
        raise RuntimeError("private fixture exception never sent or logged")
    monkeypatch.setattr(service.auth, "login_founder", internal)
    monkeypatch.setattr(service, "check_barrier_allows", lambda *_a, **_kw: (True, None))
    app = service.create_judge_app()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app, raise_app_exceptions=True),
            base_url=j.HOSTED_JUDGE_ORIGIN, headers={"X-Sahayak-Audience":"adult",
                                                   "Origin":j.HOSTED_JUDGE_ORIGIN}) as client:
        result = await client.post("/v1/auth/login",json={"phone":service.PHONE,"password":"fixture-only"})
        assert result.status_code == 500 and result.json()["status"] == "hold"
        assert result.headers["Cache-Control"] == "private, no-store"
        assert "private fixture exception" not in result.text



def test_cold_barrier_only_after_held_verified_zero_history(tmp_path, monkeypatch):
    cfg = settings(tmp_path)
    path = Path(cfg.revocation_barrier_path)
    path.unlink()
    monkeypatch.delenv("JUDGE_GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("JUDGE_ACTUAL_ENABLED", raising=False)
    monkeypatch.setattr(service, "check_barrier_allows", lambda *_a, **_kw: (True, None))
    with pytest.raises(RuntimeError):
        service._prepare_barrier(cfg, initialize=False, historical_activity=False)
    assert not path.exists()
    with pytest.raises(RuntimeError):
        service._prepare_barrier(cfg, initialize=True, historical_activity=True)
    assert not path.exists()
    service._prepare_barrier(cfg, initialize=True, historical_activity=False)
    assert path.read_bytes() == b"" and path.stat().st_mode & 0o777 == 0o600
    inode = path.stat().st_ino
    service._prepare_barrier(cfg, initialize=True, historical_activity=False)
    assert path.stat().st_ino == inode
    with pytest.raises(RuntimeError):
        service._prepare_barrier(cfg, initialize=True, historical_activity=True)
    assert path.stat().st_ino == inode
    path.unlink()
    monkeypatch.setenv("JUDGE_ACTUAL_ENABLED", "true")
    with pytest.raises(RuntimeError):
        service._prepare_barrier(cfg, initialize=True, historical_activity=False)
    assert not path.exists()
    monkeypatch.delenv("JUDGE_ACTUAL_ENABLED")
    monkeypatch.setenv("JUDGE_GEMINI_API_KEY", "fixture-key")
    with pytest.raises(RuntimeError):
        service._prepare_barrier(cfg, initialize=True, historical_activity=False)
    assert not path.exists()
    monkeypatch.delenv("JUDGE_GEMINI_API_KEY")
    other = tmp_path/"other"
    other.write_text("do-not-touch")
    path.symlink_to(other)
    with pytest.raises(RuntimeError):
        service._prepare_barrier(cfg, initialize=True, historical_activity=False)
    assert other.read_text() == "do-not-touch"


def test_factory_refuses_bootstrap_with_active_invitation_or_key(tmp_path, monkeypatch):
    cfg = settings(tmp_path)
    monkeypatch.setattr(service, "get_settings", lambda: cfg)
    monkeypatch.setenv("JUDGE_PROFILE_MODE", service.MODE)
    monkeypatch.setenv("JUDGE_INITIALIZE_BARRIER", "true")
    monkeypatch.setenv("JUDGE_ACTUAL_ENABLED", "false")
    monkeypatch.setenv("JUDGE_GEMINI_API_KEY", "fixture-key")
    with pytest.raises(RuntimeError, match="requires held profile"):
        service.create_judge_app()
    monkeypatch.delenv("JUDGE_GEMINI_API_KEY")
    monkeypatch.setenv("JUDGE_ACTUAL_ENABLED", "true")
    monkeypatch.setenv("JUDGE_INVITATION_EXPIRES_AT",
                       (datetime.now(UTC)+timedelta(minutes=10)).isoformat())
    with pytest.raises(RuntimeError, match="requires held profile"):
        service.create_judge_app()
