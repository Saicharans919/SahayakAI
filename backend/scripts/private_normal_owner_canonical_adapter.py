"""Actual canonical ASGI adapter for the private serial owner relay candidate.

No listener, no key reading, no process launch. This is not a standalone
operator entry; caller must first provision reviewed private disposable DB,
stage exact source, check runtime flags and hidden-key/TTY/quota gates.
"""
from __future__ import annotations

import re
import os
import sys
from http.cookies import SimpleCookie

from scripts.prove_cloud_kitchen_owner import BASE, MODEL, CAP, FINANCIAL, require, safe_text, require_blueprint_cash, confirm
from scripts.private_normal_owner_relay_policy import ORIGIN, RelayState, exact

class _PrivateActualAuthority:
    """One-use operator acknowledgement created only in the private TTY."""
    def __init__(self):
        require(sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty()
                and not any(os.environ.get(k) for k in ("GITHUB_ACTIONS","RENDER","RENDER_SERVICE_ID")),
                "owner_actual_private_tty")
        from app.core.config import get_settings
        cfg=get_settings()
        require(cfg.app_env=="test" and cfg.founder_planner_enabled and cfg.founder_planner_live_model_enabled
                and cfg.founder_planner_allow_real_founder_data and cfg.founder_planner_pinned_model==MODEL
                and bool(cfg.gemini_api_key) and not cfg.openai_api_key and not cfg.sarvam_api_key
                and not cfg.bhashini_api_key and cfg.founder_planner_max_attempts_per_case==CAP
                and cfg.founder_planner_max_attempts_per_owner_hour==CAP,
                "owner_actual_runtime_authority")
        confirm("OPEN PRIVATE SYNTHETIC BROWSER")
        self.used=False

    def consume(self):
        require(not self.used and sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty(),
                "owner_actual_authority_consumed")
        self.used=True


