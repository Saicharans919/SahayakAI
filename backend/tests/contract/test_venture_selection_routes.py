"""Actual registered API + concrete SQLAlchemy repo; synthetic sessions only, no DB."""
import importlib.util
import json
from pathlib import Path
from uuid import UUID

import httpx
import pytest

from app.core.config import Settings, get_settings
from app.core.security import create_access_token
from app.main import create_app
from app.services.blueprint import venture_selection_repository as repo

# Reuse the reviewed B02 synthetic *session factory*, not a replacement
# repository/service. The real adapter reconstructs SQLAlchemy statements,
# real service rechecks history, and real registered routes use JWT actor.
fixture_path=Path(__file__).resolve().parents[1]/"unit/test_venture_selection_repository.py"
spec=importlib.util.spec_from_file_location("venture_b02_synthetic_sessions",fixture_path)
fx=importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)
O,V,W,F,X,S=fx.O,fx.V,fx.W,fx.F,fx.X,fx.S
PREFIX="/v1/ventures"
CAT=PREFIX+"/catalogue"
ISSUE=PREFIX+"/selection"
READ=ISSUE+"/read"
REVOKE=ISSUE+"/revoke"
HELD={"status":"held"}
UNKNOWN={"status":"unknown_completion"}


def auth(owner=O):
    return {"Authorization":"Bearer "+create_access_token(owner)}


def choose(v=V):
    return {"venture_id":str(v),"confirmed":True}


def exact(v=V,s=S,version=1):
    return {"venture_id":str(v),"selection_id":str(s),"version":version}


@pytest.fixture
def pilot():
    store=fx.Store()
    r=store.make()
    assert type(r) is repo.SQLAlchemyVentureRepository
    cfg=Settings.model_construct(venture_selection_enabled=True)
    app=create_app(venture_repository=r)
    app.dependency_overrides[get_settings]=lambda:cfg
    return app,cfg,store,r


