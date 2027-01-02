"""CI-only real browser / serial ASGI / disposable PostgreSQL mock proof.

No listener, provider credential, raw provider call or historical local
operator guard. Only injected fixture and exact owner DOM actions.
"""
from __future__ import annotations
import asyncio
import json
import logging
import os
import secrets
import tempfile
from contextlib import suppress
from pathlib import Path
from uuid import uuid4
from sqlalchemy import text
from sqlalchemy.engine import make_url

from tests.fixtures.private_owner_pipe_mock_corpus import make_gateway, _block_external_socket_io
from scripts.prove_cloud_kitchen_owner import CAP,FINANCIAL,MODEL,require
from scripts.private_normal_owner_relay_policy import ORIGIN,PHONE,RelayState
from scripts.private_normal_owner_serial_relay import SerialRelay,MAX_MESSAGE
from scripts.private_normal_owner_canonical_adapter import CanonicalOwnerAdapter

ROOT=Path(__file__).resolve().parents[3]
DB="sahayakai_normal_owner_ci"
PORT=55432
STAGE="configuration"

def target():
    require(os.environ.get("GITHUB_ACTIONS")=="true" and
            os.environ.get("SAHAYAK_RUN_PRIVATE_OWNER_PIPE_CI")=="1" and
            os.environ.get("GITHUB_REF_NAME","").startswith("qa/jan2-private-pipe-ci-"),"ci_only")
    for k,role in (("DATABASE_URL","sahayak_app"),("DATABASE_ADMIN_URL","postgres")):
        u=make_url(os.environ[k])
        require(u.drivername=="postgresql+asyncpg" and u.host=="127.0.0.1" and u.port==PORT and
                u.username==role and u.database==DB and not u.query,"ci_db_target")
    require(not any(os.environ.get(k) for k in ("GEMINI_API_KEY","OPENAI_API_KEY","SARVAM_API_KEY","BHASHINI_API_KEY")),"ci_no_keys")

