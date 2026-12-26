"""No live authentication, database, providers, or network. All inputs are fictional."""

from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1 import pilot
from app.core.exceptions import register_exception_handlers
from app.services.pilot import scoring


@pytest.mark.asyncio
async def test_legacy_pilot_launch_stays_closed_for_paid_unpaid_and_default(monkeypatch):
    calls = []

    def identity(value):
        def current():
            return value

        return current

    def forbidden(*args, **kwargs):
        calls.append("unexpected backend call")
        pytest.fail("Pilot launch invoked a forbidden dependency")

    for name in (
        "founder_rls_transaction",
        "get_active_business_profile_in_tx",
        "require_domain_enabled",
        "get_domain_pack",
        "quantize_inr",
        "PilotExperiment",
        "AuditEvent",
        "score_pilot_evidence",
    ):
        monkeypatch.setattr(pilot, name, forbidden)
    monkeypatch.setattr(scoring, "build_seven_day_pilot_kit", forbidden)
    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(pilot.router, prefix="/v1")
    url = "/v1/pilot/experiments"
    body = {
        "option_title": "Fictional paper trial",
        "spend_cap_inr": "10.00",
        "item_price_inr": "2.00",
        "menu_items_te": ["sample"],
    }
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.post(url, json=body)).status_code == 401
        expected = None
        for _ in range(2):
            owner = uuid4()
            app.dependency_overrides[pilot.get_current_founder_id] = identity(owner)
            for choice in ({}, {"accepts_paid_orders": False}, {"accepts_paid_orders": True}):
                response = await client.post(url, json={**body, **choice})
                assert response.status_code == 428
                error = response.json()["error"]
                assert error["code"] == "PILOT_LAUNCH_REVIEW_REQUIRED"
                assert error["message_en"] and error["message_te"] and error["message_hi"]
                assert not error.get("details")
                assert (
                    str(owner) not in response.text and "Fictional paper trial" not in response.text
                )
                if expected is None:
                    expected = error
                assert error == expected
        assert (await client.post(url, json={**body, "item_price_inr": "0"})).status_code == 422
    assert calls == []
