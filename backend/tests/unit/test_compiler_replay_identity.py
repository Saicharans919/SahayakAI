"""Online compiler replay equality, using only a synthetic repository."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import compiler
from app.core.exceptions import register_exception_handlers
from app.core.ledger import owner_ledger_lock_key
from app.models.audit import AuditEvent
from app.models.finance import Transaction

OWNER = UUID(int=101)


class Repo:
    def __init__(self):
        self.rows = []
        self.events = []
        self.budget_calls = 0
        self.transactions = 0

    @asynccontextmanager
    async def transaction(self, owner):
        assert owner == OWNER
        self.transactions += 1
        yield self

    def add(self, obj):
        if isinstance(obj, Transaction):
            obj.id = uuid4()
            self.rows.append(obj)
        else:
            assert isinstance(obj, AuditEvent)
            self.events.append(obj)

    async def flush(self):
        pass

    async def execute(self, stmt, parameters=None):
        if str(stmt) == "SHOW transaction_isolation":
            assert parameters is None
            return SimpleNamespace(scalar_one=lambda: "read committed")
        if str(stmt) == "SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))":
            assert parameters == {"lock_key": owner_ledger_lock_key(OWNER)}
            return SimpleNamespace()
        assert stmt._for_update_arg is None
        fields = {c.left.key: c.right.value for c in stmt._where_criteria}
        assert fields["founder_id"] == OWNER
        entity = stmt.column_descriptions[0]["entity"]
        if entity is AuditEvent:
            assert set(fields) == {
                "founder_id",
                "event_type",
                "entity_type",
                "operation_id",
                "entity_id",
            }
            return SimpleNamespace(
                scalars=lambda: iter(
                    [
                        e.payload_json
                        for e in self.events
                        if all(getattr(e, k) == v for k, v in fields.items())
                    ][:2]
                )
            )
        assert entity is Transaction
        values = [r for r in self.rows if all(getattr(r, k) == v for k, v in fields.items())]
        if "reverses_txn_id" in fields:
            assert set(fields) == {"founder_id", "reverses_txn_id"}
            return SimpleNamespace(scalar_one_or_none=lambda: values[0].id if values else None)
        assert set(fields) == {"founder_id", "operation_id"}
        return SimpleNamespace(scalar_one_or_none=lambda: values[0] if values else None)


@pytest.fixture
def fixture(monkeypatch):
    app = FastAPI()
    app.include_router(compiler.router)
    register_exception_handlers(app)
    repo = Repo()
    app.dependency_overrides[compiler.get_current_founder_id] = lambda: OWNER
    monkeypatch.setattr(compiler, "founder_rls_transaction", repo.transaction)

    async def comparison(session, **kwargs):
        assert session is repo and kwargs["founder_id"] == OWNER
        repo.budget_calls += 1
        return False, Decimal("0"), None, None, None, None

    monkeypatch.setattr(compiler, "_expense_budget_review", comparison)
    return repo, httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://synthetic.invalid"
    )


def form():
    return {
        "action_type": "expense",
        "action_id": "authored-expense",
        "amount_inr": "48.35",
        "expected_record_version": 3,
        "items": [{"item": "paper"}, {"item": "twine"}],
        "practice_mode": False,
        "counterparty_label": "private counterparty",
        "note": "private sentence",
    }


async def reviewed(c, body):
    preview = await c.post("/compiler/preview", json=body)
    assert preview.status_code == 200, preview.text
    return {
        **body,
        "operation_id": "fictional-entry-id",
        "expires_at": preview.json()["expires_at"],
        "preview_hash": preview.json()["preview_hash"],
    }


def conflict(r):
    assert r.status_code == 409, r.text
    assert r.json()["error"]["code"] == "OPERATION_CONTENT_CONFLICT"
    assert "private sentence" not in r.text and "private counterparty" not in r.text


@pytest.mark.asyncio
async def test_bound_retry_and_renewed_same_review_return_original_transaction_only(fixture):
    repo, c = fixture
    async with c:
        req = await reviewed(c, form())
        first = await c.post("/compiler/commit", json=req)
        assert first.status_code == 200 and not first.json()["deduplicated"]
        txn, evt = repo.rows[0], repo.events[0]
        assert txn.note == "private sentence" and txn.counterparty_label == "private counterparty"
        assert evt.entity_id == str(txn.id) and evt.operation_id == txn.operation_id
        assert set(evt.payload_json) == {"compiler_replay_version", "request_digest"}
        assert "private" not in str(evt.payload_json) and "48.35" not in str(evt.payload_json)
        again = await reviewed(c, {**form(), "amount_inr": "48.350"})
        before = repo.budget_calls
        for payload in [req, again]:
            r = await c.post("/compiler/commit", json=payload)
            assert r.status_code == 200 and r.json()["deduplicated"] and r.json()["committed"]
            assert r.json()["transaction_id"] == first.json()["transaction_id"]
            assert (
                r.json()["budget_review_needed"] is None and r.json()["over_limit_by_inr"] is None
            )
        assert repo.budget_calls == before and len(repo.rows) == len(repo.events) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "change",
    [
        "amount_inr",
        "action_type",
        "action_id",
        "expected_record_version",
        "items",
        "note",
        "counterparty_label",
        "subpaise",
    ],
)
async def test_different_currently_reviewed_meaning_is_not_original_operation(fixture, change):
    repo, c = fixture
    async with c:
        req = await reviewed(c, form())
        assert (await c.post("/compiler/commit", json=req)).status_code == 200
        modifications = {
            "amount_inr": "10.23",
            "action_type": "sale",
            "action_id": "different-entry",
            "expected_record_version": 4,
            "items": list(reversed(form()["items"])),
            "note": None,
            "counterparty_label": "another fixture",
        }
        body = form()
        if change == "subpaise":
            body["amount_inr"] = "48.351"
        else:
            body[change] = modifications[change]
        changed = await reviewed(c, body)
        before = repo.budget_calls
        conflict(await c.post("/compiler/commit", json=changed))
        assert repo.budget_calls == before and len(repo.rows) == len(repo.events) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "evidence",
    [
        "legacy",
        "absent",
        "duplicated",
        "foreign",
        "wrong_scope",
        "other_op",
        "offline",
        "changed_row",
        "linked_reversal",
        "reversed",
    ],
)
async def test_ambiguous_or_other_writer_or_reversed_are_not_a_receipt(fixture, evidence):
    repo, c = fixture
    async with c:
        req = await reviewed(c, form())
        await c.post("/compiler/commit", json=req)
        txn, evt = repo.rows[0], repo.events[0]
        if evidence == "legacy":
            evt.payload_json = {"action_type": "expense", "amount_inr": "48.35"}
        if evidence == "absent":
            repo.events.clear()
        if evidence == "duplicated":
            repo.events.append(evt)
        if evidence == "foreign":
            evt.founder_id = uuid4()
        if evidence == "wrong_scope":
            evt.entity_id = str(uuid4())
        if evidence == "other_op":
            evt.operation_id = "something-else"
        if evidence == "offline":
            evt.event_type = "offline_operation_synced"
        if evidence == "changed_row":
            txn.counterparty_label = None
        if evidence == "reversed":
            txn.committed_status = "reversed"
        if evidence == "linked_reversal":
            repo.rows.append(
                Transaction(
                    id=uuid4(),
                    founder_id=OWNER,
                    operation_id="undo-example",
                    reverses_txn_id=txn.id,
                )
            )
        before = (repo.budget_calls, len(repo.rows), len(repo.events))
        conflict(await c.post("/compiler/commit", json=req))
        assert before == (repo.budget_calls, len(repo.rows), len(repo.events))


@pytest.mark.asyncio
async def test_real_preview_expires_before_any_receipt_lookup_and_practice_remains_nonrecording(
    fixture, monkeypatch
):
    repo, c = fixture
    async with c:
        req = await reviewed(c, form())
        assert (await c.post("/compiler/commit", json=req)).status_code == 200
        previous = datetime.now(UTC)

        class Later(datetime):
            @classmethod
            def now(cls, tz=None):
                return previous + timedelta(days=2)

        monkeypatch.setattr(compiler, "datetime", Later)
        calls = repo.transactions
        r = await c.post("/compiler/commit", json=req)
        assert r.status_code == 409 and r.json()["error"]["code"] == "PREVIEW_BINDING_INVALID"
        assert repo.transactions == calls
        practice = await reviewed(c, {**form(), "practice_mode": True})
        r = await c.post("/compiler/commit", json=practice)
        assert r.status_code == 200 and not r.json()["committed"] and not r.json()["deduplicated"]
        assert r.json()["transaction_id"] is None and len(repo.rows) == len(repo.events) == 1
