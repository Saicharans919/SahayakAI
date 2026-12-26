"""Synthetic in-process finance authority tests: no live storage, providers or listeners."""

from contextlib import asynccontextmanager
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1 import finance
from app.core.exceptions import register_exception_handlers


@pytest.mark.asyncio
async def test_unsaved_projection_and_optional_guarded_legacy_save(monkeypatch):
    owner = uuid4()
    business = SimpleNamespace(
        id=uuid4(),
        fact_key="business_profile",
        status="confirmed",
        version=1,
        business_category="food",
        economic_archetype="make_to_order",
        unit_label="meal",
        offering_name=None,
        entry_mode="start_new",
    )
    limit = SimpleNamespace(
        id=uuid4(),
        fact_key="capital_firewall",
        status="confirmed",
        version=2,
        fact_value={"total_savings_inr": "2000.00", "household_reserve_inr": "800.00",
                    "business_limit_inr": "1200.00"},
    )
    rows = [business, limit]
    witness = {"fact_key": "capital_firewall", "version": limit.version}
    written, traces, queries = [], [], []
    saved_id = uuid4()

    class Session:
        async def execute(self, query):
            assert query.is_select
            queries.append(str(query))
            return SimpleNamespace(
                all=lambda: [(r, witness if r is limit else None) for r in rows],
                scalar_one_or_none=lambda: limit,
            )

        def add(self, obj):
            written.append(obj)

        async def flush(self):
            written[-1].id = saved_id

    @asynccontextmanager
    async def transaction(founder):
        assert founder == owner
        yield Session()

    async def legacy_profile(*_):
        return "food", "make_to_order", "meal", None, "start_new"

    async def ensure_owner(*_):
        return None

    app = FastAPI()
    app.include_router(finance.router, prefix="/v1")
    register_exception_handlers(app)
    app.dependency_overrides[finance.get_current_founder_id] = lambda: owner

    def forbid_models():
        pytest.fail("A preview cannot request model selection")

    app.dependency_overrides[finance.resolve_model_selection] = forbid_models
    monkeypatch.setattr(finance, "founder_rls_transaction", transaction)
    monkeypatch.setattr(finance, "ensure_founder_exists_in_tx", ensure_owner)
    monkeypatch.setattr(finance, "get_active_business_profile_in_tx", legacy_profile)
    monkeypatch.setattr(finance, "record_pipeline_trace", lambda **kw: traces.append(kw))
    url = "/v1/finance/what-if"
    body = {
        "selling_price_per_meal_inr": "100",
        "ingredient_cost_per_meal_inr": "70",
        "daily_meals": 10,
        "founder_hours_per_day": "4",
    }
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        preview = await client.post(url + "/preview", json=body)
        assert preview.status_code == 200, preview.text
        result = preview.json()
        assert result["saved"] is False and "scenario_id" not in result
        assert result["actual_profit_inr"] == "300.00"
        key = result["review_key"]
        assert key and len(queries) == 1 and "FOR UPDATE" not in queries[-1]
        assert not written and not traces
        rows.remove(limit)
        missing = await client.post(url + "/preview", json=body)
        assert missing.status_code == 409 and not written and not traces
        rows.append(limit)
        app.dependency_overrides[finance.resolve_model_selection] = lambda: SimpleNamespace(
            llm_model="mock",
            asr_model="mock",
            tts_model="mock",
            vlm_model="mock",
        )
        header = {"If-Match": '"' + key + '"'}
        altered = await client.post(url, json={**body, "daily_meals": 11}, headers=header)
        assert altered.status_code == 409 and not written and not traces
        limit.version += 1
        stale = await client.post(url, json=body, headers=header)
        assert (
            stale.status_code == 409
            and stale.json()["error"]["code"] == "WHAT_IF_CONTEXT_REVIEW_REQUIRED"
        )
        assert not written and not traces
        # A separately reviewed revision has its own writer witness.
        witness["version"] = limit.version
        fresh = (await client.post(url + "/preview", json=body)).json()
        saved = await client.post(
            url, json=body, headers={"If-Match": '"' + fresh["review_key"] + '"'}
        )
        assert saved.status_code == 200, saved.text
        assert "FOR UPDATE" in queries[-1]
        assert saved.json()["scenario_id"] == str(saved_id)
        assert saved.json()["actual_profit_inr"] == fresh["actual_profit_inr"]
        assert len(written) == 2 and len(traces) == 1
        # The historical headerless client must review its scenario before it can save.
        old = await client.post(url, json=body)
        assert old.status_code == 428 and old.json()["error"]["code"] == "WHAT_IF_PREVIEW_REQUIRED"
        assert len(written) == 2 and len(traces) == 1
