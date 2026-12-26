"""Registered JWT + concrete selected expense/selection adapters, synthetic sessions only."""
import importlib.util
import json
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from app.core.config import Settings, get_settings
from app.core.security import create_access_token
from app.main import create_app
from app.models.founder import FounderContext


def unit(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).resolve().parents[1]/("unit/"+name+".py"))
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod

fx=unit("test_venture_expense_repository")
sx=unit("test_venture_selection_repository")
ROOT="/v1/ventures/expenses"
PREVIEW=ROOT+"/preview";COMMIT=ROOT+"/commit";STATUS=ROOT+"/status"
HELD={"status":"held"};UNKNOWN={"status":"unknown_completion"}
ITEMS=("Fictional paper","\u0c15\u0c3e\u0c17\u0c3f\u0c24\u0c02","\u0915\u093e\u0917\u091c","High quality \U0001f9f5")


def auth(owner=fx.O):return {"Authorization":"Bearer "+create_access_token(owner)}


def client(app):return httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://synthetic.local")


def draft(scope=None,item="Fictional paper"):
    selected=scope or {"venture_id":str(fx.V),"selection_id":str(fx.S),"version":1}
    return {"scope":selected,"revision":1,"amount":"19.25","item":item,
            "note":"Actual synthetic expense","counterparty":None}


def local_preview(store):
    signed=store.signer.mint(owner=fx.O,draft=fx.DRAFT,now=store.now,selection_expiry=store.history[0][-1])
    assert signed is not None
    d=signed.draft
    return {"draft":{"scope":{"venture_id":str(d.scope.venture_id),"selection_id":str(d.scope.selection_id),"version":1},
                     "revision":d.revision,"amount":d.amount,"item":d.item,"note":d.note,"counterparty":d.counterparty},
            "operation_id":signed.operation_id,"action_id":signed.action_id,
            "expires_at":signed.expires_at.isoformat().replace("+00:00","Z"),"tag":signed.tag}


@pytest.fixture
def pilot():
    st=fx.Store(); ss=sx.Store(); ss.now=st.now
    s=st.service(); selection=ss.make()
    app=create_app(venture_repository=selection,venture_expense_service=s)
    cfg=Settings.model_construct(venture_selection_enabled=True,venture_expense_enabled=True)
    app.dependency_overrides[get_settings]=lambda:cfg
    return app,cfg,st,ss,s,selection


async def call(c,path,body,*,owner=fx.O,headers=None):
    response=await c.post(path,json=body,headers={**auth(owner),**(headers or {})})
    assert response.headers.get("cache-control")=="no-store"
    return response


async def json_call(c,path,body,*,owner=fx.O):
    response=await call(c,path,body,owner=owner)
    assert response.status_code==200
    return response.json()


async def test_default_absent_flags_and_auth_do_not_enter_session(pilot):
    app,cfg,st,ss,s,sel=pilot
    p=local_preview(st)
    bodies=((PREVIEW,draft()),(COMMIT,{"preview":p,"confirmed":True}),(STATUS,{"preview":p}))
    assert Settings.model_construct().venture_expense_enabled is False
    assert create_app().state.venture_expense_service is None
    with pytest.raises(TypeError):create_app(venture_expense_service=object())
    async with client(app) as c:
        for path,body in bodies:
            r=await c.post(path,json=body)
            assert r.status_code==401 and r.headers["cache-control"]=="no-store"
        for mode in ("expense_off","selection_off","expense_absent","selection_absent","expense_pin_drift","selection_pin_drift"):
            cfg.venture_expense_enabled=mode!="expense_off"
            cfg.venture_selection_enabled=mode!="selection_off"
            app.state.venture_expense_service=None if mode=="expense_absent" else s
            app.state.venture_repository=None if mode=="selection_absent" else sel
            s._pin="0"*64 if mode=="expense_pin_drift" else s._checkpoint.digest()
            sel._pin="0"*64 if mode=="selection_pin_drift" else sel._checkpoint.digest()
            for path,body in bodies:
                assert await json_call(c,path,body)==HELD
    assert not st.sessions and not ss.sessions and not st.txns and not st.links


