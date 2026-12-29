"""Exact disposable diagnostic image proof; no managed DB or network access.

Uses the cached PG16 image and one new internal network only. The synthetic
fixtures explicitly reproduce PostgreSQL default PUBLIC lookup EXECUTE,
missing g2 and partial g2. Assert catalog, ACL, marker and sentinel unchanged
after each diagnostic-only process exits nonzero. No credentials logged.
"""
from __future__ import annotations

import argparse
import json
import re
import secrets
import subprocess
import time

PG_IMAGE = "pgvector/pgvector:pg16"
SOURCE = "sahayakai_staging"
V1 = "sahayakai_auth_test"
G2 = "sahayakai_auth_test_g2"
ADMIN = "sahayak_stage_admin"
G2_ROLE = "sahayak_auth_test_g2_app"


def docker(args, *, stdin=None, allowed=(0,)):
    p = subprocess.run(["docker", *args], input=stdin, text=True, capture_output=True,
                       encoding="utf-8", errors="replace", check=False)
    assert p.returncode in allowed, f"Scoped Docker {args[0]} returned {p.returncode}"
    return p.stdout.strip()


def sql(db, script):
    return docker(["exec", "-i", pg, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1",
                   "-U", "postgres", "-d", db], stdin=script)


def snapshot(*, g2_open=False):
    cluster = sql(SOURCE, """SELECT jsonb_agg(to_jsonb(d) ORDER BY datname)
        FROM (SELECT datname,datdba,datallowconn,datacl
              FROM pg_database WHERE datname IN ('sahayakai_staging','sahayakai_auth_test','sahayakai_auth_test_g2')) d;
        SELECT jsonb_agg(to_jsonb(r) ORDER BY rolname) FROM (SELECT rolname,rolcanlogin,rolcreatedb,rolcreaterole,
          rolbypassrls,rolsuper,rolinherit,rolreplication FROM pg_roles
          WHERE rolname IN ('sahayak_stage_admin','sahayak_app','sahayak_auth_test_app','sahayak_auth_test_g2_app')) r;
        SELECT id FROM public.untouched_anchor;
        SELECT jsonb_agg(to_jsonb(p) ORDER BY proname) FROM (SELECT proname,proacl,proowner
            FROM pg_proc WHERE proname IN ('auth_lookup_founder_by_phone_hash','auth_lookup_session_by_token_hash')) p;
        """)
    legacy = sql(V1, """SELECT to_jsonb(m) FROM public.sahayak_auth_test_install m;
        SELECT version_num FROM public.alembic_version;
        SELECT id FROM public.untouched_legacy;
        SELECT relacl FROM pg_class WHERE oid='public.untouched_legacy'::regclass;""")
    g2 = sql(G2, """SELECT to_jsonb(m) FROM public.sahayak_auth_test_install_g2 m;
        SELECT version_num FROM public.alembic_version;
        SELECT id FROM public.untouched_g2;
        SELECT relacl FROM pg_class WHERE oid='public.untouched_g2'::regclass;""") if g2_open else ""
    return cluster, legacy, g2


