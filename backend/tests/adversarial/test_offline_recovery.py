"""Adversarial Verification Group 4 — Offline, Recovery & Control (A10, A12, A13, A17, A18, A19)."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.services.compiler.binding import BoundPreviewPayload, compute_preview_hash
from app.services.gateways.mock_adapters import MockSpeechAdapter
from tests.conftest import live_db_enabled


@pytest.mark.adversarial
@pytest.mark.live_db
@pytest.mark.asyncio
async def test_a10_duplicate_offline_operation_id_deduplicated_and_atomic_rollback(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A10: Retried offline batch with identical (founder_id, operation_id) commits only once."""
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running for A10 live DB check.")

    founder = await register_test_founder(display_name="Lakshmi A10")
    headers = founder["headers"]
    now = datetime.now(UTC)
    expires = now + timedelta(minutes=10)
    op_id = f"op_offline_{uuid4().hex[:10]}"

    bound = BoundPreviewPayload(
        founder_id=founder["founder_id"],
        action_id="act-offline-1",
        action_type="expense",
        expected_record_version=1,
        amount_inr=Decimal("600.00"),
        items=[{"item": "vegetables"}],
        expires_at=expires,
    )
    p_hash = compute_preview_hash(bound)

    batch_payload = {
        "operations": [
            {
                "operation_id": op_id,
                "action_type": "expense",
                "expected_record_version": 1,
                "preview_hash": p_hash,
                "expires_at": expires.isoformat(),
                "payload": {
                    "action_id": "act-offline-1",
                    "amount_inr": "600.00",
                    "items": [{"item": "vegetables"}],
                    "note": "Offline vegetables purchase",
                },
                "client_created_at": now.isoformat(),
            }
        ]
    }

    first = await api_client.post("/v1/sync/batch", headers=headers, json=batch_payload)
    assert first.status_code == 200
    assert first.json()["results"][0]["status"] == "committed"

    # Retry identical offline batch -> deduplicated, zero double-count
    retry = await api_client.post("/v1/sync/batch", headers=headers, json=batch_payload)
    assert retry.status_code == 200
    assert retry.json()["results"][0]["status"] == "deduplicated"

    # Verify capital firewall shows exactly ₹600 spent (not ₹1,200)
    await api_client.post(
        "/v1/context/capital-firewall",
        headers=headers,
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )
    fw = (await api_client.get("/v1/context/capital-firewall", headers=headers)).json()
    assert fw["spent_so_far_inr"] == "600.00"

    # Atomic batch rollback test: 1 valid op + 1 tampered hash rolls back entire batch
    op_atomic_ok = f"op_atomic_ok_{uuid4().hex[:8]}"
    bound_ok = BoundPreviewPayload(
        founder_id=founder["founder_id"],
        action_id="act-atomic-1",
        action_type="expense",
        expected_record_version=1,
        amount_inr=Decimal("250.00"),
        items=[],
        expires_at=expires,
    )
    rollback_resp = await api_client.post(
        "/v1/sync/batch",
        headers=headers,
        json={
            "atomic_batch": True,
            "operations": [
                {
                    "operation_id": op_atomic_ok,
                    "action_type": "expense",
                    "expected_record_version": 1,
                    "preview_hash": compute_preview_hash(bound_ok),
                    "expires_at": expires.isoformat(),
                    "payload": {"action_id": "act-atomic-1", "amount_inr": "250.00", "items": []},
                    "client_created_at": now.isoformat(),
                },
                {
                    "operation_id": f"op_tampered_{uuid4().hex[:8]}",
                    "action_type": "expense",
                    "expected_record_version": 1,
                    "preview_hash": "f" * 64,
                    "expires_at": expires.isoformat(),
                    "payload": {"action_id": "act-bad", "amount_inr": "900.00", "items": []},
                    "client_created_at": now.isoformat(),
                },
            ],
        },
    )
    assert rollback_resp.status_code == 200
    assert rollback_resp.json()["batch_rolled_back"] is True
    fw_after = (await api_client.get("/v1/context/capital-firewall", headers=headers)).json()
    assert fw_after["spent_so_far_inr"] == "600.00"