@pytest.mark.parametrize("item",ITEMS)
async def test_registered_exact_review_record_observe_same_operation(pilot,item):
    app,_,st,_,_,_=pilot
    st.now+=timedelta(microseconds=123456)
    body=draft(item=item)
    async with client(app) as c:
        review=await json_call(c,PREVIEW,body)
        assert set(review)=={"status","preview","owner_budget"} and review["status"]=="ready"
        p=review["preview"]
        assert set(p)=={"draft","operation_id","action_id","expires_at","tag"} and p["draft"]==body
        assert p["expires_at"].endswith(".123456Z") and p["operation_id"].startswith("vexp1_")
        assert review["owner_budget"]=={"state":"review_needed","over_limit_by":None}
        assert not st.txns and not st.links and not st.audit
        result=await json_call(c,COMMIT,{"preview":p,"confirmed":True})
        assert result["status"]=="recorded" and set(result)=={"status","receipt"}
        receipt=result["receipt"]
        assert set(receipt)=={"scope","operation_id","transaction_id","amount","deduplicated","owner_budget"}
        assert receipt["scope"]==body["scope"] and receipt["amount"]==body["amount"]
        assert receipt["operation_id"]==p["operation_id"] and receipt["deduplicated"] is False
        assert receipt["owner_budget"]=={"state":"review_needed","over_limit_by":None}
        assert len(st.txns)==len(st.links)==1 and len(st.audit)==2
        seen=await json_call(c,STATUS,{"preview":p})
        assert seen=={"status":"observed","receipt":{**receipt,"deduplicated":True,
            "owner_budget":{"state":"not_recomputed","over_limit_by":None}}}
        repeated=await json_call(c,COMMIT,{"preview":p,"confirmed":True})
        assert repeated=={"status":"recorded","receipt":seen["receipt"]}
        st.now+=timedelta(minutes=6)
        assert await json_call(c,STATUS,{"preview":p})==seen
        assert len(st.txns)==len(st.links)==1 and len(st.audit)==2


async def test_actual_registered_R01_receipt_then_explicit_expense(pilot):
    app,_,st,ss,_,_=pilot
    async with client(app) as c:
        # Same fictional owner and exact server-issued scope; the synthetic
        # stores represent the two separately provisioned session factories.
        selected=await json_call(c,"/v1/ventures/selection",{"venture_id":str(sx.V),"confirmed":True},owner=sx.O)
        assert selected["status"]=="recorded"
        scope=selected["receipt"]["scope"]
        observed=await json_call(c,"/v1/ventures/selection/read",{"scope":scope},owner=sx.O)
        assert observed["status"]=="observed" and observed["receipt"]==selected["receipt"]
        st.ventures=ss.ventures.copy();st.history=ss.history.copy()
        review=await json_call(c,PREVIEW,draft(scope=scope),owner=sx.O)
        assert review["status"]=="ready" and review["preview"]["draft"]["scope"]==scope
        receipt=await json_call(c,COMMIT,{"preview":review["preview"],"confirmed":True},owner=sx.O)
        assert receipt["status"]=="recorded" and receipt["receipt"]["scope"]==scope
        assert len(st.links)==1 and len(ss.history)==1


async def test_owner_cap_is_advisory_and_not_recomputed_on_status(pilot):
    app,_,st,_,_,_=pilot
    row=FounderContext(id=uuid4(),founder_id=fx.O,fact_key="capital_firewall",status="confirmed",version=1,
        fact_value={"total_savings_inr":"30.00","household_reserve_inr":"20.00","business_limit_inr":"10.00"})
    st.cap=(row,{"fact_key":"capital_firewall","version":1})
    async with client(app) as c:
        review=await json_call(c,PREVIEW,draft())
        assert review["owner_budget"]=={"state":"over_reviewed_cap","over_limit_by":"9.25"}
        r=await json_call(c,COMMIT,{"preview":review["preview"],"confirmed":True})
        assert r["status"]=="recorded" and r["receipt"]["owner_budget"]==review["owner_budget"]
        s=await json_call(c,STATUS,{"preview":review["preview"]})
        assert s["receipt"]["owner_budget"]=={"state":"not_recomputed","over_limit_by":None}


async def test_ordinary_rollback_and_unknown_exact_status_no_new_operation(pilot):
    app,_,st,_,_,_=pilot
    async with client(app) as c:
        p=(await json_call(c,PREVIEW,draft()))["preview"]
        st.mode="link_fail"
        assert await json_call(c,COMMIT,{"preview":p,"confirmed":True})==HELD
        assert not st.txns and not st.links and not st.audit
        st.mode="ok"
        assert await json_call(c,STATUS,{"preview":p})==HELD
        other=(await json_call(c,PREVIEW,draft()))["preview"]
        st.mode="commit_unknown"
        assert await json_call(c,COMMIT,{"preview":other,"confirmed":True})==UNKNOWN
        assert len(st.txns)==len(st.links)==1 and len(st.audit)==2
        st.mode="ok"
        seen=await json_call(c,STATUS,{"preview":other})
        assert seen["status"]=="observed" and seen["receipt"]["operation_id"]==other["operation_id"]
        assert len(st.txns)==1 and st.calls.count("commit")==1


