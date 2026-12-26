"""Inactive ordinary scoped expense authority. No actual SQL execution on import.

Stage 0009 verifies two separately built exact concurrent partial indexes and
an empty reserved namespace. It never builds/repairs indexes, creates a login,
grants membership to app/selection roles or alters legacy rows.
"""
import re

from sqlalchemy import text

from . import venture_migration_stage as prior
from . import reversal_migration_stage as reversal
from . import venture_selection_authority_stage as sel

REVISION="0009_venture_expense_authority"
PREVIOUS=sel.REVISION
WRITER="sahayak_venture_expense_writer"
PREFIX="vexp1_"
LINK_EVENT="venture_expense_linked_v1"
COMPILER_EVENT="compiler_action_committed"
CAP_EVENT="capital_firewall_review_saved_v1"
LINK_INDEX="uq_venture_link_audit_owner_entity"
COMMIT_INDEX="uq_venture_compiler_audit_owner_op"
EXTERNAL_INDEX_SQL=(
    f"CREATE UNIQUE INDEX CONCURRENTLY {LINK_INDEX} ON public.audit_events (founder_id, entity_id) WHERE event_type = '{LINK_EVENT}'",
    f"CREATE UNIQUE INDEX CONCURRENTLY {COMMIT_INDEX} ON public.audit_events (founder_id, operation_id) WHERE event_type = '{COMPILER_EVENT}' AND pg_catalog.starts_with(operation_id, '{PREFIX}')",
)
SIDE=sel.TABLES
BASE=("transactions","audit_events","founder_context")
ALL=SIDE+BASE
TABLE_LIST=", ".join("'"+x+"'" for x in ALL)
OWNER=sel.OWNER
CHOSEN=sel.CHOSEN
SCOPE=(CHOSEN+" AND selection_id::text = NULLIF(pg_catalog.current_setting('app.current_selection_id', true), '')"
       " AND selection_version::text = NULLIF(pg_catalog.current_setting('app.current_selection_version', true), '')"
       " AND selection_version = 1")
ORDINARY=("txn_type = 'expense' AND currency = 'INR' AND committed_status = 'committed'"
          " AND amount > 0 AND amount <> 'NaN'::numeric AND NOT is_udhaar"
          " AND order_id IS NULL AND reverses_txn_id IS NULL AND udhaar_settled_for_txn_id IS NULL"
          " AND operation_id ~ '^vexp1_[0-9a-f]{32}$'")
AUDIT_READ=(f"CASE event_type WHEN '{CAP_EVENT}' THEN true WHEN '{COMPILER_EVENT}' THEN true "
            f"WHEN '{LINK_EVENT}' THEN true ELSE false END")
AUDIT_APPEND=(OWNER+" AND operation_id ~ '^vexp1_[0-9a-f]{32}$' AND entity_id IS NOT NULL"
    f" AND CASE event_type WHEN '{COMPILER_EVENT}' THEN entity_type = 'transactions'"
    f" WHEN '{LINK_EVENT}' THEN entity_type = 'venture_expense_link' ELSE false END"
    " AND model_version IS NULL AND prompt_version IS NULL")
TX_COLS=("id","founder_id","operation_id","txn_type","amount","currency","committed_status","reverses_txn_id",
         "order_id","is_udhaar","counterparty_label","udhaar_settled_for_txn_id","note","created_at")
AUDIT_READ_COLS=("id","founder_id","event_type","entity_type","entity_id","operation_id","payload_json","created_at")
AUDIT_INSERT_COLS=(*AUDIT_READ_COLS,"model_version","prompt_version")
CAP_COLS=("id","founder_id","fact_key","version","status","fact_value","superseded_by")
LINK_COLS=("founder_id","transaction_id","venture_id","selection_id","selection_version")
READ_COLS={SIDE[0]:sel.IDENTITY_COLS,SIDE[1]:sel.HISTORY_COLS,SIDE[2]:LINK_COLS,
           "transactions":TX_COLS,"audit_events":AUDIT_READ_COLS,"founder_context":CAP_COLS}
INSERT_COLS={"transactions":TX_COLS,"audit_events":AUDIT_INSERT_COLS,SIDE[2]:LINK_COLS}
LOCK_COLS={SIDE[0]:("venture_id",),SIDE[1]:("selection_id",)}
MigrationHold=prior.MigrationHold
_SCOPE_FN="venture_expense_scope_live_v1"
_TX_FN="venture_expense_tx_guard_v1"
_LINK_FN="venture_expense_link_guard_v1"
_AUDIT_FN="venture_expense_audit_guard_v1"
_ASSERT_FN="venture_expense_assert_complete_v1"
_DEFER_FN="venture_expense_defer_v1"


