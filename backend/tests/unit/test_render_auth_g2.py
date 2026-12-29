"""Exact g2 startup and readiness constraints, no application startup or real I/O."""
import ast
import asyncio
import hmac
import os
import time
from importlib import import_module
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlalchemy.engine import make_url

from app.core import auth_test_records, revocation_barrier, security

RENDER = Path(__file__).resolve().parents[3] / "deploy" / "render"


@pytest.fixture
def modules(monkeypatch):
    monkeypatch.syspath_prepend(str(RENDER))
    return import_module("bootstrap"), import_module("auth_test_bootstrap")


def boot_env(bootstrap, generation):
    return {
        **generation.TEST_FIXED,
        "RENDER_AUTH_TEST_MODE": generation.MODE,
        "RENDER_LOCAL_DISPOSABLE_SMOKE": "true",
        "RENDER_EXTERNAL_URL": "http://127.0.0.1:18000",
        "RENDER_AUTH_TEST_SOURCE_ADMIN_URL": (
            f"postgresql://{generation.ADMIN}:{'a' * 40}@sahayak-auth-test-proof-db/"
            f"{generation.SOURCE_DB}"
        ),
        "RENDER_AUTH_TEST_APP_PASSWORD": "b" * 40,
        "JWT_SECRET_KEY": "c" * 40,
        **dict(zip(generation.PASSWORD_FIELDS, ("d" * 40, "e" * 40), strict=True)),
    }


def test_new_generation_is_source_pinned_and_runtime_secret_is_domain_separated(modules):
    bootstrap, generation = modules
    env = boot_env(bootstrap, generation)
    source, admin, runtime, _, _, _ = generation.plan(env)
    assert source.database == "sahayakai_staging"
    assert admin.database == runtime.database == "sahayakai_auth_test_g2"
    assert runtime.username == "sahayak_auth_test_g2_app"
    assert runtime.password != env["RENDER_AUTH_TEST_APP_PASSWORD"]
    assert runtime.password == hmac.digest(
        env["RENDER_AUTH_TEST_APP_PASSWORD"].encode(),
        b"sahayak-auth-test-g2-runtime-password",
        "sha256",
    ).hex()
    assert generation.GENERATION == "g2"
    assert generation.BOOT_LOCK != 424818702


@pytest.mark.parametrize("key", ("RENDER_AUTH_TEST_GENERATION", "RENDER_AUTH_TEST_BOOT", "RENDER_AUTH_TEST_BOOTSTRAPPED"))
def test_external_runtime_generation_override_denied(modules, key):
    bootstrap, generation = modules
    with pytest.raises(RuntimeError):
        generation.plan({**boot_env(bootstrap, generation), key: "g2"})


@pytest.fixture
def readiness(monkeypatch, tmp_path, modules):
    _, generation = modules
    path = tmp_path / "revocation.jsonl"
    path.touch()
    monkeypatch.setenv("REVOCATION_BARRIER_PATH", str(path))
    monkeypatch.setenv("RENDER_AUTH_TEST_BOOT", "f" * 64)
    monkeypatch.setenv("DATABASE_URL", "postgresql://synthetic:offline@127.0.0.1:1/never")
    monkeypatch.setattr(revocation_barrier, "is_barrier_healthy", lambda: True)
    source = RENDER / "auth_test.py"
    parsed = ast.parse(source.read_text(encoding="utf-8"))
    names = {"_READY_TIMEOUT_SECONDS", "_last_ready_state", "_ready_transition", "current_boot"}
    nodes = [
        n for n in parsed.body
        if (isinstance(n, ast.AsyncFunctionDef | ast.FunctionDef) and n.name in names)
        or (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in names for t in n.targets))
    ]
    assert len(nodes) == 4
    calls = []
    row = {
        "generation": generation.GENERATION,
        "boot": "f" * 64,
        "runtime_role": generation.ROLE,
        "runtime_db": generation.DB,
    }

    class Connection:
        async def fetchrow(self, query, mode):
            assert "public.sahayak_auth_test_install_g2" in query
            assert mode == generation.MODE
            calls.append("query")
            return state.row

        def terminate(self):
            calls.append("terminate")

    async def connect(**kwargs):
        assert kwargs["timeout"] == 2.5
        assert kwargs["command_timeout"] == 2.0
        calls.append("connect")
        return Connection()

    state = SimpleNamespace(row=row, calls=calls, path=path, connection=Connection)
    namespace = {
        "os": os,
        "Path": Path,
        "GENERATION": generation.GENERATION,
        "MODE": generation.MODE,
        "ROLE": generation.ROLE,
        "DB": generation.DB,
        "asyncpg": SimpleNamespace(connect=connect),
        "time": time,
        "asyncio": asyncio,
        "secrets": __import__("secrets"),
        "make_url": make_url,
    }
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(source), "exec"), namespace)
    state.scope = namespace
    return state


