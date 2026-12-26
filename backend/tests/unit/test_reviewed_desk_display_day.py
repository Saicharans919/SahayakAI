"""Actual registered operations, synthetic package fixtures and a controlled India-day clock only."""
from copy import deepcopy
from datetime import date

import pytest
from test_catalogue_reviewed_desk_evidence_join import held_response, notice, release_source, setup
from test_reviewed_desk_evidence import child
from test_reviewed_work_catalogue import duplicate
from test_work_catalogue_desk_api import CHECK, DAY, OPTIONS, chosen, decode, load
from test_work_catalogue_desk_api import fixture as names

from app.api.v1 import policy

D = date.fromisoformat
def clock(f, day):
    f.app.dependency_overrides[policy.desk_display_day] = lambda: D(day)

def headers(r, day):
    assert r.headers["x-sahayak-display-day"] == day
    assert set(t.strip() for t in r.headers["cache-control"].split(",")) == {"private","no-store"}


@pytest.mark.asyncio
async def test_historical_business_end_is_not_current_permission_expiry(monkeypatch):
    f=setup(monkeypatch); src=notice()
    src["claims"][0]["expires"]="2026-02-12"
    # Today's package may have been issued after the queried date; the claim
    # itself was genuinely known and applicable on the historical business day.
    src["issued"]="2026-02-15"
    release_source(monkeypatch,f,lambda:src)
    async with f.client:
        clock(f,"2026-03-02");opt=await load(f);headers(opt,"2026-03-02")
        r=await f.client.post(CHECK,json=chosen(opt.json()));headers(r,"2026-03-02")
        assert r.json()["desk"]["as_of"]==DAY and r.json()["desk"]["state"]=="evidence_compatible"
        assert r.json()["desk"]["sources"][0]["expires"]=="2026-02-12"
        newer=await f.client.get(OPTIONS,params={"as_of":"2026-03-02","language":"en"})
        held_response(await f.client.post(CHECK,json=chosen(newer.json())))


@pytest.mark.asyncio
@pytest.mark.parametrize("kind",["steward","reuse","title","withdrawal","withdrawal_expired","revived_alias","withdrawn_ancestor"])
async def test_prior_positive_is_hidden_now_even_on_original_date(monkeypatch,kind):
    f=setup(monkeypatch);src=notice();release_source(monkeypatch,f,lambda:src)
    async with f.client:
        clock(f,DAY); req=chosen((await load(f)).json())
        assert (await f.client.post(CHECK,json=req)).json()["desk"]["state"]=="evidence_compatible"
        row=src["claims"][0]; doc=src["documents"][0]
        if kind=="steward":row["review_by"]="2026-02-20"
        elif kind=="reuse":doc["rights"]["valid_through"]="2026-02-20"
        elif kind=="title":
            row["expires"]="2026-02-17";doc["grants"][0]["public_desk_labels"][0]["expires"]="2026-02-22"
        else:
            if kind=="withdrawn_ancestor":
                other=child(src);other["effective"]="2026-02-15"
                withdrawn=child(src,revision="rev-c",state="withdrawn",supersedes=("rev-b",))
            else:withdrawn=child(src,revision="rev-withdrawn",state="withdrawn")
            withdrawn.update(effective="2026-02-21",expires="2026-02-22" if kind=="withdrawal_expired" else "2026-06-10")
            if kind=="revived_alias":
                alias=deepcopy(row);alias.update(id="copied-again", effective="2026-01-07");src["claims"].append(alias)
        clock(f,"2026-03-02")
        r=await f.client.post(CHECK,json=req);headers(r,"2026-03-02");held=held_response(r)
        assert doc["original_url"] not in str(held) and held["action_authorized"] is False


@pytest.mark.asyncio
async def test_unrelated_lapsed_document_does_not_hide_usable_work_desk(monkeypatch):
    f=setup(monkeypatch);src=notice()
    doc=deepcopy(src["documents"][0]);doc.update(id="notice-second",original_url="https://notices.civic.invalid/bulletins/second")
    grant=doc["grants"][0];grant["scope"]["activity"]="activity:other"
    grant["public_desk_labels"][0]["document_id"]=doc["id"]
    doc["rights"]["valid_through"]="2026-02-20";src["documents"].append(doc)
    c=deepcopy(src["claims"][0]);c.update(id="notice-two-claim",document_id=doc["id"],scope=deepcopy(grant["scope"]));src["claims"].append(c)
    release_source(monkeypatch,f,lambda:src)
    async with f.client:
        clock(f,"2026-03-02"); req=chosen((await load(f)).json())
        r=await f.client.post(CHECK,json=req);assert r.json()["desk"]["state"]=="evidence_compatible"
        assert [s["original_document"] for s in r.json()["desk"]["sources"]]==["notice-a"]


