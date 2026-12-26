"""Synthetic, in-process checks. No real account, competitor data, database or provider."""

from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1 import pilot
from app.core.exceptions import register_exception_handlers
from app.services.pilot import scoring


def make_app(monkeypatch):
    calls = []

    def forbidden(*args, **kwargs):
        calls.append("unexpected dependency")
        pytest.fail("A legacy pilot hold consulted a business dependency")

    for module, name in (
        (pilot, "founder_rls_transaction"),
        (pilot, "get_active_business_profile_in_tx"),
        (pilot, "get_domain_pack"),
        (pilot, "require_domain_enabled"),
        (pilot, "quantize_inr"),
        (pilot, "AuditEvent"),
        (pilot, "CompetitorObservation"),
        (pilot, "compute_bottom_up_demand_range"),
        (pilot, "score_pilot_evidence"),
        (scoring, "generate_domain_options"),
    ):
        monkeypatch.setattr(module, name, forbidden)
    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(pilot.router, prefix="/v1")
    return app, calls


def identity(number):
    def current():
        return UUID(int=number)

    return current


def assert_hold(response, code, private_values):
    assert response.status_code == 428
    body = response.json()
    assert set(body) == {"error"}
    error = body["error"]
    assert error["code"] == code and not error.get("details")
    assert all(error[f"message_{lang}"] for lang in ("en", "te", "hi"))
    assert not any(str(value) in response.text for value in private_values)
    return error


@pytest.mark.asyncio
async def test_observation_is_not_saved_or_promoted(monkeypatch):
    app, calls = make_app(monkeypatch)
    url = "/v1/pilot/competitors"
    sample = {
        "competitor_label": "Fictional stall alpha",
        "item_name": "Paper-only snack",
        "observed_price_inr": "16.75",
        "service_radius_km": "2.00",
        "reachable_customers": 10,
        "daily_capacity_bound": 20,
    }
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.post(url, json=sample)).status_code == 401
        baseline = None
        for owner in (21, 22):
            app.dependency_overrides[pilot.get_current_founder_id] = identity(owner)
            for body in (
                sample,
                {
                    **sample,
                    "competitor_label": "Fictional remote shop",
                    "observed_price_inr": "235",
                },
            ):
                result = assert_hold(
                    await client.post(url, json=body),
                    "COMPETITOR_OBSERVATION_REVIEW_REQUIRED",
                    (body["competitor_label"], body["item_name"], UUID(int=owner)),
                )
                if baseline is None:
                    baseline = result
                assert result == baseline
        assert (
            await client.post(url, json={**sample, "reachable_customers": 0})
        ).status_code == 422
    assert calls == []


@pytest.mark.asyncio
async def test_options_never_use_a_default_cap_or_legacy_observations(monkeypatch):
    app, calls = make_app(monkeypatch)
    url = "/v1/pilot/options"
    base = {"daily_hours_available": "2.5"}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.post(url, json=base)).status_code == 401
        baseline = None
        for owner in (31, 32):
            app.dependency_overrides[pilot.get_current_founder_id] = identity(owner)
            for body in (
                base,
                {**base, "business_limit_inr": None},
                {**base, "business_limit_inr": "0"},
                {**base, "business_limit_inr": "819.37", "business_category": "tuition"},
            ):
                result = assert_hold(
                    await client.post(url, json=body),
                    "PILOT_OPTIONS_EVIDENCE_REQUIRED",
                    (UUID(int=owner), "819.37", "tuition", "4000"),
                )
                if baseline is None:
                    baseline = result
                assert result == baseline
        for invalid in ({"daily_hours_available": "0"}, {**base, "business_limit_inr": "-1"}):
            assert (await client.post(url, json=invalid)).status_code == 422
    assert calls == []
