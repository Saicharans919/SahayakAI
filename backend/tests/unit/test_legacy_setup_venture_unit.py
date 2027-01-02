"""Mapped no-network tests of explicit legacy durable setup approval."""
from contextlib import asynccontextmanager
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from starlette.requests import Request

from app.api.v1 import cofounder as api
from app.core.exceptions import SahayakError
from app.models.audit import AuditEvent
from app.models.venture_case import VentureCase, VentureCaseRevision
from app.schemas.domain import CoFounderApplyRequest

OWNER = UUID(int=912)
OTHER = UUID(int=913)
OP = UUID(int=42)


def request(audience="adult"):
    return Request({"type": "http", "headers": [(b"x-sahayak-audience", audience.encode())]})


def body(op=OP, *, practice=False, **changed):
    return CoFounderApplyRequest(
        apply_type="business_setup", language_code="en", practice_mode=practice,
        business_setup={
            "venture_operation_id": op, "offering_name": "Test tea stall",
            "business_category": "food", "entry_mode": "start_new", "unit_label": "cup",
            "daily_hours": "4.00", "total_savings_inr": "5000.00",
            "household_reserve_inr": "3000.00", **changed,
        },
    )


class Result:
    def __init__(self, row):
        self.row = row

    def scalar_one_or_none(self):
        return self.row


class MappedSetup:
    def __init__(self):
        self.cases, self.revisions, self.audit, self.profiles = {}, {}, [], []
        self.owner = self.venture = None

    @asynccontextmanager
    async def scope(self, owner, venture):
        assert self.owner is None
        self.owner, self.venture = owner, venture
        try:
            yield self
        finally:
            self.owner = self.venture = None

    async def execute(self, statement):
        keys = statement.compile().params.values()
        assert self.owner in keys and self.venture in keys
        row_type = statement.column_descriptions[0]["entity"]
        assert row_type in (VentureCase, VentureCaseRevision)
        result = self.cases if row_type is VentureCase else self.revisions
        return Result(result.get((self.owner, self.venture)))

    def add(self, row):
        assert row.founder_id == self.owner
        if isinstance(row, VentureCase):
            assert row.venture_id == self.venture
            self.cases[(self.owner, self.venture)] = row
        elif isinstance(row, VentureCaseRevision):
            assert row.venture_id == self.venture
            self.revisions[(self.owner, self.venture)] = row
        else:
            assert isinstance(row, AuditEvent)
            self.audit.append(row)

    async def flush(self):
        pass


@pytest.fixture
def store(monkeypatch):
    store = MappedSetup()
    monkeypatch.delenv("RENDER_AUTH_TEST_MODE", raising=False)
    monkeypatch.setattr(api.get_settings(), "staging_demo_enabled", False)
    monkeypatch.setattr(api.get_settings(), "emergency_stop_writes", False)
    monkeypatch.setattr(api, "founder_venture_rls_transaction", store.scope)

    async def scope_owner(session, owner):
        assert session is store and owner == store.owner

    async def no_firewall(session, owner, *, for_update):
        assert session is store and owner == store.owner and for_update
        return None

    async def upsert(session, **values):
        assert session is store and values["founder_id"] == store.owner
        store.profiles.append(values)
        return SimpleNamespace(id=uuid4(), version=1)

    monkeypatch.setattr(api, "ensure_founder_exists_in_tx", scope_owner)
    monkeypatch.setattr(api, "lock_owner_ledger", scope_owner)
    monkeypatch.setattr(api, "_confirmed_firewall", no_firewall)
    monkeypatch.setattr(api, "_upsert_context_fact_in_tx", upsert)
    return store


@pytest.mark.asyncio
async def test_explicit_approval_exact_owner_and_immutable_replay(store):
    first = await api.apply_cofounder_proposal(body(), OWNER, request=request())
    assert first.venture_id and first.venture_case_revision == 1
    assert first.business_limit_inr == Decimal("2000")
    case = store.cases[(OWNER, first.venture_id)]
    assert case.label == "Test tea stall" and case.case_revision == 1
    assert case.channel is case.work_place is case.sell_place is None
    assert case.confirmed_facts_json["offering_name"] == case.label
    revision = store.revisions[(OWNER, first.venture_id)]
    assert revision.case_revision == 1 and revision.event_kind == "created"
    assert len(store.profiles) == 2 and len(store.audit) == 2
    repeated = await api.apply_cofounder_proposal(body(daily_hours="4"), OWNER, request=request())
    assert repeated.venture_id == first.venture_id
    assert len(store.profiles) == 2 and len(store.audit) == 2
    with pytest.raises(SahayakError) as conflict:
        await api.apply_cofounder_proposal(body(offering_name="New name"), OWNER, request=request())
    assert conflict.value.code == "VENTURE_SETUP_CONFLICT"
    other = await api.apply_cofounder_proposal(body(), OTHER, request=request())
    assert other.venture_id != first.venture_id
    assert len(store.profiles) == 4 and len(store.cases) == len(store.revisions) == 2
    case.case_revision = 2
    with pytest.raises(SahayakError) as stale:
        await api.apply_cofounder_proposal(body(), OWNER, request=request())
    assert stale.value.status_code == 409
    assert len(store.profiles) == 4


@pytest.mark.asyncio
async def test_new_venture_hold_guests_practice_child_invalid_reserve_and_stop(store, monkeypatch):
    guest = await api.apply_cofounder_proposal(body(), None, request=request())
    practice = await api.apply_cofounder_proposal(body(practice=True), OWNER, request=request())
    assert guest.venture_id is practice.venture_id is None
    assert not guest.persisted_remotely and not practice.persisted_remotely
    for audience in ("child", "unknown", ""):
        with pytest.raises(SahayakError) as denied:
            await api.apply_cofounder_proposal(body(), OWNER, request=request(audience))
        assert denied.value.status_code == 403
    with pytest.raises(SahayakError) as bad:
        await api.apply_cofounder_proposal(body(household_reserve_inr="6000"), OWNER, request=request())
    assert bad.value.status_code == 422
    monkeypatch.setattr(api.get_settings(), "emergency_stop_writes", True)
    with pytest.raises(SahayakError) as stop:
        await api.apply_cofounder_proposal(body(), OWNER, request=request())
    assert stop.value.status_code == 503
    assert not store.profiles and not store.cases and not store.revisions and not store.audit
