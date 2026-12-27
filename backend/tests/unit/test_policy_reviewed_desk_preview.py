"""Registered desk route with fictional owner, in-process ASGI, fake SELECT and no real sources."""
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import date
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import context, policy
from app.core.exceptions import register_exception_handlers
from app.services.knowledge.blueprint_reconcile import (
    Claim,
    Document,
    Field,
    Review,
    Scope,
    SourceKind,
)
from app.services.policy import reviewed_desk_preview as desk

OWNER, OTHER, PROFILE, NEXT = (UUID(int=i) for i in (130, 131, 132, 133))
ROUTE = "/v1/policy/work-area/desk-preview"
D = date.fromisoformat
S = Scope(Field.RESPONSIBLE_DESK, "civil:demo-state/demo-authority", "activity:repair-bags", "work")
DOC = Document("notice-demo", "Fictional Authority", SourceKind.OFFICIAL, "https://example.invalid/desk-notice",
               "section 7", "te", D("2026-01-01"), "test-only", frozenset({("authority-demo", S)}))
CLAIM = Claim("r2", "authority-demo", S, DOC.id, "Fictional bag repair counter", "text", D("2026-01-02"),
              D("2026-02-24"), D("2026-01-05"), D("2026-01-06"), D("2026-02-20"), Review.REVIEWED, "steward")
SNAP = desk.DeskSnapshot("fixture-rev-2", (DOC,), (CLAIM,))


def body(**changes):
    return {"expected_profile": {"profile_id": str(PROFILE), "version": 23}, "place_role": "work",
            "work_area": {"state_key": "demo-state", "civil_area_key": "demo-authority"},
            "activity_key": "repair-bags", "as_of": "2026-02-10", "founder_confirmed_scope": True,
            "language": "en", **changes}


class Fake:
    def __init__(self, mp):
        self.owner = OWNER
        self.row = SimpleNamespace(id=PROFILE, version=23, unit_label="bag", business_category="custom",
            economic_archetype="make_to_order", status="confirmed", fact_key="business_profile",
            founder_id=OWNER, superseded_by=None)
        self.marker = {"fact_key": "business_profile", "version": 23}
        self.selects = 0
        self.duplicate = False
        self.app = FastAPI()
        self.app.include_router(policy.router, prefix="/v1")
        self.app.dependency_overrides[policy.desk_display_day] = lambda: D("2026-02-10")
        register_exception_handlers(self.app)
        self.app.dependency_overrides[policy.get_current_founder_id] = lambda: self.owner
        mp.setattr(context, "founder_rls_transaction", self.fake_tx)
        def forbidden(*_a, **_kw):
            raise AssertionError("No corpus, model, RAG or trace is part of the desk read.")
        for name in ("load_policy_corpus", "get_domain_pack", "PostRulePolicyRAGExplainer",
                     "get_static_rule_chunks", "record_pipeline_trace"):
            mp.setattr(policy, name, forbidden)
        self.client = AsyncClient(transport=ASGITransport(app=self.app), base_url="http://synthetic")

    @asynccontextmanager
    async def fake_tx(self, owner):
        assert owner == self.owner
        yield self

    async def execute(self, statement):
        assert statement.is_select
        tree = statement.compile(dialect=postgresql.dialect())
        sql = str(tree)
        assert self.owner in tree.params.values()
        assert "founder_context.superseded_by IS NULL" in sql and "audit_events.founder_id = founder_context.founder_id" in sql
        assert "audit_events.entity_id = CAST(founder_context.id AS" in sql and "LEFT OUTER JOIN" in sql
        assert context.TYPED_PROFILE_REVIEW_EVENT in tree.params.values()
        assert "founder_context.fact_value" not in sql and "founder_context.offering_name" not in sql
        self.selects += 1
        pairs = [] if self.row.founder_id != self.owner else [(self.row, self.marker)] * (2 if self.duplicate else 1)
        return SimpleNamespace(all=lambda: pairs)

    def use(self, snap):
        self.app.dependency_overrides[desk.desk_snapshot] = lambda: snap

    async def post(self, **changes):
        return await self.client.post(ROUTE, json=body(**changes))


def no_desk(r):
    assert r.status_code == 200, r.text
    obj = r.json()
    assert obj["state"] == "needs_check" and obj["desk_label"] is None and obj["sources"] == []
    assert obj["action_authorized"] is False and obj["paper_question"].count("?") + obj["paper_question"].count("？") == 1
    assert not {"fee", "eligible", "permission", "contact", "phone", "address", "orders"} & obj.keys()
    return obj


@pytest.mark.asyncio
@pytest.mark.parametrize("lang", ["en","te","hi"])
async def test_default_empty_asks_one_question_in_chosen_language(monkeypatch, lang):
    f = Fake(monkeypatch)
    async with f.client:
        result = no_desk(await f.post(language=lang))
        assert result["snapshot_revision"] == "empty-desk-register-v1" and f.selects == 1
        assert result["work_area"] == body()["work_area"] and result["as_of"] == "2026-02-10"
        assert result["paper_question"] == desk._QUESTIONS[lang][4]


