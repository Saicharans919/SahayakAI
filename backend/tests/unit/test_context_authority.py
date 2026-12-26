"""Owner and provenance boundaries exercised only with in-process routes and fictional context."""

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


class MemoryFacts:
    def __init__(self):
        self.owner = UUID(int=1)
        self.active = None
        self.tx_calls = 0
        self.packs = []
        self.rows = []
        self.audits = []

    def pack(self, category):
        self.packs.append(category)
        return SimpleNamespace(
            business_category="retail", economic_archetype="retail", unit_label="piece"
        )

    @asynccontextmanager
    async def tx(self, owner):
        assert self.active is None and owner == self.owner
        self.tx_calls += 1
        self.active = owner
        try:
            yield self
        finally:
            self.active = None

    async def execute(self, query):
        assert self.active == self.owner
        statement = query.compile(dialect=postgresql.dialect())
        sql, args = str(statement), list(statement.params.values())
        assert self.owner in args and "founder_context.founder_id =" in sql
        assert "founder_context.fact_key =" in sql and "superseded_by IS NULL" in sql
        selected = [
            row
            for row in self.rows
            if row.founder_id == self.active and row.fact_key in args and row.superseded_by is None
        ]
        return SimpleNamespace(scalar_one_or_none=lambda: selected[-1] if selected else None)

    def add(self, obj):
        assert self.active == obj.founder_id
        if isinstance(obj, context.FounderContext):
            obj.id = UUID(int=100 + len(self.rows))
            obj.updated_at = datetime(2030, 1, 1, tzinfo=UTC)
            self.rows.append(obj)
        else:
            assert isinstance(obj, context.AuditEvent)
            self.audits.append(obj)

    async def flush(self):
        assert self.active == self.owner


def harness(monkeypatch, auth=True):
    db, app = MemoryFacts(), FastAPI()
    app.include_router(context.router)
    register_exception_handlers(app)
    monkeypatch.setattr(context, "founder_rls_transaction", db.tx)
    monkeypatch.setattr(context, "get_domain_pack", db.pack)
    if auth:
        app.dependency_overrides[context.get_current_founder_id] = lambda: db.owner
    return db, AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture")


async def note(c, key, *, state="confirmed", source="founder_note"):
    return await c.post(
        "/context/facts",
        json={
            "fact_key": key,
            "fact_value": {"value": "fictional content"},
            "status": state,
            "source_ref": "fictional-source",
            "provenance": source,
        },
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "key",
    [
        "capital_firewall",
        "Business Profile",
        " PRE_ACTIVITY_COMPLIANCE_CHECKED ",
        "Public  Storefront\tMenu",
        " CAPITAL   Firewall  ",
        "business-profile",
        "public_storefront_menu",
        "pre activity compliance checked",
    ],
)
async def test_reserved_keys_never_reach_domain_or_transaction(monkeypatch, key):
    db, client = harness(monkeypatch)
    async with client as c:
        for state, src in [
            ("confirmed", "founder_onboarding"),
            ("proposed", "ai_candidate"),
            ("inferred", "founder_note"),
            ("disputed", "local_office"),
            ("expired", "founder_note"),
        ]:
            out = await note(c, key, state=state, source=src)
            assert (
                out.status_code == 409
                and out.json()["error"]["code"] == "CONTEXT_FACT_REQUIRES_TYPED_REVIEW"
            )
            assert "fictional-source" not in out.text and "fictional content" not in out.text
        assert db.tx_calls == 0 and not db.packs and not db.rows and not db.audits


@pytest.mark.asyncio
async def test_ordinary_note_not_normalized_and_confirmed_note_protection_preserved(monkeypatch):
    db, client = harness(monkeypatch)
    async with client as c:
        assert (await note(c, "daily_hours")).status_code == 201
        for state, source in [("inferred", "founder_note"), ("confirmed", "ai_suggestion")]:
            result = await note(c, "daily_hours", state=state, source=source)
            assert (
                result.status_code == 409
                and result.json()["error"]["code"] == "CONFIRMED_FACT_PROTECTED"
            )
        name = "  Capital Firewall Notes  "
        keep = await note(c, name)
        assert keep.status_code == 201 and keep.json()["fact_key"] == name
        assert len(db.rows) == len(db.audits) == 2


@pytest.mark.asyncio
async def test_exact_cap_inputs_or_no_projection(monkeypatch):
    db, client = harness(monkeypatch)
    async with client as c:
        cases = [
            ({}, 422),
            ({"total_savings_inr": 0}, 422),
            ({"total_savings_inr": "0.001", "household_reserve_inr": 0}, 422),
            ({"total_savings_inr": 100, "household_reserve_inr": "0.001"}, 422),
            ({"total_savings_inr": 100, "household_reserve_inr": 101}, 422),
            ({"total_savings_inr": -1, "household_reserve_inr": 0}, 422),
            ({"total_savings_inr": "1e99", "household_reserve_inr": 0}, 422),
        ]
        for body, code in cases:
            result = await c.post("/context/capital-firewall", json=body)
            assert result.status_code == code
        assert db.tx_calls == 0 and not db.rows and not db.audits and not db.packs
        for savings, reserve, limit in [
            ("0", "0", "0"),
            ("4000", "0", "4000"),
            ("21000.01", "6000.01", "15000"),
            ("12.34", "12.34", "0"),
        ]:
            result = await c.post(
                "/context/capital-firewall",
                json={"total_savings_inr": savings, "household_reserve_inr": reserve},
            )
            assert result.status_code == 200 and Decimal(
                result.json()["business_limit_inr"]
            ) == Decimal(limit)
            assert db.rows[-1].fact_key == "capital_firewall" and db.rows[-1].status == "confirmed"
            assert db.rows[-1].provenance == "founder_onboarding"
            assert Decimal(db.rows[-1].fact_value["business_limit_inr"]) == Decimal(limit)
        assert len(db.rows) == len(db.audits) == 4 and db.rows[-1].version == 4


@pytest.mark.asyncio
async def test_auth_and_body_validation_still_precede_application_decisions(monkeypatch):
    db, client = harness(monkeypatch, auth=False)
    async with client as c:
        assert (await note(c, "capital_firewall")).status_code == 401
        assert (
            await c.post(
                "/context/capital-firewall",
                json={"total_savings_inr": 50, "household_reserve_inr": 1},
            )
        ).status_code == 401
    db, client = harness(monkeypatch)
    async with client as c:
        assert (
            await c.post("/context/facts", json={"fact_key": "capital_firewall"})
        ).status_code == 422
        assert db.tx_calls == 0 and not db.packs
