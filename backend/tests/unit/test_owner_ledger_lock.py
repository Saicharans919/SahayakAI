"""Registered route and synthetic SQL/lock tests; never connect to PostgreSQL."""
import ast
import asyncio
import hashlib
import inspect
from contextlib import asynccontextmanager
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI, Request

from app.api.v1 import compiler, ops, sync
from app.core.exceptions import register_exception_handlers
from app.core.ledger import lock_owner_ledger, owner_ledger_lock_key
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.ops import Order

OWNER = UUID(int=501)
OTHER = UUID(int=502)
ORIGINAL = UUID(int=601)
SHOW = "SHOW transaction_isolation"
LOCK = "SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))"


def test_owner_key_is_versioned_bound_and_stable():
    expected = int.from_bytes(
        hashlib.sha256(b"sahayak.owner-ledger.v1\0" + OWNER.bytes).digest()[:8],
        "big", signed=True,
    )
    assert owner_ledger_lock_key(OWNER) == expected
    assert -(2**63) <= expected < 2**63
    assert owner_ledger_lock_key(OTHER) != expected


@pytest.mark.asyncio
@pytest.mark.parametrize("isolation", ["repeatable read", "serializable", "read uncommitted", None])
async def test_non_read_committed_is_held_before_lock(isolation):
    calls = []

    async def execute(statement, *args):
        calls.append((str(statement), args))
        return SimpleNamespace(scalar_one=lambda: isolation)

    with pytest.raises(Exception) as exc:
        await lock_owner_ledger(SimpleNamespace(execute=execute), OWNER)
    assert exc.value.code == "LEDGER_REVIEW_REQUIRED"
    assert exc.value.status_code == 409
    assert calls == [(SHOW, ())]


def test_all_named_write_units_use_one_outer_owner_lock():
    # Distinguish the narrow monetary branch from nonmonetary order creation.
    names = (compiler.commit_bound_action, compiler.reverse_committed_transaction,
             sync.sync_offline_batch, ops.create_order,
             ops.record_udhaar_credit, ops.settle_udhaar_credit)
    for fn in names:
        tree = ast.parse(inspect.getsource(fn))
        units = [n for n in ast.walk(tree) if isinstance(n, ast.AsyncWith)
                 and "founder_rls_transaction" in ast.unparse(n.items[0].context_expr)]
        assert len(units) == 1, fn.__name__
        first = units[0].body[0]
        if fn is ops.create_order:
            assert isinstance(first, ast.If)
            assert ast.unparse(first.test) == "advance > ZERO or udhaar_due > ZERO or op_id is not None"
            first = first.body[0]
        assert ast.unparse(first) == "await lock_owner_ledger(session, founder_id)"
        assert "with_for_update" not in ast.unparse(units[0])
        assert sum(isinstance(n, ast.Call) and ast.unparse(n.func) == "lock_owner_ledger"
                   for n in ast.walk(tree)) == 1


class Results:
    def __init__(self, rows):
        self.rows = rows

    def scalar_one_or_none(self):
        assert len(self.rows) <= 1
        return self.rows[0] if self.rows else None

    def all(self):
        return self.rows


