"""Adversarial Verification Group 5 — Domain Routing (A21), Feature Flags (A22), & Arena."""

from datetime import date
from decimal import Decimal

import pytest
from httpx import AsyncClient

from app.core.config import get_settings
from app.core.features import clear_feature_flags_cache
from app.services.domain_registry import get_domain_pack, get_domain_registry
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.policy.evaluator import evaluate_policy_rule, get_rules_for_category
from app.services.policy.loader import load_policy_corpus
from tests.conftest import live_db_enabled


@pytest.mark.adversarial
def test_a21_domain_packs_and_policy_routing_exclude_fssai_from_non_food() -> None:
    """A21: Tailoring/Tuition/Retail packs & policy rules MUST NEVER route to FSSAI or tiffins."""
    registry = get_domain_registry()
    assert set(registry.keys()) == {
        "food",
        "tailoring",
        "retail_vending",
        "care_repair",
        "tuition",
        "crafts",
        "custom",
    }

    corpus = load_policy_corpus()
    for cat in ("tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"):
        pack = get_domain_pack(cat)
        assert pack.requires_fssai is False
        assert "FSSAI_REG_2026" not in pack.compliance_rule_ids

        routed_rules = get_rules_for_category(corpus.rules, cat)
        routed_codes = {r.rule_code for r in routed_rules}
        assert "FSSAI_REG_2026" not in routed_codes

        fssai_rule = next(r for r in corpus.rules if r.rule_code == "FSSAI_REG_2026")
        eval_res = evaluate_policy_rule(
            fssai_rule,
            {
                "annual_turnover_inr": "360000",
                "kind_of_business": cat,
                "daily_meal_capacity": 10,
                "sales_channel": "direct_neighbourhood",
            },
            as_of=date(2026, 6, 1),
            business_category=cat,
        )
        assert eval_res.outcome == "not_applicable"

    # Tailoring must route to PM_VISHWAKARMA_2023
    tailoring_codes = {r.rule_code for r in get_rules_for_category(corpus.rules, "tailoring")}
    assert "PM_VISHWAKARMA_2023" in tailoring_codes

    # Retail must route to PM_SVANIDHI_2020 and SHOP_ESTABLISHMENT_TRIAGE
    retail_codes = {r.rule_code for r in get_rules_for_category(corpus.rules, "retail_vending")}
    assert "PM_SVANIDHI_2020" in retail_codes
    assert "SHOP_ESTABLISHMENT_TRIAGE" in retail_codes