def diagnose(stage, *, g2_open=False):
    before = snapshot(g2_open=g2_open)
    name = prefix + "-" + stage
    names.append(name)
    env = {
        "RENDER_AUTH_TEST_MODE": "authenticated-test-v1",
        "RENDER_AUTH_TEST_RECORDS": "true",
        "RENDER_LOCAL_DISPOSABLE_SMOKE": "true",
        "RENDER_EXTERNAL_URL": "http://127.0.0.1:10000",
        "RENDER_AUTH_TEST_SOURCE_ADMIN_URL": (
            f"postgresql://{ADMIN}:{admin_pw}@sahayak-auth-test-proof-db:5432/{SOURCE}"
        ),
        "RENDER_AUTH_TEST_APP_PASSWORD": app_pw,
        "RENDER_AUTH_TEST_PASSWORD_A": pass_a, "RENDER_AUTH_TEST_PASSWORD_B": pass_b,
        "JWT_SECRET_KEY": jwt, "APP_ENV": "staging", "STAGING_DEMO_ENABLED": "false",
        "ASR_MODEL": "mock", "TTS_MODEL": "mock", "LLM_MODEL": "mock", "VLM_MODEL": "mock",
        "ARENA_ALLOW_HEADER_OVERRIDE": "false", "REQUIRE_COOKIE_SESSION_AUTH": "true",
        "REQUIRE_EXPLICIT_AUDIENCE_GATE": "true", "EMERGENCY_STOP_WRITES": "true",
        "EMERGENCY_STOP_EGRESS": "true", "REVOCATION_BARRIER_REQUIRED": "true",
        "REVOCATION_BARRIER_PATH": "",
    }
    args = ["create", "--pull=never", "--name", name, "--network", net]
    for key, value in env.items():
        args.extend(["--env", f"{key}={value}"])
    docker([*args, cfg.image])
    docker(["start", name])
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        state = docker(["inspect", "--format", "{{.State.Running}}", name])
        if state == "false":
            break
        time.sleep(0.25)
    assert docker(["inspect", "--format", "{{.State.Running}}/{{.State.ExitCode}}", name]) == "false/1"
    assert docker(["inspect", "--format", "{{len .HostConfig.PortBindings}}", name]) == "0"
    log = docker(["logs", name])
    assert all(line.startswith("AUTH_G2_DIAGNOSTIC ") for line in log.splitlines())
    assert all(secret not in log for secret in (root_pw, admin_pw, app_pw, jwt, pass_a, pass_b))
    rows = [json.loads(line.removeprefix("AUTH_G2_DIAGNOSTIC ")) for line in log.splitlines()]
    assert len(rows) == 9, [(r["stage"], r.get("state")) for r in rows]
    assert rows[-1] == {"stage": "complete", "state": "complete"}
    facts = {row["stage"]: row for row in rows}
    assert facts["source"]["identity"] is True
    assert facts["source_privileges"]["phone_lookup_public_execute"] is True
    assert facts["source_privileges"]["session_lookup_public_execute"] is False
    assert facts["source_roles"]["admin_createrole"] is True
    assert facts["source_roles"]["legacy_role_safe"] is True
    assert facts["source_databases"]["legacy_public_connect"] is False
    assert facts["source_extensions"]["vector_available"] is True
    assert facts["legacy"]["marker"] == "known" and facts["legacy"]["head"] == "active"
    assert snapshot(g2_open=g2_open) == before
    return facts