# All query operands are transaction-local trusted actor settings, not function
# arguments supplied by callers. Intentionally complete owner+selection history.
_SCOPE_BODY="""
SELECT current_user = 'sahayak_venture_expense_writer'
   AND pg_catalog.current_setting('transaction_isolation') = 'read committed'
   AND pg_catalog.current_setting('app.current_selection_version',true) = '1'
   AND (SELECT count(*) FROM public.venture_selection_history s
        WHERE s.founder_id::text=pg_catalog.current_setting('app.current_founder_id',true)
          AND s.selection_id::text=pg_catalog.current_setting('app.current_selection_id',true)) = 1
   AND EXISTS(SELECT 1 FROM public.venture_selection_history s
        WHERE s.founder_id::text=pg_catalog.current_setting('app.current_founder_id',true)
          AND s.venture_id::text=pg_catalog.current_setting('app.current_venture_id',true)
          AND s.selection_id::text=pg_catalog.current_setting('app.current_selection_id',true)
          AND s.selection_version=1 AND s.root_version=1 AND s.scope_state='active'
          AND s.issued_at<=pg_catalog.clock_timestamp() AND s.expires_at>pg_catalog.clock_timestamp())
"""
_HOLD="RAISE EXCEPTION 'scoped expense held' USING ERRCODE = '23514';"
# Reusable fixed SQL predicate for the exact inserted ordinary row. No user SQL.
_ORDINARY_NEW=("NEW.txn_type='expense' AND NEW.currency='INR' AND NEW.committed_status='committed'"
    " AND NEW.amount>0 AND NEW.amount<>'NaN'::numeric AND NOT NEW.is_udhaar"
    " AND NEW.reverses_txn_id IS NULL AND NEW.order_id IS NULL AND NEW.udhaar_settled_for_txn_id IS NULL"
    " AND NEW.operation_id ~ '^vexp1_[0-9a-f]{32}$'")
_OWNER_NEW="NEW.founder_id::text = pg_catalog.current_setting('app.current_founder_id',true)"
_CHOSEN_NEW=(_OWNER_NEW+" AND NEW.venture_id::text = pg_catalog.current_setting('app.current_venture_id',true)"
    " AND NEW.selection_id::text = pg_catalog.current_setting('app.current_selection_id',true) AND NEW.selection_version=1")
