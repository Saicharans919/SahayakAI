"""Sprint 3 & Sprint 4 verification suite:
- CASE-05, DATA-08, RELEASE-06: Audience gate, purpose grants, emergency stops
- OPS-01, ENTRY-03: Typed no-write rehearsal bridge & decline-now / keep-running
- OPS-04..08: Kurnool kirana 5-step worked oracle with exact paise conservation
- EVID-06, EVID-10: Private venture-scoped written quotes & receipt binding/withdrawal
- EVID-04, EVID-08: Competing-authority lineage HOLD & delivery vs merchant onboarding
- DATA-04, DATA-07: Strict cookie-only cutover & out-of-DB durable revocation barrier
- RELEASE-04: Truthful /health & telemetry cohort classification
"""

from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.core.revocation_barrier import reset_barrier_memory
from app.core.security import (
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    SESSION_COOKIE_NAME,
    reset_revocation_cache,
)
from tests.conftest import live_db_enabled

requires_live_db = pytest.mark.skipif(
    not live_db_enabled(),
    reason="Set RUN_LIVE_DB_TESTS=1 to run live PostgreSQL Sprint 3 & 4 tests.",
)


@pytest.fixture(autouse=True)
def _reset_caches():
    reset_revocation_cache()
    reset_barrier_memory()
    get_settings.cache_clear()
    yield
    reset_revocation_cache()
    reset_barrier_memory()
    get_settings.cache_clear()


# ---------------------------------------------------------------------------
# 1. Audience Gate, Purpose Grants & Emergency Stop (CASE-05, DATA-08, RELEASE-06)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("audience", ["child", "unknown", "garbage_value"])
async def test_audience_gate_blocks_voice_and_adult_egress(
    api_client: AsyncClient,
    audience: str,
) -> None:
    tr = await api_client.post(
        "/v1/compiler/transcribe",
        json={"audio_text_stub": "doodh 150", "language_hint": "hi-IN"},
        headers={"X-Sahayak-Audience": audience},
    )
    assert tr.status_code == 403
    assert tr.json()["error"]["code"] == "AUDIENCE_RESTRICTED"


@pytest.mark.asyncio
async def test_purpose_grant_denied_and_emergency_stop_switches(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    denied = await api_client.post(
        "/v1/compiler/transcribe",
        json={"audio_text_stub": "paalu 100", "language_hint": "te-IN"},
        headers={"X-Sahayak-Purpose-Grant": "denied"},
    )
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "PURPOSE_GRANT_DENIED"

    monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "true")
    get_settings.cache_clear()
    stopped = await api_client.post(
        "/v1/compiler/transcribe",
        json={"audio_text_stub": "paalu 100", "language_hint": "te-IN"},
    )
    assert stopped.status_code == 503
    assert stopped.json()["error"]["code"] == "EMERGENCY_STOP_ACTIVE"

    health = await api_client.get("/health")
    assert health.status_code == 200
    assert health.json()["emergency_stop_egress"] is True


# ---------------------------------------------------------------------------
# 2. Typed No-Write Rehearsal Bridge (OPS-01, ENTRY-03)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_rehearsal_bridge_paid_partial_unpaid_unknown_and_child(
    api_client: AsyncClient,
) -> None:
    # Child/unknown stays strictly in isolated fictional learning
    child = await api_client.post(
        "/v1/decisions/rehearsal-bridge",
        json={"audience_mode": "child", "offered_price_paise": 5000, "units": 2},
    )
    assert child.status_code == 200
    assert child.json()["saved"] is False
    assert child.json()["is_journal_record"] is False
    assert child.json()["fictional_learning_only"] is True
    assert child.json()["adult_bridge_blocked"] is True

    # Impossible capacity yields explicit Decline this order now
    over_cap = await api_client.post(
        "/v1/decisions/rehearsal-bridge",
        json={
            "language_code": "en",
            "offered_price_paise": 10000,
            "units": 20,
            "capacity_units": 10,
            "payment_status": "unknown",
        },
    )
    assert over_cap.status_code == 200
    oc = over_cap.json()
    assert oc["binding_constraint_code"] == "capacity_exceeded"
    assert oc["outcome"] == "not_yet"
    assert oc["decline_banner"] == "Decline this order now."
    assert oc["receipt"]["verdict"] == "do_not_spend"

    # Partial payment splits cash received vs unpaid receivable accurately
    partial = await api_client.post(
        "/v1/decisions/rehearsal-bridge",
        json={
            "language_code": "en",
            "entry_mode": "existing_operator",
            "offered_price_paise": 10000,
            "units": 5,
            "capacity_units": 10,
            "handover_status": "handed_over",
            "payment_status": "partial",
            "amount_received_paise": 20000,
            "founder_choice": "keep_running",
        },
    )
    assert partial.status_code == 200
    pb = partial.json()
    assert pb["saved"] is False
    assert pb["is_journal_record"] is False
    assert pb["outcome"] == "keep_running"
    assert pb["practice_summary"]["gross_offer_paise"] == 50000
    assert pb["practice_summary"]["cash_received_paise"] == 20000
    assert pb["practice_summary"]["unpaid_receivable_paise"] == 30000

    # No-budget / unknown spend completes cleanly without inventing ₹0 or debt
    no_budget = await api_client.post(
        "/v1/decisions/rehearsal-bridge",
        json={
            "language_code": "en",
            "payment_status": "unknown",
        },
    )
    assert no_budget.status_code == 200
    assert no_budget.json()["practice_summary"]["cash_gap_paise"] is None
    assert no_budget.json()["practice_summary"]["scenario_spend_paise"] is None


