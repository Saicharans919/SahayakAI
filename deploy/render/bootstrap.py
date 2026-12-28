"""Free staging startup only. Separate migration and least-privilege runtime credentials."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import os
import secrets
import re
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

import asyncpg
from sqlalchemy.engine import URL, make_url

MODE = "fictional-read-only-v1"
DB = "sahayakai_staging"
ADMIN = "sahayak_stage_admin"
ROLE = "sahayak_app"
HEAD = "0006_written_quotes_and_barriers"
ACTIVE_REVISIONS = {
    "0001_initial_schema_and_rls", "0002_public_storefront_fn",
    "0003_archetypes_and_udhaar", "0004_auth_sessions_and_dpdp",
    "0005_venture_cases_and_rls", HEAD,
}
LOCK = 424818701
BACKEND = Path(__file__).resolve().parents[2] / "backend"
MARKER = "sahayak_render_preview_install"
APPEND = {"transactions", "audit_events", "telemetry_events", "venture_case_revisions", "order_ledger_events"}
SHARED = {"scheme_rules", "policy_chunks", "support_resources"}
RLS = APPEND | SHARED | {
    "founders", "founder_context", "competitor_observations", "pilot_experiments",
    "pilot_evidence", "financial_scenarios", "orders", "inventory_stock", "documents",
    "referrals", "daily_actions", "consents", "auth_sessions", "venture_cases",
    "venture_case_links", "venture_written_quotes",
}
FIXED = {
    "APP_ENV": "staging", "STAGING_DEMO_ENABLED": "false",
    "ASR_MODEL": "mock", "TTS_MODEL": "mock", "LLM_MODEL": "mock", "VLM_MODEL": "mock",
    "ARENA_ALLOW_HEADER_OVERRIDE": "false", "REQUIRE_COOKIE_SESSION_AUTH": "true",
    "REQUIRE_EXPLICIT_AUDIENCE_GATE": "true", "EMERGENCY_STOP_WRITES": "true",
    "EMERGENCY_STOP_EGRESS": "true", "REVOCATION_BARRIER_REQUIRED": "true",
    "REVOCATION_BARRIER_PATH": "",
}
# Do not admit a saved environment group with provider credentials/legacy provider slots.
PROVIDER_CONFIG = (
    "ASR_PROVIDER", "TTS_PROVIDER", "LLM_PROVIDER", "VLM_PROVIDER",
    "OPENAI_API_KEY", "GEMINI_API_KEY", "SARVAM_API_KEY", "BHASHINI_API_KEY", "BHASHINI_USER_ID",
)
OFF_FLAGS = (
    "COFOUNDER_REVIEWED_INTENT_STREAM_ENABLED", "COFOUNDER_REVIEWED_DISCOVERY_COMPARE_ENABLED",
    "COFOUNDER_REVIEWED_DISCOVERY_OFFERS_ENABLED", "COFOUNDER_REVIEWED_DISCOVERY_GOODS_ENABLED",
    "FINANCE_REVIEWED_LOT_DECISION_ENABLED", "COFOUNDER_REVIEWED_INTENT_GATEWAY_ENABLED",
    "COFOUNDER_FOUNDER_TURN_INTERPRETATION_ENABLED", "VENTURE_SELECTION_ENABLED",
    "VENTURE_CREATION_ENABLED", "VENTURE_EXPENSE_ENABLED", "OFFLINE_EXPENSE_RECOVERY_ENABLED",
    # Private synthetic planner is not a Render staging capability.
    "FOUNDER_PLANNER_ENABLED", "FOUNDER_PLANNER_LIVE_MODEL_ENABLED",
    "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA",
)


def safe_origin(env: dict[str, str]) -> str:
    raw = env.get("RENDER_EXTERNAL_URL", "")
    url = urlsplit(raw)
    # Local disposable Docker proof has a separate explicit guard; never tolerated on Render.
    if env.get("RENDER") == "true":
        host = env.get("RENDER_EXTERNAL_HOSTNAME")
        if (url.scheme != "https" or not host or url.netloc != host or
                re.fullmatch(r"[a-z0-9][a-z0-9-]*\.onrender\.com", host) is None or
                url.path or url.query or url.fragment):
            raise RuntimeError("Render origin missing or invalid")
    elif env.get("RENDER_LOCAL_DISPOSABLE_SMOKE") == "true":
        if url.scheme != "http" or url.hostname != "127.0.0.1" or not url.port or url.path or url.query or url.fragment:
            raise RuntimeError("Disposable proof requires exact loopback origin")
    else:
        raise RuntimeError("Not an authorized staging execution mode")
    return raw


def generated_secret(value: str) -> bool:
    # Render generates ASCII base64; local proof generates lowercase hex.
    return bool(re.fullmatch(r"[A-Za-z0-9+/=_-]{32,256}", value))


def scram_password(password: str, *, salt: bytes | None = None) -> str:
    """PostgreSQL SCRAM verifier; never send an actual password as SQL text/parameter."""
    if not generated_secret(password):
        raise RuntimeError("A generated ASCII secret is required")
    salt = secrets.token_bytes(16) if salt is None else salt
    if len(salt) != 16:
        raise ValueError("SCRAM salt length")
    iterations = 4096
    salted = hashlib.pbkdf2_hmac("sha256", password.encode("ascii"), salt, iterations)
    stored = hashlib.sha256(hmac.digest(salted, b"Client Key", "sha256")).digest()
    server = hmac.digest(salted, b"Server Key", "sha256")
    def b64(value: bytes) -> str:
        return base64.b64encode(value).decode("ascii")
    return "SCRAM-SHA-256$%d:%s$%s:%s" % (iterations, b64(salt), b64(stored), b64(server))


async def password_literal(conn, password: str) -> str:
    # SQL logs can include role DDL; the plaintext credential never enters it.
    return await conn.fetchval("SELECT quote_literal($1::text)", scram_password(password))


def plan(env: dict[str, str]) -> tuple[URL, URL, str, bool]:
    if env.get("RENDER_STAGING_MODE") != MODE:
        raise RuntimeError("Fictional staging opt-in missing")
    if any(env.get(key, "").lower() != value for key, value in FIXED.items()):
        raise RuntimeError("Staging safety settings disagree")
    if any(env.get(key) for key in PROVIDER_CONFIG):
        raise RuntimeError("Provider configuration forbidden")
    if any(env.get(key, "false").lower() != "false" for key in OFF_FLAGS):
        raise RuntimeError("Optional server operations forbidden")
    if any(env.get(k) for k in ("DATABASE_URL", "DATABASE_ADMIN_URL", "CORS_ORIGINS")):
        raise RuntimeError("Do not supply an independent database/origin override")
    origin = safe_origin(env)
    on_render = env.get("RENDER") == "true"
    if on_render and env.get("RENDER_LOCAL_DISPOSABLE_SMOKE"):
        raise RuntimeError("Local smoke mode prohibited on Render")
    raw = env.get("RENDER_STAGING_ADMIN_URL", "")
    admin = make_url(raw)
    if (admin.drivername not in {"postgres", "postgresql", "postgresql+asyncpg"} or
            admin.database != DB or admin.username != ADMIN or not admin.host or not admin.password or
            admin.port not in {None, 5432} or set(admin.query) - {"sslmode"} or
            (admin.query and admin.query.get("sslmode") != "require")):
        raise RuntimeError("Use only the dedicated staging admin URL")
    if on_render and (not re.fullmatch(r"dpg-[a-z0-9-]+", admin.host) or env.get("RENDER_LOCAL_DISPOSABLE_SMOKE")):
        raise RuntimeError("Render internal database URL required")
    if not on_render and admin.host != "sahayak-render-proof-db":
        raise RuntimeError("Only the disposable local test database hostname is allowed")
    password = env.get("RENDER_STAGING_APP_PASSWORD", "")
    jwt = env.get("JWT_SECRET_KEY", "")
    if (not generated_secret(password) or not generated_secret(jwt) or jwt.startswith("dev-only") or
            password == admin.password or password == jwt or jwt == admin.password):
        raise RuntimeError("Distinct generated credentials required")
    # The Render internal endpoint supports TLS with a self-signed server certificate.
    # asyncpg's sslmode=require is encryption without CA verification (documented Render behavior).
    admin = admin.set(drivername="postgresql+asyncpg", query={"ssl": "require" if on_render else "disable"})
    runtime = admin.set(username=ROLE, password=password)
    return admin, runtime, origin, on_render


async def connect(url: URL) -> asyncpg.Connection:
    return await asyncpg.connect(host=url.host, port=url.port or 5432, user=url.username,
                                 password=url.password, database=url.database,
                                 ssl=url.query.get("ssl", "require"), timeout=8, command_timeout=20)


async def assert_role(conn: asyncpg.Connection) -> None:
    role = await conn.fetchrow(
        """SELECT oid, rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolinherit, rolreplication
           FROM pg_roles WHERE rolname=$1""", ROLE,
    )
    if (role is None or not role["rolcanlogin"] or
            any(role[key] for key in ("rolsuper", "rolbypassrls", "rolcreatedb", "rolcreaterole", "rolinherit", "rolreplication"))):
        raise RuntimeError("Runtime role privilege mismatch")
    oid = role["oid"]
    if await conn.fetchval("SELECT EXISTS(SELECT FROM pg_auth_members WHERE member=$1)", oid):
        raise RuntimeError("Runtime role must have no inherited or SET ROLE grants")
    if await conn.fetchval(
        """SELECT EXISTS(SELECT FROM pg_database WHERE datname=current_database() AND datdba=$1)
                  OR EXISTS(SELECT FROM pg_namespace WHERE nspname='public' AND nspowner=$1)
                  OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner=$1)
                  OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proowner=$1)""",
        oid,
    ):
        raise RuntimeError("Runtime role owns a protected object")
    if (await conn.fetchval("SELECT has_schema_privilege($1,'public','CREATE')", ROLE)
            or await conn.fetchval("SELECT has_database_privilege($1,current_database(),'CREATE')", ROLE)):
        raise RuntimeError("Runtime role unexpectedly has schema/database creation rights")


async def verify_schema(admin: asyncpg.Connection, runtime: URL) -> None:
    if await admin.fetchval("SELECT to_regclass('public.alembic_version') IS NOT NULL") is not True:
        raise RuntimeError("No migration marker")
    heads = {row["version_num"] for row in await admin.fetch("SELECT version_num FROM public.alembic_version")}
    if heads != {HEAD}:
        raise RuntimeError("Unexpected active migration head")
    extensions = {row["extname"] for row in await admin.fetch(
        "SELECT extname FROM pg_extension WHERE extname IN ('vector','pgcrypto')")}
    if extensions != {"vector", "pgcrypto"}:
        raise RuntimeError("Missing required extensions")
    actual = {row["relname"] for row in await admin.fetch(
        """SELECT relname FROM pg_class JOIN pg_namespace ON pg_namespace.oid=relnamespace
        WHERE nspname='public' AND relrowsecurity AND relforcerowsecurity
          AND EXISTS(SELECT FROM pg_policy WHERE polrelid=pg_class.oid)""")}
    if not RLS <= actual:
        raise RuntimeError("Required forced-RLS table or policy missing")
    required_triggers = {"trg_transactions_append_only", "trg_audit_events_append_only", "trg_telemetry_events_append_only",
                         "trg_venture_case_revisions_append_only", "trg_order_ledger_events_append_only"}
    triggers = {r["tgname"] for r in await admin.fetch("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D'")}
    if not required_triggers <= triggers:
        raise RuntimeError("Required append-only trigger missing")
    await assert_role(admin)
    for table in APPEND | SHARED:
        qualified = "public." + table
        if not await admin.fetchval("SELECT has_table_privilege($1,$2,'SELECT')", ROLE, qualified):
            raise RuntimeError("Missing runtime read privilege")
        for privilege in (["UPDATE", "DELETE", "TRUNCATE"] if table in APPEND else
                          ["INSERT", "UPDATE", "DELETE", "TRUNCATE"]):
            if await admin.fetchval("SELECT has_table_privilege($1,$2,$3)", ROLE, qualified, privilege):
                raise RuntimeError("Runtime append-only/read-only privilege violated")
        if table in APPEND and not await admin.fetchval(
                "SELECT has_table_privilege($1,$2,'INSERT')", ROLE, qualified):
            raise RuntimeError("Missing append permission")
    restricted = await connect(runtime)
    try:
        if not await restricted.fetchval("SELECT current_user=$1 AND current_database()=$2 AND current_setting('transaction_read_only')='on'", ROLE, DB):
            raise RuntimeError("Runtime credential mismatch")
    finally:
        await restricted.close()


async def prepare(admin: URL, runtime: URL) -> None:
    deadline = time.monotonic() + 90
    conn = None
    while conn is None:
        try:
            conn = await connect(admin)
        except (OSError, asyncpg.PostgresError, TimeoutError):
            if time.monotonic() >= deadline:
                raise RuntimeError("Staging database connection timed out") from None
            await asyncio.sleep(2)
    try:
        if not await conn.fetchval("SELECT current_user=$1 AND current_database()=$2 AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999", ADMIN, DB):
            raise RuntimeError("Expected dedicated PostgreSQL 16 staging admin")
        deadline = time.monotonic() + 90
        while not await conn.fetchval("SELECT pg_try_advisory_lock($1::bigint)", LOCK):
            if time.monotonic() >= deadline:
                raise RuntimeError("Staging migration lock unavailable")
            await asyncio.sleep(2)

        # Never adopt an existing database merely because RLS hides rows from an admin query.
        # The dedicated marker must have been created by this initializer on an empty schema.
        marker = await conn.fetchval("SELECT to_regclass($1) IS NOT NULL", "public." + MARKER)
        if not marker:
            if await conn.fetchval(
                    """SELECT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                       WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f'))"""):
                raise RuntimeError("Refusing to adopt existing public relations")
            await conn.execute(
                "CREATE TABLE public.sahayak_render_preview_install (mode text PRIMARY KEY CHECK(mode='fictional-read-only-v1'))")
            await conn.execute("INSERT INTO public.sahayak_render_preview_install VALUES ('fictional-read-only-v1')")
            await conn.execute("REVOKE ALL ON public.sahayak_render_preview_install FROM PUBLIC")
        markers = [row["mode"] for row in await conn.fetch("SELECT mode FROM public.sahayak_render_preview_install")]
        if markers != [MODE]:
            raise RuntimeError("Unrecognized database initialization marker")
        if await conn.fetchval("SELECT to_regclass('public.alembic_version') IS NOT NULL"):
            prior = [r["version_num"] for r in await conn.fetch("SELECT version_num FROM public.alembic_version")]
            if len(prior) != 1 or prior[0] not in ACTIVE_REVISIONS:
                raise RuntimeError("Refusing unrecognized migration lineage")

        # Generate the SCRAM verifier locally so server SQL logs cannot expose the plaintext.
        # Never print the verifier or exception bodies.
        literal = await password_literal(conn, runtime.password)
        await conn.execute("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
        if not await conn.fetchval("SELECT EXISTS(SELECT FROM pg_roles WHERE rolname=$1)", ROLE):
            await conn.execute("CREATE ROLE sahayak_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD " + literal)
        await assert_role(conn)
        await conn.execute("ALTER ROLE sahayak_app PASSWORD " + literal)
        await conn.execute("GRANT CONNECT ON DATABASE sahayakai_staging TO sahayak_app")
        await conn.execute("GRANT USAGE ON SCHEMA public TO sahayak_app")
        await conn.execute("ALTER ROLE sahayak_app IN DATABASE sahayakai_staging SET default_transaction_read_only TO on")

        child_env = dict(os.environ)
        child_env.update(DATABASE_ADMIN_URL=admin.render_as_string(hide_password=False),
                         DATABASE_URL=runtime.render_as_string(hide_password=False))
        # Only the existing active Alembic directory is copied into intended migrations.
        # The old staged directory is never on Alembic's version_locations.
        process = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "alembic", "upgrade", HEAD, cwd=BACKEND, env=child_env,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            result = await asyncio.wait_for(process.wait(), 240)
        except TimeoutError:
            process.kill()
            await process.wait()
            raise RuntimeError("Migration timed out") from None
        if result != 0:
            raise RuntimeError("Active migration upgrade failed")
        await verify_schema(conn, runtime)
    finally:
        await conn.close()


def main() -> None:
    admin, runtime, origin, _ = plan(dict(os.environ))
    asyncio.run(prepare(admin, runtime))
    port = int(os.environ.get("PORT", "10000"))
    if not 1 <= port <= 65535:
        raise RuntimeError("Invalid PORT")
    # Exec replaces this bootstrap process; the running ASGI service has no admin URL.
    os.environ.pop("RENDER_STAGING_ADMIN_URL", None)
    os.environ.pop("RENDER_STAGING_APP_PASSWORD", None)
    os.environ["DATABASE_URL"] = runtime.render_as_string(hide_password=False)
    os.environ["DATABASE_ADMIN_URL"] = ""
    os.environ["CORS_ORIGINS"] = origin
    os.environ["RENDER_STAGING_BOOTSTRAPPED"] = MODE
    print("Staging database initialized; restricted runtime role verified. Real records disabled.", flush=True)
    os.execv(sys.executable, [sys.executable, "-m", "uvicorn", "preview:app", "--host", "0.0.0.0",
                             "--port", str(port), "--workers", "1", "--no-access-log"])


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Do not reveal database/password/SQL details or chained exception bodies.
        print("Staging startup blocked: " + type(exc).__name__, file=sys.stderr, flush=True)
        sys.exit(1)
