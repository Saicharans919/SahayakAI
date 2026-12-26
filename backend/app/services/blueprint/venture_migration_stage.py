"""Inactive staged venture migration bodies share this guarded SQL contract.

No runtime caller/import registration. Never invoke for testing against a database.
Operator review and independently inspected catalog/privilege evidence remain required.
"""
import json
import re

from sqlalchemy import text

from . import venture_migration_preflight as preflight
from . import venture_storage_preview as storage

BASE = "0003_archetypes_and_udhaar"
INDEX = "0004_venture_owner_tx_index"
TABLES = "0005_venture_scope_tables"
PINNED_DDL = (
    "cfb4fd588fc73c686a32cf6d5a30249b5ecfe1d76ec49e7175d1789b98fefccc",
    "820fc6b4e412949b17ed058e1c43b145767dfceaf4dcad5e3d0a4fe610431802",
    "044d030433491907e03b1f5cb92048294584e985c6efdeaa271de35d510f9650",
)
_SIDE = ("venture_identities", "venture_selection_history", "venture_expense_links")
_INDEX_NAMES = ("founders_pkey", "transactions_pkey", "uq_transactions_founder_operation",
                "uq_tx_attribution_founder_id_id")
_BASE_NAMES = ("founders", "transactions", "audit_events")
_RESERVED = _BASE_NAMES + _INDEX_NAMES + _SIDE + tuple(x + "_pkey" for x in _SIDE) + ("uq_venture_selection_version",)
_NAMES_SQL = ", ".join("'" + x + "'" for x in _RESERVED)
_INDEX_SQL = ", ".join("'" + x + "'" for x in _INDEX_NAMES)


class MigrationHold(RuntimeError):
    """Metadata/phase did not prove the narrow prerequisite; never repair automatically."""


