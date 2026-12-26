"""Pure self-reports through the registered in-process JSON route. No DB, network or model."""
import asyncio
import json
from itertools import product
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import reviewed_discovery as entry
from app.api.v1.router import v1_router
from app.core.config import Settings
from app.core.rate_limit import reset_rate_limits
from app.core.security import create_access_token

PATH="/v1/cofounder/reviewed-discovery/compare"
SUBJECT=UUID("00000000-0000-4000-8000-000000000043")

@pytest.fixture
def app():
    reset_rate_limits()
    a=FastAPI()
    a.include_router(v1_router)
    a.dependency_overrides[entry.get_settings]=lambda: Settings.model_construct(cofounder_reviewed_discovery_compare_enabled=True)
    return a

def body(t="yes",u="yes",p="yes",l="en"):
    return dict(version="discovery_compare_v1",purpose="compare_no_spend_trials",confirmed=True,language=l,time=t,tools=u,person=p)

def send(a,packet,*,auth=True,query="",raw=None):
    async def exchange():
        hdr={"Content-Type":"application/json"}
        if auth:hdr["Authorization"]="Bearer "+create_access_token(SUBJECT)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=a),base_url="http://synthetic.invalid") as c:
            return await c.post(PATH+query,content=raw if raw is not None else json.dumps(packet),headers=hdr)
    return asyncio.run(exchange())

@pytest.mark.parametrize("lang",("en","te","hi"))
@pytest.mark.parametrize("t,u,p",product(("yes","no","unknown"),repeat=3))
def test_crossproduct(app,t,u,p,lang):
    q=body(t,u,p,lang);r=send(app,q);assert r.status_code==200 and r.headers["cache-control"]=="no-store"
    d=r.json();assert d["action_authorized"] is False and d["evidence"]=="founder_report_only" and d["language"]==lang
    assert d["version"]=="discovery_compare_v1" and str(SUBJECT) not in r.text and len(d["options"])==2
    ready=[];unresolved=set()
    for opt,route,required in zip(d["options"],["sample","conversation"],[["time","tools"],["time","person"]],strict=True):
        no=[k for k in required if q[k]=="no"];unknown=[k for k in required if q[k]=="unknown"]
        s="blocked" if no else "unknown" if unknown else "ready"
        assert opt==dict(route=route,status=s,requirements=required,blocked_by=no,unknowns=unknown)
        if s=="ready":ready.append(route)
        if s=="unknown":unresolved.update(unknown)
    missing=next((k for k in ("time","tools","person") if k in unresolved),None)
    assert d["question"]==("ask_"+missing if missing else None)
    assert d["next"]==("compare_both" if len(ready)==2 else "plan_"+ready[0] if ready else "clarify" if unresolved else "wait_no_spend")

def test_auth_and_disabled(app):
    assert Settings.model_construct().cofounder_reviewed_discovery_compare_enabled is False
    assert send(app,body(),auth=False).status_code==401
    app.dependency_overrides[entry.get_settings]=lambda:Settings.model_construct()
    r=send(app,body());assert r.status_code==404 and r.headers["cache-control"]=="no-store"

@pytest.mark.parametrize("field,value",[("confirmed",False),("confirmed",1),("confirmed",1.0),("confirmed","true"),("confirmed",None),
    ("version",True),("purpose","irrelevant-private"),("language","irrelevant-private"),("tools",0),("person",["yes"]),("time",None),
    ("private_bad_key","irrelevant-private"),("text","irrelevant-private"),("owner_id","irrelevant-private")])
def test_redacted_invalid(app,field,value):
    r=send(app,body()|{field:value});assert r.status_code==422 and r.headers["cache-control"]=="no-store"
    assert "irrelevant-private" not in r.text and "private_bad_key" not in r.text
@pytest.mark.parametrize("field",tuple(body()))
def test_no_omission(app,field):
    b=body();del b[field];assert send(app,b).status_code==422
def test_non_echo_duplicate_and_undeclared_query(app):
    raw=json.dumps(body()).replace('"time": "yes"','"time": "no", "time": "yes"')
    assert send(app,None,raw=raw).status_code==422
    r=send(app,body(),query="?unrecognized=irrelevant-private");assert r.status_code==422 and "irrelevant-private" not in r.text
