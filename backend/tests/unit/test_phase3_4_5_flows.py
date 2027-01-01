"""End-to-end live DB tests covering Phase 3 (F03), Phase 4 (F04), and Phase 5 (F05)."""

import base64
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from tests.conftest import live_db_enabled


@pytest.mark.live_db
@pytest.mark.asyncio
async def test_phase3_cash_vs_profit_advances_owner_draw_and_debt_flag(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running.")

    founder = await register_test_founder(display_name="Lakshmi F03")
    headers = founder["headers"]

    # 10 meals @ ₹100 (₹1,000 rev), ₹60 cost (₹600 opex) -> actual profit = ₹400
    # Customer advance ₹300 (liability -> cash +300, profit unchanged!)
    # Owner draw ₹250 (not operating expense -> cash -250, profit unchanged!)
    # Credit sales ₹150 unpaid (cash -150, profit unchanged!)
    # Cash on Hand = (1000 - 150) + 300 - 600 - 250 = ₹300.00 vs Actual Profit = ₹400.00
    bp_payload = {
        "business_category": "food",
        "entry_mode": "start_new",
        "offering_name": "Tiffins",
        "unit_label": "meal",
        "daily_hours": "4",
        "skills": ["cooking"],
        "equipment": ["stove"],
    }
    bp_prev = (
        await api_client.post(
            "/v1/context/business-profile/preview",
            headers=headers,
            json=bp_payload,
        )
    ).json()
    await api_client.post(
        "/v1/context/business-profile/checked-save",
        headers={**headers, "If-Match": f'"{bp_prev["review_key"]}"'},
        json=bp_payload,
    )
    await api_client.post(
        "/v1/context/capital-firewall",
        headers=headers,
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )
    wi_payload = {
        "selling_price_per_meal_inr": "100.00",
        "ingredient_cost_per_meal_inr": "60.00",
        "daily_meals": 10,
        "founder_hours_per_day": "4",
        "customer_advances_inr": "300.00",
        "credit_sales_unpaid_inr": "150.00",
        "owner_draw_inr": "250.00",
        "proposed_monthly_emi_inr": "6000.00",
    }
    wi_prev = (
        await api_client.post("/v1/finance/what-if/preview", headers=headers, json=wi_payload)
    ).json()
    resp = await api_client.post(
        "/v1/finance/what-if",
        headers={**headers, "If-Match": f'"{wi_prev["review_key"]}"'},
        json=wi_payload,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["actual_profit_inr"] == "400.00"
    assert body["cash_on_hand_inr"] == "300.00"
    assert body["customer_advances_liability_inr"] == "300.00"
    assert body["owner_draw_inr"] == "250.00"
    assert body["hourly_earnings_inr"] == "100.00"
    # Monthly profit ~ 400*26 = ₹10,400; ₹6,000 EMI > 40% -> flagged high debt risk transparently
    assert body["high_debt_risk"] is True
    assert body["proposed_monthly_emi_inr"] == "6000.00"


@pytest.mark.live_db
@pytest.mark.asyncio
async def test_phase4_shopping_list_linked_reversal_and_public_storefront(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running.")

    founder = await register_test_founder(display_name="Lakshmi F04")
    headers = founder["headers"]

    # 1. Legacy GET shopping-list is held (409); POST shopping-list uses founder-confirmed recipe
    inv = (
        await api_client.post(
            "/v1/ops/inventory",
            headers=headers,
            json={
                "ingredient_name": "Rice",
                "unit": "kg",
                "stock_on_hand": "1.000",
                "per_meal_qty": "0.250",
                "unit_cost_inr": "60.00",
            },
        )
    ).json()
    order = (
        await api_client.post(
            "/v1/ops/orders",
            headers=headers,
            json={
                "customer_label": "Neighbour Batch",
                "items": [{"name": "tiffin", "unit": "meal", "qty": 10, "unit_price_inr": "100.00"}],
                "total_amount_inr": "1000.00",
                "status": "confirmed",
                "scheduled_for": "2026-12-26",
            },
        )
    ).json()
    legacy_shop = await api_client.get("/v1/ops/shopping-list", headers=headers)
    assert legacy_shop.status_code == 409
    shop_resp = await api_client.post(
        "/v1/ops/shopping-list",
        headers=headers,
        json={
            "basis": "reviewed_material_v1",
            "order_id": order["id"],
            "order_version": order["record_version"],
            "line_index": 0,
            "stock_id": inv["id"],
            "stock_version": inv["record_version"],
            "work_day": "2026-12-26",
            "recipe": {
                "output_quantity": "1",
                "output_unit": "meal",
                "material_quantity": "0.250",
                "material_unit": "kg",
                "confirmed_same_output_material_and_site": True,
            },
        },
    )
    assert shop_resp.status_code == 200
    shop = shop_resp.json()
    assert Decimal(shop["required_material"]) == Decimal("2.500")
    assert Decimal(shop["conditional_shortfall"]) == Decimal("1.500")
    assert shop["action_authorized"] is False

    # 2. Linked reversal (append-only, prevents double-reversal)
    prev = (
        await api_client.post(
            "/v1/compiler/preview",
            headers=headers,
            json={"action_id": "rev-src", "action_type": "expense", "amount_inr": "500.00"},
        )
    ).json()
    committed = (
        await api_client.post(
            "/v1/compiler/commit",
            headers=headers,
            json={
                "operation_id": f"op_rev_orig_{uuid4().hex[:8]}",
                "action_id": "rev-src",
                "action_type": "expense",
                "amount_inr": "500.00",
                "expected_record_version": prev["expected_record_version"],
                "items": prev["items"],
                "expires_at": prev["expires_at"],
                "preview_hash": prev["preview_hash"],
            },
        )
    ).json()
    rev1 = await api_client.post(
        "/v1/compiler/reverse",
        headers=headers,
        json={
            "original_txn_id": committed["transaction_id"],
            "operation_id": f"op_rev_1_{uuid4().hex[:8]}",
            "reason": "Entered twice by mistake",
        },
    )
    assert rev1.status_code == 200
    assert rev1.json()["reverses_txn_id"] == committed["transaction_id"]

    rev2 = await api_client.post(
        "/v1/compiler/reverse",
        headers=headers,
        json={
            "original_txn_id": committed["transaction_id"],
            "operation_id": f"op_rev_2_{uuid4().hex[:8]}",
            "reason": "Duplicate reversal attempt",
        },
    )
    assert rev2.status_code == 409

    # 3. A legacy publish request does not establish permission to share a storefront.
    slug = f"lakshmi-kitchen-{uuid4().hex[:6]}"
    pub = await api_client.post(
        "/v1/ops/storefront/publish",
        headers=headers,
        json={
            "slug": slug,
            "kitchen_title_te": "లక్ష్మి ఇంటి టిఫిన్స్",
            "items": [{"name_te": "ఇంటి భోజనం", "name_en": "Homestyle Meal", "price_inr": "100.00"}],
        },
    )
    assert pub.status_code == 428
    assert pub.json()["error"]["code"] == "STOREFRONT_PUBLICATION_REVIEW_REQUIRED"


@pytest.mark.live_db
@pytest.mark.asyncio
async def test_phase5_screen_all_schemes_business_pack_pdf_and_telemetry(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running.")

    founder = await register_test_founder(display_name="Lakshmi F05")
    headers = founder["headers"]

    # 1. Screen all 2026 schemes (FSSAI, Udyam, GST, PMMY, paused PMEGP)
    screen = await api_client.post(
        "/v1/policy/screen-all",
        json={
            "business_category": "food",
            "facts": {
                "annual_turnover_inr": "360000",
                "plant_machinery_investment_inr": "25000",
                "kind_of_business": "home_tiffin_kitchen",
                "daily_meal_capacity": 15,
                "sales_channel": "direct_neighbourhood",
                "uses_delivery_aggregator": False,
                "interstate_supply": False,
                "loan_amount_requested_inr": "40000",
                "is_loan_defaulter": False,
                "prior_tarun_repaid": False,
                "project_cost_inr": "50000",
            }
        },
    )
    assert screen.status_code == 200
    screen_data = screen.json()
    assert screen_data["pmegp_paused_alert"] is True
    outcomes = {
        i["evaluation"]["rule_code"]: i["evaluation"]["outcome"] for i in screen_data["items"]
    }
    assert outcomes["FSSAI_REG_2026"] == "unverified_lead"
    assert outcomes["UDYAM_MICRO_2025"] == "unverified_lead"
    assert outcomes["PMMY_MUDRA"] == "unverified_lead"
    assert outcomes["PMEGP_KVIC_STATUS"] == "stale_or_paused"

    # 2. Single-source Business Pack JSON + downloadable Draft DPR PDF stamped watermark
    await api_client.post(
        "/v1/context/capital-firewall",
        headers=headers,
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )
    bp = await api_client.post("/v1/documents/business-pack", headers=headers)
    assert bp.status_code == 200
    bp_data = bp.json()
    assert bp_data["watermark"] == "Draft for Independent Review"
    pdf_bytes = base64.b64decode(bp_data["pdf_base64"])
    assert pdf_bytes.startswith(b"%PDF")

    pdf_dl = await api_client.get("/v1/documents/business-pack/pdf", headers=headers)
    assert pdf_dl.status_code == 200
    assert pdf_dl.headers["content-type"] == "application/pdf"
    assert pdf_dl.headers["x-document-watermark"] == "Draft for Independent Review"

    # 3. Live telemetry event recording (PII scrubbed) & p50/p95 summary
    t_rec = await api_client.post(
        "/v1/telemetry/events",
        json={
            "layer": "asr",
            "provider": "mock",
            "latency_ms": 145,
            "units_consumed": {"asr_seconds": 3.5, "raw_audio": "MUST_BE_STRIPPED"},
            "estimated_cost_inr": "0.0250",
        },
    )
    assert t_rec.status_code == 201
    assert "raw_audio" not in t_rec.json()["units_consumed"]

    t_sum = await api_client.get("/v1/telemetry/summary")
    assert t_sum.status_code == 200
    assert t_sum.json()["total_events"] >= 1
    assert t_sum.json()["p50_latency_ms"] is not None
