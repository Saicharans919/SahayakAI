"""Fake-only actual text-route and bounded async candidate checks."""
import asyncio
import copy
import json

import httpx
import pytest
from test_reviewed_intent_stream import PATH, SUBJECT, registered
from test_reviewed_intent_stream import body as v1

from app.api.v1 import cofounder as route
from app.core.config import Settings
from app.core.security import create_access_token
from app.schemas.domain import CoFounderTextStreamWithCritiqueV2, ReviewedCritiqueBasisV2
from app.services.cofounder import reviewed_intent_gateway as gw
from app.services.cofounder.reviewed_intent_decision import (
    BUYER,
    PROCESS,
    Fact,
    Report,
    decide_async,
)
from app.services.gateways.interfaces import LLMExtractionResponse


def body(*,friction="founder_reported_current",conversation="yes",observation="yes",lang="en"):
    return {"reviewed_intent":{"version":2,"intent":"critique","friction":friction,
        "buyer_conversation":conversation,"observe_current_process":observation,"mode":"no_spend_only"},
        "language_code":lang,"hide_amounts":False}


class FakeGateway:
    provider_name="synthetic-only"

    def __init__(self,mode="valid"):
        self.mode=mode
        self.calls=[]
        self.saved=None
        self.started=asyncio.Event()
        self.finished=asyncio.Event()
        self.cancelled=False

    async def generate_structured(self,**kwargs):
        self.calls.append(copy.deepcopy(kwargs))
        packet=json.loads(kwargs["user_input"])
        facts={x["role"]:x for x in packet["facts"]}
        checks=[]
        for role,code in (("observation",PROCESS),("conversation",BUYER)):
            if facts[role]["value"]=="yes":
                checks.append(dict(route=code,friction_ref=facts["friction"]["ref"],feasible_ref=facts[role]["ref"]))
        payload=dict(version=1,checks=checks)
        if self.mode=="bad_schema":return self.reply(payload,schema="wrong")
        if self.mode=="bad_prompt":return self.reply(payload,prompt="wrong")
        if self.mode=="bad_model":return self.reply(payload,model="")
        if self.mode=="bool_version":payload["version"]=True
        if self.mode=="float_version":payload["version"]=1.0
        if self.mode=="stale_version":payload["version"]=2
        if self.mode=="unknown_ref":checks[0]["friction_ref"]="f_"+"0"*32
        if self.mode=="wrong_role":checks[0]["feasible_ref"]=facts["friction"]["ref"]
        if self.mode=="wrong_friction":checks[0]["friction_ref"]=facts["conversation"]["ref"]
        if self.mode=="omit":payload["checks"]=checks[:1]
        if self.mode=="duplicate":payload["checks"]=[checks[0],checks[0]]
        if self.mode=="extra":payload["extra"]="PrivateSyntheticMarker"
        if self.mode=="extra_row":checks[0]["reason"]="PrivateSyntheticMarker"
        if self.mode=="invent":checks[0]["route"]="PrivateSyntheticMarker"
        if self.mode=="tuple":payload["checks"]=tuple(checks)
        if self.mode=="empty":payload["checks"]=[]
        if self.mode=="three":payload["checks"]=[checks[0]]*3
        if self.mode=="stale_ref":
            if self.saved is not None:payload=self.saved
            else:self.saved=copy.deepcopy(payload)
        if self.mode=="unsupported":
            payload["checks"]=[dict(route=BUYER,friction_ref=facts["friction"]["ref"],feasible_ref=facts["conversation"]["ref"])]
        if self.mode=="exception":raise ValueError("PrivateSyntheticMarker")
        if self.mode in ("timeout","swallow"):
            self.started.set()
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                self.cancelled=True
                if self.mode=="timeout":raise
            finally:
                self.finished.set()
        return self.reply(payload)

    @staticmethod
    def reply(payload,schema=gw.SCHEMA_NAME,prompt=gw.PROMPT_VERSION,model="synthetic-model"):
        return LLMExtractionResponse(schema_name=schema,prompt_version=prompt,model_version=model,structured_payload=payload)


def app_for(monkeypatch,*,fake=None,enabled=True,stream=True,legacy=False):
    app=registered(monkeypatch,enabled=stream,legacy=legacy)
    monkeypatch.setattr(route,"get_settings",lambda:Settings(_env_file=None,
        cofounder_reviewed_intent_stream_enabled=stream,cofounder_reviewed_intent_gateway_enabled=enabled))
    if fake is not None:
        async def injected():return fake
        app.dependency_overrides[gw.get_reviewed_intent_gateway]=injected
    return app