@pytest.mark.asyncio
async def test_fresh_exact_readiness_and_closed_transition_log(readiness, capsys):
    assert await readiness.scope["current_boot"]()
    assert await readiness.scope["current_boot"]()
    assert readiness.calls == ["connect", "query", "terminate"] * 2
    log = capsys.readouterr().out
    assert log.count("reason=ready") == 1
    assert "offline" not in log and "f" * 64 not in log


@pytest.mark.asyncio
@pytest.mark.parametrize("field,value,reason", [
    ("generation", "v1", "generation_mismatch"),
    ("boot", "different", "boot_mismatch"),
    ("runtime_role", "sahayak_auth_test_app", "runtime_identity_mismatch"),
    ("runtime_db", "sahayakai_auth_test", "runtime_identity_mismatch"),
])
async def test_readiness_exact_marker_identity_and_no_secret_log(readiness, capsys, field, value, reason):
    readiness.row[field] = value
    assert not await readiness.scope["current_boot"]()
    assert readiness.calls == ["connect", "query", "terminate"]
    log = capsys.readouterr().out
    assert f"reason={reason}" in log
    assert value not in log


@pytest.mark.asyncio
async def test_missing_barrier_holds_before_connection(readiness, capsys):
    readiness.path.unlink()
    assert not await readiness.scope["current_boot"]()
    assert readiness.calls == []
    assert "reason=barrier_missing" in capsys.readouterr().out


@pytest.mark.asyncio
async def test_unhealthy_barrier_holds_before_connection(readiness, monkeypatch, capsys):
    monkeypatch.setattr(revocation_barrier, "is_barrier_healthy", lambda: False)
    assert not await readiness.scope["current_boot"]()
    assert readiness.calls == []
    assert "reason=barrier_unhealthy" in capsys.readouterr().out


@pytest.mark.asyncio
async def test_actual_total_probe_deadline_and_no_stale_ready(readiness, capsys):
    assert await readiness.scope["current_boot"]()
    awaitable = asyncio.Event()

    async def stuck(**kwargs):
        await awaitable.wait()

    readiness.scope["asyncpg"].connect = stuck
    start = time.monotonic()
    assert not await readiness.scope["current_boot"]()
    elapsed = time.monotonic() - start
    assert 3.3 <= elapsed < 4.2
    assert "reason=probe_timeout" in capsys.readouterr().out


