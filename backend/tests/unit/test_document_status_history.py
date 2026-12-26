"""Exercise the real document GET routes with fake session state and no actual files or database."""
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import documents
from app.core.exceptions import register_exception_handlers


class ReadOnly:
    def __init__(self):
        self.owner = UUID(int=11)
        self.states = []
        self.meta = []
        self.detail = []
        self.leases = 0
        self.active = None
        self.during_detail = None
        self.row = SimpleNamespace(
            id=UUID(int=101), doc_type="supplier_bill", confirmation_status="rejected",
            extracted_json={"text": "SYNTHETIC PRIVATE CONTENT"},
            redaction_summary={"placeholder": 77}, redacted_storage_key="synthetic-private-location",
            created_at=datetime(2030, 1, 1, tzinfo=UTC),
        )

    @asynccontextmanager
    async def tx(self, owner):
        assert self.active is None
        self.active = owner
        try:
            yield self
        finally:
            self.active = None

    def query(self, stmt):
        assert self.active is not None
        compiled = stmt.compile(dialect=postgresql.dialect())
        args = list(compiled.params.values())
        assert self.active in args
        return str(compiled).lower(), args

    async def scalar(self, stmt):
        sql, args = self.query(stmt)
        assert "consents.founder_id =" in sql and "document_processing" in args
        assert "max(consents.created_at)" in sql and "count(consents.id)" in sql and "filter" in sql
        assert "documents" not in sql
        self.leases += 1
        return self.states == ["granted"]

    async def execute(self, stmt):
        sql, args = self.query(stmt)
        cols = [v["name"] for v in stmt.column_descriptions]
        assert "documents.founder_id =" in sql
        if cols == ["id", "doc_type", "confirmation_status"]:
            assert "limit" in sql and 20 in args and "consents" not in sql
            assert not any(name in sql for name in ("extracted_json", "redacted_storage_key", "redaction_summary"))
            self.meta.append(self.active)
            rows = [(self.row.id, self.row.doc_type, self.row.confirmation_status),
                    (UUID(int=102), "synthetic-private-legacy-text", "synthetic-private-state")] if self.active == self.owner else []
            return SimpleNamespace(all=lambda: rows)
        assert cols == ["Document"] and "max(consents.created_at)" in sql and "filter" in sql
        self.detail.append(self.active)
        if self.during_detail is not None:
            self.states = self.during_detail
        rows = [self.row] if self.active == self.owner and self.states == ["granted"] else []
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: rows))


def fixture(monkeypatch):
    db, app = ReadOnly(), FastAPI()
    app.include_router(documents.router)
    register_exception_handlers(app)
    monkeypatch.setattr(documents, "founder_rls_transaction", db.tx)
    return app, db


@pytest.mark.asyncio
@pytest.mark.parametrize("states", [[], ["withdrawn"], ["granted", "withdrawn"], ["granted", "granted"], ["deletion_requested"]])
async def test_no_valid_unique_grant_no_sensitive_select(monkeypatch, states):
    app, db = fixture(monkeypatch)
    app.dependency_overrides[documents.get_current_founder_id] = lambda: db.owner
    db.states = states
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture") as client:
        out = await client.get("/documents")
        assert out.status_code == 403 and out.json()["error"]["code"] == "DOCUMENT_CONSENT_REQUIRED"
        assert "synthetic-private" not in out.text and db.detail == [] and db.meta == []
        assert db.leases == 1


@pytest.mark.asyncio
async def test_only_three_fields_and_no_cross_owner_or_raw_legacy_enum(monkeypatch):
    app, db = fixture(monkeypatch)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture") as client:
        assert (await client.get("/documents/status-history")).status_code == 401
        assert not db.meta and not db.detail
        app.dependency_overrides[documents.get_current_founder_id] = lambda: db.owner
        out = await client.get("/documents/status-history")
        assert out.status_code == 200 and "no-store" in out.headers["cache-control"]
        first, second = out.json()
        assert first == {"id": str(db.row.id), "doc_type": "supplier_bill", "confirmation_status": "rejected"}
        assert second["doc_type"] == second["confirmation_status"] == "unknown"
        assert all(set(item) == {"id", "doc_type", "confirmation_status"} for item in out.json())
        assert "synthetic-private" not in out.text and "SYNTHETIC PRIVATE" not in out.text
        app.dependency_overrides[documents.get_current_founder_id] = lambda: UUID(int=12)
        assert (await client.get("/documents/status-history")).json() == []
        assert db.meta == [db.owner, UUID(int=12)] and db.detail == [] and db.leases == 0


@pytest.mark.asyncio
async def test_granted_legacy_compatibility_and_recheck_before_serialization(monkeypatch):
    app, db = fixture(monkeypatch)
    app.dependency_overrides[documents.get_current_founder_id] = lambda: db.owner
    db.states = ["granted"]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture") as client:
        allowed = await client.get("/documents")
        assert allowed.status_code == 200 and "no-store" in allowed.headers["cache-control"]
        assert allowed.json()[0]["extracted_json"] == db.row.extracted_json
        assert allowed.json()[0]["redacted_storage_key"] == db.row.redacted_storage_key
        db.during_detail = ["withdrawn"]
        out = await client.get("/documents")
        assert out.status_code == 403 and "SYNTHETIC PRIVATE" not in out.text
        assert len(db.detail) == 2 and db.leases == 4
