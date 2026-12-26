"""Functional review contract on fictional owners, in-process ASGI and a fake transaction."""

from contextlib import asynccontextmanager
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import context
from app.core.exceptions import register_exception_handlers


class Repo:
    def __init__(self):
        self.owner = UUID(int=101)
        self.tx_owner = None
        self.rows, self.audit, self.ops = [], [], []
        self.isolation = "read committed"
        self.locked = False

    @asynccontextmanager
    async def tx(self, owner):
        assert self.tx_owner is None
        self.tx_owner, self.locked = owner, False
        self.ops.append("tx")
        try:
            yield self
        finally:
            self.tx_owner = None

    async def execute(self, query):
        compiled = query.compile(dialect=postgresql.dialect())
        sql, vals = str(compiled), compiled.params.values()
        assert query.is_select and self.tx_owner in vals
        if "FROM founders" in sql:
            assert (
                "FOR UPDATE" in sql and "current_setting" in sql and "transaction_isolation" in vals
            )
            assert "SELECT founders.id," in sql and "phone_hash" not in sql
            self.locked = True
            self.ops.append("founder-lock")
            return SimpleNamespace(one_or_none=lambda: (self.tx_owner, self.isolation))
        assert "FROM founder_context" in sql and "founder_context.superseded_by IS NULL" in sql
        assert "business_profile" in vals and "LIMIT" in sql
        assert "fact_value" not in sql and "offering_name" not in sql
        self.ops.append("read-profiles")
        active = [r for r in self.rows if r.founder_id == self.tx_owner and r.superseded_by is None]
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: active[:2]))

    def add(self, obj):
        assert self.locked and obj.founder_id == self.tx_owner and "read-profiles" in self.ops
        if isinstance(obj, context.FounderContext):
            obj.id = UUID(int=200 + len(self.rows))
            self.rows.append(obj)
            self.ops.append("append")
        else:
            assert isinstance(obj, context.AuditEvent)
            self.audit.append(obj)
            self.ops.append("audit")

    async def flush(self):
        self.ops.append("flush")


def setup(mp):
    db = Repo()
    app = FastAPI()
    app.include_router(context.router)
    register_exception_handlers(app)
    app.dependency_overrides[context.get_current_founder_id] = lambda: db.owner
    mp.setattr(context, "founder_rls_transaction", db.tx)
    mp.setattr(context, "require_domain_enabled", lambda cat: None)
    mp.setattr(
        context,
        "get_domain_pack",
        lambda cat: SimpleNamespace(
            business_category=cat,
            economic_archetype="service_time",
            offer_card_type="rate_card",
            requires_fssai=False,
        ),
    )
    body = dict(
        business_category="tailoring",
        entry_mode="already_running",
        offering_name="జాకెట్ కుట్టు",
        unit_label="ఒక జాకెట్",
        daily_hours="2.5",
        skills=["कढ़ाई", "सिलाई"],
        equipment=[],
    )
    return db, AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture"), body


BASE = "/context/business-profile"


