"""Unsaved quantity pair: one owner-context read, no real database, model or server."""

from contextlib import asynccontextmanager
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1 import finance
from app.core.exceptions import register_exception_handlers


@pytest.mark.asyncio
async def test_pair_uses_one_checked_context_and_returns_deltas_not_save_authority(monkeypatch):
    owner = uuid4()
    profile = SimpleNamespace(
        fact_key="business_profile",
        id=uuid4(),
        version=1,
        status="confirmed",
        business_category="food",
        economic_archetype="make_to_order",
        unit_label="meal",
        offering_name=None,
        entry_mode="start_new",
    )
    cap = SimpleNamespace(
        fact_key="capital_firewall",
        id=uuid4(),
        version=2,
        status="confirmed",
        fact_value={"total_savings_inr": "1500.00", "household_reserve_inr": "1000.00",
                    "business_limit_inr": "500.00"},
    )
    rows, reads, forbidden = [profile, cap], [], []
    witness = {"fact_key": "capital_firewall", "version": cap.version}

    def deny(*args, **kwargs):
        forbidden.append(True)
        pytest.fail("comparison cannot save, run model selection, or write trace")

    class Session:
        async def execute(self, statement):
            assert statement.is_select and "FOR UPDATE" not in str(statement)
            reads.append(str(statement))
            return SimpleNamespace(all=lambda: [(r, witness if r is cap else None) for r in rows])

        add = flush = commit = deny

    @asynccontextmanager
    async def transaction(_):
        yield Session()

    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(finance.router, prefix="/v1")
    monkeypatch.setattr(finance, "founder_rls_transaction", transaction)
    monkeypatch.setattr(finance, "record_pipeline_trace", deny)
    app.dependency_overrides[finance.resolve_model_selection] = deny
    base = {
        "selling_price_per_meal_inr": "100",
        "ingredient_cost_per_meal_inr": "70",
        "daily_meals": 10,
        "founder_hours_per_day": "4",
        "business_category": "food",
    }
    route = "/v1/finance/what-if/compare-quantities"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.post(route, json={})).status_code == 401
        app.dependency_overrides[finance.get_current_founder_id] = lambda: owner

        async def preview():
            reply = await client.post("/v1/finance/what-if/preview", json=base)
            assert reply.status_code == 200
            return reply.json()["review_key"]

        key = await preview()
        payload = {"base": base, "alternative_quantity": 5, "base_review_key": key}
        reads.clear()
        result = await client.post(route, json=payload)
        assert result.status_code == 200, result.text
        out = result.json()
        assert len(reads) == 1 and out["saved"] is False and out["unit_label"] == "meal"
        assert out["reviewed_business_limit_inr"] == "500.00"
        assert (
            out["base"]["working_capital_needed_inr"] == "700.00"
            and out["base"]["exceeds_business_limit"]
        )
        assert (
            out["alternate"]["working_capital_needed_inr"] == "350.00"
            and not out["alternate"]["exceeds_business_limit"]
        )
        assert (
            out["base"]["unit_contribution_margin_inr"]
            == out["alternate"]["unit_contribution_margin_inr"]
            == "30.00"
        )
        assert (
            out["working_capital_delta_inr"] == "-350.00"
            and out["projected_profit_delta_inr"] == "-150.00"
        )
        assert "scenario_id" not in result.text and "review_key" not in result.text
        assert (
            await client.post(route, json={**payload, "alternative_quantity": 10})
        ).status_code == 422
        assert (
            await client.post(route, json={**payload, "alternative_quantity": True})
        ).status_code == 422
        assert (
            await client.post(route, json={**payload, "base": {**base, "cancelled_orders": 7}})
        ).status_code == 422
        assert (
            await client.post(route, json={**payload, "base": {**base, "unit_label": "box"}})
        ).status_code == 409
        assert (
            await client.post(
                route, json={**payload, "base": {**base, "selling_price_per_meal_inr": "101"}}
            )
        ).status_code == 409
        cap.version += 1
        assert (await client.post(route, json=payload)).status_code == 409
        # The founder explicitly re-reviewed this new budget version.
        witness["version"] = cap.version
        payload["base_review_key"] = await preview()
        owner = uuid4()
        assert (await client.post(route, json=payload)).status_code == 409
        rows.remove(cap)
        assert (await client.post(route, json=payload)).status_code == 409
        rows.append(cap)
        profile.business_category = "tuition"
        profile.economic_archetype = "service_time"
        profile.unit_label = "session"
        profile.version += 1
        base.update(
            business_category="tuition",
            daily_meals=8,
            founder_hours_per_day="4",
            hours_per_unit="1",
        )
        paired = await client.post(
            route,
            json={
                "base": base,
                "base_review_key": await preview(),
                "alternative_quantity": 2,
            },
        )
        assert paired.status_code == 200, paired.text
        result = paired.json()
        assert result["base"]["planned_units"] == 8
        assert result["base"]["projected_fulfilled_units"] == 4
        assert result["base"]["time_capacity_limited"] is True
        assert result["alternate"]["projected_fulfilled_units"] == 2
        assert result["alternate"]["time_capacity_limited"] is False
        assert not forbidden
