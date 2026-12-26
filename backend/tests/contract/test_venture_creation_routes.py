"""Registered JWT API and concrete creation repository, synthetic sessions only."""
import importlib.util
import json
from datetime import timedelta
from pathlib import Path
from uuid import UUID, uuid4

import httpx
import pytest

from app.core.config import Settings, get_settings
from app.core.security import create_access_token
from app.main import create_app
from app.services.blueprint import venture_creation_service as svc
from app.services.blueprint.venture_creation_repository import SQLAlchemyVentureCreationRepository

spec = importlib.util.spec_from_file_location(
    "creation_synthetic_sessions", Path(__file__).resolve().parents[1] / "unit/test_venture_creation_repository.py")
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)

ROOT = "/v1/ventures"
CAT = ROOT + "/catalogue/v2"
PREVIEW = ROOT + "/creation/preview"
CONFIRM = ROOT + "/creation/confirm"
STATUS = ROOT + "/creation/status"
HELD = {"status": "held"}
UNKNOWN = {"status": "unknown_completion"}
LABELS = ("Paper craft", "\u0c15\u0c41\u0c1f\u0c4d\u0c1f\u0c41 \u0c2a\u0c28\u0c3f", "\u0938\u093f\u0932\u093e\u0908 \u0915\u093e\u092e", "Cafe\u0301 craft")
INVALID_REF = "00000000-0000-4000-8000-000000000001"


def auth(owner=fx.OWNER):
    return {"Authorization": "Bearer " + create_access_token(owner)}


