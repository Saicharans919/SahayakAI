"""No-network tests of approval behavior against real SQLAlchemy mappings."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import Insert
from sqlalchemy.sql import Select
from starlette.requests import Request

from app.api.v1 import cofounder as api
from app.core.exceptions import SahayakError
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario, Transaction
from app.models.founder import Consent, FounderContext
from app.schemas.domain import CoFounderApplyRequest
from app.services.compiler.binding import BoundPreviewPayload, compute_preview_hash

OWNER = UUID(int=912)
OTHER = UUID(int=913)


def adult_request():
    return Request({"type": "http", "headers": [(b"x-sahayak-audience", b"adult")]})


class Result:
    def __init__(self, row):
        self._row = row

    def scalar_one(self):
        return self._row

    def scalar_one_or_none(self):
        return self._row


class OwnedFakeLedger:
    def __init__(self):
        self.owner = None
        self.transactions = {}
        self.scenarios = {}
        self.audit = []
        self.consent = None
        self.race = None

    @asynccontextmanager
    async def transaction(self, owner):
        assert owner in (OWNER, OTHER)
        self.owner = owner
        try:
            yield self
        finally:
            self.owner = None

    async def execute(self, statement, _params=None):
        built = statement.compile(dialect=postgresql.dialect())
        if isinstance(statement, Insert):
            entity = statement.entity_description["entity"]
            values = {k: v for k, v in built.params.items() if k in entity.__table__.columns.keys()}
            values["id"] = values.get("id") or uuid4()
            assert values.pop("created_at", None) is None
            # Using actual declarative constructor catches non-mapped ORM columns.
            row = entity(**values)
            assert row.founder_id == self.owner
            if isinstance(row, Transaction):
                assert (
                    "ON CONFLICT ON CONSTRAINT uq_transactions_founder_operation DO NOTHING"
                    in str(built)
                )
                key = (row.founder_id, row.operation_id)
                if self.race is not None:
                    self.transactions[key] = self.race
                    self.race = None
                if key in self.transactions:
                    return Result(None)
                self.transactions[key] = row
            else:
                assert "ON CONFLICT (id) DO NOTHING" in str(built)
                if row.id in self.scenarios:
                    return Result(None)
                self.scenarios[row.id] = row
            return Result(row)
        if not isinstance(statement, Select):
            sql_text = str(statement)
            if "SHOW transaction_isolation" in sql_text:
                return Result("read committed")
            if "pg_advisory_xact_lock" in sql_text:
                return Result(None)
        assert isinstance(statement, Select)
        model = statement.column_descriptions[0]["entity"]
        assert self.owner in built.params.values(), str(built)
        if model is Transaction:
            op = built.params["operation_id_1"]
            return Result(self.transactions.get((self.owner, op)))
        if model is AuditEvent:
            return Result(
                next(
                    (
                        r
                        for r in self.audit
                        if r.founder_id == self.owner
                        and r.operation_id == built.params["operation_id_1"]
                    ),
                    None,
                )
            )
        if model is FinancialScenario:
            row = self.scenarios.get(built.params["id_1"])
            return Result(row if row and row.founder_id == self.owner else None)
        if model is FounderContext:
            return Result(None)
        if model is Consent:
            assert "voice_transcription" in built.params.values()
            return Result(self.consent)
        raise AssertionError(model)

    def add(self, obj):
        assert isinstance(obj, AuditEvent)
        assert obj.founder_id == self.owner
        self.audit.append(obj)


@pytest.fixture
def ledger(monkeypatch):
    fake = OwnedFakeLedger()

    async def founder(_, owner):
        assert owner == fake.owner

    async def warning(_, *, founder_id, action_type, amount_inr):
        assert founder_id == fake.owner
        return (
            action_type == "expense",
            Decimal("12") if action_type == "expense" else Decimal(0),
            None,
            None,
            None,
        )

    monkeypatch.setattr(api, "founder_rls_transaction", fake.transaction)
    monkeypatch.setattr(api, "ensure_founder_exists_in_tx", founder)
    monkeypatch.setattr(api, "_evaluate_reserve_warning", warning)
    return fake


def money(owner=OWNER, action="sale", amount="120", op="fixture-sale-01", expiry=None):
    bound = BoundPreviewPayload(
        founder_id=owner,
        action_id="draft-1",
        action_type=action,
        amount_inr=Decimal(amount),
        items=[{"item": "tiffin"}],
        expires_at=expiry or datetime.now(UTC) + timedelta(minutes=10),
    )
    return CoFounderApplyRequest(
        apply_type="money_entry",
        language_code="en",
        money_entry={
            "action_id": "draft-1",
            "operation_id": op,
            "action_type": action,
            "amount_inr": amount,
            "item": "tiffin",
            "expires_at": bound.expires_at,
            "preview_hash": compute_preview_hash(bound),
        },
    )


@pytest.mark.parametrize("action", ["sale", "expense", "advance", "owner_draw", "udhaar_sale"])
async def test_mapped_transaction_and_canonical_receipt_include_only_approved_scope(ledger, action):
    body = money(action=action, amount="125.75")
    saved = await api.apply_cofounder_proposal(body, OWNER, request=adult_request())
    repeated = await api.apply_cofounder_proposal(body, OWNER, request=adult_request())
    assert saved.transaction_id == repeated.transaction_id
    assert saved.persisted_remotely and repeated.persisted_remotely
    assert saved.money_receipt == repeated.money_receipt
    assert saved.money_receipt.model_dump() == {
        "operation_id": "fixture-sale-01",
        "action_type": action,
        "amount_inr": Decimal("125.75"),
    }
    row = ledger.transactions[(OWNER, "fixture-sale-01")]
    assert (
        isinstance(row, Transaction) and row.txn_type == action and row.amount == Decimal("125.75")
    )
    assert row.is_udhaar == (action == "udhaar_sale")
    assert row.currency == "INR" and row.committed_status == "committed"
    assert len(ledger.audit) == 1 and len(ledger.transactions) == 1
    assert (
        repeated.capital_reserve_warning == saved.capital_reserve_warning == (action == "expense")
    )


async def test_stale_retry_can_read_only_exact_already_approved_revision(ledger, monkeypatch):
    body = money()
    committed = await api.apply_cofounder_proposal(body, OWNER, request=adult_request())
    real = api.verify_preview_binding
    future = body.money_entry.expires_at + timedelta(minutes=1)

    def verification(bound, digest, *, now):
        return real(bound, digest, now=future)

    monkeypatch.setattr(api, "verify_preview_binding", verification)
    assert (
        await api.apply_cofounder_proposal(body, OWNER, request=adult_request())
    ).transaction_id == committed.transaction_id
    with pytest.raises(SahayakError) as rejected:
        await api.apply_cofounder_proposal(money(op="fixture-sale-02"), OWNER, request=adult_request())
    assert rejected.value.status_code == 409
    with pytest.raises(SahayakError) as conflict:
        await api.apply_cofounder_proposal(money(amount="200"), OWNER, request=adult_request())
    assert conflict.value.code == "OPERATION_CONFLICT"
    assert len(ledger.audit) == len(ledger.transactions) == 1


async def test_owner_scoped_operation_conflict_and_racing_existing_receipt(ledger):
    ledger.race = Transaction(
        id=uuid4(),
        founder_id=OWNER,
        operation_id="fixture-sale-01",
        txn_type="sale",
        amount=Decimal(120),
        currency="INR",
        committed_status="committed",
        is_udhaar=False,
    )
    prior = ledger.race.id
    assert (await api.apply_cofounder_proposal(money(), OWNER, request=adult_request())).transaction_id == prior
    with pytest.raises(SahayakError) as conflict:
        await api.apply_cofounder_proposal(money(action="expense"), OWNER, request=adult_request())
    assert conflict.value.status_code == 409
    second = await api.apply_cofounder_proposal(money(owner=OTHER), OTHER, request=adult_request())
    assert (
        second.transaction_id != prior and len(ledger.transactions) == 2 and len(ledger.audit) == 1
    )


def profit(op="proposal-1-approval-1", price="50.00", omit=()):
    plan = {
        "operation_id": op,
        "selling_price_per_unit_inr": price,
        "unit_cost_inr": "35",
        "units_per_day": 20,
        "founder_hours_per_day": "4",
        "fixed_daily_overhead_inr": "0",
        "wastage_percent": "0",
    }
    return CoFounderApplyRequest(
        apply_type="profit_plan",
        language_code="en",
        profit_plan={key: value for key, value in plan.items() if key not in omit},
    )


@pytest.mark.parametrize("omit", [
    ("founder_hours_per_day",),
    ("fixed_daily_overhead_inr",),
    ("wastage_percent",),
    ("founder_hours_per_day", "fixed_daily_overhead_inr", "wastage_percent"),
])
async def test_actual_profit_requires_explicit_review_before_transaction(ledger, monkeypatch, omit):
    @asynccontextmanager
    async def unexpected_transaction(_):
        pytest.fail("Unreviewed profit plan must not open a write transaction")
        yield  # pragma: no cover

    monkeypatch.setattr(api, "founder_rls_transaction", unexpected_transaction)
    with pytest.raises(SahayakError) as rejected:
        await api.apply_cofounder_proposal(profit(omit=omit), OWNER, request=adult_request())
    assert rejected.value.status_code == 422
    assert rejected.value.code == "PROFIT_REVIEW_REQUIRED"
    assert not ledger.scenarios and not ledger.audit


async def test_profit_operation_replays_exact_semantics_and_preserves_distinct_approvals(ledger):
    first = await api.apply_cofounder_proposal(profit(), OWNER, request=adult_request())
    exact = await api.apply_cofounder_proposal(profit(price="50"), OWNER, request=adult_request())
    assert (
        exact.scenario_id == first.scenario_id
        and exact.actual_profit_inr == first.actual_profit_inr
    )
    with pytest.raises(SahayakError) as conflict:
        await api.apply_cofounder_proposal(profit(price="52"), OWNER, request=adult_request())
    assert conflict.value.status_code == 409
    second = await api.apply_cofounder_proposal(profit(op="proposal-1-approval-2"), OWNER, request=adult_request())
    other = await api.apply_cofounder_proposal(profit(), OTHER, request=adult_request())
    assert len({first.scenario_id, second.scenario_id, other.scenario_id}) == 3
    assert len(ledger.scenarios) == 3 and len(ledger.audit) == 3


@pytest.mark.parametrize("consent", [None, "withdrawn", "deletion_requested"])
async def test_voice_stream_requires_signed_in_explicit_consent(
    api_client, monkeypatch, ledger, consent
):
    async def owner():
        return OWNER

    ledger.consent = consent
    app = api_client._transport.app
    app.dependency_overrides[api.get_optional_founder_id] = owner

    def fail(*_, **__):
        pytest.fail("Speech provider must not be used without a consent record")

    monkeypatch.setattr(api, "get_speech_adapter", fail)
    try:
        r = await api_client.post(
            "/v1/cofounder/voice-stream",
            files={"file": ("synthetic.wav", b"synthetic sample", "audio/wav")},
            data={"language_code": "en"},
        )
        assert r.status_code == 403 and "Allow voice transcription" in r.text
    finally:
        app.dependency_overrides.pop(api.get_optional_founder_id, None)


async def test_422_payload_sentinel_not_reflected_or_in_location(api_client):
    sentinel = "synthetic-private-field-no-real-data"
    r = await api_client.post(
        "/v1/cofounder/stream",
        json={
            "message": "A sample request",
            "language_code": {"bad": sentinel},
            sentinel: "unexpected",
        },
    )
    assert r.status_code == 422
    assert sentinel not in r.text and "input" not in r.text and "ctx" not in r.text
    assert r.json()["detail"] and all(error["loc"] == ["body"] for error in r.json()["detail"])

@pytest.mark.asyncio
async def test_registered_legacy_apply_holds_all_actual_writes_before_transactions(api_client, monkeypatch, ledger):
    async def owner():
        return OWNER

    app = api_client._transport.app
    app.dependency_overrides[api.get_optional_founder_id] = owner
    old_setup = CoFounderApplyRequest(
        apply_type="business_setup", language_code="en",
        business_setup={"offering_name": "Test business", "total_savings_inr": "5000",
                        "household_reserve_inr": "3000"},
    )
    cases = (old_setup, profit(), money())
    @asynccontextmanager
    async def fail_transaction(_):
        pytest.fail("Actual write opened a transaction without adult/stop authority")
        yield  # pragma: no cover

    try:
        with monkeypatch.context() as mp:
            mp.setattr(api, "founder_rls_transaction", fail_transaction)
            mp.setattr(api.get_settings(), "emergency_stop_writes", False)
            for payload in cases:
                for audience in ("child", "unknown", ""):
                    res = await api_client.post("/v1/cofounder/apply",
                        headers={"X-Sahayak-Audience": audience}, json=payload.model_dump(mode="json"))
                    assert res.status_code == 403
                mp.setattr(api.get_settings(), "emergency_stop_writes", True)
                res = await api_client.post("/v1/cofounder/apply",
                    headers={"X-Sahayak-Audience": "adult"}, json=payload.model_dump(mode="json"))
                assert res.status_code == 503
                mp.setattr(api.get_settings(), "emergency_stop_writes", False)
            assert not ledger.transactions and not ledger.scenarios and not ledger.audit
        res = await api_client.post("/v1/cofounder/apply", headers={"X-Sahayak-Audience": "adult"},
            json=money().model_dump(mode="json"))
        assert res.status_code == 200 and res.json()["persisted_remotely"] is True
        assert len(ledger.transactions) == 1
    finally:
        app.dependency_overrides.pop(api.get_optional_founder_id, None)
