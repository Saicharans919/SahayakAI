"""Fake ASGI + in-memory rows only. No database, login, payment or delivery."""
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import ops
from app.core.exceptions import register_exception_handlers
from app.core.ledger import owner_ledger_lock_key


def uid(i):
    return UUID(int=i)


def row(i, kind, amount, *, owner=1, target=None, reverse=None, key=None, **kw):
    attrs = dict(
        id=uid(i), founder_id=uid(owner), txn_type=kind, amount=Decimal(amount),
        currency="INR", committed_status="committed", is_udhaar=True,
        operation_id=key or f"fixture-{i}", order_id=None, counterparty_label="Fictional",
        udhaar_settled_for_txn_id=uid(target) if target else None,
        reverses_txn_id=uid(reverse) if reverse else None, created_at=datetime(2030, 1, 1, tzinfo=UTC),
    )
    return SimpleNamespace(**(attrs | kw))


class Fake:
    def __init__(self):
        self.owner = uid(1)
        self.founder = SimpleNamespace(id=self.owner, preferred_language="en")
        self.rows = [row(10, "udhaar_sale", "100"), row(11, "udhaar_settlement", "60", target=10)]
        self.appends = []
        self.audit = []
        self.locks = []
        self.active = False
        self.owner_locked = False

    @asynccontextmanager
    async def tx(self, owner):
        assert owner == self.owner and not self.active
        self.active = True
        self.owner_locked = False
        try:
            yield self
        finally:
            self.active = False
            self.owner_locked = False

    async def get_founder(self, session, owner):
        assert self.active and self.owner_locked and session is self and owner == self.owner
        return self.founder

    async def execute(self, statement, parameters=None):
        assert self.active
        if str(statement) == "SHOW transaction_isolation":
            assert not self.owner_locked and parameters is None
            return SimpleNamespace(scalar_one=lambda: "read committed")
        if str(statement) == "SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))":
            assert not self.owner_locked
            assert parameters == {"lock_key": owner_ledger_lock_key(self.owner)}
            self.owner_locked = True
            self.locks.append("owner")
            return SimpleNamespace()
        assert self.owner_locked and statement._for_update_arg is None
        c = statement.compile(dialect=postgresql.dialect())
        sql, params = str(c).split("WHERE")[-1], list(c.params.values())
        rows = [r for r in self.rows if r.founder_id == self.owner]
        assert "transactions.founder_id =" in sql and self.owner in params
        if "transactions.id =" in sql:
            assert "FOR UPDATE" not in sql and "udhaar_sale" in params and self.locks[-1] == "owner"
            result = next((r for r in rows if r.id in params and r.txn_type == "udhaar_sale"), None)
        elif "transactions.operation_id =" in sql:
            result = next((r for r in rows if r.operation_id in params), None)
        elif "transactions.reverses_txn_id IN" in sql:
            ids = next(v for v in params if isinstance(v, list))
            result = next((r.id for r in rows if r.reverses_txn_id in ids), None)
        elif "transactions.udhaar_settled_for_txn_id =" in sql:
            assert "FOR UPDATE" not in sql and "IS NULL" in sql and "udhaar_settlement" in params
            target = next(v for v in params if isinstance(v, UUID) and v != self.owner)
            found = [r for r in rows if r.udhaar_settled_for_txn_id == target
                     or (r.txn_type == "udhaar_settlement" and r.udhaar_settled_for_txn_id is None)]
            return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: found))
        else:
            raise AssertionError("unexpected query shape")
        return SimpleNamespace(scalar_one_or_none=lambda: result)

    def add(self, item):
        assert self.active
        if isinstance(item, ops.Transaction):
            item.id = uid(70 + len(self.appends))
            self.rows.append(item)
            self.appends.append(item)
        else:
            assert isinstance(item, ops.AuditEvent) and item.event_type == "udhaar_settled"
            self.audit.append(item)

    async def flush(self):
        assert self.active and self.appends


def harness(monkeypatch):
    app, db = FastAPI(), Fake()
    app.include_router(ops.router)
    register_exception_handlers(app)
    monkeypatch.setattr(ops, "founder_rls_transaction", db.tx)
    monkeypatch.setattr(ops, "ensure_founder_exists_in_tx", db.get_founder)
    monkeypatch.setattr(ops, "require_feature", lambda name: name == "ENABLE_UDHAAR")
    app.dependency_overrides[ops.get_current_founder_id] = lambda: db.owner
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture"), db


