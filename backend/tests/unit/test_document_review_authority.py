"""Synthetic review state transitions only; no scanned files, external calls or database."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import documents as route
from app.core.exceptions import register_exception_handlers


class FakeRepository:
    def __init__(self):
        self.active = None
        self.owner = UUID(int=1)
        self.doc_id = UUID(int=101)
        self.row = SimpleNamespace(
            id=self.doc_id,
            founder_id=self.owner,
            doc_type="supplier_bill",
            confirmation_status="unconfirmed",
            extracted_json={"is_legible": True},
            redaction_summary={},
            redacted_storage_key="fictional",
            created_at=datetime(2030, 1, 1, tzinfo=UTC),
        )
        self.current_states = ["granted"]
        self.audit = []
        self.reads = []

    @asynccontextmanager
    async def transaction(self, owner):
        assert self.active is None
        self.active = owner
        try:
            yield self
        finally:
            self.active = None

    async def execute(self, statement):
        assert self.active is not None
        compiled = statement.compile(dialect=postgresql.dialect())
        sql, params = str(compiled).lower(), list(compiled.params.values())
        if statement.column_descriptions[0]["entity"] is route.Document:
            assert "for update" in sql
            assert "documents.id =" in sql and "documents.founder_id =" in sql
            assert self.active in params
            self.reads.append("locked")
            found = self.row if self.active == self.owner and self.doc_id in params else None
            return SimpleNamespace(scalar_one_or_none=lambda: found)
        assert statement.column_descriptions[0]["entity"] is route.Consent
        assert "max(consents.created_at)" in sql and "consents.created_at =" in sql
        assert sql.count("consents.founder_id =") == 2 and sql.count("consents.purpose =") == 2
        assert (
            self.active == self.owner and self.owner in params and "document_processing" in params
        )
        self.reads.append("consent")
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: self.current_states))

    def add(self, event):
        assert self.active == self.owner and isinstance(event, route.AuditEvent)
        assert event.entity_id == str(self.doc_id) and event.founder_id == self.owner
        assert event.payload_json == {"confirmation_status": self.row.confirmation_status}
        self.audit.append(event.event_type)


def harness(monkeypatch):
    fake = FakeRepository()
    app = FastAPI()
    app.include_router(route.router, prefix="/v1")
    register_exception_handlers(app)
    monkeypatch.setattr(route, "founder_rls_transaction", fake.transaction)

    def forbidden(*args, **kwargs):
        pytest.fail("A review must not call OCR, upload, model selection, a trace or storage")

    for name in (
        "get_vision_adapter",
        "resolve_model_selection",
        "_process_untrusted_document",
        "record_pipeline_trace",
        "get_domain_pack",
    ):
        monkeypatch.setattr(route, name, forbidden)

    return app, fake


async def decide(client, doc_id, choice):
    return await client.post(
        f"/v1/documents/{doc_id}/confirm", json={"confirmation_status": choice}
    )


@pytest.mark.asyncio
async def test_confirm_replay_and_scope(monkeypatch):
    app, fake = harness(monkeypatch)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await decide(client, fake.doc_id, "confirmed")).status_code == 401
        app.dependency_overrides[route.get_current_founder_id] = lambda: fake.owner
        assert (await decide(client, fake.doc_id, "draft")).status_code == 422
        assert fake.reads == []
        missing = await decide(client, UUID(int=202), "confirmed")
        assert missing.status_code == 404
        app.dependency_overrides[route.get_current_founder_id] = lambda: UUID(int=2)
        foreign = await decide(client, fake.doc_id, "confirmed")
        assert foreign.status_code == 404 and foreign.json() == missing.json()
        assert fake.reads == ["locked", "locked"]
        app.dependency_overrides[route.get_current_founder_id] = lambda: fake.owner
        first = await decide(client, fake.doc_id, "confirmed")
        again = await decide(client, fake.doc_id, "confirmed")
        assert first.status_code == again.status_code == 200
        assert first.json() == again.json() and first.json()["confirmation_status"] == "confirmed"
        assert fake.reads[-4:] == ["locked", "consent", "locked", "consent"]
        fake.current_states = ["withdrawn"]
        assert (await decide(client, fake.doc_id, "confirmed")).status_code == 403
        assert (await decide(client, fake.doc_id, "rejected")).status_code == 409
        assert fake.row.confirmation_status == "confirmed" and fake.audit == ["document_confirmed"]


@pytest.mark.asyncio
async def test_only_explicit_legibility_and_current_consent_confirm(monkeypatch):
    app, fake = harness(monkeypatch)
    app.dependency_overrides[route.get_current_founder_id] = lambda: fake.owner
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for states in ([], ["withdrawn"], ["deletion_requested"], ["granted", "withdrawn"]):
            fake.current_states = states
            held = await decide(client, fake.doc_id, "confirmed")
            assert held.status_code == 403
            assert held.json()["error"]["code"] == "DOCUMENT_CONSENT_REQUIRED"
        fake.current_states = ["granted"]
        for value in ({}, {"is_legible": False}, {"is_legible": 1}, {"is_legible": "true"}):
            fake.row.extracted_json = value
            held = await decide(client, fake.doc_id, "confirmed")
            assert held.status_code == 409
            assert held.json()["error"]["code"] == "DOCUMENT_LEGIBILITY_REQUIRED"
        assert fake.audit == [] and fake.row.confirmation_status == "unconfirmed"
        fake.current_states = ["withdrawn"]
        fake.reads.clear()
        first = await decide(client, fake.doc_id, "rejected")
        replay = await decide(client, fake.doc_id, "rejected")
        assert first.status_code == replay.status_code == 200 and first.json() == replay.json()
        assert first.json() == {
            "id": str(fake.doc_id),
            "confirmation_status": "rejected",
            "contents_withheld": True,
        }
        fake.current_states = ["granted"]
        opposite = await decide(client, fake.doc_id, "confirmed")
        assert opposite.status_code == 409
        assert opposite.json()["error"]["code"] == "DOCUMENT_REVIEW_STATE_CONFLICT"
        assert fake.audit == ["document_rejected"] and fake.reads == [
            "locked",
            "consent",
            "locked",
            "consent",
            "locked",
        ]


@pytest.mark.asyncio
async def test_reject_acknowledgement_never_echoes_content_without_current_consent(monkeypatch):
    app, fake = harness(monkeypatch)
    app.dependency_overrides[route.get_current_founder_id] = lambda: fake.owner
    fake.row.redacted_storage_key = "DO-NOT-RETURN-LOCATOR"
    fake.row.extracted_json = {"vendor": "DO-NOT-RETURN-CONTENT", "is_legible": True}
    fake.row.redaction_summary = {"DO-NOT-RETURN-METADATA": 9}
    body = {"id": str(fake.doc_id), "confirmation_status": "rejected", "contents_withheld": True}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for states in ([], ["withdrawn"], ["deletion_requested"], ["granted", "withdrawn"]):
            fake.row.confirmation_status = "unconfirmed"
            fake.current_states = states
            fake.audit.clear()
            for _ in range(2):
                received = await decide(client, fake.doc_id, "rejected")
                assert received.status_code == 200 and received.json() == body
                assert "DO-NOT-RETURN" not in received.text
            assert fake.audit == ["document_rejected"]
        # A previously consented confirmation cannot disclose the row after consent changes.
        fake.row.confirmation_status = "confirmed"
        fake.current_states = ["withdrawn"]
        held = await decide(client, fake.doc_id, "confirmed")
        assert held.status_code == 403 and "DO-NOT-RETURN" not in held.text
        # With current consent, retain the prior record response and no new audit on a replay.
        fake.current_states = ["granted"]
        fake.row.confirmation_status = "rejected"
        granted = await decide(client, fake.doc_id, "rejected")
        assert (
            granted.status_code == 200
            and granted.json()["redacted_storage_key"] == fake.row.redacted_storage_key
        )
        assert "contents_withheld" not in granted.json()
        assert fake.audit == ["document_rejected"]
