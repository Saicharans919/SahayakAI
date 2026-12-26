"""In-process pilot. Inputs, owner, configuration and gateway are synthetic."""
import asyncio
import json
from uuid import UUID

import httpx
import pytest

from app.core.config import Settings, get_settings
from app.core.security import get_current_founder_id
from app.main import create_app
from app.services.cofounder import founder_turn_interpretation as mod

PATH = "/v1/cofounder/founder-turn/interpretation"
MODEL = "gemini-2.5-flash"
DESC = {"provider":"gemini","model":MODEL,"purpose":"founder_turn_interpretation_v1","revision":1}
MANUAL = {"status":"manual"}


def dump(d):
    return json.dumps(d, ensure_ascii=False,separators=(",",":")).encode()


def turn(clause="I can sew"):
    return {"expected":dict(DESC), "consent":True, "clause":clause}


def row(lit="sew", start=6, **extra):
    return {"kind":"skill","role":"skill","status":"current",
            "span":{"start":start,"end":start+len(lit.encode("utf-16-le"))//2},
            "literal":lit, "value":None,"replaces":None, **extra}


def cand(*rows, **extra):
    return {"script":"en","intent":"discover","resolution":"propose_review","clarification":None,
            "claims":list(rows), **extra}


class Fake:
    provider_name = "gemini"
    model_name = MODEL

    def __init__(self):
        self.calls = []
        self.raw = dump(cand(row()))
        self.block = False
        self.cancelled = False
        self.started = asyncio.Event()

    async def generate_founder_turn_raw(self, *, clause):
        self.calls.append(clause)
        self.started.set()
        try:
            if self.block:
                await asyncio.Event().wait()
            return self.raw
        except asyncio.CancelledError:
            self.cancelled = True
            raise


@pytest.fixture
def pilot():
    app = create_app()
    cfg = Settings.model_construct(cofounder_founder_turn_interpretation_enabled=True,
                                   llm_model="gemini:"+MODEL)
    fake = Fake()
    app.dependency_overrides[get_settings] = lambda: cfg
    app.dependency_overrides[get_current_founder_id] = lambda: UUID(int=51)
    app.dependency_overrides[mod.get_founder_turn_supplier] = lambda: fake
    return app, cfg, fake


def client(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://local.test")


async def test_auth_and_readiness(pilot):
    app, cfg, fake = pilot
    async with client(app) as c:
        del app.dependency_overrides[get_current_founder_id]
        for method in ("GET","POST"):
            r = await c.request(method, PATH, **({"json":turn()} if method == "POST" else {}))
            assert r.status_code == 401
        app.dependency_overrides[get_current_founder_id] = lambda: UUID(int=51)
        r = await c.get(PATH)
        assert r.json() == {"status":"ready","descriptor":DESC}
        assert r.headers["cache-control"] == "no-store" and not fake.calls
        for why in ("disabled","missing","mismatch","noncanonical","drift","query","override"):
            cfg.cofounder_founder_turn_interpretation_enabled = why != "disabled"
            cfg.llm_model = "gemini:gemini-latest" if why == "noncanonical" else "gemini:"+MODEL
            fake.model_name = "gemini-3.1-pro" if why == "mismatch" else MODEL
            if why == "missing":
                del app.dependency_overrides[mod.get_founder_turn_supplier]
            else:
                app.dependency_overrides[mod.get_founder_turn_supplier] = lambda: fake
            url = PATH+"?provider=mock" if why == "query" else PATH
            h = {"X-LLM-Model":"mock"} if why == "override" else {}
            body = turn()
            if why == "drift":
                body["expected"]["model"] = "gemini-3.1-pro"
            else:
                assert (await c.get(url,headers=h)).json() == MANUAL
            assert (await c.post(url,headers=h,json=body)).json() == MANUAL
        assert not fake.calls


@pytest.mark.parametrize("body", [
    {**turn(),"consent":False}, {**turn(),"consent":1}, {**turn(),"consent":"true"},
    {**turn(),"expected":{**DESC,"revision":True}}, {**turn(),"expected":{**DESC,"revision":1.0}},
    {**turn(),"history":["private sentinel"]}, {**turn(),"expected":{**DESC,"secret":"private sentinel"}},
    {**turn(),"clause":""}, {**turn(),"clause":"a"*81}, {**turn(),"clause":None},
])
async def test_bad_dto_redacted(pilot,body):
    app, _, fake = pilot
    async with client(app) as c:
        r = await c.post(PATH,json=body)
        assert r.status_code == 422 and "private sentinel" not in r.text and "I can sew" not in r.text
        assert not fake.calls


@pytest.mark.parametrize("raw", [b'{"consent":false,"consent":true}', b'{"outer":{"ref":1,"ref":2}}',
    b"{}{}", b'{"ref":NaN}', b'{"ref":Infinity}',b"[]",b"null",b"\xff", b"{" + b" "*2048 + b"}"])
async def test_raw_ingress(pilot,raw):
    app, _, fake = pilot
    async with client(app) as c:
        r = await c.post(PATH,content=raw,headers={"Content-Type":"application/json"})
        assert r.status_code == 422 and not fake.calls


@pytest.mark.parametrize("clause", [
    "I can sew\n"," I can sew", "I can\u200b sew", "x"+"🌱"*40, "mail a@b.example",
    "open http://safe.example", "call 98765 43210","PAN ABCDE1234F",
    "ఆధార్ 1234 5678 9012","मेरा नाम गोपाल","my address is here",
    "My OTP is 1234", "line one; line two", "example.com", "12345",
])
async def test_private_or_not_one_clause(pilot,clause):
    app,_,fake = pilot
    async with client(app) as c:
        assert (await c.post(PATH,json=turn(clause))).json() == MANUAL
        assert not fake.calls


@pytest.mark.parametrize("clause,claim,script", [
    ("I can sew",row(),"en"), ("🌱 I can sew",row(start=9),"en"),
    ("నేను కుట్టగలను",row("కుట్టగలను",5),"native_te"),
    ("मैं सिलाई करती हूँ",row("सिलाई",4),"native_hi"),
    ("nenu stitch chestha",row("stitch",5),"mixed"),
    ("mera budget ₹2,500",row("₹2,500",12,kind="money",role="budget_cap",value={"paise":"250000"}),"roman_hi"),
    ("I have 2 hours",row("2 hours",7,kind="time",role="available_time",value={"minutes":"120"}),"en"),
])
async def test_one_call_anchored_no_echo(pilot,clause,claim,script):
    app,_,fake = pilot
    fake.raw = dump(cand(claim,script=script))
    async with client(app) as c:
        r = await c.post(PATH,json=turn(clause))
        assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
        assert r.json() == {"status":"candidate","candidate":cand(
            {k:v for k,v in claim.items() if k != "literal"},script=script)}
        assert clause not in r.text and fake.calls == [clause]


@pytest.mark.parametrize("bad", [
    cand(row(start=5)), cand(row("se",6)), cand(row("tailor",0)), cand(row(status="agreed")),
    cand(row(role="available_cash")), cand(row(),row()), cand(row(replaces={"start":0,"end":1})),
    cand(row(span={"start":False,"end":9})), cand(row(span={"start":6,"end":90})),
    cand(row(value={"paise":"200"})), cand(row(),evidence=["new"]), cand(row(),action_authorized=True),
    cand(row(),script="free prose"), cand(row(),clarification="oneDetail"), cand(),
    cand(row(literal="private sentinel")), cand(row(),intent="clarify"), cand(row(note="private sentinel")),
    cand(row(),claims=[row()]*9),
])
async def test_bad_candidate_is_manual(pilot,bad):
    app,_,fake = pilot
    fake.raw = dump(bad)
    async with client(app) as c:
        assert (await c.post(PATH,json=turn())).json() == MANUAL
        assert fake.calls == ["I can sew"]


@pytest.mark.parametrize("raw",[b"{} trailing", b'{} {}', b'{"script":"en","script":"mixed"}',
    b'{"a":[{"b":"x","b":"y"}]}', b"[]", b"prefix\n{}\n", b"\xef\xbb\xbf{}", b"\xff",
    b"{"+b" "*4096+b"}", {"normalized":"not raw"}, "{}", b'{"a":1e99999}'])
async def test_untrusted_raw_output_not_repaired(pilot,raw):
    app,_,fake = pilot
    fake.raw = raw
    async with client(app) as c:
        assert (await c.post(PATH,json=turn())).json() == MANUAL
        assert len(fake.calls) == 1


async def test_clarification_and_correction(pilot):
    app,_,fake = pilot
    async with client(app) as c:
        clarify = cand(intent="clarify",resolution="clarify",clarification="oneDetail")
        fake.raw = dump(clarify)
        assert (await c.post(PATH,json=turn())).json() == {"status":"candidate","candidate":clarify}
        clause = "not Pune now Kochi"
        old = row("Pune",4,kind="place",role="work",status="superseded")
        new = row("Kochi",13,kind="place",role="work",replaces=old["span"])
        fake.raw = dump(cand(old,new))
        result = (await c.post(PATH,json=turn(clause))).json()
        assert result["status"] == "candidate" and result["candidate"]["claims"][1]["replaces"] == old["span"]
        fake.raw = dump(cand(old,{**new,"replaces":None}))
        assert (await c.post(PATH,json=turn(clause))).json() == MANUAL
        assert len(fake.calls) == 3


async def test_timeout_join(pilot,monkeypatch):
    app,_,fake = pilot
    fake.block=True
    monkeypatch.setattr(mod,"TIMEOUT_SECONDS",0.1)
    async with client(app) as c:
        assert (await c.post(PATH,json=turn())).json() == MANUAL
    assert fake.cancelled and len(fake.calls) == 1


async def test_actual_disconnect_cancels_inflight(pilot):
    app,_,fake = pilot
    fake.block = True
    incoming = asyncio.Queue()
    await incoming.put({"type":"http.request","body":dump(turn()),"more_body":False})
    async def send(ev):
        pass
    task = asyncio.create_task(app({"type":"http","asgi":{"version":"3.0","spec_version":"2.3"},
        "http_version":"1.1","method":"POST","scheme":"http","path":PATH,"raw_path":PATH.encode(),
        "query_string":b"","headers":[(b"content-type",b"application/json")],"server":("synthetic",80),
        "client":("synthetic",1),"root_path":""},incoming.get,send))
    await asyncio.wait_for(fake.started.wait(),1)
    await incoming.put({"type":"http.disconnect"})
    await asyncio.wait_for(task,1)
    assert fake.cancelled and len(fake.calls) == 1


@pytest.mark.parametrize("clause,claim,ok", [
    ("₹2,500",row("₹2,500",0,kind="money",role="budget_cap",value={"paise":"250000"}),True),
    ("budget ₹2,500",row("500",10,kind="money",role="budget_cap",value={"paise":"50000"}),False),
    ("budget ₹9.50",row("₹9",7,kind="money",role="budget_cap",value={"paise":"900"}),False),
    ("I have 1.5 hours",row("5 hours",9,kind="time",role="available_time",value={"minutes":"300"}),False),
    ("budget ₹25",row("₹25",7,kind="money",role="budget_cap",value={"paise":"2501"}),False),
    ("work 60 mins",row("60 mins",5,kind="time",role="available_time",value={"minutes":"1"}),False),
    ("at Flat 12",row(),False), ("code 500081",row(),False),
])
async def test_numeric_boundaries(pilot,clause,claim,ok):
    app,_,fake=pilot
    fake.raw=dump(cand(claim))
    async with client(app) as c:
        r=(await c.post(PATH,json=turn(clause))).json()
    assert r["status"] == ("candidate" if ok else "manual")
    if clause in ("at Flat 12","code 500081"):
        assert not fake.calls


async def test_inflight_drift_discards_candidate(pilot):
    app,cfg,fake = pilot
    async def changed(*,clause):
        fake.calls.append(clause)
        cfg.cofounder_founder_turn_interpretation_enabled = False
        return fake.raw
    fake.generate_founder_turn_raw = changed
    async with client(app) as c:
        assert (await c.post(PATH,json=turn())).json()==MANUAL
    assert fake.calls == ["I can sew"]


@pytest.mark.parametrize("clause", [
    "My buyer said 'budget ₹19.25'",
    'My buyer said "budget ₹19.25"',
    "Buyer said ‘budget ₹19.25’",
    "Buyer said “budget ₹19.25”",
])
async def test_quoted_clause_private_no_supplier(pilot,clause):
    app,_,fake=pilot
    literal="₹19.25"
    fake.raw=dump(cand(row(literal,clause.index(literal),kind="money",role="budget_cap",value={"paise":"1925"})))
    async with client(app) as c:
        assert (await c.post(PATH,json=turn(clause))).json()==MANUAL
    assert not fake.calls


@pytest.mark.parametrize("clause,literal,paise,expect", [
    ("My business budget is -₹12.50","₹12.50","1250",False),
    ("My budget is − ₹18.25","₹18.25","1825",False),
    ("I count 12.50 units in stock","12.50","1250",False),
    ("My budget is (₹18.25)","₹18.25","1825",False),
    ("My cash is ₹12.50","50","5000",False),
    ("My budget is ₹18.25","₹18.25","1825",True),
    ("My budget is 18.25 rupees","18.25 rupees","1825",True),
    ("My own budget's ₹18.25","₹18.25","1825",True),
])
async def test_signed_or_unmarked_money_holds(pilot,clause,literal,paise,expect):
    app,_,fake=pilot
    fake.raw=dump(cand(row(literal,clause.index(literal),kind="money",role="budget_cap",value={"paise":paise})))
    async with client(app) as c:
        result=(await c.post(PATH,json=turn(clause))).json()
    assert result["status"]==("candidate" if expect else "manual")
    assert fake.calls==[clause]

