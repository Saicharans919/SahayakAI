"""Actual PG16 invited-event lifetime guard, only fresh ephemeral CI database.

No planner/gateway/network beyond the exact local CI database is invoked.
"""
import asyncio
import os
import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import asyncpg
import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable
from starlette.requests import Request

from app.core.config import get_settings
from app.core.database import dispose_engine
from app.core.exceptions import SahayakError
from app.core.security import hash_session_token
from app.models.audit import AuditEvent
from app.models.founder import AuthSession, Consent, Founder
from app.services.cofounder.planner import judge_event as j
from app.services.cofounder.planner.authority import PlannerAuthorityContext
from app.services.cofounder.planner.gateway import PlannerProviderError

CI_ADMIN="postgresql+asyncpg://postgres:postgres@127.0.0.1:5432/sahayakai"
CI_RUNTIME="postgresql+asyncpg://sahayak_app:sahayak_app_dev@127.0.0.1:5432/sahayakai"
DB=j.JUDGE_DB
ROLE=j.JUDGE_ROLE
CI_GATE=os.getenv("GITHUB_ACTIONS")=="true" and os.getenv("RUN_LIVE_DB_TESTS")=="1"


@pytest.mark.live_db
@pytest.mark.skipif(not CI_GATE,reason="Exact ephemeral GitHub Actions PG16 service only")
@pytest.mark.asyncio
async def test_actual_pg16_judge_event_never_reopens_or_refunds(monkeypatch,tmp_path):
    assert os.getenv("CI")=="true"
    assert os.getenv("DATABASE_ADMIN_URL")==CI_ADMIN and os.getenv("DATABASE_URL")==CI_RUNTIME
    assert all(os.getenv(k)=="mock" for k in ("ASR_MODEL","TTS_MODEL","LLM_MODEL","VLM_MODEL"))
    c=await asyncpg.connect(host="127.0.0.1",port=5432,database="sahayakai",user="postgres",
                            password="postgres",ssl="disable",timeout=5,command_timeout=15)
    fixture=None
    oid=None
    role_oid=None
    runtime_password=secrets.token_hex(32)
    try:
        assert await c.fetchval("""SELECT current_user='postgres' AND current_database()='sahayakai'
            AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999
            AND (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)""")
        assert await c.fetchval("""SELECT rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole)
            FROM pg_roles WHERE rolname='sahayak_app'""")
        assert not await c.fetchval("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)",DB)
        assert not await c.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)",ROLE)
        await c.execute(f"CREATE ROLE {ROLE} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '{runtime_password}'")
        role_oid=await c.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1",ROLE)
        await c.execute(f"CREATE DATABASE {DB} TEMPLATE template0")
        oid=await c.fetchval("SELECT oid FROM pg_database WHERE datname=$1",DB)
        await c.execute(f"REVOKE CONNECT ON DATABASE {DB} FROM PUBLIC; GRANT CONNECT ON DATABASE {DB} TO {ROLE}")
        fixture=await asyncpg.connect(host="127.0.0.1",port=5432,database=DB,user="postgres",
                                      password="postgres",ssl="disable",timeout=5,command_timeout=15)
        for model in (Founder,AuthSession,Consent,AuditEvent):
            table=model.__table__
            await fixture.execute(str(CreateTable(table).compile(dialect=postgresql.dialect())))
            name=table.name
            owner="id" if model is Founder else "founder_id"
            condition=f"{owner}=NULLIF(current_setting('app.current_founder_id',true),'')::uuid"
            await fixture.execute(f"""ALTER TABLE public.{name} ENABLE ROW LEVEL SECURITY;
                ALTER TABLE public.{name} FORCE ROW LEVEL SECURITY;
                CREATE POLICY own ON public.{name} TO {ROLE} USING ({condition}) WITH CHECK ({condition});
                GRANT SELECT ON public.{name} TO {ROLE};""")
        await fixture.execute(f"GRANT USAGE ON SCHEMA public TO {ROLE}; GRANT INSERT ON public.audit_events TO {ROLE}")
        await dispose_engine()
        barrier=tmp_path/"revocation.jsonl"
        barrier.touch()
        for key,value in {
            "DATABASE_URL":f"postgresql+asyncpg://{ROLE}:{runtime_password}@127.0.0.1:5432/{DB}?ssl=disable",
            "DATABASE_ADMIN_URL":"",
            "APP_ENV":"staging","JWT_SECRET_KEY":secrets.token_hex(32),"CORS_ORIGINS":j.JUDGE_ORIGIN,
            "REQUIRE_COOKIE_SESSION_AUTH":"true","REQUIRE_EXPLICIT_AUDIENCE_GATE":"true",
            "EMERGENCY_STOP_WRITES":"true","EMERGENCY_STOP_EGRESS":"false",
            "REVOCATION_BARRIER_REQUIRED":"true","REVOCATION_BARRIER_PATH":str(barrier),
            "STAGING_DEMO_ENABLED":"false","ARENA_ALLOW_HEADER_OVERRIDE":"false",
            "FOUNDER_PLANNER_ENABLED":"false","FOUNDER_PLANNER_LIVE_MODEL_ENABLED":"false",
            "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA":"false","GEMINI_API_KEY":"",
            "OPENAI_API_KEY":"","SARVAM_API_KEY":"","BHASHINI_API_KEY":"","BHASHINI_USER_ID":"",
            "ASR_PROVIDER":"","TTS_PROVIDER":"","LLM_PROVIDER":"","VLM_PROVIDER":"",
        }.items():
            monkeypatch.setenv(key,value)
        get_settings.cache_clear()
        now=datetime.now(UTC)
        await fixture.execute("""INSERT INTO public.founders
            (id,phone_hash,display_name,preferred_language,password_hash,pin_failed_attempts,
             inactivity_timeout_sec,practice_mode_enabled,permission_epoch,created_at)
            VALUES ($1,$2,'Test Owner A','hi','synthetic placeholder',0,300,false,1,$3)""",
            j.JUDGE_OWNER,secrets.token_hex(32),now)

        async def session():
            sid,raw,csrf=uuid4(),secrets.token_urlsafe(32),secrets.token_urlsafe(32)
            digest=hash_session_token(raw)
            await fixture.execute("""INSERT INTO public.auth_sessions
                (id,founder_id,session_token_hash,csrf_token_hash,permission_epoch,expires_at,created_at)
                VALUES ($1,$2,$3,$4,1,$5,$6)""",
                sid,j.JUDGE_OWNER,digest,hash_session_token(csrf),now+timedelta(hours=2),now)
            authority=PlannerAuthorityContext(j.JUDGE_OWNER,f"cookie:{sid}",1,"cookie",digest)
            def req(method,path,run=None):
                headers=[(b"host",b"sahayakai-auth-test.onrender.com"),(b"origin",j.JUDGE_ORIGIN.encode()),
                        (b"x-sahayak-audience",b"adult"),
                        (b"cookie",f"sahayak_session={raw}; sahayak_csrf={csrf}".encode()),
                        (b"x-csrf-token",csrf.encode())]
                if run:
                    headers.append((b"x-sahayak-synthetic-session-id",run.encode()))
                r=Request(dict(type="http",method=method,path=path,query_string=b"",scheme="https",
                    server=("sahayakai-auth-test.onrender.com",443),headers=headers))
                r.state.auth_mode="cookie"
                r.state.session_id=sid
                r.state.session_token_hash=digest
                r.state.permission_epoch=1
                return r
            return authority,req

        async def consent(purpose,status="granted"):
            at=datetime.now(UTC)
            await fixture.execute("""INSERT INTO public.consents
               (id,founder_id,purpose,policy_version,status,granted_at,withdrawn_at,created_at)
               VALUES ($1,$2,$3,'synthetic-ci-v1',$4,$5,$6,$5)""",
               uuid4(),j.JUDGE_OWNER,purpose,status,at,at if status!="granted" else None)

        authority,req=await session()
        open_req=req("POST",j._BASE+"/synthetic-session")
        invitation=j.JudgeInvitation(True,now+timedelta(seconds=800))
        event=j.PostgresJudgeEvent(invitation)
        args=dict(scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)
        with pytest.raises(SahayakError):
            await event.claim(open_req,authority,**args)
        assert await fixture.fetchval("SELECT count(*) FROM public.audit_events")==0
        await consent(j.AUDIENCE_ATTESTED_PURPOSE)
        await consent(j.PLANNER_EGRESS_PURPOSE)
        monkeypatch.setenv("EMERGENCY_STOP_EGRESS","true")
        get_settings.cache_clear()
        with pytest.raises(SahayakError) as stop:
            await event.claim(open_req,authority,**args)
        assert stop.value.code=="EMERGENCY_STOP_ACTIVE"
        assert await fixture.fetchval("SELECT count(*) FROM public.audit_events")==0
        monkeypatch.setenv("EMERGENCY_STOP_EGRESS","false")
        get_settings.cache_clear()
        # Two independent objects/process-equivalent clients race to open the
        # single lifetime invitation; the existing DB advisory lock serializes it.
        outcomes=await asyncio.gather(event.claim(open_req,authority,**args),
            j.PostgresJudgeEvent(invitation).claim(open_req,authority,**args),return_exceptions=True)
        claims=[r for r in outcomes if isinstance(r,j.JudgeClaim)]
        assert len(claims)==1 and sum(isinstance(r,SahayakError) for r in outcomes)==1
        run="synth-0123456789abcdef"
        claim=await event.bind(open_req,authority,claims[0],run)
        turn=req("POST",j._BASE+"/turn",run)
        last=None
        for ordinal in range(1,4):
            restarted=j.PostgresJudgeEvent(invitation)
            wrapper=j.JudgeAttemptBudget(restarted,turn,authority,claim)
            reservation=await wrapper.reserve_attempt(founder_id=j.JUDGE_OWNER,case_id="case-judge-ci",
                pinned_model=j.JUDGE_MODEL,max_per_case=3,max_per_owner_hour=3,
                synthetic_session_id=run,max_per_synthetic_session=3)
            assert reservation.synthetic_session_attempts_used==ordinal
            assert reservation.synthetic_session_remaining==3-ordinal
            last=wrapper.slot
            await restarted.claim_dispatch_once(turn,authority,last)
            await restarted.verify_dispatch_slot(turn,authority,last)
            with pytest.raises(SahayakError):
                await j.PostgresJudgeEvent(invitation).claim_dispatch_once(turn,authority,last)
        # New case, new wrapper, newly logged-in cookie and process-equivalent
        # object cannot reset the event count or consume a fourth reservation.
        with pytest.raises(PlannerProviderError) as exhausted:
            await j.JudgeAttemptBudget(j.PostgresJudgeEvent(invitation),turn,authority,claim).reserve_attempt(
                founder_id=j.JUDGE_OWNER,case_id="different-case",pinned_model=j.JUDGE_MODEL,
                max_per_case=3,max_per_owner_hour=30,synthetic_session_id=run,max_per_synthetic_session=3)
        assert exhausted.value.budget_remaining==0 and not exhausted.value.retryable
        new_authority,new_req=await session()
        with pytest.raises(SahayakError) as already:
            await j.PostgresJudgeEvent(invitation).claim(new_req("POST",j._BASE+"/synthetic-session"),new_authority,**args)
        assert already.value.code=="JUDGE_EVENT_ALREADY_USED"
        # The real joined runtime authority query sees a current practice
        # or epoch transition independently of the earlier verifier. The
        # fixture alone may intentionally mutate its synthetic owner.
        await fixture.execute("UPDATE public.founders SET practice_mode_enabled=true WHERE id=$1",j.JUDGE_OWNER)
        with pytest.raises(SahayakError):
            await event.verify_dispatch_slot(turn,authority,last)
        await fixture.execute("UPDATE public.founders SET practice_mode_enabled=false WHERE id=$1",j.JUDGE_OWNER)
        barrier.unlink()
        with pytest.raises(SahayakError) as missing:
            await event.verify_dispatch_slot(turn,authority,last)
        assert missing.value.code=="REVOCATION_BARRIER_UNAVAILABLE"
        barrier.touch()
        await consent(j.PLANNER_EGRESS_PURPOSE,"withdrawn")
        with pytest.raises(SahayakError):
            await event.verify_dispatch_slot(turn,authority,last)
        await consent(j.PLANNER_EGRESS_PURPOSE)
        with pytest.raises(SahayakError):
            await event.verify_dispatch_slot(turn,authority,last)
        monkeypatch.setenv("EMERGENCY_STOP_EGRESS","true")
        get_settings.cache_clear()
        await event.close(req("DELETE",j._BASE+"/synthetic-session",run),authority,claim)
        assert await event.attempts_used(req("GET",j._BASE+"/synthetic-session-status",run),authority,claim)==3
        counts=dict(await fixture.fetch("SELECT event_type,count(*) FROM public.audit_events GROUP BY event_type"))
        assert counts=={j._OPEN:1,j._BIND:1,j._SLOT:3,j._DISPATCH:3,j._CLOSE:1,
                       "founder_planner_provider_attempt":3}
    finally:
        await dispose_engine()
        get_settings.cache_clear()
        if fixture is not None:
            await fixture.close(timeout=5)
        try:
            if oid is not None:
                assert await c.fetchval("SELECT oid FROM pg_database WHERE datname=$1",DB)==oid
                await c.execute(f"DROP DATABASE {DB}")
            if role_oid is not None:
                assert await c.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1",ROLE)==role_oid
                await c.execute(f"DROP ROLE {ROLE}")
        finally:
            await c.close()