class Unit:
    def __init__(self, repo, owner):
        self.repo, self.owner = repo, owner
        self.lock = None
        self.seen_isolation = False
        self.pending = []

    async def execute(self, statement, parameters=None):
        repo = self.repo
        sql = str(statement)
        if sql == SHOW:
            assert not self.seen_isolation and not self.pending and self.lock is None
            self.seen_isolation = True
            return SimpleNamespace(scalar_one=lambda: repo.isolation)
        if sql == LOCK:
            assert self.seen_isolation and self.lock is None and not self.pending
            key = parameters["lock_key"]
            assert parameters == {"lock_key": owner_ledger_lock_key(self.owner)}
            lock = repo.locks.setdefault(key, asyncio.Lock())
            repo.attempts.append(key)
            if len(repo.attempts) == 2:
                repo.second_attempt.set()
            await lock.acquire()
            self.lock = lock
            if repo.pause and len(repo.acquisitions) == 0:
                repo.first_acquired.set()
                await repo.release_first.wait()
            repo.acquisitions.append(key)
            return SimpleNamespace()
        assert self.lock is not None and self.lock.locked()
        assert statement._for_update_arg is None
        fields = {c.left.key: c.right.value for c in statement._where_criteria}
        assert fields["founder_id"] == self.owner
        assert statement.column_descriptions[0]["entity"] is Transaction
        rows = [r for r in repo.rows if all(getattr(r, k) == v for k, v in fields.items())]
        if statement._limit_clause is not None:
            rows = rows[:statement._limit_clause.value]
        desc = statement.column_descriptions
        if len(desc) == 1 and desc[0]["expr"] is Transaction:
            return Results(rows)
        if len(desc) == 1:
            return Results([getattr(r, desc[0]["name"]) for r in rows])
        return Results([tuple(getattr(r, d["name"]) for d in desc) for r in rows])

    def add(self, row):
        assert row.founder_id == self.owner
        if isinstance(row, Transaction):
            assert self.lock is not None and self.lock.locked()
        if isinstance(row, Order) and (row.advance_paid > 0 or row.udhaar_due > 0):
            assert self.lock is not None and self.lock.locked()
        self.pending.append(row)

    async def flush(self):
        for row in self.pending:
            if row.id is None:
                row.id = uuid4()
            if isinstance(row, Order) and row.record_version is None:
                row.record_version = 1
        if self.repo.fail_flush:
            raise RuntimeError("synthetic write rollback")


class Repo:
    def __init__(self):
        self.rows = [Transaction(id=ORIGINAL, founder_id=OWNER, operation_id="fixture-original",
                                 txn_type="expense", amount=Decimal("48.35"), currency="INR",
                                 committed_status="committed", is_udhaar=False)]
        self.events, self.orders = [], []
        self.locks, self.attempts, self.acquisitions = {}, [], []
        self.isolation, self.pause, self.fail_flush = "read committed", False, False
        self.first_acquired, self.second_attempt, self.release_first = (asyncio.Event() for _ in range(3))

    @asynccontextmanager
    async def unit(self, owner):
        unit = Unit(self, owner)
        try:
            yield unit
            await unit.flush()
            self.rows.extend(x for x in unit.pending if isinstance(x, Transaction))
            self.events.extend(x for x in unit.pending if isinstance(x, AuditEvent))
            self.orders.extend(x for x in unit.pending if isinstance(x, Order))
        finally:
            if unit.lock is not None:
                unit.lock.release()


@pytest.fixture
def fixture(monkeypatch):
    repo, app = Repo(), FastAPI()
    app.include_router(compiler.router)
    app.include_router(ops.router)
    register_exception_handlers(app)

    async def owner(request: Request):
        return UUID(request.headers["X-Fixture-Owner"])

    app.dependency_overrides[compiler.get_current_founder_id] = owner
    app.dependency_overrides[ops.get_current_founder_id] = owner
    monkeypatch.setattr(compiler, "founder_rls_transaction", repo.unit)
    monkeypatch.setattr(ops, "founder_rls_transaction", repo.unit)
    return repo, httpx.AsyncClient(transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
                                  base_url="http://fixture.invalid")


async def reverse(c, key, owner=OWNER, target=ORIGINAL):
    return await c.post("/compiler/reverse", headers={"X-Fixture-Owner": str(owner)},
                        json={"original_txn_id": str(target), "operation_id": key,
                              "reason": "Synthetic correction"})


