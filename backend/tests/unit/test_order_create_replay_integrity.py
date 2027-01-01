"""Registered order-create replay tests with a synthetic in-memory transaction only."""

import socket
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import ops
from app.core.exceptions import register_exception_handlers
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.ops import Order

OWNER = UUID(int=701)
ORDER_ID = UUID(int=702)
DAY = date(2026, 1, 1)
OPERATION = "synthetic-order-replay"
BODY = {
    "operation_id": OPERATION,
    "customer_label": " Synthetic founder customer ",
    "items": [{"name": "Paper", "quantity": 1, "reviewed": True}],
    "total_amount_inr": "100.00",
    "advance_paid_inr": "10.00",
    "amount_paid_inr": "20.00",
    "udhaar_due_inr": "30.00",
    "udhaar_due_date": "2026-01-08",
    "business_category": "crafts",
    "unit_label": "piece",
    "customer_phone_hint": "Test hint",
    "status": "confirmed",
    "scheduled_for": DAY.isoformat(),
}


class Rows:
    def __init__(self, rows):
        self.rows = rows

    def scalars(self):
        return self

    def all(self):
        return self.rows

    def scalar_one_or_none(self):
        assert len(self.rows) <= 1
        return self.rows[0] if self.rows else None


class SyntheticRepo:
    def __init__(self):
        self.audits = []
        self.orders = []
        self.transactions = []
        self.add_count = 0
        self.flush_count = 0
        self.lock_count = 0
        self.auth_test = False

    async def execute(self, statement):
        assert self.lock_count > 0
        fields = {c.left.key: c.right.value for c in statement._where_criteria}
        assert fields["founder_id"] == OWNER
        model = statement.column_descriptions[0]["entity"]
        if model is AuditEvent:
            assert fields == {
                "founder_id": OWNER, "event_type": "order_created", "operation_id": OPERATION,
            }
            rows = self.audits
        else:
            assert model is Order
            assert fields["id"] == ORDER_ID or any(r.id == fields["id"] for r in self.orders)
            rows = self.orders
        matching = [r for r in rows if all(getattr(r, k) == v for k, v in fields.items())]
        if statement._limit_clause is not None:
            matching = matching[:statement._limit_clause.value]
        return Rows(matching)

    def add(self, row):
        self.add_count += 1
        if isinstance(row, Order):
            row.id, row.record_version = uuid4(), 1
            self.orders.append(row)
        elif isinstance(row, AuditEvent):
            self.audits.append(row)
        else:
            assert isinstance(row, Transaction)
            self.transactions.append(row)

    async def flush(self):
        self.flush_count += 1

    def install(self, *, witness=True, requested=DAY.isoformat(), current_status="confirmed"):
        self.orders.append(Order(
            id=ORDER_ID, founder_id=OWNER, customer_label=BODY["customer_label"].strip(),
            items_json=BODY["items"], total_amount=Decimal("100"), advance_paid=Decimal("10"),
            amount_paid=Decimal("20"), udhaar_due=Decimal("30"), udhaar_due_date=date(2026, 1, 8),
            business_category="crafts", unit_label="piece", customer_phone_hint="Test hint",
            status=current_status, record_version=2, scheduled_for=DAY,
        ))
        audit_payload = {
            "status": "confirmed", "total_amount_inr": "100.00",
            "business_category": "crafts", "udhaar_due_inr": "30.00",
        }
        if witness:
            audit_payload["scheduled_for_requested"] = requested
        self.audits.append(AuditEvent(
            founder_id=OWNER, operation_id=OPERATION, event_type="order_created",
            entity_type="orders", entity_id=str(ORDER_ID), payload_json=audit_payload,
        ))