class CanonicalOwnerAdapter:
    def __init__(self, client, admin, owner, state:RelayState, report, *, mode, actual_authority=None):
        if mode=="actual":
            require(type(actual_authority) is _PrivateActualAuthority,"owner_actual_authority_required")
            actual_authority.consume()
        else:
            require(actual_authority is None,"owner_offline_authority")
        import httpx
        require(isinstance(client,httpx.AsyncClient) and isinstance(client._transport,httpx.ASGITransport)
                and str(client.base_url).rstrip("/")==ORIGIN and mode in {"actual","mock","provider-off"},
                "owner_adapter_transport")
        self.client=client
        self.admin=admin
        self.owner=str(owner)
        self.state=state
        self.report=report
        self.mode=mode

    def cookies(self):
        out={}
        for name in ("sahayak_session","sahayak_csrf"):
            v=self.client.cookies.get(name)
            if v:
                out[name]=v
        return out

    async def invariant(self):
        from sqlalchemy import text
        async with self.admin.connect() as conn:
            for table in FINANCIAL:
                count=(await conn.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one()
                require(count==0,"owner_adapter_financial_write")
            founders=(await conn.execute(text('SELECT id FROM public.founders'))).scalars().all()
            require([str(x) for x in founders]==[self.owner],"owner_adapter_founder_identity")
            count=(await conn.execute(text('SELECT count(*) FROM public.venture_cases'))).scalar_one()
            revisions=(await conn.execute(text('SELECT count(*) FROM public.venture_case_revisions'))).scalar_one()
            require(count in (0,1) and revisions in (0,1,2),"owner_adapter_durable_counts")
            if count:
                venture=(await conn.execute(text('SELECT founder_id,venture_id,case_revision FROM public.venture_cases'))).one()
                require(str(venture[0])==self.owner and (self.state.venture is None or str(venture[1])==self.state.venture)
                        and venture[2]==revisions,"owner_adapter_durable_identity")
            self.report["db_counts"]={"venture_cases":count,"venture_case_revisions":revisions,
                                       "financial_records":0}
            return count,revisions

    async def internal(self,method,path,body=None,*,csrf=False,status=200,allow_empty=False,must_private=True):
        from app.services.gateways.interfaces import strict_founder_json
        h={"Origin":ORIGIN,"X-Sahayak-Audience":"adult"}
        if csrf:
            token=self.cookies().get("sahayak_csrf")
            require(bool(token),"owner_adapter_csrf");h["X-CSRF-Token"]=token
        r=await self.client.request(method,path,json=body,headers=h)
        if r.status_code not in ((status,) if isinstance(status,int) else status):
            category=path.rsplit("/",1)[-1] if path.rsplit("/",1)[-1] in {"session","bootstrap","login","logout","me","status","turn","edit","review-save","resume","transition-to-management","preferences","consents","saved-cases","business-profile","capital-firewall","inventory","orders","udhaar","scenarios","reviewed-basis","quotes","reviewed-plan","order-workspace","venture-cases"} else "bound-read"
            self.report["last_http_hold"]={"category":category,"status":r.status_code}
            require(False,"owner_adapter_internal_hold")
        if must_private: require("no-store" in r.headers.get("cache-control","").lower(),"owner_adapter_no_store")
        if allow_empty and not r.content:return {},r
        require(r.headers.get("content-type","").split(";")[0].lower()=="application/json","owner_adapter_content_type")
        data=strict_founder_json(r.content,524288)
        require(type(data) in {dict,list},"owner_adapter_payload")
        return data,r

    async def owner_readback(self):
        result,_=await self.internal("GET","/v1/auth/session")
        require(result.get("founder_id")==self.owner and result.get("auth_mode")=="cookie"
                and set(self.cookies())=={"sahayak_session","sahayak_csrf"},"owner_adapter_owner")
        return result

    def wire(self,r,gate):
        cookies=[]
        if gate=="login":
            for raw in r.headers.get_list("set-cookie"):
                jar=SimpleCookie();jar.load(raw)
                require(len(jar)==1,"owner_adapter_cookie")
                name,m=next(iter(jar.items()))
                require(name in {"sahayak_session","sahayak_csrf"} and not m["domain"] and m["path"]=="/"
                        and m["samesite"].lower()=="lax" and not m["secure"] and
                        bool(m["httponly"])==(name=="sahayak_session") and
                        re.fullmatch(r"[A-Za-z0-9_-]{20,256}",m.value),"owner_adapter_cookie")
                cookies.append({"name":name,"value":m.value,"url":ORIGIN,"httpOnly":name=="sahayak_session",
                                "secure":False,"sameSite":"Lax"})
            require(len(cookies)==2 and {c["name"] for c in cookies}=={"sahayak_session","sahayak_csrf"},"owner_adapter_cookies")
        elif gate!="logout":
            require(not r.headers.get_list("set-cookie"),"owner_adapter_unexpected_cookie")
        return {"status":r.status_code,"headers":{"content-type":r.headers.get("content-type","application/json"),
                "cache-control":"private, no-store"},"body":r.content.decode("utf-8"),"cookies":cookies,"clearCookies":gate=="logout"}

    async def __call__(self,request,body,gate,path):
        from app.services.cofounder.planner.gateway import get_planner_counters
        from app.services.cofounder.planner.store import planner_session_store
        require(self.state.pending==(gate,path,body) and request["url"]==ORIGIN+path
                and self.cookies()==self.state.cookies,"owner_adapter_reserved")
        if gate!="login" and self.state.cookies:
            await self.owner_readback()
        if gate=="turn":
            require(self.mode!="provider-off" and 0<self.state.sent<=CAP,"owner_adapter_egress_hold")
        await self.invariant()
        method=request["method"]
        unauth_probe=gate=="read" and path=="/v1/auth/session" and not self.state.cookies
        missing_optional_firewall=gate=="read" and path=="/v1/context/capital-firewall" and bool(self.state.cookies)
        result,r=await self.internal(method,path,body,csrf=method!="GET" and gate!="login",
             status=(401,) if unauth_probe else (200,404) if missing_optional_firewall else (200,204) if gate=="logout" else 201 if gate in {"grant","withdraw"} else 200,
             allow_empty=gate=="logout",
             must_private=not unauth_probe and (gate in {"turn","edit","save","resume","transition","login","logout"} or path.startswith(BASE)))
        detail=None
        if gate=="login":
            await self.owner_readback()
        if gate=="turn":
            require(type(result) is dict and result.get("locale")==body["locale"] and
                    result.get("version")=="founder-planner-ui-v1","owner_adapter_turn")
            ref=result.get("case_ref",{})
            require(type(ref.get("case_id")) is str and re.fullmatch(r"[A-Za-z0-9._:-]{1,120}",ref["case_id"]),"owner_adapter_ref")
            detail,_=await self.internal("GET",BASE+"/cases/"+ref["case_id"])
            require(exact(detail.get("case_ref"),ref) and detail["latest_turn"]["turn_id"]==result["turn_id"]
                    and detail["telemetry"],"owner_adapter_detail")
            tel=detail["telemetry"][-1]
            c=get_planner_counters()
            expected="live_gemini" if self.mode=="actual" else "mock_injected"
            require(tel["turn_id"]==result["turn_id"] and tel["execution_mode"]==expected
                    and tel["attempts"]==1 and tel["validation_passed"] is True
                    and tel["repair_attempted"] is False and tel["finish_reason"]=="STOP"
                    and c["failed_calls"]==0,"owner_adapter_attestation")
            if self.mode=="actual":
                require(tel["requested_model_id"]==tel["actual_model_id"]==MODEL
                       and c["real_calls"]==self.state.sent and c["mock_calls"]==0,"owner_adapter_live_counter")
            else:
                require(c["real_calls"]==0 and c["mock_calls"]==self.state.sent,"owner_adapter_mock_counter")
            inter=result["interaction"]
            observed={"turn_id":result["turn_id"],"locale":result["locale"],"kind":inter["kind"],
                      "reply":safe_text(result["reply"]),"unknowns":[safe_text(x) for x in result["unknowns"]],
                      "execution_mode":expected,"requested_model":tel["requested_model_id"],
                      "actual_model":tel["actual_model_id"],"finish_reason":tel["finish_reason"],
                      "attempts":tel["attempts"],"validation_passed":tel["validation_passed"],
                      "repair_attempted":tel["repair_attempted"],"case_revision":ref["revision"],
                      "input_tokens":tel["input_tokens"],"output_tokens":tel["output_tokens"],"latency_ms":tel["latency_ms"],
                      "provider_counters":c,"operator_witnessed":False}
            if inter["kind"]=="question":
                observed["question"]=safe_text(inter["text"])
            elif inter["kind"]=="options":
                observed["options"]=[{"title":safe_text(x["title"]),"reason":safe_text(x["reason"]),
                                      "unknowns":[safe_text(u) for u in x["unknowns"]]} for x in inter["options"]]
            elif inter["kind"]=="task":
                observed["task"]={"title":safe_text(inter["task"]["title"]),"reason":safe_text(inter["task"]["reason"]),
                                  "status":inter["task"]["status"],"unknowns":[safe_text(u) for u in inter["task"]["unknowns"]]}
            self.report.setdefault("admitted_turns",[]).append(observed)
        elif gate=="edit":
            require_blueprint_cash(result)
            facts={f["field"]:f for f in result["founder_statements"] if f["status"]=="current"
                   and f["provenance"]=="founder_confirmed_edit"}
            require(exact(facts["available_capital"]["paise_value"],500000)
                    and exact(facts["household_reserve"]["paise_value"],300000)
                    and facts["cash_pool"]["value"]=="includes_household","owner_adapter_shared_cash")
        elif gate=="resume":
            require_blueprint_cash(result["case_detail"])
        elif gate=="logout":
            require(not self.cookies(),"owner_adapter_logout")
            planner_session_store.clear()
        await self.invariant()
        return {"strict_verified":True,"result":result,"wire":self.wire(r,gate),"detail":detail,
                "owner":self.owner,"cookies":self.cookies()}

    async def close(self):
        """Private best-effort closure and no provider dispatch on all HOLD paths."""
        self.report["consent_withdrawn"]=False
        self.report["session_closed"]=False
        if self.cookies().get("sahayak_session"):
            try:
                data,_=await self.internal("POST","/v1/consents",{"purpose":"founder_planner_egress",
                         "policy_version":"2025-11-13","action":"withdraw"},csrf=True,status=201,must_private=False)
                self.report["consent_withdrawn"]=data.get("status")=="withdrawn"
            except Exception: pass
            try:
                await self.internal("POST","/v1/auth/logout",csrf=True,status=(200,204),allow_empty=True)
                self.report["session_closed"]=not self.cookies()
            except Exception: pass