def test_g2_record_capability_remains_exact_generation_db_role_and_cookie(monkeypatch):
    monkeypatch.setenv("RENDER_AUTH_TEST_MODE", "authenticated-test-v1")
    monkeypatch.setenv("RENDER_AUTH_TEST_BOOTSTRAPPED", "authenticated-test-v1")
    monkeypatch.setenv("RENDER_AUTH_TEST_RECORDS", "true")
    monkeypatch.setenv("RENDER_AUTH_TEST_GENERATION", "g2")
    settings = SimpleNamespace(
        database_url="postgresql://sahayak_auth_test_g2_app:offline@127.0.0.1/sahayakai_auth_test_g2",
        app_env="staging", require_cookie_session_auth=True, require_explicit_audience_gate=True,
        emergency_stop_writes=True, emergency_stop_egress=True, revocation_barrier_required=True,
    )
    monkeypatch.setattr(auth_test_records, "get_settings", lambda: settings)
    request = SimpleNamespace(
        method="POST", url=SimpleNamespace(path="/v1/venture-cases"),
        scope=auth_test_records.grant_scope({}, "case"), state=SimpleNamespace(auth_mode="cookie"),
    )
    owner = UUID("a1000000-0000-4000-8000-000000000001")
    assert auth_test_records.authorized(request, owner)
    monkeypatch.delenv("RENDER_AUTH_TEST_GENERATION")
    assert not auth_test_records.authorized(request, owner)
    monkeypatch.setenv("RENDER_AUTH_TEST_GENERATION", "g2")
    settings.database_url = "postgresql://sahayak_auth_test_app:offline@127.0.0.1/sahayakai_auth_test"
    assert not auth_test_records.authorized(request, owner)
    settings.database_url = "postgresql://sahayak_auth_test_g2_app:offline@127.0.0.1/sahayakai_auth_test_g2"
    request.state.auth_mode = "bearer"
    assert not auth_test_records.authorized(request, owner)
    request.state.auth_mode = "cookie"
    request.scope = {}
    assert not auth_test_records.authorized(request, owner)


def test_installed_phone_digests_match_legacy_without_retaining_its_key(modules):
    _, generation = modules
    base, marker = "b" * 64, "a" * 64
    legacy_key = hmac.digest(base.encode(), ("auth-test-g2-boot:" + marker).encode(), "sha256").hex()
    digests = generation.installed_phone_digests(base, marker)
    assert digests == tuple(hmac.digest(legacy_key.encode(), p.encode(), "sha256").hex()
                            for p in generation.ACCOUNT_IDS)
    assert legacy_key not in digests
    assert digests != generation.installed_phone_digests(base, "c" * 64)
    with pytest.raises(RuntimeError):
        generation.installed_phone_digests(base, "held")


@pytest.mark.parametrize("index", (0, 1))
def test_bootstrap_refuses_external_phone_digest(modules, index):
    bootstrap, generation = modules
    with pytest.raises(RuntimeError):
        generation.plan({**boot_env(bootstrap, generation), generation.PHONE_DIGEST_FIELDS[index]: "c" * 64})


def test_phone_directory_scope_is_private_exact_and_immutable(monkeypatch):
    settings = SimpleNamespace(
        database_url="postgresql://sahayak_auth_test_g2_app:offline@127.0.0.1/sahayakai_auth_test_g2",
        app_env="staging", require_cookie_session_auth=True, require_explicit_audience_gate=True,
        emergency_stop_writes=True, emergency_stop_egress=True, revocation_barrier_required=True,
        founder_planner_enabled=False, founder_planner_live_model_enabled=False,
        founder_planner_allow_real_founder_data=False, jwt_secret_key="independent-process-key",
        staging_demo_enabled=False,arena_allow_header_override=False,
        asr_model="mock",tts_model="mock",llm_model="mock",vlm_model="mock",
    )
    monkeypatch.setattr(security, "get_settings", lambda: settings)
    monkeypatch.setattr(security, "_test_phone_digests", None)
    phone="0000000001"
    old = security.hash_phone(phone)
    assert old == hmac.digest(settings.jwt_secret_key.encode(), phone.encode(), "sha256").hex()
    with pytest.raises(RuntimeError):
        security._install_auth_test_phone_digests(("a" * 64, "b" * 64))
    for k,v in {"RENDER_AUTH_TEST_MODE":"authenticated-test-v1",
                "RENDER_AUTH_TEST_BOOTSTRAPPED":"authenticated-test-v1",
                "RENDER_AUTH_TEST_GENERATION":"g2", "RENDER_AUTH_TEST_RECORDS":"true",
                "RENDER_AUTH_TEST_BOOT":"e"*64}.items():
        monkeypatch.setenv(k,v)
    for invalid in (("a" * 64, "a" * 64), ("a" * 63, "b" * 64), ["a" * 64, "b" * 64]):
        with pytest.raises(RuntimeError):
            security._install_auth_test_phone_digests(invalid)
    security._install_auth_test_phone_digests(("a" * 64, "b" * 64))
    assert security.hash_phone(phone) == "a" * 64
    assert security.hash_phone("0000000002") == "b" * 64
    assert security.hash_session_token(phone) != "a" * 64
    with pytest.raises(ValueError):
        security.hash_phone("0000000003")
    with pytest.raises(RuntimeError):
        security._install_auth_test_phone_digests(("c" * 64, "d" * 64))
    settings.founder_planner_enabled=True
    with pytest.raises(ValueError):
        security.hash_phone(phone)


