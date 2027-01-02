"""Private operator proof of the ordinary founder API, with fictional Markapur data only.

No listening socket, Browser UI claim, automated retry, model probe, .env read,
or operation/financial routes. Run only in an approved clean detached checkout.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import re
import secrets
import subprocess
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
MODEL = "gemini-3.5-flash-lite"
CAP = 7
BASE = "/v1/cofounder/planner"
PLAN = "Markapur home lunch kitchen"
OPENING = ("I want to open a cloud kitchen at home in Markapur and sell lunch boxes on Zomato. "
           "I have Rs 5000, keep Rs 3000 for my home, use at most Rs 2000 for business. I do not want a loan.")
ANSWER = ("I have a stove and pots at home. I can cook for three hours a day. "
          "I have not checked Zomato pickup or food permissions yet.")
OPTIONS = "I cannot rent a kitchen or borrow money. Can I first ask nearby shop workers what lunch they buy?"
TASK = "నేను అప్పు తీసుకోను. ముందుగా ఐదుగురిని భోజనం గురించి అడుగుతాను. డబ్బు ఖర్చు చేయను."
RESUMED = ("I asked five people, two liked the idea but nobody has ordered. Keep my Rs 2000 limit "
           "and do not borrow. What should I do next?")
FINANCIAL = ("transactions", "orders", "order_ledger_events", "financial_scenarios",
             "venture_written_quotes", "venture_case_links", "inventory_stock", "daily_actions")
TOKEN = re.compile(r"^[A-Za-z0-9._:-]{1,120}$")
UUID = re.compile(r"^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")


class Held(RuntimeError):
    pass


def require(condition, code):
    if not condition:
        raise Held(code)


def confirm(phrase):
    require(sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty(), "interactive_tty_required")
    require(input("Type " + phrase + " to continue: ") == phrase, "operator_declined")


def safe_text(value):
    # Present admitted synthetic narrative only; abort on control characters or
    # credential-like material rather than silently editing an answer.
    require(isinstance(value, str) and 0 < len(value) <= 4096, "narrative_shape")
    require(not re.search(r"[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", value), "narrative_control")
    require(not re.search(r"(?i)AIza[A-Za-z0-9_-]{20,}|https?://|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\d{10,}", value),
            "narrative_sensitive")
    return value


def git_identity(expected):
    require(re.fullmatch(r"[a-f0-9]{40}", expected) is not None, "expected_commit")
    def run(*args):
        env = {k: os.environ[k] for k in ("PATH", "HOME", "SYSTEMROOT", "USERPROFILE", "TEMP", "TMP") if k in os.environ}
        p = subprocess.run(["git", "-C", str(ROOT), *args], env=env, capture_output=True, text=True, timeout=15)
        require(p.returncode == 0, "git_identity")
        return p.stdout.strip()
    require(run("rev-parse", "HEAD") == expected and not run("status", "--porcelain", "--untracked-files=all"), "checkout_mismatch")
    return set(run("ls-files","--cached").splitlines())


def require_blueprint_cash(detail):
    calculations=detail.get("checked_calculations",[])
    require(isinstance(calculations,list),"cash_readback_missing")
    blueprint=[c for c in calculations if isinstance(c,dict) and c.get("engine_source")=="blueprint_cash"]
    require(bool(blueprint),"cash_readback_missing")
    for calc in blueprint:
        amount=calc.get("available_business_cash_paise")
        require(type(amount) is int and amount==200000,"cash_ceiling")


class ClosedIngress:
    """Only script-controlled requests; never mount this object as a network server."""
    def __init__(self, app):
        self.app = app
    async def __call__(self, scope, receive, send):
        from starlette.responses import Response
        method, path = scope.get("method"), scope.get("path", "")
        permitted = (
            (method == "GET" and (path in {"/v1/auth/session", BASE+"/status", BASE+"/saved-cases"}
             or re.fullmatch(BASE+r"/cases/[A-Za-z0-9._:-]{1,120}", path)))
            or (method == "POST" and (path in {"/v1/auth/login", "/v1/auth/logout", BASE+"/turn", "/v1/consents"}
             or re.fullmatch(BASE+r"/cases/[A-Za-z0-9._:-]{1,120}/(?:edit|review-save)", path)
             or re.fullmatch(BASE+r"/ventures/[a-f0-9-]{36}/(?:resume|transition-to-management)", path)))
        )
        if scope.get("type") != "http" or not permitted:
            return await Response(status_code=403, headers={"Cache-Control": "private, no-store"})(scope, receive, send)
        return await self.app(scope, receive, send)


async def run_private(runner, db, owned_settings, report):
    import httpx
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import create_async_engine
    from app.core.config import get_settings
    from app.core.database import dispose_engine
    from app.core.security import hash_phone, hash_secret
    from app.main import app
    from app.services.cofounder.planner.gateway import get_planner_counters, reset_planner_counters
    from app.services.cofounder.planner.store import planner_session_store
    from app.services.gateways.interfaces import strict_founder_json

    cfg = get_settings()
    os.environ.pop("GEMINI_API_KEY", None)
    require(cfg.database_url == owned_settings["DATABASE_URL"] and cfg.database_admin_url == owned_settings["DATABASE_ADMIN_URL"], "db_settings")
    require(cfg.app_env == "test" and cfg.require_cookie_session_auth and cfg.require_explicit_audience_gate
            and cfg.revocation_barrier_required and not cfg.emergency_stop_writes and not cfg.emergency_stop_egress
            and cfg.founder_planner_enabled and cfg.founder_planner_live_model_enabled
            and cfg.founder_planner_allow_real_founder_data and cfg.founder_planner_pinned_model == MODEL
            and cfg.founder_planner_max_attempts_per_case == cfg.founder_planner_max_attempts_per_owner_hour == CAP
            and cfg.resolved_llm_model == cfg.resolved_asr_model == cfg.resolved_tts_model == cfg.resolved_vlm_model == "mock"
            and not cfg.arena_allow_header_override and bool(cfg.gemini_api_key)
            and not cfg.openai_api_key and not cfg.sarvam_api_key and not cfg.bhashini_api_key
            and not app.dependency_overrides, "private_runtime")
    owner, phone, password = uuid4(), "0000000001", secrets.token_urlsafe(24)
    admin = create_async_engine(cfg.database_admin_url)
    runtime = create_async_engine(cfg.database_url)
    ref = None
    dispatched = 0

    async def counts():
        async with admin.connect() as con:
            out = {}
            for table in (*FINANCIAL, "venture_cases", "venture_case_revisions"):
                out[table] = (await con.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one()
            require(all(out[t] == 0 for t in FINANCIAL), "financial_write")
            report["db_counts"] = out
            return out

    try:
        async with runtime.connect() as con:
            actual = (await con.execute(text("SELECT current_database(),current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user"))).one()
            require(actual == (db.database_name, "sahayak_app", False, False, False, False), "runtime_db_identity")
        async with admin.begin() as con:
            identity = (await con.execute(text("SELECT current_database(),current_user"))).one()
            require(identity == (db.database_name, "postgres"), "admin_db_identity")
            pg = int((await con.execute(text("SHOW server_version_num"))).scalar_one())
            require(160000 <= pg < 170000, "pg16_required")
            for table in ("founders", "auth_sessions", "consents", "audit_events", "venture_cases", "venture_case_revisions"):
                require((await con.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one() == 0, "database_not_fresh")
            await con.execute(text("""INSERT INTO founders
                (id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,practice_mode_enabled,
                 pin_failed_attempts,inactivity_timeout_sec,created_at)
                VALUES (:id,:phone,'Fictional cloud kitchen founder','en',:password,1,false,0,300,now())"""),
                              {"id": owner, "phone": hash_phone(phone), "password": hash_secret(password)})
            await con.execute(text("""INSERT INTO consents
                (id,founder_id,purpose,policy_version,status,granted_at,created_at)
                VALUES (:id,:fid,'adult_audience_attested','2025-11-13','granted',now(),now())"""),
                              {"id": uuid4(), "fid": owner})
        await counts()
        reset_planner_counters()
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=ClosedIngress(app), raise_app_exceptions=False),
                                         base_url=db.origin, trust_env=False, follow_redirects=False,
                                         headers={"Origin": db.origin, "X-Sahayak-Audience": "adult"}) as client:
                async def call(method,path,body=None,status=200):
                    # Exact approved code supplies all bodies. No arbitrary command,
                    # URL, raw text, supplier, credentials or external model choice.
                    h={}
                    if method=="POST" and path!="/v1/auth/login":
                        csrf=client.cookies.get("sahayak_csrf")
                        require(bool(csrf),"csrf")
                        h["X-CSRF-Token"]=csrf
                    r=await client.request(method,path,json=body,headers=h)
                    if r.status_code!=status:
                        report["hold_http_status"]=r.status_code
                        raise Held("canonical_http_hold")
                    if path != "/v1/consents":
                        require("no-store" in r.headers.get("cache-control","").lower(), "private_no_store")
                    return strict_founder_json(r.content,524288)

                async def login():
                    client.cookies.clear()
                    body=await call("POST","/v1/auth/login",{"phone":phone,"password":password})
                    require(body.get("founder_id")==str(owner) and bool(client.cookies.get("sahayak_session")), "owner_auth")
                    session=await call("GET","/v1/auth/session")
                    require(session.get("founder_id")==str(owner) and session.get("auth_mode")=="cookie", "owner_session")

                async def detail():
                    require(ref and TOKEN.fullmatch(ref["case_id"]), "case_ref")
                    return await call("GET",BASE+"/cases/"+ref["case_id"])

                def cas():
                    return {"expected_revision":ref["revision"],"expected_snapshot_id":ref["snapshot_id"],"expected_as_of":ref["as_of"]}

                async def turn(locale,action):
                    nonlocal ref,dispatched
                    require(dispatched<CAP,"total_attempt_cap")
                    if "text" in action:
                        require(action["text"] in {OPENING,ANSWER,OPTIONS,TASK,RESUMED},"fixed_synthetic_input")
                        print("Exactly this fictional turn will be sent:",action["text"],flush=True)
                    else:
                        print("Send selected reviewed fictional action:",action["kind"],flush=True)
                    confirm("SEND THIS SYNTHETIC TURN")
                    previous=ref
                    dispatched+=1
                    report["attempts_dispatched"]=dispatched
                    t=await call("POST",BASE+"/turn",{"version":"founder-planner-ui-v1","locale":locale,"case_ref":ref,"action":action})
                    require(t["version"]=="founder-planner-ui-v1" and t["locale"]==locale,"turn_contract")
                    ref=t["case_ref"]
                    require(TOKEN.fullmatch(ref["case_id"]) and (previous is None or
                            (ref["case_id"]==previous["case_id"] and ref["revision"]>previous["revision"])), "case_cas")
                    d=await detail()
                    require(d["case_ref"]==ref and d["latest_turn"]["turn_id"]==t["turn_id"] and d["telemetry"],"readback")
                    tel=d["telemetry"][-1]
                    require(tel["turn_id"]==t["turn_id"] and tel["execution_mode"]=="live_gemini"
                            and tel["actual_model_id"]==tel["requested_model_id"]==MODEL
                            and tel["attempts"]==1 and tel["finish_reason"]=="STOP"
                            and tel["validation_passed"] is True and tel["repair_attempted"] is False, "live_attestation")
                    c=get_planner_counters()
                    require(c["real_calls"]==dispatched and c["mock_calls"]==0 and c["failed_calls"]==0, "provider_count")
                    inter=t["interaction"]; k=inter["kind"]
                    observed={"locale":locale,"revision":ref["revision"],"kind":k,"reply":safe_text(t["reply"]),
                              "actual_model":MODEL,"finish_reason":"STOP","input_tokens":tel["input_tokens"],
                              "output_tokens":tel["output_tokens"],"latency_ms":tel["latency_ms"],
                              "unknowns":[safe_text(u) for u in t["unknowns"]]}
                    if k=="question":
                        observed["question"]=safe_text(inter["text"])
                    elif k=="options":
                        observed["options"]=[{"title":safe_text(x["title"]),"reason":safe_text(x["reason"]),"unknowns":[safe_text(u) for u in x["unknowns"]]} for x in inter["options"]]
                    elif k=="task":
                        observed["task"]={p:safe_text(inter["task"][p]) for p in ("title","reason")}
                        observed["task"]["status"]=inter["task"]["status"]
                        observed["task"]["unknowns"]=[safe_text(u) for u in inter["task"]["unknowns"]]
                    else: raise Held("interaction")
                    print(json.dumps(observed,ensure_ascii=False,indent=2),flush=True)
                    print("Inspect response: simple next action, no fabricated demand or permissions, no debt, no spending.",flush=True)
                    confirm("REVIEWED THIS SYNTHETIC RESPONSE")
                    report["turns"].append(observed)
                    await counts()
                    return t,d

                async def close_session():
                    # Revocation/logout use only the private in-process client;
                    # neither action contacts a provider. Never hide a HOLD.
                    if not client.cookies.get("sahayak_session"):
                        return
                    try:
                        withdrawn=await call("POST","/v1/consents",{
                            "purpose":"founder_planner_egress","policy_version":"2025-11-13","action":"withdraw"},201)
                        report["consent_withdrawn"]=withdrawn.get("status")=="withdrawn"
                    except Exception:
                        report["consent_withdrawn"]=False
                    try:
                        await call("POST","/v1/auth/logout")
                        report["session_closed"]=not client.cookies.get("sahayak_session")
                    except Exception:
                        report["session_closed"]=False

                try:
                    await login()
                    confirm("GRANT SYNTHETIC PLANNER EGRESS")
                    await call("POST","/v1/consents",{"purpose":"founder_planner_egress","policy_version":"2025-11-13","action":"grant"},201)
                    await turn("en",{"kind":"start","text":OPENING})
                    d=await detail(); interaction=d["latest_turn"]["interaction"]
                    action={"kind":"answer","question_id":interaction["id"],"text":ANSWER} if interaction["kind"]=="question" else {"kind":"message","text":ANSWER}
                    await turn("en",action)
                    t,_=await turn("en",{"kind":"message","text":OPTIONS})
                    require(t["interaction"]["kind"]=="options","no_options")
                    options=t["interaction"]["options"]
                    require(1<=len(options)<=8,"option_count")
                    for index,o in enumerate(options,1): print(index,safe_text(o["title"]),flush=True)
                    picked=input("Choose reviewed no-rent, no-loan option number, or STOP: ")
                    require(picked.isascii() and picked.isdecimal() and 1<=int(picked)<=len(options),"operator_choice")
                    option=options[int(picked)-1]
                    require(TOKEN.fullmatch(option["id"]),"hypothesis_id")
                    t,_=await turn("en",{"kind":"consider","hypothesis_id":option["id"]})
                    require(t["interaction"]["kind"]=="task","no_task")
                    t,_=await turn("te",{"kind":"message","text":TASK})
                    require(t["interaction"]["kind"]=="task","no_task")
                    # Original user explicitly gives combined household/business cash.
                    # Record only these reviewed facts. Uncertain commitments remain incomplete.
                    print("Confirm fictional ₹5,000 total (includes household), ₹3,000 reserve, no loan; business ceiling at most ₹2,000.",flush=True)
                    confirm("CONFIRM FICTIONAL FOOD BUSINESS AND BUDGET")
                    edit=await call("POST",BASE+"/cases/"+ref["case_id"]+"/edit",{
                        **cas(),"locale":"te","withdraw_chosen_plan":False,"clear_dated_cash":False,
                        "confirm_financing_requested":False,"confirm_business_category":"food","confirm_entry_mode":"challenge_idea","updates":[
                           {"field":"available_capital","action":"set","value":"5000","paise_value":500000},
                           {"field":"cash_pool","action":"set","value":"includes_household"},
                           {"field":"household_reserve","action":"set","value":"3000","paise_value":300000}]})
                    require(edit["case_ref"]["case_id"]==ref["case_id"] and edit["case_ref"]["revision"]>ref["revision"],"edit_cas")
                    ref=edit["case_ref"]
                    def budget_readback(d):
                        facts={f["field"]:f for f in d["founder_statements"] if f["status"]=="current" and f["provenance"]=="founder_confirmed_edit"}
                        require(facts["available_capital"]["paise_value"]==500000 and facts["household_reserve"]["paise_value"]==300000
                                and facts["cash_pool"]["value"]=="includes_household","confirmed_budget")
                        require_blueprint_cash(d)
                        report["confirmed_budget"]={"shared_cash_paise":500000,"protected_reserve_paise":300000,"business_upper_limit_paise":200000}
                    budget_readback(edit)
                    blocked=edit["latest_turn"]["interaction"]
                    require(blocked["kind"]=="task" and TOKEN.fullmatch(blocked["task"]["id"]),"review_task_id")
                    t,d=await turn("en",{"kind":"review_task","task_id":blocked["task"]["id"]})
                    budget_readback(d)
                    require(t["interaction"]["kind"]=="task" and t["interaction"]["task"]["status"]=="ready_to_review"
                            and d["establishment_roadmap"]["stale"] is False,"reviewed_roadmap")
                    # Save only a founder-reviewed provisional plan, never finance.
                    async def save(existing=None):
                        body={**cas(),"founder_confirmed":True,"plan_label":PLAN,"operation_id":uuid4().hex}
                        if existing: body.update(link_existing_venture_id=existing,expected_venture_case_revision=1)
                        confirm("SAVE REVIEWED FICTIONAL PLAN")
                        saved=await call("POST",BASE+"/cases/"+ref["case_id"]+"/review-save",body)
                        require(saved["saved"] is True and saved["venture_case_revision"]==(2 if existing else 1)
                                and saved["downstream_handoff"]["committed_money_or_order"] is False
                                and saved["downstream_handoff"]["requires_separate_approval"] is True
                                and UUID.fullmatch(saved["venture_id"]) and (not existing or saved["venture_id"]==existing), "saved_plan")
                        await counts()
                        return saved
                    saved=await save()
                    venture=saved["venture_id"]; old_ref=saved["case_ref"]
                    report["saved_revision_1"]=True
                    # Wipe session-local planner memory and relogin as same synthetic owner.
                    await call("POST","/v1/auth/logout")
                    require(not client.cookies.get("sahayak_session"),"logout_cookie")
                    planner_session_store.clear()
                    await login()
                    listed=await call("GET",BASE+"/saved-cases")
                    require(len(listed["cases"])==1 and listed["cases"][0]["venture_id"]==venture,"saved_list")
                    resumed=await call("POST",BASE+"/ventures/"+venture+"/resume",{"locale":"en","expected_venture_case_revision":1})
                    rd=resumed["case_detail"]
                    require(resumed["venture_id"]==venture and resumed["venture_case_revision"]==1
                            and rd["persisted_venture_id"]==venture and rd["case_ref"]["case_id"]!=old_ref["case_id"]
                            and rd["case_ref"]["revision"]>old_ref["revision"] and rd["telemetry"]==[]
                            and resumed["financial_records_created"]==0,"resumed_case")
                    ref=rd["case_ref"];budget_readback(rd);report["same_durable_venture_after_relogin"]=True
                    t,d=await turn("en",{"kind":"message","text":RESUMED})
                    budget_readback(d)
                    require(t["interaction"]["kind"]=="task" and t["interaction"]["task"]["status"]=="ready_to_review","resumed_task")
                    await save(venture);report["saved_revision_2"]=True
                    confirm("CONFIRM FICTIONAL MANAGEMENT TRANSITION")
                    tr=await call("POST",BASE+"/ventures/"+venture+"/transition-to-management",{
                        "expected_venture_case_revision":2,"founder_confirmed":True,"operation_id":uuid4().hex,"locale":"en"})
                    require(tr["venture_id"]==venture and tr["venture_case_revision"]==2 and tr["saved_plan_revision"]==2
                            and tr["transitioned"] is True and tr["financial_records_created"]==0
                            and tr["committed_money_or_order"] is False,"management_transition")
                    report["management_transition"]=True
                    c=await counts();require(c["venture_cases"]==1 and c["venture_case_revisions"]==2,"one_durable_venture")
                    report["journey_checks_passed"]=True
                finally:
                    await close_session()
                require(report.get("consent_withdrawn") is True and report.get("session_closed") is True,"closure_hold")
                report["proof_complete"]=True
    finally:
        await runtime.dispose();await admin.dispose();await dispose_engine()


def main():
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument("--expected-sha",required=True)
    parser.add_argument("--record",type=Path,required=True)
    args=parser.parse_args()
    require(sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty(),"interactive_tty_required")
    require(not any(os.path.lexists(x) for x in (ROOT/".env",ROOT/"backend"/".env")),"dotenv_present")
    tracked=git_identity(args.expected_sha)
    target=args.record.resolve()
    require(not target.is_relative_to(ROOT) and not target.exists() and target.parent.is_dir(),"new_external_directory_required")
    print("API-only fictional founder proof. No Browser UI, no real founder data, no speech, no orders, no finance writes.")
    print("Pinned model:",MODEL,"; at most",CAP,"real attempts. No retry/model switch. Check account quota/spend cap first.")
    confirm("APPROVE SYNTHETIC EGRESS AND QUOTA")
    target.mkdir(mode=0o700)
    report={"source_commit":args.expected_sha,"scope":"private_api_only_fictional_owner","requested_model":MODEL,
            "max_attempts":CAP,"attempts_dispatched":0,"turns":[],"proof_complete":False,"cleanup_confirmed":False,
            "consent_withdrawn":False,"session_closed":False,"journey_checks_passed":False}
    logging.disable(logging.CRITICAL)
    cwd=Path.cwd()
    db=None
    try:
        with tempfile.TemporaryDirectory(prefix="sahayak-normal-owner-proof-") as tmp:
            private=Path(tmp).resolve(strict=True)
            sys.path.insert(0,str(ROOT/"backend"))
            from scripts.demo_founder import stage
            stage(ROOT,private)
            require(all(p.relative_to(private).as_posix() in tracked for p in private.rglob("*") if p.is_file()),"untracked_staged_source")
            # Remove checkout modules and import guards only from staged tree.
            sys.path.remove(str(ROOT/"backend"))
            for key in [k for k in sys.modules if k=="scripts" or k.startswith("scripts.")]:
                sys.modules.pop(key,None)
            sys.path.insert(0,str(private/"backend"))
            from scripts import prove_synthetic_gemini as runner
            env=runner.isolated_env();db=runner.DisposableDatabase(env)
            try:
                barrier=private/"revocations";barrier.touch(mode=0o600)
                owned=db.create(barrier);db.assert_owned(owned)
                # Normal owner routes require the live normal-data flag and
                # permitted review-save/transition. Here they're confined to
                # ClosedIngress, no listener and only fixed synthetic inputs.
                settings={**owned,"FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA":"true","EMERGENCY_STOP_WRITES":"false",
                          "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE":str(CAP),"FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR":str(CAP)}
                # Existing audited hidden getpass guard. No key_source or CLI/environment key.
                runner.install_environment(settings,live=True)
                asyncio.run(run_private(runner,db,owned,report))
            finally:
                created=db.container
                db.clean()
                report["cleanup_confirmed"]=bool(created and db.container is None and db.docker("ps","-a","--filter","id="+created,"--format","{{.ID}}")=="")
    except (Exception,KeyboardInterrupt) as exc:
        report["hold_code"]=str(exc) if isinstance(exc,Held) and re.fullmatch(r"[a-z_]+",str(exc)) else "local_or_provider_hold"
        raise Held(report["hold_code"]) from None
    finally:
        os.chdir(cwd)
        report["complete"]=report["proof_complete"] and report["cleanup_confirmed"]
        report["finished_utc"]=datetime.now(UTC).isoformat()
        with (target/"report.json").open("x",encoding="utf-8") as out:
            json.dump(report,out,indent=2,ensure_ascii=False,allow_nan=False)
        print("External receipt written; complete:",report["complete"],flush=True)


if __name__=="__main__":
    try:
        main()
    except (Exception,KeyboardInterrupt) as exc:
        code=str(exc) if isinstance(exc,Held) and re.fullmatch(r"[a-z_]+",str(exc)) else "local_hold"
        print("HELD ("+code+"). No automatic retry or success claim.",file=sys.stderr)
        raise SystemExit(1) from None