@pytest.mark.adversarial
def test_three_universal_decimal_archetypes_compute_deterministically() -> None:
    """Verify make_to_order (Tailoring), buy_resell (Retail), and service_time (Tuition)."""
    # 1. Tailoring (make_to_order)
    tailoring = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("350.00"),
            ingredient_cost_per_meal_inr=Decimal("90.00"),
            daily_meals=4,
            founder_hours_per_day=Decimal("5.00"),
            economic_archetype="make_to_order",
            business_category="tailoring",
            unit_label="garment",
        )
    )
    assert tailoring.economic_archetype == "make_to_order"
    assert tailoring.unit_label == "garment"
    assert tailoring.actual_profit_inr == Decimal("1040.00")
    assert tailoring.hourly_earnings_inr == Decimal("208.00")

    # 2. Retail (buy_resell): wholesale cost, supplier credit, working capital turnover
    retail = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("120.00"),
            ingredient_cost_per_meal_inr=Decimal("95.00"),
            daily_meals=20,
            founder_hours_per_day=Decimal("8.00"),
            supplier_credit_payable_inr=Decimal("500.00"),
            economic_archetype="buy_resell",
            business_category="retail_vending",
            unit_label="unit",
        )
    )
    assert retail.economic_archetype == "buy_resell"
    assert retail.revenue_inr == Decimal("2400.00")
    assert retail.actual_profit_inr == Decimal("500.00")
    assert retail.working_capital_needed_inr == Decimal("1400.00")
    assert (
        retail.working_capital_turnover is not None
        and retail.working_capital_turnover > Decimal("1.00")
    )

    # 3. Tuition (service_time): 3 hours/day @ 1.00 hr/session -> capped at 3 sessions max
    tuition = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("300.00"),
            ingredient_cost_per_meal_inr=Decimal("20.00"),
            daily_meals=5,  # exceeds 3h/1h cap!
            founder_hours_per_day=Decimal("3.00"),
            hours_per_unit=Decimal("1.00"),
            economic_archetype="service_time",
            business_category="tuition",
            unit_label="session",
        )
    )
    assert tuition.economic_archetype == "service_time"
    assert tuition.capacity_cap_exceeded is True
    assert tuition.max_daily_units_by_hours == 3
    assert tuition.fulfilled_units == 3
    assert tuition.actual_profit_inr == Decimal("840.00")
    assert tuition.hourly_earnings_inr == Decimal("280.00")


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a21_api_tailoring_and_tuition_never_receive_fssai_or_tiffin(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A21 API gate: Tailoring/Tuition screen-all, options, & Business Pack exclude FSSAI/tiffin."""
    # Screen-all works without DB
    screen_tailor = await api_client.post(
        "/v1/policy/screen-all",
        json={
            "business_category": "tailoring",
            "facts": {
                "annual_turnover_inr": "360000",
                "plant_machinery_investment_inr": "30000",
                "uses_delivery_aggregator": False,
                "interstate_supply": False,
                "trade_category": "darzi",
                "applicant_age_years": 32,
                "loan_amount_requested_inr": "50000",
                "is_loan_defaulter": False,
                "prior_tarun_repaid": False,
                "project_cost_inr": "50000",
            },
        },
    )
    assert screen_tailor.status_code == 200
    body = screen_tailor.json()
    codes = {item["evaluation"]["rule_code"] for item in body["items"]}
    assert "FSSAI_REG_2026" not in codes
    assert "PM_VISHWAKARMA_2023" in codes
    assert "FSSAI" not in screen_tailor.text

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Anitha A21")
    headers = founder["headers"]

    prof = await api_client.post(
        "/v1/context/business-profile",
        headers=headers,
        json={
            "business_category": "tuition",
            "entry_mode": "start_new",
            "offering_name": "Evening Math Batch",
            "daily_hours": "3",
        },
    )
    assert prof.status_code == 201
    assert prof.json()["unit_label"] == "session"
    assert prof.json()["requires_fssai"] is False

    opts = await api_client.post(
        "/v1/pilot/options",
        headers=headers,
        json={"daily_hours_available": "3"},
    )
    assert opts.status_code == 428
    assert opts.json()["error"]["code"] == "PILOT_OPTIONS_EVIDENCE_REQUIRED"
    assert "options" not in opts.json()

    bp = await api_client.post("/v1/documents/business-pack", headers=headers)
    assert bp.status_code == 200
    assert "FSSAI" not in bp.json()["english_pitch_summary"]
    assert "tiffin" not in bp.json()["english_pitch_summary"].lower()
    assert "టిఫిన్" not in bp.json()["telugu_spoken_pitch"]


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a22_feature_flag_isolation_blocks_disabled_slices_cleanly(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A22: Disabling a slice in features.yaml/env returns feature_disabled cleanly."""
    monkeypatch.setenv("FEATURE_ENABLE_UDHAAR", "false")
    monkeypatch.setenv("FEATURE_ENABLE_STOREFRONT", "false")
    monkeypatch.setenv("FEATURE_ENABLE_DOC_OCR", "false")
    monkeypatch.setenv("FEATURE_ENABLE_TEACH_BACK", "false")
    monkeypatch.setenv("FEATURE_ENABLE_OFFLINE_SYNC", "false")
    clear_feature_flags_cache()

    try:
        boot = await api_client.get("/v1/config/bootstrap")
        assert boot.status_code == 200
        assert boot.json()["slices"]["ENABLE_UDHAAR"] is False

        # Public storefront returns structured feature_disabled envelope
        sf = await api_client.get("/v1/ops/storefront/lakshmi-home-tiffins")
        assert sf.status_code == 403
        assert sf.json()["error"]["code"] == "feature_disabled"

        # Core health & policy remain 100% functional
        health = await api_client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        if live_db_enabled():
            founder = await register_test_founder(display_name="A22 Flag Tester")
            headers = founder["headers"]

            udhaar_resp = await api_client.get("/v1/ops/udhaar", headers=headers)
            assert udhaar_resp.status_code == 403
            assert udhaar_resp.json()["error"]["code"] == "feature_disabled"

            tb_resp = await api_client.post(
                "/v1/finance/teach-back",
                headers=headers,
                json={"action": "skip"},
            )
            assert tb_resp.status_code == 403
            assert tb_resp.json()["error"]["code"] == "feature_disabled"

            doc_resp = await api_client.post(
                "/v1/documents/scan",
                headers=headers,
                json={"doc_type": "supplier_bill", "ocr_text": "Bill ₹100"},
            )
            assert doc_resp.status_code == 403
            assert doc_resp.json()["error"]["code"] == "feature_disabled"

            # Core What-If continues working cleanly (with checked profile/cap + If-Match preview)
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
                "daily_meals": 5,
                "founder_hours_per_day": "2",
            }
            wi_prev = (
                await api_client.post("/v1/finance/what-if/preview", headers=headers, json=wi_payload)
            ).json()
            core_fin = await api_client.post(
                "/v1/finance/what-if",
                headers={**headers, "If-Match": f'"{wi_prev["review_key"]}"'},
                json=wi_payload,
            )
            assert core_fin.status_code == 200
    finally:
        clear_feature_flags_cache()


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_model_arena_header_routing_and_production_gate(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify X-ASR-Model header switches dry-run model tag & /qa is blocked in production."""
    resp = await api_client.post(
        "/v1/compiler/transcribe",
        headers={"X-ASR-Model": "sarvam:saaras-v4-codemix"},
        json={"audio_text_stub": "10 ₹100 tiffins paid"},
    )
    assert resp.status_code == 200
    assert "saaras" in resp.json()["provider"]

    traces = (await api_client.get("/v1/qa/traces")).json()
    assert any(tr["models"]["asr"] == "sarvam:saaras-v4-codemix" for tr in traces)

    # Production gating check
    settings = get_settings()
    monkeypatch.setattr(settings, "app_env", "production")
    qa_blocked = await api_client.get("/v1/qa/status")
    assert qa_blocked.status_code == 403
    assert qa_blocked.json()["error"]["code"] == "QA_INSPECTOR_DISABLED"