async def test_authored_preview_scope_and_current_visit_holds(pilot):
    app,_,st,_,_,_=pilot
    async with client(app) as c:
        p=(await json_call(c,PREVIEW,draft()))["preview"]
        before=len(st.sessions)
        assert await json_call(c,COMMIT,{"preview":{**p,"draft":{**p["draft"],"amount":"19.26"}},"confirmed":True})==HELD
        assert await json_call(c,COMMIT,{"preview":p,"confirmed":True},owner=fx.F)==HELD
        assert len(st.sessions)==before and not st.txns
        st.mode="definer_boundary_drift"
        assert await json_call(c,STATUS,{"preview":p})==HELD
        assert await json_call(c,PREVIEW,draft())==HELD
        st.mode="ok";st.now+=timedelta(minutes=13)
        assert await json_call(c,PREVIEW,draft())==HELD
        assert await json_call(c,COMMIT,{"preview":p,"confirmed":True})==HELD
        assert await json_call(c,STATUS,{"preview":p})==HELD
        assert not st.txns and not st.links


@pytest.mark.parametrize("value",[19.25,19,"19.2","019.25","19.250","0.00","-19.25","NaN","19.25\n"])
async def test_noncanonical_amount_redacted_before_session(pilot,value):
    app,_,st,_,_,_=pilot
    async with client(app) as c:
        r=await call(c,PREVIEW,{**draft(),"amount":value})
        assert r.status_code==422 and r.json()=={"detail":"Invalid selected expense request."}
    assert not st.sessions


@pytest.mark.parametrize("item",[""," "," leading","trailing ","paper\0trial","x"*121,"\u202e","paper\ud800"])
async def test_invalid_literal_redacted_before_session(pilot,item):
    app,_,st,_,_,_=pilot
    async with client(app) as c:
        r=await c.post(PREVIEW,content=json.dumps(draft(item=item)),headers={**auth(),"Content-Type":"application/json"})
        assert r.status_code==422 and r.json()=={"detail":"Invalid selected expense request."}
        assert r.headers["cache-control"]=="no-store"
    assert not st.sessions


@pytest.mark.parametrize("revision",[False,True,0,1.0,9_007_199_254_740_992,"1"])
async def test_invalid_revision_held_before_session(pilot,revision):
    app,_,st,_,_,_=pilot
    async with client(app) as c:
        r=await call(c,PREVIEW,{**draft(),"revision":revision})
        assert r.status_code==422 and r.json()=={"detail":"Invalid selected expense request."}
    assert not st.sessions


async def test_closed_scope_confirmation_and_raw_body_bounds(pilot):
    app,_,st,_,_,_=pilot
    async with client(app) as c:
        p=local_preview(st)
        variants=[
            (PREVIEW,{**draft(),"owner_id":str(fx.O)}),
            (PREVIEW,{**draft(),"scope":{**draft()["scope"],"version":2}}),
            (PREVIEW,{**draft(),"scope":{**draft()["scope"],"version":True}}),
            (PREVIEW,{**draft(),"scope":{**draft()["scope"],"selection_id":"00000000-0000-0000-0000-000000000000"}}),
            (PREVIEW,{k:v for k,v in draft().items() if k!="note"}),
            (COMMIT,{"preview":p,"confirmed":False}),
            (COMMIT,{"preview":p,"confirmed":1}),
            (COMMIT,{"preview":{**p,"expires_at":p["expires_at"].replace("Z","+00:00")},"confirmed":True}),
            (COMMIT,{"preview":{**p,"tag":"f"*63},"confirmed":True}),
            (STATUS,{"preview":p,"confirmed":True}),
            (STATUS,{"preview":p,"operation_id":p["operation_id"]}),
        ]
        for path,body in variants:
            r=await call(c,path,body);assert r.status_code==422 and r.json()=={"detail":"Invalid selected expense request."}
        for raw in (json.dumps(draft())[:-1]+',"amount":"19.25"}',json.dumps(draft())+" {}",'{"a":"'+("x"*8193)+'"}'):
            r=await c.post(PREVIEW,content=raw,headers={**auth(),"Content-Type":"application/json"})
            assert r.status_code==422 and r.json()=={"detail":"Invalid selected expense request."}
        for path,headers in ((PREVIEW+"?scope=unknown",{}),(PREVIEW,{"x-owner-id":str(fx.O)}),
                             (PREVIEW,{"x-selection-id":str(fx.S)}),(PREVIEW,{"x-operation-id":"unverified"})):
            r=await call(c,path,draft(),headers=headers);assert r.status_code==422
    assert not st.sessions

