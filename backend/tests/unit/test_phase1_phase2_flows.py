"""End-to-end live DB tests for Phase 1 (PIN lockout, consents, ₹100 practice) & Phase 2 (F02)."""

from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from tests.conftest import live_db_enabled


@pytest.mark.live_db
@pytest.mark.asyncio
async def test_phase1_pin_lockout_recovery_consents_and_practice_isolation(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running.")

    founder = await register_test_founder(display_name="Lakshmi F01", pin="2468")
    headers = founder["headers"]

    # 1. Correct PIN succeeds
    ok_pin = await api_client.post("/v1/auth/pin/verify", headers=headers, json={"pin": "2468"})
    assert ok_pin.status_code == 200
    assert ok_pin.json()["verified"] is True

    # 2. 5 wrong PIN attempts trigger 429 PIN_LOCKED
    for attempt in range(4):
        bad = await api_client.post("/v1/auth/pin/verify", headers=headers, json={"pin": "0000"})
        assert bad.status_code == 401, f"Expected 401 on attempt {attempt + 1}"
    locked = await api_client.post("/v1/auth/pin/verify", headers=headers, json={"pin": "0000"})
    assert locked.status_code == 429
    assert locked.json()["error"]["code"] == "PIN_LOCKED"

    # 3. Password recovery resets lockout & sets new PIN
    recovered = await api_client.post(
        "/v1/auth/pin/recover",
        headers=headers,
        json={"password": founder["password"], "new_pin": "1357"},
    )
    assert recovered.status_code == 200
    recheck = await api_client.post("/v1/auth/pin/verify", headers=headers, json={"pin": "1357"})
    assert recheck.status_code == 200

    # 4. Granular DPDP-aligned consent grant & withdrawal
    grant = await api_client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": "voice_transcription", "action": "grant"},
    )
    assert grant.status_code == 201
    assert grant.json()["status"] == "granted"

    withdraw = await api_client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": "voice_transcription", "action": "withdraw"},
    )
    assert withdraw.status_code == 201
    assert withdraw.json()["status"] == "withdrawn"

    consent_list = await api_client.get("/v1/consents", headers=headers)
    assert consent_list.status_code == 200
    assert "DPDP-aligned" in consent_list.json()["dpdp_notice"]
    assert len(consent_list.json()["consents"]) == 2

    # 5. Fictional ₹100 practice sandbox makes ZERO DB writes to real firewall spent_so_far
    await api_client.post(
        "/v1/context/capital-firewall",
        headers=headers,
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )
    p_prev = (
        await api_client.post(
            "/v1/compiler/preview",
            headers=headers,
            json={
                "action_id": "practice-100",
                "action_type": "expense",
                "amount_inr": "100.00",
                "practice_mode": True,
            },
        )
    ).json()
    p_commit = await api_client.post(
        "/v1/compiler/commit",
        headers=headers,
        json={
            "operation_id": f"op_practice_{uuid4().hex[:10]}",
            "action_id": "practice-100",
            "action_type": "expense",
            "amount_inr": "100.00",
            "expected_record_version": p_prev["expected_record_version"],
            "items": p_prev["items"],
            "expires_at": p_prev["expires_at"],
            "preview_hash": p_prev["preview_hash"],
            "practice_mode": True,
        },
    )
    assert p_commit.status_code == 200
    assert p_commit.json()["practice_mode"] is True
    assert p_commit.json()["committed"] is False
    assert p_commit.json()["transaction_id"] is None

    fw_status = (await api_client.get("/v1/context/capital-firewall", headers=headers)).json()
    assert fw_status["spent_so_far_inr"] == "0.00"
    assert fw_status["remaining_limit_inr"] == "4000.00"


@pytest.mark.live_db
@pytest.mark.asyncio
async def test_phase2_competitors_bounded_options_and_validated_demand(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running.")

    founder = await register_test_founder(display_name="Lakshmi F02")
    headers = founder["headers"]

    # Configure ₹4,000 capital firewall
    await api_client.post(
        "/v1/context/capital-firewall",
        headers=headers,
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )

    # Record 2 founder-observed competitors
    for label, price, cap in [("Raju Mess", "90.00", 20), ("Annapurna Tiffins", "110.00", 15)]:
        obs = await api_client.post(
            "/v1/pilot/competitors",
            headers=headers,
            json={
                "competitor_label": label,
                "item_name": "Lunch Box",
                "observed_price_inr": price,
                "service_radius_km": "2.00",
                "reachable_customers": 60,
                "daily_capacity_bound": cap,
            },
        )
        assert obs.status_code == 201

    demand = (await api_client.get("/v1/pilot/demand-range", headers=headers)).json()
    assert demand["observation_count"] == 2
    assert demand["min_observed_price_inr"] == "90.00"
    assert demand["median_observed_price_inr"] == "100.00"
    assert demand["max_observed_price_inr"] == "110.00"
    assert demand["daily_capacity_cap"] == 15

    # 3 home-food options strictly bounded by 3.5 daily hours & ₹4,000 business limit
    opts = (
        await api_client.post(
            "/v1/pilot/options",
            headers=headers,
            json={"daily_hours_available": "3.5"},
        )
    ).json()
    assert len(opts["options"]) == 3
    for opt in opts["options"]:
        assert Decimal(opt["estimated_startup_inr"]) <= Decimal("4000.00")
        assert Decimal(opt["daily_hours_required"]) <= Decimal("3.50")