@pytest.mark.asyncio
async def test_only_exact_reviewed_field_and_attribution(monkeypatch):
    f = Fake(monkeypatch)
    f.use(SNAP)
    async with f.client:
        r = await f.post()
        assert r.status_code == 200, r.text
        obj = r.json()
        assert (obj["state"], obj["desk_label"], obj["snapshot_revision"], obj["action_authorized"]) == (
            "evidence_compatible", CLAIM.value, SNAP.revision, False)
        assert obj["sources"] == [dict(claim_revision="r2", original_document=DOC.id, authority=DOC.authority,
            original_url=DOC.original_url, locator="section 7", language="te", published="2026-01-01",
            effective="2026-01-02", expires="2026-02-24", retrieved="2026-01-05", checked="2026-01-06",
            review_by="2026-02-20", permitted_reuse="test-only")]
        assert f.selects == 1
        # An exact profile category or a known selling area is not an authority for the activity/place.
        for overrides in ({"activity_key":"custom"}, {"work_area":{"state_key":"demo-state","civil_area_key":"market"}},
                          {"as_of":"2026-02-21"}, {"as_of":"2025-12-31"}):
            no_desk(await f.post(**overrides))


@pytest.mark.asyncio
@pytest.mark.parametrize("mode", ["withdrawn","retired-translation","different-values","other-institution","wrong-role",
    "wrong-field","uncited","expired","pending","fee-unit"])
async def test_non_authority_is_not_returned(monkeypatch, mode):
    f = Fake(monkeypatch); docs, claims = (DOC,), (CLAIM,)
    if mode == "withdrawn": claims = (replace(CLAIM,state=Review.WITHDRAWN),)
    if mode == "retired-translation":
        claims = (replace(CLAIM,id="v1"),replace(CLAIM,id="v2", state=Review.WITHDRAWN))
    if mode == "different-values": claims += (replace(CLAIM,id="other", value="Conflicting desk"),)
    if mode == "other-institution":
        docs = (replace(DOC, grants=DOC.grants | {("another",S)}),)
        claims += (replace(CLAIM,id="other", entity="another"),)
    if mode in ("wrong-role","wrong-field"):
        scope = replace(S,place_role="delivery") if mode=="wrong-role" else replace(S,field=Field.FEE)
        docs=(replace(DOC,grants=frozenset({(CLAIM.entity,scope)})),); claims=(replace(CLAIM,scope=scope),)
    if mode == "uncited": docs = ()
    if mode == "expired": claims=(replace(CLAIM,expires=D("2026-01-31")),)
    if mode == "pending": claims=(replace(CLAIM,state=Review.PENDING),)
    if mode == "fee-unit": claims=(replace(CLAIM,unit="INR"),)
    f.use(desk.DeskSnapshot("fixture-no-match", docs, claims))
    async with f.client:
        no_desk(await f.post())


@pytest.mark.asyncio
async def test_explicit_work_scope_or_exactly_one_clarifying_question(monkeypatch):
    f = Fake(monkeypatch); f.use(SNAP)
    async with f.client:
        for index, overrides in enumerate(({"work_area":None},{"activity_key":None},{"as_of":None},{"founder_confirmed_scope":False})):
            r=no_desk(await f.post(**overrides))
            assert r["paper_question"] == desk._QUESTIONS["en"][index]
        for overrides in ({"place_role":"selling"}, {"place_role":"delivery"}, {"pin":"500000"}, {"sources":[]},
                          {"original_url":"https://example.invalid"}, {"founder_confirmed_scope":1},
                          {"as_of":"2026-02-30"},{"as_of":1780000000}, {"work_area":{"state_key":"demo-state"}},
                          {"work_area":{"state_key":"demo-state","civil_area_key":"500001"}}):
            assert (await f.post(**overrides)).status_code == 422


@pytest.mark.asyncio
async def test_current_owner_and_exact_unchanged_labels_revision(monkeypatch):
    f=Fake(monkeypatch); f.use(SNAP)
    async with f.client:
        f.row.id=NEXT; f.row.version=24; f.marker={"fact_key":"business_profile","version":24}
        old=await f.post()
        assert old.status_code==409 and old.json()["error"]["code"]=="DESK_PROFILE_REVIEW_REQUIRED"
        fresh={"expected_profile":{"profile_id":str(NEXT),"version":24}}
        assert (await f.post(**fresh)).json()["state"]=="evidence_compatible"
        f.duplicate=True
        assert (await f.post(**fresh)).status_code==409
        f.duplicate=False; f.marker=None
        assert (await f.post(**fresh)).status_code==409
        f.owner=OTHER
        missing=await f.post(**fresh)
        assert missing.status_code==404 and CLAIM.value not in missing.text and str(NEXT) not in missing.text


@pytest.mark.asyncio
async def test_registered_schema_no_source_input_and_auth_boundary(monkeypatch):
    f=Fake(monkeypatch); f.app.dependency_overrides.pop(policy.get_current_founder_id)
    async with f.client:
        assert (await f.post()).status_code==401 and f.selects==0
        api=f.app.openapi()
        assert set(api["paths"])=={ROUTE,"/v1/policy/rules","/v1/policy/evaluate","/v1/policy/screen-all",
            "/v1/policy/work-area/catalogue","/v1/policy/work-area/catalogue/desk-preview",
            "/v1/policy/authority-admit","/v1/policy/channel-claims"}
        req=api["components"]["schemas"]["ReviewedDeskRequest"]
        assert req["additionalProperties"] is False and set(req["required"]) == set(body())
