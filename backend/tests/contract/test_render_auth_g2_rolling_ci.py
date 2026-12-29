"""Real three-process auth overlap on the exact disposable GitHub PG16 service."""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import os
import secrets
import subprocess
import sys
from importlib import import_module
from pathlib import Path

import asyncpg
import pytest
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[3]
RENDER = ROOT / "deploy" / "render"
LEGACY_COMMIT = "6a9cbd521c83fe979f1a69b0f7b1c080ed129eb8"
CI_ADMIN = "postgresql+asyncpg://postgres:postgres@127.0.0.1:5432/sahayakai"
CI_RUNTIME = "postgresql+asyncpg://sahayak_app:sahayak_app_dev@127.0.0.1:5432/sahayakai"
CI_GATE = os.getenv("GITHUB_ACTIONS") == "true" and os.getenv("RUN_LIVE_DB_TESTS") == "1"
ORIGIN = "http://127.0.0.1:18000"

# The ordinary pytest session forces the legacy provider aliases to "mock";
# neither deployed Render ingress accepts any legacy provider alias at all.
LEGACY_MOCK_ALIASES = frozenset({"ASR_PROVIDER","TTS_PROVIDER","LLM_PROVIDER","VLM_PROVIDER"})
WORKER_HOLD_STAGES = frozenset({"imports","app_import","request_loop"})
WORKER_HOLD_CLASSES = frozenset({
    "RuntimeError","ImportError","ModuleNotFoundError","OSError","ValueError","TypeError",
    "KeyError","AttributeError","AssertionError","JSONDecodeError","TimeoutError",
    "PermissionError","SystemExit","OtherError",
})


def isolated_worker_environment(inherited, generation):
    # Never copy provider credentials even into a disposable worker. The only
    # tolerated nonempty provider configuration is conftest's four mock aliases.
    if any(inherited.get(k) not in (None,"","mock") for k in LEGACY_MOCK_ALIASES):
        raise RuntimeError("Disposable worker inherited non-mock provider alias")
    if any(inherited.get(k) for k in generation.PROVIDER_CONFIG if k not in LEGACY_MOCK_ALIASES):
        raise RuntimeError("Disposable worker inherited provider configuration")
    excluded=set(generation.PROVIDER_CONFIG)|set(generation.OFF_FLAGS)
    env={k:v for k,v in inherited.items() if not k.startswith("RENDER_") and k not in excluded}
    env.update(dict.fromkeys(generation.OFF_FLAGS,"false"))
    env.update(generation.TEST_FIXED)
    assert all(k not in env for k in generation.PROVIDER_CONFIG)
    assert all(env[k]=="false" for k in generation.OFF_FLAGS)
    assert all(env[k]=="mock" for k in ("ASR_MODEL","TTS_MODEL","LLM_MODEL","VLM_MODEL"))
    return env

# Private subprocess protocol, never print tokens, credentials, or database rows.
# The actual old and new ASGI applications handle every request, not a mocked route.
WORKER = r'''
import asyncio, json, sys
from http.cookies import SimpleCookie

def held(stage,exc):
    # Only a closed stage and allowlisted exception class. Never emit message,
    # traceback, request, environment, authentication, DB credentials or rows.
    name=type(exc).__name__
    if name not in {"RuntimeError","ImportError","ModuleNotFoundError","OSError","ValueError","TypeError",
                    "KeyError","AttributeError","AssertionError","JSONDecodeError","TimeoutError",
                    "PermissionError","SystemExit"}:
        name="OtherError"
    print("ROLLING_HOLD:"+json.dumps({"stage":stage,"class":name}),flush=True)
    raise SystemExit(70) from None

try:
    import httpx
except Exception as exc:
    held("imports",exc)
try:
    from auth_test import app
except (Exception,SystemExit) as exc:
    held("app_import",exc)

async def main():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app,raise_app_exceptions=False),
                                 base_url="http://127.0.0.1:18000") as client:
        for line in sys.stdin:
            request=json.loads(line)
            client.cookies.clear()
            response=await client.request(request["method"],request["path"],
                        headers=request["headers"],json=request.get("body"))
            out={"status": response.status_code}
            if response.status_code in (200,201):
                data=response.json()
                if request["path"]=="/v1/auth/login":
                    jar=SimpleCookie()
                    for cookie in response.headers.get_list("set-cookie"): jar.load(cookie)
                    out["cookie"]="; ".join(f"{key}={value.value}" for key,value in jar.items())
                    out["csrf"]=data["csrf_token"]
                    out["owner"]=data["founder_id"]
                elif request["path"]=="/v1/auth/me": out["owner"]=data["id"]
                elif request["path"]=="/v1/venture-cases" and request["method"]=="GET":
                    out["labels"]=[item["label"] for item in data["cases"]]
                elif request["path"]=="/ready": out["generation"]=data["generation"]
                elif request["path"]=="/v1/auth/logout": out["logged_out"]=data["logged_out"]
            print("ROLLING_PROOF:"+json.dumps(out),flush=True)
try:
    asyncio.run(main())
except (Exception,SystemExit) as exc:
    held("request_loop",exc)
'''