@pytest.fixture
def mounted(monkeypatch):
    repo = SyntheticRepo()

    def deny(*args, **kwargs):
        raise AssertionError("No network or database connection is authorized in this test")

    monkeypatch.setattr(socket.socket, "connect", deny)
    monkeypatch.setattr(socket, "getaddrinfo", deny)

    async def lock(session, founder_id):
        assert session is repo and founder_id == OWNER
        repo.lock_count += 1

    @asynccontextmanager
    async def transaction(founder_id):
        assert founder_id == OWNER
        yield repo

    monkeypatch.setattr(ops, "founder_rls_transaction", transaction)
    monkeypatch.setattr(ops, "lock_owner_ledger", lock)
    monkeypatch.setattr(ops, "require_adult_audience", lambda request: None)
    monkeypatch.setattr(ops, "require_writes_allowed", lambda request, founder_id: None)
    monkeypatch.setattr(ops, "require_feature", lambda name: None)
    monkeypatch.setattr(ops, "auth_test_write", lambda request, founder_id: repo.auth_test)
    app = FastAPI()
    app.include_router(ops.router, prefix="/v1")
    app.dependency_overrides[ops.get_current_founder_id] = lambda: OWNER
    register_exception_handlers(app)
    return repo, httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://synthetic.test")


async def replay(mounted, body, *, expected):
    repo, client = mounted
    before = (repo.add_count, repo.flush_count, len(repo.orders), len(repo.audits), len(repo.transactions))
    lock_before = repo.lock_count
    async with client:
        result = await client.post("/v1/ops/orders", json=body)
    assert result.status_code == expected, result.text
    assert repo.lock_count == lock_before + 1
    assert before == (repo.add_count, repo.flush_count, len(repo.orders), len(repo.audits), len(repo.transactions))
    if expected == 409:
        assert result.json()["error"]["code"] == "ORDER_OPERATION_CONFLICT"
    else:
        assert result.json()["id"] == str(repo.orders[0].id)
    return result


@pytest.mark.asyncio
@pytest.mark.parametrize("changed", [
    {"customer_label": "Different synthetic customer"},
    {"items": [{"name": "Other paper", "quantity": 1, "reviewed": True}]},
    {"items": [{"name": "Paper", "quantity": True, "reviewed": True}]},
    {"items": [{"name": "Paper", "quantity": 1, "reviewed": 1}]},
    {"unit_label": "box"},
    {"business_category": "retail_vending"},
    {"scheduled_for": "2026-01-02"},
    {"udhaar_due_date": "2026-01-09"},
    {"customer_phone_hint": "Different test hint"},
    {"total_amount_inr": "101.00"},
    {"advance_paid_inr": "11.00"},
    {"amount_paid_inr": "21.00"},
    {"udhaar_due_inr": "31.00"},
    {"status": "fulfilled"},
])
async def test_ordinary_changed_replay_conflicts(mounted, changed):
    mounted[0].install()
    await replay(mounted, BODY | changed, expected=409)


@pytest.mark.asyncio
@pytest.mark.parametrize("auth_test", [False, True])
async def test_exact_replay_returns_current_mutable_state_without_writes(mounted, auth_test):
    repo = mounted[0]
    repo.install(current_status="fulfilled")
    repo.auth_test = auth_test
    # JSON object key order and customer trim do not change original content.
    exact = BODY | {"customer_label": BODY["customer_label"].strip(),
                    "items": [{"reviewed": True, "quantity": 1, "name": "Paper"}]}
    result = await replay(mounted, exact, expected=201)
    assert result.json()["status"] == "fulfilled" and result.json()["record_version"] == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("stored,requested", [(1, 1.0), (10**20, 1e20), (0.0, -0.0)])
async def test_jsonb_numeric_normalization_preserves_exact_retry(mounted, stored, requested):
    repo = mounted[0]
    repo.install()
    repo.orders[0].items_json = [{"name": "Paper", "quantity": stored, "reviewed": True}]
    await replay(mounted, BODY | {
        "items": [{"name": "Paper", "quantity": requested, "reviewed": True}],
    }, expected=201)


@pytest.mark.parametrize("nonfinite", [float("nan"), float("inf"), float("-inf")])
def test_nonfinite_json_items_cannot_establish_replay_equality(nonfinite):
    assert not ops._same_order_items([{"quantity": nonfinite}], [{"quantity": nonfinite}])


