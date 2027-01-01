"""Blueprint v3 Track 1 hardening, security, dated-cash, provenance & PIN honesty proofs."""

import hashlib
import json
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.core.database import founder_rls_transaction
from app.core.features import clear_feature_flags_cache, load_feature_flags
from app.core.telemetry import scrub_telemetry_payload
from app.services.compiler.binding import (
    BoundPreviewPayload,
    compute_preview_hash,
    verify_preview_binding,
)
from app.services.domain_registry import (
    contains_forbidden_terms,
    find_forbidden_terms,
    get_domain_pack,
)
from app.services.finance.dated_cash import (
    DatedCashEvent,
    compute_moq_purchase_plan,
    convert_quantity,
    project_dated_cash_schedule,
)
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.location.pincode_router import get_pincode_metadata, resolve_pincode_offices
from app.services.policy.evaluator import evaluate_policy_rule, is_rule_provenance_verified
from app.services.policy.loader import AuditableRuleSeed, load_policy_corpus
from tests.conftest import live_db_enabled


def test_preview_hash_is_server_keyed_hmac_and_binds_counterparty_and_note() -> None:
    fid = uuid4()
    exp = datetime.now(UTC) + timedelta(minutes=5)
    base = BoundPreviewPayload(
        founder_id=fid,
        action_id="act-hmac-1",
        action_type="expense",
        expected_record_version=1,
        amount_inr=Decimal("250.00"),
        items=[{"item": "milk"}],
        expires_at=exp,
        counterparty_label="Dairy Depot",
        note="Morning supply",
    )
    digest = compute_preview_hash(base)

    # Unkeyed client-forged SHA-256 MUST fail verification
    raw_dict = {
        "founder_id": str(fid),
        "action_id": "act-hmac-1",
        "action_type": "expense",
        "schema_version": "1.0.0",
        "expected_record_version": 1,
        "amount_inr": "250.00",
        "items": [{"item": "milk"}],
        "expires_at": exp.isoformat(),
        "counterparty_label": "Dairy Depot",
        "note": "Morning supply",
    }
    forged_sha256 = hashlib.sha256(
        json.dumps(raw_dict, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    ).hexdigest()
    assert digest != forged_sha256
    ok_forged, reason_forged = verify_preview_binding(base, forged_sha256, now=datetime.now(UTC))
    assert not ok_forged and reason_forged == "preview_hash_mismatch"

    # Mutating counterparty_label or note MUST invalidate binding
    tampered_cp = base.model_copy(update={"counterparty_label": "Other Vendor"})
    ok_cp, _ = verify_preview_binding(tampered_cp, digest, now=datetime.now(UTC))
    assert not ok_cp

    tampered_note = base.model_copy(update={"note": "Altered note"})
    ok_note, _ = verify_preview_binding(tampered_note, digest, now=datetime.now(UTC))
    assert not ok_note


def test_telemetry_regex_pii_redaction_and_domain_forbidden_terms() -> None:
    scrubbed = scrub_telemetry_payload(
        {
            "provider": "gemini",
            "note": "MUST_BE_DROPPED_BY_KEY",
            "message": "Call 9876543210 or test@example.com PAN ABCDE1234F IFSC SBIN0001234 Aadhaar 1234 5678 9012 acct 12345678901234",
            "nested": [{"detail": "Phone +91 9123456789"}],
        }
    )
    assert "note" not in scrubbed
    msg = scrubbed["message"]
    assert "9876543210" not in msg
    assert "test@example.com" not in msg
    assert "ABCDE1234F" not in msg
    assert "SBIN0001234" not in msg
    assert "1234 5678 9012" not in msg
    assert "12345678901234" not in msg
    assert "[PHONE_REDACTED]" in scrubbed["nested"][0]["detail"]

    tailoring = get_domain_pack("tailoring")
    assert contains_forbidden_terms(tailoring, "Please get your FSSAI license for tiffin")
    assert find_forbidden_terms(tailoring, "Regular stitching blouse work") == []


def test_release_preset_typed_mvp_disables_non_mvp_slices(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SAHAYAK_RELEASE_PRESET", "typed_mvp")
    clear_feature_flags_cache()
    try:
        flags = load_feature_flags()
        assert flags.release_preset == "typed_mvp"
        assert flags.slices.ENABLE_UDHAAR is False
        assert flags.slices.ENABLE_STOREFRONT is False
        assert flags.slices.ENABLE_DOC_OCR is False
        assert flags.slices.ENABLE_OFFLINE_SYNC is False
        assert flags.slices.ENABLE_BETA_LANGUAGES is False
        assert flags.slices.ENABLE_TEACH_BACK is True
    finally:
        monkeypatch.delenv("SAHAYAK_RELEASE_PRESET", raising=False)
        clear_feature_flags_cache()


def test_kurnool_proof_cards_dated_cash_moq_and_zero_fixed_breakeven() -> None:
    # Card 2: Tile / Flooring job — 22 m2 needed, 2 m2/box -> 11 boxes, MOQ 12 boxes @ ₹210 = ₹2,520
    # Available cash ₹2,000 -> ₹520 gap
    tile = compute_moq_purchase_plan(
        required_quantity=Decimal("22"),
        required_unit="m2",
        coverage_per_pack=Decimal("2"),
        pack_unit="m2",
        price_per_pack_paise=21000,
        moq_packs=12,
        available_cash_paise=200000,
    )
    assert tile.packs_needed_before_moq == 11
    assert tile.packs_to_order == 12
    assert tile.moq_binding is True
    assert tile.excess_packs == 1
    assert tile.total_cost_paise == 252000
    assert tile.cash_gap_paise == 52000
    assert tile.within_budget is False

    # Exact unit conversion: 2 kg == 2000 g
    assert convert_quantity(quantity=Decimal("2"), from_unit="kg", to_unit="g") == Decimal("2000")

    # Card 3: Kirana dated cash — opening ₹2,000, Supplier A -₹1,800 (day 1), Supplier B -₹700 (day 2),
    # later sales inflow +₹900 (day 3) -> FIRST ₹500 gap on day 2 BEFORE ₹900 inflow!
    kirana = project_dated_cash_schedule(
        opening_cash_paise=200000,
        events=[
            DatedCashEvent(day_index=1, label="Supplier A", kind="outflow", amount_paise=180000),
            DatedCashEvent(day_index=2, label="Supplier B", kind="outflow", amount_paise=70000),
            DatedCashEvent(day_index=3, label="Later sales", kind="inflow", amount_paise=90000),
        ],
    )
    assert kirana.has_shortfall is True
    assert kirana.first_shortfall_day == 2
    assert kirana.first_shortfall_event_label == "Supplier B"
    assert kirana.first_shortfall_paise == 50000
    assert kirana.peak_shortfall_paise == 50000
    assert kirana.ending_balance_paise == 40000

    # Card 4: Dairy dated cash — opening ₹600, -₹300/day feed (days 1-4), +₹1,500 payout (day 4)
    # -> FIRST ₹300 gap on day 3 BEFORE day 4 payout!
    dairy = project_dated_cash_schedule(
        opening_cash_paise=60000,
        events=[
            DatedCashEvent(day_index=1, label="Feed day 1", kind="outflow", amount_paise=30000),
            DatedCashEvent(day_index=2, label="Feed day 2", kind="outflow", amount_paise=30000),
            DatedCashEvent(day_index=3, label="Feed day 3", kind="outflow", amount_paise=30000),
            DatedCashEvent(day_index=4, label="Feed day 4", kind="outflow", amount_paise=30000),
            DatedCashEvent(day_index=4, label="Dairy payout", kind="inflow", amount_paise=150000),
        ],
    )
    assert dairy.has_shortfall is True
    assert dairy.first_shortfall_day == 3
    assert dairy.first_shortfall_paise == 30000
    assert dairy.peak_shortfall_paise == 60000  # day 4 outflow before day 4 payout!
    assert dairy.ending_balance_paise == 90000

    # Engine parity: zero fixed overhead breaks even at 0 units (matches blueprint_cash.py)
    zero_fixed = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("100"),
            ingredient_cost_per_meal_inr=Decimal("60"),
            daily_meals=10,
            founder_hours_per_day=Decimal("4"),
            fixed_daily_overhead_inr=Decimal("0"),
        )
    )
    assert zero_fixed.break_even_units == 0
    assert zero_fixed.break_even_achievable is True


