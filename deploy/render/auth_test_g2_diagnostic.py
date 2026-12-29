"""One-shot catalog-only Render auth-test diagnosis. Never serve or initialize.

This is a deliberately separate startup entry. It does not invoke prepare(),
perform DDL, acquire the install lock, rotate credentials, or read founder data.
Every connection defaults to read-only and every query runs within a read-only
transaction. All output is fixed field names, booleans and closed stage enums.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys

import asyncpg
from auth_test_bootstrap import (
    ACTIVE_REVISIONS,
    ADMIN,
    DB,
    GENERATION,
    HEAD,
    LEGACY_DB,
    LEGACY_ROLE,
    MARKER,
    MODE,
    ROLE,
    SOURCE_DB,
    plan,
)

CATALOG_ROLES = """
SELECT
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1 AND rolcreatedb) AS admin_createdb,
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1 AND rolcreaterole) AS admin_createrole,
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$2) AS legacy_role_exists,
 EXISTS(SELECT 1 FROM pg_roles r WHERE rolname=$2 AND rolcanlogin
  AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication)
  AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid)) AS legacy_role_safe,
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$3) AS g2_role_exists,
 EXISTS(SELECT 1 FROM pg_roles r WHERE rolname=$3 AND rolcanlogin
  AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication)
  AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid)) AS g2_role_safe
"""
DATABASES = """
SELECT
 EXISTS(SELECT 1 FROM pg_database WHERE datname=$1) AS legacy_db_exists,
 EXISTS(SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
  WHERE datname=$1 AND rolname=$3) AS legacy_db_admin_owned,
 EXISTS(SELECT 1 FROM pg_database WHERE datname=$1 AND datallowconn) AS legacy_db_allows_connection,
 EXISTS(SELECT 1 FROM pg_database WHERE datname=$2) AS g2_db_exists,
 EXISTS(SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
  WHERE datname=$2 AND rolname=$3) AS g2_db_admin_owned,
 EXISTS(SELECT 1 FROM pg_database WHERE datname=$2 AND datallowconn) AS g2_db_allows_connection,
 EXISTS(SELECT 1 FROM pg_database WHERE datname='template0') AS template0_exists,
 EXISTS(SELECT 1 FROM pg_database WHERE datname='template0' AND datistemplate) AS template0_is_template,
 EXISTS(SELECT 1 FROM pg_database d CROSS JOIN LATERAL
  aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a
  WHERE datname=$1 AND a.grantee=0 AND a.privilege_type='CONNECT') AS legacy_public_connect,
 EXISTS(SELECT 1 FROM pg_database d CROSS JOIN LATERAL
  aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a
  WHERE datname=$2 AND a.grantee=0 AND a.privilege_type='CONNECT') AS g2_public_connect,
 EXISTS(SELECT 1 FROM pg_database d JOIN pg_roles r ON r.rolname=$4
  WHERE datname=$2 AND has_database_privilege(r.oid,d.oid,'CONNECT')) AS legacy_role_connect_g2,
 EXISTS(SELECT 1 FROM pg_database d JOIN pg_roles r ON r.rolname=$5
  WHERE datname=$1 AND has_database_privilege(r.oid,d.oid,'CONNECT')) AS g2_role_connect_legacy
"""
SOURCE_PRIVILEGES = """
SELECT
 EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl,acldefault('r',c.relowner))) a
  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
  AND a.grantee=0 AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE')) AS public_table_privilege,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='auth_lookup_founder_by_phone_hash') AS phone_lookup_exists,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='auth_lookup_session_by_token_hash') AS session_lookup_exists,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
  WHERE n.nspname='public' AND p.proname='auth_lookup_founder_by_phone_hash'
  AND a.grantee=0 AND a.privilege_type='EXECUTE') AS phone_lookup_public_execute,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
  WHERE n.nspname='public' AND p.proname='auth_lookup_session_by_token_hash'
  AND a.grantee=0 AND a.privilege_type='EXECUTE') AS session_lookup_public_execute,
 EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  JOIN pg_roles r ON r.rolname=$1 WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
  AND has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) AS g2_table_privilege,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  JOIN pg_roles r ON r.rolname=$1 WHERE n.nspname='public'
  AND p.proname IN ('auth_lookup_founder_by_phone_hash','auth_lookup_session_by_token_hash')
  AND has_function_privilege(r.oid,p.oid,'EXECUTE')) AS g2_lookup_execute
