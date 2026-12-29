"""Real PG16 proof, *only* in the exact ephemeral GitHub Actions service.

The ordinary CI application database/role remains unchanged. Fixed Render-like
names must be absent before we create disposable identities/databases. All
connections and cleanup are limited to the exact CI-only fixture.
"""
from __future__ import annotations

import os
import secrets
from importlib import import_module
from pathlib import Path

import asyncpg
import pytest

RENDER = Path(__file__).resolve().parents[3] / "deploy" / "render"
CI_ADMIN = "postgresql+asyncpg://postgres:postgres@127.0.0.1:5432/sahayakai"
CI_RUNTIME = "postgresql+asyncpg://sahayak_app:sahayak_app_dev@127.0.0.1:5432/sahayakai"
CI_GATE = os.getenv("GITHUB_ACTIONS") == "true" and os.getenv("RUN_LIVE_DB_TESTS") == "1"


@pytest.mark.live_db
@pytest.mark.skipif(not CI_GATE, reason="Exact ephemeral GitHub Actions PG16 fixture only")
@pytest.mark.asyncio
async def test_render_source_acl_real_pg16_gated_ci(monkeypatch):
    # No connection or DDL if a CI environment does not exactly match the
    # repository's own declared synthetic service. Never use user-provided DSN.
    assert os.getenv("CI") == "true"
    assert os.getenv("DATABASE_ADMIN_URL") == CI_ADMIN
    assert os.getenv("DATABASE_URL") == CI_RUNTIME
    assert all(os.getenv(k) == "mock" for k in ("ASR_MODEL", "TTS_MODEL", "LLM_MODEL", "VLM_MODEL"))
    monkeypatch.syspath_prepend(str(RENDER))
    m = import_module("auth_test_g2_source_acl")
    app_role = m.APP_ROLE
    extra = "sahayak_g2_acl_ci_extra"
    role_defs = {
        m.ADMIN: "LOGIN CREATEDB CREATEROLE NOINHERIT NOSUPERUSER NOBYPASSRLS",
        m.LEGACY_ROLE: "LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS",
        m.G2_ROLE: "LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS",
        extra: "NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS",
    }
    dbs = (m.SOURCE_DB, m.LEGACY_DB, m.G2_DB)
    passwords = {role: secrets.token_hex(32) for role in role_defs}
    links = []
    made_roles = []
    made_dbs = []

    async def connect(db, user, password):
        c = await asyncpg.connect(host="127.0.0.1", port=5432, database=db, user=user,
                                 password=password, timeout=5, command_timeout=8, ssl="disable")
        links.append(c)
        return c

    super_ = await connect("sahayakai", "postgres", "postgres")
    try:
        assert await super_.fetchval("""SELECT current_database()='sahayakai' AND current_user='postgres'
            AND (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
            AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999""")
        assert await super_.fetchval(m.ROLE_SAFE, app_role)
        app_oid = await super_.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", app_role)
        app_before = await super_.fetchrow("""SELECT oid,rolname,rolcanlogin,rolsuper,rolcreaterole,
            rolcreatedb,rolinherit,rolbypassrls,rolreplication FROM pg_roles WHERE oid=$1""", app_oid)
        # Abort before any writes if these exact names already exist. Never
        # adopt, overwrite, alter or remove a pre-existing database or role.
        assert not await super_.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=ANY($1::text[]))",
                                         list(role_defs))
        assert not await super_.fetchval("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=ANY($1::text[]))",
                                         list(dbs))
        for name, attrs in role_defs.items():
            await super_.execute(f"CREATE ROLE {name} {attrs} PASSWORD '{passwords[name]}'")
            made_roles.append((name, await super_.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", name)))
        for name in dbs:
            await super_.execute(f"CREATE DATABASE {name} OWNER {m.ADMIN} TEMPLATE template0")
            made_dbs.append((name, await super_.fetchval("SELECT oid FROM pg_database WHERE datname=$1", name)))
        # Only the three newly owned, otherwise-empty databases are affected.
        await super_.execute(f"""REVOKE CONNECT ON DATABASE {m.LEGACY_DB} FROM PUBLIC,{m.G2_ROLE};
            GRANT CONNECT ON DATABASE {m.LEGACY_DB} TO {m.LEGACY_ROLE};
            REVOKE CONNECT ON DATABASE {m.G2_DB} FROM PUBLIC,{m.LEGACY_ROLE},{app_role};
            GRANT CONNECT ON DATABASE {m.G2_DB} TO {m.G2_ROLE};""")
        # Real cross-database CONNECT checks, with credentials independently
        # shown to reach each role's allowed database.
        for role, own, other in ((m.G2_ROLE, m.G2_DB, m.LEGACY_DB), (m.LEGACY_ROLE, m.LEGACY_DB, m.G2_DB)):
            c = await connect(own, role, passwords[role])
            assert await c.fetchval("SELECT current_user=$1 AND current_database()=$2", role, own)
            await c.close()
            with pytest.raises(asyncpg.PostgresError) as denied:
                await connect(other, role, passwords[role])
            assert denied.value.sqlstate == "42501"
        anchor = await connect(m.SOURCE_DB, m.ADMIN, passwords[m.ADMIN])
        old = await connect(m.LEGACY_DB, m.ADMIN, passwords[m.ADMIN])
        g2 = await connect(m.G2_DB, m.ADMIN, passwords[m.ADMIN])
        await anchor.execute("""CREATE TABLE public.sahayak_render_preview_install(mode text PRIMARY KEY);
          INSERT INTO public.sahayak_render_preview_install VALUES ('fictional-read-only-v1');
          CREATE TABLE public.alembic_version(version_num varchar(32) PRIMARY KEY);
          INSERT INTO public.alembic_version VALUES ('0006_written_quotes_and_barriers');
          CREATE TABLE public.founders(id uuid,display_name varchar(120),preferred_language varchar(10),
          password_hash text,pin_hash text,pin_failed_attempts integer,pin_locked_until timestamptz,
          practice_mode_enabled boolean,phone_hash text);
          CREATE TABLE public.fixture_sentinel(id integer PRIMARY KEY);
          INSERT INTO public.fixture_sentinel VALUES(123);""")
        # Exact canonical source function from existing public migration.
        migration = (RENDER.parents[1] / "backend/alembic/versions/0001_initial_schema_and_rls.py").read_text()
        prefix = "CREATE OR REPLACE FUNCTION auth_lookup_founder_by_phone_hash"
        function = prefix + migration.split(prefix, 1)[1].split("$$;", 1)[0] + "$$;"
        await anchor.execute(function)
        await anchor.execute(f"""GRANT EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) TO {app_role};
          GRANT EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) TO {extra} WITH GRANT OPTION;
          CREATE FUNCTION public.auth_lookup_session_by_token_hash(text) RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 7 $$;
          REVOKE EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(text) FROM PUBLIC;
          GRANT EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(text) TO {app_role};""")
        await old.execute("""CREATE TABLE public.sahayak_auth_test_install(mode text PRIMARY KEY,boot text NOT NULL);
          INSERT INTO public.sahayak_auth_test_install VALUES('authenticated-test-v1',repeat('a',64));
          CREATE TABLE public.fixture_sentinel(id integer PRIMARY KEY);
          INSERT INTO public.fixture_sentinel VALUES(456);""")
        await g2.execute("""CREATE TABLE public.sahayak_auth_test_install_g2(mode text PRIMARY KEY,generation text NOT NULL,boot text NOT NULL);
          INSERT INTO public.sahayak_auth_test_install_g2 VALUES('authenticated-test-v1','g2','held');""")

        async def open_g2():
            return await connect(m.G2_DB, m.ADMIN, passwords[m.ADMIN])

        async def snapshot():
            return (
                await anchor.fetch("""SELECT c.relname,c.relacl,c.relowner FROM pg_class c
                    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname"""),
                await anchor.fetch("""SELECT p.proname,p.proacl,p.proowner FROM pg_proc p
                    JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' ORDER BY p.proname"""),
                await super_.fetch("""SELECT rolname,rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,
                    rolinherit,rolbypassrls FROM pg_roles WHERE rolname=ANY($1::text[]) ORDER BY rolname""",
                                   [*role_defs, app_role]),
                await super_.fetch("""SELECT datname,datacl,datdba,datallowconn FROM pg_database
                    WHERE datname=ANY($1::text[]) ORDER BY datname""", list(dbs)),
                await anchor.fetchval("SELECT id FROM public.fixture_sentinel"),
                await anchor.fetch("SELECT * FROM public.sahayak_render_preview_install"),
                await anchor.fetch("SELECT * FROM public.alembic_version"),
                await anchor.fetchval("SELECT count(*) FROM public.founders"),
                await old.fetch("SELECT * FROM public.sahayak_auth_test_install"),
                await old.fetchval("SELECT id FROM public.fixture_sentinel"),
                await g2.fetch("SELECT * FROM public.sahayak_auth_test_install_g2"),
            )

        async def must_hold(expected, target=anchor):
            before = await snapshot()
            with pytest.raises(m.SourceAclHold) as hold:
                await m.repair_if_required(target, open_g2)
            assert hold.value.code == expected
            assert await snapshot() == before

        assert await anchor.fetchval(m.PUBLIC_PHONE_EXECUTE)
        assert await anchor.fetchval(m.SOURCE_ANY_PRIVILEGE, m.G2_ROLE)
        # Real column-only access, nonempty or not-held partial database, and
        # missing explicit intended grant each holds before any ACL change.
        await anchor.execute(f"GRANT SELECT(id) ON public.fixture_sentinel TO {m.G2_ROLE}")
        await must_hold("source_other_privilege")
        await anchor.execute(f"REVOKE SELECT(id) ON public.fixture_sentinel FROM {m.G2_ROLE}")
        await g2.execute("CREATE TABLE public.unexpected(id int)")
        await must_hold("partial_generation")
        await g2.execute("DROP TABLE public.unexpected")
        await g2.execute("UPDATE public.sahayak_auth_test_install_g2 SET boot=repeat('b',64)")
        await must_hold("partial_generation")
        await g2.execute("UPDATE public.sahayak_auth_test_install_g2 SET boot='held'")
        await anchor.execute(f"REVOKE EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) FROM {app_role}")
        await must_hold("source_phone_grant")
        await anchor.execute(f"GRANT EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) TO {app_role}")
        # A real simultaneous source bootstrap advisory lock holds correction.
        lock = await connect(m.SOURCE_DB, m.ADMIN, passwords[m.ADMIN])
        await lock.fetchval("SELECT pg_advisory_lock($1::bigint)", m.SOURCE_LOCK)
        try:
            await must_hold("source_lock_busy")
        finally:
            await lock.fetchval("SELECT pg_advisory_unlock($1::bigint)", m.SOURCE_LOCK)
            await lock.close()

        class PostflightFault:
            """Inject a mismatched catalog read only after the actual real REVOKE."""
            def __init__(self, c):
                self.c = c
                self.revoked = False

            def __getattr__(self, key):
                return getattr(self.c, key)

            async def execute(self, query, *args):
                result = await self.c.execute(query, *args)
                if query == m.REVOKE_PHONE_PUBLIC:
                    self.revoked = True
                return result

            async def fetchval(self, query, *args):
                if self.revoked and query == m.SOURCE_ANY_PRIVILEGE:
                    return True
                return await self.c.fetchval(query, *args)

        fault = PostflightFault(anchor)
        await must_hold("source_acl_postcheck", fault)
        assert fault.revoked and await anchor.fetchval(m.PUBLIC_PHONE_EXECUTE)
        # Real successful transaction: only the public ACL entry can differ.
        before = await snapshot()
        row, acl = await m._phone_snapshot(anchor)
        assert await m.repair_if_required(anchor, open_g2) is True
        after = await snapshot()
        row2, acl2 = await m._phone_snapshot(anchor)
        assert row == row2 and acl2 == {a for a in acl if a[1] != 0}
        assert after[0] == before[0] and after[2:] == before[2:]
        assert [r for r in before[1] if r["proname"] != "auth_lookup_founder_by_phone_hash"] == [
            r for r in after[1] if r["proname"] != "auth_lookup_founder_by_phone_hash"]
        assert not await anchor.fetchval(m.SOURCE_ANY_PRIVILEGE, m.G2_ROLE)
        assert await anchor.fetchval(
            "SELECT has_function_privilege($1,'public.auth_lookup_founder_by_phone_hash(text)','EXECUTE')", app_role)
        assert await anchor.fetchval(
            "SELECT has_function_privilege($1,'public.auth_lookup_founder_by_phone_hash(text)','EXECUTE WITH GRANT OPTION')", extra)
        # The retained known-held empty g2 marker is now eligible for existing
        # normal boot, and a subsequent clean repair check does nothing.
        assert await m.repair_if_required(anchor, open_g2) is False
        assert await snapshot() == after
        assert await super_.fetchrow("""SELECT oid,rolname,rolcanlogin,rolsuper,rolcreaterole,
            rolcreatedb,rolinherit,rolbypassrls,rolreplication FROM pg_roles WHERE oid=$1""", app_oid) == app_before
    finally:
        # Only resources created by this specific test and exact current OIDs.
        # No FORCE deletion, no existing CI app role or database mutation.
        for c in reversed(links):
            if c is not super_ and not c.is_closed():
                try:
                    await c.close(timeout=2)
                except Exception:
                    c.terminate()
        try:
            for name, oid in reversed(made_dbs):
                assert await super_.fetchval("SELECT oid FROM pg_database WHERE datname=$1", name) == oid
                await super_.execute(f"DROP DATABASE {name}")
            for name, oid in reversed(made_roles):
                assert await super_.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", name) == oid
                await super_.execute(f"DROP ROLE {name}")
        finally:
            await super_.close()
