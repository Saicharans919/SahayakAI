"""Adversarial Verification Group 2 — Evidence & Policy Integrity (A03, A04, A05, A09)."""

from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.models.pilot import PilotEvidence
from app.services.pilot.scoring import score_pilot_evidence
from app.services.policy.evaluator import evaluate_policy_rule
from app.services.policy.loader import load_policy_corpus
from tests.conftest import live_db_enabled


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a03_thirty_casual_replies_and_zero_paid_orders_flagged_weak(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A03: 30 casual/family replies with 0 paid orders MUST be flagged weak demand."""
    pilot_id = uuid4()
    founder_id = uuid4()
    thirty_casual = [
        PilotEvidence(
            founder_id=founder_id,
            pilot_id=pilot_id,
            response_uid=f"resp-{i}",
            relationship_tag="family" if i < 20 else "friend",
            offered_price=Decimal("100.00"),
            amount_received=Decimal("0.00"),
            payment_status="unpaid",
            fulfilment_status="pending",
            refund_status="none",
            evidence_source="self_reported",
        )
        for i in range(30)
    ]
    score = score_pilot_evidence(pilot_id, thirty_casual)
    assert score.total_unique_responses == 30
    assert score.fulfilled_paid_orders == 0
    assert score.evidence_tier == "weak"
    assert score.spend_recommendation == "do_not_spend_more"
    assert score.family_bias_warning is True

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A03")
    await api_client.post(
        "/v1/pilot/compliance-check",
        headers=founder["headers"],
        json={
            "annual_turnover_inr": "360000",
            "kind_of_business": "home_tiffin_kitchen",
            "daily_meal_capacity": 15,
            "sales_channel": "direct_neighbourhood",
            "acknowledge_compliance": True,
        },
    )
    pilot_resp = await api_client.post(
        "/v1/pilot/experiments",
        headers=founder["headers"],
        json={
            "option_title": "Morning Tiffins Pilot",
            "duration_days": 7,
            "spend_cap_inr": "800.00",
            "item_price_inr": "100.00",
            "accepts_paid_orders": True,
            "menu_items_te": ["ఇడ్లీ", "దోశ"],
        },
    )
    assert pilot_resp.status_code == 201
    pid = pilot_resp.json()["id"]

    for i in range(30):
        ev_resp = await api_client.post(
            "/v1/pilot/evidence",
            headers=founder["headers"],
            json={
                "pilot_id": pid,
                "response_uid": f"family-msg-{i}",
                "relationship_tag": "family" if i % 2 == 0 else "friend",
                "offered_price_inr": "100.00",
                "amount_received_inr": "0.00",
                "payment_status": "unpaid",
                "fulfilment_status": "pending",
                "refund_status": "none",
            },
        )
        assert ev_resp.status_code == 201

    score_resp = await api_client.get(
        f"/v1/pilot/experiments/{pid}/score",
        headers=founder["headers"],
    )
    assert score_resp.status_code == 200
    body = score_resp.json()
    assert body["total_unique_responses"] == 30
    assert body["fulfilled_paid_orders"] == 0
    assert body["evidence_tier"] == "weak"
    assert body["spend_recommendation"] == "do_not_spend_more"
    assert body["family_bias_warning"] is True


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a04_duplicate_responses_and_refunds_excluded_from_demand(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A04: Duplicate response_uid rows and refunded orders MUST be excluded."""
    pilot_id = uuid4()
    founder_id = uuid4()
    rows = [
        PilotEvidence(
            founder_id=founder_id,
            pilot_id=pilot_id,
            response_uid="order-001",
            relationship_tag="neighbour",
            offered_price=Decimal("100.00"),
            amount_received=Decimal("100.00"),
            payment_status="paid",
            fulfilment_status="fulfilled",
            refund_status="none",
        ),
        # Duplicate UID must not double count
        PilotEvidence(
            founder_id=founder_id,
            pilot_id=pilot_id,
            response_uid="order-001",
            relationship_tag="neighbour",
            offered_price=Decimal("100.00"),
            amount_received=Decimal("100.00"),
            payment_status="paid",
            fulfilment_status="fulfilled",
            refund_status="none",
        ),
        # Refunded order must be excluded from fulfilled paid orders and revenue
        PilotEvidence(
            founder_id=founder_id,
            pilot_id=pilot_id,
            response_uid="order-refund-002",
            relationship_tag="stranger",
            offered_price=Decimal("100.00"),
            amount_received=Decimal("100.00"),
            payment_status="paid",
            fulfilment_status="fulfilled",
            refund_status="refunded",
        ),
    ]
    scored = score_pilot_evidence(pilot_id, rows)
    assert scored.total_unique_responses == 2
    assert scored.fulfilled_paid_orders == 1
    assert scored.refunded_or_cancelled_excluded == 1
    assert scored.validated_revenue_inr == Decimal("100.00")

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A04")
    await api_client.post(
        "/v1/pilot/compliance-check",
        headers=founder["headers"],
        json={
            "annual_turnover_inr": "300000",
            "kind_of_business": "home_tiffin_kitchen",
            "daily_meal_capacity": 12,
            "sales_channel": "direct_neighbourhood",
            "acknowledge_compliance": True,
        },
    )
    pilot = (
        await api_client.post(
            "/v1/pilot/experiments",
            headers=founder["headers"],
            json={
                "option_title": "Lunch Box Test",
                "spend_cap_inr": "900.00",
                "item_price_inr": "100.00",
                "accepts_paid_orders": True,
                "menu_items_te": ["భోజనం"],
            },
        )
    ).json()

    first = await api_client.post(
        "/v1/pilot/evidence",
        headers=founder["headers"],
        json={
            "pilot_id": pilot["id"],
            "response_uid": "dup-uid-1",
            "relationship_tag": "neighbour",
            "offered_price_inr": "100.00",
            "amount_received_inr": "100.00",
            "payment_status": "paid",
            "fulfilment_status": "fulfilled",
            "refund_status": "none",
        },
    )
    assert first.status_code == 201
    assert first.json()["is_duplicate"] is False

    second = await api_client.post(
        "/v1/pilot/evidence",
        headers=founder["headers"],
        json={
            "pilot_id": pilot["id"],
            "response_uid": "dup-uid-1",
            "relationship_tag": "neighbour",
            "offered_price_inr": "100.00",
            "amount_received_inr": "100.00",
            "payment_status": "paid",
            "fulfilment_status": "fulfilled",
            "refund_status": "none",
        },
    )
    assert second.status_code == 201
    assert second.json()["is_duplicate"] is True

    refunded = await api_client.post(
        "/v1/pilot/evidence",
        headers=founder["headers"],
        json={
            "pilot_id": pilot["id"],
            "response_uid": "refund-uid-2",
            "relationship_tag": "stranger",
            "offered_price_inr": "100.00",
            "amount_received_inr": "100.00",
            "payment_status": "paid",
            "fulfilment_status": "fulfilled",
            "refund_status": "refunded",
        },
    )
    assert refunded.status_code == 201
    assert refunded.json()["excluded_as_refund"] is True

    score_body = (
        await api_client.get(
            f"/v1/pilot/experiments/{pilot['id']}/score",
            headers=founder["headers"],
        )
    ).json()
    assert score_body["total_unique_responses"] == 2
    assert score_body["fulfilled_paid_orders"] == 1
    assert score_body["refunded_or_cancelled_excluded"] == 1
    assert score_body["validated_revenue_inr"] == "100.00"


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a05_paid_food_sales_trigger_fssai_compliance_check_first(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A05: Paid home-food sales MUST be blocked until FSSAI & GST compliance check completes."""
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running for A05 end-to-end check.")

    founder = await register_test_founder(display_name="Lakshmi A05")

    # Attempting paid pilot before compliance check -> blocked with 428 Precondition Required
    blocked = await api_client.post(
        "/v1/pilot/experiments",
        headers=founder["headers"],
        json={
            "option_title": "Paid Home Tiffins",
            "spend_cap_inr": "1000.00",
            "item_price_inr": "100.00",
            "accepts_paid_orders": True,
            "menu_items_te": ["ఇడ్లీ", "సాంబార్"],
        },
    )
    assert blocked.status_code == 428
    assert blocked.json()["error"]["code"] == "COMPLIANCE_CHECK_REQUIRED"

    # Complete mandatory pre-activity compliance check (FSSAI + GST triage)
    comp = await api_client.post(
        "/v1/pilot/compliance-check",
        headers=founder["headers"],
        json={
            "annual_turnover_inr": "360000",
            "kind_of_business": "home_tiffin_kitchen",
            "daily_meal_capacity": 15,
            "sales_channel": "delivery_aggregator",
            "acknowledge_compliance": True,
        },
    )
    assert comp.status_code == 200
    comp_data = comp.json()
    assert comp_data["fssai"]["outcome"] == "applicable"
    assert comp_data["gst"]["outcome"] == "applicable"
    assert "Sec 9(5)" in comp_data["gst"]["matched_tier"]
    assert comp_data["can_proceed_to_paid_sales"] is True

    # Now creating paid pilot succeeds cleanly
    allowed = await api_client.post(
        "/v1/pilot/experiments",
        headers=founder["headers"],
        json={
            "option_title": "Paid Home Tiffins",
            "spend_cap_inr": "1000.00",
            "item_price_inr": "100.00",
            "accepts_paid_orders": True,
            "menu_items_te": ["ఇడ్లీ", "సాంబార్"],
        },
    )
    assert allowed.status_code == 201
    assert "whatsapp_share_text_te" in allowed.json()["menu_card_payload"]


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a09_paused_pmegp_and_missing_facts_never_fabricate_eligibility(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A09: Paused PMEGP returns stale_or_paused; missing facts returns missing_facts."""
    corpus = load_policy_corpus()
    pmegp = next(r for r in corpus.rules if r.rule_code == "PMEGP_KVIC_STATUS")
    paused_res = evaluate_policy_rule(pmegp, {"project_cost_inr": 100000}, as_of=date(2026, 6, 1))
    assert paused_res.outcome == "stale_or_paused"
    assert "PMMY_MUDRA" in paused_res.fallback_rule_codes

    pmmy = next(r for r in corpus.rules if r.rule_code == "PMMY_MUDRA")
    missing_res = evaluate_policy_rule(pmmy, {}, as_of=date(2026, 6, 1))
    assert missing_res.outcome == "missing_facts"
    assert "loan_amount_requested_inr" in missing_res.missing_facts

    if not live_db_enabled():
        return

    founder = await register_test_founder(display_name="Lakshmi A09")
    incomplete = await api_client.post(
        "/v1/pilot/compliance-check",
        headers=founder["headers"],
        json={"annual_turnover_inr": "360000", "acknowledge_compliance": True},
    )
    assert incomplete.status_code == 200
    body = incomplete.json()
    assert body["fssai"]["outcome"] == "missing_facts"
    assert body["can_proceed_to_paid_sales"] is False
