"""Session 1 verification tests for B1 (reconcile), B2 (reversal-aware reserve),
B3 (scrubbed QA traces), B4 (expired sync rejection), and B5 (Hindi Decimal responses).
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.core.telemetry import scrub_telemetry_payload
from app.core.trace_store import clear_pipeline_traces
from app.services.compiler.binding import BoundPreviewPayload, compute_preview_hash
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.finance.guard import build_hindi_finance_explanation
from tests.conftest import live_db_enabled


def test_b3_scrub_telemetry_payload_recursively_strips_nested_dicts_and_lists() -> None:
    raw = {
        "status": "drafted",
        "transcript": "milk 150 rupees",
        "filename": "bill.jpg",
        "draft_count": 1,
        "drafts": [{"note": "secret", "amount": "150"}],
        "nested": {
            "note": "private note",
            "items": [{"item": "milk"}],
            "safe_key": "ok",
            "records": [
                {
                    "customer_name": "Ramesh",
                    "display_name": "Lakshmi",
                    "counterparty_label": "Suresh",
                    "ocr_text": "PAN ABCDE1234F",
                    "latency_ms": 42,
                }
            ],
        },
    }
    cleaned = scrub_telemetry_payload(raw)
    assert cleaned["status"] == "drafted"
    assert cleaned["draft_count"] == 1
    assert "transcript" not in cleaned
    assert "filename" not in cleaned
    assert "drafts" not in cleaned
    assert "note" not in cleaned["nested"]
    assert "items" not in cleaned["nested"]
    assert cleaned["nested"]["safe_key"] == "ok"
    rec = cleaned["nested"]["records"][0]
    assert rec == {"latency_ms": 42}


def test_b5_hindi_finance_explanation_uses_exact_decimal_outputs() -> None:
    out = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=Decimal("100.00"),
            ingredient_cost_per_meal_inr=Decimal("70.00"),
            daily_meals=10,
            founder_hours_per_day=Decimal("5.00"),
            business_category="food",
            economic_archetype="make_to_order",
            unit_label="meal",
        )
    )
    explanation_hi, teach_back_hi = build_hindi_finance_explanation(out)
    assert f"₹{out.revenue_inr}" in explanation_hi
    assert f"₹{out.total_operating_cost_inr}" in explanation_hi
    assert f"₹{out.actual_profit_inr}" in explanation_hi
    assert f"₹{out.cash_on_hand_inr}" in explanation_hi
    assert f"₹{out.shocked_plus_20_profit_inr}" in explanation_hi
    assert "₹200" in teach_back_hi
    assert "भोजन" in teach_back_hi


@pytest.mark.asyncio
async def test_b1_b2_b3_b4_b5_live_db_upgrades(
    api_client: AsyncClient,
    register_test_founder,  # type: ignore[no-untyped-def]
) -> None:
    if not live_db_enabled():
        pytest.skip("Set RUN_LIVE_DB_TESTS=1 with Postgres 16 running for B1-B5 live DB tests.")

    founder_a = await register_test_founder(display_name="Lakshmi S1A")
    founder_b = await register_test_founder(display_name="Ramesh S1B")
    headers_a = founder_a["headers"]
    headers_b = founder_b["headers"]

    # Configure ₹4,000 business limit (₹10,000 savings - ₹6,000 reserve)
    fw_set = await api_client.post(
        "/v1/context/capital-firewall",
        headers=headers_a,
        json={"total_savings_inr": "10000", "household_reserve_inr": "6000"},
    )
    assert fw_set.status_code == 200

    # B1 validation: >64 chars -> 422
    bad_op = await api_client.get(
        f"/v1/compiler/operations/{'x' * 65}",
        headers=headers_a,
    )
    assert bad_op.status_code == 422

    # B1: missing operation -> 404
    missing_op = await api_client.get(
        f"/v1/compiler/operations/op_missing_{uuid4().hex[:8]}",
        headers=headers_a,
    )
    assert missing_op.status_code == 404

    # Preview + commit ₹3,000 expense (under ₹4,000 limit)
    op_id = f"op_s1_{uuid4().hex[:12]}"
    prev = (
        await api_client.post(
            "/v1/compiler/preview",
            headers=headers_a,
            json={
                "action_id": "act-s1-milk",
                "action_type": "expense",
                "amount_inr": "3000.00",
                "items": [{"item": "milk"}],
                "note": "Daily milk stock",
            },
        )
    ).json()
    assert prev["readback_hi"] and "₹3000.00" in prev["readback_hi"]

    commit = (
        await api_client.post(
            "/v1/compiler/commit",
            headers=headers_a,
            json={
                "operation_id": op_id,
                "action_id": "act-s1-milk",
                "action_type": "expense",
                "amount_inr": "3000.00",
                "expected_record_version": prev["expected_record_version"],
                "items": prev["items"],
                "expires_at": prev["expires_at"],
                "preview_hash": prev["preview_hash"],
                "note": "Daily milk stock",
            },
        )
    ).json()
    assert commit["committed"] is True
    assert commit["receipt_hi"] and "₹3000.00" in commit["receipt_hi"]
    txn_id = commit["transaction_id"]

    # B1: founder A sees committed status; founder B gets 404 (RLS isolation)
    status_a = await api_client.get(f"/v1/compiler/operations/{op_id}", headers=headers_a)
    assert status_a.status_code == 200
    body_a = status_a.json()
    assert body_a["status"] == "committed"
    assert body_a["transaction_id"] == txn_id
    assert body_a["amount_inr"] == "3000.00"
    assert body_a["reversal_txn_id"] is None

    status_b = await api_client.get(f"/v1/compiler/operations/{op_id}", headers=headers_b)
    assert status_b.status_code == 404

    # B2: spent is ₹3,000, so another ₹1,500 expense warns in te/en/hi
    fw_before = (await api_client.get("/v1/context/capital-firewall", headers=headers_a)).json()
    assert fw_before["spent_so_far_inr"] == "3000.00"
    prev_warn = (
        await api_client.post(
            "/v1/compiler/preview",
            headers=headers_a,
            json={
                "action_id": "act-s1-warn",
                "action_type": "expense",
                "amount_inr": "1500.00",
                "items": [{"item": "oil"}],
            },
        )
    ).json()
    assert prev_warn["capital_reserve_warning"] is True
    assert prev_warn["warning_hi"]

    # Reverse the ₹3,000 expense
    rev = await api_client.post(
        "/v1/compiler/reverse",
        headers=headers_a,
        json={
            "original_txn_id": txn_id,
            "operation_id": f"op_rev_{uuid4().hex[:10]}",
            "reason": "Corrected entry",
        },
    )
    assert rev.status_code == 200
    rev_id = rev.json()["reversal_txn_id"]
    assert rev.json()["receipt_hi"]

    # B1 after reversal: status == "reversed" with linked reversal_txn_id
    status_rev = (
        await api_client.get(f"/v1/compiler/operations/{op_id}", headers=headers_a)
    ).json()
    assert status_rev["status"] == "reversed"
    assert status_rev["reversal_txn_id"] == rev_id

    # B2 after reversal: spent is back to ₹0.00 and ₹1,500 preview no longer warns
    fw_after = (await api_client.get("/v1/context/capital-firewall", headers=headers_a)).json()
    assert fw_after["spent_so_far_inr"] == "0.00"
    prev_ok = (
        await api_client.post(
            "/v1/compiler/preview",
            headers=headers_a,
            json={
                "action_id": "act-s1-nowarn",
                "action_type": "expense",
                "amount_inr": "1500.00",
                "items": [{"item": "oil"}],
            },
        )
    ).json()
    assert prev_ok["capital_reserve_warning"] is False

    # B3: QA traces must never leak transcript, filename, note, items, or drafts
    clear_pipeline_traces()
    tr_resp = await api_client.post(
        "/v1/compiler/transcribe",
        json={"audio_text_stub": "doodh 150 kharcha", "language_hint": "hi-IN"},
    )
    assert tr_resp.status_code == 200
    assert tr_resp.json()["message_hi"]

    up_resp = await api_client.post(
        "/v1/compiler/transcribe-audio",
        files={"file": ("private_voice_note.wav", b"RIFFfakewav", "audio/wav")},
        data={"language_hint": "hi-IN"},
    )
    assert up_resp.status_code == 200
    assert up_resp.json()["message_hi"]

    dr_resp = await api_client.post(
        "/v1/compiler/draft",
        headers=headers_a,
        json={"transcript": "10 tiffins ₹100 each", "language_code": "en-IN"},
    )
    assert dr_resp.status_code == 200
    assert dr_resp.json()["clarification_question_hi"]

    traces = (await api_client.get("/v1/qa/traces?limit=10")).json()
    assert len(traces) >= 3
    for trace in traces:
        payload = trace["payload"]
        for forbidden in ("transcript", "note", "items", "filename", "drafts"):
            assert forbidden not in payload, f"Leaked {forbidden} in {trace['stage']}"

    # B4: Expired new sync item rejected with preview_expired; already-committed stays deduplicated
    now = datetime.now(UTC)
    expired_at = now - timedelta(minutes=5)
    new_exp_op = f"op_exp_{uuid4().hex[:10]}"
    bound_exp = BoundPreviewPayload(
        founder_id=founder_a["founder_id"],
        action_id="act-expired-new",
        action_type="expense",
        expected_record_version=1,
        amount_inr=Decimal("120.00"),
        items=[{"item": "milk"}],
        expires_at=expired_at,
    )
    committed_bound_exp = BoundPreviewPayload(
        founder_id=founder_a["founder_id"],
        action_id="act-s1-milk",
        action_type="expense",
        expected_record_version=1,
        amount_inr=Decimal("3000.00"),
        items=[{"item": "milk"}],
        expires_at=expired_at,
    )
    sync_resp = await api_client.post(
        "/v1/sync/batch",
        headers=headers_a,
        json={
            "atomic_batch": False,
            "operations": [
                {
                    "operation_id": new_exp_op,
                    "action_type": "expense",
                    "expected_record_version": 1,
                    "preview_hash": compute_preview_hash(bound_exp),
                    "expires_at": expired_at.isoformat(),
                    "payload": {
                        "action_id": "act-expired-new",
                        "amount_inr": "120.00",
                        "items": [{"item": "milk"}],
                    },
                    "client_created_at": expired_at.isoformat(),
                },
                {
                    "operation_id": op_id,
                    "action_type": "expense",
                    "expected_record_version": 1,
                    "preview_hash": compute_preview_hash(committed_bound_exp),
                    "expires_at": expired_at.isoformat(),
                    "payload": {
                        "action_id": "act-s1-milk",
                        "amount_inr": "3000.00",
                        "items": [{"item": "milk"}],
                    },
                    "client_created_at": expired_at.isoformat(),
                },
            ],
        },
    )
    assert sync_resp.status_code == 200
    sync_body = sync_resp.json()
    assert sync_body["batch_rolled_back"] is False
    by_id = {r["operation_id"]: r for r in sync_body["results"]}
    assert by_id[new_exp_op]["status"] == "rejected"
    assert by_id[new_exp_op]["reason"] == "preview_expired"
    # Replaying a reversed / non-sync-origin operation fails closed as conflict
    assert by_id[op_id]["status"] == "conflict"

    # Active un-reversed sync operation deduplicates cleanly even after preview expiry
    live_exp = now + timedelta(minutes=10)
    sync_op = f"op_s1_dedup_{uuid4().hex[:10]}"
    bound_dedup = BoundPreviewPayload(
        founder_id=founder_a["founder_id"],
        action_id="act-s1-dedup",
        action_type="expense",
        expected_record_version=1,
        amount_inr=Decimal("90.00"),
        items=[{"item": "milk"}],
        expires_at=live_exp,
    )
    dedup_hash = compute_preview_hash(bound_dedup)
    first_sync = await api_client.post(
        "/v1/sync/batch",
        headers=headers_a,
        json={
            "atomic_batch": False,
            "operations": [
                {
                    "operation_id": sync_op,
                    "action_type": "expense",
                    "expected_record_version": 1,
                    "preview_hash": dedup_hash,
                    "expires_at": live_exp.isoformat(),
                    "payload": {
                        "action_id": "act-s1-dedup",
                        "amount_inr": "90.00",
                        "items": [{"item": "milk"}],
                    },
                    "client_created_at": now.isoformat(),
                }
            ],
        },
    )
    assert first_sync.status_code == 200
    assert first_sync.json()["results"][0]["status"] == "committed"

    second_sync = await api_client.post(
        "/v1/sync/batch",
        headers=headers_a,
        json={
            "atomic_batch": False,
            "operations": [
                {
                    "operation_id": sync_op,
                    "action_type": "expense",
                    "expected_record_version": 1,
                    "preview_hash": dedup_hash,
                    "expires_at": live_exp.isoformat(),
                    "payload": {
                        "action_id": "act-s1-dedup",
                        "amount_inr": "90.00",
                        "items": [{"item": "milk"}],
                    },
                    "client_created_at": now.isoformat(),
                }
            ],
        },
    )
    assert second_sync.status_code == 200
    assert second_sync.json()["results"][0]["status"] == "deduplicated"

    # B5: Live endpoints return Hindi summaries (with checked profile/cap + If-Match preview)
    bp_payload = {
        "business_category": "food",
        "entry_mode": "start_new",
        "offering_name": "Tiffins",
        "unit_label": "meal",
        "daily_hours": "5",
        "skills": ["cooking"],
        "equipment": ["stove"],
    }
    bp_prev = (
        await api_client.post(
            "/v1/context/business-profile/preview",
            headers=headers_a,
            json=bp_payload,
        )
    ).json()
    await api_client.post(
        "/v1/context/business-profile/checked-save",
        headers={**headers_a, "If-Match": f'"{bp_prev["review_key"]}"'},
        json=bp_payload,
    )
    wi_payload = {
        "selling_price_per_meal_inr": "100",
        "ingredient_cost_per_meal_inr": "70",
        "daily_meals": 10,
        "founder_hours_per_day": "5",
    }
    wi_prev = (
        await api_client.post("/v1/finance/what-if/preview", headers=headers_a, json=wi_payload)
    ).json()
    what_if = (
        await api_client.post(
            "/v1/finance/what-if",
            headers={**headers_a, "If-Match": f'"{wi_prev["review_key"]}"'},
            json=wi_payload,
        )
    ).json()
    assert what_if["explanation_hi"]
    assert what_if["teach_back_prompt_hi"]

    tb = (
        await api_client.post(
            "/v1/finance/teach-back",
            headers=headers_a,
            json={"action": "explain_simpler"},
        )
    ).json()
    assert tb["explanation_hi"]

    await api_client.post(
        "/v1/consents",
        headers=headers_a,
        json={"purpose": "document_processing", "action": "grant"},
    )
    doc = (
        await api_client.post(
            "/v1/documents/scan",
            headers=headers_a,
            json={"doc_type": "supplier_bill", "ocr_text": "Milk bill ₹120"},
        )
    ).json()
    assert doc["plain_hindi_summary"]