class Worker:
    def __init__(self, process):
        self.process = process

    @classmethod
    async def start(cls, env):
        return cls(await asyncio.create_subprocess_exec(
            sys.executable, "-B", "-c", WORKER, cwd=ROOT / "backend", env=env,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        ))

    async def request(self, path, status, *, method="GET", auth=None, body=None, csrf=True):
        headers = {"Origin": ORIGIN, "X-Sahayak-Audience": "adult"}
        if auth:
            headers["Cookie"] = auth["cookie"]
            if csrf:
                headers["X-CSRF-Token"] = auth["csrf"]
        req = json.dumps({"path": path, "method": method, "headers": headers, "body": body})
        self.process.stdin.write((req + "\n").encode())
        await self.process.stdin.drain()
        async with asyncio.timeout(30):
            while True:
                line = await self.process.stdout.readline()
                if not line:
                    code=await self.process.wait()
                    raise AssertionError(f"Disposable ASGI process exited: code={code}")
                if line.startswith(b"ROLLING_HOLD:"):
                    hold=json.loads(line.removeprefix(b"ROLLING_HOLD:"))
                    assert set(hold)=={"stage","class"}
                    assert hold["stage"] in WORKER_HOLD_STAGES and hold["class"] in WORKER_HOLD_CLASSES
                    raise AssertionError(f"Disposable ASGI process held: {hold['stage']} / {hold['class']}")
                if line.startswith(b"ROLLING_PROOF:"):
                    result = json.loads(line.removeprefix(b"ROLLING_PROOF:"))
                    assert result["status"] in ((status,) if isinstance(status, int) else status), (
                        path, result["status"]
                    )
                    return result

    async def close(self):
        if self.process.returncode is None:
            self.process.stdin.close()
            try:
                await asyncio.wait_for(self.process.wait(), 10)
            except TimeoutError:
                self.process.kill()
                await self.process.wait()


def test_rolling_worker_env_excludes_pytest_mock_legacy_provider_aliases(monkeypatch):
    monkeypatch.syspath_prepend(str(RENDER))
    m=import_module("auth_test_bootstrap")
    inherited={**dict.fromkeys(LEGACY_MOCK_ALIASES,"mock"),
               **dict.fromkeys(m.OFF_FLAGS,"true"),
               "RENDER_AUTH_TEST_PHONE_DIGEST_A":"stale-synthetic","PATH":"/synthetic"}
    env=isolated_worker_environment(inherited,m)
    assert all(k not in env for k in m.PROVIDER_CONFIG)
    assert all(env[k]=="false" for k in m.OFF_FLAGS)
    assert "RENDER_AUTH_TEST_PHONE_DIGEST_A" not in env and env["PATH"]=="/synthetic"
    assert all(env[k]=="mock" for k in ("ASR_MODEL","TTS_MODEL","LLM_MODEL","VLM_MODEL"))
    with pytest.raises(RuntimeError,match="non-mock provider alias"):
        isolated_worker_environment({**inherited,"ASR_PROVIDER":"not-mock"},m)
    with pytest.raises(RuntimeError,match="inherited provider configuration"):
        isolated_worker_environment({**inherited,"OPENAI_API_KEY":"synthetic-credential"},m)