_TX_BODY=f"""
BEGIN
    IF pg_catalog.starts_with(NEW.operation_id,'vexp1_') IS NOT TRUE THEN RETURN NEW; END IF;
    IF ({_OWNER_NEW}) IS NOT TRUE OR ({_ORDINARY_NEW}) IS NOT TRUE
       OR public.{_SCOPE_FN}() IS NOT TRUE THEN {_HOLD} END IF;
    RETURN NEW;
END;
"""
_LINK_BODY=f"""
BEGIN
    IF ({_CHOSEN_NEW}) IS NOT TRUE OR public.{_SCOPE_FN}() IS NOT TRUE OR NOT EXISTS (
        SELECT 1 FROM public.transactions t WHERE t.founder_id=NEW.founder_id AND t.id=NEW.transaction_id
          AND t.txn_type='expense' AND t.committed_status='committed'
          AND t.operation_id ~ '^vexp1_[0-9a-f]{{32}}$'
    ) THEN {_HOLD} END IF;
    RETURN NEW;
END;
"""
# Dedicated marker may not be added by a legacy role to any row, even if an
# app-side generic audit insert somehow supplies the reserved marker label.
_AUDIT_BODY=f"""
BEGIN
    IF (NEW.event_type='{LINK_EVENT}' OR pg_catalog.starts_with(NEW.operation_id,'vexp1_')) IS NOT TRUE
       THEN RETURN NEW; END IF;
    IF ({_OWNER_NEW}) IS NOT TRUE OR public.{_SCOPE_FN}() IS NOT TRUE OR NEW.entity_id IS NULL
       OR NEW.operation_id IS NULL OR NEW.model_version IS NOT NULL OR NEW.prompt_version IS NOT NULL
       OR NOT EXISTS (SELECT 1 FROM public.transactions t
           WHERE t.founder_id=NEW.founder_id AND t.id::text=NEW.entity_id AND t.operation_id=NEW.operation_id
             AND t.operation_id ~ '^vexp1_[0-9a-f]{{32}}$' AND t.txn_type='expense'
             AND t.committed_status='committed') THEN {_HOLD} END IF;
    IF NEW.event_type='{COMPILER_EVENT}' AND NEW.entity_type='transactions'
       AND (NEW.payload_json->>'request_digest') ~ '^[0-9a-f]{{64}}$'
       AND NEW.payload_json=pg_catalog.jsonb_build_object('compiler_replay_version','1',
              'request_digest',NEW.payload_json->>'request_digest') THEN RETURN NEW; END IF;
    IF NEW.event_type='{LINK_EVENT}' AND NEW.entity_type='venture_expense_link'
       AND NEW.payload_json=pg_catalog.jsonb_build_object(
            'venture_id',pg_catalog.current_setting('app.current_venture_id',true),
            'selection_id',pg_catalog.current_setting('app.current_selection_id',true),
            'selection_version',1) THEN RETURN NEW; END IF;
    {_HOLD}
END;
"""
# The reserved transaction, link and both marker states are mutually checked at
# COMMIT. The two scoped UNIQUE indexes separately prevent later concurrent
# duplicate marker insertion (not merely a readback count).
_ASSERT_BODY=f"""
DECLARE op text;
BEGIN
    IF owning::text IS DISTINCT FROM pg_catalog.current_setting('app.current_founder_id',true)
       OR public.{_SCOPE_FN}() IS NOT TRUE THEN {_HOLD} END IF;
    SELECT t.operation_id INTO op FROM public.transactions t
      WHERE t.founder_id=owning AND t.id=receipt_id AND t.operation_id ~ '^vexp1_[0-9a-f]{{32}}$'
        AND t.txn_type='expense' AND t.currency='INR' AND t.committed_status='committed'
        AND t.amount>0 AND t.amount<>'NaN'::numeric AND NOT t.is_udhaar
        AND t.order_id IS NULL AND t.reverses_txn_id IS NULL AND t.udhaar_settled_for_txn_id IS NULL;
    IF op IS NULL OR (SELECT count(*) FROM public.venture_expense_links l
            WHERE l.founder_id=owning AND l.transaction_id=receipt_id)<>1
       OR NOT EXISTS(SELECT 1 FROM public.venture_expense_links l
            WHERE l.founder_id=owning AND l.transaction_id=receipt_id AND l.selection_version=1
              AND l.venture_id::text=pg_catalog.current_setting('app.current_venture_id',true)
              AND l.selection_id::text=pg_catalog.current_setting('app.current_selection_id',true))
       OR (SELECT count(*) FROM public.audit_events a WHERE a.founder_id=owning
           AND a.event_type='{COMPILER_EVENT}' AND a.operation_id=op)<>1
       OR NOT EXISTS(SELECT 1 FROM public.audit_events a WHERE a.founder_id=owning
           AND a.event_type='{COMPILER_EVENT}' AND a.operation_id=op AND a.entity_type='transactions'
           AND a.entity_id=receipt_id::text AND (a.payload_json->>'request_digest') ~ '^[0-9a-f]{{64}}$'
           AND a.payload_json=pg_catalog.jsonb_build_object('compiler_replay_version','1','request_digest',a.payload_json->>'request_digest'))
       OR (SELECT count(*) FROM public.audit_events a WHERE a.founder_id=owning
           AND a.event_type='{LINK_EVENT}' AND a.entity_id=receipt_id::text)<>1
       OR NOT EXISTS(SELECT 1 FROM public.audit_events a WHERE a.founder_id=owning
           AND a.event_type='{LINK_EVENT}' AND a.entity_type='venture_expense_link'
           AND a.entity_id=receipt_id::text AND a.operation_id=op
           AND a.payload_json=pg_catalog.jsonb_build_object(
               'venture_id',pg_catalog.current_setting('app.current_venture_id',true),
               'selection_id',pg_catalog.current_setting('app.current_selection_id',true),'selection_version',1))
       OR EXISTS(SELECT 1 FROM public.transactions t WHERE t.founder_id=owning AND t.reverses_txn_id=receipt_id)
       THEN {_HOLD} END IF;
END;
"""
_DEFER_BODY=f"""
DECLARE receipt uuid;
BEGIN
    IF TG_TABLE_NAME='transactions' THEN
        IF pg_catalog.starts_with(NEW.operation_id,'vexp1_') IS NOT TRUE THEN RETURN NEW; END IF;
        receipt=NEW.id;
    ELSIF TG_TABLE_NAME='venture_expense_links' THEN
        receipt=NEW.transaction_id;
    ELSIF TG_TABLE_NAME='audit_events' THEN
        IF (NEW.event_type='{LINK_EVENT}' OR pg_catalog.starts_with(NEW.operation_id,'vexp1_')) IS NOT TRUE
            THEN RETURN NEW; END IF;
        SELECT t.id INTO receipt FROM public.transactions t
          WHERE t.founder_id=NEW.founder_id AND t.operation_id=NEW.operation_id AND t.id::text=NEW.entity_id;
    ELSE {_HOLD} END IF;
    IF receipt IS NULL THEN {_HOLD} END IF;
    PERFORM public.{_ASSERT_FN}(NEW.founder_id,receipt);
    RETURN NEW;
END;
"""
# Function definitions, execution ACL and trigger bindings are independently
# compared to these fixed source templates after staged application.
FUNCTIONS={
    _SCOPE_FN:("", "boolean","sql",_SCOPE_BODY,True),
    _TX_FN:("", "trigger","plpgsql",_TX_BODY,False),
    _LINK_FN:("", "trigger","plpgsql",_LINK_BODY,False),
    _AUDIT_FN:("", "trigger","plpgsql",_AUDIT_BODY,False),
    _ASSERT_FN:("owning uuid, receipt_id uuid","void","plpgsql",_ASSERT_BODY,True),
    _DEFER_FN:("", "trigger","plpgsql",_DEFER_BODY,False),
}
TX_WHEN="pg_catalog.starts_with(NEW.operation_id,'vexp1_')"
AUDIT_WHEN=f"NEW.event_type='{LINK_EVENT}' OR pg_catalog.starts_with(NEW.operation_id,'vexp1_')"
TRIGGERS=(
    ("venture_expense_reserved_tx_v1","transactions",_TX_FN,False,TX_WHEN),
    ("venture_expense_reserved_audit_v1","audit_events",_AUDIT_FN,False,AUDIT_WHEN),
    ("venture_expense_selected_link_v1",SIDE[2],_LINK_FN,False,None),
    ("venture_expense_complete_tx_v1","transactions",_DEFER_FN,True,TX_WHEN),
    ("venture_expense_complete_audit_v1","audit_events",_DEFER_FN,True,AUDIT_WHEN),
    ("venture_expense_complete_link_v1",SIDE[2],_DEFER_FN,True,None),
)