def test_policy_provenance_fails_closed_for_pending_hash_or_missing_review() -> None:
    corpus = load_policy_corpus()
    udyam = next(r for r in corpus.rules if r.rule_code == "UDYAM_MICRO_2025")
    assert is_rule_provenance_verified(udyam) is False

    unverified = evaluate_policy_rule(
        udyam,
        {"business_category": "food", "annual_turnover_inr": "500000", "plant_machinery_investment_inr": "50000"},
        as_of=date(2026, 6, 1),
    )
    assert unverified.outcome == "unverified_lead"
    assert unverified.provenance_verified is False
    assert unverified.matched_tier is None

    verified_rule = AuditableRuleSeed.model_validate(
        {
            **udyam.model_dump(),
            "source_sha256": "b" * 64,
            "reviewed_at": datetime(2026, 4, 16, tzinfo=UTC),
            "reviewer": "qa_lead",
        }
    )
    assert is_rule_provenance_verified(verified_rule) is True
    verified = evaluate_policy_rule(
        verified_rule,
        {"business_category": "food", "annual_turnover_inr": "500000", "plant_machinery_investment_inr": "50000"},
        as_of=date(2026, 6, 1),
    )
    assert verified.outcome == "applicable"
    assert verified.provenance_verified is True


@pytest.mark.asyncio
async def test_honest_catchment_pin_routing_marks_uncurated_pins_unknown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Avoid live network dependency in unit test
    async def _no_net(_pin: str):
        return None

    monkeypatch.setattr("app.services.location.pincode_router._lookup_india_post", _no_net)

    # Uncurated pilot/catchment PINs MUST NOT silently default to 'metro'
    for pin in ("518001", "523316", "506001"):  # Kurnool, Markapuram, Warangal
        _, area = get_pincode_metadata(pin)
        assert area == "unknown"
        proposal = await resolve_pincode_offices(pincode=pin, business_category="retail_vending", language_code="en")
        assert proposal.area_classification == "unknown"
        assert proposal.candidate_only is True

    # Curated PINs retain curated area_type and candidate_only=False
    curated = await resolve_pincode_offices(pincode="500020", business_category="food", language_code="en")
    assert curated.area_type == "metro"
    assert curated.area_classification == "metro"
    assert curated.candidate_only is False


