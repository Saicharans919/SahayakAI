"""Actual legacy default app regression, synthetic Kurnool tea-stall reproduction.

CI disposable single-owner PG, real cookie/auth/RLS/SSE/DB. Inject only
orchestrator.get_llm_gateway structured response seam. No real model, no
HTTP/UI responses mocked, no authority/validator bypass.
"""
from __future__ import annotations
import asyncio
import json
import logging
import os
import re
import secrets
import socket
import tempfile
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4
from decimal import Decimal
from sqlalchemy import text
from sqlalchemy.engine import make_url

ROOT=Path(__file__).resolve().parents[3]
DIST=ROOT/"frontend/node_modules/.planner-proof/legacy-kurnool/dist"
DATABASE="sahayakai_legacy_kurnool_ci"
PORT=55432
PHONE="9800000001"
MASTER=os.environ.get("SAHAYAK_LEGACY_VARIANT")=="master"
PHASE_A=os.environ.get("SAHAYAK_LEGACY_VARIANT")=="phaseA"
START="నేను కర్నూలులో టీ స్టాల్ పెట్టాలనుకుంటున్నాను. నా దగ్గర మొత్తం ₹5000 ఉన్నాయి. ఎలా మొదలుపెట్టాలి?" if MASTER else "కర్నూలులో చిన్న టీ బండి పెట్టాలనుకుంటున్నాను. నా దగ్గర ₹5000 ఉన్నాయి. ఎలా మొదలు పెట్టాలి?"
FOLLOW="రోజుకు 80 కప్పుల టీ, ఒక కప్పు ₹10కి అమ్మితే, ఒక కప్పు ఖర్చు ₹4 అయితే రోజుకు ఎంత లాభం వస్తుంది?" if MASTER else "ఉదయం టీ అమ్మడానికి ఎక్కడ మొదలు పెట్టాలి? ముందుగా ఏ ఖర్చులు చూడాలి?"
OFFICE="కర్నూలు పిన్ 518001 లో నా టీ స్టాల్ కోసం ప్రభుత్వ పథకాలు, FSSAI మరియు దగ్గర్లో ఉన్న ఆఫీసు చెప్పండి" if MASTER else "కర్నూలు 518001 దగ్గర DIC ఆఫీస్ ఎక్కడ ఉంది?"
DIRECT_OFFICE="పిన్ 518001 దగ్గర్లో ఆఫీసు వెతకండి"
SALE="ఈరోజు టీ అమ్మి ₹700 వచ్చాయి" if MASTER else "ఇవాళ టీ అమ్మకాలు 700 రూపాయలు"
EXPENSE="ఈరోజు పాలు, టీ పొడి, చక్కెర కోసం ₹300 ఖర్చు చేశాను" if MASTER else "ఈరోజు పాలు 300, టీ పొడి 150 ఖర్చు అయ్యింది"
PRACTICAL="ఉదయం టీ తాగే కస్టమర్లను ఏ రుచి ఇష్టమో అడగండి."
LABEL="కర్నూలు టీ స్టాల్" if MASTER else "కర్నూలు టీ బండి"
INPUTS={START,FOLLOW,OFFICE,SALE,EXPENSE}|({DIRECT_OFFICE} if MASTER else set())
HOURS=6 if MASTER else 4
MONEY_EXPECTED={("sale",Decimal(700)),("expense",Decimal(300))}|(set() if MASTER else {("expense",Decimal(150))})
STAGE="configuration"

def require(ok,code):
    if not ok:raise RuntimeError(code)

def target():
    require(os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("SAHAYAK_RUN_LEGACY_KURNOOL_CI")=="1"
            and os.environ.get("GITHUB_REF_NAME","").startswith("qa/jan2-legacy-kurnool-ci-"),"ci_only")
    for k,role in (("DATABASE_URL","sahayak_app"),("DATABASE_ADMIN_URL","postgres")):
        u=make_url(os.environ[k])
        require(u.drivername=="postgresql+asyncpg" and u.host=="127.0.0.1" and u.port==PORT and
                u.username==role and u.database==DATABASE and not u.query,"db_target")
    require(not any(os.environ.get(k) for k in ("GEMINI_API_KEY","OPENAI_API_KEY","SARVAM_API_KEY","BHASHINI_API_KEY")),"no_provider_keys")

