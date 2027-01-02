"""Actual explicit setup approval creates one owner-bound case without financial rows."""
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.database import founder_rls_transaction
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario, Transaction
from app.models.venture_case import VentureCase, VentureCaseRevision
from tests.conftest import live_db_enabled


def body(operation, **overrides):
    return {
        "apply_type": "business_setup", "language_code": "en",
        "business_setup": {
            "venture_operation_id": str(operation), "offering_name": "Test tea stall",
            "business_category": "food", "entry_mode": "start_new", "unit_label": "cup",
            "daily_hours": "4.00", "total_savings_inr": "5000.00",
            "household_reserve_inr": "3000.00", "skills": [], "equipment": [],
            **overrides,
        },
    }


@pytest.mark.skipif(not live_db_enabled(), reason="requires disposable migrated PostgreSQL")
@pytest.mark.asyncio
async def test_actual_legacy_setup_approval_venture_replay_isolation_and_no_financial_rows(
    api_client, register_test_founder,
):
    assert get_settings().database_url.split("@")[-1].startswith(("localhost:", "127.0.0.1:"))
    a = await register_test_founder(display_name="Legacy venture A")
    b = await register_test_founder(display_name="Legacy venture B")
    adult = {"X-Sahayak-Audience": "adult"}
    headers_a = {**a["headers"], **adult}
    headers_b = {**b["headers"], **adult}
    op = uuid4()
    url = "/v1/cofounder/apply"

    # Practice never creates a durable case and does not mutate account context.
    guest = await api_client.post(url, json={**body(op), "practice_mode": True}, headers=adult)
    assert guest.status_code == 200 and guest.json()["venture_id"] is None
    assert guest.json()["persisted_remotely"] is False
    child = await api_client.post(url, json=body(op),
        headers={**headers_a, "X-Sahayak-Audience": "child"})
    assert child.status_code == 403
    bad = await api_client.post(url, json=body(op, household_reserve_inr="6000"), headers=headers_a)
    assert bad.status_code == 422
    assert (await api_client.get("/v1/venture-cases", headers=headers_a)).json()["cases"] == []

    result = await api_client.post(url, headers=headers_a, json=body(op))
    assert result.status_code == 200, result.text
    got = result.json()
    venture = got["venture_id"]
    assert got["persisted_remotely"] and got["venture_case_revision"] == 1
    assert Decimal(got["business_limit_inr"]) == 2000
    exact = await api_client.post(url, headers=headers_a, json=body(op, daily_hours="4"))
    assert exact.status_code == 200 and exact.json()["venture_id"] == venture
    changed = await api_client.post(url, headers=headers_a, json=body(op, offering_name="Other idea"))
    assert changed.status_code == 409
    other = await api_client.post(url, headers=headers_b, json=body(op))
    assert other.status_code == 200 and other.json()["venture_id"] != venture
    path = "/v1/venture-cases/" + venture
    assert (await api_client.get(path, headers=headers_b)).status_code == 404
    case = (await api_client.get(path, headers=headers_a)).json()
    assert case["venture_id"] == venture and case["label"] == "Test tea stall"
    assert case["case_revision"] == 1 and case["status"] == "active"
    assert case["work_place"] is None and case["sell_place"] is None and case["channel"] is None
    assert case["confirmed_facts"]["offering_name"] == "Test tea stall"
    assert len((await api_client.get("/v1/venture-cases", headers=headers_a)).json()["cases"]) == 1

    async with founder_rls_transaction(a["founder_id"]) as session:
        # Verify the actual RLS persisted rows, not only the public receipt.
        for model in (Transaction, FinancialScenario):
            assert (await session.execute(select(func.count()).select_from(model))).scalar_one() == 0
        assert (await session.execute(select(func.count()).select_from(VentureCase))).scalar_one() == 1
        assert (await session.execute(select(func.count()).select_from(VentureCaseRevision))).scalar_one() == 1
        event_count = (await session.execute(select(func.count()).select_from(AuditEvent).where(
            AuditEvent.event_type == "venture_case_created", AuditEvent.entity_id == venture,
        ))).scalar_one()
        assert event_count == 1
