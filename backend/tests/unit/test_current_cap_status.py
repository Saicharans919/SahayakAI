"""Current budget read: same typed origin as Finance, no live ledger/DB/account/transport."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import context
from app.core.exceptions import register_exception_handlers


class LocalRows:
    def __init__(self):
        self.owner = UUID(int=1)
        self.active = None
        self.rows = []
        self.events = []
        self.spent = Decimal("0.00")
        self.ledger_calls = []
        self.selects = []

    @asynccontextmanager
    async def transaction(self, owner):
        assert self.active is None and owner == self.owner
        self.active = owner
        try:
            yield self
        finally:
            self.active = None

    async def execute(self, query):
        assert self.active == self.owner and query.is_select
        statement = query.compile(dialect=postgresql.dialect())
        sql = str(statement)
        params = list(statement.params.values())
        assert "founder_context.founder_id =" in sql and self.owner in params
        assert "superseded_by IS NULL" in sql
        visible = [r for r in self.rows if r.founder_id == self.owner and r.superseded_by is None]
        self.selects.append(sql)
        if "LEFT OUTER JOIN audit_events" not in sql:
            assert "founder_context.fact_key =" in sql
            rows = [r for r in visible if r.fact_key in params]
            return SimpleNamespace(scalar_one_or_none=lambda: rows[-1] if rows else None)
        for term in ("audit_events.founder_id = founder_context.founder_id", "audit_events.event_type =",
                     "audit_events.entity_type =", "audit_events.entity_id = CAST(founder_context.id AS"):
            assert term in sql
        assert "capital_firewall_review_saved_v1" in params
        assert "FOR UPDATE" not in sql
        rows = []
        for fact in visible:
            if fact.fact_key != "capital_firewall":
                continue
            markers = [ev.payload_json for ev in self.events if ev.founder_id == self.owner
                       and ev.entity_id == str(fact.id) and ev.entity_type == "founder_context"
                       and ev.event_type == "capital_firewall_review_saved_v1"]
            rows.extend((fact, marker) for marker in markers or [None])
        return SimpleNamespace(all=lambda: rows)

    def add(self, obj):
        assert obj.founder_id == self.active
        if isinstance(obj, context.FounderContext):
            obj.id = UUID(int=100 + len(self.rows))
            obj.updated_at = datetime(2031, 1, 1, tzinfo=UTC)
            self.rows.append(obj)
        else:
            assert isinstance(obj, context.AuditEvent)
            self.events.append(obj)

    async def flush(self):
        assert self.active == self.owner

    async def read_spent(self, session, *, founder_id):
        assert session is self and self.active == founder_id
        self.ledger_calls.append(founder_id)
        return self.spent


def fixture(monkeypatch, auth=True):
    d, a = LocalRows(), FastAPI()
    a.include_router(context.router)
    register_exception_handlers(a)
    monkeypatch.setattr(context, "founder_rls_transaction", d.transaction)
    monkeypatch.setattr(context, "compute_net_expense_spent_inr", d.read_spent)
    if auth:
        a.dependency_overrides[context.get_current_founder_id] = lambda: d.owner
    return d, AsyncClient(transport=ASGITransport(app=a), base_url="http://fixture")


URL = "/context/capital-firewall"


async def review(c, savings="16500.25", reserve="1500.25"):
    response = await c.post(URL, json={"total_savings_inr": savings, "household_reserve_inr": reserve})
    assert response.status_code == 200, response.text


@pytest.mark.asyncio
async def test_current_status_currently_reviewed_cap_vs_spent_and_zero(monkeypatch):
    db, client = fixture(monkeypatch)
    async with client as c:
        none = await c.get(URL)
        assert none.status_code == 404 and none.json()["error"]["code"] == "CAPITAL_FIREWALL_NOT_SET"
        assert not db.ledger_calls
        absent = await c.get(URL, params={"missing_as_null": "true"})
        assert absent.status_code == 200 and absent.json() is None
        assert not db.rows and not db.events and not db.ledger_calls
        await review(c)
        db.spent = Decimal("301.08")
        out = await c.get(URL)
        assert out.status_code == 200
        row = out.json()
        assert row["reserve_protected"] is True
        assert row["business_limit_inr"] == "15000.00" and row["total_savings_inr"] == "16500.25"
        assert row["spent_so_far_inr"] == "301.08" and row["remaining_limit_inr"] == "14698.92"
        current = await c.get(URL, params={"missing_as_null": "true"})
        assert current.status_code == 200 and current.json() == row
        await review(c, "500.00", "500.00")
        row = (await c.get(URL)).json()
        assert row["business_limit_inr"] == "0.00" and row["spent_so_far_inr"] == "301.08"
        assert row["remaining_limit_inr"] == "0.00" and row["over_limit_by_inr"] == "301.08"
        assert len(db.rows) == len(db.events) == 2 and len(db.ledger_calls) == 3
        db.owner = UUID(int=2)
        no_cap = await c.get(URL)
        assert no_cap.status_code == 404 and len(db.ledger_calls) == 3
        absent_other = await c.get(URL, params={"missing_as_null": "true"})
        assert absent_other.status_code == 200 and absent_other.json() is None
        assert len(db.ledger_calls) == 3


@pytest.mark.asyncio
@pytest.mark.parametrize("state", ["old", "wrong-owner", "wrong-row", "wrong-version", "extra-marker",
                                   "two-active", "unconfirmed", "invalid-money", "bad-arithmetic"])
async def test_uncertain_historical_budget_never_reads_expenses_or_returns_partial_status(monkeypatch, state):
    db, client = fixture(monkeypatch)
    async with client as c:
        await review(c)
        fact, event = db.rows[-1], db.events[-1]
        if state == "old":
            event.event_type = "founder_context_upserted"
        elif state == "wrong-owner":
            event.founder_id = UUID(int=2)
        elif state == "wrong-row":
            event.entity_id = str(UUID(int=321))
        elif state == "wrong-version":
            event.payload_json["version"] += 1
        elif state == "extra-marker":
            db.events.append(event)
        elif state == "two-active":
            db.rows.append(SimpleNamespace(founder_id=db.owner, fact_key="capital_firewall",
                                           id=UUID(int=999), superseded_by=None))
        elif state == "unconfirmed":
            fact.status = "proposed"
        elif state == "invalid-money":
            fact.fact_value["total_savings_inr"] = "16500.251"
        else:
            fact.fact_value["business_limit_inr"] = "14999.99"
        before = len(db.rows), len(db.events)
        response = await c.get(URL)
        assert response.status_code == 409 and response.json()["error"]["code"] == "WHAT_IF_CONTEXT_REVIEW_REQUIRED"
        explicit_optional = await c.get(URL, params={"missing_as_null": "true"})
        assert explicit_optional.status_code == 409 and explicit_optional.json() == response.json()
        assert all(k not in response.text for k in ("16500", "15000", "reserve_protected", "spent_so_far_inr"))
        assert not db.ledger_calls and before == (len(db.rows), len(db.events))


@pytest.mark.asyncio
async def test_auth_still_required(monkeypatch):
    db, c = fixture(monkeypatch, auth=False)
    async with c:
        assert (await c.get(URL)).status_code == 401
        assert not db.selects and not db.ledger_calls
