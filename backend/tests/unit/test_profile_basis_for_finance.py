"""Witnessed profile read and optional finance basis, all synthetic; no live DB or server."""

from collections import Counter
from contextlib import asynccontextmanager
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import context, finance
from app.core.exceptions import register_exception_handlers


class Adapter:
    def __init__(self, monkeypatch):
        self.auth_owner = OWNER
        self.fact_rows, self.markers, self.scenarios = [], [], []
        self.count = Counter()
        self.active_owner = None
        app = FastAPI()
        for module in (context, finance):
            app.include_router(module.router, prefix="/v1")
            monkeypatch.setattr(module, "founder_rls_transaction", self.tx)
        register_exception_handlers(app)
        app.dependency_overrides[finance.get_current_founder_id] = lambda: self.auth_owner
        app.dependency_overrides[finance.resolve_model_selection] = lambda: SimpleNamespace(
            llm_model="mock", asr_model="mock", tts_model="mock", vlm_model="mock"
        )

        async def fake_owner(_session, f):
            assert self.active_owner == f

        monkeypatch.setattr(finance, "ensure_founder_exists_in_tx", fake_owner)
        raw = finance._project

        def counted(*a, **kw):
            self.count["projection"] += 1
            return raw(*a, **kw)

        monkeypatch.setattr(finance, "_project", counted)
        monkeypatch.setattr(
            finance, "record_pipeline_trace", lambda **k: self.count.update(["traces"])
        )
        self.c = AsyncClient(transport=ASGITransport(app=app), base_url="http://fictional")
        self.standard_predecessor_inputs = STANDARD_INPUTS

    @asynccontextmanager
    async def tx(self, owner):
        assert self.active_owner is None and owner == self.auth_owner
        self.active_owner = owner
        try:
            yield self
        finally:
            self.active_owner = None

    def counts(self):
        return self.count.copy()

    def diff(self, before, *keys):
        return tuple(self.count[k] - before[k] for k in keys)

    def set_profile(self, ident, version, data, *, typed):
        for r in self.fact_rows:
            if (
                r.founder_id == self.auth_owner
                and r.fact_key == "business_profile"
                and r.superseded_by is None
            ):
                r.superseded_by = ident
        row = SimpleNamespace(
            id=ident,
            founder_id=self.auth_owner,
            fact_key="business_profile",
            version=version,
            status="confirmed",
            superseded_by=None,
            fact_value=dict(data),
            **data,
        )
        self.profile = row
        self.fact_rows.append(row)
        if typed:
            self.mark(row, context.TYPED_PROFILE_REVIEW_EVENT)

    def mark(self, row, event):
        self.markers.append(
            dict(
                founder_id=row.founder_id,
                entity_type="founder_context",
                entity_id=str(row.id),
                event_type=event,
                payload=dict(fact_key=row.fact_key, version=row.version),
            )
        )

    def set_cap(self, ident, version, amount, *, typed):
        row = SimpleNamespace(
            id=ident,
            version=version,
            founder_id=self.auth_owner,
            fact_key="capital_firewall",
            status="confirmed",
            superseded_by=None,
            fact_value=dict(
                total_savings_inr=amount, household_reserve_inr="0.00", business_limit_inr=amount
            ),
        )
        self.fact_rows.append(row)
        if typed:
            self.mark(row, context.TYPED_CAP_REVIEW_EVENT)

    def set_witnesses(self, variant):
        marker = self.markers[-1]
        if variant == "none":
            self.markers.pop()
        elif variant == "legacy-upsert":
            marker["event_type"] = "founder_context_upserted"
        elif variant == "other-owner":
            marker["founder_id"] = UUID(int=988)
        elif variant == "other-entity":
            marker["entity_id"] = str(UUID(int=991))
        elif variant == "previous-version":
            marker["payload"]["version"] -= 1
        elif variant == "two-current-markers":
            self.markers.append(dict(marker))
        else:
            raise AssertionError(variant)

    async def execute(self, query):
        assert self.active_owner is not None and query.is_select
        sql = query.compile(dialect=postgresql.dialect())
        s = str(sql)
        params = list(sql.params.values())
        assert self.active_owner in params and "founder_context.superseded_by IS NULL" in s
        assert "audit_events.founder_id = founder_context.founder_id" in s
        assert (
            "audit_events.entity_id = CAST(founder_context.id AS" in s
            and "audit_events.entity_type =" in s
        )
        assert "LEFT OUTER JOIN audit_events" in s and "founder_context.fact_key IN" in s
        self.count["context_selects"] += 1
        keys = next(v for v in params if isinstance(v, (list, tuple)) and "business_profile" in v)
        if "capital_firewall" not in keys:
            for sensitive in ("founder_context.fact_value", "founder_context.offering_name"):
                assert sensitive not in s
        pairs = []
        for row in self.fact_rows:
            if (
                row.founder_id != self.active_owner
                or row.superseded_by is not None
                or row.fact_key not in keys
            ):
                continue
            event = {
                "business_profile": context.TYPED_PROFILE_REVIEW_EVENT,
                "capital_firewall": context.TYPED_CAP_REVIEW_EVENT,
            }[row.fact_key]
            ms = [
                marker["payload"]
                for marker in self.markers
                if event in params
                and marker["founder_id"] == row.founder_id
                and marker["entity_type"] == "founder_context"
                and marker["entity_id"] == str(row.id)
                and marker["event_type"] == event
            ]
            pairs.extend((row, value) for value in ms or [None])
        return SimpleNamespace(all=lambda: pairs)

    def add(self, obj):
        assert obj.founder_id == self.active_owner
        if isinstance(obj, finance.FinancialScenario):
            self.scenarios.append(obj)
            self.count["appends"] += 1
        else:
            assert isinstance(obj, finance.AuditEvent)
            self.count["audits"] += 1

    async def flush(self):
        self.scenarios[-1].id = uuid4()

    async def get_basis(self):
        return await self.c.get("/v1/context/business-profile/reviewed-basis")

    async def preview(self, body):
        return await self.c.post("/v1/finance/what-if/preview", json=body)

    async def pair(self, body, n, key):
        return await self.c.post(
            "/v1/finance/what-if/compare-quantities",
            json=dict(base=body, base_review_key=key, alternative_quantity=n),
        )

    async def save(self, body, key):
        return await self.c.post("/v1/finance/what-if", json=body, headers={"If-Match": f'"{key}"'})