@pytest.mark.asyncio
@pytest.mark.parametrize("witness,requested,omit,auth_test,expected", [
    (False, None, True, False, 201),  # Historical ordinary omission is ambiguous but replay-compatible.
    (False, None, False, False, 201),  # Historical explicit matching effective date remains compatible.
    (False, None, True, True, 409),  # Auth-test retains its stricter effective-date check.
    (True, None, True, False, 201),  # Witnessed omission never compares with today's default.
    (True, None, False, False, 409),  # Even matching effective date is a different explicit request.
    (True, DAY.isoformat(), True, False, 409),  # Explicit original cannot become omitted.
    (True, DAY.isoformat(), False, False, 201),
    (True, None, True, True, 409),
    (True, DAY.isoformat(), False, True, 201),
    (True, DAY.isoformat(), True, True, 409),
    (True, "not-an-iso-date", False, False, 409),
    (True, True, True, False, 409),
])
async def test_requested_schedule_witness_and_legacy_boundary(
    mounted, witness, requested, omit, auth_test, expected,
):
    repo = mounted[0]
    repo.install(witness=witness, requested=requested)
    repo.auth_test = auth_test
    body = {k: v for k, v in BODY.items() if not (omit and k == "scheduled_for")}
    await replay(mounted, body, expected=expected)


@pytest.mark.asyncio
@pytest.mark.parametrize("defect", [
    "missing-entity", "malformed-entity", "wrong-entity-type", "missing-order",
    "duplicate-audit", "null-audit-payload", "array-audit-payload", "missing-original-status",
    "invalid-original-status", "invalid-current-status", "invalid-currency",
])
async def test_unproven_replay_holds_without_new_order_or_audit(mounted, defect):
    repo = mounted[0]
    repo.install()
    audit, order = repo.audits[0], repo.orders[0]
    if defect == "missing-entity":
        audit.entity_id = None
    elif defect == "malformed-entity":
        audit.entity_id = "not-a-uuid"
    elif defect == "wrong-entity-type":
        audit.entity_type = "inventory"
    elif defect == "missing-order":
        repo.orders.clear()
    elif defect == "duplicate-audit":
        repo.audits.append(audit)
    elif defect == "null-audit-payload":
        audit.payload_json = None
    elif defect == "array-audit-payload":
        audit.payload_json = []
    elif defect == "missing-original-status":
        del audit.payload_json["status"]
    elif defect == "invalid-original-status":
        audit.payload_json["status"] = "cancelled"
    elif defect == "invalid-current-status":
        order.status = "unrecognized"
    elif defect == "invalid-currency":
        order.advance_paid = "not-currency"
    await replay(mounted, BODY, expected=409)


@pytest.mark.asyncio
@pytest.mark.parametrize("omit", [False, True])
async def test_new_order_persists_only_nullable_requested_schedule_witness(mounted, omit):
    repo, client = mounted
    body = {k: v for k, v in BODY.items() if not (omit and k == "scheduled_for")}
    async with client:
        created = await client.post("/v1/ops/orders", json=body)
        assert created.status_code == 201, created.text
        assert len(repo.orders) == 1 and len(repo.audits) == 1 and len(repo.transactions) == 2
        audit = repo.audits[0].payload_json
        assert audit == {
            "status": "confirmed", "business_category": "crafts", "total_amount_inr": "100.00",
            "udhaar_due_inr": "30.00", "scheduled_for_requested": body.get("scheduled_for"),
        }
        before = (repo.add_count, repo.flush_count)
        exact = await client.post("/v1/ops/orders", json=body)
        assert exact.status_code == 201 and exact.json()["id"] == created.json()["id"]
        if omit:
            changed = await client.post("/v1/ops/orders", json=body | {
                "scheduled_for": created.json()["scheduled_for"],
            })
        else:
            changed = await client.post("/v1/ops/orders", json={
                k: v for k, v in body.items() if k != "scheduled_for"
            })
        assert changed.status_code == 409 and changed.json()["error"]["code"] == "ORDER_OPERATION_CONFLICT"
        assert before == (repo.add_count, repo.flush_count)
        assert len(repo.transactions) == 2 and len(repo.orders) == len(repo.audits) == 1
