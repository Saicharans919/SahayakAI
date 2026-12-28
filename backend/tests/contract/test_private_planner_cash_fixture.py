"""Real disposable PostgreSQL/cookie, canonical planner mock and pure finance HTTP."""

from __future__ import annotations

import asyncio
import json
import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import insert, select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.v1.founder_planner import get_planner_gateway
from app.core.config import get_settings
from app.core.database import dispose_engine
from app.core.security import hash_phone, hash_secret
from app.main import create_app
from app.models.founder import AuthSession, Consent, Founder
from app.schemas.founder_planner import ROADMAP_PHASE_KEYS
from app.services.cofounder.planner.gateway import PlannerGatewayResult
from app.services.cofounder.planner.store import planner_session_store, synthetic_test_session_store
from tests.fixtures import private_planner_cash as cash_fixture_module
from tests.fixtures.private_planner_cash import (
    PATH,
    PrivateCashFixture,
    PrivateCashGrant,
    approved_cash_body,
    mount_private_cash_fixture,
)
from tests.fixtures.private_planner_voice import OPENING, PrivateRunGate

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_PRIVATE_CASH_DB_TESTS") != "1",
    reason="Explicit fresh synthetic disposable PG required",
)
ORIGIN = "http://127.0.0.1:38471"
PLANNER = "/v1/cofounder/planner"
DB = "sahayak_private_cash_fixture_synthetic"
PORT = 59247
FOLLOWUP = "अभी तक की जानकारी के आधार पर दो अलग कारोबार मॉडल बताइए। बाकी जानकारी को अज्ञात रखें।"
UNKNOWN = "स्थानीय माँग की जाँच बाकी है।"
TASK = "आस-पास के परिवारों से जरूरत पूछें"


class PlannerMock:
    def __init__(self):
        self.calls = 0

    async def generate_plan_turn(
        self, *, system_prompt, user_payload, response_schema, check_authorized
    ):
        check = check_authorized()
        if check is not None:
            await check
        self.calls += 1
        common = dict(
            entry_mode="challenge_idea",
            business_category="retail_vending",
            unknowns=[UNKNOWN],
            fact_updates=[],
        )
        ev = next(
            e["id"]
            for e in user_payload["grounding_packet"]["evidence_catalog"]
            if e["status"] == "unknown"
        )
        if self.calls == 1:
            raw = dict(
                common,
                stage="discover",
                reply="दुकान शुरू करने से पहले जगह समझ लें।",
                interaction_kind="question",
                question={
                    "id": "q-place",
                    "text": "क्या घर की जगह उपलब्ध है?",
                    "target_field": "premises",
                },
            )
        elif self.calls == 2:
            raw = dict(
                common,
                stage="compare",
                reply="दो कारोबार के तरीके देख सकते हैं।",
                interaction_kind="options",
                options=[
                    {
                        "id": "opt-delivery",
                        "title": "घर तक सामान पहुँचाना",
                        "reason": "किराए की जगह अभी तय नहीं है।",
                        "business_model_type": "delivery",
                        "target_customers": "आस-पास के परिवार",
                        "evidence_refs": [ev],
                        "unknowns": [UNKNOWN],
                    },
                    {
                        "id": "opt-counter",
                        "title": "घर के बाहर छोटी दुकान",
                        "reason": "पहले घर की जगह की अनुमति जाँचें।",
                        "business_model_type": "retail",
                        "target_customers": "आस-पास के परिवार",
                        "evidence_refs": [ev],
                        "unknowns": [UNKNOWN],
                    },
                ],
            )
        elif self.calls == 3:
            raw = dict(
                common,
                stage="establish",
                reply="पहले ग्राहकों की जरूरत समझें।",
                interaction_kind="task",
                task={
                    "id": "task-buyers",
                    "title": TASK,
                    "reason": "खरीद से पहले जरूरत जाँचें।",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": [ev],
                    "unknowns": [UNKNOWN],
                },
                roadmap=[
                    {
                        "phase_key": k,
                        "title": "पहले जाँचें",
                        "guidance": "बिना खर्च जानकारी लें।",
                        "basis": "model_hypothesis",
                        "status": "pending",
                        "evidence_refs": [ev],
                        "unknowns": [UNKNOWN],
                    }
                    for k in ROADMAP_PHASE_KEYS
                ],
            )
        else:
            raise AssertionError("No fourth mock turn permitted")
        return PlannerGatewayResult(
            raw_payload=raw,
            requested_model="gemini-3.5-flash-lite",
            actual_model_id="mock-cash-planner",
            finish_reason="STOP",
            execution_mode="mock_injected",
            attempts=1,
            input_tokens=30,
            output_tokens=60,
            latency_ms=1,
        )


