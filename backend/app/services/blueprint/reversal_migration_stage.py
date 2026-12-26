"""Proposed inactive PostgreSQL 16 reversal-edge integrity migration.

Uses reviewed 0005 predecessor. Never import from application routes. No
automatic index creation, row repair, grants, activation, or DB invocation.
"""
import json

from sqlalchemy import text

from . import venture_migration_stage as prior

INDEX_REVISION = "0006_reversal_target_index"
INTEGRITY_REVISION = "0007_reversal_owner_integrity"
INDEX_NAME = "uq_tx_reversal_founder_target"
FK_NAME = "fk_tx_reversal_same_owner"
CHECK_NAME = "ck_tx_reversal_not_self"
OLD_FK_NAME = "transactions_reverses_txn_id_fkey"
MigrationHold = prior.MigrationHold

# For explicit operator review/independent authorization OUTSIDE any transaction,
# never executed by the functions below. All nonnull links, irrespective of type.
EXTERNAL_INDEX_SQL = (
    "CREATE UNIQUE INDEX CONCURRENTLY uq_tx_reversal_founder_target "
    "ON public.transactions (founder_id, reverses_txn_id) "
    "WHERE reverses_txn_id IS NOT NULL"
)

_LOCK = "LOCK TABLE public.transactions IN SHARE ROW EXCLUSIVE MODE"
_VERSION = "SELECT version_num::text AS version FROM public.alembic_version"
_ROLE = """
SELECT pg_catalog.current_setting('server_version_num')::int BETWEEN 160000 AND 169999 AS pg16,
       EXISTS (SELECT 1 FROM pg_catalog.pg_roles AS r
               WHERE r.rolname = current_user AND (r.rolsuper OR r.rolbypassrls))
           AS can_see_all_rows
"""
_ROW_SECURITY = "SELECT pg_catalog.current_setting('row_security') AS setting"
_SET_ROW_SECURITY = "SET LOCAL row_security = off"
_LEDGER = """
SELECT c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced,
       EXISTS (
           SELECT 1 FROM pg_catalog.pg_roles AS r
           WHERE r.rolname = 'sahayak_app' AND NOT r.rolsuper AND NOT r.rolbypassrls
             AND r.oid <> c.relowner
             AND pg_catalog.has_table_privilege(r.oid, c.oid, 'SELECT')
             AND pg_catalog.has_table_privilege(r.oid, c.oid, 'INSERT')
             AND NOT pg_catalog.has_table_privilege(r.oid, c.oid, 'UPDATE')
             AND NOT pg_catalog.has_any_column_privilege(r.oid, c.oid, 'UPDATE')
             AND NOT pg_catalog.has_table_privilege(r.oid, c.oid, 'DELETE')
             AND NOT pg_catalog.has_table_privilege(r.oid, c.oid, 'TRUNCATE')
       ) AS app_append_only_nonbypass
FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'transactions'
"""


def _extend(template, old, new):
    """Extend exact reviewed, closed prior catalog templates, never user input."""
    if template.count(old) != 1:
        raise MigrationHold("prior_catalog_template_changed")
    return template.replace(old, new)


