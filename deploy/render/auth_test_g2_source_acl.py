"""One guarded, catalog-verified repair of the documented source lookup ACL.

Never query source founder data or invoke its lookup. The only persistent
source mutation allowed here is removing the PUBLIC EXECUTE entry from the
exact migration-0001 phone lookup. The caller holds the g2 install lock.
"""
from __future__ import annotations

SOURCE_DB = "sahayakai_staging"
ADMIN = "sahayak_stage_admin"
APP_ROLE = "sahayak_app"
LEGACY_DB = "sahayakai_auth_test"
LEGACY_ROLE = "sahayak_auth_test_app"
G2_DB = "sahayakai_auth_test_g2"
G2_ROLE = "sahayak_auth_test_g2_app"
SOURCE_LOCK = 424818701
HEAD = "0006_written_quotes_and_barriers"

# Exact non-secret body and type names from migration 0001. No execution.
PHONE_BODY = """SELECT f.id, f.display_name, f.preferred_language,
 f.password_hash, f.pin_hash, f.pin_failed_attempts, f.pin_locked_until,
 f.practice_mode_enabled FROM public.founders f
 WHERE f.phone_hash = p_phone_hash LIMIT 1;"""
PHONE_ARGS = (
    "p_phone_hash", "id", "display_name", "preferred_language", "password_hash",
    "pin_hash", "pin_failed_attempts", "pin_locked_until", "practice_mode_enabled",
)
PHONE_TYPES = (
    "text", "uuid", "character varying", "character varying", "text", "text",
    "integer", "timestamp with time zone", "boolean",
)
PHONE_MODES = ("i", "t", "t", "t", "t", "t", "t", "t", "t")
REVOKE_PHONE_PUBLIC = "REVOKE EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(text) FROM PUBLIC RESTRICT"
# PostgreSQL overload resolution otherwise infers name/text for two unknown
# parameters, whereas asyncpg supplies the catalog function OID as an integer.
FUNCTION_EXECUTE = "SELECT has_function_privilege($1::name,$2::oid,'EXECUTE')"

HOLD_CODES = frozenset({
    "source_lock_busy", "source_identity", "source_lineage", "source_phone_shape",
    "source_phone_grant", "source_other_privilege", "partial_generation",
    "source_acl_postcheck", "source_acl_transaction",
})


class SourceAclHold(RuntimeError):
    """Only this closed code can be printed; never exception bodies from PG."""
    def __init__(self, code):
        if code not in HOLD_CODES:
            code = "source_acl_transaction"
        self.code = code
        super().__init__(code)


def require(condition, code):
    if not condition:
        raise SourceAclHold(code)


# Only catalog queries; no invocation of functions named here.
PUBLIC_PHONE_EXECUTE = """
SELECT EXISTS(
 SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
 WHERE n.nspname='public' AND p.proname='auth_lookup_founder_by_phone_hash'
 AND a.grantee=0 AND a.privilege_type='EXECUTE')
"""
SOURCE_OTHER_PRIVILEGE = """
SELECT EXISTS(
 SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
 AND (has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname='auth_lookup_session_by_token_hash'
 AND has_function_privilege($1,p.oid,'EXECUTE'))
"""
SOURCE_ANY_PRIVILEGE = """
SELECT EXISTS(
 SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
 AND (has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN (
 'auth_lookup_founder_by_phone_hash','auth_lookup_session_by_token_hash')
 AND has_function_privilege($1,p.oid,'EXECUTE'))
"""
PHONE_METADATA = """
SELECT p.oid, p.proowner AS owner_oid, r.rolname AS owner_name, p.prosrc,
 p.proconfig, p.proargnames, ARRAY(SELECT mode::text FROM unnest(p.proargmodes) mode) AS proargmodes,
 ARRAY(SELECT format_type(arg,NULL) FROM unnest(p.proallargtypes) arg) AS argtypes,
 p.prokind::text AS prokind, p.prosecdef, p.proretset, l.lanname,
 (p.pronargs=1 AND p.proargtypes[0]='text'::regtype
  AND p.prorettype='record'::regtype AND p.pronargdefaults=0
  AND p.provariadic=0 AND NOT p.proleakproof AND p.provolatile='v'
  AND p.proparallel='u' AND NOT p.proisstrict) AS signature
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 JOIN pg_roles r ON r.oid=p.proowner JOIN pg_language l ON l.oid=p.prolang
 WHERE n.nspname='public' AND p.proname='auth_lookup_founder_by_phone_hash'
"""
PHONE_ACL = """
SELECT a.grantor,a.grantee,a.privilege_type,a.is_grantable
 FROM pg_proc p CROSS JOIN LATERAL
 aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
 WHERE p.oid=$1
"""
ROLE_SAFE = """
SELECT EXISTS(SELECT 1 FROM pg_roles r WHERE rolname=$1 AND rolcanlogin
 AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication)
 AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid))
"""
EXACT_CONTROL_TABLE = """
SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='public' AND c.relname=$1
 AND c.relkind='r' AND r.rolname=$2 AND NOT c.relrowsecurity AND NOT c.relhasrules
 AND NOT EXISTS(SELECT 1 FROM pg_inherits WHERE inhparent=c.oid OR inhrelid=c.oid)
 AND NOT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
  AND (a.attgenerated<>'' OR a.atttypid NOT IN ('text'::regtype,'varchar'::regtype)))
 AND ARRAY(SELECT a.attname::text FROM pg_attribute a WHERE a.attrelid=c.oid
  AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attname::text)=$3::text[])
"""