class ActualRoutePause:
    """Only test scheduling: receives the real finance response, then pauses it."""

    enabled = False
    calls = 0

    def __init__(self):
        self.entered = asyncio.Event()
        self.release = asyncio.Event()

    def attach(self, app):
        @app.middleware("http")
        async def pause(request, call_next):
            response = await call_next(request)
            if request.url.path == PATH:
                self.calls += 1
                if self.enabled:
                    self.entered.set()
                    await self.release.wait()
            return response


class Context:
    def __init__(
        self, client, fixture, planner, engine, ref, current, headers, owner, gate, pause, app
    ):
        self.client, self.fixture, self.planner, self.engine = client, fixture, planner, engine
        self.ref, self.current, self.headers, self.owner, self.gate, self.pause = (
            ref,
            current,
            headers,
            owner,
            gate,
            pause,
        )
        self.app = app

    async def get_detail(self):
        response = await self.client.get(
            PLANNER + "/cases/" + self.ref["case_id"], headers=self.headers
        )
        assert response.status_code == 200
        return response.json()

    async def cash(self, *, headers=None, body=None, raw=None):
        return await self.client.post(
            PATH,
            headers=self.headers if headers is None else headers,
            **(
                {"content": raw}
                if raw is not None
                else {"json": approved_cash_body() if body is None else body}
            ),
        )

    async def db_counts(self):
        async with self.engine.connect() as c:
            native = (
                await c.execute(
                    text(
                        "SELECT count(*) FROM audit_events WHERE founder_id=:owner "
                        "AND event_type='founder_planner_provider_attempt'"
                    ),
                    {"owner": self.owner},
                )
            ).scalar_one()
            business = (
                await c.execute(
                    text(
                        "SELECT (SELECT count(*) FROM venture_cases) + (SELECT count(*) FROM venture_case_revisions) "
                        "+ (SELECT count(*) FROM financial_scenarios) + (SELECT count(*) FROM transactions) "
                        "+ (SELECT count(*) FROM orders) + (SELECT count(*) FROM order_ledger_events) "
                        "+ (SELECT count(*) FROM venture_written_quotes) + (SELECT count(*) FROM inventory_stock)"
                    )
                )
            ).scalar_one()
        return native, business