async def send(app,payload,*,auth=True,legacy=False):
    headers={"Accept":"text/event-stream","X-Sahayak-Audience":"adult"}
    if not legacy:
        headers.update({"X-LLM-Model":"PrivateSyntheticModelHeader",
                        "Accept-Language":"te-IN","X-ASR-Model":"PrivateSyntheticAsrHeader"})
    if auth:headers["Authorization"]="Bearer "+create_access_token(SUBJECT)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://app.invalid") as c:
        return await c.post(PATH,json=payload,headers=headers)


def terminal(res):
    assert res.status_code==200 and res.headers["content-type"].startswith("text/event-stream")
    assert res.headers["cache-control"]=="no-store" and res.text.endswith("\n\n")
    lines,empty=res.text.split("\n\n");assert empty==""
    ident,event,data=lines.splitlines()
    frame=json.loads(data.removeprefix("data: "))
    CoFounderTextStreamWithCritiqueV2.model_validate_json(data.removeprefix("data: "))
    assert frame["version"]==frame["seq"]==1 and event=="event: final_turn"
    assert ident=="id: "+frame["turn_id"]+":1"
    assert "PrivateSynthetic" not in res.text and str(SUBJECT) not in res.text
    return frame["payload"]


def result(res):
    r=terminal(res)["reviewed_intent_result"]
    assert r["intent"]=="critique" and r["version"]==2 and r["evidence"]=="noneAdmitted" and r["action_authorized"] is False
    return r


@pytest.mark.asyncio
@pytest.mark.parametrize("lang",["en","te","hi"])
async def test_enabled_actual_route_complete_set_same_call_exact_minimal_payload(monkeypatch,lang):
    fake=FakeGateway();app=app_for(monkeypatch,fake=fake)
    r=result(await send(app,body(lang=lang)))
    assert r["status"]=="compare_two" and [x["route"] for x in r["options"]]==[PROCESS,BUYER]
    assert len(fake.calls)==1
    call=fake.calls[0];assert set(call)=={"schema_name","system_prompt","user_input","prompt_version","response_schema"}
    assert call["schema_name"]==gw.SCHEMA_NAME and call["prompt_version"]==gw.PROMPT_VERSION
    assert call["system_prompt"]==gw.PROMPT and call["response_schema"]==gw._SCHEMA
    packet=json.loads(call["user_input"]);assert set(packet)=={"version","facts"} and packet["version"]==1
    assert len(packet["facts"])==3 and all(set(x)=={"ref","role","value"} for x in packet["facts"])
    assert [(x["role"],x["value"]) for x in packet["facts"]]==[("friction","founder_reported_current"),("conversation","yes"),("observation","yes")]
    assert len({x["ref"] for x in packet["facts"]})==3 and all(len(x["ref"])==34 and x["ref"].startswith("f_") for x in packet["facts"])
    assert "PrivateSynthetic" not in json.dumps(call) and str(SUBJECT) not in json.dumps(call)
    assert "language" not in call["user_input"] and "owner" not in call["user_input"]
    assert all(x["limitation"] for x in r["options"])


@pytest.mark.asyncio
async def test_default_off_default_none_and_no_legacy_v1_route_invocation(monkeypatch):
    assert Settings(_env_file=None).cofounder_reviewed_intent_gateway_enabled is False
    assert await gw.get_reviewed_intent_gateway() is None
    fake=FakeGateway()
    off=app_for(monkeypatch,fake=fake,enabled=False)
    r=result(await send(off,body()));assert [x["route"] for x in r["options"]]==[BUYER,PROCESS]
    assert not fake.calls
    absent=app_for(monkeypatch);r=result(await send(absent,body()))
    assert r["status"]=="needs_clarification" and r["question"]=="recheck_reviewed_basis"


@pytest.mark.asyncio
async def test_v1_and_real_legacy_cancel_never_invoke_gateway(monkeypatch):
    fake=FakeGateway()
    old=app_for(monkeypatch,fake=fake,legacy=True)
    assert terminal(await send(old,v1("critique","buyer_signal_reported","en")))["reviewed_intent_result"]["version"]==1
    assert terminal(await send(old,{"message":"Don't save","language_code":"en"},auth=False,legacy=True))["turn"]["intent"]=="cancel"
    assert not fake.calls


@pytest.mark.asyncio
@pytest.mark.parametrize("friction,conv,obs",[
    ("unknown","yes","yes"),("hypothesis","yes","yes"),
    ("founder_reported_current","no","unknown"),("founder_reported_current","no","no"),
])
async def test_unresolved_gate_before_async_candidate(monkeypatch,friction,conv,obs):
    fake=FakeGateway();app=app_for(monkeypatch,fake=fake)
    r=result(await send(app,body(friction=friction,conversation=conv,observation=obs)))
    assert r["status"]=="needs_clarification" and not fake.calls and r["question"]!="recheck_reviewed_basis"


