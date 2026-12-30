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
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[3]
FRONTEND = ROOT / "frontend"
DIST = FRONTEND / "node_modules/.planner-proof/planner-browser-ci-proof/dist"
DATABASE = "sahayakai_planner_browser_ci"
DB_PORT = 55432
OWNER_A = UUID("a1000000-0000-4000-8000-000000000001")
OWNER_B = UUID("b1000000-0000-4000-8000-000000000002")
OWNERS = (OWNER_A, OWNER_B)
START = "I want to open a small kirana shop in my own village. I have never run a shop before."
ANSWER = "I have a spare room at home. I can spend time daily, but I have not decided a budget yet."
LABEL = "Test Kirana Planner Draft"
ACTIONS = (
    {"kind": "start", "text": START},
    {"kind": "answer", "question_id": "q-premises", "text": ANSWER},
    {"kind": "consider", "hypothesis_id": "opt-home-essentials"},
)
BUSINESS_TABLES = (
    "venture_cases", "venture_case_revisions", "financial_scenarios", "transactions",
    "orders", "venture_written_quotes", "venture_case_links", "order_ledger_events",
)
_ATTEMPT = "founder_planner_provider_attempt"
_SAVE = "founder_planner_reviewed_save"
_stage = "validation"


def _assert_disposable_target() -> None:
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("SAHAYAK_RUN_BROWSER_PROOF") != "1":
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

    common = {"entry_mode": "challenge_idea", "business_category": "retail_vending"}
    return [
        {
            **common, "stage": "discover", "reply": "Let's first check what space you can use.",
            "interaction_kind": "question", "question": {
                "id": "q-premises", "text": "What space do you have for the shop?", "target_field": "premises",
            }, "unknowns": ["Premises not yet checked"], "fact_updates": [],
        },
        {
            **common, "stage": "compare", "reply": "Consider a small essentials shop before buying stock.",
            "interaction_kind": "options", "options": [{
                "id": "opt-home-essentials", "title": "Home essentials counter",
                "business_model_type": "buy_resell", "reason": "A small counter can be considered if the space is suitable.",
                "target_customers": "Nearby households", "evidence_refs": ["f-authored_utterance"],
                "unknowns": ["Permission and buyer demand not yet checked"],
            }], "unknowns": ["Budget and permission unknown"], "fact_updates": [{
                "field": "premises", "action": "set", "value": "Spare room at home",
                "is_unknown": False, "paise_value": None,
            }],
        },
        {
            **common, "stage": "establish", "reply": "Check local interest before spending.",
            "interaction_kind": "task", "task": {
                "id": "task-buyers", "title": "Talk to nearby households", "reason": "Check demand before buying stock.",
                "status": "ready_to_review", "requires_upfront_spend": False,
                "evidence_refs": ["f-authored_utterance"], "unknowns": ["Local demand not yet checked"],
            }, "unknowns": ["Local demand not yet checked"], "fact_updates": [], "roadmap": _full_roadmap("en"),
        },
    ]


def make_gateway():
    from tests.contract.test_founder_planner import _FakePlannerGateway

    class ExactMock(_FakePlannerGateway):
        async def generate_plan_turn(self, **kwargs):
            packet = kwargs["user_payload"]
            index = len(self.calls)
            if index >= len(ACTIONS) or packet["locale"] != "en" or packet["action"] != ACTIONS[index]:
                raise AssertionError("Unexpected mock planner action")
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

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        from starlette.responses import Response

        path, method = scope["path"], scope["method"]
        api_read = path in {
            "/v1/config/bootstrap", "/v1/context/business-profile", "/v1/context/capital-firewall",
            "/v1/consents", "/v1/auth/session", "/v1/auth/me", "/v1/venture-cases",
            "/v1/cofounder/planner/status", "/private-fixture/counts",
        } or bool(re.fullmatch(r"/v1/(?:venture-cases/[a-f0-9-]{36}(?:/(?:quotes|reviewed-plan))?|cofounder/planner/cases/[A-Za-z0-9._:-]+)", path))
        static = path == "/" or (
            not path.startswith(("/v1/", "/private-fixture/"))
            and (DIST / path.lstrip("/")).resolve().is_relative_to(DIST.resolve())
            and (DIST / path.lstrip("/")).is_file()
        )
        save = bool(re.fullmatch(r"/v1/cofounder/planner/cases/[A-Za-z0-9._:-]+/review-save", path))
        post = path in {"/v1/auth/login", "/v1/cofounder/planner/turn"} or save
        if not ((method == "GET" and (api_read or static)) or (method == "POST" and post)):
            self.denied += 1
            return await Response(status_code=403)(scope, receive, send)
        if save:
            if self.save_requests or scope.get("method") != "POST":
                self.denied += 1
                return await Response(status_code=403)(scope, receive, send)
            self.save_requests += 1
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
                if not isinstance(parsed, dict) or parsed.get("plan_label") != LABEL or parsed.get("founder_confirmed") is not True:
                    raise ValueError("exact label required")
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
                {"fid": owner, "phone": hash_phone(f"{i:010}"), "name": f"Synthetic test founder {i}",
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
                expected = 1 if table in {"venture_cases", "venture_case_revisions"} else 0
                assert (await conn.execute(text(f"SELECT count(*) FROM public.{table}"))).scalar_one() == expected
            row = (await conn.execute(text("""SELECT founder_id,case_revision,label,confirmed_facts_json,authored_text
                FROM public.venture_cases"""))).one()
            assert row == (OWNER_A, 1, LABEL, {}, None)
            snapshot = (await conn.execute(text("SELECT snapshot_json FROM public.venture_case_revisions"))).scalar_one()
            assert snapshot["planner_review"]["status"] == "provisional"
            assert len(snapshot["planner_review"]["phases"]) == 12
            for event, count in ((_ATTEMPT, 3), (_SAVE, 1)):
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
            FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA="false", FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE="3",
            FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR="3",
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
                    for label, event in (("planner_attempt_reservations", _ATTEMPT), ("planner_review_save_audits", _SAVE)):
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
            env.update(SAHAYAK_RUN_BROWSER_PROOF="1", SAHAYAK_C1_FIXTURE_HANDSHAKE=str(handshake))
            _stage = "browser canonical route"
            child = await asyncio.create_subprocess_exec(
                "node", "e2e/planner-local-api.cjs", "--app-entry", "--ci-reviewed-save", "--prebuilt",
                cwd=FRONTEND, env=env, start_new_session=True,
            )
            async with asyncio.timeout(180):
                assert await child.wait() == 0, "Browser proof held"
            assert ingress.denied == 0 and ingress.save_requests == 1 and len(gateway.calls) == 3
            assert get_planner_counters() == {"real_calls": 0, "mock_calls": 3, "failed_calls": 0}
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
        print("Disposable PG witness: 3 mock reservations, 1 reviewed draft/revision/audit, 0 finance/ops rows; purged both synthetic founders.")


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except Exception:
        # Never render a traceback containing connection URLs, tokens,
        # generated passwords, or browser login arguments in CI logs.
        raise SystemExit(f"Canonical planner browser/DB proof held at {_stage}; no successful result recorded") from None