@pytest.mark.asyncio
async def test_api_scenario_estimate_capital_firewall_pool_and_decision_receipt(
    api_client: AsyncClient,
) -> None:
    # 1. Capital firewall preview: business_only ₹10,000 never double-deducts reserve
    biz_only = await api_client.post(
        "/v1/context/capital-firewall/preview",
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000", "pool": "business_only"},
    )
    assert biz_only.status_code == 200
    assert biz_only.json()["business_limit_inr"] == "10000.00"
    assert biz_only.json()["pool"] == "business_only"

    # 2. Capital firewall preview: includes_household with reserve > savings rejects with 422 (no silent clamp)
    bad_preview = await api_client.post(
        "/v1/context/capital-firewall/preview",
        json={"total_savings_inr": "4000", "household_reserve_inr": "6000", "pool": "includes_household"},
    )
    assert bad_preview.status_code == 422
    assert bad_preview.json()["error"]["code"] == "CAPITAL_RESERVE_EXCEEDS_SAVINGS"

    # 3. Scenario Estimate endpoint executes blueprint_cash + dated_cash + MOQ
    est = await api_client.post(
        "/v1/finance/scenario-estimate",
        json={
            "cash_ceiling": {
                "pool": "business_only",
                "total_paise": 200000,
                "commitments_paise": 0,
                "commitments_complete": True,
            },
            "moq_purchase": {
                "required_quantity": "22",
                "required_unit": "m2",
                "coverage_per_pack": "2",
                "pack_unit": "m2",
                "price_per_pack_paise": 21000,
                "moq_packs": 12,
            },
            "dated_cash": {
                "opening_cash_paise": 200000,
                "events": [
                    {"day_index": 1, "label": "Supplier A", "kind": "outflow", "amount_paise": 180000},
                    {"day_index": 2, "label": "Supplier B", "kind": "outflow", "amount_paise": 70000},
                    {"day_index": 3, "label": "Sales inflow", "kind": "inflow", "amount_paise": 90000},
                ],
            },
        },
    )
    assert est.status_code == 200
    data = est.json()
    assert data["saved"] is False
    assert data["cash_ceiling"]["available_paise"] == 200000
    assert data["moq_purchase"]["total_cost_paise"] == 252000
    assert data["moq_purchase"]["cash_gap_paise"] == 52000
    assert data["dated_cash"]["first_shortfall_day"] == 2
    assert data["dated_cash"]["first_shortfall_paise"] == 50000

    # 4. Decision Receipt v1 validator enforces fail-closed invariants
    receipt_resp = await api_client.post(
        "/v1/cofounder/decision-receipt/validate",
        json={
            "verdict": "go",
            "summary": "Check tile order before buying.",
            "missing_facts": [
                {"key": "advance_paid", "question": "Did the client pay an advance?", "why_it_matters": "Covers ₹520 gap."}
            ],
            "evidence_citations": [
                {
                    "rule_or_source_code": "UDYAM_MICRO_2025",
                    "title": "Udyam Registration",
                    "source_url": "https://udyamregistration.gov.in/",
                    "provenance_verified": False,
                    "status": "unverified_lead",
                }
            ],
            "cheapest_safe_next_step": "Ask customer for ₹600 advance before ordering tiles.",
            "language_code": "en",
        },
    )
    assert receipt_resp.status_code == 200
    rec = receipt_resp.json()
    assert rec["schema_version"] == "decision_receipt.v1"
    assert rec["verdict"] == "needs_more_facts"
    assert len(rec["risks_and_constraints"]) >= 2


