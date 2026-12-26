"""Saved scenarios need one exact, current preview; synthetic in-process routes only."""

from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from test_finance_cap_witness import Facts

from app.api.v1 import context, finance
from app.core.exceptions import register_exception_handlers

URL = "/v1/finance/what-if"
BODY = {"selling_price_per_meal_inr": "100", "ingredient_cost_per_meal_inr": "70",
        "daily_meals": 10, "founder_hours_per_day": "4"}


def app(auth=None):
    a = FastAPI()
    a.include_router(finance.router, prefix="/v1")
    a.include_router(context.router, prefix="/v1")
    register_exception_handlers(a)
    if auth is not None:
        a.dependency_overrides[finance.get_current_founder_id] = auth
    # Metadata dependency only. No model or provider.
    a.dependency_overrides[finance.resolve_model_selection] = lambda: SimpleNamespace(
        llm_model="stub", asr_model="stub", tts_model="stub", vlm_model="stub")
    return a


@pytest.mark.asyncio
@pytest.mark.parametrize("raw", [[], [""], ["    "], ["*"], ["W/" + '"' + "a"*64 + '"'],
                                 ["unquoted"], ['"'+"a"*64+'", *'], ['"'+"a"*64+'"', "*"]])
async def test_missing_or_nonspecific_review_holds_before_domain_access(monkeypatch, raw):
    who = UUID(int=1)
    def forbidden(*args, **kwargs):
        pytest.fail("header without a specific review must not reach any account/projection/persistence code")
    for name in ("founder_rls_transaction", "ensure_founder_exists_in_tx", "_review_context",
                 "get_domain_pack", "_project", "record_pipeline_trace"):
        monkeypatch.setattr(finance, name, forbidden)
    async with AsyncClient(transport=ASGITransport(app=app(lambda: who)), base_url="http://fixture") as c:
        for owner in (UUID(int=1), UUID(int=2)):
            who = owner
            resp = await c.post(URL, json=BODY, headers=[("If-Match", val) for val in raw])
            assert resp.status_code == 428 and resp.json()["error"]["code"] == "WHAT_IF_PREVIEW_REQUIRED"
            assert "scenario_id" not in resp.text and str(who) not in resp.text


@pytest.mark.asyncio
async def test_auth_and_body_validation_precede_held_save(monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("invalid request attempted database access")
    monkeypatch.setattr(finance, "founder_rls_transaction", forbidden)
    async with AsyncClient(transport=ASGITransport(app=app()), base_url="http://fixture") as c:
        assert (await c.post(URL, json=BODY)).status_code == 401
    async with AsyncClient(transport=ASGITransport(app=app(lambda: UUID(int=1))), base_url="http://fixture") as c:
        assert (await c.post(URL, json={})).status_code == 422
        assert (await c.post(URL, json=BODY, headers={"If-Match": "x"*200})).status_code == 422


class LocalScenarios(Facts):
    def __init__(self):
        super().__init__()
        self.saved = []

    def add(self, obj):
        if isinstance(obj, finance.FinancialScenario):
            assert obj.founder_id == self.active == self.owner
            obj.id = UUID(int=1000+len(self.saved))
            self.saved.append(obj)
        else:
            super().add(obj)


@pytest.mark.asyncio
async def test_unsaved_pair_is_not_an_approval_and_only_current_snapshot_saves(monkeypatch):
    data, traces = LocalScenarios(), []
    a = app(lambda: data.owner)
    for mod in (context, finance):
        monkeypatch.setattr(mod, "founder_rls_transaction", data.tx)
    async def owner_read(session, owner):
        assert session is data and owner == data.active
    monkeypatch.setattr(finance, "ensure_founder_exists_in_tx", owner_read)
    monkeypatch.setattr(finance, "record_pipeline_trace", lambda **kw: traces.append(kw))
    async with AsyncClient(transport=ASGITransport(app=a), base_url="http://fixture") as c:
        async def cap(savings):
            res = await c.post("/v1/context/capital-firewall", json={
                "total_savings_inr": savings, "household_reserve_inr":"0.00"})
            assert res.status_code == 200
        async def preview():
            res = await c.post(URL+"/preview", json=BODY)
            assert res.status_code == 200 and not res.json()["saved"]
            assert res.json()["actual_profit_inr"] == "300.00"
            return res.json()["review_key"]
        await cap("15000.00")
        old = await preview()
        pair = await c.post(URL+"/compare-quantities", json={"base":BODY, "base_review_key":old, "alternative_quantity":3})
        assert pair.status_code==200 and pair.json()["saved"] is False
        assert "review_key" not in pair.json() and len(data.audits)==1 and not data.saved and not traces
        await cap("0.00")
        stale = await c.post(URL, json=BODY, headers={"If-Match": f'"{old}"'})
        assert stale.status_code == 409 and stale.json()["error"]["code"] == "WHAT_IF_CONTEXT_REVIEW_REQUIRED"
        assert not data.saved and len(data.audits)==2 and not traces
        fresh = await preview()
        assert fresh != old
        changed = await c.post(URL, json={**BODY, "daily_meals": 11}, headers={"If-Match":f'"{fresh}"'})
        assert changed.status_code == 409 and not data.saved and not traces
        out = await c.post(URL, json=BODY, headers={"If-Match":f'"{fresh}"'})
        assert out.status_code == 200 and out.json()["scenario_id"] == str(data.saved[0].id)
        assert out.json()["actual_profit_inr"] == "300.00" and out.json()["exceeds_business_limit"]
        assert len(data.saved)==1 and len(data.audits)==3 and len(traces)==1