@pytest.fixture
async def ctx(monkeypatch, tmp_path):
    for k, v in {
        "APP_ENV": "test",
        "REQUIRE_COOKIE_SESSION_AUTH": "true",
        "REQUIRE_EXPLICIT_AUDIENCE_GATE": "true",
        "EMERGENCY_STOP_WRITES": "true",
        "EMERGENCY_STOP_EGRESS": "false",
        "FOUNDER_PLANNER_ENABLED": "true",
        "FOUNDER_PLANNER_LIVE_MODEL_ENABLED": "false",
        "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA": "false",
        "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE": "3",
        "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR": "3",
        "CORS_ORIGINS": ORIGIN,
        "REVOCATION_BARRIER_REQUIRED": "false",
        "REVOCATION_BARRIER_PATH": "",
        "GEMINI_API_KEY": "",
        "OPENAI_API_KEY": "",
        "SARVAM_API_KEY": "",
    }.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    gate = PrivateRunGate()
    fixture = PrivateCashFixture(
        origin=ORIGIN, db_name=DB, db_port=PORT, journal_dir=tmp_path, gate=gate
    )
    cfg = get_settings()
    engine = create_async_engine(cfg.database_admin_url)
    owner = uuid4()
    phone = f"000{owner.int % 10_000_000:07d}"
    password = "synthetic-fixture-password-123"
    now = datetime.now(UTC)
    async with engine.begin() as c:
        assert (await c.execute(text("SELECT current_database(), current_user"))).one() == (
            DB,
            "postgres",
        )
        assert (
            await c.execute(text("SELECT version_num FROM alembic_version"))
        ).scalar_one() == "0006_written_quotes_and_barriers"
        await c.execute(
            insert(Founder).values(
                id=owner,
                phone_hash=hash_phone(phone),
                display_name="Offline Synthetic Owner",
                preferred_language="hi",
                password_hash=hash_secret(password),
                pin_failed_attempts=0,
                inactivity_timeout_sec=300,
                practice_mode_enabled=False,
                permission_epoch=1,
                created_at=now,
            )
        )
        for purpose in ("adult_audience_attested", "founder_planner_egress"):
            await c.execute(
                insert(Consent).values(
                    id=uuid4(),
                    founder_id=owner,
                    purpose=purpose,
                    policy_version="private-synthetic-only-v1",
                    status="granted",
                    granted_at=now,
                    created_at=now,
                )
            )
    runtime = create_async_engine(cfg.database_url)
    try:
        async with runtime.connect() as c:
            assert (await c.execute(text("SELECT current_database(), current_user"))).one() == (
                DB,
                "sahayak_app",
            )
            assert (
                await c.execute(
                    text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname=current_user")
                )
            ).one() == (False, False)
    finally:
        await runtime.dispose()
    planner_session_store.clear()
    synthetic_test_session_store.clear()
    planner, pause = PlannerMock(), ActualRoutePause()
    app = create_app()
    app.dependency_overrides[get_planner_gateway] = lambda: planner
    pause.attach(app)
    mount_private_cash_fixture(app, fixture)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 38502)),
        base_url=ORIGIN,
        timeout=15,
    ) as client:
        try:
            login = await client.post("/v1/auth/login", json={"phone": phone, "password": password})
            assert login.status_code == 200
            csrf = login.json()["csrf_token"]
            assert csrf and client.cookies.get("sahayak_csrf") == csrf
            headers = {"X-Sahayak-Audience": "adult", "X-CSRF-Token": csrf, "Origin": ORIGIN}
            async with engine.connect() as c:
                sid = (
                    await c.execute(select(AuthSession.id).where(AuthSession.founder_id == owner))
                ).scalar_one()
            opened = await client.post(
                PLANNER + "/synthetic-session",
                headers=headers,
                json={"scenario_id": "kirana_hi_hinglish", "ttl_seconds": 900, "max_attempts": 3},
            )
            assert opened.status_code == 201
            run = opened.json()["synthetic_session"]["synthetic_session_id"]
            headers["X-Sahayak-Synthetic-Session-Id"] = run
            ref = None
            for action in (
                {"kind": "start", "text": OPENING},
                {"kind": "answer", "question_id": "q-place", "text": FOLLOWUP},
                {"kind": "consider", "hypothesis_id": "opt-delivery"},
            ):
                result = await client.post(
                    PLANNER + "/turn",
                    headers=headers,
                    json={
                        "version": "founder-planner-ui-v1",
                        "locale": "hi",
                        "case_ref": ref,
                        "action": action,
                    },
                )
                assert result.status_code == 200, result.text
                current = result.json()
                ref = current["case_ref"]
            status = await client.get(
                PLANNER + "/synthetic-session-status",
                headers=headers,
                params={"case_id": ref["case_id"]},
            )
            assert status.status_code == 200
            assert status.json()["synthetic_session"]["status"] == "budget_exhausted", status.text
            detail = await client.get(PLANNER + "/cases/" + ref["case_id"], headers=headers)
            assert detail.status_code == 200 and detail.json()["latest_turn"] == current
            assert len(detail.json()["establishment_roadmap"]["phases"]) == 12
            st = synthetic_test_session_store.get(owner, f"cookie:{sid}", 1)
            assert st is not None
            grant = PrivateCashGrant(
                owner,
                f"cookie:{sid}",
                1,
                run,
                (ref["case_id"], ref["snapshot_id"], ref["revision"], ref["as_of"]),
                current["turn_id"],
                st.expires_at,
            )
            headers.update(
                {
                    "Content-Type": "application/json",
                    "X-Sahayak-Cash-Case-Id": ref["case_id"],
                    "X-Sahayak-Cash-Snapshot-Id": ref["snapshot_id"],
                    "X-Sahayak-Cash-Revision": str(ref["revision"]),
                    "X-Sahayak-Cash-As-Of": ref["as_of"],
                    "X-Sahayak-Cash-Turn-Id": current["turn_id"],
                    "X-Sahayak-Cash-Confirmed": "true",
                }
            )
            # Explicit UI confirmation can't manufacture a server-side grant.
            denied = await client.post(PATH, headers=headers, json=approved_cash_body())
            assert denied.status_code == 403 and pause.calls == 0
            fixture.install_grant(grant)
            yield Context(
                client, fixture, planner, engine, ref, current, headers, owner, gate, pause, app
            )
        finally:
            pause.release.set()
            await dispose_engine()
            planner_session_store.clear()
            synthetic_test_session_store.clear()
            await engine.dispose()
            get_settings.cache_clear()


