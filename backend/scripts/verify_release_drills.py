"""Reproducible PostgreSQL release & backup-restore security drills (DATA-07, RELEASE-06).

Usage:
    python scripts/verify_release_drills.py
    python scripts/verify_release_drills.py --json

Exits 0 when every drill passes; exits 1 otherwise.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import sys
import tempfile
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from starlette.requests import Request

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import get_settings  # noqa: E402
from app.core.database import dispose_engine  # noqa: E402
from app.core.revocation_barrier import (  # noqa: E402
    record_erased_founder,
    reset_barrier_memory,
)
from app.core.security import (  # noqa: E402
    CSRF_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    _authenticate_bearer,
    _authenticate_cookie_session,
    create_access_token,
    generate_opaque_token,
    hash_session_token,
    reset_revocation_cache,
)

EXPECTED_ALEMBIC_HEAD = "0006_written_quotes_and_barriers"

APPEND_ONLY_TABLES_AND_TRIGGERS: tuple[tuple[str, str], ...] = (
    ("transactions", "trg_transactions_append_only"),
    ("audit_events", "trg_audit_events_append_only"),
    ("venture_case_revisions", "trg_venture_case_revisions_append_only"),
    ("order_ledger_events", "trg_order_ledger_events_append_only"),
)

FORCE_RLS_TABLES: tuple[str, ...] = (
    "founders",
    "transactions",
    "venture_cases",
    "venture_written_quotes",
    "order_ledger_events",
    "auth_sessions",
)

PINNED_SHA256_FILES: dict[str, str] = {
    "app/services/knowledge/reviewed_market_observation.py": (
        "964c7197df9081456a3ad51bb26d8f8ca2be38415d82df606c7ca32809d1ddf0"
    ),
    "app/services/blueprint/venture_expense_authority_stage.py": (
        "8d4828e0ca42d77f9967e83cfd9346adb317ca85546709c3882555d2c46ad9ee"
    ),
    "app/services/blueprint/venture_definer_boundary_stage.py": (
        "1015050b4135ab5db9d7c3f4612995be63bae95ac2bf697fe360602b0b623d23"
    ),
    "app/services/blueprint/venture_definer_boundary.py": (
        "9bad314066a5a92008841862d5bc7a00b1c3d86bb543b79aa22c728da1ac0833"
    ),
    "alembic/versions/0001_initial_schema_and_rls.py": (
        "ee8f9a9f3a2209fa02e92e46a76801729f6653b85eb04afe53c0841dff4b2247"
    ),
    "alembic/versions/0002_public_storefront_fn.py": (
        "bbd97976fc6decc2d4008a81dd992d7580c6af03a5e645f5b6739a115d96cfbf"
    ),
}


@dataclass
class DrillResult:
    name: str
    passed: bool
    detail: str
    metadata: dict[str, Any]


def check_pinned_sha256_files(backend_root: Path = BACKEND_ROOT) -> DrillResult:
    """Verify all 6 source-pinned backend files exist and match their expected SHA-256 digests."""
    mismatches: list[str] = []
    missing: list[str] = []
    for rel_path, expected_hash in PINNED_SHA256_FILES.items():
        full_path = backend_root / rel_path
        if not full_path.exists():
            missing.append(rel_path)
            continue
        actual_hash = hashlib.sha256(full_path.read_bytes()).hexdigest()
        if actual_hash != expected_hash:
            mismatches.append(f"{rel_path}: expected {expected_hash}, got {actual_hash}")

    passed = not missing and not mismatches
    if passed:
        detail = f"All {len(PINNED_SHA256_FILES)} SHA-256 pinned files match."
    else:
        detail = f"Missing={missing}; Mismatches={mismatches}"
    return DrillResult(
        name="pinned_sha256_integrity",
        passed=passed,
        detail=detail,
        metadata={
            "checked_count": len(PINNED_SHA256_FILES),
            "missing": missing,
            "mismatches": mismatches,
        },
    )


def _make_request(*, path: str = "/v1/auth/me", cookies: dict[str, str] | None = None) -> Request:
    headers: list[tuple[bytes, bytes]] = []
    if cookies:
        cookie_str = "; ".join(f"{k}={v}" for k, v in cookies.items())
        headers.append((b"cookie", cookie_str.encode("latin-1")))
    scope: dict[str, Any] = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": headers,
        "server": ("127.0.0.1", 8000),
    }
    return Request(scope)


async def _seed_drill_owner_rows(
    admin_engine: AsyncEngine,
    *,
    tag: str,
) -> dict[str, UUID]:
    """Insert one disposable founder with linked rows across all RLS & append-only drill tables."""
    now = datetime.now(UTC)
    ids = {
        "founder_id": uuid4(),
        "venture_id": uuid4(),
        "venture_case_id": uuid4(),
        "venture_rev_id": uuid4(),
        "quote_id": uuid4(),
        "order_id": uuid4(),
        "order_event_id": uuid4(),
        "txn_id": uuid4(),
        "audit_id": uuid4(),
        "session_id": uuid4(),
    }
    phone_hash = hashlib.sha256(f"drill-{tag}-{ids['founder_id']}".encode()).hexdigest()
    tok_hash = hashlib.sha256(f"sess-{tag}-{ids['session_id']}".encode()).hexdigest()
    csrf_hash = hashlib.sha256(f"csrf-{tag}-{ids['session_id']}".encode()).hexdigest()
    digest = hashlib.sha256(f"op-{tag}-{ids['order_event_id']}".encode()).hexdigest()

    async with admin_engine.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO public.founders "
                "(id, phone_hash, display_name, preferred_language, password_hash, "
                "pin_failed_attempts, inactivity_timeout_sec, practice_mode_enabled, "
                "permission_epoch, created_at) "
                "VALUES (:id, :ph, :dn, 'en', 'drill-hash', 0, 300, false, 1, :now)"
            ),
            {
                "id": ids["founder_id"],
                "ph": phone_hash,
                "dn": f"Drill {tag}",
                "now": now,
            },
        )
        await conn.execute(
            text(
                "INSERT INTO public.auth_sessions "
                "(id, founder_id, session_token_hash, csrf_token_hash, permission_epoch, "
                "expires_at, created_at) "
                "VALUES (:id, :fid, :sh, :ch, 1, :exp, :now)"
            ),
            {
                "id": ids["session_id"],
                "fid": ids["founder_id"],
                "sh": tok_hash,
                "ch": csrf_hash,
                "exp": now + timedelta(hours=1),
                "now": now,
            },
        )
        await conn.execute(
            text(
                "INSERT INTO public.orders "
                "(id, founder_id, customer_label, items_json, total_amount, advance_paid, "
                "business_category, unit_label, amount_paid, udhaar_due, status, "
                "record_version, created_at, updated_at) "
                "VALUES (:id, :fid, 'Drill Buyer', '[]'::jsonb, 100.00, 0.00, "
                "'retail_vending', 'unit', 0.00, 100.00, 'confirmed', 1, :now, :now)"
            ),
            {"id": ids["order_id"], "fid": ids["founder_id"], "now": now},
        )
        await conn.execute(
            text(
                "INSERT INTO public.order_ledger_events "
                "(id, founder_id, order_id, operation_id, payload_digest, event_type, "
                "amount_paise, payment_channel, allocation_json, created_at) "
                "VALUES (:id, :fid, :oid, :op, :dg, 'advance', 5000, 'cash', '{}'::jsonb, :now)"
            ),
            {
                "id": ids["order_event_id"],
                "fid": ids["founder_id"],
                "oid": ids["order_id"],
                "op": f"drill-ord-{ids['order_event_id'].hex[:16]}",
                "dg": digest,
                "now": now,
            },
        )
        await conn.execute(
            text(
                "INSERT INTO public.transactions "
                "(id, founder_id, operation_id, txn_type, amount, currency, "
                "committed_status, is_udhaar, created_at) "
                "VALUES (:id, :fid, :op, 'sale', :amt, 'INR', 'committed', false, :now)"
            ),
            {
                "id": ids["txn_id"],
                "fid": ids["founder_id"],
                "op": f"drill-txn-{ids['txn_id'].hex[:16]}",
                "amt": Decimal("100.00"),
                "now": now,
            },
        )
        await conn.execute(
            text(
                "INSERT INTO public.audit_events "
                "(id, founder_id, event_type, entity_type, entity_id, payload_json, created_at) "
                "VALUES (:id, :fid, 'drill_event', 'founders', :eid, '{}'::jsonb, :now)"
            ),
            {
                "id": ids["audit_id"],
                "fid": ids["founder_id"],
                "eid": str(ids["founder_id"]),
                "now": now,
            },
        )
        await conn.execute(
            text(
                "INSERT INTO public.venture_cases "
                "(id, founder_id, venture_id, label, entry_mode, business_category, status, "
                "case_revision, confirmed_facts_json, withdrawn_dependencies_json, "
                "created_at, updated_at) "
                "VALUES (:id, :fid, :vid, 'Drill Venture', 'challenge_idea', 'custom', 'active', "
                "1, '{}'::jsonb, '[]'::jsonb, :now, :now)"
            ),
            {
                "id": ids["venture_case_id"],
                "fid": ids["founder_id"],
                "vid": ids["venture_id"],
                "now": now,
            },
        )
        await conn.execute(
            text(
                "INSERT INTO public.venture_case_revisions "
                "(id, founder_id, venture_id, case_revision, event_kind, changed_fields_json, "
                "snapshot_json, created_at) "
                "VALUES (:id, :fid, :vid, 1, 'created', '[]'::jsonb, '{}'::jsonb, :now)"
            ),
            {
                "id": ids["venture_rev_id"],
                "fid": ids["founder_id"],
                "vid": ids["venture_id"],
                "now": now,
            },
        )
        await conn.execute(
            text(
                "INSERT INTO public.venture_written_quotes "
                "(id, founder_id, venture_id, quote_code, label, amount_paise, issued_on, "
                "required, status, created_at, updated_at) "
                "VALUES (:id, :fid, :vid, :qc, 'Drill Quote', 25000, :dt, true, 'active', :now, :now)"
            ),
            {
                "id": ids["quote_id"],
                "fid": ids["founder_id"],
                "vid": ids["venture_id"],
                "qc": f"Q-{ids['quote_id'].hex[:8]}",
                "dt": now.date(),
                "now": now,
            },
        )
    return ids


async def _cleanup_drill_founders(admin_engine: AsyncEngine, founder_ids: list[UUID]) -> None:
    if not founder_ids:
        return
    async with admin_engine.begin() as conn:
        await conn.execute(text("SET LOCAL app.allow_admin_purge = 'on'"))
        for fid in founder_ids:
            await conn.execute(
                text("DELETE FROM public.founders WHERE id = :fid"),
                {"fid": fid},
            )


async def drill_alembic_head(admin_engine: AsyncEngine) -> DrillResult:
    async with admin_engine.connect() as conn:
        versions = (
            await conn.execute(text("SELECT version_num FROM public.alembic_version"))
        ).scalars().all()
    passed = list(versions) == [EXPECTED_ALEMBIC_HEAD]
    return DrillResult(
        name="alembic_head",
        passed=passed,
        detail=(
            f"Alembic head is {EXPECTED_ALEMBIC_HEAD}."
            if passed
            else f"Expected [{EXPECTED_ALEMBIC_HEAD}], found {list(versions)}."
        ),
        metadata={"expected": EXPECTED_ALEMBIC_HEAD, "actual": list(versions)},
    )


async def drill_append_only_triggers(
    admin_engine: AsyncEngine,
    owner_ids: dict[str, UUID],
) -> DrillResult:
    expected_triggers = {trig for _, trig in APPEND_ONLY_TABLES_AND_TRIGGERS}
    async with admin_engine.connect() as conn:
        present = set(
            (
                await conn.execute(
                    text(
                        "SELECT tgname FROM pg_trigger "
                        "WHERE tgname LIKE 'trg_%_append_only' AND NOT tgisinternal"
                    )
                )
            ).scalars().all()
        )
    missing_triggers = sorted(expected_triggers - present)

    mutation_checks: list[tuple[str, str, str, UUID]] = [
        (
            "transactions",
            "UPDATE public.transactions SET note = 'tampered' WHERE id = :rid",
            "DELETE FROM public.transactions WHERE id = :rid",
            owner_ids["txn_id"],
        ),
        (
            "audit_events",
            "UPDATE public.audit_events SET entity_type = 'tampered' WHERE id = :rid",
            "DELETE FROM public.audit_events WHERE id = :rid",
            owner_ids["audit_id"],
        ),
        (
            "venture_case_revisions",
            "UPDATE public.venture_case_revisions SET event_kind = 'tampered' WHERE id = :rid",
            "DELETE FROM public.venture_case_revisions WHERE id = :rid",
            owner_ids["venture_rev_id"],
        ),
        (
            "order_ledger_events",
            "UPDATE public.order_ledger_events SET note = 'tampered' WHERE id = :rid",
            "DELETE FROM public.order_ledger_events WHERE id = :rid",
            owner_ids["order_event_id"],
        ),
    ]

    failures: list[str] = []
    if missing_triggers:
        failures.append(f"Missing triggers: {missing_triggers}")

    for table, update_sql, delete_sql, row_id in mutation_checks:
        for op_name, sql in (("UPDATE", update_sql), ("DELETE", delete_sql)):
            blocked = False
            try:
                async with admin_engine.begin() as conn:
                    await conn.execute(text(sql), {"rid": row_id})
            except DBAPIError as exc:
                if "append-only invariant violated" in str(exc).lower():
                    blocked = True
                else:
                    failures.append(f"{table} {op_name} raised unexpected DB error: {exc}")
                    continue
            if not blocked:
                failures.append(f"{table} {op_name} was NOT blocked by append-only trigger")

    passed = not failures
    return DrillResult(
        name="append_only_triggers",
        passed=passed,
        detail=(
            f"Verified {len(APPEND_ONLY_TABLES_AND_TRIGGERS)} append-only triggers reject UPDATE/DELETE."
            if passed
            else "; ".join(failures)
        ),
        metadata={
            "triggers_checked": [t for _, t in APPEND_ONLY_TABLES_AND_TRIGGERS],
            "missing_triggers": missing_triggers,
            "failures": failures,
        },
    )


async def drill_force_rls_isolation(
    admin_engine: AsyncEngine,
    app_engine: AsyncEngine,
    owner_a: dict[str, UUID],
    owner_b: dict[str, UUID],
) -> DrillResult:
    async with admin_engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity "
                    "FROM pg_class c "
                    "JOIN pg_namespace n ON n.oid = c.relnamespace "
                    "WHERE n.nspname = 'public' AND c.relname = ANY(:tables)"
                ),
                {"tables": list(FORCE_RLS_TABLES)},
            )
        ).mappings().all()

    rls_map = {
        str(r["relname"]): (bool(r["relrowsecurity"]), bool(r["relforcerowsecurity"]))
        for r in rows
    }
    failures: list[str] = []
    for table in FORCE_RLS_TABLES:
        flags = rls_map.get(table)
        if flags != (True, True):
            failures.append(f"{table}: relrowsecurity/relforcerowsecurity={flags}")

    id_col_map = {
        "founders": ("id", owner_b["founder_id"]),
        "transactions": ("founder_id", owner_b["founder_id"]),
        "venture_cases": ("founder_id", owner_b["founder_id"]),
        "venture_written_quotes": ("founder_id", owner_b["founder_id"]),
        "order_ledger_events": ("founder_id", owner_b["founder_id"]),
        "auth_sessions": ("founder_id", owner_b["founder_id"]),
    }

    async with app_engine.begin() as conn:
        await conn.execute(
            text("SELECT set_config('app.current_founder_id', :fa, true)"),
            {"fa": str(owner_a["founder_id"])},
        )
        for table in FORCE_RLS_TABLES:
            col, target_id = id_col_map[table]
            cnt = await conn.execute(
                text(f"SELECT COUNT(*) FROM public.{table} WHERE {col} = :target"),
                {"target": target_id},
            )
            leaked = int(cnt.scalar_one())
            if leaked != 0:
                failures.append(f"RLS leak on {table}: owner_a saw {leaked} rows of owner_b")

    # Verify cross-owner INSERT is blocked by WITH CHECK RLS policy
    insert_blocked = False
    try:
        async with app_engine.begin() as conn:
            await conn.execute(
                text("SELECT set_config('app.current_founder_id', :fa, true)"),
                {"fa": str(owner_a["founder_id"])},
            )
            now = datetime.now(UTC)
            await conn.execute(
                text(
                    "INSERT INTO public.auth_sessions "
                    "(id, founder_id, session_token_hash, csrf_token_hash, permission_epoch, "
                    "expires_at, created_at) "
                    "VALUES (:id, :fb, :sh, :ch, 1, :exp, :now)"
                ),
                {
                    "id": uuid4(),
                    "fb": owner_b["founder_id"],
                    "sh": hashlib.sha256(uuid4().bytes).hexdigest(),
                    "ch": hashlib.sha256(uuid4().bytes).hexdigest(),
                    "exp": now + timedelta(hours=1),
                    "now": now,
                },
            )
    except DBAPIError as exc:
        if "row-level security" in str(exc).lower():
            insert_blocked = True
        else:
            failures.append(f"Cross-owner INSERT failed with unexpected error: {exc}")
    if not insert_blocked:
        failures.append("Cross-owner INSERT into auth_sessions was NOT blocked by RLS WITH CHECK")

    passed = not failures
    return DrillResult(
        name="force_rls_isolation",
        passed=passed,
        detail=(
            f"FORCE RLS & sahayak_app cross-owner isolation verified across {len(FORCE_RLS_TABLES)} tables."
            if passed
            else "; ".join(failures)
        ),
        metadata={"tables_checked": list(FORCE_RLS_TABLES), "failures": failures},
    )


async def drill_backup_restore_erasure_survival(
    admin_engine: AsyncEngine,
    created_founders: list[UUID],
) -> DrillResult:
    saved_env = {
        key: os.environ.get(key)
        for key in (
            "REVOCATION_BARRIER_PATH",
            "REVOCATION_BARRIER_REQUIRED",
            "REQUIRE_COOKIE_SESSION_AUTH",
        )
    }
    founder_id = uuid4()
    session_id = uuid4()
    raw_session = generate_opaque_token()
    raw_csrf = generate_opaque_token()
    now = datetime.now(UTC)
    failures: list[str] = []

    try:
        with tempfile.TemporaryDirectory(prefix="sahayak_drill_") as tmpdir:
            barrier_path = Path(tmpdir) / "revocation_barrier.jsonl"
            os.environ["REVOCATION_BARRIER_PATH"] = str(barrier_path)
            os.environ["REVOCATION_BARRIER_REQUIRED"] = "true"
            os.environ["REQUIRE_COOKIE_SESSION_AUTH"] = "false"
            get_settings.cache_clear()
            reset_revocation_cache()
            reset_barrier_memory()
            await dispose_engine()

            # 1. Seed disposable founder + active session
            phone_hash = hashlib.sha256(f"erasure-drill-{founder_id}".encode()).hexdigest()
            async with admin_engine.begin() as conn:
                await conn.execute(
                    text(
                        "INSERT INTO public.founders "
                        "(id, phone_hash, display_name, preferred_language, password_hash, "
                        "pin_failed_attempts, inactivity_timeout_sec, practice_mode_enabled, "
                        "permission_epoch, created_at) "
                        "VALUES (:id, :ph, 'Drill Erasure', 'en', 'drill-hash', 0, 300, false, 1, :now)"
                    ),
                    {"id": founder_id, "ph": phone_hash, "now": now},
                )
                created_founders.append(founder_id)
                await conn.execute(
                    text(
                        "INSERT INTO public.auth_sessions "
                        "(id, founder_id, session_token_hash, csrf_token_hash, permission_epoch, "
                        "expires_at, created_at) "
                        "VALUES (:sid, :fid, :sh, :ch, 1, :exp, :now)"
                    ),
                    {
                        "sid": session_id,
                        "fid": founder_id,
                        "sh": hash_session_token(raw_session),
                        "ch": hash_session_token(raw_csrf),
                        "exp": now + timedelta(hours=1),
                        "now": now,
                    },
                )

            bearer_token = create_access_token(founder_id, permission_epoch=1)

            # 2. Confirm both credentials work before erasure
            pre_cookie = await _authenticate_cookie_session(
                _make_request(cookies={SESSION_COOKIE_NAME: raw_session, CSRF_COOKIE_NAME: raw_csrf}),
                raw_session,
            )
            pre_bearer = await _authenticate_bearer(_make_request(), bearer_token)
            if pre_cookie != founder_id or pre_bearer != founder_id:
                failures.append("Pre-erasure authentication did not return expected founder_id")

            # 3. Erase account in DB + write durable out-of-DB barrier tombstone
            async with admin_engine.begin() as conn:
                await conn.execute(
                    text(
                        "UPDATE public.founders SET erased_at = :now, permission_epoch = 2 "
                        "WHERE id = :fid"
                    ),
                    {"fid": founder_id, "now": now},
                )
                await conn.execute(
                    text("UPDATE public.auth_sessions SET revoked_at = :now WHERE id = :sid"),
                    {"sid": session_id, "now": now},
                )
            record_erased_founder(founder_id)
            if not barrier_path.exists():
                failures.append("Out-of-DB revocation barrier file was not written")

            # 4. Simulate pre-erasure DB backup restore + full RAM cache reset
            async with admin_engine.begin() as conn:
                await conn.execute(
                    text(
                        "UPDATE public.founders SET erased_at = NULL, permission_epoch = 1 "
                        "WHERE id = :fid"
                    ),
                    {"fid": founder_id},
                )
                await conn.execute(
                    text("UPDATE public.auth_sessions SET revoked_at = NULL WHERE id = :sid"),
                    {"sid": session_id},
                )
            reset_revocation_cache()
            reset_barrier_memory()

            # 5. Both restored Bearer and restored cookie MUST still be rejected with 401
            for label, coro in (
                (
                    "bearer",
                    _authenticate_bearer(_make_request(), bearer_token),
                ),
                (
                    "cookie",
                    _authenticate_cookie_session(
                        _make_request(
                            cookies={SESSION_COOKIE_NAME: raw_session, CSRF_COOKIE_NAME: raw_csrf}
                        ),
                        raw_session,
                    ),
                ),
            ):
                rejected_401 = False
                try:
                    await coro
                except HTTPException as exc:
                    if exc.status_code == 401:
                        rejected_401 = True
                    else:
                        failures.append(f"Post-restore {label} raised HTTP {exc.status_code}, expected 401")
                        continue
                if not rejected_401:
                    failures.append(f"Post-restore {label} was NOT rejected after backup restore")
    finally:
        await dispose_engine()
        reset_revocation_cache()
        reset_barrier_memory()
        for key, prev in saved_env.items():
            if prev is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = prev
        get_settings.cache_clear()

    passed = not failures
    return DrillResult(
        name="backup_restore_erasure_survival",
        passed=passed,
        detail=(
            "Restored pre-erasure DB rows remained blocked (401) for both Bearer and cookie via out-of-DB barrier."
            if passed
            else "; ".join(failures)
        ),
        metadata={"failures": failures},
    )


async def run_all_drills() -> list[DrillResult]:
    settings = get_settings()
    admin_engine = create_async_engine(settings.database_admin_url)
    app_engine = create_async_engine(settings.database_url)
    created_founders: list[UUID] = []
    results: list[DrillResult] = []
    try:
        results.append(await drill_alembic_head(admin_engine))
        owner_a = await _seed_drill_owner_rows(admin_engine, tag="A")
        created_founders.append(owner_a["founder_id"])
        owner_b = await _seed_drill_owner_rows(admin_engine, tag="B")
        created_founders.append(owner_b["founder_id"])

        results.append(await drill_append_only_triggers(admin_engine, owner_a))
        results.append(await drill_force_rls_isolation(admin_engine, app_engine, owner_a, owner_b))
        results.append(await drill_backup_restore_erasure_survival(admin_engine, created_founders))
        results.append(check_pinned_sha256_files())
    finally:
        await _cleanup_drill_founders(admin_engine, created_founders)
        await dispose_engine()
        await app_engine.dispose()
        await admin_engine.dispose()
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify SahayakAI release & security drills.")
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON output.")
    args = parser.parse_args(argv)

    results = asyncio.run(run_all_drills())
    all_passed = all(r.passed for r in results)

    if args.json:
        print(
            json.dumps(
                {
                    "all_passed": all_passed,
                    "drills": [asdict(r) for r in results],
                },
                indent=2,
            )
        )
    else:
        for r in results:
            status_label = "PASS" if r.passed else "FAIL"
            print(f"[{status_label}] {r.name}: {r.detail}")
    return 0 if all_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