_OBJECTS = _extend(prior._OBJECTS, prior._NAMES_SQL, prior._NAMES_SQL + ", '" + INDEX_NAME + "'")
_EXTRA_COLUMNS = (
    ("transactions", "amount", "numeric(12,2)", True),
    ("transactions", "currency", "character varying(3)", True),
    ("transactions", "order_id", "uuid", False),
)
_COLUMN_ROWS = prior._COLUMN_ROWS + _EXTRA_COLUMNS
_extra_values = ", ".join("('" + t + "','" + c + "')" for t,c,_,_ in _EXTRA_COLUMNS)
_COLUMNS = _extend(prior._COLUMNS, prior._COLUMN_VALUES, prior._COLUMN_VALUES + ", " + _extra_values)
_INDEXES = _extend(
    _extend(prior._INDEXES, prior._INDEX_SQL, prior._INDEX_SQL + ", '" + INDEX_NAME + "'"),
    "i.indpred IS NULL AS no_predicate, i.indexprs IS NULL AS no_expressions,",
    """i.indpred IS NULL AS no_predicate, i.indexprs IS NULL AS no_expressions,
       pg_catalog.pg_get_expr(i.indpred, i.indrelid, false) AS predicate,
       i.indnullsnotdistinct AS nulls_not_distinct,""",
)
_CONSTRAINTS = f"""
SELECT co.conname::text AS name, co.contype::text AS kind,
       tn.nspname::text AS table_namespace, tab.relname::text AS table_name,
       rn.nspname::text AS target_namespace, ref.relname::text AS target_name,
       CASE WHEN co.contype = 'f' THEN ARRAY(
           SELECT a.attname::text FROM pg_catalog.unnest(co.conkey) WITH ORDINALITY AS k(num,pos)
           JOIN pg_catalog.pg_attribute AS a ON a.attrelid = tab.oid AND a.attnum = k.num
           ORDER BY k.pos) ELSE ARRAY[]::text[] END AS keys,
       CASE WHEN co.contype = 'f' THEN ARRAY(
           SELECT a.attname::text FROM pg_catalog.unnest(co.confkey) WITH ORDINALITY AS k(num,pos)
           JOIN pg_catalog.pg_attribute AS a ON a.attrelid = ref.oid AND a.attnum = k.num
           ORDER BY k.pos) ELSE ARRAY[]::text[] END AS target_keys,
       CASE WHEN co.contype = 'f' THEN co.confmatchtype::text END AS match_type,
       CASE WHEN co.contype = 'f' THEN co.confupdtype::text END AS update_action,
       CASE WHEN co.contype = 'f' THEN co.confdeltype::text END AS delete_action,
       CASE WHEN co.contype = 'c' THEN pg_catalog.pg_get_expr(co.conbin, co.conrelid, false) END AS predicate,
       ix.relname::text AS supporting_index, ins.nspname::text AS supporting_namespace,
       co.convalidated AS validated, co.condeferrable AS deferrable, co.condeferred AS deferred,
       co.conislocal AS local_constraint, co.coninhcount::int AS inheritance_count,
       co.conparentid = 0 AS no_parent
FROM pg_catalog.pg_constraint AS co
JOIN pg_catalog.pg_class AS tab ON tab.oid = co.conrelid
JOIN pg_catalog.pg_namespace AS tn ON tn.oid = tab.relnamespace
LEFT JOIN pg_catalog.pg_class AS ref ON ref.oid = co.confrelid
LEFT JOIN pg_catalog.pg_namespace AS rn ON rn.oid = ref.relnamespace
LEFT JOIN pg_catalog.pg_class AS ix ON ix.oid = co.conindid
LEFT JOIN pg_catalog.pg_namespace AS ins ON ins.oid = ix.relnamespace
WHERE co.conname IN ('{OLD_FK_NAME}', '{FK_NAME}', '{CHECK_NAME}')
"""
# One aggregate row only; no founder, target, note, label, or transaction IDs
# leave this query. A null link is intentionally outside all these counts.
_COUNTS = """
WITH edges AS (
    SELECT e.founder_id, e.id, e.reverses_txn_id, e.txn_type, e.committed_status,
           e.amount, e.currency, e.order_id, t.id AS original_id,
           t.founder_id AS original_owner, t.txn_type AS original_type,
           t.committed_status AS original_status, t.reverses_txn_id AS original_link,
           t.amount AS original_amount, t.currency AS original_currency,
           t.order_id AS original_order
    FROM public.transactions AS e
    LEFT JOIN public.transactions AS t ON t.id = e.reverses_txn_id
    WHERE e.reverses_txn_id IS NOT NULL
)
SELECT
    (SELECT pg_catalog.count(*) FROM (
        SELECT founder_id, reverses_txn_id FROM edges
        GROUP BY founder_id, reverses_txn_id HAVING pg_catalog.count(*) > 1
    ) dup) AS duplicate_target_groups,
    pg_catalog.count(*) FILTER (WHERE original_id IS NULL) AS missing_targets,
    pg_catalog.count(*) FILTER (WHERE original_id IS NOT NULL AND founder_id <> original_owner)
        AS cross_owner_targets,
    pg_catalog.count(*) FILTER (WHERE id = reverses_txn_id) AS self_targets,
    pg_catalog.count(*) FILTER (
        WHERE txn_type <> 'reversal' OR committed_status <> 'reversed'
           OR (original_id IS NOT NULL AND (
               original_type NOT IN ('sale','expense','advance','owner_draw','udhaar_sale','udhaar_settlement')
               OR original_status <> 'committed' OR original_link IS NOT NULL
               OR amount IS DISTINCT FROM original_amount
               OR currency IS DISTINCT FROM original_currency
               OR order_id IS DISTINCT FROM original_order
               OR amount <= 0 OR amount = 'NaN'::numeric
           ))
    ) AS malformed_linked_rows
FROM edges
"""
_COUNT_FIELDS = ("duplicate_target_groups", "missing_targets", "cross_owner_targets",
                 "self_targets", "malformed_linked_rows")

