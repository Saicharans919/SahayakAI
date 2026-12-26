"""Contract tests for the registered batch route. No SQL connection, files, or provider."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import sync
from app.core.ledger import owner_ledger_lock_key
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.finance import Transaction

OWNER = UUID("d84767f2-1614-445b-8a2a-ca93543fa911")
NOW = datetime.now(UTC)


class Rows:
    def __init__(self, data):
        self.data = data

    def scalar_one_or_none(self):
        assert len(self.data) <= 1
        return self.data[0] if self.data else None

    def scalars(self):
        return iter(self.data)


class Repository:
    def __init__(self):
        self.txns = []
        self.events = []
        self.pending = []
        self.verifications = 0

    async def begin_nested(self):
        txns, events = self.txns[:], self.events[:]
        repo = self

        class Savepoint:
            async def rollback(self):
                repo.txns[:] = txns
                repo.events[:] = events
                repo.pending.clear()

        return Savepoint()

    def add(self, row):
        self.pending.append(row)

    async def flush(self):
        for row in self.pending:
            row.id = row.id or uuid4()
            if isinstance(row, Transaction):
                assert not any(
                    t.operation_id == row.operation_id and t.founder_id == row.founder_id
                    for t in self.txns
                )
                self.txns.append(row)
            else:
                assert isinstance(row, AuditEvent)
                self.events.append(row)
        self.pending.clear()

    async def execute(self, query, parameters=None):
        from types import SimpleNamespace
        if str(query) == "SHOW transaction_isolation":
            assert parameters is None
            return SimpleNamespace(scalar_one=lambda: "read committed")
        if str(query) == "SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))":
            assert parameters == {"lock_key": owner_ledger_lock_key(OWNER)}
            return SimpleNamespace()
        assert query._for_update_arg is None
        filters = {clause.left.key: clause.right.value for clause in query._where_criteria}
        assert filters["founder_id"] == OWNER

        def matches(row):
            return all(getattr(row, key) == value for key, value in filters.items())

        if query.column_descriptions[0]["entity"] is AuditEvent:
            assert set(filters) == {
                "founder_id",
                "entity_type",
                "event_type",
                "entity_id",
                "operation_id",
            }
            return Rows([e.payload_json for e in self.events if matches(e)][:2])
        assert query.column_descriptions[0]["entity"] is Transaction
        if "reverses_txn_id" in filters:
            assert set(filters) == {"founder_id", "reverses_txn_id"}
            return Rows([t.id for t in self.txns if matches(t)][:1])
        assert set(filters) == {"founder_id", "operation_id"}
        return Rows([t for t in self.txns if matches(t)])


@pytest.fixture
def fake(monkeypatch):
    app = FastAPI()
    app.include_router(sync.router, prefix="/v1")
    app.dependency_overrides[get_current_founder_id] = lambda: OWNER
    repo = Repository()

    @asynccontextmanager
    async def transaction(owner):
        assert owner == OWNER
        yield repo
        await repo.flush()

    def approved(bound, receipt, *, now):
        repo.verifications += 1
        return (
            (True, None)
            if receipt == "synthetic-fixture-receipt".ljust(64, "X") and bound.expires_at > now
            else (False, "expired_or_unreviewed")
        )

    monkeypatch.setattr(sync, "require_feature", lambda flag: None)
    monkeypatch.setattr(sync, "founder_rls_transaction", transaction)
    monkeypatch.setattr(sync, "verify_preview_binding", approved)
    return app, repo


def operation(op="offline-example-01", kind="expense", **changes):
    payload = {
        "action_id": "action-example",
        "amount_inr": "48.35",
        "items": [{"item": "Paper A"}, {"unit": "set"}],
        "item": "Paper A",
        "note": "private note sentinel",
        "counterparty_label": "private label sentinel",
    }
    payload.update(changes)
    return {
        "operation_id": op,
        "action_type": kind,
        "expected_record_version": 3,
        "preview_hash": "synthetic-fixture-receipt".ljust(64, "X"),
        "payload": payload,
        "client_created_at": (NOW - timedelta(minutes=10)).isoformat(),
        "expires_at": (NOW + timedelta(days=3)).isoformat(),
    }


async def send(app, *ops, atomic=False):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://fixture.invalid"
    ) as c:
        r = await c.post("/v1/sync/batch", json={"operations": list(ops), "atomic_batch": atomic})
    assert r.status_code == 200, r.text
    return r.json()


def states(reply):
    return [r["status"] for r in reply["results"]]


@pytest.mark.asyncio
async def test_lost_ack_recognizes_only_the_same_committed_operation_even_after_review_expires(
    fake,
):
    app, repo = fake
    assert states(await send(app, operation())) == ["committed"]
    txn, marker = repo.txns[0], repo.events[0]
    assert txn.amount == Decimal("48.35")
    assert marker.operation_id == txn.operation_id and marker.founder_id == txn.founder_id == OWNER
    assert marker.entity_id == str(txn.id) and set(marker.payload_json) == {
        "request_digest",
        "replay_identity_version",
    }
    assert "private" not in str(marker.payload_json) and "Paper A" not in str(marker.payload_json)
    identical = operation(amount_inr="48.350")
    identical["expires_at"] = (NOW - timedelta(days=1)).isoformat()
    assert states(await send(app, identical)) == ["deduplicated"]
    assert repo.verifications == 1 and len(repo.txns) == len(repo.events) == 1
    identical["operation_id"] = "offline-new-operation"
    assert states(await send(app, identical)) == ["rejected"]
    assert repo.verifications == 2 and len(repo.txns) == len(repo.events) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "mutation",
    [
        "amount",
        "kind",
        "action",
        "version",
        "ordered_items",
        "line",
        "label",
        "counterparty",
        "note",
        "subpaise",
    ],
)
async def test_other_meaning_is_a_conflict_not_a_receipt(fake, mutation):
    app, repo = fake
    await send(app, operation())
    second = operation()
    if mutation == "amount":
        second["payload"]["amount_inr"] = "48.34"
    elif mutation == "subpaise":
        second["payload"]["amount_inr"] = "48.351"
    elif mutation == "kind":
        second["action_type"] = "sale"
    elif mutation == "action":
        second["payload"]["action_id"] = "same-money-different-action"
    elif mutation == "version":
        second["expected_record_version"] += 1
    elif mutation == "ordered_items":
        second["payload"]["items"].reverse()
    elif mutation == "line":
        second["payload"]["items"][1]["unit"] = "piece"
    elif mutation == "label":
        second["payload"]["item"] = "new draft label"
    else:
        second["payload"]["counterparty_label" if mutation == "counterparty" else "note"] += "!"
    assert states(await send(app, second)) == ["conflict"]
    assert (len(repo.txns), len(repo.events), repo.verifications) == (1, 1, 1)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "evidence",
    [
        "missing",
        "legacy",
        "duplicate",
        "foreign",
        "other_entity",
        "other_origin",
        "other_operation",
        "row_note",
        "row_kind",
        "row_link",
        "flag_reversed",
        "linked_reversal",
    ],
)
async def test_unusable_current_replay_evidence_never_becomes_success(fake, evidence):
    app, repo = fake
    await send(app, operation())
    txn, event = repo.txns[0], repo.events[0]
    if evidence == "missing":
        repo.events.clear()
    elif evidence == "legacy":
        event.payload_json = {"action_type": "expense", "amount_inr": "48.35"}
    elif evidence == "duplicate":
        repo.events.append(event)
    elif evidence == "foreign":
        event.founder_id = uuid4()
    elif evidence == "other_entity":
        event.entity_id = str(uuid4())
    elif evidence == "other_origin":
        event.event_type = "ordinary_online_entry"
    elif evidence == "other_operation":
        event.operation_id = "other-operation"
    elif evidence == "row_note":
        txn.note = "different note from request"
    elif evidence == "row_kind":
        txn.txn_type = "advance"
    elif evidence == "row_link":
        txn.order_id = uuid4()
    elif evidence == "flag_reversed":
        txn.committed_status = "reversed"
    else:
        repo.txns.append(
            Transaction(
                id=uuid4(),
                founder_id=OWNER,
                operation_id="reverse-example",
                txn_type="reversal",
                reverses_txn_id=txn.id,
            )
        )
    before = (len(repo.txns), len(repo.events))
    assert states(await send(app, operation())) == ["conflict"]
    assert (len(repo.txns), len(repo.events)) == before


@pytest.mark.asyncio
async def test_atomic_rollback_retires_both_new_result_and_same_batch_duplicate_not_prior_commit(
    fake,
):
    app, repo = fake
    await send(app, operation(op="offline-existing"))
    response = await send(
        app,
        operation(op="offline-existing"),
        operation(),
        operation(),
        operation(amount_inr="50.00"),
        atomic=True,
    )
    assert response["batch_rolled_back"] is True
    assert states(response) == ["deduplicated", "rejected", "rejected", "conflict"]
    assert (
        response["results"][1]["reason"]
        == response["results"][2]["reason"]
        == "atomic_batch_rolled_back"
    )
    assert (
        [t.operation_id for t in repo.txns]
        == [e.operation_id for e in repo.events]
        == ["offline-existing"]
    )
    ok = await send(app, operation(), operation(), atomic=True)
    assert ok["batch_rolled_back"] is False and states(ok) == ["committed", "deduplicated"]


@pytest.mark.asyncio
@pytest.mark.parametrize("value", [None, True, 48.35, "-1", "NaN", "48.351", "10000000000.00"])
async def test_unusable_new_money_never_appends(fake, value):
    app, repo = fake
    assert states(await send(app, operation(amount_inr=value))) == ["rejected"]
    assert not repo.txns and not repo.events and not repo.verifications