def client(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://synthetic.local")


async def call(c,method,path,*,owner=O,body=None,headers=None):
    h={**auth(owner),**(headers or {})}
    r=await c.request(method,path,headers=h,**({"json":body} if body is not None else {}))
    assert r.headers.get("cache-control")=="no-store"
    return r


async def test_default_disabled_absent_repo_and_checkpoint_drift(pilot):
    composed,cfg,store,r=pilot
    bodies=((CAT,None),(ISSUE,choose()),(READ,{"scope":exact()}),(REVOKE,{"scope":exact(),"confirmed":True}))
    for why in ("default","disabled","absent","drift"):
        app=composed
        cfg.venture_selection_enabled=why!="disabled"
        app.state.venture_repository=r
        if why=="default":
            app=create_app()
            assert Settings.model_construct().venture_selection_enabled is False
            cfg.venture_selection_enabled=False
        elif why=="absent":
            app.state.venture_repository=None
        elif why=="drift":
            r._pin="0"*64
        app.dependency_overrides[get_settings]=lambda:cfg
        async with client(app) as c:
            for path,b in bodies:
                response=await call(c,"GET" if b is None else "POST",path,body=b)
                assert response.status_code==200 and response.json()==HELD
    assert store.calls==[]
    with pytest.raises(TypeError):
        create_app(venture_repository=object())


async def test_auth_and_owner_catalogue_pure_read(pilot):
    app,_,store,_=pilot
    async with client(app) as c:
        for path,b in ((CAT,None),(ISSUE,choose()),(READ,{"scope":exact()}),(REVOKE,{"scope":exact(),"confirmed":True})):
            r=await c.request("GET" if b is None else "POST",path,**({"json":b} if b else {}))
            assert r.status_code==401 and r.headers["cache-control"]=="no-store"
        r=await c.get(CAT,headers={"Authorization":"Bearer synthetic-invalid"})
        assert r.status_code==401
        assert not store.calls
        for owner,ids in ((O,[V,W]),(F,[V,X]),(UUID(int=400),[])):
            r=await call(c,"GET",CAT,owner=owner)
            assert r.json()=={"status":"ready","venture_ids":[str(v) for v in sorted(ids)]}
        assert not store.history and "commit" not in store.calls


async def test_registered_exact_explicit_independent_issue_read_terminal_revoke(pilot):
    app,_,store,_=pilot
    async with client(app) as c:
        foreign=await call(c,"POST",ISSUE,body=choose(X))
        assert foreign.json()==HELD and not store.history
        r=await call(c,"POST",ISSUE,body=choose())
        f=r.json()
        assert f["status"]=="recorded" and set(f)=={"status","receipt"}
        receipt=f["receipt"];scope=receipt["scope"]
        assert set(receipt)=={"scope","state","issued_at","expires_at"} and receipt["state"]=="active"
        assert scope["venture_id"]==str(V) and scope["version"]==1 and UUID(scope["selection_id"]).version==4
        assert str(O) not in r.text
        r=await call(c,"POST",READ,body={"scope":scope})
        assert r.json()=={"status":"observed","receipt":receipt}
        assert (await call(c,"POST",READ,owner=F,body={"scope":scope})).json()==HELD
        assert (await call(c,"POST",READ,body={"scope":{**scope,"venture_id":str(W)}})).json()==HELD
        assert (await call(c,"POST",REVOKE,owner=F,body={"scope":scope,"confirmed":True})).json()==HELD
        # A second *deliberate* submission is a separate visit, not implicit
        # global current state or a claimed idempotent replay.
        second=(await call(c,"POST",ISSUE,body=choose())).json()["receipt"]
        assert second["scope"]["selection_id"]!=scope["selection_id"]
        assert (await call(c,"POST",READ,body={"scope":scope})).json()["status"]=="observed"
        ended=(await call(c,"POST",REVOKE,body={"scope":scope,"confirmed":True})).json()
        assert ended["status"]=="recorded" and ended["receipt"]["state"]=="revoked"
        assert ended["receipt"]["scope"]=={**scope,"version":2}
        assert ended["receipt"]["expires_at"]==receipt["expires_at"]
        assert (await call(c,"POST",READ,body={"scope":scope})).json()==HELD
        assert (await call(c,"POST",READ,body={"scope":ended["receipt"]["scope"]})).json()==HELD
        assert (await call(c,"POST",REVOKE,body={"scope":ended["receipt"]["scope"],"confirmed":True})).json()==HELD
        assert (await call(c,"POST",READ,body={"scope":second["scope"]})).json()["status"]=="observed"
        assert len(store.history)==3
    assert all(s.closed for s in store.sessions)


@pytest.mark.parametrize("mode,expect,count",[
    ("commit_unknown",UNKNOWN,1),("append_fail",HELD,0),("rollback_unknown",HELD,0),
    ("wrong_role",HELD,0),
])
async def test_issue_actual_ambiguity_no_automatic_retry(pilot,mode,expect,count):
    app,_,store,_=pilot;store.mode=mode
    async with client(app) as c:
        assert (await call(c,"POST",ISSUE,body=choose())).json()==expect
    assert len(store.history)==count
    assert store.calls.count("commit")==(1 if mode=="commit_unknown" else 0)
    # Catalogue read failure before any attempted mutation must be held only.
    if mode in ("rollback_unknown","wrong_role"):
        assert not any(isinstance(x,str) and x.startswith("INSERT") for x in store.calls)


async def test_revoke_attempted_append_rollback_ambiguity_is_unknown(pilot):
    app,_,store,_=pilot;store.seed();store.mode="rollback_unknown"
    async with client(app) as c:
        assert (await call(c,"POST",REVOKE,body={"scope":exact(),"confirmed":True})).json()==UNKNOWN
    assert len(store.history)==1 and store.calls.count("commit")==0


@pytest.mark.parametrize("path,body",[
    (ISSUE,{**choose(),"owner_id":str(F)}),(ISSUE,{**choose(),"name":"SYNTHETIC_PRIVATE_SENTINEL"}),
    (ISSUE,{**choose(),"confirmed":False}),(ISSUE,{**choose(),"confirmed":1}),
    (ISSUE,{**choose(),"confirmed":"true"}),(ISSUE,{"venture_id":"name","confirmed":True}),
    (ISSUE,{"venture_id":"00000000-0000-0000-0000-000000000000","confirmed":True}),
    (ISSUE,{"venture_id":"AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA","confirmed":True}),
    (ISSUE,{"venture_id":str(V).replace("-",""),"confirmed":True}),(ISSUE,{"venture_id":str(V)}),
    (READ,{"scope":{**exact(),"owner":str(F)}}),(READ,{"scope":{**exact(),"version":True}}),
    (READ,{"scope":{**exact(),"version":1.0}}),(READ,{"scope":{**exact(),"version":"1"}}),
    (READ,{"scope":{**exact(),"version":0}}),(READ,{"scope":{**exact(),"version":3}}),
    (READ,{"scope":{**exact(),"selection_id":"SYNTHETIC_PRIVATE_SENTINEL"}}),
    (READ,{"scope":exact(),"clock":"2026-01-01"}),(REVOKE,{"scope":exact()}),
    (REVOKE,{"scope":exact(),"confirmed":True,"venture_id":str(V)}),
    (REVOKE,{"scope":exact(),"confirmed":False}),
])
async def test_closed_dto_no_echo_no_call(pilot,path,body):
    app,_,store,_=pilot
    async with client(app) as c:
        r=await call(c,"POST",path,body=body)
        assert r.status_code==422 and r.json()=={"detail":"Invalid venture selection request."}
        assert "SYNTHETIC_PRIVATE_SENTINEL" not in r.text
    assert not store.calls


@pytest.mark.parametrize("raw",[
    b'{"confirmed":false,"confirmed":true}',b'{"scope":{"version":1,"version":2}}',
    b"{} {}", b"[]",b"null",b'{"x":NaN}',b'{"x":Infinity}',b'{"x":1.0}',
    b"\xff",b"{" + b" "*1024+b"}",
])
async def test_bounded_raw_json_redacted_no_call(pilot,raw):
    app,_,store,_=pilot
    async with client(app) as c:
        r=await c.post(ISSUE,content=raw,headers={**auth(),"Content-Type":"application/json"})
        assert r.status_code==422 and r.json()=={"detail":"Invalid venture selection request."}
        assert r.headers["cache-control"]=="no-store"
    assert not store.calls


async def test_query_override_content_type_and_get_body_held_before_access(pilot):
    app,_,store,_=pilot
    async with client(app) as c:
        assert (await call(c,"GET",CAT+"?owner_id="+str(F))).status_code==422
        assert (await call(c,"POST",ISSUE,body=choose(),headers={"X-Founder-ID":str(F)})).status_code==422
        assert (await c.post(ISSUE,content=json.dumps(choose()),headers={**auth(),"Content-Type":"text/plain"})).status_code==422
        assert (await c.request("GET",CAT,content=b"{}",headers=auth())).status_code==422
    assert not store.calls