@pytest.mark.asyncio
async def test_catalogue_drops_only_stale_neighbor_then_rejects_old_selection(monkeypatch):
    f=setup(monkeypatch);src=names();duplicate(src,1,True)
    second=src["entries"][2]; second_key=second["scope"]["activity_key"]
    for _lang,t in second["translations"].items(): t["activity_label"]+=" 2"
    second["review_by"]="2026-02-20"
    f.app.dependency_overrides[policy.load_catalogue]=lambda:decode(src)
    async with f.client:
        clock(f,DAY);opt=(await load(f)).json();assert len(opt["activities"])==2
        req=chosen(opt);req["request"]["activity_key"]=second_key
        clock(f,"2026-03-02");new=(await load(f)).json()
        assert [a["key"] for a in new["activities"]]==[opt["activities"][0]["key"]]
        assert (await f.client.post(CHECK,json=req)).status_code==409 and f.selects==0


@pytest.mark.asyncio
async def test_empty_pilot_package_keeps_shape_with_noncacheable_stamp(monkeypatch):
    f=setup(monkeypatch);del f.app.dependency_overrides[policy.load_catalogue]
    async with f.client:
        clock(f,"2026-03-02");r=await load(f);headers(r,"2026-03-02")
        assert r.json()==dict(status="empty",as_of=DAY,language="en",release_revision=None,areas=[],activities=[])
        assert f.selects==0


@pytest.mark.asyncio
async def test_registered_transport_cors_positive_and_early_denial_no_cache(monkeypatch):
    # Install the exact middleware composition used in app.main, with explicit test origins.
    from app.core.reviewed_transport import install_reviewed_transport
    f=setup(monkeypatch); install_reviewed_transport(f.app, ["https://app.example.invalid"])
    origin={"Origin":"https://app.example.invalid"}
    async with f.client:
        r=await f.client.get(OPTIONS,params={"as_of":DAY,"language":"en"},headers=origin)
        headers(r,DAY)
        assert r.headers["access-control-allow-origin"]==origin["Origin"]
        assert r.headers["access-control-expose-headers"].lower()=="x-sahayak-display-day"
        assert r.headers["access-control-allow-credentials"]=="true"
        req=chosen(r.json()); req["catalogue"]["release_revision"]="invalid-old:"+"0"*64
        d=await f.client.post(CHECK,json=req,headers=origin)
        assert d.status_code==409 and d.json()["error"]["code"]=="WORK_CATALOGUE_REVIEW_REQUIRED"
        assert d.headers["cache-control"]=="private, no-store" and "x-sahayak-display-day" not in d.headers
        assert (await f.client.get(OPTIONS,params={"as_of":"2026-02-30","language":"en"},headers=origin)).headers["cache-control"]=="private, no-store"
        d=await f.client.get(OPTIONS,params={"as_of":DAY,"language":"en"},headers={"Origin":"https://unrelated.example.invalid"})
        assert "access-control-allow-origin" not in d.headers and d.headers["cache-control"]=="private, no-store"
        del f.app.dependency_overrides[policy.get_current_founder_id]
        d=await f.client.get(OPTIONS,params={"as_of":DAY,"language":"en"},headers=origin)
        assert d.status_code==401 and "x-sahayak-display-day" not in d.headers and d.headers["cache-control"]=="private, no-store"
        assert f.selects==0


@pytest.mark.asyncio
async def test_later_revoked_source_alias_cannot_survive_from_earlier_date(monkeypatch):
    f=setup(monkeypatch);src=notice()
    old=src["claims"][0];old["expires"]="2026-02-04"
    other=deepcopy(src["documents"][0])
    other.update(id="notice-other",original_url="https://notices.civic.invalid/bulletins/other")
    label=other["grants"][0]["public_desk_labels"][0]
    label.update(document_id="notice-other",title="Fictional Trade Office")
    src["documents"].append(other)
    alias=deepcopy(old);alias.update(id="rev-historical",document_id="notice-other",effective="2026-02-06",expires="2026-06-02")
    later=deepcopy(alias);later.update(id="rev-later",effective="2026-02-11",supersedes=["rev-a"])
    src["claims"].extend([alias,later])
    withdrawn=child(src,revision="rev-d",state="withdrawn",supersedes=("rev-a",))
    withdrawn.update(effective="2026-02-12",expires="2026-06-02")
    release_source(monkeypatch,f,lambda:src)
    async with f.client:
        clock(f,DAY);req=chosen((await load(f)).json())
        assert (await f.client.post(CHECK,json=req)).json()["desk"]["desk_label"]=="Fictional Trade Office"
        clock(f,"2026-02-13")
        held_response(await f.client.post(CHECK,json=req))
        src["claims"].reverse()
        held_response(await f.client.post(CHECK,json=req))