@pytest.mark.asyncio
async def test_telemetry_restricted_in_production_without_auth(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()
    try:
        resp = await api_client.get("/v1/telemetry/summary")
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "TELEMETRY_ACCESS_RESTRICTED"
    finally:
        monkeypatch.delenv("APP_ENV", raising=False)
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_live_db_pin_lockout_voice_consent_order_conservation_and_triggers(
    api_client: AsyncClient,
    register_test_founder,
) -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 to run live DB security & trigger tests.")

    # 1. Server-side ENABLE_BETA_LANGUAGES rejection on register
    beta_reg = await api_client.post(
        "/v1/auth/register",
        json={
            "phone": "9888777666",
            "display_name": "Beta Check",
            "password": "password123",
            "preferred_language": "kn",
        },
    )
    assert beta_reg.status_code == 403
    assert beta_reg.json()["error"]["code"] == "feature_disabled"

    founder = await register_test_founder(display_name="V3 Security Founder", pin="2468")
    headers = founder["headers"]

    # 2. Beta language rejected on PATCH /v1/auth/preferences
    beta_pref = await api_client.patch(
        "/v1/auth/preferences",
        headers=headers,
        json={"preferred_language": "ta"},
    )
    assert beta_pref.status_code == 403
    assert beta_pref.json()["error"]["code"] == "feature_disabled"

    # 3. /pin/set CANNOT overwrite an existing PIN or bypass lockout using JWT alone
    no_verify = await api_client.post("/v1/auth/pin/set", headers=headers, json={"pin": "1111"})
    assert no_verify.status_code == 403
    assert no_verify.json()["error"]["code"] == "PIN_CHANGE_VERIFICATION_REQUIRED"

    # Lock PIN with 5 wrong attempts
    for _ in range(5):
        await api_client.post("/v1/auth/pin/verify", headers=headers, json={"pin": "0000"})
    bypass_lock = await api_client.post(
        "/v1/auth/pin/set",
        headers=headers,
        json={"pin": "1111", "current_pin": "2468"},
    )
    assert bypass_lock.status_code == 429
    assert bypass_lock.json()["error"]["code"] == "PIN_LOCKED"

    # Password-verified reset succeeds
    ok_reset = await api_client.post(
        "/v1/auth/pin/set",
        headers=headers,
        json={"pin": "1357", "current_password": founder["password"]},
    )
    assert ok_reset.status_code == 200

    # 4. Fail-closed voice consent: fresh founder with zero consent rows MUST be blocked (403)
    no_consent = await api_client.post(
        "/v1/compiler/transcribe-audio",
        headers=headers,
        files={"file": ("clip.txt", b"150 milk", "text/plain")},
        data={"language_hint": "en"},
    )
    assert no_consent.status_code == 403
    assert no_consent.json()["error"]["code"] == "VOICE_CONSENT_REQUIRED"

    # 5. order_cancel rejected on /compiler/preview
    cancel_prev = await api_client.post(
        "/v1/compiler/preview",
        headers=headers,
        json={
            "action_id": "act-cancel-1",
            "action_type": "order_cancel",
            "amount_inr": "100.00",
        },
    )
    assert cancel_prev.status_code == 409
    assert cancel_prev.json()["error"]["code"] == "ORDER_CANCEL_REVIEW_REQUIRED"

    # 6. Order payment conservation + idempotency
    bad_order = await api_client.post(
        "/v1/ops/orders",
        headers=headers,
        json={
            "customer_label": "Ravi",
            "items": [{"name": "Tiffin", "qty": 2}],
            "total_amount_inr": "200.00",
            "advance_paid_inr": "150.00",
            "udhaar_due_inr": "100.00",
        },
    )
    assert bad_order.status_code == 422
    assert bad_order.json()["error"]["code"] == "ORDER_PAYMENT_EXCEEDS_TOTAL"

    op_id = f"ord-{uuid4().hex[:16]}"
    ord1 = await api_client.post(
        "/v1/ops/orders",
        headers=headers,
        json={
            "operation_id": op_id,
            "customer_label": "Sita",
            "items": [{"name": "Blouse", "qty": 1}],
            "total_amount_inr": "350.00",
            "advance_paid_inr": "100.00",
            "udhaar_due_inr": "250.00",
        },
    )
    assert ord1.status_code == 201
    ord2 = await api_client.post(
        "/v1/ops/orders",
        headers=headers,
        json={
            "operation_id": op_id,
            "customer_label": "Sita",
            "items": [{"name": "Blouse", "qty": 1}],
            "total_amount_inr": "350.00",
            "advance_paid_inr": "100.00",
            "udhaar_due_inr": "250.00",
        },
    )
    assert ord2.status_code == 201
    assert ord2.json()["id"] == ord1.json()["id"]

    # 7. Defense-in-depth append-only guarantees:
    # (a) Runtime role sahayak_app is denied DELETE by privilege revoke
    with pytest.raises(DBAPIError) as app_exc:
        async with founder_rls_transaction(founder["founder_id"]) as session:
            await session.execute(
                text("DELETE FROM audit_events WHERE founder_id = :fid"),
                {"fid": founder["founder_id"]},
            )
    assert (
        "permission denied" in str(app_exc.value).lower()
        or "append-only invariant violated" in str(app_exc.value).lower()
    )

    # (b) Even admin role is blocked by PostgreSQL trigger unless app.allow_admin_purge='on'
    admin_engine = create_async_engine(get_settings().database_admin_url)
    try:
        with pytest.raises(DBAPIError) as trig_exc:
            async with admin_engine.begin() as conn:
                await conn.execute(
                    text("DELETE FROM audit_events WHERE founder_id = :fid"),
                    {"fid": founder["founder_id"]},
                )
        assert "Append-only invariant violated" in str(trig_exc.value)
    finally:
        await admin_engine.dispose()
