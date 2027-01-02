"""Explicit, disposable CI-only actual HTTP/App planner proof.

No external model, production import/mount, reusable database, or real account.
Only the canonical planner gateway is injected; auth, RLS, attempt reservations,
review-save and owner reads are the ordinary app routes.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import secrets
import signal
import socket
import tempfile
from contextlib import suppress
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[3]
FRONTEND = ROOT / "frontend"
DIST = FRONTEND / "node_modules/.planner-proof/normal-owner-planner-contract/dist"
DATABASE = "sahayakai_normal_owner_ci"
DB_PORT = 55432
OWNER_A = uuid4()
OWNER_B = uuid4()
OWNERS = (OWNER_A, OWNER_B)
START = "I want to open a cloud kitchen at home in Markapur and sell lunch boxes on Zomato. I have Rs 5000, keep Rs 3000 for my home, use at most Rs 2000 for business. I do not want a loan."
ANSWER = "I have a stove and pots at home. I can cook for three hours a day. I have not checked Zomato pickup or food permissions yet."
OPTION_FOLLOWUP = "I cannot rent a kitchen or borrow money. Can I first ask nearby shop workers what lunch they buy?"
TASK_FOLLOWUP = "నేను అప్పు తీసుకోను. ముందుగా ఐదుగురిని భోజనం గురించి అడుగుతాను. డబ్బు ఖర్చు చేయను."
RESUMED_FOLLOWUP = "I asked five people, two liked the idea but nobody has ordered. Keep my Rs 2000 limit and do not borrow. What should I do next?"
LABEL = "Markapur home lunch kitchen"
ACTIONS = (
    ("en", {"kind": "start", "text": START}),
    ("en", {"kind": "answer", "question_id": "q-premises", "text": ANSWER}),
    ("en", {"kind": "message", "text": OPTION_FOLLOWUP}),
    ("en", {"kind": "consider", "hypothesis_id": "opt-home-revised"}),
    ("te", {"kind": "message", "text": TASK_FOLLOWUP}),
    ("en", {"kind": "review_task", "task_id": "recheck-6"}),
    ("en", {"kind": "message", "text": RESUMED_FOLLOWUP}),
)
BUSINESS_TABLES = (
    "venture_cases", "venture_case_revisions", "financial_scenarios", "transactions",
    "orders", "venture_written_quotes", "venture_case_links", "order_ledger_events",
)
_ATTEMPT = "founder_planner_provider_attempt"
_SAVE = "founder_planner_reviewed_save"
_stage = "validation"


def _assert_disposable_target() -> None:
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("SAHAYAK_RUN_NORMAL_OWNER_CONTRACT") != "1" or not os.environ.get("GITHUB_REF_NAME", "").startswith("v3/jan2-normal-owner-contract-"):
        raise RuntimeError("Explicit disposable GitHub CI proof required")
    for key, role in (("DATABASE_URL", "sahayak_app"), ("DATABASE_ADMIN_URL", "postgres")):
        url = make_url(os.environ[key])
        if (
            url.drivername != "postgresql+asyncpg" or url.username != role or url.host != "127.0.0.1"
            or url.port != DB_PORT or url.database != DATABASE or url.query
        ):
            raise RuntimeError("Unexpected disposable database target")


def mock_responses() -> list[dict[str, Any]]:
    from tests.contract.test_founder_planner import _full_roadmap

    common = {"entry_mode": "challenge_idea", "business_category": "food"}
    unknown = ["Demand, permissions, platform service, fees and payout terms not yet checked"]
    q = {**common, "stage": "discover", "reply": "First check your existing space.",
         "interaction_kind": "question",
         "question": {"id": "q-premises", "text": "Where could you safely cook?", "target_field": "premises"},
         "unknowns": unknown, "fact_updates": []}
    options = {**common, "stage": "compare", "reply": "Ask local buyers before spending.",
               "interaction_kind": "options", "options": [
                   {"id":"opt-home-preorders","title":"Home pre-orders","business_model_type":"make_sell",
                    "reason":"Check customer interest and permissions first.","target_customers":"Nearby shop workers",
                    "evidence_refs":["f-authored_utterance"],"unknowns":unknown},
                   {"id":"opt-ask-lunch","title":"Ask about workplace lunch","business_model_type":"make_sell",
                    "reason":"Find out what buyers currently buy before committing.","target_customers":"Nearby households",
                    "evidence_refs":["f-authored_utterance"],"unknowns":unknown}
               ], "unknowns":unknown,"fact_updates":[{
                   "field":"available_capital","action":"set","value":"Rs 2000",
                   "is_unknown":False,"paise_value":200000}]}
    follow = {**options, "fact_updates":[], "options":[{**options["options"][0], "id":"opt-home-revised"},{**options["options"][1], "id":"opt-lunch-revised"}]}

    def roadmap(locale: str):
        phases = _full_roadmap(locale)
        if locale == "te":
            for phase, title, guidance in zip(phases,
                ("కొనుగోలుదారులు","అవసరం","పని చేసే చోటు","పరికరాలు","సరుకు","డబ్బు","ధర","నిధులు","నియమాలు","అమ్మకం","మొదటి ప్రయత్నం","తదుపరి పని"),
                ("స్థానిక కొనుగోలుదారులను గుర్తించండి.","కొనుగోలుదారులతో మాట్లాడండి.","స్థలం గురించి అనుమతి తెలుసుకోండి.","ఉన్న పరికరాలను చూడండి.","కొనే ముందు ధర తెలుసుకోండి.","ఇంటి డబ్బు వేరు ఉంచండి.","ఖర్చు లెక్క చూసి ధర నిర్ణయించండి.","అప్పు తీసుకోకండి.","అధికారిక నియమాలు తెలుసుకోండి.","ముందు ఆసక్తి తెలుసుకోండి.","చిన్న ప్రయత్నం చేయండి.","డబ్బు ఖర్చు లేకుండా మాట్లాడండి."),
                strict=True):
                phase.update(title=title,guidance=guidance,unknowns=["అవసరం ఇంకా తెలియదు"])
        return phases

    def task(locale: str, task_id: str = "task-buyers", next_step: bool = False):
        te = locale == "te"
        return {**common,"stage":"establish","reply":"ముందు ఖర్చు లేకుండా అడగండి." if te else "Check interest before spending.",
                "interaction_kind":"task","task":{
                    "id":task_id,"title":"ఐదుగురిని భోజనం గురించి అడగండి" if te else ("Ask what the two interested buyers would need" if next_step else "Ask five nearby workers about lunch"),
                    "reason":"అవసరాన్ని తెలుసుకోండి." if te else "Interest is not a confirmed paid order.",
                    "status":"ready_to_review","requires_upfront_spend":False,"evidence_refs":["f-authored_utterance"],
                    "unknowns":["డిమాండ్ ఇంకా తెలియదు"] if te else unknown},
                "unknowns":["డిమాండ్ ఇంకా తెలియదు"] if te else unknown,"fact_updates":[],"roadmap":roadmap(locale)}
    return [q, options, follow, task("en"), task("te"), task("en", "task-review-buyers"), task("en", "task-next-buyers", True)]


def make_gateway():
    from tests.contract.test_founder_planner import _FakePlannerGateway

    class ExactMock(_FakePlannerGateway):
        async def generate_plan_turn(self, **kwargs):
            packet = kwargs["user_payload"]
            index = len(self.calls)
            if index >= len(ACTIONS) or packet["locale"] != ACTIONS[index][0] or packet["action"] != ACTIONS[index][1]:
                raise AssertionError("Unexpected mock planner action")
            if index == 5:
                assert packet["case_revision"] == 6 and packet["just_reviewed_task_id"] == "recheck-6"
            if index in (5, 6):
                confirmed = {f["field"]: f for f in packet["confirmed_founder_statements"]
                             if f["status"] == "current" and f["provenance"] == "founder_confirmed_edit"}
                assert confirmed["available_capital"]["paise_value"] == 500000
                assert confirmed["household_reserve"]["paise_value"] == 300000
                assert confirmed["cash_pool"]["value"] == "includes_household"
                assert confirmed["cash_pool"]["paise_value"] is None
                constraints = packet["founder_context_summary"]["cash_constraints"]
                assert constraints["refusal_detected_no_loan"] is True
                assert constraints["financing_requested"] is False
                assert constraints["spendable_cash_unknown"] is True
                assert constraints["available_business_cash_paise"] is None
                checks = [x for x in packet["grounding_packet"]["checked_calculations"] if x["engine_source"] == "blueprint_cash"]
                assert len(checks) == 1 and checks[0]["available_business_cash_paise"] == 200000
                assert "remaining_commitments" in checks[0]["missing_facts"]
                assert checks[0]["zero_capital_mode"] is False and checks[0]["has_cash_shortfall"] is False
            return await super().generate_plan_turn(**kwargs)

    return ExactMock(mock_responses())


def _block_external_socket_io(db_port: int = DB_PORT) -> None:
    """The fixture process may connect only to its local PG/listener."""
    connect, connect_ex, getaddrinfo, sendto = (
        socket.socket.connect, socket.socket.connect_ex, socket.getaddrinfo, socket.socket.sendto
    )

    def allowed(address):
        if isinstance(address, tuple) and (address[0] != "127.0.0.1" or address[1] != db_port):
            raise OSError("Non-fixture socket denied")

    def guarded_connect(sock, address):
        allowed(address)
        return connect(sock, address)

    def guarded_connect_ex(sock, address):
        allowed(address)
        return connect_ex(sock, address)

    def guarded_getaddrinfo(host, port, *args, **kwargs):
        if host not in ("127.0.0.1", None) or port != db_port:
            raise OSError("Non-fixture DNS denied")
        return getaddrinfo(host, port, *args, **kwargs)

    def guarded_sendto(sock, data, *args):
        if args:
            allowed(args[-1])
        return sendto(sock, data, *args)

    socket.socket.connect = guarded_connect
    socket.socket.connect_ex = guarded_connect_ex
    socket.getaddrinfo = guarded_getaddrinfo
    socket.socket.sendto = guarded_sendto


class ClosedIngress:
    """Test-server-only route allowlist. The underlying app owns auth and CSRF."""

    def __init__(self, app):
        self.app = app
        self.denied = 0
        self.save_requests = 0
        self.order_requests = 0
        self.language_preferences = []

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        from starlette.responses import Response

        path, method = scope["path"], scope["method"]
        api_read = path in {
            "/v1/config/bootstrap", "/v1/context/business-profile", "/v1/context/capital-firewall",
            "/v1/consents", "/v1/auth/session", "/v1/auth/me", "/v1/venture-cases",
            "/v1/cofounder/planner/status", "/v1/cofounder/planner/saved-cases", "/private-fixture/counts", "/v1/ops/orders", "/v1/ops/inventory", "/v1/ops/udhaar", "/v1/finance/scenarios", "/v1/context/business-profile/reviewed-basis",
        } or (path == "/v1/ops/daily-actions" and bool(re.fullmatch(rb"action_date=\d{4}-\d{2}-\d{2}", scope.get("query_string", b"")))) or bool(re.fullmatch(r"/v1/(?:venture-cases/[a-f0-9-]{36}(?:/(?:quotes|reviewed-plan|order-workspace(?:/[a-f0-9-]{36})?))?|cofounder/planner/cases/[A-Za-z0-9._:-]+)", path))
        static = path == "/" or (
            not path.startswith(("/v1/", "/private-fixture/"))
            and (DIST / path.lstrip("/")).resolve().is_relative_to(DIST.resolve())
            and (DIST / path.lstrip("/")).is_file()
        )
        save = bool(re.fullmatch(r"/v1/cofounder/planner/cases/[A-Za-z0-9._:-]+/review-save", path))
        post = path in {"/v1/auth/login", "/v1/auth/logout", "/v1/consents", "/v1/cofounder/planner/turn"} or save or bool(re.fullmatch(r"/v1/(?:cofounder/planner/ventures/[a-f0-9-]{36}/(?:resume|transition-to-management)|cofounder/planner/cases/[A-Za-z0-9._:-]+/edit|venture-cases/[a-f0-9-]{36}/orders)", path))
        preference = method == "PATCH" and path == "/v1/auth/preferences"
        if not ((method == "GET" and (api_read or static)) or (method == "POST" and post) or preference):
            self.denied += 1
            parts = path.split("/")
            category = parts[2] if len(parts)>2 and parts[2] in ("auth", "context", "ops", "venture-cases", "cofounder", "finance", "consents", "config") else "other"
            print(f"Closed ingress denied category={category} method={method if method in ('GET', 'POST', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS') else 'other'}", flush=True)
            return await Response(status_code=403)(scope, receive, send)
        order = bool(re.fullmatch(r"/v1/venture-cases/[a-f0-9-]{36}/orders", path)) and method == "POST"
        if save or order or preference:
            if (save and self.save_requests >= 2) or (order and self.order_requests >= 1) or (preference and len(self.language_preferences) >= 3):
                self.denied += 1
                return await Response(status_code=403)(scope, receive, send)
            if save:
                self.save_requests += 1
            elif order:
                self.order_requests += 1
            # Admit exactly the invented draft label; actual schema/authority
            # still validates and binds the operation and current case.
            body = bytearray()
            while True:
                message = await receive()
                if message["type"] != "http.request":
                    return await Response(status_code=400)(scope, receive, send)
                body.extend(message.get("body", b""))
                if len(body) > 4096:
                    return await Response(status_code=413)(scope, receive, send)
                if not message.get("more_body"):
                    break
            try:
                parsed = json.loads(body)
                if not isinstance(parsed, dict):
                    raise ValueError("exact object required")
                if preference:
                    expected = ("te-IN", "hi-IN", "en-IN")[len(self.language_preferences)]
                    if parsed != {"preferred_language": expected}:
                        raise ValueError("unexpected preference body")
                    self.language_preferences.append(expected)
                elif parsed.get("founder_confirmed") is not True:
                    raise ValueError("explicit confirmation required")
                if save and parsed.get("plan_label") != LABEL:
                    raise ValueError("exact label required")
                if order and not (parsed.get("expected_case_revision") == 2 and parsed.get("customer_label") == "Synthetic confirmed office buyer" and parsed.get("item") == "Lunch box" and parsed.get("quantity") == 5 and parsed.get("unit") == "pack" and parsed.get("total_paise") == 42500):
                    raise ValueError("exact disposable order required")
            except (ValueError, UnicodeError):
                self.denied += 1
                return await Response(status_code=403)(scope, receive, send)
            delivered = False

            async def replay():
                nonlocal delivered
                if not delivered:
                    delivered = True
                    return {"type": "http.request", "body": bytes(body), "more_body": False}
                return await receive()

            return await self.app(scope, replay, send)
        return await self.app(scope, receive, send)


async def _seed(admin, passwords: tuple[str, str]) -> None:
    from uuid import uuid4

    from app.core.security import hash_phone, hash_secret
    from app.services.cofounder.planner.authority import (
        AUDIENCE_ATTESTED_PURPOSE,
        PLANNER_EGRESS_PURPOSE,
    )

    async with admin.begin() as conn:
        assert (await conn.execute(text("SELECT current_database(), current_user"))).one() == (DATABASE, "postgres")
        for table in ("founders", "auth_sessions", "consents", "audit_events", *BUSINESS_TABLES):
            assert (await conn.execute(text(f"SELECT count(*) FROM public.{table}"))).scalar_one() == 0
        for i, (owner, password) in enumerate(zip(OWNERS, passwords, strict=True), start=1):
            await conn.execute(text("""INSERT INTO public.founders
                (id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,practice_mode_enabled,
                 pin_failed_attempts,inactivity_timeout_sec,created_at)
                VALUES (:fid,:phone,:name,'en',:password,1,false,0,300,now())"""),
                {"fid": owner, "phone": hash_phone(f"980000000{i}"), "name": f"Synthetic test founder {i}",
                 "password": hash_secret(password)})
            # Adult attestation is server-controlled, not a self-granted header.
            purposes = (AUDIENCE_ATTESTED_PURPOSE, PLANNER_EGRESS_PURPOSE) if owner == OWNER_A else (AUDIENCE_ATTESTED_PURPOSE,)
            for purpose in purposes:
                await conn.execute(text("""INSERT INTO public.consents
                    (id,founder_id,purpose,policy_version,status,granted_at,created_at)
                    VALUES (:id,:fid,:purpose,'v1','granted',now(),now())"""),
                    {"id": uuid4(), "fid": owner, "purpose": purpose})


async def _verify_and_purge(admin, *, passed: bool) -> None:
    async with admin.begin() as conn:
        if passed:
            assert set((await conn.execute(text("SELECT id FROM public.founders"))).scalars()) == set(OWNERS)
            for table in BUSINESS_TABLES:
                expected = 1 if table in {"venture_cases", "orders", "venture_case_links"} else (2 if table == "venture_case_revisions" else 0)
                assert (await conn.execute(text(f"SELECT count(*) FROM public.{table}"))).scalar_one() == expected
            row = (await conn.execute(text("""SELECT founder_id,case_revision,label,confirmed_facts_json,authored_text
                FROM public.venture_cases"""))).one()
            assert row[0] == OWNER_A and row[1] == 2 and row[2] == LABEL
            linked = (await conn.execute(text("""SELECT l.founder_id, l.case_revision, l.entity_type, o.customer_label
                FROM public.venture_case_links l JOIN public.orders o ON o.id=l.entity_id AND o.founder_id=l.founder_id
                JOIN public.venture_cases v ON v.venture_id=l.venture_id AND v.founder_id=l.founder_id
                WHERE v.label=:label"""), {"label":LABEL})).one()
            assert linked == (OWNER_A, 2, "order", "Synthetic confirmed office buyer")
            snapshot = (await conn.execute(text("SELECT snapshot_json FROM public.venture_case_revisions ORDER BY case_revision DESC LIMIT 1"))).scalar_one()
            assert snapshot["planner_review"]["status"] == "provisional"
            assert len(snapshot["planner_review"]["phases"]) == 12
            confirmed = {f["field"]: f for f in snapshot["planner_resume"]["confirmed_statements"]}
            assert confirmed["available_capital"]["paise_value"] == 500000
            assert confirmed["household_reserve"]["paise_value"] == 300000
            assert confirmed["cash_pool"]["value"] == "includes_household" and confirmed["cash_pool"]["paise_value"] is None
            assert snapshot["planner_resume"]["financing_refused"] is True
            for event, count in ((_ATTEMPT, 7), (_SAVE, 1), ("founder_planner_reviewed_update", 1), ("founder_planner_management_transition", 1)):
                actual = (await conn.execute(text("""SELECT founder_id, count(*) FROM public.audit_events
                    WHERE event_type=:event GROUP BY founder_id"""), {"event": event})).all()
                assert actual == [(OWNER_A, count)]
        await conn.execute(text("SELECT set_config('app.allow_admin_purge','on',true)"))
        await conn.execute(text("DELETE FROM public.founders WHERE id IN (:a,:b)"), {"a": OWNER_A, "b": OWNER_B})
        for table in ("founders", "auth_sessions", "consents", "audit_events", *BUSINESS_TABLES):
            assert (await conn.execute(text(f"SELECT count(*) FROM public.{table}"))).scalar_one() == 0


async def run() -> None:
    global _stage
    _assert_disposable_target()
    logging.disable(logging.CRITICAL)
    assert (DIST / "index.html").is_file(), "Build the exact test artifact first"
    import uvicorn
    from fastapi import Depends
    from sqlalchemy.ext.asyncio import create_async_engine
    from starlette.staticfiles import StaticFiles

    with tempfile.TemporaryDirectory(prefix="sahayak-planner-ci-") as tmp:
        private = Path(tmp)
        barrier = private / "revocation.jsonl"
        barrier.touch(mode=0o600)
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        origin = f"http://127.0.0.1:{listener.getsockname()[1]}"
        os.environ.update(
            APP_ENV="test", JWT_SECRET_KEY=secrets.token_urlsafe(48), CORS_ORIGINS=origin,
            REVOCATION_BARRIER_REQUIRED="true", REVOCATION_BARRIER_PATH=str(barrier),
            REQUIRE_COOKIE_SESSION_AUTH="true", REQUIRE_EXPLICIT_AUDIENCE_GATE="true",
            FOUNDER_PLANNER_ENABLED="true", FOUNDER_PLANNER_LIVE_MODEL_ENABLED="false",
            FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA="false", FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE="8",
            FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR="8",
            EMERGENCY_STOP_EGRESS="false", EMERGENCY_STOP_WRITES="false",
            ASR_MODEL="mock", TTS_MODEL="mock", LLM_MODEL="mock", VLM_MODEL="mock", EMBEDDING_MODEL="mock",
            ASR_PROVIDER="mock", TTS_PROVIDER="mock", LLM_PROVIDER="mock", VLM_PROVIDER="mock",
            OPENAI_API_KEY="", GEMINI_API_KEY="", SARVAM_API_KEY="", BHASHINI_API_KEY="",
            ARENA_ALLOW_HEADER_OVERRIDE="false", RUN_LIVE_GEMINI_TESTS="0",
        )
        # Only this explicitly closed test server may exercise the mock route.
        # The normal planner's off flags, real authority and durable budget are untouched.
        _block_external_socket_io()
        from app.api.v1.founder_planner import get_planner_gateway
        from app.core.config import get_settings
        from app.core.database import dispose_engine, founder_rls_transaction
        from app.core.security import get_current_founder_id
        from app.main import create_app
        from app.services.cofounder.planner.gateway import get_planner_counters

        cfg = get_settings()
        assert cfg.app_env == "test" and not cfg.founder_planner_live_model_enabled and not cfg.founder_planner_allow_real_founder_data
        assert cfg.require_cookie_session_auth and cfg.require_explicit_audience_gate and cfg.revocation_barrier_required
        _stage = "runtime database identity"
        runtime = create_async_engine(cfg.database_url)
        try:
            async with runtime.connect() as conn:
                assert (await conn.execute(text("SELECT current_database(),current_user"))).one() == (DATABASE, "sahayak_app")
                assert (await conn.execute(text("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user"))).one() == (False, False)
        finally:
            await runtime.dispose()
        admin = create_async_engine(cfg.database_admin_url)
        passwords = (secrets.token_urlsafe(20), secrets.token_urlsafe(20))
        seeded = passed = False
        server = server_task = child = None
        try:
            _stage = "fresh synthetic seed"
            await _seed(admin, passwords)
            seeded = True
            app = create_app()
            gateway = make_gateway()
            app.dependency_overrides[get_planner_gateway] = lambda: gateway

            @app.get("/private-fixture/counts")
            async def counts(owner: UUID = Depends(get_current_founder_id)):
                assert owner in OWNERS
                async with founder_rls_transaction(owner) as session:
                    values = {table: (await session.execute(text(f"SELECT count(*) FROM public.{table} WHERE founder_id=:owner"), {"owner": owner})).scalar_one()
                              for table in BUSINESS_TABLES}
                    for label, event in (("planner_attempt_reservations", _ATTEMPT), ("planner_review_save_audits", _SAVE), ("planner_review_update_audits", "founder_planner_reviewed_update"), ("planner_management_transition_audits", "founder_planner_management_transition")):
                        values[label] = (await session.execute(text("SELECT count(*) FROM public.audit_events WHERE founder_id=:owner AND event_type=:event"), {"owner": owner, "event": event})).scalar_one()
                    return {**values, "owner": str(owner), "gateway": get_planner_counters()}

            app.mount("/", StaticFiles(directory=DIST, html=True), name="test-artifact")
            ingress = ClosedIngress(app)
            server = uvicorn.Server(uvicorn.Config(ingress, lifespan="on", access_log=False, log_level="critical"))
            _stage = "loopback startup"
            server_task = asyncio.create_task(server.serve(sockets=[listener]))
            async with asyncio.timeout(10):
                while not server.started:
                    if server_task.done():
                        raise RuntimeError("Fixture server did not start")
                    await asyncio.sleep(0.05)
            handshake = private / "fixture.json"
            fd = os.open(handshake, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump({"origin": origin, "mode": "mock_injected", "owner_a": str(OWNER_A),
                           "owner_b": str(OWNER_B), "password_a": passwords[0], "password_b": passwords[1]}, handle)
            # A minimal child environment carries no provider, GitHub,
            # database, admin or JWT secrets. The one private file contains
            # only two ephemeral synthetic login passwords.
            env = {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "LANG", "LC_ALL",
                   "PLAYWRIGHT_BROWSERS_PATH", "CI") if k in os.environ}
            env.update(SAHAYAK_RUN_NORMAL_OWNER_CONTRACT="1", SAHAYAK_C1_FIXTURE_HANDSHAKE=str(handshake))
            capture = os.environ.get("SAHAYAK_CAPTURE_CONNECTED") == "1"
            if capture:
                assert os.environ.get("GITHUB_REF_NAME") == (
                    "v3/jan2-normal-owner-contract-recording-" + os.environ["SAHAYAK_CAPTURE_SOURCE_SHA"]
                )
                for key in ("SAHAYAK_CAPTURE_SOURCE_SHA", "SAHAYAK_CAPTURE_PRODUCT_SHA",
                            "SAHAYAK_CAPTURE_RUN_SHA", "SAHAYAK_CAPTURE_RUN_TREE"):
                    value = os.environ[key]
                    assert re.fullmatch(r"[a-f0-9]{40}", value)
                    env[key] = value
                env["SAHAYAK_CAPTURE_CONNECTED"] = "1"
            _stage = "browser canonical route"
            child = await asyncio.create_subprocess_exec(
                "node", "e2e/normal-owner-planner-contract.cjs",
                cwd=FRONTEND, env=env, start_new_session=True,
            )
            async with asyncio.timeout(420 if capture else 180):
                assert await child.wait() == 0, "Browser proof held"
            assert ingress.denied == 0 and ingress.save_requests == 2 and ingress.order_requests == 1 and len(gateway.calls) == 7
            assert ingress.language_preferences == ["te-IN", "hi-IN", "en-IN"]
            assert get_planner_counters() == {"real_calls": 0, "mock_calls": 7, "failed_calls": 0}
            passed = True
            _stage = "direct PostgreSQL witness and purge"
        finally:
            try:
                if child is not None and child.returncode is None:
                    with suppress(ProcessLookupError):
                        os.killpg(child.pid, signal.SIGTERM)
                    try:
                        await asyncio.wait_for(child.wait(), 5)
                    except TimeoutError:
                        with suppress(ProcessLookupError):
                            os.killpg(child.pid, signal.SIGKILL)
                        await child.wait()
                if server is not None:
                    server.should_exit = True
                if server_task is not None:
                    await asyncio.wait_for(server_task, 10)
            except BaseException:
                passed = False
                raise
            finally:
                listener.close()
                try:
                    await dispose_engine()
                finally:
                    try:
                        if seeded:
                            # Purge even when a positive assertion fails. If the
                            # witness is wrong run a second cleanup-only txn.
                            try:
                                await _verify_and_purge(admin, passed=passed)
                            except BaseException:
                                await _verify_and_purge(admin, passed=False)
                                raise
                    finally:
                        await admin.dispose()
        print("Disposable PG witness: 7 mock reservations, 2 reviewed saves, total 500000 paise/reserve 300000 paise confirmed, explicit transition and synthetic order link, zero financial transactions; purged both founders.")


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except Exception as exc:
        import traceback
        local_frames = [str(frame.lineno) for frame in traceback.extract_tb(exc.__traceback__) if Path(frame.filename).name == 'normal_owner_planner_ci.py']
        print('Safe fixture frame lines=' + ','.join(local_frames[-5:]), flush=True)
        # Never render a traceback containing connection URLs, tokens,
        # generated passwords, or browser login arguments in CI logs.
        raise SystemExit(f"Canonical planner browser/DB proof held at {_stage}; no successful result recorded") from None