def _grant(kind,table,cols):
    return f"GRANT {kind} ({', '.join(cols)}) ON public.{table} TO {WRITER}"


def _policies():
    # (table, name, command, permissive, using, check)
    return (
        *((t,t+"_expense_owner_read_v1","r",True,OWNER,None) for t in SIDE),
        *((t,t+"_expense_selected_lock_v1","w",True,CHOSEN,"false") for t in SIDE[:2]),
        (SIDE[2],SIDE[2]+"_expense_selected_append_v1","a",True,None,SCOPE),
        ("founder_context","founder_context_expense_cap_read_v1","r",False,OWNER+" AND fact_key='capital_firewall'",None),
        ("audit_events","audit_events_expense_evidence_read_v1","r",False,OWNER+" AND "+AUDIT_READ,None),
        ("transactions","transactions_expense_append_v1","a",False,None,OWNER+" AND "+ORDINARY),
        ("audit_events","audit_events_expense_append_v1","a",False,None,AUDIT_APPEND),
    )


def statements():
    out=[f"CREATE ROLE {WRITER} NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS",
         f"GRANT USAGE ON SCHEMA public TO {WRITER}"]
    for kind,bundle in (("SELECT",READ_COLS),("INSERT",INSERT_COLS),("UPDATE",LOCK_COLS)):
        out.extend(_grant(kind,t,cols) for t,cols in bundle.items())
    cmds={"r":"SELECT","w":"UPDATE","a":"INSERT"}
    for t,name,cmd,perm,u,c in _policies():
        sql=f"CREATE POLICY {name} ON public.{t} AS {'PERMISSIVE' if perm else 'RESTRICTIVE'} FOR {cmds[cmd]} TO {WRITER}"
        if u is not None:sql+=" USING ("+u+")"
        if c is not None:sql+=" WITH CHECK ("+c+")"
        out.append(sql)
    for name,(args,ret,lang,body,callable_by_writer) in FUNCTIONS.items():
        signature="uuid,uuid" if args else ""
        out.append(f"CREATE FUNCTION public.{name}({args}) RETURNS {ret} LANGUAGE {lang} SECURITY INVOKER "
                   "SET search_path = pg_catalog, public, pg_temp AS $expense$"+body+"$expense$")
        out.append(f"REVOKE ALL ON FUNCTION public.{name}({signature}) FROM PUBLIC")
        if callable_by_writer:out.append(f"GRANT EXECUTE ON FUNCTION public.{name}({signature}) TO {WRITER}")
    for name,table,fn,deferred,condition in TRIGGERS:
        prefix="CREATE CONSTRAINT TRIGGER" if deferred else "CREATE TRIGGER"
        timing="AFTER" if deferred else "BEFORE"
        sql=f"{prefix} {name} {timing} INSERT ON public.{table}"
        if deferred:sql+=" DEFERRABLE INITIALLY DEFERRED"
        sql+=" FOR EACH ROW"
        if condition:sql+=" WHEN ("+condition+")"
        out.append(sql+f" EXECUTE FUNCTION public.{fn}()")
    return tuple(out)


