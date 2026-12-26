"""Only genuine router input/output over in-memory ASGI and an owner-scoped toy repository."""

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
from app.services.compiler.recovery_proof import SCHEME, expense_recovery_digest

OWNER = UUID(int=101)
NONCE = UUID("f5530e86-8090-4ba6-bf64-68e7271b5935")
WIRE_VECTOR = "67f4b675295d6702f1cf3ada4b3e2d5476082632773bf00fbc0e0934575097b2"
EMPTY_VECTOR = "f373f32da783271d4b6b9fe65bbf4afd5c2ef8d5f01959b6c00de86a22602d7f"


class Repo:
    def __init__(self):
        self.owner = OWNER
        self.rows, self.events = [], []
        self.calls = 0
        self.fail_marker = False

    @asynccontextmanager
    async def transaction(self, owner):
        assert owner == self.owner
        self.calls += 1
        before = (len(self.rows), len(self.events))
        try:
            yield self
        except BaseException:
            del self.rows[before[0] :]
            del self.events[before[1] :]
            raise

    def add(self, obj):
        assert obj.founder_id == self.owner
        if isinstance(obj, Transaction):
            obj.id = uuid4()
            self.rows.append(obj)
        else:
            assert isinstance(obj, AuditEvent)
            if self.fail_marker and obj.event_type == "compiler_recovery_proof_v1":
                raise RuntimeError("synthetic transaction failure")
            self.events.append(obj)

    async def flush(self):
        pass

    async def execute(self, stmt, parameters=None):
        if str(stmt) == "SHOW transaction_isolation":
            assert parameters is None
            return SimpleNamespace(scalar_one=lambda: "read committed")
        if str(stmt) == "SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))":
            assert parameters == {"lock_key": owner_ledger_lock_key(self.owner)}
            return SimpleNamespace()
        assert stmt._for_update_arg is None
        fields = {c.left.key: c.right.value for c in stmt._where_criteria}
        assert fields["founder_id"] == self.owner
        defs = stmt.column_descriptions
        model = defs[0]["entity"]
        assert model in (Transaction, AuditEvent)
        rows = [
            row
            for row in (self.rows if model is Transaction else self.events)
            if all(getattr(row, k) == v for k, v in fields.items())
        ]
        if stmt._limit_clause is not None:
            rows = rows[: stmt._limit_clause.value]
        if len(defs) == 1 and defs[0]["expr"] is model:
            return SimpleNamespace(scalar_one_or_none=lambda: rows[0] if rows else None)
        projected = [tuple(getattr(row, d["name"]) for d in defs) for row in rows]
        return SimpleNamespace(
            all=lambda: projected,
            scalars=lambda: iter([r[0] for r in projected]),
            scalar_one_or_none=lambda: projected[0][0] if projected else None,
        )


@pytest.fixture
def env(monkeypatch):
    repo = Repo()
    app = FastAPI()
    app.include_router(compiler.router, prefix="/v1")
    register_exception_handlers(app)
    app.dependency_overrides[compiler.get_current_founder_id] = lambda: repo.owner
    monkeypatch.setattr(compiler, "founder_rls_transaction", repo.transaction)

    async def budget(session, **kw):
        assert session is repo and kw["founder_id"] == repo.owner
        return False, Decimal("0"), None, None, None, None

    monkeypatch.setattr(compiler, "_expense_budget_review", budget)
    return repo, httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://synthetic.invalid"
    )


def form():
    return {
        "action_type": "expense",
        "action_id": "authored-expense",
        "amount_inr": "48.35",
        "expected_record_version": 3,
        "items": [{"item": "కాగితం"}, {"item": "डोरी"}],
        "counterparty_label": "సంత",
        "note": None,
    }


def query(proof=WIRE_VECTOR):
    return {"operation_id": "fictional-entry-id", "scheme": SCHEME, "expected_proof": proof}


async def commit_body(c, body=None, nonce=NONCE):
    body = form() if body is None else body
    p = await c.post("/v1/compiler/preview", json=body)
    assert p.status_code == 200, p.text
    return {
        **body,
        "operation_id": "fictional-entry-id",
        "expires_at": p.json()["expires_at"],
        "preview_hash": p.json()["preview_hash"],
        **({"recovery_nonce": str(nonce)} if nonce is not None else {}),
    }