# Additive only, no change to old single-column FK, owner-operation UNIQUE,
# account/venture ACLs or any legacy rows. MATCH SIMPLE permits nullable links.
INTEGRITY_DDL = (
    f"ALTER TABLE public.transactions ADD CONSTRAINT {FK_NAME} "
    "FOREIGN KEY (founder_id, reverses_txn_id) REFERENCES public.transactions (founder_id, id) "
    "MATCH SIMPLE ON DELETE RESTRICT ON UPDATE NO ACTION NOT DEFERRABLE INITIALLY IMMEDIATE NOT VALID",
    f"ALTER TABLE public.transactions ADD CONSTRAINT {CHECK_NAME} "
    "CHECK (reverses_txn_id IS DISTINCT FROM id) NOT VALID",
    f"ALTER TABLE public.transactions VALIDATE CONSTRAINT {FK_NAME}",
    f"ALTER TABLE public.transactions VALIDATE CONSTRAINT {CHECK_NAME}",
)


def _objects(*, has_index):
    tables = prior._BASE_NAMES + prior._SIDE
    indexes = prior._INDEX_NAMES + tuple(x + "_pkey" for x in prior._SIDE) + ("uq_venture_selection_version",)
    if has_index:
        indexes += (INDEX_NAME,)
    return [dict(namespace="public",name=x,kind="r",persistence="p") for x in tables] + [
        dict(namespace="public",name=x,kind="i",persistence="p") for x in indexes]


def _indexes(*, has_index):
    # Preserve old PK, composite owner/id and immediate owner-op unique exactly.
    rows = [dict(x, predicate=None, nulls_not_distinct=False) for x in prior._expected_indexes()]
    if has_index:
        template = next(x for x in rows if x["name"] == "uq_tx_attribution_founder_id_id")
        rows.append(dict(template, name=INDEX_NAME, keys=["founder_id","reverses_txn_id"],
                         no_predicate=False, predicate="(reverses_txn_id IS NOT NULL)"))
    return rows


def _constraints(*, installed):
    common = dict(table_namespace="public",table_name="transactions",validated=True,
                  deferrable=False,deferred=False,local_constraint=True,inheritance_count=0,no_parent=True)
    old = dict(common,name=OLD_FK_NAME,kind="f",target_namespace="public",target_name="transactions",
               keys=["reverses_txn_id"],target_keys=["id"],match_type="s",update_action="a",
               delete_action="a",predicate=None,supporting_index="transactions_pkey",supporting_namespace="public")
    if not installed:
        return [old]
    new = dict(old,name=FK_NAME,keys=["founder_id","reverses_txn_id"],target_keys=["founder_id","id"],
               delete_action="r",supporting_index="uq_tx_attribution_founder_id_id")
    check = dict(common,name=CHECK_NAME,kind="c",target_namespace=None,target_name=None,
                 keys=[],target_keys=[],match_type=None,update_action=None,delete_action=None,
                 predicate="(reverses_txn_id IS DISTINCT FROM id)",supporting_index=None,supporting_namespace=None)
    return [old,new,check]


