"""Closed source ACL correction and rollback with in-memory catalog doubles.

No managed or local PostgreSQL access in these unit tests. Actual PG proof
is separately opt-in through the isolated disposable Docker harness.
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from importlib import import_module
from pathlib import Path

import pytest

RENDER = Path(__file__).resolve().parents[3] / "deploy" / "render"


@pytest.fixture
def m(monkeypatch):
    monkeypatch.syspath_prepend(str(RENDER))
    return import_module("auth_test_g2_source_acl")


class FakeG2:
    def __init__(self, m, change):
        self.m = m
        self.change = change
        self.terminated = False

    @asynccontextmanager
    async def transaction(self, *, readonly):
        assert readonly is True
        yield

    async def fetchval(self, query, *args):
        if query.startswith("SELECT current_user"):
            return self.change != "g2_identity"
        if query == self.m.EXACT_CONTROL_TABLE:
            return self.change != "g2_shape"
        if "FROM ONLY public.sahayak_auth_test_install_g2" in query:
            return self.change != "g2_not_held"
        if "c.relname<>'sahayak_auth_test_install_g2'" in query:
            return self.change == "g2_other_table"
        if "FROM pg_extension" in query:
            return self.change == "g2_extension_present"
        raise AssertionError("Unexpected g2 read")

    def terminate(self):
        self.terminated = True


class FakeAnchor:
    def __init__(self, m, change):
        self.m = m
        self.change = change
        self.acl = {(1, 0, "EXECUTE", False), (1, 3, "EXECUTE", False),
                    (1, 1, "EXECUTE", False), (1, 8, "EXECUTE", True)}
        if change in {"clean", "clean_privilege", "clean_app_missing"}:
            self.acl.remove((1, 0, "EXECUTE", False))
        if change in {"app_grant_missing", "clean_app_missing"}:
            self.acl.remove((1, 3, "EXECUTE", False))
        if change == "direct_g2":
            self.acl.add((1, 5, "EXECUTE", False))
        if change == "public_wrong_grantor":
            self.acl.remove((1, 0, "EXECUTE", False))
            self.acl.add((8, 0, "EXECUTE", False))
        self.initial_acl = self.acl.copy()
        self.g2 = FakeG2(m, change)
        self.opened = 0
        self.executed = []
        self.in_transaction = False
        self.committed = False
        self.rolled_back = False
        self.revoked = False

    @asynccontextmanager
    async def transaction(self):
        assert not self.in_transaction
        self.in_transaction = True
        before = self.acl.copy()
        try:
            yield
        except BaseException:
            self.acl = before
            self.rolled_back = True
            raise
        else:
            self.committed = True
        finally:
            self.in_transaction = False

    async def open_g2(self):
        self.opened += 1
        assert self.in_transaction
        if self.change == "g2_connection":
            raise OSError("Do not expose postgres://secret")
        return self.g2

    async def execute(self, query):
        assert self.in_transaction
        self.executed.append(query)
        if query.startswith("SET LOCAL"):
            return
        assert query == self.m.REVOKE_PHONE_PUBLIC
        assert not self.revoked
        self.revoked = True
        self.acl = {a for a in self.acl if a[1] != 0}
        if self.change == "post_acl_mismatch":
            self.acl.remove((1, 8, "EXECUTE", True))
        if self.change == "revoke_failure":
            raise RuntimeError("Do not expose raw PG error")

    async def fetch(self, query, *args):
        if query == self.m.PHONE_ACL:
            return [dict(zip(("grantor", "grantee", "privilege_type", "is_grantable"), a, strict=True))
                    for a in self.acl]
        assert query == self.m.PHONE_METADATA
        row = {
            "oid": 17, "owner_oid": 1, "owner_name": self.m.ADMIN,
            "signature": True, "prosrc": self.m.PHONE_BODY,
            "prokind": "f", "prosecdef": True, "proretset": True, "lanname": "sql",
            "proconfig": ["search_path=public"], "proargnames": list(self.m.PHONE_ARGS),
            "proargmodes": list(self.m.PHONE_MODES), "argtypes": list(self.m.PHONE_TYPES),
        }
        for label, field, value in (
            ("wrong_owner", "owner_name", "another"),
            ("wrong_signature", "signature", False),
            ("wrong_body", "prosrc", "SELECT 1"),
            ("wrong_config", "proconfig", ["search_path=other"]),
            ("wrong_definer", "prosecdef", False),
            ("wrong_argtype", "argtypes", ["text"]),
            ("wrong_language", "lanname", "plpgsql"),
        ):
            if self.change == label:
                row[field] = value
        if self.change == "post_metadata_mismatch" and self.revoked:
            row["oid"] = 18
        return [row, dict(row)] if self.change == "overload" else [row]

    async def fetchval(self, query, *args):
        if query == self.m.PUBLIC_PHONE_EXECUTE:
            return any(a[1] == 0 for a in self.acl)
        if query == self.m.SOURCE_ANY_PRIVILEGE:
            return (self.change in {"clean_privilege", "post_other_privilege"}
                    or any(a[1] in (0, 5) for a in self.acl))
        if query == self.m.SOURCE_OTHER_PRIVILEGE:
            return self.change in {"source_other_privilege", "source_column_privilege"}
        if query == self.m.EXACT_CONTROL_TABLE:
            return self.change != "source_table_shape"
        if query.startswith("SELECT pg_try_advisory_xact_lock"):
            assert args == (self.m.SOURCE_LOCK,)
            return self.change != "source_lock_busy"
        if query.startswith("SELECT current_user"):
            return self.change != "source_identity"
        if "FROM ONLY public.sahayak_render_preview_install" in query:
            return self.change != "source_marker"
        if "FROM ONLY public.alembic_version" in query:
            return self.change != "source_head"
        if query.startswith("SELECT oid FROM pg_roles"):
            return {"sahayak_app": 3, "sahayak_auth_test_g2_app": 5}[args[0]]
        if query.startswith("SELECT has_function_privilege"):
            # Numeric OID from pg_proc must not be inferred as a function-name text.
            assert query == self.m.FUNCTION_EXECUTE
            assert query == "SELECT has_function_privilege($1::name,$2::oid,'EXECUTE')"
            assert type(args[0]) is str and type(args[1]) is int
            role = args[0]
            if role == "sahayak_app":
                return (self.change != "app_effective_missing" and
                        not (self.change == "post_app_effective_missing" and self.revoked))
            return self.change != "g2_effective_missing"
        if "JOIN pg_roles r ON r.oid=d.datdba" in query:
            return self.change != "partial_db_owner"
        if query == self.m.ROLE_SAFE:
            return self.change != "partial_role_unsafe"
        if "rolcreatedb AND rolcreaterole" in query:
            return self.change != "admin_no_create"
        if query.startswith("SELECT has_database_privilege"):
            if args == (self.m.G2_ROLE, self.m.G2_DB):
                return self.change != "own_connect_missing"
            return self.change == "cross_connect"
        if query.startswith("SELECT EXISTS(SELECT 1 FROM pg_proc p"):
            return True
        if query.startswith("SELECT EXISTS(SELECT 1 FROM pg_roles"):
            return True
        raise AssertionError("Unexpected source read")


@pytest.mark.asyncio
async def test_only_public_acl_removed_and_other_grant_options_preserved(m):
    c = FakeAnchor(m, "")
    assert await m.repair_if_required(c, c.open_g2) is True
    assert c.committed and not c.rolled_back and c.g2.terminated
    assert c.opened == 1 and c.executed == [
        "SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='4s'",
        m.REVOKE_PHONE_PUBLIC,
    ]
    assert c.acl == c.initial_acl - {(1, 0, "EXECUTE", False)}
    assert (1, 3, "EXECUTE", False) in c.acl
    assert (1, 8, "EXECUTE", True) in c.acl
    # Subsequent clean boot does not enter the source write transaction again.
    c.executed.clear()
    assert await m.repair_if_required(c, c.open_g2) is False
    assert c.executed == [] and c.opened == 1


@pytest.mark.asyncio
async def test_already_clean_hold_on_other_effective_access(m):
    c = FakeAnchor(m, "clean_privilege")
    with pytest.raises(m.SourceAclHold, match="source_other_privilege"):
        await m.repair_if_required(c, c.open_g2)
    assert c.executed == [] and c.opened == 0 and c.acl == c.initial_acl


@pytest.mark.asyncio
async def test_already_clean_requires_intended_app_grant_if_lookup_exists(m):
    c = FakeAnchor(m, "clean_app_missing")
    with pytest.raises(m.SourceAclHold, match="source_phone_grant"):
        await m.repair_if_required(c, c.open_g2)
    assert c.executed == [] and c.opened == 0 and c.acl == c.initial_acl


@pytest.mark.parametrize("change", [
    "source_lock_busy", "source_identity", "source_table_shape", "source_marker", "source_head",
    "wrong_owner", "wrong_signature", "wrong_body", "wrong_config", "wrong_definer",
    "wrong_argtype", "wrong_language", "overload", "app_grant_missing",
    "app_effective_missing", "public_wrong_grantor", "direct_g2", "g2_effective_missing",
    "source_other_privilege", "source_column_privilege", "partial_db_owner", "partial_role_unsafe", "admin_no_create",
    "own_connect_missing", "cross_connect", "g2_identity", "g2_shape", "g2_not_held",
    "g2_other_table", "g2_extension_present", "g2_connection",
])
@pytest.mark.asyncio
async def test_precondition_failure_never_revokes_or_mutates(m, change):
    c = FakeAnchor(m, change)
    with pytest.raises(m.SourceAclHold) as exc:
        await m.repair_if_required(c, c.open_g2)
    assert exc.value.code in m.HOLD_CODES and "secret" not in str(exc.value)
    assert c.rolled_back and not c.committed and not c.revoked
    assert c.acl == c.initial_acl
    if c.opened and change != "g2_connection":
        assert c.g2.terminated


@pytest.mark.parametrize("change", [
    "post_acl_mismatch", "post_metadata_mismatch", "post_app_effective_missing",
    "post_other_privilege", "revoke_failure",
])
@pytest.mark.asyncio
async def test_after_revoke_hold_rolls_back_exact_acl(m, change):
    c = FakeAnchor(m, change)
    with pytest.raises(m.SourceAclHold) as exc:
        await m.repair_if_required(c, c.open_g2)
    assert exc.value.code in m.HOLD_CODES
    assert c.revoked and c.rolled_back and not c.committed and c.g2.terminated
    assert c.acl == c.initial_acl


def test_exact_single_revoke_and_canonical_body(m):
    assert m.REVOKE_PHONE_PUBLIC == (
        "REVOKE EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) FROM PUBLIC RESTRICT"
    )
    migration = (RENDER.parents[1] / "backend/alembic/versions/0001_initial_schema_and_rls.py").read_text()
    function = migration.split("CREATE OR REPLACE FUNCTION auth_lookup_founder_by_phone_hash", 1)[1]
    body = function.split("AS $$", 1)[1].split("$$;", 1)[0]
    assert " ".join(body.split()) == " ".join(m.PHONE_BODY.split())
