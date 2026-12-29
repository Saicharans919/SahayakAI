"""Render defaults must never permit the private planner, in either deployment mode.

Synthetic strings are parsed only; no database, network, provider, or deployment.
"""
import ast
import re
from importlib import import_module
from pathlib import Path

import pytest

PLANNER_FLAGS = (
    "FOUNDER_PLANNER_ENABLED",
    "FOUNDER_PLANNER_LIVE_MODEL_ENABLED",
    "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA",
)
ORIGIN = "http://127.0.0.1:18000"
RENDER_DIR = Path(__file__).resolve().parents[3] / "deploy" / "render"


def load_runtime_guard(file: str, bindings: dict):
    # Importing either runtime entry executes the boundary and starts application
    # assembly at module scope. Execute only its exact existing function AST,
    # with the same imported constants/functions, to test it without startup/DB.
    source = RENDER_DIR / file
    parsed = ast.parse(source.read_text(encoding="utf-8"), filename=str(source))
    definitions = [
        node for node in parsed.body
        if isinstance(node, ast.FunctionDef) and node.name == "assert_runtime"
    ]
    assert len(definitions) == 1
    scope = dict(bindings)
    exec(compile(ast.Module(body=definitions, type_ignores=[]), str(source), "exec"), scope)
    return scope["assert_runtime"]


@pytest.fixture
def render_guards(monkeypatch):
    monkeypatch.syspath_prepend(str(RENDER_DIR))
    bootstrap = import_module("bootstrap")
    auth_bootstrap = import_module("auth_test_bootstrap")
    fictional_runtime_guard = load_runtime_guard("preview.py", vars(bootstrap))
    auth_runtime_guard = load_runtime_guard(
        "auth_test.py", {**vars(bootstrap), **vars(auth_bootstrap), "re": re}
    )

    # In-memory synthetic patterns, never actual secrets. No connection is made.
    base = {
        **bootstrap.FIXED,
        "RENDER_LOCAL_DISPOSABLE_SMOKE": "true",
        "RENDER_EXTERNAL_URL": ORIGIN,
    }
    fictional_plan = {
        **base,
        "RENDER_STAGING_MODE": bootstrap.MODE,
        "RENDER_STAGING_ADMIN_URL": (
            f"postgresql://{bootstrap.ADMIN}:{'a' * 40}@sahayak-render-proof-db/{bootstrap.DB}"
        ),
        "RENDER_STAGING_APP_PASSWORD": "b" * 40,
        "JWT_SECRET_KEY": "c" * 40,
    }
    fictional_runtime = {
        **base,
        "RENDER_STAGING_MODE": bootstrap.MODE,
        "RENDER_STAGING_BOOTSTRAPPED": bootstrap.MODE,
        "DATABASE_ADMIN_URL": "",
        "DATABASE_URL": (
            f"postgresql://{bootstrap.ROLE}:{'b' * 40}@sahayak-render-proof-db/{bootstrap.DB}"
        ),
        "CORS_ORIGINS": ORIGIN,
    }
    auth_base = {**base, **auth_bootstrap.TEST_FIXED, "RENDER_AUTH_TEST_MODE": auth_bootstrap.MODE}
    auth_plan = {
        **auth_base,
        "RENDER_AUTH_TEST_SOURCE_ADMIN_URL": (
            f"postgresql://{auth_bootstrap.ADMIN}:{'a' * 40}@"
            f"sahayak-auth-test-proof-db/{auth_bootstrap.SOURCE_DB}"
        ),
        "RENDER_AUTH_TEST_APP_PASSWORD": "b" * 40,
        "JWT_SECRET_KEY": "c" * 40,
        **dict(zip(auth_bootstrap.PASSWORD_FIELDS, ("d" * 40, "e" * 40), strict=True)),
    }
    auth_runtime = {
        **auth_base,
        "RENDER_AUTH_TEST_BOOTSTRAPPED": auth_bootstrap.MODE,
        auth_bootstrap.GENERATION_ENV: auth_bootstrap.GENERATION,
        "RENDER_AUTH_TEST_BOOT": "f" * 64,
        **dict(zip(auth_bootstrap.PHONE_DIGEST_FIELDS, ("a" * 64, "b" * 64), strict=True)),
        "DATABASE_ADMIN_URL": "",
        "DATABASE_URL": (
            f"postgresql://{auth_bootstrap.ROLE}:{'b' * 40}@"
            f"sahayak-auth-test-proof-db/{auth_bootstrap.DB}"
        ),
        "CORS_ORIGINS": ORIGIN,
    }
    return {
        "fictional_boot": (bootstrap.plan, fictional_plan),
        "fictional_runtime": (fictional_runtime_guard, fictional_runtime),
        "auth_boot": (auth_bootstrap.plan, auth_plan),
        "auth_runtime": (auth_runtime_guard, auth_runtime),
    }


@pytest.mark.parametrize("gate", ("fictional_boot", "fictional_runtime", "auth_boot", "auth_runtime"))
def test_render_planner_flags_default_off_and_explicit_off(render_guards, gate):
    check, env = render_guards[gate]
    check(env)
    check({**env, **dict.fromkeys(PLANNER_FLAGS, "false")})


@pytest.mark.parametrize("gate", ("fictional_boot", "fictional_runtime", "auth_boot", "auth_runtime"))
@pytest.mark.parametrize("flag", PLANNER_FLAGS)
@pytest.mark.parametrize("unexpected", ("true", "1", "unexpected"))
def test_render_planner_flags_fail_closed(render_guards, gate, flag, unexpected):
    check, env = render_guards[gate]
    check(env)  # A positive baseline prevents a vacuous rejection.
    with pytest.raises(RuntimeError):
        check({**env, flag: unexpected})


def test_auth_runtime_requires_two_distinct_fixed_format_internal_digests(render_guards):
    check, env = render_guards["auth_runtime"]
    a,b = "RENDER_AUTH_TEST_PHONE_DIGEST_A", "RENDER_AUTH_TEST_PHONE_DIGEST_B"
    check(env)
    for held in ({k:v for k,v in env.items() if k != a},
                 {**env,b:"a" * 64}, {**env,a:"x" * 64}):
        with pytest.raises(RuntimeError):
            check(held)
