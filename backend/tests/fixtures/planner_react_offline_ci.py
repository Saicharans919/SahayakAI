"""Disposable GitHub PG16 + actual React/ASGI, provider disabled.

This is not operator authorization, a live model, or a mocked proof of model
identity. A real app login and preflight HOLD must be visible in the browser.
"""
from __future__ import annotations

import asyncio
import logging
import os
import secrets
import tempfile
from pathlib import Path
from uuid import uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from scripts.founder_react_browser import ReactBrowser
from scripts.local_synthetic_voice import VOICE_ORIGIN
from scripts.prove_synthetic_gemini import BUSINESS, OWNER, PHONE, ClosedIngress, Proof
from tests.fixtures.planner_joined_ci import (
    DATABASE,
    _assert_disposable_target,
    _block_external_socket_io,
)

ROOT = Path(__file__).resolve().parents[3]


async def run():
    _assert_disposable_target()
    assert os.environ.get("SAHAYAK_RUN_REACT_OFFLINE") == "1"
    assert not any(os.path.lexists(p) for p in (ROOT / ".env", ROOT / "backend/.env"))
    assert not any(os.environ.get(key) for key in ("GEMINI_API_KEY", "OPENAI_API_KEY", "SARVAM_API_KEY", "BHASHINI_API_KEY"))
    logging.disable(logging.CRITICAL)
    with tempfile.TemporaryDirectory(prefix="sahayak-react-ci-") as tmp:
        barrier = Path(tmp) / "revocation.jsonl"
        barrier.touch(mode=0o600)
        os.environ.update(
            APP_ENV="test", JWT_SECRET_KEY=secrets.token_urlsafe(48), CORS_ORIGINS=VOICE_ORIGIN,
            REVOCATION_BARRIER_REQUIRED="true", REVOCATION_BARRIER_PATH=str(barrier),
            REQUIRE_COOKIE_SESSION_AUTH="true", REQUIRE_EXPLICIT_AUDIENCE_GATE="true",
            FOUNDER_PLANNER_ENABLED="true", FOUNDER_PLANNER_LIVE_MODEL_ENABLED="false",
            FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA="false", FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE="3",
            FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR="3", FOUNDER_PLANNER_PINNED_MODEL="gemini-3.5-flash-lite",
            EMERGENCY_STOP_EGRESS="true", EMERGENCY_STOP_WRITES="true",
            ASR_MODEL="mock", TTS_MODEL="mock", LLM_MODEL="mock", VLM_MODEL="mock", EMBEDDING_MODEL="mock",
            ASR_PROVIDER="mock", TTS_PROVIDER="mock", LLM_PROVIDER="mock", VLM_PROVIDER="mock",
            OPENAI_API_KEY="", GEMINI_API_KEY="", SARVAM_API_KEY="", BHASHINI_API_KEY="",
            ARENA_ALLOW_HEADER_OVERRIDE="false", RUN_LIVE_GEMINI_TESTS="0",
        )
        _block_external_socket_io()
        # App imports only after the disposable target and complete kill switches.
        from app.core.config import get_settings
        from app.core.database import dispose_engine
        from app.core.security import hash_phone, hash_secret
        from app.main import create_app
        from app.services.cofounder.planner.authority import (
            AUDIENCE_ATTESTED_PURPOSE,
            PLANNER_EGRESS_PURPOSE,
        )
        from app.services.cofounder.planner.gateway import get_planner_counters

        cfg = get_settings()
        assert cfg.app_env == "test" and cfg.emergency_stop_egress and cfg.emergency_stop_writes
        assert not cfg.founder_planner_live_model_enabled and not cfg.founder_planner_allow_real_founder_data
        assert cfg.require_cookie_session_auth and cfg.require_explicit_audience_gate and cfg.revocation_barrier_required
        assert not cfg.gemini_api_key and not cfg.openai_api_key and not cfg.sarvam_api_key and not cfg.bhashini_api_key
        runtime = create_async_engine(cfg.database_url)
        admin = create_async_engine(cfg.database_admin_url)
        password = secrets.token_urlsafe(24)
        tables = BUSINESS | {"founders", "auth_sessions", "consents", "audit_events"}
        seeded = False
        try:
            async with runtime.connect() as conn:
                assert (await conn.execute(text(
                    "SELECT current_database(),current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole "
                    "FROM pg_roles WHERE rolname=current_user"
                ))).one() == (DATABASE, "sahayak_app", False, False, False, False)
            async with admin.begin() as conn:
                assert (await conn.execute(text("SELECT current_database(),current_user"))).one() == (DATABASE, "postgres")
                version = (await conn.execute(text("SHOW server_version_num"))).scalar_one()
                assert 160000 <= int(version) < 170000
                for table in tables:
                    assert (await conn.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one() == 0
                await conn.execute(text("""INSERT INTO founders
                    (id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,practice_mode_enabled,
                     pin_failed_attempts,inactivity_timeout_sec,created_at)
                    VALUES (:id,:phone,'Synthetic test founder','hi',:password,1,false,0,300,now())"""),
                    {"id": OWNER, "phone": hash_phone(PHONE), "password": hash_secret(password)})
                for purpose in (AUDIENCE_ATTESTED_PURPOSE, PLANNER_EGRESS_PURPOSE):
                    await conn.execute(text("""INSERT INTO consents
                        (id,founder_id,purpose,policy_version,status,granted_at,created_at)
                        VALUES (:id,:fid,:purpose,'v1','granted',now(),now())"""),
                        {"id": uuid4(), "fid": OWNER, "purpose": purpose})
            seeded = True
            # Node receives only runtime paths, not DB URLs, JWT or provider secrets.
            env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "LC_ALL", "TMPDIR",
                  "PLAYWRIGHT_BROWSERS_PATH") if k in os.environ}
            browser = ReactBrowser(ROOT, env, "typed")
            browser.cash = None
            app = create_app()
            assert not app.dependency_overrides
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=ClosedIngress(app, react=True), raise_app_exceptions=False),
                    base_url=VOICE_ORIGIN, trust_env=False, follow_redirects=False,
                    headers={"Origin": VOICE_ORIGIN, "X-Sahayak-Audience": "adult"},
                ) as client:
                    proof = Proof(client, offline=True, console=False)
                    await browser.run_react(proof, admin, password)
                    assert proof.lease is None and proof.dispatched == 0 and not proof.history
                    assert browser.report["offline_live_gate_held"] and browser.report["logout_verified"]
            assert get_planner_counters() == {"real_calls": 0, "mock_calls": 0, "failed_calls": 0}
            async with admin.connect() as conn:
                for table in BUSINESS:
                    assert (await conn.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one() == 0
                assert (await conn.execute(text(
                    "SELECT count(*) FROM auth_sessions WHERE founder_id=:id AND revoked_at IS NOT NULL"
                ), {"id": OWNER})).scalar_one() == 1
                events = (await conn.execute(text("SELECT founder_id,event_type FROM audit_events ORDER BY created_at"))).all()
                assert len(events) == 2 and set(events) == {
                    (OWNER, "founder_logged_in"), (OWNER, "founder_logged_out")}
            print("PASS: real React and canonical ASGI login, live gate HOLD, logout; zero provider calls or business writes.")
        finally:
            try:
                if seeded:
                    async with admin.begin() as conn:
                        await conn.execute(text("SELECT set_config('app.allow_admin_purge','on',true)"))
                        await conn.execute(text("DELETE FROM founders WHERE id=:id"), {"id": OWNER})
                        for table in tables:
                            assert (await conn.execute(text(f'SELECT count(*) FROM public."{table}"'))).scalar_one() == 0
                    print("PASS: disposable synthetic account and all related rows removed.")
            finally:
                await dispose_engine()
                await admin.dispose()
                await runtime.dispose()


if __name__ == "__main__":
    asyncio.run(run())