# Exact existing schema and ACL checks; no default grants, guessed rows or repair.
_ROLE=f"""
SELECT rolname::text AS name, rolcanlogin AS login, rolinherit AS inherit, rolsuper AS superuser,
       rolcreatedb AS createdb, rolcreaterole AS createrole, rolreplication AS replication,rolbypassrls AS bypass,
       NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.roleid=r.oid OR m.member=r.oid) AS no_memberships,
       NOT pg_catalog.has_schema_privilege(r.oid,'public','CREATE') AS no_create
FROM pg_catalog.pg_roles r WHERE rolname='{WRITER}'
"""
_FORBIDDEN=f"""
SELECT r.rolname::text AS name, NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind='r' AND c.relname NOT IN ({TABLE_LIST})
 AND (pg_catalog.has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      OR pg_catalog.has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER'))) AS no_other_tables,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname IN ({TABLE_LIST})
 AND (pg_catalog.has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER')
      OR pg_catalog.has_any_column_privilege(r.oid,c.oid,'REFERENCES'))) AS no_other_actions
FROM pg_catalog.pg_roles r WHERE rolname='{WRITER}'
"""
_BASE_RLS=f"""
SELECT c.relname::text AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS forced,
 c.relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user) AS trusted_owner,
 EXISTS(SELECT 1 FROM pg_catalog.pg_roles a WHERE a.rolname='sahayak_app' AND NOT a.rolsuper
       AND NOT a.rolbypassrls AND a.oid<>c.relowner AND NOT pg_catalog.pg_has_role(a.oid,c.relowner,'MEMBER')
       AND (c.relname='founder_context' OR (
         pg_catalog.has_table_privilege(a.oid,c.oid,'SELECT')
         AND pg_catalog.has_table_privilege(a.oid,c.oid,'INSERT')
         AND NOT pg_catalog.has_any_column_privilege(a.oid,c.oid,'UPDATE')
         AND NOT pg_catalog.has_table_privilege(a.oid,c.oid,'DELETE,TRUNCATE')))) AS app_unchanged_authority
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('transactions','audit_events','founder_context')
"""
_POLICIES=sel._POLICIES.replace(sel.SIDE_LIST,TABLE_LIST)
_ACL=sel._ACL.replace(sel.SIDE_LIST,TABLE_LIST)
_BASE_COLS=f"""
SELECT c.relname::text AS table_name,a.attname::text AS name,
 pg_catalog.format_type(a.atttypid,a.atttypmod) AS data_type,a.attnotnull AS not_null
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
WHERE n.nspname='public' AND c.relname IN ('transactions','audit_events','founder_context')
"""
_INDEXES=f"""
SELECT irel.relname::text AS name,ns.nspname::text AS idx_schema,t.relname::text AS table_name,
 nts.nspname::text AS table_schema,am.amname::text AS method,
 ARRAY(SELECT a.attname::text FROM pg_catalog.unnest(i.indkey::smallint[]) WITH ORDINALITY k(num,pos)
 JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.num ORDER BY k.pos) AS keys,
 ARRAY(SELECT ocn.nspname::text||'.'||oc.opcname::text FROM pg_catalog.unnest(i.indclass::oid[]) WITH ORDINALITY k(num,pos)
 JOIN pg_catalog.pg_opclass oc ON oc.oid=k.num JOIN pg_catalog.pg_namespace ocn ON ocn.oid=oc.opcnamespace ORDER BY k.pos) AS opclasses,
 ARRAY(SELECT v.opt FROM pg_catalog.unnest(i.indoption::smallint[]) AS v(opt)) AS options,
 i.indnatts::int AS total_cols,i.indnkeyatts::int AS key_cols,i.indisunique AS is_unique,i.indimmediate AS immediate,
 i.indisvalid AS valid,i.indisready AS ready,i.indislive AS live,NOT i.indisprimary AS not_primary,
 NOT i.indnullsnotdistinct AS default_nulls,i.indexprs IS NULL AS no_expr,
 irel.relowner=t.relowner AS same_owner,
 pg_catalog.pg_get_expr(i.indpred,i.indrelid,false) AS predicate,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_constraint co WHERE co.conindid=i.indexrelid) AS no_constraint
FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class irel ON irel.oid=i.indexrelid
JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_namespace ns ON ns.oid=irel.relnamespace
JOIN pg_catalog.pg_namespace nts ON nts.oid=t.relnamespace JOIN pg_catalog.pg_am am ON am.oid=irel.relam
WHERE irel.relname IN ('{LINK_INDEX}','{COMMIT_INDEX}')
"""
_COLLISION=f"""
SELECT (SELECT count(*) FROM public.transactions WHERE pg_catalog.starts_with(operation_id,'{PREFIX}')) AS reserved_tx,
       (SELECT count(*) FROM public.audit_events WHERE event_type='{LINK_EVENT}' OR pg_catalog.starts_with(operation_id,'{PREFIX}')) AS reserved_audit,
       (SELECT count(*) FROM public.venture_expense_links) AS preexisting_links
"""
_FUNC_NAMES=", ".join("'"+x+"'" for x in FUNCTIONS)
_TRIGGER_NAMES=", ".join("'"+x[0]+"'" for x in TRIGGERS)
_FUNCS=f"""
SELECT p.proname::text AS name,p.prosrc::text AS source,p.prosecdef AS definer,p.pronargs::int AS nargs,
 p.proconfig AS settings,l.lanname::text AS language,pg_catalog.format_type(p.prorettype,NULL) AS returns,
 p.proowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user) AS trusted_owner,
 ARRAY(SELECT r.rolname::text FROM pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
       LEFT JOIN pg_catalog.pg_roles r ON r.oid=a.grantee WHERE a.grantee<>p.proowner ORDER BY r.rolname) AS grantees,
 NOT EXISTS(SELECT 1 FROM pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
       WHERE a.grantee<>p.proowner AND (a.grantee=0 OR a.is_grantable OR a.privilege_type<>'EXECUTE')) AS no_broad_execute
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace JOIN pg_catalog.pg_language l ON l.oid=p.prolang
WHERE n.nspname='public' AND p.proname IN ({_FUNC_NAMES})
"""
_TRIGGERS=f"""
SELECT t.tgname::text AS name,c.relname::text AS table_name,p.proname::text AS function_name,
 cn.nspname::text AS table_schema,pn.nspname::text AS function_schema,t.tgenabled::text AS enabled,
 t.tgtype::int AS trigger_type,t.tgdeferrable AS deferrable,t.tginitdeferred AS initially_deferred,
 pg_catalog.pg_get_triggerdef(t.oid,false) AS definition
FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid JOIN pg_catalog.pg_namespace cn ON cn.oid=c.relnamespace
JOIN pg_catalog.pg_namespace pn ON pn.oid=p.pronamespace
WHERE t.tgname IN ({_TRIGGER_NAMES}) AND NOT t.tgisinternal
"""
_IMMUTABLE="SELECT provolatile='i' AS immutable FROM pg_catalog.pg_proc WHERE oid='pg_catalog.starts_with(text,text)'::pg_catalog.regprocedure"
_VERSION="SELECT version_num::text AS version FROM public.alembic_version"
_LOCK="LOCK TABLE public.transactions, public.audit_events, public.founder_context, public.venture_identities, public.venture_selection_history, public.venture_expense_links IN SHARE ROW EXCLUSIVE MODE"