def digest(**changes):
    fields = dict(
        owner=OWNER,
        nonce=NONCE,
        operation_id="fictional-entry-id",
        action_id="authored-expense",
        action_type="expense",
        revision=3,
        amount=Decimal("48.35"),
        items=form()["items"],
        counterparty="సంత",
        note=None,
    )
    return expense_recovery_digest(**(fields | changes))


def held(res):
    assert res.status_code == 409 and res.json()["error"]["code"] == "OPERATION_RECOVERY_UNPROVEN"
    assert WIRE_VECTOR not in res.text and "సంత" not in res.text
    assert "transaction_id" not in res.text


def test_cross_runtime_vectors():
    # Fixed independently with the Node UTF-8 JSON.stringify serializer, not the Python helper.
    assert digest() == WIRE_VECTOR
    assert digest(items=[], counterparty=None, note="") == EMPTY_VECTOR


@pytest.mark.asyncio
async def test_receipt_after_lost_ack_and_after_reversal_is_read_only(env, monkeypatch):
    repo, c = env
    async with c:
        req = await commit_body(c)
        ok = await c.post("/v1/compiler/commit", json=req)
        assert ok.status_code == 200 and not ok.json()["deduplicated"]
        txid = ok.json()["transaction_id"]
        assert len(repo.rows) == 1 and len(repo.events) == 2
        ordinary, marker = repo.events
        assert ordinary.event_type == "compiler_action_committed"
        assert (marker.founder_id, marker.entity_type, marker.entity_id, marker.operation_id) == (
            OWNER,
            "transactions",
            txid,
            req["operation_id"],
        )
        assert marker.payload_json == {"scheme": SCHEME, "digest": WIRE_VECTOR}
        assert marker.event_type == "compiler_recovery_proof_v1"
        assert (await c.post("/v1/compiler/commit", json=req)).json()["deduplicated"]
        rotated = {**req, "recovery_nonce": str(uuid4())}
        assert (await c.post("/v1/compiler/commit", json=rotated)).json()["deduplicated"]
        held(
            await c.post(
                "/v1/compiler/operations/status-proof",
                json=query(digest(nonce=UUID(rotated["recovery_nonce"]))),
            )
        )
        later = datetime.now(UTC) + timedelta(days=2)

        class Tomorrow(datetime):
            @classmethod
            def now(cls, tz=None):
                return later

        monkeypatch.setattr(compiler, "datetime", Tomorrow)
        assert (await c.post("/v1/compiler/commit", json=req)).status_code == 409
        status_req = "/v1/compiler/operations/status-proof"
        r = await c.post(status_req, json=query())
        assert r.json() == {
            "status": "committed",
            "operation_id": req["operation_id"],
            "transaction_id": txid,
            "reversal_txn_id": None,
        }
        assert WIRE_VECTOR not in r.text and "48.35" not in r.text and "సంత" not in r.text
        assert len(repo.events) == 2 and len(repo.rows) == 1
        rev = Transaction(
            id=uuid4(),
            founder_id=OWNER,
            reverses_txn_id=UUID(txid),
            operation_id="fake-reversal",
            txn_type="reversal",
            committed_status="reversed",
        )
        repo.rows.append(rev)
        assert (await c.post(status_req, json=query())).json() == {
            "operation_id": req["operation_id"],
            "status": "reversed",
            "transaction_id": txid,
            "reversal_txn_id": str(rev.id),
        }
        assert len(repo.events) == 2 and len(repo.rows) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "variant",
    [
        "other_owner",
        "wrong_entity",
        "wrong_origin",
        "no_marker",
        "duplicate_marker",
        "duplicate_row",
        "two_reversals",
        "bad_link",
        "same_amount_new_revision",
        "reordered_items",
        "note",
        "party",
        "unproven_legacy",
        "wrong_operation",
    ],
)
async def test_only_current_exact_owner_origin_and_semantics_match(env, variant):
    repo, c = env
    async with c:
        req = await commit_body(c, nonce=None if variant == "unproven_legacy" else NONCE)
        assert (await c.post("/v1/compiler/commit", json=req)).status_code == 200
        if variant == "unproven_legacy":
            later = {**req, "recovery_nonce": str(NONCE)}
            assert (await c.post("/v1/compiler/commit", json=later)).json()["deduplicated"]
            assert len(repo.events) == 1
        raw = query()
        if variant == "other_owner":
            repo.owner = UUID(int=102)
        if variant == "wrong_entity":
            repo.events[-1].entity_id = str(uuid4())
        if variant == "wrong_origin":
            repo.events[-1].event_type = "offline_operation_synced"
        if variant == "no_marker":
            repo.events.pop()
        if variant == "duplicate_marker":
            repo.events.append(repo.events[-1])
        if variant == "duplicate_row":
            repo.rows.append(repo.rows[0])
        if variant in ("bad_link", "two_reversals"):
            link = Transaction(
                id=uuid4(),
                founder_id=OWNER,
                reverses_txn_id=repo.rows[0].id,
                operation_id="fake-link",
                txn_type="reversal" if variant == "two_reversals" else "expense",
                committed_status="reversed",
            )
            repo.rows.extend([link, link] if variant == "two_reversals" else [link])
        if variant == "same_amount_new_revision":
            raw = query(digest(revision=4))
        if variant == "reordered_items":
            raw = query(digest(items=list(reversed(form()["items"]))))
        if variant == "note":
            raw = query(digest(note=""))
        if variant == "party":
            raw = query(digest(counterparty="different"))
        if variant == "wrong_operation":
            raw["operation_id"] = "another-fictional-id"
        before = (len(repo.rows), len(repo.events))
        held(await c.post("/v1/compiler/operations/status-proof", json=raw))
        assert before == (len(repo.rows), len(repo.events))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "change",
    [
        {"items": [{"item": "named", "count": 1}]},
        {"items": [{"label": "named"}]},
        {"items": [{"item": 1}]},
        {"action_type": "sale"},
        {"amount_inr": "0"},
    ],
)
async def test_unsupported_opt_in_never_appends(env, change):
    repo, c = env
    async with c:
        req = await commit_body(c, form() | change)
        held(await c.post("/v1/compiler/commit", json=req))
        assert repo.rows == repo.events == []