"""
EXTENSIONS = """
SELECT
 EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='vector') AS vector_available,
 EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='pgcrypto') AS pgcrypto_available,
 EXISTS(SELECT 1 FROM pg_extension WHERE extname='vector') AS vector_installed,
 EXISTS(SELECT 1 FROM pg_extension WHERE extname='pgcrypto') AS pgcrypto_installed
"""
TABLE_KIND = """
SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname=$1) THEN 'absent'
 WHEN EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='public' AND c.relname=$1
 AND c.relkind='r' AND r.rolname=$2 AND NOT c.relrowsecurity AND NOT c.relhasrules
 AND NOT EXISTS(SELECT 1 FROM pg_inherits WHERE inhparent=c.oid OR inhrelid=c.oid)
 AND NOT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
  AND (a.attgenerated<>'' OR a.atttypid NOT IN ('text'::regtype,'varchar'::regtype)))
 AND ARRAY(SELECT a.attname::text FROM pg_attribute a WHERE a.attrelid=c.oid
  AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attname::text)=$3::text[]) THEN 'known'
 ELSE 'other' END
"""
STAGES = {"plan", "source", "source_roles", "source_databases", "source_privileges",
          "source_extensions", "legacy", "g2", "complete"}
STATES = {"absent", "known", "other", "active", "older_active", "held", "boot_shape",
          "skipped", "unreadable", "complete", "blocked"}
SQLSTATE_CLASSES = {"08", "0A", "22", "25", "28", "3D", "42", "53", "55", "57", "58", "XX"}


def emit(stage, facts):
    # Never serialize arbitrary SQL values, credentials, raw exceptions or row data.
    assert stage in STAGES
    assert all(type(v) is bool or (type(v) is str and v in STATES | SQLSTATE_CLASSES)
               for v in facts.values())
    print("AUTH_G2_DIAGNOSTIC " + json.dumps({"stage": stage, **facts}, sort_keys=True), flush=True)


def closed_error(exc):
    code = getattr(exc, "sqlstate", None)
    return code[:2] if type(code) is str and code[:2] in SQLSTATE_CLASSES else "other"


async def readonly_connect(url):
    return await asyncpg.connect(
        host=url.host, port=url.port or 5432, user=url.username, password=url.password,
        database=url.database, ssl=url.query.get("ssl", "require"), timeout=3,
        command_timeout=2, server_settings={"default_transaction_read_only": "on"},
    )


async def identity(conn, db):
    return bool(await conn.fetchval(
        "SELECT current_user=$1 AND current_database()=$2 "
        "AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999 "
        "AND current_setting('transaction_read_only')='on'", ADMIN, db))


async def bool_row(conn, query, *args):
    row = dict(await conn.fetchrow(query, *args))
    if not row or any(type(value) is not bool for value in row.values()):
        raise RuntimeError("Unexpected catalog projection")
    return row


async def metadata(url, db, marker, *, g2):
    conn = await readonly_connect(url)
    try:
        async with conn.transaction(readonly=True):
            if not await identity(conn, db):
                return {"identity": False, "marker": "unreadable", "head": "unreadable"}
            facts = {"identity": True, **await bool_row(conn, EXTENSIONS)}
            expected_cols = ["boot", "generation", "mode"] if g2 else ["boot", "mode"]
            facts["marker"] = await conn.fetchval(TABLE_KIND, marker, ADMIN, expected_cols)
            if facts["marker"] == "known":
                # Exact fixed protected control-table names, only boolean projections.
                if g2:
                    row = await conn.fetchrow("""SELECT count(*)=1 AND COALESCE(bool_and(mode=$1 AND generation=$2),false)
                        AS lineage, COALESCE(bool_and(boot='held'),false) AS held,
                        COALESCE(bool_and(boot ~ '^[a-f0-9]{64}$'),false) AS boot_shape
                        FROM ONLY public.sahayak_auth_test_install_g2""", MODE, GENERATION)
                else:
                    row = await conn.fetchrow("""SELECT count(*)=1 AND COALESCE(bool_and(mode=$1),false)
                        AS lineage, COALESCE(bool_and(boot='held'),false) AS held,
                        COALESCE(bool_and(boot ~ '^[a-f0-9]{64}$'),false) AS boot_shape
                        FROM ONLY public.sahayak_auth_test_install""", MODE)
                facts["marker"] = "known" if row["lineage"] else "other"
                facts["boot"] = "held" if row["held"] else "boot_shape" if row["boot_shape"] else "other"
            facts["head"] = await conn.fetchval(TABLE_KIND, "alembic_version", ADMIN, ["version_num"])
            if facts["head"] == "known":
                facts["head"] = await conn.fetchval("""SELECT CASE
                    WHEN count(*)=1 AND COALESCE(bool_and(version_num=$1),false) THEN 'active'
                    WHEN count(*)=1 AND COALESCE(bool_and(version_num=ANY($2::text[])),false) THEN 'older_active'
                    ELSE 'other' END FROM ONLY public.alembic_version""", HEAD, sorted(ACTIVE_REVISIONS))
            facts["other_public_relations"] = bool(await conn.fetchval("""SELECT EXISTS(
                SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
                AND c.relname NOT IN ($1,'alembic_version'))""", marker))
            return facts
    finally:
        conn.terminate()


async def diagnose(env):
    stage = "plan"
    conn = None
    try:
        async with asyncio.timeout(20):
            source, admin, _, _, _, _ = plan(env)
            emit(stage, {"validated": True})
            stage = "source"
            conn = await readonly_connect(source)
            async with conn.transaction(readonly=True):
                valid = await identity(conn, SOURCE_DB)
                emit(stage, {"identity": valid})
                if not valid:
                    return
                stage = "source_roles"
                roles = await bool_row(conn, CATALOG_ROLES, ADMIN, LEGACY_ROLE, ROLE)
                emit(stage, roles)
                stage = "source_databases"
                dbs = await bool_row(conn, DATABASES, LEGACY_DB, DB, ADMIN, LEGACY_ROLE, ROLE)
                emit(stage, dbs)
                stage = "source_privileges"
                emit(stage, await bool_row(conn, SOURCE_PRIVILEGES, ROLE))
                stage = "source_extensions"
                emit(stage, await bool_row(conn, EXTENSIONS))
            conn.terminate()
            conn = None
            for stage, db, marker, is_g2, prefix in (
                ("legacy", LEGACY_DB, "sahayak_auth_test_install", False, "legacy"),
                ("g2", DB, MARKER, True, "g2"),
            ):
                # Never connect to an unknown owner/disabled database. No adoption.
                if not (dbs[prefix + "_db_exists"] and dbs[prefix + "_db_admin_owned"]
                        and dbs[prefix + "_db_allows_connection"]):
                    emit(stage, {"state": "skipped"})
                    continue
                try:
                    emit(stage, await metadata(admin.set(database=db), db, marker, g2=is_g2))
                except Exception as exc:
                    emit(stage, {"state": "unreadable", "error_class": closed_error(exc)})
            emit("complete", {"state": "complete"})
    except Exception as exc:
        emit(stage, {"state": "blocked", "error_class": closed_error(exc)})
    finally:
        if conn is not None:
            conn.terminate()


def main():
    asyncio.run(diagnose(dict(os.environ)))
    # Even a complete diagnosis cannot become Live or serve a request.
    sys.exit(1)


if __name__ == "__main__":
    main()
