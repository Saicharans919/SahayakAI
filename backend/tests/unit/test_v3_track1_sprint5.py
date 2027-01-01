"""Blueprint v3 Track 1 Sprint 5 tests: 5-catchment PINs, audience parity, boundary stops & drills."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient

from app.core.config import get_settings
from app.services.location.pincode_router import resolve_pincode_offices
from scripts.verify_release_drills import check_pinned_sha256_files, run_all_drills
from tests.conftest import live_db_enabled

requires_live_db = pytest.mark.skipif(
    not live_db_enabled(),
    reason="Set RUN_LIVE_DB_TESTS=1 to run live PostgreSQL Sprint 5 tests.",
)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("pin", "expected_code", "expected_area", "expected_candidate_only"),
    [
        ("500020", "HYDERABAD_METRO_DISTRICT_BOUNDARY", "metro", False),
        ("500081", "HYDERABAD_METRO_DISTRICT_BOUNDARY", "metro", False),
        ("506001", "WARANGAL_HANUMAKONDA_BOUNDARY", "unknown", True),
        ("520001", "VIJAYAWADA_VMC_NTR_BOUNDARY", "unknown", True),
        ("521108", "VIJAYAWADA_VMC_NTR_BOUNDARY", "unknown", True),
        ("523316", "MARKAPURAM_NO_PRAKASAM_INHERITANCE", "unknown", True),
        ("518001", "KURNOOL_CITY_MANDAL_BOUNDARY", "unknown", True),
    ],
)
@pytest.mark.parametrize("lang", ["te", "hi", "en"])
async def test_five_catchment_boundary_disambiguation_localized(
    monkeypatch: pytest.MonkeyPatch,
    pin: str,
    expected_code: str,
    expected_area: str,
    expected_candidate_only: bool,
    lang: str,
) -> None:
    async def _no_net(_pin: str):
        return None

    monkeypatch.setattr("app.services.location.pincode_router._lookup_india_post", _no_net)

    proposal = await resolve_pincode_offices(
        pincode=pin,
        business_category="retail_vending",
        language_code=lang,
    )
    assert proposal.catchment_disambiguation_required is True
    assert proposal.jurisdiction_warning_code == expected_code
    assert proposal.catchment_boundary_note.strip() != ""
    assert proposal.area_classification == expected_area
    assert proposal.candidate_only is expected_candidate_only

    if expected_code == "MARKAPURAM_NO_PRAKASAM_INHERITANCE":
        note_low = proposal.catchment_boundary_note.lower()
        if lang == "en":
            assert "markapuram" in note_low and "prakasam" in note_low
        elif lang == "te":
            assert "మార్కాపురం" in proposal.catchment_boundary_note
            assert "ప్రకాశం" in proposal.catchment_boundary_note
        else:
            assert "मरकापुरम" in proposal.catchment_boundary_note
            assert "प्रकाशम" in proposal.catchment_boundary_note


@pytest.mark.asyncio
@pytest.mark.parametrize("pin", ["110001", "400001", "823001"])
async def test_non_catchment_pins_do_not_trigger_catchment_warning(
    monkeypatch: pytest.MonkeyPatch,
    pin: str,
) -> None:
    async def _no_net(_pin: str):
        return None

    monkeypatch.setattr("app.services.location.pincode_router._lookup_india_post", _no_net)
    proposal = await resolve_pincode_offices(pincode=pin, business_category="custom", language_code="en")
    assert proposal.catchment_disambiguation_required is False
    assert proposal.catchment_boundary_note == ""
    assert proposal.jurisdiction_warning_code is None


@pytest.mark.asyncio
async def test_postal_state_is_not_tax_applicability(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A prefix is not an operating state or a reviewed registration rule.
    async def _no_net(_pin: str):
        return None

    monkeypatch.setattr("app.services.location.pincode_router._lookup_india_post", _no_net)
    fallback_prop = await resolve_pincode_offices(
        pincode="518001", business_category="retail_vending", language_code="en"
    )
    assert fallback_prop.source == "postal_prefix_fallback"
    assert "state where you do business" in fallback_prop.gst_threshold_note
    assert "40 lakh" not in fallback_prop.gst_threshold_note.lower()

    # Confirmed postal metadata still cannot establish the business facts or any current threshold.
    async def _ap_info(_pin: str):
        return {"locality": "Kurnool", "district": "Kurnool", "state": "Andhra Pradesh"}

    monkeypatch.setattr("app.services.location.pincode_router._lookup_india_post", _ap_info)
    goods_prop = await resolve_pincode_offices(
        pincode="518001", business_category="retail_vending", language_code="en"
    )
    assert goods_prop.source == "india_post_api"
    assert goods_prop.state == "Andhra Pradesh"
    assert goods_prop.gst_threshold_note == fallback_prop.gst_threshold_note

    service_prop = await resolve_pincode_offices(
        pincode="518001", business_category="tailoring", language_code="en"
    )
    assert service_prop.state == "Andhra Pradesh"
    assert service_prop.gst_threshold_note == goods_prop.gst_threshold_note
    assert "₹" not in service_prop.gst_threshold_note


def _minimal_receipt_payload() -> dict:
    return {
        "as_of": date(2026, 6, 1).isoformat(),
        "business_category": "custom",
        "work_place": "Kurnool",
        "sell_place": "Kurnool",
        "summary": "Review tile purchase before committing cash.",
        "cheapest_safe_next_step": "Confirm buyer advance before ordering stock.",
        "facts": [
            {"key": "owned_tools", "label": "Basic hand tools", "status": "confirmed", "independent_of_quotes": True}
        ],
        "quote_lines": [],
        "language_code": "en",
    }


def _minimal_withdraw_payload() -> dict:
    return {
        "build_request": {
            "as_of": date(2026, 6, 1).isoformat(),
            "business_category": "custom",
            "work_place": "Kurnool",
            "sell_place": "Kurnool",
            "summary": "Review tile purchase before committing cash.",
            "cheapest_safe_next_step": "Confirm buyer advance before ordering stock.",
            "facts": [
                {
                    "key": "owned_tools",
                    "label": "Basic hand tools",
                    "status": "confirmed",
                    "independent_of_quotes": True,
                }
            ],
            "quote_lines": [
                {
                    "quote_id": "q-1",
                    "label": "Tile quote",
                    "amount_paise": 252000,
                    "issued_on": date(2026, 5, 1).isoformat(),
                    "required": True,
                }
            ],
            "language_code": "en",
        },
        "withdrawn_quote_ids": ["q-1"],
        "as_of": date(2026, 6, 1).isoformat(),
    }


def _minimal_bridge_payload() -> dict:
    return {
        "offer_summary": "Home repair kit",
        "business_category": "care_repair",
        "work_place": "Kurnool",
        "sell_place": "Kurnool",
        "available_business_cash_paise": 200000,
        "cash_commitments_paise": 0,
        "commitments_complete": True,
        "units_offered": 10,
        "unit_price_paise": 15000,
        "unit_cost_paise": 10000,
        "units_paid_cash": 6,
        "units_paid_digital": 2,
        "units_unpaid": 2,
        "as_of": date(2026, 6, 1).isoformat(),
        "language_code": "en",
    }


def _minimal_scenario_payload() -> dict:
    return {
        "cash_ceiling": {
            "pool": "business_only",
            "total_paise": 200000,
            "commitments_paise": 0,
            "commitments_complete": True,
        }
    }


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("path", "payload_fn"),
    [
        ("/v1/decisions/receipt", _minimal_receipt_payload),
        ("/v1/decisions/receipt/withdraw-check", _minimal_withdraw_payload),
        ("/v1/decisions/rehearsal-bridge", _minimal_bridge_payload),
        ("/v1/finance/scenario-estimate", _minimal_scenario_payload),
    ],
)
async def test_audience_gate_parity_on_decisions_and_finance(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
    path: str,
    payload_fn,
) -> None:
    # Default backward-compatible mode: explicit child/unknown/invalid rejected with 403
    for bad_aud in ("child", "unknown", "invalid_value"):
        resp = await api_client.post(
            path,
            json=payload_fn(),
            headers={"X-Sahayak-Audience": bad_aud},
        )
        assert resp.status_code == 403, f"{path} allowed {bad_aud}: {resp.text}"
        assert resp.json()["error"]["code"] == "AUDIENCE_RESTRICTED"

    # Strict explicit audience gate mode: omitted header blocked; adult allowed
    monkeypatch.setenv("REQUIRE_EXPLICIT_AUDIENCE_GATE", "true")
    get_settings.cache_clear()
    try:
        omitted = await api_client.post(path, json=payload_fn())
        assert omitted.status_code == 403
        assert omitted.json()["error"]["code"] == "AUDIENCE_RESTRICTED"

        adult_ok = await api_client.post(
            path,
            json=payload_fn(),
            headers={"X-Sahayak-Audience": "adult"},
        )
        assert adult_ok.status_code == 200, adult_ok.text
    finally:
        monkeypatch.delenv("REQUIRE_EXPLICIT_AUDIENCE_GATE", raising=False)
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_direct_http_beta_language_and_egress_stop_enforcement(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # ENABLE_BETA_LANGUAGES=false strictly rejects kn/ta/ml on register
    for beta_lang in ("kn", "ta", "ml"):
        resp = await api_client.post(
            "/v1/auth/register",
            json={
                "phone": f"97776665{ord(beta_lang[0])}",
                "display_name": "Beta Block",
                "password": "password123",
                "preferred_language": beta_lang,
            },
        )
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "feature_disabled"

    # EMERGENCY_STOP_EGRESS=true blocks adult cofounder egress via direct HTTP
    monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "true")
    get_settings.cache_clear()
    try:
        stopped = await api_client.post(
            "/v1/cofounder/turn",
            json={"message": "Help me start a tailor shop", "language_code": "en"},
            headers={"X-Sahayak-Audience": "adult"},
        )
        assert stopped.status_code == 503
        assert stopped.json()["error"]["code"] == "EMERGENCY_STOP_ACTIVE"
    finally:
        monkeypatch.delenv("EMERGENCY_STOP_EGRESS", raising=False)
        get_settings.cache_clear()


@requires_live_db
@pytest.mark.asyncio
async def test_direct_http_pilot_fail_closed_and_emergency_write_stop(
    api_client: AsyncClient,
    register_test_founder,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = await register_test_founder(display_name="Sprint5 Guard")
    headers = user["headers"]

    # Pilot mutating/generating legacy endpoints remain fail-closed (428)
    comp = await api_client.post(
        "/v1/pilot/competitors",
        headers=headers,
        json={
            "competitor_label": "Shop A",
            "item_name": "Unit",
            "observed_price_inr": "100.00",
            "service_radius_km": "2.0",
            "reachable_customers": 20,
            "daily_capacity_bound": 10,
        },
    )
    assert comp.status_code == 428

    opts = await api_client.post(
        "/v1/pilot/options",
        headers=headers,
        json={"business_category": "custom", "daily_hours_available": "4", "business_limit_inr": "5000"},
    )
    assert opts.status_code == 428

    exp = await api_client.post(
        "/v1/pilot/experiments",
        headers=headers,
        json={
            "business_category": "custom",
            "option_title": "Test batch",
            "duration_days": 7,
            "spend_cap_inr": "1000.00",
            "item_price_inr": "150.00",
            "menu_items_te": ["యూనిట్"],
        },
    )
    assert exp.status_code == 428

    # EMERGENCY_STOP_WRITES=true blocks venture-case creation
    monkeypatch.setenv("EMERGENCY_STOP_WRITES", "true")
    get_settings.cache_clear()
    try:
        blocked = await api_client.post(
            "/v1/venture-cases",
            headers={**headers, "X-Sahayak-Audience": "adult"},
            json={"label": "Blocked Write", "business_category": "custom"},
        )
        assert blocked.status_code == 503
        assert blocked.json()["error"]["code"] == "EMERGENCY_STOP_ACTIVE"
    finally:
        monkeypatch.delenv("EMERGENCY_STOP_WRITES", raising=False)
        get_settings.cache_clear()


def test_release_drill_pinned_sha256_helper() -> None:
    res = check_pinned_sha256_files()
    assert res.passed is True, res.detail
    assert res.metadata["checked_count"] == 6


@requires_live_db
@pytest.mark.asyncio
async def test_release_drills_all_pass_live_db() -> None:
    results = await run_all_drills()
    assert len(results) == 5
    for result in results:
        assert result.passed is True, f"{result.name} failed: {result.detail}"