async def send(c, amt="40.00", key="payment-fixture", sale=10):
    return await c.post(f"/ops/udhaar/{uid(sale)}/settle", json={"amount_inr": amt, "operation_id": key})


@pytest.mark.asyncio
async def test_remaining_balance_and_exact_replay(monkeypatch):
    client, db = harness(monkeypatch)
    async with client as c:
        assert (await send(c, "41.00")).json()["error"]["code"] == "UDHAAR_EXCEEDS_OUTSTANDING"
        assert not db.appends and not db.audit
        accepted = await send(c)
        replay = await send(c)
        assert accepted.status_code == replay.status_code == 201
        assert replay.json() == accepted.json()
        assert Decimal(accepted.json()["settled_amount_inr"]) == Decimal("100")
        assert Decimal(accepted.json()["outstanding_inr"]) == Decimal("0")
        assert len(db.audit) == len(db.appends) == 1
        assert (await send(c, "0.01", "another-operation")).status_code == 409
        assert (await send(c, "39.99")).json()["error"]["code"] == "UDHAAR_OPERATION_CONFLICT"
        db.rows += [row(20, "udhaar_sale", "55")]
        assert (await send(c, sale=20)).json()["error"]["code"] == "UDHAAR_OPERATION_CONFLICT"
        assert len(db.audit) == len(db.appends) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("extra", [
    row(30, "reversal", "100", reverse=10, is_udhaar=False),
    row(31, "reversal", "60", reverse=11, is_udhaar=False),
    row(32, "udhaar_settlement", "51", target=10),
    row(33, "udhaar_settlement", "1"),  # no reliable sale link
    row(34, "expense", "1", target=10),
    row(35, "udhaar_settlement", "1", target=10, order_id=uid(65)),
    row(36, "udhaar_settlement", "1", target=10, committed_status="recoverable"),
])
async def test_unknown_or_reversed_held_before_append(monkeypatch, extra):
    client, db = harness(monkeypatch)
    db.rows.append(extra)
    async with client as c:
        resp = await send(c)
        assert resp.status_code == 409 and resp.json()["error"]["code"] == "UDHAAR_BALANCE_REVIEW_REQUIRED"
        assert not db.audit and not db.appends


@pytest.mark.asyncio
async def test_exact_paise_owner_and_original_integrity(monkeypatch):
    client, db = harness(monkeypatch)
    async with client as c:
        for amount in ("0", "0.004", "0.011", "10000000000", "1e99"):
            assert (await send(c, amount)).status_code == 422
        assert db.locks == []
        db.rows.append(row(90, "udhaar_sale", "20", owner=2))
        missing, foreign = await send(c, sale=80), await send(c, sale=90)
        assert missing.status_code == foreign.status_code == 404 and missing.json() == foreign.json()
        db.rows[0].committed_status = "reversed"
        assert (await send(c)).status_code == 409
        db.rows[0].committed_status = "committed"
        db.rows.append(row(19, "sale", "40", key="payment-fixture"))
        assert (await send(c)).json()["error"]["code"] == "UDHAAR_OPERATION_CONFLICT"
        assert not db.audit and not db.appends


@pytest.mark.asyncio
async def test_small_exact_partial_and_clean_other_owner_records(monkeypatch):
    client, db = harness(monkeypatch)
    db.rows.append(row(64, "udhaar_settlement", "9", owner=2))
    async with client as c:
        partial = await send(c, "39.99")
        assert partial.status_code == 201 and Decimal(partial.json()["outstanding_inr"]) == Decimal("0.01")
        final = await send(c, ".01", "last-paise-payment")
        assert final.status_code == 201 and Decimal(final.json()["outstanding_inr"]) == 0
        assert len(db.audit) == len(db.appends) == 2


@pytest.mark.asyncio
async def test_concurrent_reference_reuse_is_conflict_without_mutation_audit(monkeypatch):
    client, db = harness(monkeypatch)

    async def duplicate_on_flush():
        failure = RuntimeError("synthetic unique-constraint conflict")
        failure.constraint_name = "uq_transactions_founder_operation"
        raise ops.IntegrityError("fake statement", {}, failure)

    db.flush = duplicate_on_flush
    async with client as c:
        result = await send(c)
        assert result.status_code == 409 and result.json()["error"]["code"] == "UDHAAR_OPERATION_CONFLICT"
        assert db.audit == []