@pytest.mark.asyncio
async def test_auth_and_disabled_stream_do_not_reach_model(monkeypatch):
    fake=FakeGateway();app=app_for(monkeypatch,fake=fake,stream=False)
    assert (await send(app,body())).status_code==404
    assert (await send(app,body(),auth=False)).status_code==401
    assert not fake.calls


@pytest.mark.asyncio
@pytest.mark.parametrize("mode",["bad_schema","bad_prompt","bad_model","bool_version","float_version","stale_version","unknown_ref",
    "wrong_role","wrong_friction","omit","duplicate","extra","extra_row","invent","tuple","empty","three","exception"])
async def test_invalid_candidate_one_safe_clarifier_without_fallback(monkeypatch,mode):
    fake=FakeGateway(mode);app=app_for(monkeypatch,fake=fake)
    r=result(await send(app,body()))
    assert r["status"]=="needs_clarification" and r["question"]=="recheck_reviewed_basis"
    assert "options" not in r and "option" not in r and len(fake.calls)==1


@pytest.mark.asyncio
async def test_exact_single_feasible_and_cross_call_refs(monkeypatch):
    fake=FakeGateway();app=app_for(monkeypatch,fake=fake)
    r=result(await send(app,body(conversation="no")))
    assert r["status"]=="observation_only" and r["held_prerequisite"]=="conversation_reported_unavailable"
    fake.mode="unsupported"
    r=result(await send(app,body(conversation="no")))
    assert r["question"]=="recheck_reviewed_basis"
    fake.mode="stale_ref"
    assert result(await send(app,body()))["status"]=="compare_two"
    assert result(await send(app,body()))["question"]=="recheck_reviewed_basis"


@pytest.mark.asyncio
@pytest.mark.parametrize("mode",["timeout","swallow"])
async def test_bounded_timeout_one_call_canonical_hold_even_suppressed(monkeypatch,mode):
    fake=FakeGateway(mode);monkeypatch.setattr(gw,"TIMEOUT_SECONDS",.01)
    app=app_for(monkeypatch,fake=fake)
    before=set(asyncio.all_tasks())
    r=result(await send(app,body()))
    assert r["question"]=="recheck_reviewed_basis" and fake.cancelled and fake.finished.is_set()
    assert len(fake.calls)==1
    await asyncio.sleep(0)
    assert set(asyncio.all_tasks())<=before


@pytest.mark.asyncio
@pytest.mark.parametrize("mode",["timeout","swallow"])
async def test_actual_disconnect_cancels_and_no_publication_no_retained_task(monkeypatch,mode):
    fake=FakeGateway(mode);app=app_for(monkeypatch,fake=fake)
    data=json.dumps(body()).encode();sent=[];received=False
    async def receive():
        nonlocal received
        if not received:
            received=True;return {"type":"http.request","body":data,"more_body":False}
        await fake.started.wait()
        return {"type":"http.disconnect"}
    async def publish(event):sent.append(event)
    scope={"type":"http","asgi":{"version":"3.0","spec_version":"2.4"},"http_version":"1.1",
           "method":"POST","path":PATH,"raw_path":PATH.encode(),"root_path":"","query_string":b"",
           "scheme":"http","server":("app.invalid",80),"client":("test.invalid",1),
           "headers":[(b"content-type",b"application/json"),
                      (b"x-sahayak-audience",b"adult"),
                      (b"authorization",("Bearer "+create_access_token(SUBJECT)).encode())]}
    before=set(asyncio.all_tasks())
    await asyncio.wait_for(app(scope,receive,publish),timeout=1)
    assert fake.cancelled and fake.finished.is_set() and len(fake.calls)==1
    assert any(e["type"]=="http.response.start" and e["status"]==200 for e in sent)
    assert not any(e.get("body") for e in sent)
    await asyncio.sleep(0)
    assert set(asyncio.all_tasks())<=before


@pytest.mark.asyncio
async def test_direct_malformed_report_never_transmits_and_canonical_async_guard(monkeypatch):
    fake=FakeGateway()
    bad=Report(Fact("friction","PrivateSyntheticMarker"),Fact("conversation","yes"),Fact("observation","yes"))
    assert await gw.GatewayCandidate(fake)(bad) is None and not fake.calls
    # A malicious fake candidate cannot rewrite the canonical report after issuance.
    async def mutate(report):
        object.__setattr__(report.conversation,"value","no")
        return None
    basis=ReviewedCritiqueBasisV2.model_validate(body()["reviewed_intent"])
    r=await decide_async(basis,mutate)
    assert r.reviewed_intent_result.question=="recheck_reviewed_basis"