def block_external():
    connect,connect_ex,getaddrinfo,sendto=socket.socket.connect,socket.socket.connect_ex,socket.getaddrinfo,socket.socket.sendto
    def allowed(address):
        if isinstance(address,tuple) and (address[0]!="127.0.0.1" or address[1]!=PORT):
            raise OSError("non-fixture socket denied")
    def con(sock,address):allowed(address);return connect(sock,address)
    def cone(sock,address):allowed(address);return connect_ex(sock,address)
    def dns(host,port,*args,**kwargs):
        if host not in ("127.0.0.1",None) or port!=PORT:raise OSError("non-fixture DNS denied")
        return getaddrinfo(host,port,*args,**kwargs)
    def snd(sock,data,*args):
        if args:allowed(args[-1])
        return sendto(sock,data,*args)
    socket.socket.connect=con;socket.socket.connect_ex=cone;socket.getaddrinfo=dns;socket.socket.sendto=snd

class ExactStructuredFixture:
    def __init__(self):self.calls=[]
    async def generate_structured(self,**kwargs):
        require(kwargs.get("schema_name")=="CoFounderTurn" and kwargs["user_input"] in INPUTS,"fixture_exact_model_input")
        message=kwargs["user_input"]
        require(self.calls.count(message)==0 and len(self.calls)<len(INPUTS),"fixture_model_call_cap")
        self.calls.append(message)
        prompt=kwargs["system_prompt"]
        require("Locked language: te" in prompt and "Andhra Pradesh" in prompt,"fixture_context")
        aliases={
            START:{"intent":"explore_business","workflow_stage":"S1_IDEA_SETUP","assistant_reply":PRACTICAL,
                "proposal_title":"కర్నూలు టీ బండి ప్రారంభం","proposal_summary":"ముందు కొనేవారిని అడగండి.",
                "business_options":[{"title":LABEL,"business_category":"food","unit_label":"కప్పు",
                    "why_it_fits":"ఇంట్లో ఉన్న పాత్రలతో తక్కువ ఖర్చులో మొదలు పెట్టవచ్చు.",
                    "startup_cost_inr":"1500","suggested_price_inr":"10","suggested_unit_cost_inr":"5","suggested_daily_units":15,
                    "first_three_steps":["కస్టమర్లను అడగండి.","చిన్న పరిమాణంలో తయారు చేయండి.","అమ్మే ముందు అనుమతులు తెలుసుకోండి."]}]},
            FOLLOW:{"intent":"business_playbook_guide","workflow_stage":"S3_GET_CUSTOMERS","assistant_reply":"దగ్గరలోని దుకాణాల వారిని ఉదయం టీ కావాలా అని అడగండి. ఖచ్చితమైన ఖర్చు తెలుసుకోవడానికి స్థానిక ధరలు అడగండి.","proposal_title":"టీ కొనేవారిని తెలుసుకోండి","proposal_summary":"ధరలు అడిగి నిర్ణయించండి.","customer_acquisition_steps":["దగ్గరలోని దుకాణాల వారితో మాట్లాడండి.","ఉదయం ఎంత టీ కావాలో అడగండి.","ముందుగా చిన్న ప్రయత్నం చేయండి."],"marketing_script":"ఉదయం టీ కావాలా అని చెప్పండి."},
            OFFICE:{"intent":"locate_office","workflow_stage":"S4_PAPERWORK_OFFICE","pincode":"518001","assistant_reply":"అధికారిక కార్యాలయంలో అడగండి.","proposal_title":"కార్యాలయ వివరాలు","proposal_summary":"చిరునామా నిర్ధారించండి."},
            SALE:{"intent":"record_money","workflow_stage":"S5_DAILY_RUN","assistant_reply":"అమ్మకాల నమోదు ముందు వివరాలు చూసుకోండి.","proposal_title":"టీ అమ్మకాలు","proposal_summary":"మీరు చెప్పిన అమ్మకాలు.","money_drafts":[{"action_type":"sale","amount_inr":"999","item":"టీ"}]},
            EXPENSE:{"intent":"record_money","workflow_stage":"S5_DAILY_RUN","assistant_reply":"రెండు ఖర్చులను వేరుగా చూసుకోండి.","proposal_title":"టీకి సరుకు ఖర్చులు","proposal_summary":"మీరు చెప్పిన ఖర్చులు.","money_drafts":[{"action_type":"expense","amount_inr":"450","item":"సరుకు"}]},
        }
        if MASTER:
            aliases[FOLLOW]={
                "intent":"plan_profit","workflow_stage":"S2_PRICING_FEES","assistant_reply":"మీరు చెప్పిన ధర, ఖర్చు, కప్పుల సంఖ్యతో లెక్క చూడండి.",
                "proposal_title":"టీ ధరల లెక్క","proposal_summary":"ముందు ఖర్చులు తెలుసుకోండి.",
                # Deliberately contradictory model proposal: exact original user
                # 80/10/4 and reviewed hours, not these values, must govern.
                "profit_inputs":{"scenario_name":"టీ అంచనా","business_category":"food","unit_label":"కప్పు","selling_price_per_unit_inr":"99","unit_cost_inr":"1","units_per_day":22,"founder_hours_per_day":"1","fixed_daily_overhead_inr":"0"}}
            aliases[OFFICE]={"intent":"check_schemes","workflow_stage":"S4_PAPERWORK_OFFICE",
                "assistant_reply":"వర్తించే వాటిని అధికారిక కార్యాలయంలో నిర్ధారించండి.","proposal_title":"పథకాలు మరియు కార్యాలయం","proposal_summary":"ముందుగా అధికారికంగా తెలుసుకోండి.","scheme_category":"food","pincode":"518001"}
            aliases[DIRECT_OFFICE]={"intent":"locate_office","workflow_stage":"S4_PAPERWORK_OFFICE",
                "pincode":"518001","assistant_reply":"అధికారిక కార్యాలయంలో అడగండి.","proposal_title":"కార్యాలయ వివరాలు","proposal_summary":"చిరునామా నిర్ధారించండి."}
            # Do not accept provider-invented split of one explicit total.
            aliases[EXPENSE]={"intent":"record_money","assistant_reply":"మీరు చెప్పిన ఖర్చు వివరాలు చూసుకోండి.","proposal_title":"సరుకు ఖర్చు","proposal_summary":"ముందు మొత్తం చూడండి.",
                "money_drafts":[{"action_type":"expense","amount_inr":"100","item":name} for name in ("పాలు","టీ పొడి","చక్కెర")]}
        return SimpleNamespace(structured_payload=aliases[message],model_version="fixture-structured-kurnool-v1")