def _read(conn,q):
    return prior._rows(conn,q)


def _expected_indexes():
    common=dict(idx_schema="public",table_name="audit_events",table_schema="public",method="btree",
        opclasses=["pg_catalog.uuid_ops","pg_catalog.text_ops"],options=[0,0],total_cols=2,key_cols=2,
        is_unique=True,immediate=True,valid=True,ready=True,live=True,not_primary=True,default_nulls=True,
        no_expr=True,same_owner=True,no_constraint=True)
    return prior._sorted([dict(common,name=LINK_INDEX,keys=["founder_id","entity_id"],
                predicate=sel._norm(f"event_type='{LINK_EVENT}'")),
            dict(common,name=COMMIT_INDEX,keys=["founder_id","operation_id"],
                predicate=sel._norm(f"event_type='{COMPILER_EVENT}' AND pg_catalog.starts_with(operation_id,'{PREFIX}')"))])


def _expected_columns():
    # Existing projected ORM/base columns required for exact semantic read/insert.
    from app.models.finance import Transaction
    from app.models.audit import AuditEvent
    from app.models.founder import FounderContext
    from sqlalchemy.dialects.postgresql import dialect
    types={"UUID":"uuid","JSONB":"jsonb","BOOLEAN":"boolean","TEXT":"text","TIMESTAMP WITH TIME ZONE":"timestamp with time zone",
           "INTEGER":"integer","NUMERIC(12, 2)":"numeric(12,2)"}
    result=[]
    for t,cols in ((Transaction.__table__,TX_COLS),(AuditEvent.__table__,AUDIT_INSERT_COLS),(FounderContext.__table__,CAP_COLS)):
        for name in cols:
            c=t.c[name];typ=str(c.type.compile(dialect=dialect()))
            sqltype=types.get(typ,"character varying"+typ[7:] if typ.startswith("VARCHAR(") else typ)
            result.append(dict(table_name=t.name,name=name,data_type=sqltype,not_null=not c.nullable))
    return prior._sorted(result)


