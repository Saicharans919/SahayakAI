"""Offline checks for the diagnostic-only startup; no provider or managed DB."""
import ast
import asyncio
import json
from importlib import import_module
from pathlib import Path
from types import SimpleNamespace

import pytest

RENDER = Path(__file__).resolve().parents[3] / "deploy" / "render"


@pytest.fixture
def diagnostic(monkeypatch):
    monkeypatch.syspath_prepend(str(RENDER))
    return import_module("auth_test_g2_diagnostic")


def test_closed_output_and_no_raw_error(diagnostic, capsys):
    class SensitiveError(Exception):
        sqlstate = "42501"

    assert diagnostic.closed_error(SensitiveError("postgresql://secret")) == "42"
    assert diagnostic.closed_error(Exception("SECRET")) == "other"
    diagnostic.emit("source", {"identity": False, "state": "blocked", "error_class": "42"})
    out = capsys.readouterr().out
    assert json.loads(out.removeprefix("AUTH_G2_DIAGNOSTIC ")) == {
        "stage": "source", "identity": False, "state": "blocked", "error_class": "42",
    }
    with pytest.raises(AssertionError):
        diagnostic.emit("source", {"bad": "SECRET"})


def test_diagnostic_remains_nonserving_and_normal_startup_is_restored():
    docker = (RENDER / "Dockerfile.auth-test").read_text()
    assert 'CMD ["python", "/app/deploy/render/auth_test_bootstrap.py"]' in docker
    assert "auth_test_g2_diagnostic.py deploy/render/auth_test_g2_source_acl.py /app/deploy/render/" in docker
    module = ast.parse((RENDER / "auth_test_g2_diagnostic.py").read_text())
    calls = [n.func.attr if isinstance(n.func, ast.Attribute) else n.func.id
             for n in ast.walk(module) if isinstance(n, ast.Call)
             and isinstance(n.func, (ast.Attribute, ast.Name))]
    assert not set(calls) & {"execute", "executemany", "prepare", "subprocess", "execv", "open", "write_text"}
    assert "exit" in calls and "transaction" in calls


def test_plan_failure_does_not_connect(diagnostic, monkeypatch, capsys):
    async def forbidden(*args):
        pytest.fail("configuration failure must not connect")

    monkeypatch.setattr(diagnostic, "readonly_connect", forbidden)
    asyncio.run(diagnostic.diagnose({}))
    assert json.loads(capsys.readouterr().out.removeprefix("AUTH_G2_DIAGNOSTIC ")) == {
        "stage": "plan", "state": "blocked", "error_class": "other",
    }


def test_connection_readonly_settings(diagnostic, monkeypatch):
    async def connect(**kwargs):
        assert kwargs["server_settings"] == {"default_transaction_read_only": "on"}
        assert kwargs["timeout"] == 3 and kwargs["command_timeout"] == 2
        return "connection"

    monkeypatch.setattr(diagnostic.asyncpg, "connect", connect)
    u = SimpleNamespace(host="local", port=5432, username="test", password="test",
                        database="test", query={"ssl": "disable"})
    assert asyncio.run(diagnostic.readonly_connect(u)) == "connection"


def test_complete_diagnosis_never_exits_success(diagnostic, monkeypatch):
    async def diagnose(_):
        return None

    monkeypatch.setattr(diagnostic, "diagnose", diagnose)
    with pytest.raises(SystemExit) as error:
        diagnostic.main()
    assert error.value.code == 1