def client(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://synthetic.local")


@pytest.fixture
def pilot():
    state = fx.State()
    repository = fx.make(state)
    assert type(repository) is SQLAlchemyVentureCreationRepository
    app = create_app(venture_creation_repository=repository)
    cfg = Settings.model_construct(venture_creation_enabled=True)
    app.dependency_overrides[get_settings] = lambda: cfg
    return app, cfg, state, repository


async def call(c, path, body=None, *, owner=fx.OWNER, headers=None):
    response = await c.request("GET" if body is None else "POST", path,
        headers={**auth(owner), **(headers or {})}, **({"json": body} if body is not None else {}))
    assert response.headers.get("cache-control") == "no-store"
    return response


async def json_call(c, path, body=None, *, owner=fx.OWNER):
    response = await call(c,path,body,owner=owner)
    assert response.status_code == 200
    return response.json()


def proof(preview):
    return {k: preview[k] for k in ("creation_id", "venture_id", "review_key")}


def local_preview(label="Paper work"):
    p = svc.new_preview(fx.OWNER,label,fx.NOW,fx.KEY)
    return dict(creation_id=str(p.creation_id), venture_id=str(p.venture_id),
        label=p.label, expires_at=p.expires_at.isoformat().replace("+00:00","Z"), review_key=p.review_key)


async def test_absent_disabled_drift_and_guest_hold_without_sessions(pilot):
    app,cfg,state,repo=pilot
    p=local_preview()
    bodies=((CAT,None),(PREVIEW,{"label":"Paper"}),(CONFIRM,{"preview":p,"confirmed":True}),(STATUS,proof(p)))
    for path,body in bodies:
        async with client(app) as c:
            guest=await c.request("GET" if body is None else "POST",path,
                **({"json":body} if body is not None else {}))
            assert guest.status_code==401 and guest.headers["cache-control"]=="no-store"
    assert Settings.model_construct().venture_creation_enabled is False
    assert create_app().state.venture_creation_repository is None
    with pytest.raises(TypeError):
        create_app(venture_creation_repository=object())
    for mode in ("disabled","absent","drift"):
        cfg.venture_creation_enabled=mode!="disabled"
        app.state.venture_creation_repository=None if mode=="absent" else repo
        if mode=="drift": repo._pin="0"*64
        async with client(app) as c:
            for path,body in bodies:
                assert await json_call(c,path,body)==HELD
    assert not state.calls and not state.receipts


@pytest.mark.parametrize("label",LABELS)
async def test_actual_registered_preview_confirm_exact_replay_and_named_catalogue(pilot,label):
    app,_,st,_=pilot
    # Exercise nonzero DB microseconds through canonical wire.
    st.now=fx.NOW+timedelta(microseconds=123456)
    async with client(app) as c:
        before=await json_call(c,CAT)
        assert before=={"status":"ready","ventures":[{"venture_id":str(fx.OLD),"label":None,"created_at":None}]}
        wrapped=await json_call(c,PREVIEW,{"label":label})
        assert set(wrapped)=={"status","preview"} and wrapped["status"]=="preview"
        p=wrapped["preview"]
        assert set(p)=={"creation_id","venture_id","label","expires_at","review_key"}
        assert p["label"]==label and p["expires_at"].endswith(".123456Z")
        assert UUID(p["creation_id"]).version==UUID(p["venture_id"]).version==4
        assert p["creation_id"]!=p["venture_id"]
        assert st.inserts==0 and st.receipts=={}
        assert await json_call(c,CAT)==before
        assert await json_call(c,CONFIRM,{"preview":p,"confirmed":True},owner=fx.OTHER)==HELD
        assert st.inserts==0
        result=await json_call(c,CONFIRM,{"preview":p,"confirmed":True})
        receipt=result["receipt"]
        assert result["status"]=="recorded" and set(result)=={"status","receipt"}
        assert receipt=={"creation_id":p["creation_id"],"venture_id":p["venture_id"],
            "label":label,"created_at":st.now.isoformat().replace("+00:00","Z")}
        assert st.inserts==1 and len(st.identities)==2
        status=await json_call(c,STATUS,proof(p))
        assert status=={"status":"observed","receipt":receipt}
        assert await json_call(c,STATUS,proof(p),owner=fx.OTHER)==HELD
        changed={**p,"label":"Changed"}
        assert await json_call(c,CONFIRM,{"preview":changed,"confirmed":True})==HELD
        assert await json_call(c,STATUS,{**proof(p),"venture_id":str(uuid4())})==HELD
        wrongtag=p["review_key"][:-1]+("1" if p["review_key"][-1]=="0" else "0")
        assert await json_call(c,STATUS,{**proof(p),"review_key":wrongtag})==HELD
        st.now+=svc.PREVIEW_LIFETIME+timedelta(seconds=1)
        assert await json_call(c,CONFIRM,{"preview":p,"confirmed":True})=={"status":"already_recorded","receipt":receipt}
        assert await json_call(c,STATUS,proof(p))==status and st.inserts==1
        after=await json_call(c,CAT)
        assert after["status"]=="ready"
        assert {e["venture_id"]:(e["label"],e["created_at"]) for e in after["ventures"]}=={
            str(fx.OLD):(None,None),p["venture_id"]:(label,receipt["created_at"])}
        assert await json_call(c,CAT,owner=fx.OTHER)=={"status":"ready","ventures":[]}
        # No implicit selection/legacy rename, and old R01 remains distinct.
        assert await json_call(c,ROOT+"/catalogue")==HELD
        assert not any("venture_selection_history" in str(x[1]) for x in st.calls if x[0]=="sql")


async def test_actual_lost_ack_status_and_expired_new_hold(pilot):
    app,_,st,_=pilot
    async with client(app) as c:
        p=(await json_call(c,PREVIEW,{"label":"Paper sample"}))["preview"]
        st.commit_lost=True
        assert await json_call(c,CONFIRM,{"preview":p,"confirmed":True})==UNKNOWN
        assert st.inserts==1
        seen=await json_call(c,STATUS,proof(p))
        assert seen["status"]=="observed" and seen["receipt"]["venture_id"]==p["venture_id"]
        assert await json_call(c,CONFIRM,{"preview":p,"confirmed":True})=={
            "status":"already_recorded","receipt":seen["receipt"]}
        assert st.inserts==1
        later=(await json_call(c,PREVIEW,{"label":"Paper sample"}))["preview"]
        assert later["creation_id"]!=p["creation_id"] and later["venture_id"]!=p["venture_id"]
        st.now+=svc.PREVIEW_LIFETIME
        assert await json_call(c,CONFIRM,{"preview":later,"confirmed":True})==HELD
        assert await json_call(c,STATUS,proof(later))==HELD and st.inserts==1


async def test_known_rollback_no_named_pair(pilot):
    app,_,st,_=pilot
    async with client(app) as c:
        p=(await json_call(c,PREVIEW,{"label":"Paper sample"}))["preview"]
        st.insert_failure=True
        assert await json_call(c,CONFIRM,{"preview":p,"confirmed":True})==HELD
        assert st.receipts=={} and st.identities=={(fx.OWNER,fx.OLD)}
        assert await json_call(c,STATUS,proof(p))==HELD


@pytest.mark.parametrize("label",[""," "," leading","trailing ","A"*81,"paper\u0000label",
    "mail@example.invalid","Record 123456","https://example.invalid","Paper\u202e","\ud800","\U0001f600"*40+"A"])
async def test_invalid_label_redacted_no_session(pilot,label):
    app,_,st,_=pilot
    async with client(app) as c:
        # JSON encoded raw here includes a deliberately unpaired surrogate.
        r=await c.post(PREVIEW,content=json.dumps({"label":label}),headers={**auth(),"Content-Type":"application/json"})
        assert r.status_code==422 and r.headers["cache-control"]=="no-store"
        assert set(r.json())=={"detail"} and r.json()["detail"]=="Invalid venture selection request."
    assert not st.calls


@pytest.mark.parametrize("mode",["extra","false","int","missing","nested-extra","wrong-offset","time-representation",
    "wrong-token-time","non-v4","same-id","review-key","owner-override","status-extra","status-same-id","status-type"])
async def test_exact_closed_requests_reject_before_repository(pilot,mode):
    app,_,st,_=pilot
    p=local_preview()
    body={"preview":p,"confirmed":True}
    path=CONFIRM
    if mode=="extra": body["amount"]=123
    elif mode=="false": body["confirmed"]=False
    elif mode=="int": body["confirmed"]=1
    elif mode=="missing": del body["confirmed"]
    elif mode=="nested-extra": p["owner_id"]=str(fx.OTHER)
    elif mode=="wrong-offset": p["expires_at"]=p["expires_at"].replace("Z","+00:00")
    elif mode=="time-representation": p["expires_at"]=p["expires_at"].replace("Z",".000000Z")
    elif mode=="wrong-token-time": p["expires_at"]="2032-01-02T03:04:00Z"
    elif mode=="non-v4": p["venture_id"]="00000000-0000-1000-8000-000000000001"
    elif mode=="same-id": p["venture_id"]=p["creation_id"]
    elif mode=="review-key": p["review_key"]="private synthetic sentinel"
    elif mode=="owner-override": body["founder_id"]=str(fx.OTHER)
    else:
        path=STATUS; body=proof(p)
        if mode=="status-extra": body["label"]="private synthetic sentinel"
        elif mode=="status-same-id": body["venture_id"]=body["creation_id"]
        else: body["review_key"]=1
    async with client(app) as c:
        r=await call(c,path,body)
        assert r.status_code==422 and "private synthetic sentinel" not in r.text
    assert not st.calls


@pytest.mark.parametrize("raw",[b'{"label":"a","label":"b"}',b'{"label":"a","l\\u0061bel":"b"}',
    b'{"preview":{"label":"a","label":"b"},"confirmed":true}',b'{} {}',b'[]',b'null',b'{"label":NaN}',b'\xff',
    b'{' + b' '*1024+b'}'])
async def test_exact_raw_bounded_invalid_no_session(pilot,raw):
    app,_,st,_=pilot
    async with client(app) as c:
        r=await c.post(CONFIRM,content=raw,headers={**auth(),"Content-Type":"application/json"})
        assert r.status_code==422 and r.headers["cache-control"]=="no-store"
    assert not st.calls


async def test_private_override_and_content_type_rejected(pilot):
    app,_,st,_=pilot
    async with client(app) as c:
        assert (await call(c,CAT+"?owner_id="+str(fx.OTHER))).status_code==422
        for key in ("X-Founder-ID","X-Venture-ID","X-Selection-ID","X-Owner-ID","X-Creation-ID","X-Review-Key","X-Label","X-Operation-ID","X-Confirmed"):
            assert (await call(c,PREVIEW,{"label":"Paper"},headers={key:"private synthetic sentinel"})).status_code==422
        assert (await c.post(PREVIEW,content='{"label":"Paper"}',headers={**auth(),"Content-Type":"text/plain"})).status_code==422
        assert (await c.request("GET",CAT,content=b"{}",headers=auth())).status_code==422
    assert not st.calls


async def test_unprojectable_result_does_not_claim_rollback(pilot,monkeypatch):
    app,_,_,repo=pilot
    p=local_preview()
    async def wrong(**_):
        return svc.CreationOutcome("recorded",svc.CreationReceipt(
            UUID(p["creation_id"]),uuid4(),p["label"],fx.NOW))
    monkeypatch.setattr(type(repo),"confirm",lambda self,**kw: wrong(**kw))
    async with client(app) as c:
        r=await call(c,CONFIRM,{"preview":p,"confirmed":True})
        assert r.status_code==503 and r.json()=={"detail":"Venture creation response unavailable."}