def _new_acl():
    out=[]
    for mode,cols in (("SELECT",READ_COLS),("INSERT",INSERT_COLS),("UPDATE",LOCK_COLS)):
        for t,fields in cols.items():
            for f in fields:out.append(dict(table_name=t,column_name=f,grantee=WRITER,privilege=mode,grantable=False))
    return prior._sorted(out)


def _policy_norm(s):
    n=sel._norm(s)
    # PostgreSQL deparses the integer literal compared to a numeric amount
    # with a numeric cast. Only that exact zero comparison is equivalent.
    return re.sub(r"amount>(?:'0'|0)::numeric", "amount>0", n) if n is not None else None


def _policies_expected(after):
    old=sel.expected_policies(True)
    guard="founder_id = NULLIF(current_setting('app.current_founder_id',true),'')::uuid"
    old += [dict(table_name=t,name=t+"_tenant_isolation",command="*",roles=["public"],permissive=True,
                 using_expr=sel._norm(guard),check_expr=sel._norm(guard)) for t in BASE]
    if after:
        old += [dict(table_name=t,name=n,command=c,roles=[WRITER],permissive=p,
                     using_expr=_policy_norm(u),check_expr=_policy_norm(w)) for t,n,c,p,u,w in _policies()]
    return prior._sorted(old)


