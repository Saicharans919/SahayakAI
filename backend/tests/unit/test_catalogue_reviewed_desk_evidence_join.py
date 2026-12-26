"""Current catalogue selection, owner witness, fixed release, field reconciler: fake ASGI only."""
from copy import deepcopy
from types import SimpleNamespace

import pytest
from test_policy_reviewed_desk_preview import SNAP, Fake
from test_reviewed_desk_evidence import binary, child
from test_reviewed_desk_evidence import fixture as notice
from test_work_catalogue_desk_api import CHECK, DAY, chosen, decode, load
from test_work_catalogue_desk_api import fixture as names

from app.api.v1 import policy
from app.services.knowledge import reviewed_desk_evidence as evidence


def setup(mp):
    f = Fake(mp)
    f.app.dependency_overrides[policy.load_catalogue] = lambda: decode(names())
    return f


def release_source(mp, f, contents):
    calls = []
    def read():
        # Captures when the real loader actually reads the fixed packaged asset.
        calls.append(f.selects)
        return binary(contents())
    def resource(name):
        assert name == "reviewed_desk_evidence.v1.json"
        return SimpleNamespace(read_bytes=read)
    mp.setattr(evidence, "files", lambda pkg: SimpleNamespace(joinpath=resource))
    return calls


def held_response(r, expected_question=None):
    assert r.status_code == 200, r.text
    obj = r.json()["desk"]
    assert obj["state"] == "needs_check" and obj["sources"] == [] and obj["desk_label"] is None
    assert obj["action_authorized"] is False
    if expected_question is not None:
        assert obj["paper_question"] == expected_question
    return obj


@pytest.mark.asyncio
async def test_default_packaged_empty_does_not_supply_a_desk_for_known_words(monkeypatch):
    f = setup(monkeypatch)
    async with f.client:
        req = chosen((await load(f)).json())
        obj = held_response(await f.client.post(CHECK,json=req))
        assert obj["snapshot_revision"].startswith("empty-desk-evidence-v1:")
        assert f.selects == 1
        old = (await f.post()).json()
        assert old["snapshot_revision"] == "empty-desk-register-v1" and old["desk_label"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize(("lang","title"), [("en","Municipal Registration Desk"),
    ("te","నగర నమోదు కేంద్రం"),("hi","नगर पंजीकरण कक्ष")])
async def test_public_titles_as_reviewed_and_wire_bounded_before_consent_to_act(monkeypatch, lang, title):
    f = setup(monkeypatch)
    src = notice()
    src["revision"] = "r"*36
    doc = src["documents"][0]
    doc["language"] = lang
    doc["grants"][0]["public_desk_labels"][0].update(language=lang,title=title)
    calls = release_source(monkeypatch,f,lambda: src)
    f.use(SNAP)  # proves the legacy raw dependency does NOT feed the catalogue-backed endpoint
    async with f.client:
        req = chosen((await load(f,lang)).json())
        assert calls == [] and f.selects == 0
        r = await f.client.post(CHECK,json=req)
        assert r.status_code == 200 and calls == [1]
        envelope = r.json(); obj = envelope["desk"]
        assert envelope["catalogue"] == req["catalogue"] and obj["profile_basis"] == req["request"]["expected_profile"]
        assert obj["as_of"] == DAY and obj["state"] == "evidence_compatible" and obj["desk_label"] == title
        assert len(obj["snapshot_revision"]) == 101 and obj["action_authorized"] is False
        assert all(s["authority"] == doc["authority_label"] for s in obj["sources"]) and len(obj["sources"]) == 1
        raw = await f.post(language=lang)
        assert raw.json()["desk_label"] == "Fictional bag repair counter" and calls == [1]


@pytest.mark.asyncio
async def test_early_holds_never_read_the_evidence_package(monkeypatch):
    f = setup(monkeypatch)
    calls = release_source(monkeypatch,f,notice)
    async with f.client:
        req = chosen((await load(f)).json())
        bad = deepcopy(req); bad["catalogue"]["release_revision"] = "old-options"
        assert (await f.client.post(CHECK,json=bad)).status_code == 422 and not calls and f.selects == 0
        bad["catalogue"]["release_revision"] = "old:" + "0"*64
        result = await f.client.post(CHECK,json=bad)
        assert result.status_code == 409 and result.json()["error"]["code"] == "WORK_CATALOGUE_REVIEW_REQUIRED"
        assert calls == [] and f.selects == 0
        bad = deepcopy(req); bad["request"]["expected_profile"]["version"] -= 1
        result = await f.client.post(CHECK,json=bad)
        assert result.status_code == 409 and result.json()["error"]["code"] == "DESK_PROFILE_REVIEW_REQUIRED"
        assert calls == [] and f.selects == 1
        del f.app.dependency_overrides[policy.get_current_founder_id]
        assert (await f.client.post(CHECK,json=req)).status_code == 401 and calls == [] and f.selects == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("change", ["inactive", "expired", "withdrawn", "private", "conflict", "different-role"])
async def test_latest_release_must_not_reuse_yesterdays_desk(monkeypatch, change):
    f = setup(monkeypatch)
    src = notice()
    calls = release_source(monkeypatch,f,lambda: src)
    async with f.client:
        req = chosen((await load(f)).json())
        first = (await f.client.post(CHECK,json=req)).json()["desk"]
        assert first["state"] == "evidence_compatible" and calls == [1]
        question = first["paper_question"]
        if change == "inactive": src["valid_through"] = "2026-02-09"
        elif change == "expired": child(src)["expires"] = "2026-02-09"
        elif change == "withdrawn": child(src,state="withdrawn")
        elif change == "private": src["documents"][0]["grants"][0]["public_desk_labels"][0]["title"]="My home address is Fictional Lane"
        elif change == "conflict": child(src,supersedes=())
        elif change == "different-role": src["claims"][0]["scope"]["place_role"] = "delivery"
        later = held_response(await f.client.post(CHECK,json=req),question)
        assert f.selects == 2 and calls == [1,2] and first["desk_label"] not in str(later)