@pytest.mark.adversarial
@pytest.mark.live_db
@pytest.mark.asyncio
async def test_a12_unresolved_referral_surfaces_verified_fallback_contact(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A12: Unresolved/failed referral MUST surface verified fallback contact + Plan Repair."""
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running for A12 live DB check.")

    founder = await register_test_founder(display_name="Lakshmi A12")
    headers = founder["headers"]

    await api_client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": "referral_sharing", "action": "grant"},
    )
    resources = (await api_client.get("/v1/connect/resources")).json()
    assert len(resources) >= 2

    ref = (
        await api_client.post(
            "/v1/connect/referrals",
            headers=headers,
            json={
                "resource_id": resources[0]["id"],
                "fallback_resource_id": resources[1]["id"],
                "summary_payload": {"need": "PMMY Shishu loan guidance"},
            },
        )
    ).json()

    for step in ("consent_confirmed", "shared", "scheduled", "visited"):
        tr = await api_client.patch(
            f"/v1/connect/referrals/{ref['id']}/transition",
            headers=headers,
            json={"target_status": step},
        )
        assert tr.status_code == 200

    # Mark visit unresolved -> MUST surface verified fallback contact and refresh Plan Repair tasks
    unresolved = await api_client.patch(
        f"/v1/connect/referrals/{ref['id']}/transition",
        headers=headers,
        json={
            "target_status": "outcome_logged",
            "resolved": False,
            "outcome_notes": "Unresolved: officer unavailable at branch.",
        },
    )
    assert unresolved.status_code == 200
    body = unresolved.json()
    assert body["fallback_surfaced"] is True
    assert body["fallback_resource"] is not None
    assert body["fallback_resource"]["id"] == resources[1]["id"]
    assert body["fallback_resource"]["verified_at"] is not None

    actions = (await api_client.get("/v1/ops/daily-actions", headers=headers)).json()
    assert len(actions) == 3
    assert actions[0]["trigger_event"] == "referral_unresolved"


@pytest.mark.adversarial
@pytest.mark.live_db
@pytest.mark.asyncio
async def test_a13_wrong_teach_back_simplifies_without_blocking(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A13: Wrong Adaptive Teach-Back simplifies Telugu explanation without blocking founder."""
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running for A13 live DB check.")

    founder = await register_test_founder(display_name="Lakshmi A13")
    headers = founder["headers"]

    wrong = await api_client.post(
        "/v1/finance/teach-back",
        headers=headers,
        json={"action": "answer", "selected_option": "profit"},
    )
    assert wrong.status_code == 200
    body = wrong.json()
    assert body["understood"] is False
    assert body["blocked"] is False
    assert body["can_continue"] is True
    assert "అడ్వాన్స్" in body["explanation_te"]

    skip = await api_client.post(
        "/v1/finance/teach-back",
        headers=headers,
        json={"action": "skip"},
    )
    assert skip.status_code == 200
    assert skip.json()["blocked"] is False
    assert skip.json()["can_continue"] is True


@pytest.mark.adversarial
@pytest.mark.asyncio
async def test_a17_asr_outage_signals_keypad_fallback_cleanly(api_client: AsyncClient) -> None:
    """A17: ASR outage triggers clean keypad fallback at both adapter and HTTP API layers."""
    adapter = MockSpeechAdapter(simulate_outage=True)
    with pytest.raises(RuntimeError, match="keypad fallback"):
        await adapter.transcribe(b"voice-input")

    resp = await api_client.post(
        "/v1/compiler/transcribe",
        json={"audio_text_stub": "ten tiffins", "simulate_outage": True},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["fallback_required"] is True
    assert body["fallback_mode"] == "keypad"
    assert body["transcript"] is None


@pytest.mark.adversarial
@pytest.mark.live_db
@pytest.mark.asyncio
async def test_a18_rejected_ai_advice_leaves_database_unchanged(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A18: Ambiguous draft or rejected AI advice leaves all business DB tables untouched."""
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running for A18 live DB check.")

    founder = await register_test_founder(display_name="Lakshmi A18")
    headers = founder["headers"]

    # Ambiguous transcript triggers 1 Telugu clarification question and zero drafts/writes
    ambiguous = await api_client.post(
        "/v1/compiler/draft",
        headers=headers,
        json={"transcript": "ten ₹100 tiffins, ₹600 vegetables"},
    )
    assert ambiguous.status_code == 200
    assert ambiguous.json()["status"] == "needs_clarification"
    assert ambiguous.json()["drafts"] == []

    # Clarified transcript emits drafts, then founder rejects them -> DB remains empty
    drafted = await api_client.post(
        "/v1/compiler/draft",
        headers=headers,
        json={
            "transcript": "ten ₹100 tiffins, ₹600 vegetables",
            "clarification_answers": {"payment_status": "paid", "purchase_status": "bought"},
        },
    )
    assert drafted.status_code == 200
    assert drafted.json()["status"] == "drafted"
    first_action_id = drafted.json()["drafts"][0]["action_id"]

    rej = await api_client.post(
        "/v1/compiler/reject",
        headers=headers,
        json={"action_id": first_action_id, "reason": "founder_changed_mind"},
    )
    assert rej.status_code == 200
    assert rej.json()["rejected"] is True
    assert rej.json()["database_modified"] is False

    orders = (await api_client.get("/v1/ops/orders", headers=headers)).json()
    assert orders == []


@pytest.mark.adversarial
@pytest.mark.live_db
@pytest.mark.asyncio
async def test_a19_dropped_connection_draft_recovers_cleanly_on_reconnect(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    """A19: Draft created & queued before offline drop commits cleanly upon reconnect sync."""
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running for A19 live DB check.")

    founder = await register_test_founder(display_name="Lakshmi A19")
    headers = founder["headers"]

    # Founder previews before connection drops (saved locally in IndexedDB on client)
    preview = (
        await api_client.post(
            "/v1/compiler/preview",
            headers=headers,
            json={
                "action_id": "act-drop-recover",
                "action_type": "sale",
                "amount_inr": "1000.00",
                "items": [{"item": "tiffin", "qty": 10}],
            },
        )
    ).json()

    # Upon reconnect, offline sync worker replays the preserved draft with its exact preview_hash
    op_id = f"op_reconnect_{uuid4().hex[:10]}"
    synced = await api_client.post(
        "/v1/sync/batch",
        headers=headers,
        json={
            "operations": [
                {
                    "operation_id": op_id,
                    "action_type": "sale",
                    "expected_record_version": preview["expected_record_version"],
                    "preview_hash": preview["preview_hash"],
                    "expires_at": preview["expires_at"],
                    "payload": {
                        "action_id": preview["action_id"],
                        "amount_inr": preview["amount_inr"],
                        "items": preview["items"],
                        "note": "Recovered after 3G drop",
                    },
                    "client_created_at": datetime.now(UTC).isoformat(),
                }
            ]
        },
    )
    assert synced.status_code == 200
    assert synced.json()["results"][0]["status"] == "committed"