# ---------------------------------------------------------------------------
# 3. Competing-Authority Lineage & Channel Claims (EVID-04, EVID-08)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_competing_authority_conflict_and_supersession(api_client: AsyncClient) -> None:
    today = date.today().isoformat()
    conflict = await api_client.post(
        "/v1/policy/authority-admit",
        json={
            "as_of": today,
            "claims": [
                {
                    "claim_id": "rev_a",
                    "authority": "AP_GOV",
                    "revision_family": "trade_rule",
                    "rank": "governing",
                    "effective_from": "2025-01-01",
                    "provenance_verified": True,
                    "summary": "Rule text A",
                },
                {
                    "claim_id": "rev_b",
                    "authority": "AP_GOV",
                    "revision_family": "trade_rule",
                    "rank": "governing",
                    "effective_from": "2025-06-01",
                    "provenance_verified": True,
                    "summary": "Rule text A",
                },
                {
                    "claim_id": "adv_1",
                    "authority": "DIRECTORY",
                    "revision_family": "trade_rule",
                    "rank": "advisory",
                    "effective_from": "2025-06-01",
                    "provenance_verified": True,
                    "summary": "Directory lead",
                },
            ],
        },
    )
    assert conflict.status_code == 200
    c_body = conflict.json()
    assert c_body["status"] == "hold_conflict"
    assert c_body["admitted_claim_id"] is None
    assert set(c_body["conflicting_claim_ids"]) == {"rev_a", "rev_b"}
    assert c_body["advisory_context_ids"] == ["adv_1"]

    resolved = await api_client.post(
        "/v1/policy/authority-admit",
        json={
            "as_of": today,
            "claims": [
                {
                    "claim_id": "rev_a",
                    "authority": "AP_GOV",
                    "revision_family": "trade_rule",
                    "rank": "governing",
                    "effective_from": "2025-01-01",
                    "provenance_verified": True,
                    "summary": "Old",
                },
                {
                    "claim_id": "rev_b",
                    "authority": "AP_GOV",
                    "revision_family": "trade_rule",
                    "rank": "governing",
                    "effective_from": "2025-06-01",
                    "supersedes_revision_id": "rev_a",
                    "provenance_verified": True,
                    "summary": "New",
                },
            ],
        },
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "admitted"
    assert resolved.json()["admitted_claim_id"] == "rev_b"


@pytest.mark.asyncio
async def test_buyer_delivery_never_implies_merchant_onboarding(api_client: AsyncClient) -> None:
    resp = await api_client.post(
        "/v1/policy/channel-claims",
        json={
            "platform": "DemoApp",
            "district": "Kurnool",
            "activity": "home_tiffin",
            "as_of": date.today().isoformat(),
            "claims": [
                {
                    "claim_id": "del_1",
                    "claim_type": "buyer_delivery",
                    "platform": "DemoApp",
                    "district": "Kurnool",
                    "activity": "home_tiffin",
                    "supported": True,
                    "effective_from": "2025-01-01",
                    "provenance_verified": True,
                }
            ],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["buyer_delivery_status"] == "verified_supported"
    assert body["merchant_onboarding_status"] == "missing_or_unverified"
    assert body["merchant_recommendation_allowed"] is False


# ---------------------------------------------------------------------------
# 4. Truthful /health & Telemetry Cohort Classification (RELEASE-04)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_truthful_health_reports_mock_cohort_state(api_client: AsyncClient) -> None:
    resp = await api_client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["telemetry_cohort_state"] == "mock_or_fixture"
    assert body["cookie_only_auth"] is False


# ---------------------------------------------------------------------------
# 5. Live PostgreSQL: Kurnool Kirana 5-Step Worked Oracle (OPS-04..08)
# ---------------------------------------------------------------------------


@requires_live_db
@pytest.mark.asyncio
async def test_kurnool_kirana_worked_oracle_and_append_only_ledger(
    api_client: AsyncClient,
    register_test_founder,
) -> None:
    user = await register_test_founder(display_name="Kirana Oracle")
    headers = user["headers"]

    order_resp = await api_client.post(
        "/v1/ops/orders",
        headers=headers,
        json={
            "customer_label": "Kurnool Regular",
            "items": [{"item": "Groceries", "qty": 1}],
            "total_amount_inr": "1200.00",
        },
    )
    assert order_resp.status_code == 201, order_resp.text
    order_id = order_resp.json()["id"]

    # Unknown operation reconciliation before any write
    rec_missing = await api_client.get(
        f"/v1/ops/orders/{order_id}/events/op_nonexistent_1",
        headers=headers,
    )
    assert rec_missing.status_code == 200
    assert rec_missing.json()["reconciliation_status"] == "status_unknown"

    # Step 1: Collect ₹200 cash advance (sale NOT recognized yet)
    op_adv = f"k_adv_{uuid4().hex[:8]}"
    s1 = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": op_adv,
            "event_type": "advance",
            "amount_paise": 20000,
            "payment_channel": "cash",
        },
    )
    assert s1.status_code == 201, s1.text
    p1 = s1.json()["projection"]
    assert p1["advance_liability_paise"] == 20000
    assert p1["physical_cash_received_paise"] == 20000
    assert p1["recognized_sales_paise"] == 0
    assert p1["conservation_balanced"] is True

    # Idempotent replay returns exact same event_id (deduplicated=True)
    s1_dup = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": op_adv,
            "event_type": "advance",
            "amount_paise": 20000,
            "payment_channel": "cash",
        },
    )
    assert s1_dup.status_code == 200
    assert s1_dup.json()["deduplicated"] is True
    assert s1_dup.json()["event_id"] == s1.json()["event_id"]

    # Same operation_id with modified body conflicts (409)
    s1_conflict = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": op_adv,
            "event_type": "advance",
            "amount_paise": 25000,
            "payment_channel": "cash",
        },
    )
    assert s1_conflict.status_code == 409
    assert s1_conflict.json()["error"]["code"] == "OPERATION_PAYLOAD_CONFLICT"

    # Step 2: Handover allocation (₹200 advance + ₹300 cash + ₹200 digital + ₹500 credit)
    s2 = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": f"k_hand_{uuid4().hex[:8]}",
            "event_type": "handover_settlement",
            "amount_paise": 120000,
            "payment_channel": "mixed",
            "allocation": {
                "advance_applied_paise": 20000,
                "cash_paise": 30000,
                "digital_paise": 20000,
                "credit_paise": 50000,
            },
        },
    )
    assert s2.status_code == 201, s2.text
    p2 = s2.json()["projection"]
    assert p2["recognized_sales_paise"] == 120000
    assert p2["physical_cash_received_paise"] == 50000
    assert p2["digital_received_paise"] == 20000
    assert p2["outstanding_credit_paise"] == 50000
    assert p2["advance_liability_paise"] == 0
    assert p2["conservation_balanced"] is True

    # Step 3: ₹250 return against credit (no cash refund invented)
    s3 = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": f"k_ret_{uuid4().hex[:8]}",
            "event_type": "credit_return",
            "amount_paise": 25000,
            "payment_channel": "credit_reduction",
        },
    )
    assert s3.status_code == 201, s3.text
    p3 = s3.json()["projection"]
    assert p3["recognized_sales_paise"] == 95000
    assert p3["outstanding_credit_paise"] == 25000
    assert p3["physical_cash_received_paise"] == 50000
    assert p3["conservation_balanced"] is True

    # Step 4: Collect ₹200 cash (distinct operation_id from ₹200 advance!)
    s4 = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": f"k_col_{uuid4().hex[:8]}",
            "event_type": "credit_collection",
            "amount_paise": 20000,
            "payment_channel": "cash",
        },
    )
    assert s4.status_code == 201, s4.text
    col_event_id = s4.json()["event_id"]
    p4 = s4.json()["projection"]
    assert p4["physical_cash_received_paise"] == 70000
    assert p4["outstanding_credit_paise"] == 5000

    # ₹60 collection against ₹50 outstanding rejected (422, NEVER clamped)
    overcol = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": f"k_over_{uuid4().hex[:8]}",
            "event_type": "credit_collection",
            "amount_paise": 6000,
            "payment_channel": "cash",
        },
    )
    assert overcol.status_code == 422
    assert overcol.json()["error"]["code"] == "CREDIT_OVERCOLLECTION"

    # Step 5: Reverse ₹200 collection + append corrected ₹150 receipt
    s5_rev = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": f"k_rev_{uuid4().hex[:8]}",
            "event_type": "collection_reversal",
            "amount_paise": 20000,
            "payment_channel": "cash",
            "linked_event_id": col_event_id,
        },
    )
    assert s5_rev.status_code == 201, s5_rev.text

    s5_rep = await api_client.post(
        f"/v1/ops/orders/{order_id}/events",
        headers=headers,
        json={
            "operation_id": f"k_rep_{uuid4().hex[:8]}",
            "event_type": "collection_replacement",
            "amount_paise": 15000,
            "payment_channel": "cash",
            "linked_event_id": col_event_id,
        },
    )
    assert s5_rep.status_code == 201, s5_rep.text
    p_final = s5_rep.json()["projection"]
    assert p_final["recognized_sales_paise"] == 95000
    assert p_final["physical_cash_received_paise"] == 65000
    assert p_final["digital_received_paise"] == 20000
    assert p_final["outstanding_credit_paise"] == 10000
    assert (
        p_final["physical_cash_received_paise"]
        + p_final["digital_received_paise"]
        + p_final["outstanding_credit_paise"]
        == p_final["recognized_sales_paise"]
    )
    assert p_final["conservation_balanced"] is True

    # Reconcile committed operation
    rec_ok = await api_client.get(
        f"/v1/ops/orders/{order_id}/events/{op_adv}",
        headers=headers,
    )
    assert rec_ok.status_code == 200
    assert rec_ok.json()["reconciliation_status"] == "committed"

    # Append-only trigger blocks DELETE by sahayak_app
    app_engine = create_async_engine(get_settings().database_url)
    try:
        async with app_engine.begin() as conn:
            await conn.execute(
                text("SELECT set_config('app.current_founder_id', :fid, true)"),
                {"fid": str(user["founder_id"])},
            )
            with pytest.raises(DBAPIError):
                await conn.execute(
                    text("DELETE FROM order_ledger_events WHERE order_id = :oid"),
                    {"oid": UUID(order_id)},
                )
    finally:
        await app_engine.dispose()