@pytest.mark.asyncio
async def test_installed_exact_lookup_definitions_and_acl_hold_on_any_drift(modules):
    _, m=modules
    rows={}
    for name,(args,types) in m.LOOKUP_SIGNATURES.items():
        rows[name]={"oid": 100+len(rows),"proowner":42,"rolname":m.ADMIN,"signature":True,
            "prosrc":m.canonical_lookup_body(name),"proconfig":["search_path=pg_catalog, public"],
            "proargnames":args,"modes":["i"]+["t"]*(len(args)-1),"types":types}
    grants=[dict(grantor=42,grantee=42,privilege_type="EXECUTE",is_grantable=False),
            dict(grantor=42,grantee=43,privilege_type="EXECUTE",is_grantable=False)]
    class Catalog:
        async def fetch(self,query,arg):
            if "FROM pg_proc p CROSS" in query:
                return grants
            return [rows[arg]]
        async def fetchval(self,*args):
            return True
    c=Catalog()
    await m.verify_installed_lookups(c,43)
    phone=rows["auth_lookup_founder_by_phone_hash"]
    body=phone["prosrc"]
    for wrong in (body+" RETURN;", body.replace("LIMIT 1","LIMIT 0")):
        phone["prosrc"]=wrong
        with pytest.raises(RuntimeError,match="lookup definition"):
            await m.verify_installed_lookups(c,43)
    phone["prosrc"]=body
    grants.append(dict(grantor=42,grantee=0,privilege_type="EXECUTE",is_grantable=False))
    with pytest.raises(RuntimeError,match="lookup grant"):
        await m.verify_installed_lookups(c,43)
    grants.pop()
    grants.pop()
    with pytest.raises(RuntimeError,match="lookup grant"):
        await m.verify_installed_lookups(c,43)


@pytest.mark.asyncio
async def test_installed_relation_rights_hold_on_unlisted_or_column_drift(modules):
    _,m=modules
    def row(table):
        read=table in m.RLS|{m.MARKER}
        insert=table in m.INSERT_TABLES
        return dict(relname=table,can_select=read,can_insert=insert,other_table=False,
            column_select=read,column_insert=insert,column_reference=False,
            column_updates=list(m.UPDATE_COLS.get(table,set())))
    rows=[row(table) for table in m.RLS|{m.MARKER,"alembic_version"}]
    class Catalog:
        async def fetch(self,*args):
            return rows
    c=Catalog()
    await m.verify_installed_relation_grants(c)
    extra=next(r for r in rows if r["relname"]=="alembic_version")
    for field,value in (("other_table",True),("column_select",True),("column_insert",True),
                       ("column_reference",True),("column_updates",["version_num"])):
        original=extra[field]
        extra[field]=value
        with pytest.raises(RuntimeError,match="relation grant mismatch"):
            await m.verify_installed_relation_grants(c)
        extra[field]=original
    await m.verify_installed_relation_grants(c)