@pytest.mark.asyncio
async def test_practice_and_atomic_failure_do_not_create_a_recovery_authority(env):
    repo, c = env
    async with c:
        req = await commit_body(c, form() | {"practice_mode": True})
        res = await c.post("/v1/compiler/commit", json=req)
        assert (
            res.status_code == 200 and res.json()["practice_mode"] and not res.json()["committed"]
        )
        assert repo.rows == repo.events == []
        held(await c.post("/v1/compiler/operations/status-proof", json=query()))
        req = await commit_body(c)
        repo.fail_marker = True
        with pytest.raises(RuntimeError, match="synthetic transaction failure"):
            await c.post("/v1/compiler/commit", json=req)
        assert repo.rows == repo.events == []


@pytest.mark.asyncio
async def test_validation_requires_nonce_v4_and_current_integer_revision(env):
    repo, c = env
    async with c:
        req = await commit_body(c)
        for bad in [
            {**req, "recovery_nonce": str(OWNER)},
            {**req, "expected_record_version": True},
            {k: v for k, v in req.items() if k != "expected_record_version"},
        ]:
            assert (await c.post("/v1/compiler/commit", json=bad)).status_code == 422
        assert repo.rows == repo.events == []


@pytest.mark.asyncio
async def test_malformed_status_lookup_does_not_echo_submitted_detail(env):
    repo, c = env
    async with c:
        raw = query() | {"note": "mock-sensitive-extra", "expected_proof": "mock-sensitive-proof"}
        reply = await c.post("/v1/compiler/operations/status-proof", json=raw)
        assert reply.status_code == 422
        assert reply.json()["error"]["code"] == "INVALID_RECOVERY_STATUS_REQUEST"
        assert "mock-sensitive" not in reply.text and repo.calls == 0


@pytest.mark.asyncio
async def test_lookup_requires_normal_auth_even_with_correct_synthetic_proof(monkeypatch):
    app = FastAPI()
    app.include_router(compiler.router, prefix="/v1")
    register_exception_handlers(app)

    def forbidden(*args, **kw):
        raise AssertionError("No repository is needed to reject an anonymous lookup")

    monkeypatch.setattr(compiler, "founder_rls_transaction", forbidden)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://synthetic.invalid"
    ) as c:
        answer = await c.post("/v1/compiler/operations/status-proof", json=query())
    assert answer.status_code == 401
    assert WIRE_VECTOR not in answer.text and "transaction_id" not in answer.text