@pytest.fixture
def adapter(monkeypatch):
    return Adapter(monkeypatch)


STANDARD_INPUTS = {
    "business_category": "food",
    "cancelled_orders": "0",
    "candidate_llm_explanation": "None",
    "credit_sales_unpaid_inr": "0",
    "customer_advances_inr": "0",
    "daily_meals": "10",
    "economic_archetype": "None",
    "entry_mode": "None",
    "fixed_daily_overhead_inr": "0",
    "founder_hours_per_day": "4",
    "hours_per_unit": "0.50",
    "ingredient_cost_per_meal_inr": "70",
    "ingredient_cost_shock_percent": "0",
    "ingredients_already_purchased": "False",
    "language_code": "None",
    "offering_name": "None",
    "owner_draw_inr": "0",
    "proposed_monthly_emi_inr": "0",
    "recoverable_ingredient_value_inr": "0",
    "scenario_name": "Daily Unit Economics What-If",
    "scenario_type": "what_if",
    "selling_price_per_meal_inr": "100",
    "supplier_credit_payable_inr": "0",
    "unit_label": "None",
    "wastage_percent": "0",
}

OWNER = UUID(int=901)
ROW_V23, ROW_V24, CAP = UUID(int=902), UUID(int=903), UUID(int=905)
PROFILE = dict(
    business_category="food",
    economic_archetype="make_to_order",
    unit_label="meal",
    entry_mode="already_running",
    offering_name="Paper plate",
    daily_hours="4.00",
    skills=[],
    equipment=[],
)
BASE = dict(
    business_category="food",
    selling_price_per_meal_inr="100",
    ingredient_cost_per_meal_inr="70",
    daily_meals=10,
    founder_hours_per_day="4",
)
# Collected on approved predecessor 122's unmodified F03 projection; not a fixture-generated token.
STANDARD_DIGEST = "4e7e0bb96187763c2f342738a735b88aec41ba4d2c36acb6eedbb360ec20afbb"