def _check(conn,after,base_acl=None):
    # Sidecar ownership/column/constraint state from the proven 0008 catalog.
    tables=[dict(name=t,kind="r",persistence="p",rls=True,forced=True,trusted_owner=True,app_isolated=True) for t in SIDE]
    prior._expect(prior._sorted(_read(conn,sel._TABLES)),prior._sorted(tables),"sidecar_owner_or_rls_drift")
    prior._expect(prior._sorted(_read(conn,sel._COLUMNS)),sel.expected_columns(),"sidecar_column_drift")
    cons=_read(conn,sel._CONSTRAINTS)
    for row in cons:
        row["check_expr"]=sel._check_norm(row["check_expr"])
        if row["kind"]=="c":row["columns"]=sorted(row["columns"])
    expected_constraints=sel.expected_constraints()
    if after:
        # PostgreSQL user-defined CONSTRAINT TRIGGER has a pg_constraint
        # entry. Preserve every original sidecar constraint and admit only
        # this exact new deferred link trigger, not other schema drift.
        expected_constraints += [dict(table_name=SIDE[2],name="venture_expense_complete_link_v1",kind="t",
            validated=True,deferrable=True,deferred=True,is_local=True,inhcount=0,not_child=True,
            columns=[],ref_schema=None,ref_table=None,ref_columns=[],on_delete=None,on_update=None,
            match_type=None,check_expr=None,exact_backing=None)]
    prior._expect(prior._sorted(cons),prior._sorted(expected_constraints),"sidecar_constraint_drift")
    prior._expect(prior._sorted(_read(conn,_BASE_RLS)),prior._sorted([
        dict(name=t,rls=True,forced=True,trusted_owner=True,app_unchanged_authority=True) for t in BASE]),"base_rls_or_app_drift")
    expected_cols=_expected_columns();wanted={(r["table_name"],r["name"]) for r in expected_cols}
    prior._expect(prior._sorted([row for row in _read(conn,_BASE_COLS) if (row["table_name"],row["name"]) in wanted]),
                  expected_cols,"base_projected_columns_drift")
    policies=_read(conn,_POLICIES)
    for row in policies:row["using_expr"]=_policy_norm(row["using_expr"]);row["check_expr"]=_policy_norm(row["check_expr"])
    prior._expect(prior._sorted(policies),_policies_expected(after),"expense_policy_drift")
    acl=_read(conn,_ACL)
    prior._expect(prior._sorted([r for r in acl if r["grantee"]==WRITER]),_new_acl() if after else [],"expense_writer_acl_drift")
    prior._expect(prior._sorted([r for r in acl if r["table_name"] in SIDE and r["grantee"]!=WRITER]),
                 sel.expected_acl(True),"old_sidecar_acl_drift")
    observed_base=prior._sorted([r for r in acl if r["table_name"] in BASE and r["grantee"]!=WRITER])
    if base_acl is not None:prior._expect(observed_base,base_acl,"legacy_acl_drift")
    roles=prior._sorted([dict(name=WRITER,login=False,inherit=False,superuser=False,bypass=False,createdb=False,
            createrole=False,replication=False,no_memberships=True,no_create=True)]) if after else []
    prior._expect(_read(conn,_ROLE),roles,"expense_role_collision_or_membership")
    prior._expect(_read(conn,_FORBIDDEN),[dict(name=WRITER,no_other_tables=True,no_other_actions=True)] if after else [],"unexpected_effective_grant")
    prior._expect(_read(conn,_IMMUTABLE),[{"immutable":True}],"reserved_prefix_predicate_not_immutable")
    indices=_read(conn,_INDEXES)
    for row in indices:row["predicate"]=sel._norm(row["predicate"])
    prior._expect(prior._sorted(indices),_expected_indexes(),"scoped_audit_unique_indexes_required")
    # New namespace must be empty before and immediately after authority DDL.
    prior._expect(_read(conn,_COLLISION),[{"reserved_tx":0,"reserved_audit":0,"preexisting_links":0}],"existing_reserved_records_hold")
    expected_functions=[dict(name=n,source=body,definer=False,nargs=2 if a else 0,
        settings=["search_path=pg_catalog, public, pg_temp"],language=lang,returns=ret,trusted_owner=True,
        grantees=[WRITER] if allowed else [],no_broad_execute=True)
        for n,(a,ret,lang,body,allowed) in FUNCTIONS.items()] if after else []
    prior._expect(prior._sorted(_read(conn,_FUNCS)),prior._sorted(expected_functions),"expense_guard_function_drift")
    actual_triggers=_read(conn,_TRIGGERS)
    expected_triggers=[]
    if after:
        for n,t,fn,deferrable,when in TRIGGERS:
            expected_triggers.append(dict(name=n,table_name=t,function_name=fn,table_schema="public",function_schema="public",
                enabled="O",trigger_type=5 if deferrable else 7,deferrable=deferrable,initially_deferred=deferrable,
                condition=sel._norm(when)))
    for row in actual_triggers:
        normalized=sel._norm(row.pop("definition"))
        row["condition"]=normalized.split("when",1)[1].split("executefunction",1)[0] if "when" in normalized else None
    prior._expect(prior._sorted(actual_triggers),prior._sorted(expected_triggers),"expense_guard_trigger_drift")
    return observed_base


def install(op,env):
    conn=prior._phase(op,env,previous=PREVIOUS,target=REVISION,phase="expense_authority")
    reversal._full_visibility(conn)
    prior._expect(_read(conn,_VERSION),[{"version":PREVIOUS}],"predecessor_required")
    # Preconditions from B02 also require no membership yet in its permission
    # roles. Install before provisioning the separate synthetic/real logins.
    reversal._catalog(conn,has_index=True,installed=True)
    sel._check(conn,True)
    base_acl=_check(conn,False)
    conn.execute(text(_LOCK))
    reversal._catalog(conn,has_index=True,installed=True)
    reversal._zero_anomalies(conn)
    sel._check(conn,True)
    _check(conn,False,base_acl)
    # Prior reader/selector certificates and their invoker guard must remain
    # byte-equivalent catalog projections, though writer ACLs are additive.
    old_sel={q:prior._sorted(_read(conn,q)) for q in (sel._ROLES,sel._EFFECTIVE,sel._GUARD)}
    for sql in statements():op.execute(sql)
    _check(conn,True,base_acl)
    reversal._catalog(conn,has_index=True,installed=True)
    reversal._zero_anomalies(conn)
    for q,rows in old_sel.items():prior._expect(prior._sorted(_read(conn,q)),rows,"prior_selector_authority_drift")


def refuse_downgrade():
    raise MigrationHold("retain_expense_and_link_history_no_automatic_downgrade")