def proof():
    sql(SOURCE, f"""
        CREATE ROLE {ADMIN} LOGIN CREATEDB CREATEROLE NOSUPERUSER NOBYPASSRLS PASSWORD '{admin_pw}';
        CREATE ROLE sahayak_app NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
        CREATE ROLE sahayak_auth_test_app LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
        ALTER DATABASE {SOURCE} OWNER TO {ADMIN};
        CREATE TABLE public.untouched_anchor(id integer PRIMARY KEY);
        INSERT INTO public.untouched_anchor VALUES (123);
        CREATE FUNCTION public.auth_lookup_founder_by_phone_hash(text) RETURNS int
          LANGUAGE sql SECURITY DEFINER AS $$ SELECT 42 $$;
        CREATE FUNCTION public.auth_lookup_session_by_token_hash(text) RETURNS int
          LANGUAGE sql SECURITY DEFINER AS $$ SELECT 7 $$;
        REVOKE EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(text) FROM PUBLIC;
        CREATE DATABASE {V1} OWNER {ADMIN} TEMPLATE template0;
        REVOKE CONNECT ON DATABASE {V1} FROM PUBLIC,sahayak_app;
        GRANT CONNECT ON DATABASE {V1} TO sahayak_auth_test_app;
    """)
    sql(V1, f"""
        SET ROLE {ADMIN};
        CREATE TABLE public.sahayak_auth_test_install(mode text PRIMARY KEY,boot text NOT NULL);
        INSERT INTO public.sahayak_auth_test_install VALUES ('authenticated-test-v1','{'a' * 64}');
        CREATE TABLE public.alembic_version(version_num varchar(32) PRIMARY KEY);
        INSERT INTO public.alembic_version VALUES ('0006_written_quotes_and_barriers');
        CREATE TABLE public.untouched_legacy(id integer PRIMARY KEY);
        INSERT INTO public.untouched_legacy VALUES (456);
    """)
    a = diagnose("absent")
    assert not a["source_databases"]["g2_db_exists"] and not a["source_roles"]["g2_role_exists"]
    assert a["g2"]["state"] == "skipped"
    assert sql(SOURCE, f"SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname='{G2}');") == "f"
    assert sql(SOURCE, f"SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='{G2_ROLE}');") == "f"
    sql(SOURCE, f"""
        CREATE ROLE {G2_ROLE} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
        CREATE DATABASE {G2} OWNER {ADMIN} TEMPLATE template0 ALLOW_CONNECTIONS false;
        REVOKE CONNECT ON DATABASE {G2} FROM PUBLIC,sahayak_app,sahayak_auth_test_app;
        GRANT CONNECT ON DATABASE {G2} TO {G2_ROLE};
    """)
    b = diagnose("disabled")
    assert b["source_databases"]["g2_db_exists"] and not b["source_databases"]["g2_db_allows_connection"]
    assert b["source_roles"]["g2_role_safe"] and b["source_privileges"]["g2_lookup_execute"]
    assert b["g2"]["state"] == "skipped"
    assert not b["source_databases"]["legacy_role_connect_g2"]
    assert not b["source_databases"]["g2_role_connect_legacy"]
    sql(SOURCE, f"ALTER DATABASE {G2} ALLOW_CONNECTIONS true; ALTER ROLE {ADMIN} NOCREATEDB;")
    sql(G2, f"""
        SET ROLE {ADMIN};
        CREATE TABLE public.sahayak_auth_test_install_g2(mode text PRIMARY KEY,generation text NOT NULL,boot text NOT NULL);
        INSERT INTO public.sahayak_auth_test_install_g2 VALUES ('authenticated-test-v1','g2','held');
        CREATE TABLE public.alembic_version(version_num varchar(32) PRIMARY KEY);
        INSERT INTO public.alembic_version VALUES ('unknown_revision');
        CREATE TABLE public.untouched_g2(id integer PRIMARY KEY);
        INSERT INTO public.untouched_g2 VALUES (789);
    """)
    c = diagnose("partial", g2_open=True)
    assert not c["source_roles"]["admin_createdb"]
    assert c["g2"]["marker"] == "known" and c["g2"]["boot"] == "held" and c["g2"]["head"] == "other"
    assert c["g2"]["other_public_relations"] is True
    print(json.dumps({"status": "PASS", "scenarios": ["absent", "disabled", "partial"],
                      "source_default_public_lookup_proved": True, "admin_missing_create_detected": True,
                      "cross_connect_denied": True, "catalog_acl_markers_sentinels_unchanged": True,
                      "diagnostic_only_exit": True, "published_ports": 0, "provider_calls": 0}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--disposable-only", action="store_true")
    parser.add_argument("--image", required=True)
    parser.add_argument("--id", required=True)
    cfg = parser.parse_args()
    if not cfg.disposable_only:
        parser.error("Explicit disposable-only approval required")
    assert re.fullmatch(r"sha256:[a-f0-9]{64}", cfg.id)
    assert docker(["image", "inspect", "--format", "{{.Id}}", cfg.image]) == cfg.id
    assert docker(["image", "inspect", "--format", "{{json .Config.Cmd}}", cfg.image]) == (
        '["python","/app/deploy/render/auth_test_g2_diagnostic.py"]'
    )
    docker(["image", "inspect", PG_IMAGE])
    prefix = "sahayak-g2-diagnostic-" + secrets.token_hex(6)
    net, pg = prefix + "-net", prefix + "-db"
    names = [pg]
    root_pw, admin_pw, app_pw, jwt, pass_a, pass_b = (secrets.token_hex(32) for _ in range(6))
    try:
        docker(["network", "inspect", net], allowed=(1,))
        docker(["container", "inspect", pg], allowed=(1,))
        docker(["network", "create", "--internal", net])
        docker(["run", "-d", "--pull=never", "--name", pg, "--network", net, "--network-alias",
                "sahayak-auth-test-proof-db", "--env", f"POSTGRES_DB={SOURCE}", "--env",
                f"POSTGRES_PASSWORD={root_pw}", PG_IMAGE])
        until = time.monotonic() + 60
        while time.monotonic() < until:
            r = subprocess.run(["docker", "exec", pg, "pg_isready", "-U", "postgres", "-d", SOURCE],
                               capture_output=True, check=False)
            if r.returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise RuntimeError("Fresh disposable PG unavailable")
        proof()
    finally:
        for name in reversed(names):
            assert name.startswith(prefix + "-")
            docker(["rm", "-f", name], allowed=(0, 1))
            docker(["container", "inspect", name], allowed=(1,))
        docker(["network", "rm", net], allowed=(0, 1))
        docker(["network", "inspect", net], allowed=(1,))
        print("Scoped diagnostic-only disposable containers and network removed.", flush=True)
