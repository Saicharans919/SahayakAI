"""Actual disposable PG16/TLS, migrations, mounted judge and cookie session.

Provider dispatch is deliberately held with a synthetic in-process stub;
no provider HTTP, external database or real account. Executes only the
dedicated GitHub Actions service on port 55435, and drops exact DB/role OIDs.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import asyncpg
import httpx
import pytest

from app import judge_service as service
from app.core.config import get_settings
from app.core.database import dispose_engine
from app.core.security import hash_secret
from app.services.cofounder.planner import judge_event as j
from app.services.cofounder.planner.gateway import PlannerProviderError, reset_planner_counters
from app.services.cofounder.planner.store import planner_session_store, synthetic_test_session_store
from app.services.cofounder.planner.synthetic_corpus import APPROVED_SYNTHETIC_SCENARIOS_BY_ID

PORT = 55435
ANCHOR = "sahayakai_judge_ci_anchor"
DB = j.HOSTED_JUDGE_DB
ROLE = j.HOSTED_JUDGE_ROLE
ROOT = Path(__file__).resolve().parents[3]
BACKEND = ROOT / "backend"
CI_GATE = os.getenv("GITHUB_ACTIONS") == "true" and os.getenv("SAHAYAK_RUN_HOSTED_JUDGE_PG_PROOF") == "1"


@pytest.mark.live_db
@pytest.mark.skipif(not CI_GATE, reason="Dedicated ephemeral GitHub Actions service only")
@pytest.mark.asyncio
async def test_hosted_judge_actual_pg_tls_migrations_mount_hold_and_cleanup(monkeypatch, tmp_path):
    assert os.getenv("CI") == "true"
    assert not any(os.getenv(k) for k in ("GEMINI_API_KEY", "JUDGE_GEMINI_API_KEY", "OPENAI_API_KEY",
                                         "SARVAM_API_KEY", "BHASHINI_API_KEY"))
    anchor = await asyncpg.connect(host="127.0.0.1", port=PORT, database=ANCHOR, user="postgres",
                                  password="postgres", ssl="require", timeout=10, command_timeout=30)
    db_oid = role_oid = fixture = None
    runtime_password, jwt, password = (secrets.token_hex(32) for _ in range(3))
    admin_dsn = f"postgresql+asyncpg://postgres:postgres@127.0.0.1:{PORT}/{DB}?ssl=require"
    runtime_dsn = f"postgresql+asyncpg://{ROLE}:{runtime_password}@127.0.0.1:{PORT}/{DB}?ssl=require"
    held_calls = 0
    try:
        assert await anchor.fetchval("""SELECT current_user='postgres' AND current_database()=$1
            AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999
            AND (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
            AND (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid())""", ANCHOR)
        assert not await anchor.fetchval("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)", DB)
        assert not await anchor.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)", ROLE)
        await anchor.execute(f"CREATE ROLE {ROLE} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '{runtime_password}'")
        role_oid = await anchor.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", ROLE)
        await anchor.execute(f"CREATE DATABASE {DB} TEMPLATE template0")
        db_oid = await anchor.fetchval("SELECT oid FROM pg_database WHERE datname=$1", DB)

        env = {**os.environ, "DATABASE_ADMIN_URL":admin_dsn, "DATABASE_URL":runtime_dsn, "APP_ENV":"test"}
        migrate = subprocess.run([sys.executable,"-m","alembic","upgrade","head"], cwd=BACKEND,
                                 env=env, capture_output=True, timeout=240, check=False)
        assert migrate.returncode == 0, "Fresh exact judge migration failed"
        # Pass only derived, disposable fixture hashes via private stdin. Do not
        # print DSNs, passwords, cookies, the HMAC or the hash.
        phone_hash = hmac.new(jwt.encode(), service.PHONE.encode(), hashlib.sha256).hexdigest()
        pw_hash = hash_secret(password)
        prefix = f"\\set phone_hash '{phone_hash}'\n\\set password_hash '{pw_hash}'\n\\set consent_attested yes\n"
        sql = prefix + (ROOT/"deploy/render/prepare-ai-judge.sql").read_text()
        result = subprocess.run(["psql","-X","-q","-v","ON_ERROR_STOP=1","-h","127.0.0.1","-p",str(PORT),
                                 "-U","postgres","-d",DB], input=sql, text=True,
                                env={**os.environ,"PGPASSWORD":"postgres","PGSSLMODE":"require"},
                                capture_output=True, timeout=90, check=False)
        assert result.returncode == 0, "Fresh database provisioning script held"
        fixture = await asyncpg.connect(host="127.0.0.1", port=PORT,database=DB,user="postgres",
                                        password="postgres",ssl="require",timeout=10,command_timeout=30)
        business_tables = ("venture_cases","venture_case_revisions","financial_scenarios","transactions",
                           "orders","inventory_stock","venture_written_quotes","order_ledger_events")
        async def business_counts():
            return {table:await fixture.fetchval(f"SELECT count(*) FROM public.{table}") for table in business_tables}
        baseline = await business_counts()
        assert all(v == 0 for v in baseline.values())
        barrier = tmp_path/"judge-revocation.jsonl"
        assert not barrier.exists()
        for key,value in {
            "JUDGE_PROFILE_MODE":service.MODE,"JUDGE_ACTUAL_ENABLED":"false","JUDGE_INITIALIZE_BARRIER":"true",
            "APP_ENV":"staging","DATABASE_URL":runtime_dsn,"DATABASE_ADMIN_URL":"",
            "CORS_ORIGINS":j.HOSTED_JUDGE_ORIGIN,"JWT_SECRET_KEY":jwt,"JWT_EXPIRE_MINUTES":"15",
            "REQUIRE_COOKIE_SESSION_AUTH":"true","REQUIRE_EXPLICIT_AUDIENCE_GATE":"true",
            "EMERGENCY_STOP_WRITES":"true","EMERGENCY_STOP_EGRESS":"true",
            "REVOCATION_BARRIER_REQUIRED":"true","REVOCATION_BARRIER_PATH":str(barrier),
            "STAGING_DEMO_ENABLED":"false","ARENA_ALLOW_HEADER_OVERRIDE":"false",
            "FOUNDER_PLANNER_ENABLED":"false","FOUNDER_PLANNER_LIVE_MODEL_ENABLED":"false",
            "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA":"false","FOUNDER_PLANNER_PINNED_MODEL":j.JUDGE_MODEL,
            "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE":"3","FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR":"3",
            "ASR_PROVIDER":"","TTS_PROVIDER":"","LLM_PROVIDER":"","VLM_PROVIDER":"",
            "ASR_MODEL":"mock","TTS_MODEL":"mock","LLM_MODEL":"mock","VLM_MODEL":"mock",
            "GEMINI_API_KEY":"","OPENAI_API_KEY":"","SARVAM_API_KEY":"","BHASHINI_API_KEY":"","BHASHINI_USER_ID":"",
        }.items():
            monkeypatch.setenv(key,value)
        get_settings.cache_clear()
        headers={"X-Sahayak-Audience":"adult","Origin":j.HOSTED_JUDGE_ORIGIN}
        # A corrupted/missing marker must never create a barrier even on empty PG.
        await fixture.execute("DELETE FROM public.sahayak_ai_judge_install")
        rejected=service.create_judge_app()
        with pytest.raises(RuntimeError, match="install marker held"):
            async with rejected.router.lifespan_context(rejected):
                pytest.fail("Broken marker admitted")
        assert not barrier.exists()
        await dispose_engine()
        await fixture.execute("INSERT INTO public.sahayak_ai_judge_install VALUES($1,$2)",service.MODE,j.JUDGE_OWNER)

        disabled=service.create_judge_app()
        async with disabled.router.lifespan_context(disabled):
            assert barrier.exists() and barrier.stat().st_mode & 0o777 == 0o600 and barrier.read_bytes()==b""
            inode=barrier.stat().st_ino
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=disabled),base_url=j.HOSTED_JUDGE_ORIGIN,headers=headers) as client:
                assert (await client.get("/ready")).json()["status"] == "held"
                assert (await client.post("/v1/auth/login",json={"phone":service.PHONE,"password":password})).status_code==403
        # Held, clean restart must preserve the original durable file.
        clean_restart=service.create_judge_app()
        async with clean_restart.router.lifespan_context(clean_restart):
            assert barrier.exists() and barrier.stat().st_ino==inode
        assert await fixture.fetchval("SELECT count(*) FROM public.audit_events")==0
        monkeypatch.setenv("JUDGE_INITIALIZE_BARRIER","false")

        # Enable the exact isolated invitation for this offline CI test only.
        # Stub the actual provider constructor before mounting. The real
        # canonical service, PostgreSQL reservation/dispatch event, cookie and
        # ASGI entrypoints run. No HTTP call is made to any provider.
        class HeldGateway:
            def __init__(self, *_args, **_kwargs):
                pass
            async def generate_plan_turn(self, *, check_authorized, **_kwargs):
                nonlocal held_calls
                await check_authorized()
                held_calls += 1
                raise PlannerProviderError(code="PLANNER_PROVIDER_UNAVAILABLE",status_code=503,
                    retryable=False,requested_model=j.JUDGE_MODEL,attempts=0,rejection_reason="provider_unavailable")
        monkeypatch.setattr(service,"PinnedGeminiPlannerGateway",HeldGateway)
        monkeypatch.setenv("JUDGE_ACTUAL_ENABLED","true")
        monkeypatch.setenv("JUDGE_INVITATION_EXPIRES_AT",(datetime.now(UTC)+timedelta(minutes=10)).isoformat())
        monkeypatch.setenv("JUDGE_GEMINI_API_KEY","ci-placeholder-no-provider-dispatch")
        monkeypatch.setenv("EMERGENCY_STOP_EGRESS","false")
        get_settings.cache_clear()
        app=service.create_judge_app()
        base=service.PREFIX
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url=j.HOSTED_JUDGE_ORIGIN,headers=headers) as client:
                assert (await client.get(base+"/status")).status_code==401
                assert (await client.post("/v1/auth/login",json={"phone":service.PHONE,"password":password},
                                           headers={"X-Sahayak-Audience":"child"})).status_code==403
                login=await client.post("/v1/auth/login",json={"phone":service.PHONE,"password":password})
                assert login.status_code==200 and login.json()["founder_id"]==str(j.JUDGE_OWNER)
                assert (await client.get("/v1/auth/session")).json()["auth_mode"]=="cookie"
                assert (await client.get("/v1/auth/me")).json()["preferred_language"]=="hi"
                csrf={"X-CSRF-Token":client.cookies["sahayak_csrf"]}
                opened=await client.post(base+"/synthetic-session",headers=csrf,
                    json={"scenario_id":j.JUDGE_SCENARIO,"ttl_seconds":900,"max_attempts":3})
                assert opened.status_code==201, opened.status_code
                lease={**csrf,"X-Sahayak-Synthetic-Session-Id":opened.json()["synthetic_session"]["synthetic_session_id"]}
                wrong={"version":"founder-planner-ui-v1","locale":"hi","case_ref":None,
                        "action":{"kind":"start","text":"Unapproved fictional or actual user content"}}
                assert (await client.post(base+"/turn",headers=lease,json=wrong)).status_code==403
                assert await fixture.fetchval("SELECT count(*) FROM public.audit_events WHERE event_type=$1",j._SLOT)==0
                payload={**wrong,"action":{"kind":"start","text":APPROVED_SYNTHETIC_SCENARIOS_BY_ID[j.JUDGE_SCENARIO].start_utterance}}
                held=await client.post(base+"/turn",headers=lease,json=payload)
                assert held.status_code==503 and held.json()["state_mutated"] is False
                assert held.json()["retryable"] is False and held_calls==1
                assert (await client.post(base+"/turn",headers=lease,json=payload)).status_code==403
                assert (await client.post("/v1/ops/orders",headers=lease,json={})).status_code==404
                assert (await client.post(base+"/cases/case-example/review-save",headers=lease,json={})).status_code==404
                status=await client.get(base+"/synthetic-session-status",headers=lease)
                assert status.status_code==200 and status.json()["synthetic_session"]["attempts_used"]==1
                closed=await client.delete(base+"/synthetic-session",headers={**lease,"Content-Length":"0"})
                assert closed.status_code==200 and closed.json()["synthetic_session"]["status"]=="revoked"
                assert (await client.post("/v1/auth/logout",headers={**csrf,"Content-Length":"0"})).status_code==200
        counts=dict(await fixture.fetch("SELECT event_type,count(*) FROM public.audit_events GROUP BY event_type"))
        assert counts[j._OPEN]==counts[j._BIND]==counts[j._SLOT]==counts[j._DISPATCH]==counts[j._CLOSE]==1
        assert counts[j.ATTEMPT_AUDIT_EVENT]==1 and held_calls==1
        assert await business_counts()==baseline
        assert await fixture.fetchval("SELECT count(*) FROM public.auth_sessions WHERE revoked_at IS NULL")==0
        # New process-equivalent app startup sees the consumed durable event.
        monkeypatch.setenv("JUDGE_GEMINI_API_KEY","ci-placeholder-no-provider-dispatch")
        restarted=service.create_judge_app()
        async with restarted.router.lifespan_context(restarted):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted),base_url=j.HOSTED_JUDGE_ORIGIN,headers=headers) as client:
                assert (await client.get("/ready")).json()["status"]=="held"
                assert (await client.post("/v1/auth/login",json={"phone":service.PHONE,"password":password})).status_code==403
        # An existing history can never recreate a missing barrier, even with
        # explicit init opt-in on an otherwise held service.
        barrier.unlink()
        monkeypatch.setenv("JUDGE_ACTUAL_ENABLED","false")
        monkeypatch.setenv("JUDGE_INITIALIZE_BARRIER","true")
        monkeypatch.setenv("EMERGENCY_STOP_EGRESS","true")
        get_settings.cache_clear()
        no_repair=service.create_judge_app()
        with pytest.raises(RuntimeError, match="initialization held"):
            async with no_repair.router.lifespan_context(no_repair):
                pytest.fail("Retired barrier reinitialized")
        assert not barrier.exists()
    finally:
        await dispose_engine()
        get_settings.cache_clear()
        planner_session_store.clear()
        synthetic_test_session_store.clear()
        reset_planner_counters()
        if fixture is not None:
            await fixture.close(timeout=5)
        try:
            if db_oid is not None:
                assert await anchor.fetchval("SELECT oid FROM pg_database WHERE datname=$1",DB)==db_oid
                await anchor.execute(f"DROP DATABASE {DB}")
                assert not await anchor.fetchval("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)",DB)
            if role_oid is not None:
                assert await anchor.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1",ROLE)==role_oid
                await anchor.execute(f"DROP ROLE {ROLE}")
                assert not await anchor.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)",ROLE)
        finally:
            await anchor.close()