@pytest.mark.live_db
@pytest.mark.skipif(not CI_GATE, reason="Exact ephemeral GitHub Actions PG16 fixture only")
@pytest.mark.asyncio
async def test_real_installed_g2_rolling_overlap_ci(monkeypatch, tmp_path):
    assert os.getenv("CI") == "true"
    assert os.getenv("DATABASE_ADMIN_URL") == CI_ADMIN and os.getenv("DATABASE_URL") == CI_RUNTIME
    assert all(os.getenv(k) == "mock" for k in ("ASR_MODEL", "TTS_MODEL", "LLM_MODEL", "VLM_MODEL"))
    monkeypatch.syspath_prepend(str(RENDER))
    m = import_module("auth_test_bootstrap")
    a = import_module("auth_test_g2_source_acl")
    # Use the exact deployed legacy ingress and provisioning code, not a
    # rewritten mock. CI fetches only this exact pinned public commit.
    old_dir = tmp_path / "legacy"
    old_dir.mkdir()
    for name, blob in (
        ("auth_test.py", "f06ca5c820dc52c3aa5381911d8105fd195c5902"),
        ("auth_test_bootstrap.py", "a7b1e5f42ad2c0c3053aa0bf749080662218f3c0"),
    ):
        spec = f"{LEGACY_COMMIT}:deploy/render/{name}"
        assert subprocess.check_output(["git", "rev-parse", spec], cwd=ROOT).decode().strip() == blob
        (old_dir / name).write_bytes(subprocess.check_output(["git", "show", spec], cwd=ROOT))
    import importlib.util
    spec = importlib.util.spec_from_file_location("legacy_g2_provisioning", old_dir / "auth_test_bootstrap.py")
    old = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(old)
    static = tmp_path / "static"
    static.mkdir()
    for name in ("index.html", "sw.js", "manifest.webmanifest", "registerSW.js"):
        (static / name).write_text("synthetic proof only")
    admin_pw, legacy_pw, app_pw, base, pass_a, pass_b = (secrets.token_hex(32) for _ in range(6))
    old_marker = secrets.token_hex(32)
    old_key = hmac.digest(
        base.encode(), ("auth-test-g2-boot:" + old_marker).encode(), "sha256").hex()
    runtime_pw = hmac.digest(
        app_pw.encode(), b"sahayak-auth-test-g2-runtime-password", "sha256").hex()
    dbs = (m.SOURCE_DB, m.LEGACY_DB, m.DB)
    role_names = (m.ADMIN, m.LEGACY_ROLE, m.ROLE)
    links, workers, made_roles, made_dbs = [], [], [], []

    async def connect(db, role, password):
        c = await asyncpg.connect(host="127.0.0.1", port=5432, database=db, user=role,
                                  password=password, ssl="disable", timeout=5, command_timeout=15)
        links.append(c)
        return c

    root = await connect("sahayakai", "postgres", "postgres")
    try:
        assert await root.fetchval("""SELECT current_user='postgres' AND current_database()='sahayakai'
            AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999
            AND (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)""")
        assert await root.fetchval(a.ROLE_SAFE, "sahayak_app")
        assert not await root.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=ANY($1::text[]))",
                                       list(role_names))
        assert not await root.fetchval("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=ANY($1::text[]))",
                                       list(dbs))
        for name, attrs, password in (
            (m.ADMIN, "LOGIN CREATEDB CREATEROLE NOINHERIT NOSUPERUSER NOBYPASSRLS", admin_pw),
            (m.LEGACY_ROLE, "LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS", legacy_pw),
        ):
            await root.execute(f"CREATE ROLE {name} {attrs} PASSWORD '{password}'")
            made_roles.append((name, await root.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", name)))
        for db in dbs:
            await root.execute(f"CREATE DATABASE {db} OWNER {m.ADMIN} TEMPLATE template0")
            made_dbs.append((db, await root.fetchval("SELECT oid FROM pg_database WHERE datname=$1", db)))
        anchor = await connect(m.SOURCE_DB, m.ADMIN, admin_pw)
        # A role created by the actual admin can be managed by that same role
        # under PG16; unlike creating it as superuser then elevating admin.
        await anchor.execute(f"CREATE ROLE {m.ROLE} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS PASSWORD '{runtime_pw}'")
        made_roles.append((m.ROLE, await root.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", m.ROLE)))
        await root.execute(f"""REVOKE CONNECT ON DATABASE {m.LEGACY_DB} FROM PUBLIC,{m.ROLE};
            GRANT CONNECT ON DATABASE {m.LEGACY_DB} TO {m.LEGACY_ROLE};
            REVOKE CONNECT ON DATABASE {m.DB} FROM PUBLIC,sahayak_app,{m.LEGACY_ROLE};""")
        await anchor.execute("""CREATE TABLE public.sahayak_render_preview_install(mode text PRIMARY KEY);
            INSERT INTO public.sahayak_render_preview_install VALUES ('fictional-read-only-v1');
            CREATE TABLE public.alembic_version(version_num varchar(32) PRIMARY KEY);
            INSERT INTO public.alembic_version VALUES ('0006_written_quotes_and_barriers');
            CREATE TABLE public.founders(id uuid,display_name varchar(120),preferred_language varchar(10),
                password_hash text,pin_hash text,pin_failed_attempts integer,pin_locked_until timestamptz,
                practice_mode_enabled boolean,phone_hash text);
            CREATE TABLE public.sentinel(id integer PRIMARY KEY); INSERT INTO public.sentinel VALUES (123);""")
        migration = (ROOT / "backend/alembic/versions/0001_initial_schema_and_rls.py").read_text()
        prefix = "CREATE OR REPLACE FUNCTION auth_lookup_founder_by_phone_hash"
        await anchor.execute(prefix + migration.split(prefix, 1)[1].split("$$;", 1)[0] + "$$;")
        await anchor.execute("""REVOKE EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) TO sahayak_app;""")
        v1 = await connect(m.LEGACY_DB, m.ADMIN, admin_pw)
        await v1.execute("""CREATE TABLE public.sentinel(id integer PRIMARY KEY); INSERT INTO public.sentinel VALUES (456);""")
        pg_extension = await connect(m.DB, "postgres", "postgres")
        await pg_extension.execute("CREATE EXTENSION vector; CREATE EXTENSION pgcrypto;")
        g2 = await connect(m.DB, m.ADMIN, admin_pw)
        await g2.execute("""CREATE TABLE public.sahayak_auth_test_install_g2
            (mode text PRIMARY KEY CHECK(mode='authenticated-test-v1'),
            generation text NOT NULL CHECK(generation='g2'),boot text NOT NULL);
            INSERT INTO public.sahayak_auth_test_install_g2 VALUES ('authenticated-test-v1','g2','held');
            REVOKE ALL ON public.sahayak_auth_test_install_g2 FROM PUBLIC,sahayak_app,sahayak_auth_test_app;""")
        source = make_url(CI_ADMIN).set(database=m.SOURCE_DB, username=m.ADMIN, password=admin_pw, query={"ssl":"disable"})
        installed = source.set(database=m.DB)
        runtime = installed.set(username=m.ROLE, password=runtime_pw)
        # Actual prior provisioning against an independently owned empty test
        # database only. Preinstalled extensions emulate managed availability.
        await old.prepare(source, installed, runtime, old_marker, old_key, (pass_a,pass_b))

        async def snapshot():
            # Compare catalog grants + protected synthetic identities and
            # business rows; auth session/logout audit writes are intentional.
            private_snapshot = (
                await anchor.fetchrow(a.PHONE_METADATA),
                await anchor.fetch("SELECT proname,proacl,proowner FROM pg_proc WHERE pronamespace='public'::regnamespace ORDER BY proname,oid"),
                await g2.fetch("SELECT proname,proacl,proowner,prosrc FROM pg_proc WHERE pronamespace='public'::regnamespace ORDER BY proname,oid"),
                await root.fetch("SELECT rolname,rolpassword,rolcanlogin,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolinherit,rolreplication FROM pg_authid WHERE rolname=ANY($1::text[]) ORDER BY rolname",list(role_names)),
                await anchor.fetch("SELECT * FROM public.sentinel"),
                await v1.fetch("SELECT * FROM public.sentinel"),
                await g2.fetch("SELECT * FROM public.sahayak_auth_test_install_g2"),
                await g2.fetch("SELECT relname,COALESCE(relacl,acldefault('r',relowner)) AS effective_acl,relowner FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','m','f') ORDER BY relname"),
                await root.fetch("SELECT datname,datacl,datdba,datallowconn FROM pg_database WHERE datname=ANY($1::text[]) ORDER BY datname", list(dbs)),
                await pg_extension.fetch("SELECT id,phone_hash,password_hash,permission_epoch,erased_at FROM public.founders ORDER BY id"),
                await pg_extension.fetch("SELECT id,founder_id,label,case_revision FROM public.venture_cases ORDER BY id"),
                await pg_extension.fetch("SELECT id,status FROM public.orders ORDER BY id"),
                await pg_extension.fetch("SELECT id,stock_on_hand FROM public.inventory_stock ORDER BY id"),
            )
            # No private rows or verifier hashes in pytest failure output.
            return hashlib.sha256(repr(private_snapshot).encode()).hexdigest()

        async def worker(name, key, digests=None, *, legacy=False):
            barrier=tmp_path / (name+".jsonl")
            barrier.touch()
            env=isolated_worker_environment(os.environ,m)
            env.update(RENDER_AUTH_TEST_MODE=m.MODE, RENDER_AUTH_TEST_BOOTSTRAPPED=m.MODE,
                RENDER_AUTH_TEST_GENERATION=m.GENERATION, RENDER_AUTH_TEST_BOOT=old_marker,
                DATABASE_ADMIN_URL="", DATABASE_URL=runtime.render_as_string(hide_password=False),
                CORS_ORIGINS=ORIGIN, JWT_SECRET_KEY=key, REVOCATION_BARRIER_PATH=str(barrier),
                RENDER_LOCAL_DISPOSABLE_SMOKE="true", RENDER_EXTERNAL_URL=ORIGIN,
                STAGING_STATIC_DIR=str(static), PYTHONDONTWRITEBYTECODE="1",
                PYTHONPATH=os.pathsep.join(map(str,([old_dir] if legacy else [])+[ROOT/"backend", RENDER])))
            if digests:
                env.update(dict(zip(m.PHONE_DIGEST_FIELDS,digests,strict=True)))
            w=await Worker.start(env)
            workers.append(w)
            assert (await w.request("/ready",200))["generation"]=="g2"
            return w,barrier

        async def login(w,i):
            result=await w.request("/v1/auth/login",200,method="POST",
                body={"phone":m.ACCOUNT_IDS[i],"password":(pass_a,pass_b)[i]})
            assert result["owner"]==str(m.FOUNDERS[i])
            return result

        wa,_=await worker("old",old_key,legacy=True)
        aa=await login(wa,0)
        assert (await wa.request("/v1/auth/me",200,auth=aa))["owner"]==str(m.FOUNDERS[0])
        await wa.request("/v1/venture-cases",(200,201),method="POST",auth=aa,body={"label":"Test rolling record"})
        baseline=await snapshot()
        marker,digests=await m.inspect_installed_g2(source,installed,runtime,base,(pass_a,pass_b))
        assert marker==old_marker
        assert await snapshot()==baseline
        wb,b_barrier=await worker("candidate-b",secrets.token_hex(32),digests)
        assert (await wa.request("/ready",200))["generation"]=="g2"
        assert (await wa.request("/v1/auth/me",200,auth=aa))["owner"]==str(m.FOUNDERS[0])
        await wb.request("/v1/auth/me",401,auth=aa)
        ba,bb=await login(wb,0),await login(wb,1)
        await wa.request("/v1/auth/me",401,auth=ba)
        assert "Test rolling record" in (await wb.request("/v1/venture-cases",200,auth=ba))["labels"]
        assert "Test rolling record" not in (await wb.request("/v1/venture-cases",200,auth=bb))["labels"]
        await wb.request("/v1/auth/logout",403,method="POST",auth=ba,csrf=False)
        assert (await wb.request("/v1/auth/logout",200,method="POST",auth=ba))["logged_out"]
        await wb.request("/v1/auth/me",401,auth=ba)
        assert await snapshot()==baseline
        # Second new boot must not retire candidate B or rewrite any installed
        # metadata. The old cookie also cannot be resurrected in C.
        marker2,digests2=await m.inspect_installed_g2(source,installed,runtime,base,(pass_a,pass_b))
        assert marker2==marker and digests2==digests
        wc,c_barrier=await worker("candidate-c",secrets.token_hex(32),digests2)
        await wb.request("/ready",200)
        await wa.request("/ready",200)
        assert (await wa.request("/v1/auth/me",200,auth=aa))["owner"]==str(m.FOUNDERS[0])
        assert (await wb.request("/v1/auth/me",200,auth=bb))["owner"]==str(m.FOUNDERS[1])
        for auth in (aa,ba,bb):
            await wc.request("/v1/auth/me",401,auth=auth)
        ca=await login(wc,0)
        await wb.request("/v1/auth/me",401,auth=ca)
        assert "Test rolling record" in (await wc.request("/v1/venture-cases",200,auth=ca))["labels"]
        await wc.request("/v1/auth/logout",200,method="POST",auth=ca)
        await wc.request("/v1/auth/me",401,auth=ca)
        assert await snapshot()==baseline
        # Changed credential/marker/ACL hold instead of rekey or repair.
        for wrong_base,wrong_passwords in ((secrets.token_hex(32),(pass_a,pass_b)),(base,("wrong-password",pass_b))):
            with pytest.raises(RuntimeError):
                await m.inspect_installed_g2(source,installed,runtime,wrong_base,wrong_passwords)
            assert await snapshot()==baseline
        await anchor.execute("GRANT EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) TO PUBLIC")
        drifted=await snapshot()
        with pytest.raises(RuntimeError):
            await m.inspect_installed_g2(source,installed,runtime,base,(pass_a,pass_b))
        assert await snapshot()==drifted
        await anchor.execute("REVOKE EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) FROM PUBLIC")
        assert await snapshot()==baseline
        # Same-owner/security-definer function with altered body is not a
        # trusted lookup. No auto repair, even when its grants still match.
        original=await g2.fetchval("SELECT pg_get_functiondef('public.auth_lookup_session_by_token_hash(text)'::regprocedure)")
        altered=original.replace("WHERE s.session_token_hash=p_token_hash LIMIT 1;","WHERE s.session_token_hash=p_token_hash LIMIT 0;")
        assert altered!=original
        await g2.execute(altered)
        drifted=await snapshot()
        with pytest.raises(RuntimeError,match="Installed lookup definition mismatch"):
            await m.inspect_installed_g2(source,installed,runtime,base,(pass_a,pass_b))
        assert await snapshot()==drifted
        await g2.execute(original)
        assert await snapshot()==baseline
        await g2.execute("GRANT EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(text) TO PUBLIC")
        drifted=await snapshot()
        with pytest.raises(RuntimeError,match="Installed lookup grant mismatch"):
            await m.inspect_installed_g2(source,installed,runtime,base,(pass_a,pass_b))
        assert await snapshot()==drifted
        await g2.execute("REVOKE EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(text) FROM PUBLIC")
        assert await snapshot()==baseline
        await g2.execute("GRANT UPDATE ON public.alembic_version TO sahayak_auth_test_g2_app")
        drifted=await snapshot()
        with pytest.raises(RuntimeError,match="Installed relation grant mismatch"):
            await m.inspect_installed_g2(source,installed,runtime,base,(pass_a,pass_b))
        assert await snapshot()==drifted
        await g2.execute("REVOKE UPDATE ON public.alembic_version FROM sahayak_auth_test_g2_app")
        assert await snapshot()==baseline
        await g2.execute("UPDATE public.sahayak_auth_test_install_g2 SET boot='held'")
        held=await snapshot()
        with pytest.raises(RuntimeError):
            await m.inspect_installed_g2(source,installed,runtime,base,(pass_a,pass_b))
        assert await snapshot()==held
        await wc.request("/ready",503)
        await g2.execute("UPDATE public.sahayak_auth_test_install_g2 SET boot=$1",old_marker)
        assert await snapshot()==baseline
        for stale in (b_barrier,c_barrier):
            stale.unlink()
        await wb.request("/ready",503)
        await wc.request("/ready",503)
        await wa.request("/ready",200)
    finally:
        for w in reversed(workers):
            await w.close()
        for c in reversed(links):
            if c is not root and not c.is_closed():
                await c.close(timeout=5)
        try:
            for name,oid in reversed(made_dbs):
                assert await root.fetchval("SELECT oid FROM pg_database WHERE datname=$1",name)==oid
                await root.execute(f"DROP DATABASE {name}")
            for name,oid in reversed(made_roles):
                assert await root.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1",name)==oid
                await root.execute(f"DROP ROLE {name}")
        finally:
            await root.close()