def _catalog(conn, *, has_index, installed=False):
    prior._expect(prior._sorted(prior._rows(conn,_OBJECTS)),prior._sorted(_objects(has_index=has_index)),
                  "reversal_namespace_or_object_mismatch")
    cols=[dict(table_name=t,column_name=c,type_name=typ,not_null=nn) for t,c,typ,nn in _COLUMN_ROWS]
    prior._expect(prior._sorted(prior._rows(conn,_COLUMNS)),prior._sorted(cols),"reversal_column_mismatch")
    prior._expect(prior._sorted(prior._rows(conn,_INDEXES)),prior._sorted(_indexes(has_index=has_index)),
                  "reversal_index_or_prerequisite_not_exact")
    prior._expect(prior._sorted(prior._rows(conn,_CONSTRAINTS)),prior._sorted(_constraints(installed=installed)),
                  "reversal_constraint_not_exact")
    prior._expect(prior._rows(conn,_LEDGER),[dict(rls_enabled=True,rls_forced=True,app_append_only_nonbypass=True)],
                  "ledger_rls_or_app_privilege_mismatch")


def _full_visibility(conn):
    """Requires an already authorized migration DBA, not a new role or bypass grant."""
    if not conn.in_transaction():
        raise MigrationHold("transaction_required")
    prior._expect(prior._rows(conn,_ROLE),[dict(pg16=True,can_see_all_rows=True)],
                  "complete_pg16_catalog_and_row_visibility_required")
    conn.execute(text(_SET_ROW_SECURITY))
    prior._expect(prior._rows(conn,_ROW_SECURITY),[dict(setting="off")],"row_visibility_not_proven")
    # If the role cannot truly read all FORCE-RLS rows, PostgreSQL fails queries
    # with row_security off rather than silently returning a filtered count.


def _zero_anomalies(conn):
    rows = prior._rows(conn,_COUNTS)
    if (len(rows) != 1 or set(rows[0]) != set(_COUNT_FIELDS)
            or any(type(v) is not int or v < 0 for v in rows[0].values())):
        raise MigrationHold("invalid_linked_history_counts")
    counts = rows[0]
    if any(counts.values()):
        raise MigrationHold("linked_edge_history_needs_review:" + json.dumps(counts,sort_keys=True))
    return counts


def preflight_external_index(conn):
    """Counts-only, exact current0005 and absent index; DOES NOT execute index SQL.

    Perform inside an independently authorized inspected transaction. A later
    explicit concurrent index command is separately reviewed outside a
    transaction; its build and the staged verifier recheck remaining races.
    """
    if not conn.in_transaction():
        raise MigrationHold("transaction_required")
    prior.statements()
    _full_visibility(conn)
    prior._expect(prior._rows(conn,_VERSION),[dict(version=prior.TABLES)],"external_index_requires_0005")
    _catalog(conn,has_index=False)
    conn.execute(text(_LOCK))
    _catalog(conn,has_index=False)
    return _zero_anomalies(conn)


def _checked_stage(op, env, *, previous, target, phase):
    conn=prior._phase(op,env,previous=previous,target=target,phase=phase)
    _full_visibility(conn)
    _catalog(conn,has_index=True)
    # Serialize the final checks with API writers and ordinary DDL. A
    # migration window remains mandatory; no protection against privileged
    # uncoordinated administrators is claimed.
    conn.execute(text(_LOCK))
    _catalog(conn,has_index=True)
    _zero_anomalies(conn)
    return conn


def verify_reversal_index(op,env):
    """0006: no persistent DDL except Alembic's own revision bookkeeping."""
    _checked_stage(op,env,previous=prior.TABLES,target=INDEX_REVISION,phase="reversal_target_index")


def install_reversal_integrity(op,env):
    """0007: atomic additive owner-qualified FK and structural self CHECK."""
    conn=_checked_stage(op,env,previous=INDEX_REVISION,target=INTEGRITY_REVISION,phase="reversal_owner_integrity")
    for sql in INTEGRITY_DDL:
        op.execute(sql)
    _catalog(conn,has_index=True,installed=True)
    _zero_anomalies(conn)
    # No commit here; any exception propagates to Alembic's encompassing DDL
    # transaction. No data rewrites, no role change, no downgrade deletion.


def refuse_downgrade():
    raise MigrationHold("retain_reversal_history_no_automatic_downgrade")