@pytest.mark.asyncio
async def test_two_same_owner_requests_wait_and_recheck_after_previous_commit(fixture):
    r, c = fixture
    r.pause = True
    async with c:
        one = asyncio.create_task(reverse(c, "fixture-reverse-one"))
        await asyncio.wait_for(r.first_acquired.wait(), 2)
        two = asyncio.create_task(reverse(c, "fixture-reverse-two"))
        try:
            await asyncio.wait_for(r.second_attempt.wait(), 2)
            assert not two.done() and len(r.rows) == 1 and not r.events
        finally:
            r.release_first.set()
        first, second = await asyncio.gather(one, two)
        assert first.status_code == 200 and second.status_code == 409
        assert second.json()["error"]["code"] == "ALREADY_REVERSED"
        assert len(r.rows) == 2 and len(r.events) == 1
        assert r.rows[1].reverses_txn_id == ORIGINAL
        assert r.events[0].entity_id == str(r.rows[1].id)
        assert r.acquisitions == [owner_ledger_lock_key(OWNER)] * 2
        assert (await reverse(c, "fixture-reverse-one")).status_code == 409
        assert (await reverse(c, "fixture-foreign-one", OTHER)).status_code == 404
        assert len(r.rows) == 2 and len(r.events) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["wrong-kind", "duplicate", "op-collision", "invalid-original"])
async def test_unproven_prior_content_never_appends(fixture, case):
    r, c = fixture
    edge = Transaction(id=UUID(int=602), founder_id=OWNER, operation_id="fixture-reverse-one",
                       txn_type="reversal", committed_status="reversed",
                       amount=Decimal("48.35"), currency="INR", reverses_txn_id=ORIGINAL)
    if case == "wrong-kind":
        edge.txn_type = "expense"
        r.rows.append(edge)
    elif case == "duplicate":
        r.rows.extend([edge, Transaction(id=UUID(int=603), founder_id=OWNER,
                                        operation_id="fixture-other-edge", txn_type="reversal",
                                        committed_status="reversed", reverses_txn_id=ORIGINAL)])
    elif case == "op-collision":
        edge.reverses_txn_id = None
        r.rows.append(edge)
    else:
        r.rows[0].committed_status = "recoverable"
    before = len(r.rows)
    async with c:
        out = await reverse(c, "fixture-reverse-one")
        assert out.status_code == 409 and out.json()["error"]["code"] == "OPERATION_CONTENT_CONFLICT"
    assert len(r.rows) == before and not r.events


@pytest.mark.asyncio
async def test_failed_unit_releases_lock_without_false_receipt(fixture):
    r, c = fixture
    async with c:
        r.fail_flush = True
        assert (await reverse(c, "fixture-reverse-one")).status_code == 500
        assert len(r.rows) == 1 and not r.events and not any(x.locked() for x in r.locks.values())
        r.fail_flush = False
        assert (await reverse(c, "fixture-reverse-one")).status_code == 200
    assert len(r.rows) == 2 and len(r.events) == 1


@pytest.mark.asyncio
async def test_create_order_only_money_branch_acquires_same_owner_lock(fixture):
    r, c = fixture
    body = dict(customer_label="Synthetic", items=[{"item": "Paper"}], total_amount_inr="100.00")
    async with c:
        ordinary = await c.post("/ops/orders", json=body, headers={"X-Fixture-Owner": str(OWNER)})
        assert ordinary.status_code == 201 and not r.attempts and len(r.rows) == 1
        monetary = await c.post("/ops/orders", json=body | {"advance_paid_inr": "10.00", "udhaar_due_inr": "90.00"},
                                headers={"X-Fixture-Owner": str(OWNER)})
        assert monetary.status_code == 201 and r.attempts == [owner_ledger_lock_key(OWNER)]
        assert [x.txn_type for x in r.rows[1:]] == ["advance", "udhaar_sale"]
        assert all(str(x.order_id) == monetary.json()["id"] for x in r.rows[1:])
        assert len(r.events) == len(r.orders) == 2


@pytest.mark.asyncio
async def test_non_read_committed_registered_route_has_no_effect(fixture):
    r, c = fixture
    r.isolation = "repeatable read"
    async with c:
        out = await reverse(c, "fixture-reverse-one")
    assert out.status_code == 409 and out.json()["error"]["code"] == "LEDGER_REVIEW_REQUIRED"
    assert len(r.rows) == 1 and not r.events and not r.attempts
