"""Disposable two-generation proof. Never connects to an existing/external DB.

Run from a reviewed checkout with exact locally built v1/g2 images and explicit
image IDs. One new internal network, one fresh PG16, two containers (no
published ports), generated synthetic credentials in memory, scoped cleanup.
"""
from __future__ import annotations

import argparse
import hmac
import json
import re
import secrets
import subprocess
import time
from http.cookies import SimpleCookie

ORIGIN = "http://127.0.0.1:10000"
A = "a1000000-0000-4000-8000-000000000001"
B = "a1000000-0000-4000-8000-000000000002"
PG_IMAGE = "pgvector/pgvector:pg16"
V1_DB, V1_ROLE = "sahayakai_auth_test", "sahayak_auth_test_app"
G2_DB, G2_ROLE = "sahayakai_auth_test_g2", "sahayak_auth_test_g2_app"
HTTP_SCRIPT = r"""
import sys,json,time,httpx
req=json.load(sys.stdin)
assert req['path'].startswith('/') and not req['path'].startswith('//')
start=time.monotonic()
with httpx.Client(trust_env=False,follow_redirects=False,timeout=6) as c:
    r=c.request(req['method'],'http://127.0.0.1:10000'+req['path'],
        headers=req['headers'],json=req.get('body'))
    try: body=r.json()
    except ValueError: body=None
    print(json.dumps({'status':r.status_code,'body':body,
        'cookies':r.headers.get_list('set-cookie'),
        'elapsed_ms':round((time.monotonic()-start)*1000)}))
"""


def docker(args, *, input_text=None, allow_failure=False):
    p = subprocess.run(
        ["docker", *args], input=input_text, text=True, capture_output=True,
        encoding="utf-8", errors="replace", check=False,
    )
    if p.returncode and not allow_failure:
        # Never print subprocess stderr/arguments: they may contain test credentials.
        raise RuntimeError(f"Scoped Docker {args[0]} held ({p.returncode})")
    return p


def image_id(tag):
    return docker(["image", "inspect", "--format", "{{.Id}}", tag]).stdout.strip()