@pytest.mark.asyncio
async def test_reviewed_exact_cash_preview_real_endpoint_no_write_or_extra_model(ctx, monkeypatch):
    before = await ctx.get_detail()
    assert await ctx.db_counts() == (3, 0)
    # Wrong/missing scope (including explicit review) and unapproved amounts fail
    # before route invocation/reservation.
    for k, value in (
        ("X-Sahayak-Cash-Confirmed", "false"),
        ("X-CSRF-Token", "wrong"),
        ("X-Sahayak-Synthetic-Session-Id", "synth-0000000000000000"),
        ("X-Sahayak-Cash-Revision", "2"),
        ("X-Sahayak-Cash-As-Of", "2000-01-01"),
        ("X-Sahayak-Cash-Turn-Id", "wrong"),
        ("X-Sahayak-Cash-Snapshot-Id", "wrong"),
        ("X-Sahayak-Cash-Case-Id", "wrong"),
        ("X-Sahayak-Audience", "child"),
        ("Origin", "http://127.0.0.1:12345"),
    ):
        assert (await ctx.cash(headers={**ctx.headers, k: value})).status_code >= 400
    wrong = approved_cash_body()
    wrong["dated_cash"]["events"].append(
        {
            "day_index": 4,
            "label": "Expected receipt",
            "kind": "inflow",
            "amount_paise": 90_000,
            "sequence": 2,
        }
    )
    assert (await ctx.cash(body=wrong)).status_code == 422
    wrong = approved_cash_body()
    wrong["dated_cash"]["opening_cash_paise"] = 200_001
    assert (await ctx.cash(body=wrong)).status_code == 422
    wrong = approved_cash_body()
    wrong["dated_cash"]["events"][0]["sequence"] = False
    assert (await ctx.cash(body=wrong)).status_code == 422
    duplicate_raw = json.dumps(approved_cash_body(), ensure_ascii=True).replace(
        '"opening_cash_paise": 200000', '"opening_cash_paise": 1, "opening_cash_paise": 200000'
    )
    assert (await ctx.cash(raw=duplicate_raw)).status_code == 422
    claim = ctx.gate.acquire("planner")
    try:
        assert (await ctx.cash()).status_code == 409
    finally:
        ctx.gate.release(claim)

    # The real clock is used normally. Advancing only the fixture authority
    # clock past the actual lease expiry must hold, even with exact headers.
    class ExpiredClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return ctx.fixture._grant.expires_at + timedelta(seconds=1)

    with monkeypatch.context() as m:
        m.setattr(cash_fixture_module, "datetime", ExpiredClock)
        assert (await ctx.cash()).status_code == 409
    with monkeypatch.context() as m:
        m.setattr(
            cash_fixture_module,
            "trusted_ist_today",
            lambda: datetime.fromisoformat(ctx.ref["as_of"]).date() + timedelta(days=1),
        )
        assert (await ctx.cash()).status_code == 409
    assert ctx.pause.calls == 0 and not list(ctx.fixture.journal_dir.iterdir())
    result = await ctx.cash()
    assert result.status_code == 200, result.text
    assert result.headers["cache-control"] == "no-store"
    body = result.json()
    assert body["saved"] is False
    d = body["dated_cash"]
    assert d["opening_cash_paise"] == 200_000
    assert (
        d["first_shortfall_day"],
        d["first_shortfall_paise"],
        d["peak_shortfall_paise"],
        d["ending_balance_paise"],
    ) == (2, 50_000, 50_000, -50_000)
    assert [s["balance_after_paise"] for s in d["steps"]] == [20_000, -50_000]
    assert [s["label"] for s in d["steps"]] == [
        e["label"] for e in approved_cash_body()["dated_cash"]["events"]
    ]
    assert ctx.pause.calls == 1 and len(list(ctx.fixture.journal_dir.glob("*.reserve"))) == 1
    assert await ctx.get_detail() == before
    assert (await ctx.cash()).status_code == 403 and ctx.pause.calls == 1
    assert ctx.planner.calls == 3 and await ctx.db_counts() == (3, 0)