class Ingress:
    """Only actual normal-owner requests and fixed synthetic test writes."""
    def __init__(self,app,baseline):
        self.app=app;self.baseline=baseline;self.denied=0;self.streams=[];self.applies=[];self.previews=0
    async def __call__(self,scope,receive,send):
        if scope["type"]!="http":return await self.app(scope,receive,send)
        from starlette.responses import Response
        path=scope["path"];method=scope["method"]
        reads={"/v1/config/bootstrap","/v1/auth/session","/v1/auth/me","/v1/context/business-profile","/v1/context/capital-firewall",
            "/v1/consents","/v1/context/business-profile/reviewed-basis","/v1/venture-cases","/v1/ops/orders","/v1/ops/inventory","/v1/ops/udhaar",
            "/v1/finance/scenarios","/v1/ops/daily-actions","/v1/compiler/transactions","/v1/ops/transactions","/v1/finance/transactions"}
        dynamic=bool(re.fullmatch(r"/v1/venture-cases/[a-f0-9-]{36}(?:/(?:quotes|reviewed-plan|order-workspace))?",path))
        static=path=="/" or (not path.startswith("/v1/") and (DIST/path.lstrip("/")).resolve().is_relative_to(DIST.resolve()) and (DIST/path.lstrip("/")).is_file())
        posts={"/v1/auth/login","/v1/auth/logout","/v1/cofounder/stream","/v1/cofounder/apply","/v1/compiler/preview"}
        allowed=method=="GET" and (path in reads or dynamic or static) or method=="POST" and path in posts or method=="PATCH" and path=="/v1/auth/preferences"
        if not allowed:
            self.denied+=1;cat=path.split("/")[2] if path.startswith("/v1/") else "static"
            leaf=path.rsplit("/",1)[-1]
            print("Closed legacy ingress category",cat,"leaf",leaf if leaf in {"daily-actions","ledger","transactions","status","business-profile","capital-firewall","orders","inventory","udhaar","scenarios","session","me"} else "other","method",method,flush=True)
            return await Response(status_code=403)(scope,receive,send)
        if method=="POST" and path in {"/v1/cofounder/stream","/v1/cofounder/apply","/v1/compiler/preview"}:
            buf=bytearray()
            while True:
                row=await receive()
                if row["type"]!="http.request":return await Response(status_code=400)(scope,receive,send)
                buf.extend(row.get("body",b""))
                if len(buf)>48000:return await Response(status_code=413)(scope,receive,send)
                if not row.get("more_body"):break
            try:
                body=json.loads(buf)
                if path.endswith("/stream"):
                    require(body.get("message") in INPUTS and body["language_code"] in {"te","te-IN"} and
                            not body.get("hide_amounts") and len(self.streams)<len(INPUTS),"stream_scope")
                    self.streams.append(body)
                elif self.baseline:require(False,"baseline_no_writes")
                elif path.endswith("/apply"):
                    k=body.get("apply_type")
                    if k=="business_setup":
                        b=body["business_setup"];require(len(self.applies)==0 and Decimal(b["total_savings_inr"])==5000 and
                             Decimal(b["household_reserve_inr"])==2000 and b["offering_name"]==LABEL and not body.get("practice_mode"),"setup_scope")
                    elif k=="money_entry":
                        b=body["money_entry"];require(len(self.applies)<1+len(MONEY_EXPECTED) and
                            (b["action_type"],Decimal(b["amount_inr"])) in MONEY_EXPECTED
                            and not body.get("practice_mode"),"money_scope")
                    else:require(False,"apply_scope")
                    self.applies.append(body)
                else:
                    require(self.previews<len(MONEY_EXPECTED) and (body["action_type"],Decimal(body["amount_inr"])) in MONEY_EXPECTED,"preview_scope")
                    self.previews+=1
            except (KeyError,TypeError,ValueError,RuntimeError,ArithmeticError):
                self.denied+=1;return await Response(status_code=403)(scope,receive,send)
            delivered=False
            async def replay():
                nonlocal delivered
                if not delivered:
                    delivered=True;return {"type":"http.request","body":bytes(buf),"more_body":False}
                return await receive()
            return await self.app(scope,replay,send)
        return await self.app(scope,receive,send)

