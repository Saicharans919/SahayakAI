"""Expense budget readback only: original registered routes and fake, owner-scoped rows."""

from decimal import Decimal
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from test_current_cap_status import LocalRows

from app.api.v1 import compiler, context
from app.core.exceptions import register_exception_handlers
from app.core.ledger import owner_ledger_lock_key


class ExpenseStub(LocalRows):
    def __init__(self):
        super().__init__()
        self.transactions = []

    async def execute(self, stmt, parameters=None):
        from types import SimpleNamespace
        if str(stmt) == "SHOW transaction_isolation":
            assert parameters is None
            return SimpleNamespace(scalar_one=lambda: "read committed")
        if str(stmt) == "SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))":
            assert parameters == {"lock_key": owner_ledger_lock_key(self.owner)}
            return SimpleNamespace()
        assert stmt._for_update_arg is None
        from types import SimpleNamespace
        entity = stmt.column_descriptions[0].get("entity")
        where = {c.left.key: c.right.value for c in stmt._where_criteria
                 if hasattr(c, "left") and hasattr(c.right, "value")}
        if entity is compiler.Transaction:
            assert where.get("founder_id") == self.active == self.owner
            rows = [r for r in self.transactions if all(getattr(r, k) == v for k, v in where.items())]
            value = (rows[0].id if "reverses_txn_id" in where else rows[0]) if rows else None
            return SimpleNamespace(scalar_one_or_none=lambda: value)
        if entity is compiler.AuditEvent and where.get("event_type") == "compiler_action_committed":
            assert where.get("founder_id") == self.active == self.owner
            rows = [e.payload_json for e in self.events if all(getattr(e, k) == v for k, v in where.items())]
            return SimpleNamespace(scalars=lambda: iter(rows[:2]))
        return await super().execute(stmt)

    def add(self, obj):
        if isinstance(obj, compiler.Transaction):
            assert obj.founder_id == self.active == self.owner
            obj.id = UUID(int=812 + len(self.transactions))
            self.transactions.append(obj)
        else:
            super().add(obj)


def app_fixture(monkeypatch):
    db, app = ExpenseStub(), FastAPI()
    app.include_router(compiler.router)
    app.include_router(context.router)
    register_exception_handlers(app)
    for mod in (compiler, context):
        monkeypatch.setattr(mod, "founder_rls_transaction", db.transaction)
    monkeypatch.setattr(compiler, "compute_net_expense_spent_inr", db.read_spent)
    app.dependency_overrides[compiler.get_current_founder_id] = lambda: db.owner
    return db, AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture")


def draft(kind="expense", practice=False):
    return {"action_id": "fictional-action", "action_type": kind, "amount_inr": "7.35",
            "expected_record_version": 1, "items": [], "practice_mode": practice}


async def post_pre(c, body):
    resp = await c.post("/compiler/preview", json=body)
    assert resp.status_code == 200, resp.text
    return resp.json()


def commit_body(body, preview):
    return dict(body, operation_id="fictional-expense-operation", preview_hash=preview["preview_hash"],
                expires_at=preview["expires_at"])


@pytest.mark.asyncio
@pytest.mark.parametrize("reason", ["missing", "legacy", "stale", "duplicate"])
async def test_unchecked_budget_allows_expense_without_numeric_diagnosis(monkeypatch, reason):
    db, c = app_fixture(monkeypatch)
    async with c:
        if reason != "missing":
            response = await c.post("/context/capital-firewall", json={
                "total_savings_inr": "550.00", "household_reserve_inr": "50.00"})
            assert response.status_code == 200
            if reason == "legacy":
                db.events[-1].event_type = "founder_context_upserted"
            elif reason == "stale":
                db.events[-1].payload_json["version"] += 1
            else:
                db.events.append(db.events[-1])
        read_count = len(db.events)
        body = draft()
        preview = await post_pre(c, body)
        assert not db.transactions and len(db.events) == read_count
        receipt = await c.post("/compiler/commit", json=commit_body(body, preview))
        assert receipt.status_code == 200 and receipt.json()["committed"]
        for obj in (preview, receipt.json()):
            assert obj["budget_review_needed"] is True and obj["blocks_recording"] is False
            assert obj["capital_reserve_warning"] is False and obj["over_limit_by_inr"] is None
            assert not any(obj.get(k) for k in ("warning_en", "warning_te", "warning_hi"))
        assert len(db.transactions) == 1 and len(db.events) == read_count + 1
        repeat = await c.post("/compiler/commit", json=commit_body(body, preview))
        assert repeat.status_code == 200 and repeat.json()["deduplicated"]
        assert repeat.json()["over_limit_by_inr"] is None and repeat.json()["budget_review_needed"] is None
        assert len(db.transactions) == 1 and not db.ledger_calls


@pytest.mark.asyncio
@pytest.mark.parametrize("cap,spent,over", [("0.00", "0.00", "7.35"), ("100.00", "99.99", "7.34"),
                                            ("100.00", "90.00", "0.00")])
async def test_witnessed_expense_is_compared_with_exact_paise_and_nonblocking(monkeypatch, cap, spent, over):
    db, c = app_fixture(monkeypatch)
    async with c:
        res = await c.post("/context/capital-firewall", json={
            "total_savings_inr": cap, "household_reserve_inr": "0.00"})
        assert res.status_code == 200
        db.spent = Decimal(spent)
        obj = await post_pre(c, draft())
        receipt = await c.post("/compiler/commit", json=commit_body(draft(), obj))
        assert receipt.status_code == 200 and receipt.json()["committed"]
        for out in (obj, receipt.json()):
            assert out["budget_review_needed"] is False and out["over_limit_by_inr"] == over
            assert out["capital_reserve_warning"] == (Decimal(over) > 0)
            assert out["blocks_recording"] is False
        assert len(db.ledger_calls) == 2


@pytest.mark.asyncio
async def test_nonexpense_practice_and_legacy_helper_shape(monkeypatch):
    db, c = app_fixture(monkeypatch)
    async with c:
        for kind, practice in [("sale", False), ("expense", True)]:
            obj = await post_pre(c, draft(kind, practice))
            assert obj["budget_review_needed"] is None and obj["over_limit_by_inr"] == "0.00"
            assert not obj["capital_reserve_warning"] and not obj["blocks_recording"]
        assert not db.selects and not db.ledger_calls and not db.transactions
        async with db.transaction(db.owner) as session:
            result = await compiler._evaluate_reserve_warning(
                session, founder_id=db.owner, action_type="expense", amount_inr=Decimal("7.35"))
        assert result == (False, Decimal("0.00"), None, None, None)
        assert not db.ledger_calls and not db.transactions