@pytest.mark.asyncio
async def test_revoke_lease_during_real_route_withholds_result(ctx):
    ctx.pause.enabled = True
    task = asyncio.create_task(ctx.cash())
    try:
        await asyncio.wait_for(ctx.pause.entered.wait(), 10)
        assert ctx.gate.active_purpose == "cash_preview"
        closed = await ctx.client.delete(PLANNER + "/synthetic-session", headers=ctx.headers)
        assert closed.status_code == 200
    finally:
        ctx.pause.release.set()
    held = await task
    assert held.status_code >= 400 and "dated_cash" not in held.json()
    assert ctx.gate.active_purpose is None and ctx.pause.calls == 1
    assert len(list(ctx.fixture.journal_dir.glob("*.reserve"))) == 1
    assert (await ctx.cash()).status_code == 403 and ctx.planner.calls == 3
    assert await ctx.db_counts() == (3, 0)


@pytest.mark.asyncio
async def test_cookie_session_logout_or_wrong_owner_holds_before_route(ctx):
    # An independent real B login, with its own valid CSRF and adult grant,
    # cannot use A's exact scope. Missing-cookie request also fails.
    other = uuid4()
    phone = f"001{other.int % 10_000_000:07d}"
    password = "synthetic-other-password-123"
    now = datetime.now(UTC)
    async with ctx.engine.begin() as c:
        await c.execute(
            insert(Founder).values(
                id=other,
                phone_hash=hash_phone(phone),
                display_name="Offline Synthetic Other",
                preferred_language="hi",
                password_hash=hash_secret(password),
                pin_failed_attempts=0,
                inactivity_timeout_sec=300,
                practice_mode_enabled=False,
                permission_epoch=1,
                created_at=now,
            )
        )
        for purpose in ("adult_audience_attested", "founder_planner_egress"):
            await c.execute(
                insert(Consent).values(
                    id=uuid4(),
                    founder_id=other,
                    purpose=purpose,
                    policy_version="private-synthetic-only-v1",
                    status="granted",
                    granted_at=now,
                    created_at=now,
                )
            )
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=ctx.app, client=("127.0.0.1", 38503)),
        base_url=ORIGIN,
        timeout=15,
    ) as other_client:
        held = await other_client.post(PATH, headers=ctx.headers, json=approved_cash_body())
        assert held.status_code >= 400 and ctx.pause.calls == 0
        login = await other_client.post(
            "/v1/auth/login", json={"phone": phone, "password": password}
        )
        assert login.status_code == 200
        held = await other_client.post(
            PATH,
            headers={**ctx.headers, "X-CSRF-Token": login.json()["csrf_token"]},
            json=approved_cash_body(),
        )
        assert held.status_code >= 400 and ctx.pause.calls == 0
    closed = await ctx.client.delete(PLANNER + "/synthetic-session", headers=ctx.headers)
    assert closed.status_code == 200
    held = await ctx.cash()
    assert held.status_code >= 400 and ctx.pause.calls == 0
    assert not list(ctx.fixture.journal_dir.iterdir()) and await ctx.db_counts() == (3, 0)