def _expect(actual, expected, reason):
    # Do not equate bools to numbers or tolerate extra/missing observations.
    if json.dumps(actual, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise MigrationHold(reason)


def _rows(conn, sql):
    return [dict(row) for row in conn.execute(text(sql)).mappings().all()]


_OBJECTS = f"""
SELECT n.nspname::text AS namespace, c.relname::text AS name,
       c.relkind::text AS kind, c.relpersistence::text AS persistence
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE c.relname IN ({_NAMES_SQL})
"""

# Exact *projected* old columns, not a claim about every existing table/column.
_TYPES = {"UUID": "uuid", "VARCHAR(120)": "character varying(120)",
          "VARCHAR(24)": "character varying(24)", "VARCHAR(64)": "character varying(64)",
          "JSONB": "jsonb", "TIMESTAMP WITH TIME ZONE": "timestamp with time zone"}
_COLUMN_ROWS = tuple((name, field, _TYPES[typ], not nullable)
                     for name, cols in preflight._base()["projected_columns"].items()
                     for field, typ, nullable in cols)
_COLUMN_VALUES = ", ".join("('" + t + "','" + c + "')" for t, c, _, _ in _COLUMN_ROWS)
_COLUMNS = f"""
SELECT wanted.table_name, wanted.column_name,
       pg_catalog.format_type(a.atttypid, a.atttypmod) AS type_name,
       a.attnotnull AS not_null
FROM (VALUES {_COLUMN_VALUES}) AS wanted(table_name, column_name)
JOIN pg_catalog.pg_class AS c ON c.relname = wanted.table_name
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace AND n.nspname = 'public'
JOIN pg_catalog.pg_attribute AS a ON a.attrelid = c.oid AND a.attname = wanted.column_name
WHERE a.attnum > 0 AND NOT a.attisdropped
"""

# Compare structural index facts, not an index name or pretty-printed SQL alone.
# Cast vectors before WITH ORDINALITY; ensure no predicate, expressions, INCLUDE,
# nondefault ordering/opclasses or mismatched collation.
_INDEXES = f"""
SELECT ix.relname::text AS name, tab.relname::text AS table_name,
       tn.nspname::text AS table_namespace, ns.nspname::text AS index_namespace,
       am.amname::text AS method,
       ARRAY(SELECT a.attname::text
             FROM pg_catalog.unnest(i.indkey::smallint[]) WITH ORDINALITY AS k(num,pos)
             JOIN pg_catalog.pg_attribute AS a ON a.attrelid = tab.oid AND a.attnum = k.num
             ORDER BY k.pos) AS keys,
       ARRAY(SELECT cn.nspname::text || '.' || oc.opcname::text
             FROM pg_catalog.unnest(i.indclass::oid[]) WITH ORDINALITY AS k(num,pos)
             JOIN pg_catalog.pg_opclass AS oc ON oc.oid = k.num
             JOIN pg_catalog.pg_namespace AS cn ON cn.oid = oc.opcnamespace
             ORDER BY k.pos) AS opclasses,
       ARRAY(SELECT v.opt FROM pg_catalog.unnest(i.indoption::smallint[]) WITH ORDINALITY AS v(opt,pos)
             ORDER BY v.pos) AS options,
       i.indnatts::int AS total_attributes, i.indnkeyatts::int AS key_attributes,
       i.indisunique AS is_unique, i.indisprimary AS is_primary,
       i.indimmediate AS immediate, i.indisvalid AS valid, i.indisready AS ready, i.indislive AS live,
       i.indpred IS NULL AS no_predicate, i.indexprs IS NULL AS no_expressions,
       ix.relowner = tab.relowner AS same_owner,
       NOT EXISTS (
           SELECT 1
           FROM pg_catalog.unnest(i.indkey::smallint[]) WITH ORDINALITY AS v(num,pos)
           LEFT JOIN pg_catalog.pg_attribute AS a ON a.attrelid = tab.oid AND a.attnum = v.num
           WHERE a.attcollation IS DISTINCT FROM i.indcollation[(v.pos-1)::int]
       ) AS matching_collations,
       con.conname::text AS constraint_name, con.contype::text AS constraint_type,
       con.convalidated AS constraint_validated, con.condeferrable AS constraint_deferrable,
       con.condeferred AS constraint_deferred
FROM pg_catalog.pg_class AS ix
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = ix.relnamespace
JOIN pg_catalog.pg_index AS i ON i.indexrelid = ix.oid
JOIN pg_catalog.pg_class AS tab ON tab.oid = i.indrelid
JOIN pg_catalog.pg_namespace AS tn ON tn.oid = tab.relnamespace
JOIN pg_catalog.pg_am AS am ON am.oid = ix.relam
LEFT JOIN pg_catalog.pg_constraint AS con ON con.conindid = ix.oid
 AND con.conrelid = tab.oid AND con.contype IN ('p','u','x')
WHERE ix.relname IN ({_INDEX_SQL})
"""

# After creation, a hostile/unreviewed default ACL may have granted a role direct
# access to a sidecar; hold (transaction rollback), never quietly revoke/repair.
_POST = """
SELECT c.relname::text AS name, c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced,
       (SELECT pg_catalog.count(*) FROM pg_catalog.pg_policy AS policy
        WHERE policy.polrelid = c.oid)::int AS policy_count,
       EXISTS (SELECT 1 FROM pg_catalog.pg_policy AS policy
        WHERE policy.polrelid = c.oid AND policy.polname = c.relname || '_selected_read'
          AND policy.polcmd = 'r' AND policy.polpermissive AND policy.polroles = ARRAY[0::oid]
          AND policy.polqual IS NOT NULL AND policy.polwithcheck IS NULL) AS selected_read_only,
       NOT EXISTS (SELECT 1
          FROM pg_catalog.aclexplode(COALESCE(c.relacl,pg_catalog.acldefault('r', c.relowner))) AS acl
          WHERE acl.grantee <> c.relowner) AS no_nonowner_grants
FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN
 ('venture_identities','venture_selection_history','venture_expense_links')
"""


def _sorted(rows):
    return sorted(rows, key=lambda x: json.dumps(x, sort_keys=True))


def _expected_indexes():
    def idx(name, table, keys, classes, primary=False, constraint=None):
        return dict(name=name, table_name=table, table_namespace="public", index_namespace="public",
                    method="btree", keys=keys, opclasses=["pg_catalog." + x for x in classes],
                    options=[0] * len(keys), total_attributes=len(keys), key_attributes=len(keys),
                    is_unique=True, is_primary=primary, immediate=True, valid=True, ready=True, live=True,
                    no_predicate=True, no_expressions=True, same_owner=True, matching_collations=True,
                    constraint_name=name if constraint else None, constraint_type=constraint,
                    constraint_validated=True if constraint else None,
                    constraint_deferrable=False if constraint else None,
                    constraint_deferred=False if constraint else None)
    return [
        idx("founders_pkey", "founders", ["id"], ["uuid_ops"], True, "p"),
        idx("transactions_pkey", "transactions", ["id"], ["uuid_ops"], True, "p"),
        idx("uq_transactions_founder_operation", "transactions", ["founder_id", "operation_id"],
            ["uuid_ops", "text_ops"], constraint="u"),
        idx("uq_tx_attribution_founder_id_id", "transactions", ["founder_id", "id"], ["uuid_ops","uuid_ops"]),
    ]


def _catalog(conn):
    base = [dict(namespace="public", name=x, kind="r", persistence="p") for x in _BASE_NAMES]
    base += [dict(namespace="public", name=x, kind="i", persistence="p") for x in _INDEX_NAMES]
    _expect(_sorted(_rows(conn,_OBJECTS)), _sorted(base), "namespace_or_required_object_mismatch")
    columns = [dict(table_name=t,column_name=c,type_name=typ,not_null=nn) for t,c,typ,nn in _COLUMN_ROWS]
    _expect(_sorted(_rows(conn,_COLUMNS)), _sorted(columns), "base_column_contract_mismatch")
    _expect(_sorted(_rows(conn,_INDEXES)), _sorted(_expected_indexes()), "index_or_constraint_not_exact")


def _qualify(sql):
    # A pinned, closed DDL template, not input-driven SQL substitution. Pin first.
    names = "|".join(_BASE_NAMES + _SIDE)
    sql = re.sub(r"\b(CREATE TABLE|REFERENCES|ALTER TABLE|ON) (" + names + r")\b", r"\1 public.\2", sql)
    return sql.replace("current_setting(", "pg_catalog.current_setting(")


def statements():
    if preflight.intent_digests() != PINNED_DDL:
        raise MigrationHold("reviewed_ddl_changed")
    bundle = storage.ddl_intent()
    # Existing mirrors must never be created; index is external/not executed here.
    if len(bundle.proposed_tables) != 3 or len(bundle.read_policies) != 9:
        raise MigrationHold("unexpected_ddl_shape")
    return tuple(_qualify(s) for s in (*bundle.proposed_tables, *bundle.read_policies))


def _phase(op, env, *, previous, target, phase):
    ctx = op.get_context()
    # Intentionally not usable for offline --sql, generic head rollout, or a
    # combined phase. -x is explicit operator intent, not an authorization token.
    if (ctx.as_sql or ctx.dialect.name != "postgresql" or not ctx.impl.transactional_ddl
            or env.get_x_argument() != ["venture_phase=" + phase]
            or env.get_revision_argument() != target
            or ctx.get_current_heads() != (previous,)):
        raise MigrationHold("explicit_online_phase_and_predecessor_required")
    conn = op.get_bind()
    if not conn.in_transaction():
        raise MigrationHold("transaction_required")
    statements()  # Verify frozen design hashes before any catalog or DDL call.
    return conn


def verify_existing_index(op, env):
    """0004: reads catalog only; never creates/drops/reindexes, never autocommits."""
    conn = _phase(op, env, previous=BASE, target=INDEX, phase="owner_tx_index")
    _catalog(conn)


def install_sidecars(op, env):
    """0005: verified additive table creation in caller's single DDL transaction."""
    conn = _phase(op, env, previous=INDEX, target=TABLES, phase="scope_tables")
    _catalog(conn)
    # Obtain a cooperating DDL lock before the second catalog check. Do not
    # claim this protects against privileged uncoordinated operations or RLS.
    conn.execute(text("LOCK TABLE public.founders, public.transactions, public.audit_events IN SHARE ROW EXCLUSIVE MODE"))
    _catalog(conn)
    for sql in statements():
        op.execute(sql)
    expected = [dict(name=x, rls_enabled=True, rls_forced=True, policy_count=1,
                     selected_read_only=True,no_nonowner_grants=True) for x in _SIDE]
    _expect(_sorted(_rows(conn,_POST)), _sorted(expected), "rls_policy_or_default_acl_drift")


def refuse_downgrade():
    raise MigrationHold("retain_venture_history_no_automatic_downgrade")