async def assert_identity(conn, db, code):
    require(await conn.fetchval(
        "SELECT current_user=$1 AND current_database()=$2 AND "
        "current_setting('server_version_num')::int BETWEEN 160000 AND 169999",
        ADMIN, db), code)


async def assert_source_lineage(conn):
    await assert_identity(conn, SOURCE_DB, "source_identity")
    require(await conn.fetchval(EXACT_CONTROL_TABLE, "sahayak_render_preview_install", ADMIN, ["mode"]),
            "source_lineage")
    require(await conn.fetchval(
        "SELECT count(*)=1 AND COALESCE(bool_and(mode='fictional-read-only-v1'),false)"
        " FROM ONLY public.sahayak_render_preview_install"), "source_lineage")
    require(await conn.fetchval(EXACT_CONTROL_TABLE, "alembic_version", ADMIN, ["version_num"]),
            "source_lineage")
    require(await conn.fetchval(
        "SELECT count(*)=1 AND COALESCE(bool_and(version_num=$1),false) FROM ONLY public.alembic_version",
        HEAD), "source_lineage")


async def assert_partial_generation(anchor, g2):
    # A known held generation only, not a new/unknown or previously live DB.
    for name in (LEGACY_DB, G2_DB):
        require(await anchor.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_database d
            JOIN pg_roles r ON r.oid=d.datdba WHERE datname=$1 AND datallowconn AND rolname=$2)""",
            name, ADMIN), "partial_generation")
    for role in (LEGACY_ROLE, G2_ROLE, APP_ROLE):
        require(await anchor.fetchval(ROLE_SAFE, role), "partial_generation")
    require(await anchor.fetchval("""SELECT rolcreatedb AND rolcreaterole
        FROM pg_roles WHERE rolname=current_user"""), "partial_generation")
    for role, db in ((LEGACY_ROLE, G2_DB), (G2_ROLE, LEGACY_DB), (APP_ROLE, G2_DB)):
        require(not await anchor.fetchval("SELECT has_database_privilege($1,$2,'CONNECT')", role, db),
                "partial_generation")
    require(await anchor.fetchval("SELECT has_database_privilege($1,$2,'CONNECT')", G2_ROLE, G2_DB),
            "partial_generation")
    async with g2.transaction(readonly=True):
        await assert_identity(g2, G2_DB, "partial_generation")
        require(await g2.fetchval(EXACT_CONTROL_TABLE, "sahayak_auth_test_install_g2", ADMIN,
                                 ["boot", "generation", "mode"]), "partial_generation")
        require(await g2.fetchval("""SELECT count(*)=1 AND COALESCE(bool_and(
            mode='authenticated-test-v1' AND generation='g2' AND boot='held'),false)
            FROM ONLY public.sahayak_auth_test_install_g2"""), "partial_generation")
        require(not await g2.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_class c
            JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
            AND c.relkind IN ('r','p','v','m','f') AND c.relname<>'sahayak_auth_test_install_g2')"""),
            "partial_generation")
        require(not await g2.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_extension
            WHERE extname IN ('vector','pgcrypto'))"""), "partial_generation")


def _phone_shape(row):
    return (
        row["owner_name"] == ADMIN and row["signature"] is True
        and row["prokind"] == "f" and row["prosecdef"] is True
        and row["proretset"] is True and row["lanname"] == "sql"
        and tuple(row["proconfig"] or ()) == ("search_path=public",)
        and tuple(row["proargnames"] or ()) == PHONE_ARGS
        and tuple(row["proargmodes"] or ()) == PHONE_MODES
        and tuple(row["argtypes"] or ()) == PHONE_TYPES
        and " ".join(row["prosrc"].split()) == " ".join(PHONE_BODY.split())
    )


async def _phone_snapshot(conn):
    rows = await conn.fetch(PHONE_METADATA)
    require(len(rows) == 1, "source_phone_shape")
    row = dict(rows[0])
    require(_phone_shape(row), "source_phone_shape")
    acl = frozenset((a["grantor"], a["grantee"], a["privilege_type"], a["is_grantable"])
                    for a in await conn.fetch(PHONE_ACL, row["oid"]))
    return row, acl


async def _explicit_app_grant(conn, row, acl):
    app_oid = await conn.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", APP_ROLE)
    require(app_oid is not None and
            (row["owner_oid"], app_oid, "EXECUTE", False) in acl,
            "source_phone_grant")
    require(await conn.fetchval(FUNCTION_EXECUTE, APP_ROLE, row["oid"]),
            "source_phone_grant")
    return app_oid


async def repair_if_required(anchor, open_g2):
    """Return True after exactly one guarded ACL correction or False if unneeded.

    open_g2 is a zero-argument async connection factory for the exact admin
    URL already pinned by bootstrap.plan, only used if PUBLIC execution exists.
    The entire source correction is atomic, with no downgrade on mismatch.
    """
    if not await anchor.fetchval(PUBLIC_PHONE_EXECUTE):
        # An ordinary restart after the completed repair never changes source ACL.
        # If the source lookup exists, verify its intended direct grant without
        # touching anything. A tiny disposable anchor without a lookup stays valid.
        if await anchor.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
            AND p.proname='auth_lookup_founder_by_phone_hash')"""):
            await assert_source_lineage(anchor)
            row, acl = await _phone_snapshot(anchor)
            await _explicit_app_grant(anchor, row, acl)
        if await anchor.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)", G2_ROLE):
            require(not await anchor.fetchval(SOURCE_ANY_PRIVILEGE, G2_ROLE), "source_other_privilege")
        return False
    g2 = None
    try:
        # Source bootstrap takes the same advisory lock for its migration. Hold
        # the xact lock until the compare-and-revoke is committed or rolled back.
        async with anchor.transaction():
            await anchor.execute("SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='4s'")
            require(await anchor.fetchval("SELECT pg_try_advisory_xact_lock($1::bigint)", SOURCE_LOCK),
                    "source_lock_busy")
            await assert_source_lineage(anchor)
            before, acl = await _phone_snapshot(anchor)
            app_oid = await _explicit_app_grant(anchor, before, acl)
            public = frozenset(a for a in acl if a[1] == 0)
            require(public == {(before["owner_oid"], 0, "EXECUTE", False)}, "source_phone_grant")
            # A direct g2 grant, an unsafe role or another source privilege is
            # not repaired by this specifically authorized PUBLIC revocation.
            g2 = await open_g2()
            await assert_partial_generation(anchor, g2)
            g2_oid = await anchor.fetchval("SELECT oid FROM pg_roles WHERE rolname=$1", G2_ROLE)
            require(g2_oid is not None and not any(a[1] == g2_oid for a in acl),
                    "source_phone_grant")
            require(await anchor.fetchval(FUNCTION_EXECUTE, G2_ROLE, before["oid"]),
                    "source_phone_grant")
            require(not await anchor.fetchval(SOURCE_OTHER_PRIVILEGE, G2_ROLE), "source_other_privilege")
            await anchor.execute(REVOKE_PHONE_PUBLIC)
            after, after_acl = await _phone_snapshot(anchor)
            # Preserve the same identity, implementation, all non-PUBLIC grants
            # (including grantor and grant option), and intended application's access.
            require(after == before and after_acl == acl - public, "source_acl_postcheck")
            require(await _explicit_app_grant(anchor, after, after_acl) == app_oid,
                    "source_acl_postcheck")
            require(not await anchor.fetchval(PUBLIC_PHONE_EXECUTE)
                    and not await anchor.fetchval(SOURCE_ANY_PRIVILEGE, G2_ROLE),
                    "source_acl_postcheck")
        return True
    except SourceAclHold:
        raise
    except Exception:
        raise SourceAclHold("source_acl_transaction") from None
    finally:
        if g2 is not None:
            g2.terminate()
