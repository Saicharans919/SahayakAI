"""Private normal-owner React relay launcher candidate (provider-off check only).

The actual-mode function is prepared for independent review but deliberately
not exposed on the CLI until the exact integrated provider-off check and mock
contract pass. Never use any repository .env or key in a CLI argument.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import secrets
import shutil
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"backend"))
from scripts.prove_cloud_kitchen_owner import MODEL, CAP, FINANCIAL, Held, require, git_identity, safe_text, confirm

LOCAL_SCRIPTS=("prove_cloud_kitchen_owner.py","private_normal_owner_relay_policy.py",
               "private_normal_owner_serial_relay.py","private_normal_owner_canonical_adapter.py")
NODE_SCRIPT="frontend/scripts/private-normal-owner-react-relay.cjs"

async def run_private_browser(runner, db, owned, env, private, target, report, *, mode):
    require(mode=="provider-off","owner_actual_operator_entry_held")
    import httpx
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import create_async_engine
    from app.core.config import get_settings
    from app.core.database import dispose_engine
    from app.core.security import hash_phone,hash_secret
    from app.main import app
    from app.services.cofounder.planner.gateway import get_planner_counters,reset_planner_counters
    from app.services.gateways.interfaces import strict_founder_json
    from scripts.private_normal_owner_relay_policy import ORIGIN,RelayState
    from scripts.private_normal_owner_serial_relay import SerialRelay,MAX_MESSAGE
    from scripts.private_normal_owner_canonical_adapter import CanonicalOwnerAdapter

    cfg=get_settings()
    os.environ.pop("GEMINI_API_KEY",None)
    require(mode in {"actual","provider-off"} and cfg.app_env=="test" and
            cfg.database_url==owned["DATABASE_URL"] and cfg.database_admin_url==owned["DATABASE_ADMIN_URL"]
            and cfg.require_cookie_session_auth and cfg.require_explicit_audience_gate and cfg.revocation_barrier_required
            and not cfg.emergency_stop_writes and not cfg.emergency_stop_egress and cfg.founder_planner_enabled
            and cfg.founder_planner_allow_real_founder_data and cfg.founder_planner_pinned_model==MODEL
            and cfg.founder_planner_max_attempts_per_case==cfg.founder_planner_max_attempts_per_owner_hour==CAP
            and cfg.founder_planner_live_model_enabled==(mode=="actual")
            and bool(cfg.gemini_api_key)==(mode=="actual")
            and cfg.resolved_llm_model==cfg.resolved_asr_model==cfg.resolved_tts_model==cfg.resolved_vlm_model=="mock"
            and not cfg.openai_api_key and not cfg.sarvam_api_key and not cfg.bhashini_api_key
            and not cfg.arena_allow_header_override and not app.dependency_overrides,
            "owner_private_runtime")
    require(not any(k in env for k in ("GEMINI_API_KEY","OPENAI_API_KEY","SARVAM_API_KEY","BHASHINI_API_KEY")),"owner_child_key")
    owner=uuid4();password=secrets.token_urlsafe(24)
    admin=create_async_engine(cfg.database_admin_url)
    runtime=create_async_engine(cfg.database_url)
    proc=None
    async def terminate():
        if proc and proc.returncode is None:
            proc.terminate()
            try: await asyncio.wait_for(proc.wait(),timeout=5)
            except asyncio.TimeoutError:
                proc.kill(); await proc.wait()
    try:
        async with runtime.connect() as con:
            actual=(await con.execute(text("SELECT current_database(),current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user"))).one()
            require(actual==(db.database_name,"sahayak_app",False,False,False,False),"owner_runtime_identity")
        async with admin.begin() as con:
            identity=(await con.execute(text("SELECT current_database(),current_user"))).one()
            require(identity==(db.database_name,"postgres"),"owner_admin_identity")
            pg=int((await con.execute(text("SHOW server_version_num"))).scalar_one())
            require(160000<=pg<170000,"owner_pg16")
            for table in ("founders","auth_sessions","consents","audit_events","venture_cases","venture_case_revisions",*FINANCIAL):
                require((await con.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one()==0,"owner_db_not_fresh")
            await con.execute(text("""INSERT INTO founders
                (id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,practice_mode_enabled,
                pin_failed_attempts,inactivity_timeout_sec,created_at)
                VALUES (:id,:phone,'Fictional cloud kitchen founder','en',:pw,1,false,0,300,now())"""),
                {"id":owner,"phone":hash_phone("0000000001"),"pw":hash_secret(password)})
            purposes=["adult_audience_attested"]
            if mode=="provider-off": purposes.append("founder_planner_egress")
            for purpose in purposes:
                await con.execute(text("""INSERT INTO consents
                    (id,founder_id,purpose,policy_version,status,granted_at,created_at)
                    VALUES (:id,:fid,:purpose,'2025-11-13','granted',now(),now())"""),
                    {"id":uuid4(),"fid":owner,"purpose":purpose})
        reset_planner_counters()
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app,raise_app_exceptions=False),
                    base_url=ORIGIN,trust_env=False,follow_redirects=False) as client:
                state=RelayState(password,granted=mode=="provider-off")
                adapter=CanonicalOwnerAdapter(client,admin,owner,state,report,mode=mode)
                dist=private/"owner-dist";dist.mkdir(mode=0o700)
                require(not any(os.path.lexists(x) for x in (ROOT/".env",ROOT/"backend/.env",ROOT/"frontend/.env")),"owner_dotenv")
                # Only reviewed tracked browser source on this clean checkout;
                # envDir=false rejects loading any frontend env file.
                proc=await asyncio.create_subprocess_exec("node",str(ROOT/"frontend/scripts/private-normal-owner-react-child.cjs"),
                            cwd=ROOT/"frontend",env=env,stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE,
                            stderr=asyncio.subprocess.DEVNULL,limit=MAX_MESSAGE)
                require(proc.stdin is not None and proc.stdout is not None,"owner_pipe")
                async def write(value):
                    raw=json.dumps(value,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode()+b"\n"
                    require(len(raw)<=MAX_MESSAGE,"owner_pipe_output_size")
                    proc.stdin.write(raw);await proc.stdin.drain()
                async def read():
                    raw=await proc.stdout.readline()
                    require(raw.endswith(b"\n") and len(raw)<=MAX_MESSAGE,"owner_pipe_eof")
                    parsed=strict_founder_json(raw.rstrip(b"\n"),MAX_MESSAGE)
                    require(type(parsed) is dict,"owner_pipe_json")
                    return parsed
                async def terminal(kind,body):
                    require(mode=="actual","owner_terminal_mode")
                    if kind=="turn":
                        action=body["action"]
                        if "text" in action: print("Exactly this fictional input:",safe_text(action["text"]),flush=True)
                        else: print("Explicit current synthetic choice:",safe_text(action["kind"]),flush=True)
                    else: print("Review the visible private fictional screen:",kind,flush=True)
                    return await asyncio.to_thread(input,"Type APPROVE to authorize this private action: ")=="APPROVE"
                async def witness(row,expected):
                    # Actual DOM exact comparison occurs in reviewed child and
                    # repeats after terminal approval via a fresh nonce probe.
                    # Parent binds the witness to canonical turn or venture.
                    if row.get("kind")=="witness":
                        return row.get("turn_id")==expected.get("turn_id") and row.get("screen")==expected.get("interaction",{}).get("kind")
                    return row.get("venture_id")==expected.get("venture_id") and row.get("revision")==expected.get("revision")
                async def close_private():
                    await adapter.close()
                    return report.get("consent_withdrawn") is True and report.get("session_closed") is True
                relay=SerialRelay(state,adapter,read,write,terminal,witness,close_private,mode=mode)
                try:
                    await write({"root":str(ROOT/"frontend"),"dist":str(dist),"record":str(target),
                                 "mode":mode,"password":password})
                    password=None
                    while not relay.completed:
                        row=await asyncio.wait_for(read(),timeout=180)
                        await relay.handle(row)
                    require(await asyncio.wait_for(proc.wait(),timeout=15)==0,"owner_child_exit")
                    counters=get_planner_counters()
                    require(counters["real_calls"]==(CAP if mode=="actual" else 0) and
                            counters["mock_calls"]==counters["failed_calls"]==0,"owner_final_counters")
                    counts=await adapter.invariant()
                    require(counts==((1,2) if mode=="actual" else (0,0)),"owner_final_counts")
                    report["proof_complete"]=True
                    report["counters"]=counters
                finally:
                    if not relay.completed: await adapter.close()
                    await terminate()
    finally:
        await terminate()
        await runtime.dispose();await admin.dispose();await dispose_engine()

def main():
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument("--expected-sha",required=True)
    parser.add_argument("--record",type=Path,required=True)
    parser.add_argument("--check-provider-off",action="store_true",required=True)
    args=parser.parse_args()
    tracked=git_identity(args.expected_sha)
    target=args.record.resolve()
    require(not target.is_relative_to(ROOT) and not target.exists() and target.parent.is_dir(),"owner_record")
    require(not any(os.path.lexists(x) for x in (ROOT/".env",ROOT/"backend/.env",ROOT/"frontend/.env")),"owner_dotenv")
    require(NODE_SCRIPT in tracked and "frontend/scripts/private-normal-owner-react-child.cjs" in tracked,"owner_tracked_child")
    target.mkdir(mode=0o700)
    report={"source_commit":args.expected_sha,"scope":"normal_owner_react_provider_off_check",
            "proof_complete":False,"cleanup_confirmed":False,"real_calls":0}
    logging.disable(logging.CRITICAL)
    cwd=Path.cwd()
    try:
        with tempfile.TemporaryDirectory(prefix="sahayak-private-owner-react-") as tmp:
            private=Path(tmp).resolve(strict=True)
            from scripts.demo_founder import stage
            stage(ROOT,private)
            for name in LOCAL_SCRIPTS:
                rel="backend/scripts/"+name
                require(rel in tracked,"owner_tracked_source")
                shutil.copyfile(ROOT/rel,private/rel)
            require(all(p.relative_to(private).as_posix() in tracked for p in private.rglob("*") if p.is_file()),"owner_tracked_stage")
            sys.path.remove(str(ROOT/"backend"))
            for key in [k for k in sys.modules if k=="scripts" or k.startswith("scripts.")]:
                sys.modules.pop(key,None)
            sys.path.insert(0,str(private/"backend"))
            from scripts import prove_synthetic_gemini as runner
            from scripts.private_normal_owner_relay_policy import ORIGIN
            env=runner.isolated_env();db=runner.DisposableDatabase(env)
            try:
                barrier=private/"revocations";barrier.touch(mode=0o600)
                owned=db.create(barrier);db.assert_owned(owned)
                settings={**owned,"CORS_ORIGINS":ORIGIN,"FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA":"true",
                          "FOUNDER_PLANNER_LIVE_MODEL_ENABLED":"false","EMERGENCY_STOP_WRITES":"false",
                          "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE":str(CAP),"FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR":str(CAP)}
                runner.install_environment(settings,live=False)
                asyncio.run(run_private_browser(runner,db,owned,env,private,target,report,mode="provider-off"))
            finally:
                created=db.container;db.clean()
                report["cleanup_confirmed"]=bool(created and db.container is None and
                    db.docker("ps","-a","--filter","id="+created,"--format","{{.ID}}")=="")
    except (Exception,KeyboardInterrupt):
        report["hold_code"]="private_owner_react_hold"
        raise Held(report["hold_code"]) from None
    finally:
        os.chdir(cwd)
        report["complete"]=report["proof_complete"] and report["cleanup_confirmed"]
        report["finished_utc"]=datetime.now(UTC).isoformat()
        with (target/"report.json").open("x",encoding="utf-8") as f:json.dump(report,f,indent=2,ensure_ascii=False)
        print("Private provider-off check complete:",report["complete"])

if __name__=="__main__":
    try:main()
    except (Exception,KeyboardInterrupt):
        print("HELD private owner React check; no model dispatch or retry",file=sys.stderr)
        raise SystemExit(1) from None
