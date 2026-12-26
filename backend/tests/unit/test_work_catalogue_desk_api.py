"""Joined catalogue read routes over in-process ASGI; no actual organizations, account or DB."""
from copy import deepcopy

import pytest
from test_policy_reviewed_desk_preview import Fake, body
from test_reviewed_work_catalogue import LABS, TOKENS, decode, fixture

from app.api.v1 import policy

OPTIONS="/v1/policy/work-area/catalogue"
CHECK=OPTIONS+"/desk-preview"
DAY="2026-02-10"


async def load(f, lang="en"):
    return await f.client.get(OPTIONS,params={"as_of":DAY,"language":lang})


def chosen(opts):
    a,act=opts["areas"][0],opts["activities"][0]
    return {"catalogue":{k:opts[k] for k in ("release_revision","as_of","language")},
      "request":body(as_of=opts["as_of"],language=opts["language"],work_area={k:a[k] for k in ("state_key","civil_area_key")},
                     activity_key=act["key"])}


@pytest.mark.asyncio
async def test_real_empty_asset_no_labels_refs_or_profile_read(monkeypatch):
    f=Fake(monkeypatch)
    async with f.client:
        r=await load(f)
        assert r.status_code==200 and r.json()==dict(status="empty",as_of=DAY,language="en",release_revision=None,areas=[],activities=[])
        for params in ({"as_of":"2026-02-30","language":"en"},{"as_of":DAY,"language":"ta"},{"language":"te"}):
            assert (await f.client.get(OPTIONS,params=params)).status_code==422
        assert f.selects==0
        del f.app.dependency_overrides[policy.get_current_founder_id]
        assert (await load(f)).status_code==401 and f.selects==0


@pytest.mark.asyncio
@pytest.mark.parametrize("lang,labels",zip(TOKENS, LABS))
async def test_checked_selection_cannot_establish_a_desk_by_itself(monkeypatch,lang,labels):
    f=Fake(monkeypatch);f.app.dependency_overrides[policy.load_catalogue]=lambda:decode(fixture())
    async with f.client:
        opts=(await load(f,lang)).json();a,act=opts["areas"][0],opts["activities"][0]
        assert (a["state_label"],a["civil_area_label"],act["label"])==labels and f.selects==0
        assert set(a)=={"state_label","civil_area_label","state_key","civil_area_key"} and set(act)=={"key","label"}
        assert "http" not in repr(opts) and "document" not in repr(opts) and "profile" not in repr(opts)
        b=chosen(opts); r=await f.client.post(CHECK,json=b)
        assert r.status_code==200 and f.selects==1;out=r.json()
        assert (out["catalogue"],out["work_area"],out["activity"])==(b["catalogue"],a,act)
        assert out["desk"]["state"]=="needs_check" and out["desk"]["desk_label"] is None and out["desk"]["action_authorized"] is False


@pytest.mark.asyncio
@pytest.mark.parametrize("change",["rev","area","activity","as_of","language","withdrawn","intent","old-profile"])
async def test_stale_or_unreflected_selection_withheld_before_profile_where_possible(monkeypatch,change):
    f=Fake(monkeypatch);source=fixture();f.app.dependency_overrides[policy.load_catalogue]=lambda:decode(source)
    async with f.client:
        b=chosen((await load(f)).json());req=b["request"]
        if change=="rev":source["revision"]="new-names"
        if change=="area":req["work_area"]["state_key"]="different-state"
        if change=="activity":req["activity_key"]="not-selected"
        if change=="as_of":req["as_of"]="2026-02-11"
        if change=="language":req["language"]="hi"
        if change=="withdrawn":source["documents"][0]["status"]="withdrawn"
        if change=="intent":req["founder_confirmed_scope"]=False
        if change=="old-profile":req["expected_profile"]["version"]=22
        r=await f.client.post(CHECK,json=b)
        assert r.status_code==409
        if change=="old-profile":assert r.json()["error"]["code"]=="DESK_PROFILE_REVIEW_REQUIRED" and f.selects==1
        else:assert r.json()["error"]["code"]=="WORK_CATALOGUE_REVIEW_REQUIRED" and f.selects==0


@pytest.mark.asyncio
async def test_partial_expired_and_conflicting_options_never_expose_names(monkeypatch):
    f=Fake(monkeypatch);source=fixture()
    f.app.dependency_overrides[policy.load_catalogue]=lambda:decode(source)
    async with f.client:
        for changes,status in (("partial","incomplete"),("expiry","expired"),("bad","invalid")):
            source=fixture()
            if changes=="partial":source["documents"].pop();source["entries"].pop()
            if changes=="expiry":source["entries"][0]["translations"]["en"]["review_by"]="2026-02-09"
            if changes=="bad":source["entries"].append(deepcopy(source["entries"][0]))
            r=(await load(f)).json()
            assert r["status"]==status and r["release_revision"] is None and r["areas"]==r["activities"]==[]
        assert f.selects==0
