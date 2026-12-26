"""The typed writer and finance reader share one fictional, owner-scoped transaction store."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import context, finance
from app.core.exceptions import register_exception_handlers


class Facts:
    owner = UUID(int=1)

    def __init__(self):
        self.active = None
        self.rows = [
            SimpleNamespace(
                founder_id=self.owner, id=UUID(int=999), version=1, status="confirmed",
                fact_key="business_profile", superseded_by=None, business_category="food",
                economic_archetype="make_to_order", unit_label="meal", offering_name=None,
                entry_mode="start_new",
            )
        ]
        self.audits = []
        self.selects = []

    @asynccontextmanager
    async def tx(self, owner):
        assert owner == self.owner and self.active is None
        self.active = owner
        try:
            yield self
        finally:
            self.active = None

    async def execute(self, query):
        assert self.active == self.owner and query.is_select
        compiled = query.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        params = list(compiled.params.values())
        assert self.owner in params and "founder_context.superseded_by IS NULL" in sql
        rows = [r for r in self.rows if r.founder_id == self.owner and r.superseded_by is None]
        self.selects.append(sql)
        if "LEFT OUTER JOIN audit_events" not in sql:
            assert "founder_context.fact_key =" in sql
            selected = [r for r in rows if r.fact_key in params]
            return SimpleNamespace(scalar_one_or_none=lambda: selected[-1] if selected else None)
        for term in (
            "audit_events.founder_id = founder_context.founder_id", "audit_events.event_type =",
            "audit_events.entity_type =", "audit_events.entity_id = CAST(founder_context.id AS",
            "founder_context.fact_key IN", "founder_context.founder_id =",
        ):
            assert term in sql, term
        assert "capital_firewall_review_saved_v1" in params and "founder_context" in params
        pairs = []
        for row in rows:
            if row.fact_key not in ("business_profile", "capital_firewall"):
                continue
            matches = [a.payload_json for a in self.audits if row.fact_key == "capital_firewall"
                       and a.founder_id == self.owner and a.entity_id == str(row.id)
                       and a.entity_type == "founder_context" and a.event_type == "capital_firewall_review_saved_v1"]
            pairs.extend((row, m) for m in matches or [None])
        return SimpleNamespace(all=lambda: pairs)

    def add(self, obj):
        assert self.active == obj.founder_id
        if isinstance(obj, context.FounderContext):
            obj.id = UUID(int=100 + len(self.rows))
            obj.updated_at = datetime(2031, 1, 1, tzinfo=UTC)
            self.rows.append(obj)
        else:
            assert isinstance(obj, context.AuditEvent), "no scenario write expected"
            self.audits.append(obj)

    async def flush(self):
        assert self.active == self.owner


def setup(monkeypatch):
    data = Facts()
    app = FastAPI()
    app.include_router(context.router)
    app.include_router(finance.router)
    register_exception_handlers(app)
    for module in (finance, context):
        monkeypatch.setattr(module, "founder_rls_transaction", data.tx)
    app.dependency_overrides[context.get_current_founder_id] = lambda: data.owner
    app.dependency_overrides[finance.resolve_model_selection] = lambda: SimpleNamespace(llm_model="stub")

    async def owner_read(*_):
        return None

    monkeypatch.setattr(finance, "ensure_founder_exists_in_tx", owner_read)
    monkeypatch.setattr(finance, "record_pipeline_trace", lambda **kw: pytest.fail("no trace expected"))
    body = {"selling_price_per_meal_inr": "100", "ingredient_cost_per_meal_inr": "70",
            "daily_meals": 5, "founder_hours_per_day": "4"}
    return data, AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture"), body


async def save_cap(client, savings="21000.00", reserve="6000.00"):
    response = await client.post("/context/capital-firewall", json={
        "total_savings_inr": savings, "household_reserve_inr": reserve})
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_explicit_save_re_attests_revised_or_zero_budget_without_reusing_old_review(monkeypatch):
    db, client, body = setup(monkeypatch)
    url = "/finance/what-if"
    async with client as c:
        before = await c.post(url + "/preview", json=body)
        assert before.status_code == 409
        assert (await save_cap(c))["business_limit_inr"] == "15000.00"
        cap, event = db.rows[-1], db.audits[-1]
        assert event.entity_id == str(cap.id) and event.founder_id == db.owner
        assert event.payload_json == {"fact_key": "capital_firewall", "version": cap.version}
        assert event.event_type == "capital_firewall_review_saved_v1"
        preview = await c.post(url + "/preview", json=body)
        assert preview.status_code == 200, preview.text
        key = preview.json()["review_key"]
        pair = {"base": body, "base_review_key": key, "alternative_quantity": 3}
        db.selects.clear()
        compared = await c.post(url + "/compare-quantities", json=pair)
        assert compared.status_code == 200 and compared.json()["reviewed_business_limit_inr"] == "15000.00"
        assert len(db.selects) == 1 and not compared.json()["saved"]
        assert (await save_cap(c, "1000.00", "1000.00"))["business_limit_inr"] == "0.00"
        assert (await c.post(url + "/compare-quantities", json=pair)).status_code == 409
        assert (await c.post(url, json=body, headers={"If-Match": f'"{key}"'})).status_code == 409
        assert "FOR UPDATE OF founder_context" in db.selects[-1]
        p = await c.post(url + "/preview", json=body)
        assert p.status_code == 200 and p.json()["exceeds_business_limit"]
        pair["base_review_key"] = p.json()["review_key"]
        assert (await c.post(url + "/compare-quantities", json=pair)).json()["reviewed_business_limit_inr"] == "0.00"
        assert (len(db.rows), len(db.audits)) == (3, 2)


@pytest.mark.asyncio
@pytest.mark.parametrize("invalid", ["old-upsert", "no-marker", "another-owner", "another-row",
                                     "other-entity", "wrong-version", "bool-version", "duplicate",
                                     "wrong-key", "rounded", "invented-limit", "negative-reserve",
                                     "over-reserved", "missing-savings", "two-current-caps"])
async def test_unwitnessed_or_inconsistent_caps_do_not_gain_decision_authority(monkeypatch, invalid):
    db, client, body = setup(monkeypatch)
    url = "/finance/what-if"
    async with client as c:
        await save_cap(c)
        key = (await c.post(url + "/preview", json=body)).json()["review_key"]
        cap, marker = db.rows[-1], db.audits[-1]
        if invalid == "no-marker":
            db.audits.clear()
        elif invalid == "old-upsert":
            marker.event_type = "founder_context_upserted"
            marker.payload_json.update(provenance="founder_onboarding", status="confirmed")
        elif invalid == "another-owner":
            marker.founder_id = UUID(int=2)
        elif invalid == "another-row":
            marker.entity_id = str(UUID(int=99))
        elif invalid == "other-entity":
            marker.entity_type = "scenario"
        elif invalid == "wrong-version":
            marker.payload_json["version"] += 1
        elif invalid == "bool-version":
            marker.payload_json["version"] = True
        elif invalid == "wrong-key":
            marker.payload_json["fact_key"] = "business_profile"
        elif invalid == "duplicate":
            db.audits.append(marker)
        elif invalid == "two-current-caps":
            db.rows.append(SimpleNamespace(fact_key="capital_firewall", founder_id=db.owner,
                                           id=UUID(int=1234), superseded_by=None))
        else:
            if invalid == "missing-savings":
                del cap.fact_value["total_savings_inr"]
            else:
                key_field, corrupt = {
                    "rounded": ("household_reserve_inr", "6000.001"),
                    "invented-limit": ("business_limit_inr", "14999.99"),
                    "negative-reserve": ("household_reserve_inr", "-1.00"),
                    "over-reserved": ("household_reserve_inr", "21001.00"),
                }[invalid]
                cap.fact_value[key_field] = corrupt
        counts = (len(db.rows), len(db.audits))
        for path, data, kwargs in [
            (url + "/preview", body, {}),
            (url + "/compare-quantities", {"base": body, "base_review_key": key, "alternative_quantity": 3}, {}),
            (url, body, {"headers": {"If-Match": f'"{key}"'}}),
        ]:
            response = await c.post(path, json=data, **kwargs)
            assert response.status_code == 409, response.text
            assert response.json()["error"]["code"] == "WHAT_IF_CONTEXT_REVIEW_REQUIRED"
            assert (len(db.rows), len(db.audits)) == counts