# ---------------------------------------------------------------------------
# 6. Live PostgreSQL: Private Written Quotes & Venture Receipt Binding (EVID-06, EVID-10)
# ---------------------------------------------------------------------------


@requires_live_db
@pytest.mark.asyncio
async def test_venture_quotes_persistence_rls_and_withdrawal_receipt(
    api_client: AsyncClient,
    register_test_founder,
) -> None:
    owner_a = await register_test_founder(display_name="Quote Owner A")
    owner_b = await register_test_founder(display_name="Quote Owner B")

    vc = await api_client.post(
        "/v1/venture-cases",
        headers=owner_a["headers"],
        json={
            "label": "Kurnool Tile Job",
            "business_category": "retail_vending",
            "confirmed_facts": {"skills": "Tile laying", "buyer_notes": "Room job confirmed"},
        },
    )
    assert vc.status_code == 201
    vid = vc.json()["venture_id"]

    q_resp = await api_client.post(
        f"/v1/venture-cases/{vid}/quotes",
        headers=owner_a["headers"],
        json={
            "quote_code": "Q_TILE_12",
            "label": "12 Tile Boxes MOQ",
            "amount_paise": 240000,
            "moq_packs": 12,
            "scope_district": "Kurnool",
            "expires_on": (date.today() + timedelta(days=7)).isoformat(),
            "required": True,
        },
    )
    assert q_resp.status_code == 201, q_resp.text
    qid = q_resp.json()["id"]

    # Owner B isolated via RLS
    assert (
        await api_client.get(f"/v1/venture-cases/{vid}/quotes", headers=owner_b["headers"])
    ).status_code == 404

    # Active quote produces exact receipt line
    rcpt_before = await api_client.post(
        f"/v1/venture-cases/{vid}/decision-receipt",
        headers=owner_a["headers"],
        json={
            "language_code": "en",
            "scenario": {
                "cash_ceiling": {
                    "pool": "business_only",
                    "total_paise": 200000,
                    "commitments_paise": 0,
                    "commitments_complete": True,
                }
            },
        },
    )
    assert rcpt_before.status_code == 200
    assert "Q_TILE_12" in rcpt_before.json()["dependency_pin"]["active_quote_ids"]

    # Withdraw quote -> bumps case_revision and invalidates dependent lines while preserving skills/buyer_notes
    wd = await api_client.post(
        f"/v1/venture-cases/{vid}/quotes/{qid}/withdraw",
        headers=owner_a["headers"],
        json={"reason": "supplier_changed_moq"},
    )
    assert wd.status_code == 200
    assert wd.json()["effective_status"] == "withdrawn"

    rcpt_after = await api_client.post(
        f"/v1/venture-cases/{vid}/decision-receipt",
        headers=owner_a["headers"],
        json={"language_code": "en"},
    )
    assert rcpt_after.status_code == 200
    after_body = rcpt_after.json()
    assert after_body["dependency_pin"]["case_revision"] == 2
    assert "Q_TILE_12" in after_body["dependency_pin"]["withdrawn_or_expired_quote_ids"]
    fact_keys = {f["key"] for f in after_body["receipt"]["confirmed_facts"]}
    assert "skills" in fact_keys and "buyer_notes" in fact_keys
    assert after_body["receipt"]["verdict"] != "go"