def sql(dbname, query, *, user="postgres", password=None, allowed=True):
    args = ["exec", "-i"]
    if password is not None:
        args += ["-e", f"PGPASSWORD={password}"]
    args += [pg, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", dbname]
    if password is not None:
        args += ["-h", "127.0.0.1"]
    p = docker(args, input_text=query, allow_failure=not allowed)
    if not allowed:
        assert p.returncode != 0
        # Failure is the exact CONNECT gate, not a wrong password or network issue;
        # that credential is also exercised successfully against its own DB.
        assert "permission denied for database" in p.stderr
        return None
    return p.stdout.strip()


def request(web, path, *, method="GET", auth=None, body=None, expected=None):
    headers = {"X-Sahayak-Audience": "adult", "Origin": ORIGIN}
    if auth:
        headers["Cookie"] = auth["cookie"]
        if method == "POST":
            headers["X-CSRF-Token"] = auth["csrf"]
    p = docker(["exec", "-i", web, "python", "-c", HTTP_SCRIPT],
               input_text=json.dumps({"method": method, "path": path, "headers": headers, "body": body}))
    result = json.loads(p.stdout)
    if expected is not None:
        allowed = (expected,) if isinstance(expected, int) else expected
        if result["status"] not in allowed:
            raise RuntimeError(f"Synthetic route {path} returned {result['status']}, expected {allowed}")
    return result


def login(web, account, password, owner):
    r = request(web, "/v1/auth/login", method="POST", body={"phone": account, "password": password}, expected=200)
    assert r["body"]["founder_id"] == owner
    jar = SimpleCookie()
    for cookie in r["cookies"]:
        jar.load(cookie)
    assert jar and isinstance(r["body"]["csrf_token"], str)
    auth = {"cookie": "; ".join(f"{key}={part.value}" for key, part in jar.items()),
            "csrf": r["body"]["csrf_token"]}
    assert request(web, "/v1/auth/me", auth=auth, expected=200)["body"]["id"] == owner
    return auth


def ready(web, generation, *, expected=200):
    r = request(web, "/ready", expected=expected)
    assert r["body"]["mode"] == "authenticated-test-v1"
    assert r["body"]["account_actions"] == "synthetic_login_logout_only"
    if generation == "g2":
        assert r["body"]["generation"] == "g2"
        assert r["elapsed_ms"] < 4000
    return r["elapsed_ms"]


def wait_ready(web, generation):
    until = time.monotonic() + 180
    while time.monotonic() < until:
        if docker(["inspect", "--format", "{{.State.Running}}", web]).stdout.strip() != "true":
            raise RuntimeError("Disposable web process exited before readiness")
        try:
            return ready(web, generation)
        except (RuntimeError, AssertionError, json.JSONDecodeError):
            time.sleep(1)
    raise RuntimeError("Disposable web readiness timed out")


def row_labels(web, auth):
    r = request(web, "/v1/venture-cases", auth=auth, expected=200)["body"]
    assert isinstance(r, dict) and set(r) == {"cases"} and isinstance(r["cases"], list)
    return {item["label"] for item in r["cases"]}


def boot_marker(dbname, marker):
    return sql(dbname, f"SELECT boot FROM public.{marker};")


def start_web(web, image, generation):
    env = {
        "RENDER_AUTH_TEST_MODE": "authenticated-test-v1",
        "RENDER_AUTH_TEST_RECORDS": "true",
        "RENDER_LOCAL_DISPOSABLE_SMOKE": "true",
        "RENDER_EXTERNAL_URL": ORIGIN,
        "RENDER_AUTH_TEST_SOURCE_ADMIN_URL": (
            f"postgresql://sahayak_stage_admin:{admin_pw}@sahayak-auth-test-proof-db:5432/sahayakai_staging"
        ),
        "RENDER_AUTH_TEST_APP_PASSWORD": app_pw,
        "RENDER_AUTH_TEST_PASSWORD_A": pass_a,
        "RENDER_AUTH_TEST_PASSWORD_B": pass_b,
        "JWT_SECRET_KEY": jwt,
        "APP_ENV": "staging",
        "STAGING_DEMO_ENABLED": "false",
        "ASR_MODEL": "mock", "TTS_MODEL": "mock", "LLM_MODEL": "mock", "VLM_MODEL": "mock",
        "ARENA_ALLOW_HEADER_OVERRIDE": "false", "REQUIRE_COOKIE_SESSION_AUTH": "true",
        "REQUIRE_EXPLICIT_AUDIENCE_GATE": "true", "EMERGENCY_STOP_WRITES": "true",
        "EMERGENCY_STOP_EGRESS": "true", "REVOCATION_BARRIER_REQUIRED": "true",
        "REVOCATION_BARRIER_PATH": "", "PORT": "10000",
    }
    args = ["create", "--pull=never", "--name", web, "--network", net]
    for k, value in env.items():
        args += ["--env", f"{k}={value}"]
    created.append(("container", web))
    docker([*args, image])
    docker(["start", web])
    return wait_ready(web, generation)


def proof():
    # First prove old true readiness + actual authorized fixture write.
    old_ms = start_web(old, cfg.v1_image, "v1")
    old_a = login(old, "0000000001", pass_a, A)
    assert row_labels(old, old_a) == {"Test A retail exercise"}
    assert row_labels(old, login(old, "0000000002", pass_b, B)) == {"Test B repair exercise"}
    old_label = "Test old generation preserved"
    request(old, "/v1/venture-cases", method="POST", auth=old_a, body={"label": old_label}, expected=(200, 201))
    assert old_label in row_labels(old, old_a)
    old_before = boot_marker(V1_DB, "sahayak_auth_test_install")
    assert re.fullmatch("[a-f0-9]{64}", old_before)

    new_ms = start_web(new, cfg.g2_image, "g2")
    new_before = boot_marker(G2_DB, "sahayak_auth_test_install_g2")
    assert re.fullmatch("[a-f0-9]{64}", new_before) and old_before != new_before
    assert boot_marker(V1_DB, "sahayak_auth_test_install") == old_before
    ready(old, "v1")
    ready(new, "g2")
    assert request(old, "/v1/auth/me", auth=old_a, expected=200)["body"]["id"] == A
    assert old_label in row_labels(old, old_a)
    request(new, "/v1/auth/me", auth=old_a, expected=401)
    new_a = login(new, "0000000001", pass_a, A)
    request(old, "/v1/auth/me", auth=new_a, expected=401)
    assert row_labels(new, new_a) == {"Test A retail exercise"}
    assert row_labels(new, login(new, "0000000002", pass_b, B)) == {"Test B repair exercise"}
    # The g2 ingress in-process record lease independently requires the exact new DB/role.
    new_label = "Test g2 isolated record"
    request(new, "/v1/venture-cases", method="POST", auth=new_a, body={"label": new_label}, expected=(200, 201))
    assert new_label in row_labels(new, new_a)
    assert new_label not in row_labels(old, old_a) and old_label not in row_labels(new, new_a)
    # Direct real postgres connections with each verified working runtime password.
    g2_pw = hmac.digest(app_pw.encode(), b"sahayak-auth-test-g2-runtime-password", "sha256").hex()
    assert sql(V1_DB, "SELECT current_user;", user=V1_ROLE, password=app_pw) == V1_ROLE
    assert sql(G2_DB, "SELECT current_user;", user=G2_ROLE, password=g2_pw) == G2_ROLE
    sql(G2_DB, "SELECT 1;", user=V1_ROLE, password=app_pw, allowed=False)
    sql(V1_DB, "SELECT 1;", user=G2_ROLE, password=g2_pw, allowed=False)
    # An old instance can reboot while the new one is up, without claiming g2.
    docker(["restart", old])
    old_restart_ms = wait_ready(old, "v1")
    assert boot_marker(V1_DB, "sahayak_auth_test_install") != old_before
    assert boot_marker(G2_DB, "sahayak_auth_test_install_g2") == new_before
    ready(new, "g2")
    assert request(new, "/v1/auth/me", auth=new_a, expected=200)["body"]["id"] == A
    request(old, "/v1/auth/me", auth=old_a, expected=401)
    old_a = login(old, "0000000001", pass_a, A)
    assert old_label in row_labels(old, old_a)
    old_after = boot_marker(V1_DB, "sahayak_auth_test_install")
    # Same for a g2 restart. Neither customer record crosses the boundary.
    docker(["restart", new])
    new_restart_ms = wait_ready(new, "g2")
    assert boot_marker(V1_DB, "sahayak_auth_test_install") == old_after
    # Rolling installed-g2 startup never mutates the generation marker.
    # Session invalidation instead comes from the fresh per-process key.
    assert boot_marker(G2_DB, "sahayak_auth_test_install_g2") == new_before
    ready(old, "v1")
    assert request(old, "/v1/auth/me", auth=old_a, expected=200)["body"]["id"] == A
    request(new, "/v1/auth/me", auth=new_a, expected=401)
    new_a = login(new, "0000000001", pass_a, A)
    assert new_label in row_labels(new, new_a) and old_label not in row_labels(new, new_a)
    assert old_label in row_labels(old, old_a) and new_label not in row_labels(old, old_a)
    # Deliberately hold only disposable g2's barrier; read exact key from PID1
    # environment in the same test container without printing any other values.
    barrier_script = r"""
from pathlib import Path
import sys
pairs=dict(x.split(b'=',1) for x in Path('/proc/1/environ').read_bytes().split(b'\0') if b'=' in x)
p=Path(pairs[b'REVOCATION_BARRIER_PATH'].decode())
assert p.name=='barrier.jsonl' and p.parent.parent==Path('/tmp') and p.parent.name.startswith('sahayak-auth-test-g2-')
q=p.with_name('barrier.held')
if sys.argv[1]=='hold':
    assert p.is_file() and not q.exists();p.rename(q)
else:
    assert q.is_file() and not p.exists();q.rename(p)
"""
    docker(["exec", new, "python", "-c", barrier_script, "hold"])
    try:
        barrier_ms = ready(new, "g2", expected=503)
        ready(old, "v1")
    finally:
        docker(["exec", new, "python", "-c", barrier_script, "restore"])
    ready(new, "g2")
    # Stop only the fresh disposable PG. The new health check still responds
    # 503 within the platform deadline rather than treating missing DB as ready.
    docker(["stop", pg])
    db_down_ms = ready(new, "g2", expected=503)
    docker(["start", pg])
    wait_pg()
    ready(old, "v1")
    ready(new, "g2")
    assert sql("sahayakai_staging", "SELECT id FROM public.untouched_anchor;") == "123"
    assert sql("sahayakai_staging", f"SELECT has_table_privilege('{G2_ROLE}','public.untouched_anchor','SELECT');") == "f"
    assert sql(V1_DB, "SELECT count(*) FROM public.venture_cases;") == "3"
    assert sql(G2_DB, "SELECT count(*) FROM public.venture_cases;") == "3"
    print(json.dumps({"status": "PASS", "v1_initial_ms": old_ms, "g2_initial_ms": new_ms,
        "v1_restart_ms": old_restart_ms, "g2_restart_ms": new_restart_ms,
        "g2_barrier_hold_ms": barrier_ms, "g2_db_down_ms": db_down_ms,
        "g2_with_v1_simultaneous_ready": True, "cross_connect_denied_both": True,
        "cross_cookie_denied_both": True, "old_new_restarts_isolated": True,
        "g2_marker_preserved_on_restart": True,
        "v1_records_preserved_g2_fresh_no_copy": True, "anchor_untouched": True,
        "business_rows_disposable_only": True, "provider_calls": 0}), flush=True)


def wait_pg():
    until = time.monotonic() + 60
    while time.monotonic() < until:
        if docker(["exec", pg, "pg_isready", "-U", "postgres", "-d", "sahayakai_staging"],
                  allow_failure=True).returncode == 0:
            return
        time.sleep(1)
    raise RuntimeError("Fresh disposable PG unavailable")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--disposable-only", action="store_true")
    parser.add_argument("--v1-image", required=True)
    parser.add_argument("--v1-id", required=True)
    parser.add_argument("--g2-image", required=True)
    parser.add_argument("--g2-id", required=True)
    cfg = parser.parse_args()
    if not cfg.disposable_only:
        parser.error("Explicit disposable-only approval required")
    for tag, expected in ((cfg.v1_image, cfg.v1_id), (cfg.g2_image, cfg.g2_id)):
        assert re.fullmatch("sha256:[a-f0-9]{64}", expected) and image_id(tag) == expected
    assert cfg.v1_id != cfg.g2_id
    image_id(PG_IMAGE)  # Existing local image only; never pull.
    suffix = secrets.token_hex(6)
    prefix = "sahayak-g2-proof-" + suffix
    net, pg, old, new = prefix + "-net", prefix + "-db", prefix + "-v1", prefix + "-g2"
    created = []
    admin_pw, root_pw, app_pw, jwt, pass_a, pass_b = (secrets.token_hex(32) for _ in range(6))
    assert len({admin_pw, root_pw, app_pw, jwt, pass_a, pass_b}) == 6
    try:
        assert docker(["network", "inspect", net], allow_failure=True).returncode != 0
        for name in (pg, old, new):
            assert docker(["container", "inspect", name], allow_failure=True).returncode != 0
        created.append(("network", net))
        docker(["network", "create", "--internal", net])
        created.append(("container", pg))
        docker(["run", "-d", "--pull=never", "--name", pg, "--network", net,
                "--network-alias", "sahayak-auth-test-proof-db",
                "--env", "POSTGRES_DB=sahayakai_staging",
                "--env", f"POSTGRES_PASSWORD={root_pw}", PG_IMAGE])
        wait_pg()
        sql("template1", "CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pgcrypto;")
        sql("sahayakai_staging", f"""
            CREATE ROLE sahayak_stage_admin LOGIN CREATEROLE CREATEDB NOSUPERUSER NOBYPASSRLS PASSWORD '{admin_pw}';
            CREATE ROLE sahayak_app NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
            ALTER DATABASE sahayakai_staging OWNER TO sahayak_stage_admin;
            CREATE TABLE public.untouched_anchor(id integer primary key);
            INSERT INTO public.untouched_anchor VALUES (123);
        """)
        proof()
    finally:
        # Only exact resources created by this process; no broad prune or original DB.
        for kind, name in reversed(created):
            assert name.startswith(prefix + "-")
            if kind == "container":
                docker(["rm", "-f", name], allow_failure=True)
                assert docker(["container", "inspect", name], allow_failure=True).returncode != 0
            else:
                docker(["network", "rm", name], allow_failure=True)
                assert docker(["network", "inspect", name], allow_failure=True).returncode != 0
        print("Scoped disposable containers and network removed.", flush=True)