@pytest.mark.asyncio
async def test_same_labels_still_require_new_deliberate_basis(adapter):
    a = adapter
    a.auth_owner = OWNER
    a.set_cap(CAP, 4, "1500.00", typed=True)
    a.set_profile(ROW_V23, 23, PROFILE, typed=True)
    r = await a.get_basis()
    assert r.status_code == 200
    expected = {"profile_id": str(ROW_V23), "version": 23}
    assert r.json() == {
        "business_category": "food",
        "economic_archetype": "make_to_order",
        "unit_label": "meal",
        "profile_basis": expected,
    }
    opted = dict(BASE, expected_profile_basis=expected, unit_label="meal")
    p = await a.preview(opted)
    assert p.status_code == 200 and p.json()["saved"] is False
    key = p.json()["review_key"]
    # Different row ID/version, yet same visible category/archetype/unit. No selector can tell by label.
    a.set_profile(
        ROW_V24,
        24,
        {**PROFILE, "offering_name": "Second paper plate", "daily_hours": "6.00"},
        typed=True,
    )
    for action in (
        lambda: a.preview(opted),
        lambda: a.pair(opted, 5, key),
        lambda: a.save(opted, key),
    ):
        before = a.counts()
        r = await action()
        assert (
            r.status_code == 409 and r.json()["error"]["code"] == "WHAT_IF_CONTEXT_REVIEW_REQUIRED"
        )
        assert a.diff(before, "projection", "appends", "audits", "traces") == (0, 0, 0, 0)
    # The caller actively re-selects the newly displayed version; the old receipt is not transferred.
    current = (await a.get_basis()).json()["profile_basis"]
    assert current == {"profile_id": str(ROW_V24), "version": 24}
    now = {**opted, "expected_profile_basis": current}
    p = await a.preview(now)
    assert p.status_code == 200 and p.json()["unit_label"] == "meal"
    assert p.json()["review_key"] != key
    before = a.counts()
    pair = await a.pair(now, 5, p.json()["review_key"])
    assert pair.status_code == 200 and pair.json()["working_capital_delta_inr"] == "-350.00"
    assert a.diff(before, "context_selects", "projection", "appends", "audits", "traces") == (
        1,
        2,
        0,
        0,
        0,
    )
    assert (await a.save(now, key)).status_code == 409


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "evidence",
    [
        "none",
        "legacy-upsert",
        "other-owner",
        "other-entity",
        "previous-version",
        "two-current-markers",
    ],
)
async def test_marker_not_label_or_id_controls_reviewed_basis(adapter, evidence):
    a = adapter
    a.auth_owner = OWNER
    a.set_cap(CAP, 4, "1500.00", typed=True)
    a.set_profile(ROW_V23, 23, PROFILE, typed=True)
    opted = {
        **BASE,
        "expected_profile_basis": {"profile_id": str(ROW_V23), "version": 23},
        "unit_label": "meal",
    }
    key = (await a.preview(opted)).json()["review_key"]
    a.set_witnesses(evidence)
    assert (await a.get_basis()).status_code != 200
    for action in (
        lambda: a.preview(opted),
        lambda: a.pair(opted, 5, key),
        lambda: a.save(opted, key),
    ):
        before = a.counts()
        r = await action()
        assert r.status_code == 409
        assert a.diff(before, "projection", "appends", "audits", "traces") == (0, 0, 0, 0)


@pytest.mark.asyncio
@pytest.mark.parametrize("explicit_null", [False, True])
async def test_standard_absent_field_does_not_change_established_fingerprint_or_saved_inputs(
    adapter, explicit_null
):
    a = adapter
    a.auth_owner = OWNER
    a.set_cap(CAP, 4, "1500.00", typed=True)
    a.set_profile(ROW_V23, 23, PROFILE, typed=False)  # ordinary scenario, not asserted as reviewed.
    inp = {**BASE, "expected_profile_basis": None} if explicit_null else dict(BASE)
    p = await a.preview(inp)
    assert p.status_code == 200 and p.json()["actual_profit_inr"] == "300.00"
    # Absent and explicit-null expected_profile_basis must produce the same server-keyed HMAC digest.
    p_absent = await a.preview(dict(BASE))
    assert p.json()["review_key"] == p_absent.json()["review_key"]
    assert p.json()["review_key"] != STANDARD_DIGEST  # Server-keyed HMAC, never unkeyed SHA-256
    before = a.counts()
    r = await a.save(inp, p.json()["review_key"])
    assert r.status_code == 200 and a.diff(before, "appends", "audits", "traces") == (1, 1, 1)
    assert a.scenarios[-1].inputs_json == a.standard_predecessor_inputs
    assert "expected_profile_basis" not in a.scenarios[-1].inputs_json


@pytest.mark.asyncio
async def test_missing_and_foreign_current_basis_and_conflicting_overrides(adapter):
    a = adapter
    assert (await a.get_basis()).status_code == 404
    a.set_cap(CAP, 4, "1500.00", typed=True)
    a.set_profile(ROW_V23, 23, {**PROFILE, "unit_label": "pair of items"}, typed=True)
    ref = (await a.get_basis()).json()["profile_basis"]
    # A witnessed non-pack unit remains exact even when the caller opts in without copying a label.
    p = await a.preview({**BASE, "expected_profile_basis": ref})
    assert p.status_code == 200 and p.json()["unit_label"] == "pair of items"
    for changed in (
        {"unit_label": "meal"},
        {"business_category": "tailoring"},
        {"entry_mode": "start_new"},
        {"offering_name": "Other"},
        {"expected_profile_basis": {"profile_id": str(ROW_V24), "version": 23}},
    ):
        before = a.counts()
        assert (
            await a.preview({**BASE, "expected_profile_basis": ref, **changed})
        ).status_code == 409
        assert a.diff(before, "projection", "appends") == (0, 0)
    a.auth_owner = UUID(int=989)
    assert (await a.get_basis()).status_code == 404
    assert (await a.preview({**BASE, "expected_profile_basis": ref})).status_code == 409