# ---------------------------------------------------------------------------
# 7. Live PostgreSQL: Cookie-Only Mode & Out-of-DB Durable Revocation Barrier (DATA-04, DATA-07)
# ---------------------------------------------------------------------------


@requires_live_db
@pytest.mark.asyncio
async def test_cookie_only_cutover_and_external_revocation_barrier_survives_db_restore(
    api_client: AsyncClient,
    register_test_founder,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    barrier_file = tmp_path / "revocation_barrier.jsonl"
    monkeypatch.setenv("REVOCATION_BARRIER_PATH", str(barrier_file))
    get_settings.cache_clear()

    user = await register_test_founder(display_name="Barrier Founder")
    fid: UUID = user["founder_id"]

    # Login to obtain HttpOnly session cookie + CSRF token
    login = await api_client.post(
        "/v1/auth/login",
        json={"phone": user["phone"], "password": user["password"]},
    )
    assert login.status_code == 200
    session_tok = login.cookies[SESSION_COOKIE_NAME]
    csrf_tok = login.cookies[CSRF_COOKIE_NAME]
    api_client.cookies.clear()

    # Enable strict cookie-only cutover
    monkeypatch.setenv("REQUIRE_COOKIE_SESSION_AUTH", "true")
    get_settings.cache_clear()

    bearer_denied = await api_client.get("/v1/auth/me", headers=user["headers"])
    assert bearer_denied.status_code == 401
    assert bearer_denied.json()["error"]["code"] == "COOKIE_SESSION_REQUIRED"

    try:
        api_client.cookies.update({SESSION_COOKIE_NAME: session_tok, CSRF_COOKIE_NAME: csrf_tok})
        cookie_ok = await api_client.get(
            "/v1/auth/me",
            headers={CSRF_HEADER_NAME: csrf_tok},
        )
        assert cookie_ok.status_code == 200

        # Erase account -> writes durable tombstone outside PostgreSQL
        erase = await api_client.post(
            "/v1/consents/erase",
            json={"password": user["password"], "confirm_erasure": True},
            headers={CSRF_HEADER_NAME: csrf_tok},
        )
        assert erase.status_code == 200
        assert barrier_file.exists()

        # Simulate restoring an older DB backup (clear erased_at & reset epoch in Postgres + clear RAM cache!)
        reset_revocation_cache()
        reset_barrier_memory()
        admin_engine = create_async_engine(get_settings().database_admin_url)
        try:
            async with admin_engine.begin() as conn:
                await conn.execute(
                    text("UPDATE founders SET erased_at = NULL, permission_epoch = 1 WHERE id = :fid"),
                    {"fid": fid},
                )
        finally:
            await admin_engine.dispose()

        # Even with restored DB row and cleared memory cache, external barrier STILL blocks access!
        api_client.cookies.update({SESSION_COOKIE_NAME: session_tok, CSRF_COOKIE_NAME: csrf_tok})
        after_restore = await api_client.get("/v1/auth/me")
        assert after_restore.status_code == 401

        # Missing required barrier fails closed with 503
        monkeypatch.setenv("REVOCATION_BARRIER_PATH", "")
        monkeypatch.setenv("REVOCATION_BARRIER_REQUIRED", "true")
        get_settings.cache_clear()
        barrier_down = await api_client.get("/v1/auth/me")
        assert barrier_down.status_code == 503
        assert barrier_down.json()["error"]["code"] == "REVOCATION_BARRIER_UNAVAILABLE"

        # Also sanity-check /health reports degraded when required barrier is unavailable
        h = await api_client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "degraded"
        assert h.json()["cookie_only_auth"] is True
        assert datetime.now(UTC).year >= 2026
    finally:
        api_client.cookies.clear()