async def run():
    global STAGE
    target()
    logging.disable(logging.CRITICAL)
    mode=os.environ.get("SAHAYAK_OWNER_PIPE_MODE")
    require(mode in {"provider-off","mock"},"ci_mode")
    with tempfile.TemporaryDirectory(prefix="sahayak-private-pipe-ci-") as tmp:
        private=Path(tmp);barrier=private/"revocations";barrier.touch(mode=0o600)
        dist=private/"dist";dist.mkdir(mode=0o700)
        record=private/"record";record.mkdir(mode=0o700)
        os.environ.update(APP_ENV="test",JWT_SECRET_KEY=secrets.token_urlsafe(48),CORS_ORIGINS=ORIGIN,
            REVOCATION_BARRIER_REQUIRED="true",REVOCATION_BARRIER_PATH=str(barrier),
            REQUIRE_COOKIE_SESSION_AUTH="true",REQUIRE_EXPLICIT_AUDIENCE_GATE="true",
            FOUNDER_PLANNER_ENABLED="true",FOUNDER_PLANNER_LIVE_MODEL_ENABLED="false",
            FOUNDER_PLANNER_PINNED_MODEL=MODEL,
            FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA="true" if mode=="provider-off" else "false",
            FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE=str(CAP),FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR=str(CAP),
            EMERGENCY_STOP_EGRESS="false",EMERGENCY_STOP_WRITES="false",
            ASR_MODEL="mock",TTS_MODEL="mock",LLM_MODEL="mock",VLM_MODEL="mock",EMBEDDING_MODEL="mock",
            ASR_PROVIDER="mock",TTS_PROVIDER="mock",LLM_PROVIDER="mock",VLM_PROVIDER="mock",
            OPENAI_API_KEY="",GEMINI_API_KEY="",SARVAM_API_KEY="",BHASHINI_API_KEY="",
            ARENA_ALLOW_HEADER_OVERRIDE="false",RUN_LIVE_GEMINI_TESTS="0")
        _block_external_socket_io(PORT)
        import httpx
        from sqlalchemy.ext.asyncio import create_async_engine
        from app.api.v1.founder_planner import get_planner_gateway
        from app.core.config import get_settings
        from app.core.database import dispose_engine
        from app.core.security import hash_phone,hash_secret
        from app.main import create_app
        from app.services.cofounder.planner.gateway import reset_planner_counters,get_planner_counters
        from app.services.gateways.interfaces import strict_founder_json
        cfg=get_settings()
        require(cfg.app_env=="test" and not cfg.founder_planner_live_model_enabled and not cfg.gemini_api_key and
                cfg.founder_planner_allow_real_founder_data==(mode=="provider-off"),"ci_flags")
        STAGE="disposable DB identity"
        runtime=create_async_engine(cfg.database_url);admin=create_async_engine(cfg.database_admin_url)
        owner=uuid4();password=secrets.token_urlsafe(24)
        child=None
        try:
            async with runtime.connect() as con:
                require((await con.execute(text("SELECT current_database(),current_user,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user"))).one()==(DB,"sahayak_app",False,False),"ci_runtime_role")
            async with admin.begin() as con:
                require((await con.execute(text("SELECT current_database(),current_user"))).one()==(DB,"postgres"),"ci_admin_role")
                for table in ("founders","auth_sessions","consents","audit_events","venture_cases","venture_case_revisions",*FINANCIAL):
                    require((await con.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one()==0,"ci_db_fresh")
                await con.execute(text("""INSERT INTO founders
                    (id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,practice_mode_enabled,
                     pin_failed_attempts,inactivity_timeout_sec,created_at)
                    VALUES (:id,:phone,'Fictional cloud kitchen founder','en',:pw,1,false,0,300,now())"""),
                    {"id":owner,"phone":hash_phone(PHONE),"pw":hash_secret(password)})
                for purpose in ("adult_audience_attested","founder_planner_egress"):
                    await con.execute(text("""INSERT INTO consents
                       (id,founder_id,purpose,policy_version,status,granted_at,created_at)
                       VALUES (:id,:fid,:purpose,'2025-11-13','granted',now(),now())"""),
                       {"id":uuid4(),"fid":owner,"purpose":purpose})
            STAGE="canonical ASGI setup"
            app=create_app()
            gateway=make_gateway() if mode=="mock" else None
            if gateway is not None:app.dependency_overrides[get_planner_gateway]=lambda: gateway
            reset_planner_counters()
            report={}
            state=RelayState(password,granted=True)
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app,raise_app_exceptions=False),
                            base_url=ORIGIN,trust_env=False,follow_redirects=False) as client:
                    adapter=CanonicalOwnerAdapter(client,admin,owner,state,report,mode=mode)
                    env={k:os.environ[k] for k in ("PATH","HOME","TMPDIR","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH","CI") if k in os.environ}
                    env["SAHAYAK_RUN_PRIVATE_OWNER_PIPE_CI"]="1"
                    STAGE="spawn no-listener browser child"
                    child=await asyncio.create_subprocess_exec("node","scripts/private-normal-owner-pipe-ci-child.cjs",
                              cwd=ROOT/"frontend",env=env,stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE,
                              stderr=None,limit=MAX_MESSAGE,start_new_session=True)
                    async def read():
                        raw=await child.stdout.readline();require(raw.endswith(b"\n") and len(raw)<=MAX_MESSAGE,"ci_pipe_eof")
                        obj=strict_founder_json(raw.rstrip(b"\n"),MAX_MESSAGE)
                        require(type(obj) is dict,"ci_pipe_shape");return obj
                    async def write(obj):
                        raw=json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode()+b"\n"
                        require(len(raw)<=MAX_MESSAGE,"ci_pipe_size");child.stdin.write(raw);await child.stdin.drain()
                    async def terminal(kind,body):
                        # CI-only deterministic mock action; actual mode cannot
                        # be reached in this fixture. View probe remains mandatory.
                        require(mode=="mock" and gateway is not None and not cfg.gemini_api_key and
                                not cfg.founder_planner_live_model_enabled,"ci_mock_approval")
                        return True
                    async def witness(row,expected):
                        if row.get("kind")=="witness":
                            return row.get("turn_id")==expected.get("turn_id") and row.get("screen")==expected.get("interaction",{}).get("kind")
                        return row.get("venture_id")==expected.get("venture_id") and row.get("revision")==expected.get("revision")
                    async def close_private():
                        await adapter.close()
                        return report.get("consent_withdrawn") is True and report.get("session_closed") is True
                    relay=SerialRelay(state,adapter,read,write,terminal,witness,close_private,mode=mode)
                    try:
                        await write({"root":str(ROOT/"frontend"),"dist":str(dist),"record":str(record),"mode":mode,"password":password})
                        STAGE="serial UI requests"
                        async with asyncio.timeout(240):
                            while not relay.completed:
                                row=await read()
                                kind=row.get("kind")
                                if kind=="request":
                                    req=row.get("request",{});url=req.get("url","")
                                    tail=next((k for k in ("turn","edit","review-save","resume","transition-to-management","preferences","login","logout","session","status","saved-cases") if isinstance(url,str) and url.endswith("/"+k)),"read")
                                    STAGE=f"serial {tail} sent={state.sent} witness={state.witness}"
                                elif kind in ("witness","management-witness","offline-held","done"):
                                    STAGE=f"serial {kind} sent={state.sent} witness={state.witness}"
                                await relay.handle(row)
                        require(await asyncio.wait_for(child.wait(),15)==0,"ci_child_exit")
                        STAGE="canonical final counters and SQL witness"
                        expected=7 if mode=="mock" else 0
                        require(get_planner_counters()=={"real_calls":0,"mock_calls":expected,"failed_calls":0},"ci_counters")
                        require(state.sent==state.witness==expected,"ci_witness")
                        require(await adapter.invariant()==((1,2) if mode=="mock" else (0,0)),"ci_final_rows")
                        if mode=="mock":
                            require(len(gateway.calls)==7 and state.transitioned and state.saved_rev==2,"ci_lifecycle")
                            async with admin.connect() as con:
                                rows=(await con.execute(text("SELECT event_type,count(*) FROM audit_events WHERE founder_id=:fid GROUP BY event_type"),{"fid":owner})).all()
                                events=dict(rows)
                                for k,n in (("founder_planner_provider_attempt",7),("founder_planner_reviewed_save",1),("founder_planner_reviewed_update",1),("founder_planner_management_transition",1)):
                                    require(events.get(k)==n,"ci_audit_counts")
                        print("Private no-listener serial ASGI UI PASS:",mode,"real=0 mock="+str(expected),"witness="+str(state.witness),"financial=0",flush=True)
                    finally:
                        print("Closed request histogram",json.dumps(relay.request_histogram,sort_keys=True),"serial",relay.last_id,"sent",state.sent,"witness",state.witness,"saved",state.saved_rev,"transitioned",state.transitioned,flush=True)
                        if not relay.completed:
                            if report.get("last_http_hold"):print("Canonical closed hold status",json.dumps(report["last_http_hold"]),flush=True)
                            await adapter.close()
        finally:
            if child and child.returncode is None:
                with suppress(ProcessLookupError):child.terminate()
                try:await asyncio.wait_for(child.wait(),5)
                except asyncio.TimeoutError:child.kill();await child.wait()
            await runtime.dispose();await admin.dispose();await dispose_engine()

if __name__=="__main__":
    try:asyncio.run(run())
    except Exception as exc:
        import traceback
        frames=[str(f.lineno) for f in traceback.extract_tb(exc.__traceback__) if Path(f.filename).name.startswith(("private_owner_pipe","private_normal_owner"))]
        code=str(exc) if type(exc).__name__=="Held" and str(exc).replace("_","").isalnum() else "fixture_hold"
        print("Private pipe held at",STAGE,"code="+code,"frames="+",".join(frames[-6:]),flush=True)
        raise SystemExit(1) from None