@pytest.mark.asyncio
async def test_typed_preview_then_explicit_save_and_retry(monkeypatch):
    db, client, body = setup(monkeypatch)
    async with client as c:
        r = await c.post(BASE + "/preview", json=body)
        assert r.status_code == 200
        data = r.json()
        assert not data["saved"] and data["reviewed"] == {**body, "daily_hours": "2.50"}
        assert db.ops == ["tx", "read-profiles"] and db.rows == db.audit == []
        hdr = {"If-Match": '"' + data["review_key"] + '"'}
        db.ops.clear()
        r = await c.post(BASE + "/checked-save", json=data["reviewed"], headers=hdr)
        assert (
            r.status_code == 201
            and r.json()["status"] == "confirmed"
            and r.json()["daily_hours"] == "2.50"
        )
        assert r.json()["skills"] == body["skills"] and r.json()["equipment"] == []
        assert db.rows[0].fact_value == {**data["reviewed"], "economic_archetype": "service_time"}
        assert db.ops == ["tx", "founder-lock", "read-profiles", "append", "flush", "audit"]
        marker = db.audit[0]
        assert (
            marker.event_type,
            marker.founder_id,
            marker.entity_type,
            marker.entity_id,
            marker.payload_json,
        ) == (
            "business_profile_review_saved_v1",
            db.owner,
            "founder_context",
            str(db.rows[0].id),
            {"fact_key": "business_profile", "version": 1},
        )
        r = await c.post(BASE + "/checked-save", json=body, headers=hdr)
        assert r.status_code == 409 and len(db.audit) == len(db.rows) == 1
        fresh = (await c.post(BASE + "/preview", json=body)).json()["review_key"]
        accepted = await c.post(
            BASE + "/checked-save", json=body, headers={"If-Match": f'"{fresh}"'}
        )
        assert accepted.status_code == 201 and accepted.json()["version"] == 2
        assert db.rows[0].superseded_by == db.rows[1].id


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "change",
    ["hours", "equipment", "ordering", "owner", "expired", "intervening-legacy", "isolation"],
)
async def test_only_same_snapshot_and_values_can_save(monkeypatch, change):
    db, client, body = setup(monkeypatch)
    clock = SimpleNamespace(time=lambda: 1_900_000_000)
    monkeypatch.setattr(context, "time", clock)
    async with client as c:
        key = (await c.post(BASE + "/preview", json=body)).json()["review_key"]
        submitted = dict(body)
        if change == "hours":
            submitted["daily_hours"] = "2.51"
        if change == "equipment":
            submitted["equipment"] = ["machine"]
        if change == "ordering":
            submitted["skills"] = list(reversed(body["skills"]))
        if change == "owner":
            db.owner = UUID(int=102)
        if change == "expired":
            clock.time = lambda: 1_900_000_300
        if change == "isolation":
            db.isolation = "repeatable read"
        if change == "intervening-legacy":
            rr = await c.post(BASE, json=body)
            assert rr.status_code == 201, rr.text
            assert db.ops[-5:] == ["founder-lock", "read-profiles", "append", "flush", "audit"]
            assert db.audit[0].event_type == "founder_context_upserted"
        counts = (len(db.rows), len(db.audit))
        r = await c.post(BASE + "/checked-save", json=submitted, headers={"If-Match": f'"{key}"'})
        assert (
            r.status_code == 409 and r.json()["error"]["code"] == "BUSINESS_PROFILE_REVIEW_REQUIRED"
        )
        assert counts == (len(db.rows), len(db.audit))


@pytest.mark.asyncio
async def test_missing_fields_and_stale_preconditions_do_not_create_defaults(monkeypatch):
    db, client, body = setup(monkeypatch)
    async with client as c:
        for field in body:
            data = {k: v for k, v in body.items() if k != field}
            assert (await c.post(BASE + "/preview", json=data)).status_code == 422
        for changes in (
            {"daily_hours": "0"},
            {"daily_hours": "1.234"},
            {"daily_hours": True},
            {"daily_hours": "16.01"},
            {"unit_label": " "},
            {"skills": [42]},
            {"provenance": "founder_reviewed_profile"},
            {"status": "confirmed"},
        ):
            assert (await c.post(BASE + "/preview", json={**body, **changes})).status_code == 422
        for hdr in ({}, {"If-Match": "*"}):
            r = await c.post(BASE + "/checked-save", json=body, headers=hdr)
            assert (
                r.status_code == 428
                and r.json()["error"]["code"] == "BUSINESS_PROFILE_PREVIEW_REQUIRED"
            )
        assert not db.ops
        first = (await c.post(BASE + "/preview", json=body)).json()["review_key"]
        for ident in (300, 301):
            db.rows.append(
                SimpleNamespace(
                    id=UUID(int=ident),
                    founder_id=db.owner,
                    fact_key="business_profile",
                    superseded_by=None,
                    version=1,
                )
            )
        assert (await c.post(BASE + "/preview", json=body)).status_code == 409
        assert (
            await c.post(BASE + "/checked-save", json=body, headers={"If-Match": f'"{first}"'})
        ).status_code == 409
        assert not db.audit and len(db.rows) == 2
