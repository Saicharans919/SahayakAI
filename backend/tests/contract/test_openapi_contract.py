"""Contract tests ensuring backend/openapi.json never drifts from live FastAPI routes."""

import json
from pathlib import Path

import pytest
from httpx import AsyncClient

from app.main import create_app

OPENAPI_PATH = Path(__file__).resolve().parents[2] / "openapi.json"

REQUIRED_V1_PREFIXES = (
    "/v1/auth/",
    "/v1/consents",
    "/v1/context/",
    "/v1/pilot/",
    "/v1/finance/",
    "/v1/compiler/",
    "/v1/ops/",
    "/v1/documents/",
    "/v1/policy/",
    "/v1/connect/",
    "/v1/sync/",
    "/v1/telemetry/",
)


def test_frozen_openapi_json_matches_live_schema() -> None:
    assert OPENAPI_PATH.exists(), (
        "backend/openapi.json missing. Run `uv run python scripts/export_openapi.py`."
    )
    frozen = json.loads(OPENAPI_PATH.read_text(encoding="utf-8"))
    live = create_app().openapi()
    assert frozen == live, "backend/openapi.json drifted from FastAPI routes/schemas!"

    paths = list(frozen["paths"].keys())
    assert "/health" in paths
    for prefix in REQUIRED_V1_PREFIXES:
        assert any(p.startswith(prefix) for p in paths), f"Missing v1 route group {prefix}"


@pytest.mark.asyncio
async def test_phase0_core_endpoints_respond_cleanly(api_client: AsyncClient) -> None:
    health_resp = await api_client.get("/health")
    assert health_resp.status_code == 200
    health = health_resp.json()
    assert health["status"] == "ok"
    assert health["vertical"] == "home_food_micro_entrepreneur"

    rules_resp = await api_client.get("/v1/policy/rules")
    assert rules_resp.status_code == 200
    rules = rules_resp.json()
    assert len(rules) == 11
    assert any(r["rule_code"] == "PMEGP_KVIC_STATUS" and r["status"] == "paused" for r in rules)

    eval_resp = await api_client.post(
        "/v1/policy/evaluate",
        json={"rule_code": "PMEGP_KVIC_STATUS", "facts": {"project_cost_inr": 50000}},
    )
    assert eval_resp.status_code == 200
    assert eval_resp.json()["evaluation"]["outcome"] == "stale_or_paused"

    firewall_resp = await api_client.post(
        "/v1/context/capital-firewall/preview",
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )
    assert firewall_resp.status_code == 200
    assert firewall_resp.json()["business_limit_inr"] == "4000.00"

    telemetry_resp = await api_client.get("/v1/telemetry/summary")
    assert telemetry_resp.status_code == 200
    assert telemetry_resp.json()["pii_scrubbing_active"] is True
