"""Synthetic recording/replay decisions, using the companion settlement test's in-memory ledger."""

from datetime import UTC, datetime
from decimal import Decimal

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1 import ops
from app.core.exceptions import register_exception_handlers
from tests.unit.test_udhaar_settlement_authority import Fake, row, uid


class RecordFake(Fake):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.operation_reads = 0

    async def execute(self, statement, parameters=None):
        if "transactions.operation_id =" in str(statement):
            assert self.owner_locked and statement._for_update_arg is None
            self.operation_reads += 1
        return await super().execute(statement, parameters)

    def add(self, item):
        if isinstance(item, ops.Transaction):
            assert self.active and item.txn_type == "udhaar_sale" and item.order_id is None
            item.id = uid(70 + len(self.appends))
            item.created_at = datetime(2030, 1, 1, tzinfo=UTC)
            self.rows.append(item)
            self.appends.append(item)
        else:
            assert self.active and item.event_type == "udhaar_recorded"
            self.audit.append(item)


def harness(monkeypatch):
    app, db = FastAPI(), RecordFake()
    app.include_router(ops.router)
    register_exception_handlers(app)
    monkeypatch.setattr(ops, "founder_rls_transaction", db.tx)
    monkeypatch.setattr(ops, "ensure_founder_exists_in_tx", db.get_founder)
    monkeypatch.setattr(ops, "require_feature", lambda name: name == "ENABLE_UDHAAR")
    app.dependency_overrides[ops.get_current_founder_id] = lambda: db.owner
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture"), db


async def record(c, **changes):
    body = {
        "operation_id": "fictional-record-1",
        "amount_inr": "100.00",
        "customer_label": "Test shop",
    }
    return await c.post("/ops/udhaar/record", json=body | changes)


@pytest.mark.asyncio
async def test_record_and_replay_reflect_current_allocated_settlements(monkeypatch):
    client, db = harness(monkeypatch)
    async with client as c:
        new = await record(c, customer_label="  Test shop ", note=" test note ")
        retry = await record(c, note="test note")
        assert new.status_code == retry.status_code == 201 and new.json() == retry.json()
        assert len(db.appends) == len(db.audit) == 1 and db.operation_reads == 2
        assert db.locks == ["owner", "owner"]
        db.rows.append(row(21, "udhaar_settlement", "60", target=70))
        replay = await record(c, note="test note")
        assert replay.status_code == 201 and replay.json()["txn_id"] == new.json()["txn_id"]
        assert Decimal(replay.json()["outstanding_inr"]) == 40
        assert Decimal(replay.json()["settled_amount_inr"]) == 60
        db.rows.append(row(22, "udhaar_settlement", "40", target=70))
        assert Decimal((await record(c, note="test note")).json()["outstanding_inr"]) == 0
        assert len(db.appends) == len(db.audit) == 1


@pytest.mark.asyncio
async def test_semantics_and_order_allocations(monkeypatch):
    client, db = harness(monkeypatch)
    async with client as c:
        for order in (uid(2), uid(3)):
            denied = await record(c, order_id=str(order))
            assert (
                denied.status_code == 428
                and denied.json()["error"]["code"] == "UDHAAR_ORDER_ALLOCATION_REVIEW_REQUIRED"
            )
        assert not db.appends and not db.audit
        await record(c)
        for changes in (
            {"amount_inr": "99"},
            {"customer_label": "different"},
            {"note": "changed"},
            {"order_id": str(uid(3))},
        ):
            out = await record(c, **changes)
            assert (
                out.status_code == 409
                and out.json()["error"]["code"] == "UDHAAR_OPERATION_CONFLICT"
            )
        for i, kind in enumerate(("udhaar_settlement", "expense", "reversal"), start=35):
            db.rows.append(row(i, kind, "100", key="second-fixture-" + str(i)))
            out = await record(c, operation_id="second-fixture-" + str(i))
            assert (
                out.status_code == 409
                and out.json()["error"]["code"] == "UDHAAR_OPERATION_CONFLICT"
            )
        assert len(db.appends) == len(db.audit) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "extra",
    [
        row(30, "reversal", "100", reverse=70, is_udhaar=False),
        row(31, "reversal", "60", reverse=21, is_udhaar=False),
        row(32, "udhaar_settlement", "41", target=70),
        row(33, "udhaar_settlement", "4"),
        row(34, "udhaar_settlement", "2", target=70, currency="USD"),
        row(38, "udhaar_settlement", "6", target=70, order_id=uid(45)),
    ],
)
async def test_replay_never_guesses_ambiguous_or_reversed_balance(monkeypatch, extra):
    client, db = harness(monkeypatch)
    async with client as c:
        assert (await record(c)).status_code == 201
        db.rows += [row(21, "udhaar_settlement", "60", target=70), extra]
        denied = await record(c)
        assert (
            denied.status_code == 409
            and denied.json()["error"]["code"] == "UDHAAR_BALANCE_REVIEW_REQUIRED"
        )
        assert "outstanding_inr" not in denied.json() and len(db.appends) == len(db.audit) == 1


@pytest.mark.asyncio
async def test_bad_precision_blank_no_owner_mutation_and_isolation(monkeypatch):
    client, db = harness(monkeypatch)
    async with client as c:
        for changes in (
            {"amount_inr": "0"},
            {"amount_inr": ".004"},
            {"amount_inr": "1.001"},
            {"amount_inr": "1e22"},
            {"customer_label": " \t\n "},
        ):
            assert (await record(c, **changes)).status_code == 422
        assert not db.locks and not db.appends
        db.rows.append(row(19, "expense", "99", owner=2, key="fictional-record-1"))
        assert (await record(c, amount_inr=".01")).status_code == 201
        db.rows.append(row(45, "udhaar_settlement", "3", owner=2))
        replay = await record(c, amount_inr=".0100")
        assert replay.status_code == 201 and Decimal(replay.json()["outstanding_inr"]) == Decimal(
            ".01"
        )
        assert len(db.appends) == len(db.audit) == 1


@pytest.mark.asyncio
async def test_exact_legacy_order_link_reads_only_not_new_allocation(monkeypatch):
    client, db = harness(monkeypatch)
    label = "Test shop"
    original = row(
        70,
        "udhaar_sale",
        "100",
        key="fictional-record-1",
        order_id=uid(77),
        note=f"Udhaar due from {label}",
        counterparty_label=label,
    )
    db.rows += [original, row(81, "udhaar_settlement", "55", target=70, order_id=uid(77))]
    async with client as c:
        readback = await record(c, order_id=str(uid(77)))
        assert readback.status_code == 201 and Decimal(readback.json()["outstanding_inr"]) == 45
        assert (await record(c)).status_code == 409
        original.committed_status = "reversed"
        assert (await record(c, order_id=str(uid(77)))).status_code == 409
        assert not db.appends and not db.audit