async def run():
    global STAGE
    target();logging.disable(logging.CRITICAL)
    baseline=os.environ.get("SAHAYAK_LEGACY_EXPECT")=="baseline" or PHASE_A
    require(os.environ.get("SAHAYAK_LEGACY_EXPECT") in {"baseline","fixed"},"explicit_expectation")
    require((DIST/"index.html").is_file(),"actual_build_missing")
    import uvicorn
    from sqlalchemy.ext.asyncio import create_async_engine
    from starlette.staticfiles import StaticFiles
    with tempfile.TemporaryDirectory(prefix="sahayak-legacy-kurnool-ci-") as tmp:
        private=Path(tmp);barrier=private/"revocations";barrier.touch(mode=0o600)
        listener=socket.socket(socket.AF_INET,socket.SOCK_STREAM);listener.bind(("127.0.0.1",0));listener.listen()
        origin=f"http://127.0.0.1:{listener.getsockname()[1]}"
        os.environ.update(APP_ENV="test",JWT_SECRET_KEY=secrets.token_urlsafe(48),CORS_ORIGINS=origin,
            REQUIRE_COOKIE_SESSION_AUTH="true",REQUIRE_EXPLICIT_AUDIENCE_GATE="true",
            REVOCATION_BARRIER_REQUIRED="true",REVOCATION_BARRIER_PATH=str(barrier),
            FOUNDER_PLANNER_ENABLED="false",FOUNDER_PLANNER_LIVE_MODEL_ENABLED="false",FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA="false",
            EMERGENCY_STOP_EGRESS="false",EMERGENCY_STOP_WRITES="false",
            ASR_MODEL="mock",TTS_MODEL="mock",LLM_MODEL="mock",VLM_MODEL="mock",EMBEDDING_MODEL="mock",
            ASR_PROVIDER="mock",TTS_PROVIDER="mock",LLM_PROVIDER="mock",VLM_PROVIDER="mock",
            OPENAI_API_KEY="",GEMINI_API_KEY="",SARVAM_API_KEY="",BHASHINI_API_KEY="",
            ARENA_ALLOW_HEADER_OVERRIDE="false",RUN_LIVE_GEMINI_TESTS="0")
        block_external()
        from app.core.config import get_settings
        from app.core.database import dispose_engine
        from app.core.security import hash_phone,hash_secret
        from app.main import create_app
        from app.services.cofounder import orchestrator
        cfg=get_settings();require(cfg.app_env=="test" and not cfg.gemini_api_key and not cfg.founder_planner_live_model_enabled,"fixture_flags")
        admin=create_async_engine(cfg.database_admin_url);runtime=create_async_engine(cfg.database_url)
        owner=uuid4();password=secrets.token_urlsafe(24);child=None;server=None;task=None
        fixture=ExactStructuredFixture()
        original=orchestrator.get_llm_gateway
        def gateway(*,model_override):
            require(model_override=="mock","fixture_model_selection")
            return fixture
        orchestrator.get_llm_gateway=gateway
        try:
            STAGE="fresh DB / RLS"
            async with runtime.connect() as con:
                require((await con.execute(text("SELECT current_database(),current_user,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user"))).one()==(DATABASE,"sahayak_app",False,False),"runtime_identity")
            async with admin.begin() as con:
                require((await con.execute(text("SELECT current_database(),current_user"))).one()==(DATABASE,"postgres"),"admin_identity")
                for table in ("founders","founder_context","transactions","auth_sessions","consents"):
                    require((await con.execute(text(f"SELECT count(*) FROM public.{table}"))).scalar_one()==0,"fresh_db")
                await con.execute(text("""INSERT INTO founders (id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,practice_mode_enabled,pin_failed_attempts,inactivity_timeout_sec,created_at)
                    VALUES (:id,:phone,'Synthetic Kurnool tea stall','te',:pw,1,false,0,300,now())"""),
                    {"id":owner,"phone":hash_phone(PHONE),"pw":hash_secret(password)})
                await con.execute(text("""INSERT INTO consents(id,founder_id,purpose,policy_version,status,granted_at,created_at)
                    VALUES (:id,:fid,'adult_audience_attested','2025-11-13','granted',now(),now())"""),{"id":uuid4(),"fid":owner})
            STAGE="legacy default actual server"
            app=create_app();app.mount("/",StaticFiles(directory=DIST,html=True),name="legacy-actual")
            ingress=Ingress(app,baseline)
            server=uvicorn.Server(uvicorn.Config(ingress,lifespan="on",access_log=False,log_level="critical"))
            task=asyncio.create_task(server.serve(sockets=[listener]))
            async with asyncio.timeout(15):
                while not server.started:await asyncio.sleep(.05)
            p=private/"handshake.json";p.write_text(json.dumps({"origin":origin,"owner":str(owner),"phone":PHONE,"password":password,
                "expected":"baseline" if baseline else "fixed","start":START,"follow":FOLLOW,"office":OFFICE,"sale":SALE,"expense":EXPENSE,
                "practical":PRACTICAL,"label":LABEL,"master":MASTER,"phaseA":PHASE_A,"directOffice":DIRECT_OFFICE,"hours":HOURS},ensure_ascii=False),encoding="utf-8");p.chmod(0o600)
            env={k:os.environ[k] for k in ("PATH","HOME","TMPDIR","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH","CI") if k in os.environ}
            env.update(SAHAYAK_RUN_LEGACY_KURNOOL_CI="1",SAHAYAK_LEGACY_HANDSHAKE=str(p))
            STAGE="actual legacy browser"
            child=await asyncio.create_subprocess_exec("node","e2e/legacy-kurnool-ci.cjs",cwd=ROOT/"frontend",env=env)
            browser_exit=await asyncio.wait_for(child.wait(),180)
            STAGE="direct SQL witness"
            async with admin.connect() as con:
                facts=(await con.execute(text("SELECT fact_key,fact_value,status,provenance FROM founder_context WHERE founder_id=:fid AND superseded_by IS NULL"),{"fid":owner})).all()
                rows=(await con.execute(text("SELECT txn_type,amount,committed_status,operation_id,note FROM transactions WHERE founder_id=:fid"),{"fid":owner})).all()
                f={row[0]:row[1] for row in facts if row[2]=="confirmed"}
                cap=f.get("capital_firewall",{})
                profile=f.get("business_profile",{})
                try:
                    cap_match=Decimal(cap.get("total_savings_inr","-1"))==5000 and Decimal(cap.get("household_reserve_inr","-1"))==2000 and Decimal(cap.get("business_limit_inr","-1"))==3000
                except (ArithmeticError,TypeError,ValueError):cap_match=False
                profile_match=profile.get("offering_name")==LABEL and profile.get("business_category")=="food" and (not MASTER or Decimal(profile.get("daily_hours","-1"))==6)
                money_match=sorted((r[0],r[1],r[2]) for r in rows)==sorted((kind,amount,"committed") for kind,amount in MONEY_EXPECTED) and len({r[3] for r in rows})==len(MONEY_EXPECTED)
                if MASTER:
                    named_match=any(r[0]=="expense" and r[1]==Decimal(300) and all(name in (r[4] or "") for name in ("పాలు","టీ పొడి","చక్కెర")) for r in rows)
                else:
                    named_match=any(r[0]=="expense" and r[1]==Decimal(300) and "పాలు" in (r[4] or "") and "టీ పొడి" not in (r[4] or "") for r in rows) and any(r[0]=="expense" and r[1]==Decimal(150) and "టీ పొడి" in (r[4] or "") and "పాలు" not in (r[4] or "") for r in rows)
                if MASTER:
                    ventures=(await con.execute(text("SELECT label,case_revision FROM venture_cases WHERE founder_id=:fid"),{"fid":owner})).all()
                    durable_match=ventures==[(LABEL,1)]
                    no_profit_saved=(await con.execute(text("SELECT count(*) FROM financial_scenarios WHERE founder_id=:fid"),{"fid":owner})).scalar_one()==0
                else: durable_match=no_profit_saved=True
                print("Closed SQL actual witness",json.dumps({"browser_exit":browser_exit,"confirmed_cash_match":cap_match,"business_profile_match":profile_match,"exact_money_rows":money_match,"distinct_expense_notes":named_match,"durable_master_case":durable_match,"no_unconfirmed_profit_saved":no_profit_saved,"rows":len(rows),"apply_count":len(ingress.applies),"stream_count":len(ingress.streams),"fixture_model_calls":len(fixture.calls),"real_model_calls":0}),flush=True)
                # Preserve browser failure even when DB writes were independently verified.
                require(browser_exit==0,"browser_hold")
                if baseline:
                    require(not facts and not rows and not ingress.applies,"baseline_no_write")
                    if PHASE_A:require(not ingress.streams and not fixture.calls,"guest_no_model_or_stream")
                else:
                    require(cap_match and profile_match and money_match and named_match and durable_match and no_profit_saved,"db_exact_receipts")
                    require(len(ingress.applies)==1+len(MONEY_EXPECTED) and len(ingress.streams)==len(INPUTS),"actual_request_count")
                print("Legacy Kurnool synthetic "+("baseline observation" if baseline else "regression")+" SQL PASS; fixture model calls="+str(len(fixture.calls))+", real=0, setup="+str(bool(facts))+", transactions="+str(len(rows)),flush=True)
            require(ingress.denied==0,"closed_ingress_denied")
        finally:
            orchestrator.get_llm_gateway=original
            if child and child.returncode is None:child.terminate();await child.wait()
            if server:server.should_exit=True
            if task:await asyncio.wait_for(task,10)
            listener.close()
            await runtime.dispose();await admin.dispose();await dispose_engine()

if __name__=="__main__":
    try:asyncio.run(run())
    except Exception as exc:
        import traceback
        frames=[str(f.lineno) for f in traceback.extract_tb(exc.__traceback__) if Path(f.filename).name=="legacy_kurnool_ci.py"]
        print("Legacy fixture HOLD stage="+STAGE+" safe frames="+",".join(frames[-6:])+" type="+type(exc).__name__,flush=True)
        raise SystemExit(1) from None
