"""Inactive PostgreSQL 16 role separation for existing venture identities/history.

Never imported by the app. No login provision, memberships, schema activation,
identity creation, ledger privilege, legacy repair or automatic downgrade.
"""
import re

from . import reversal_migration_stage as reversal
from . import venture_migration_stage as prior

READER = "sahayak_venture_reader"
SELECTOR = "sahayak_venture_selector"
REVISION = "0008_venture_selection_authority"
PREVIOUS = reversal.INTEGRITY_REVISION
MigrationHold = prior.MigrationHold
TABLES = ("venture_identities", "venture_selection_history", "venture_expense_links")
IDENTITY_COLS = ("founder_id", "venture_id")
HISTORY_COLS = (*IDENTITY_COLS, "selection_id", "selection_version", "root_version",
                "scope_state", "issued_at", "expires_at")
OWNER = "founder_id::text = NULLIF(pg_catalog.current_setting('app.current_founder_id', true), '')"
CHOSEN = OWNER + " AND venture_id::text = NULLIF(pg_catalog.current_setting('app.current_venture_id', true), '')"
APPEND = ("(" + CHOSEN + ") AND root_version = 1 AND "
          "scope_state::text = CASE selection_version WHEN 1 THEN 'active' "
          "WHEN 2 THEN 'revoked' ELSE '' END")
ROLE_LIST = f"'{READER}', '{SELECTOR}'"
SIDE_LIST = ", ".join("'" + t + "'" for t in TABLES)
FUNCTION = "venture_selection_append_guard_v1"
TRIGGER = "venture_selection_append_guard_v1"

_FUNCTION_BODY = """
BEGIN
    IF NEW.founder_id::text IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.current_founder_id', true), '')
       OR NEW.venture_id::text IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.current_venture_id', true), '')
       OR NEW.root_version <> 1
       OR NEW.issued_at > pg_catalog.clock_timestamp()
       OR NEW.expires_at <= pg_catalog.clock_timestamp() THEN
        RAISE EXCEPTION 'venture selection held' USING ERRCODE = '23514';
    END IF;
    IF NEW.selection_version = 1 AND NEW.scope_state = 'active'
       AND NEW.expires_at - NEW.issued_at = interval '15 minutes' THEN
        RETURN NEW;
    END IF;
    IF NEW.selection_version = 2 AND NEW.scope_state = 'revoked' AND EXISTS (
        SELECT 1 FROM public.venture_selection_history AS oldest
        WHERE oldest.founder_id = NEW.founder_id AND oldest.venture_id = NEW.venture_id
          AND oldest.selection_id = NEW.selection_id AND oldest.selection_version = 1
          AND oldest.root_version = 1 AND oldest.scope_state = 'active'
          AND oldest.issued_at <= NEW.issued_at AND oldest.expires_at = NEW.expires_at
    ) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'venture selection held' USING ERRCODE = '23514';
END;
"""

# No caller/user parameters can enter these statements. The invoker trigger
# reads only the exact same owner's root and never elevates its role.
def statements():
    roles = tuple(f"CREATE ROLE {r} NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
                  for r in (READER, SELECTOR))
    grants = tuple(
        f"GRANT SELECT ({', '.join(cols)}) ON public.{t} TO {READER}, {SELECTOR}"
        for t, cols in zip(TABLES[:2], (IDENTITY_COLS, HISTORY_COLS), strict=True))
    reads = tuple(f"CREATE POLICY {t}_owner_read_v1 ON public.{t} FOR SELECT TO {READER}, {SELECTOR} USING ({OWNER})"
                  for t in TABLES[:2])
    locks = tuple(f"CREATE POLICY {t}_selected_lock_v1 ON public.{t} FOR UPDATE TO {SELECTOR} "
                  f"USING ({CHOSEN}) WITH CHECK (false)" for t in TABLES[:2])
    return (*roles, f"GRANT USAGE ON SCHEMA public TO {READER}, {SELECTOR}", *grants, *reads,
            f"GRANT UPDATE (venture_id) ON public.{TABLES[0]} TO {SELECTOR}",
            f"GRANT UPDATE (selection_id) ON public.{TABLES[1]} TO {SELECTOR}", *locks,
            f"GRANT INSERT ({', '.join(HISTORY_COLS)}) ON public.{TABLES[1]} TO {SELECTOR}",
            f"CREATE POLICY {TABLES[1]}_selected_append_v1 ON public.{TABLES[1]} FOR INSERT TO {SELECTOR} WITH CHECK ({APPEND})",
            f"CREATE FUNCTION public.{FUNCTION}() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER "
            "SET search_path = pg_catalog, public, pg_temp AS $guard$" + _FUNCTION_BODY + "$guard$",
            f"REVOKE ALL ON FUNCTION public.{FUNCTION}() FROM PUBLIC",
            f"CREATE TRIGGER {TRIGGER} BEFORE INSERT ON public.{TABLES[1]} "
            f"FOR EACH ROW EXECUTE FUNCTION public.{FUNCTION}()")


# The preflight compares both roles and membership inventory (cluster-global
# role names must be absent before CREATE, never adopted or modified).
_ROLES = f"""
SELECT rolname::text AS name, rolcanlogin AS login, rolinherit AS inherit, rolsuper AS superuser,
       rolcreatedb AS createdb, rolcreaterole AS createrole, rolreplication AS replication,
       rolbypassrls AS bypass,
       NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m
                   WHERE m.roleid = r.oid OR m.member = r.oid) AS no_memberships
FROM pg_catalog.pg_roles r WHERE rolname IN ({ROLE_LIST})
"""
_TABLES = f"""
SELECT c.relname::text AS name, c.relkind::text AS kind, c.relpersistence::text AS persistence,
       c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
       c.relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user)
       AND (SELECT pg_catalog.count(*) FROM pg_catalog.pg_class b
            JOIN pg_catalog.pg_namespace bn ON bn.oid=b.relnamespace
            WHERE bn.nspname='public' AND b.relkind='r'
              AND b.relname IN ('founders','transactions','audit_events') AND b.relowner=c.relowner)=3 AS trusted_owner,
       EXISTS (SELECT 1 FROM pg_catalog.pg_roles a
               WHERE a.rolname='sahayak_app' AND NOT a.rolsuper AND NOT a.rolbypassrls
                 AND a.oid<>c.relowner AND NOT pg_catalog.pg_has_role(a.oid,c.relowner,'MEMBER')
                 AND NOT pg_catalog.has_any_column_privilege(a.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
                 AND NOT pg_catalog.has_table_privilege(a.oid,c.oid,'DELETE,TRUNCATE,TRIGGER')) AS app_isolated
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ({SIDE_LIST})
"""
_COLUMNS = f"""
SELECT c.relname::text AS table_name, a.attname::text AS name, a.attnum::int AS position,
       pg_catalog.format_type(a.atttypid,a.atttypmod) AS data_type,
       a.attnotnull AS not_null, a.atthasdef AS has_default,
       a.attidentity::text AS identity, a.attgenerated::text AS generated
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
WHERE n.nspname='public' AND c.relname IN ({SIDE_LIST}) AND a.attnum>0 AND NOT a.attisdropped
"""
_CONSTRAINTS = f"""
SELECT c.relname::text AS table_name, co.conname::text AS name, co.contype::text AS kind,
       co.convalidated AS validated, co.condeferrable AS deferrable, co.condeferred AS deferred,
       co.conislocal AS is_local, co.coninhcount::int AS inhcount, co.conparentid=0 AS not_child,
       ARRAY(SELECT a.attname::text FROM pg_catalog.unnest(co.conkey) WITH ORDINALITY k(num,i)
             JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.num ORDER BY k.i) AS columns,
       rn.nspname::text AS ref_schema, rc.relname::text AS ref_table,
       ARRAY(SELECT a.attname::text FROM pg_catalog.unnest(co.confkey) WITH ORDINALITY k(num,i)
             JOIN pg_catalog.pg_attribute a ON a.attrelid=rc.oid AND a.attnum=k.num ORDER BY k.i) AS ref_columns,
       CASE WHEN co.contype = 'f' THEN co.confdeltype::text END AS on_delete,
       CASE WHEN co.contype = 'f' THEN co.confupdtype::text END AS on_update,
       CASE WHEN co.contype = 'f' THEN co.confmatchtype::text END AS match_type,
       pg_catalog.pg_get_expr(co.conbin,co.conrelid,false) AS check_expr,
       CASE WHEN co.contype IN ('p','u') THEN
           i.indisunique AND i.indimmediate AND i.indisvalid AND i.indisready AND i.indislive
           AND i.indpred IS NULL AND i.indexprs IS NULL AND i.indnatts=i.indnkeyatts
           AND i.indrelid=c.oid
           AND ARRAY(SELECT a.attname::text FROM pg_catalog.unnest(i.indkey::smallint[]) WITH ORDINALITY k(num,i)
                     JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.num ORDER BY k.i)
                = ARRAY(SELECT a.attname::text FROM pg_catalog.unnest(co.conkey) WITH ORDINALITY k(num,i)
                         JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.num ORDER BY k.i)
       ELSE NULL END AS exact_backing
FROM pg_catalog.pg_constraint co JOIN pg_catalog.pg_class c ON c.oid=co.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
LEFT JOIN pg_catalog.pg_class rc ON rc.oid=co.confrelid
LEFT JOIN pg_catalog.pg_namespace rn ON rn.oid=rc.relnamespace
LEFT JOIN pg_catalog.pg_index i ON i.indexrelid=co.conindid AND co.contype IN ('p','u')
WHERE n.nspname='public' AND c.relname IN ({SIDE_LIST})
"""
_POLICIES = f"""
SELECT c.relname::text AS table_name, p.polname::text AS name, p.polcmd::text AS command,
       p.polpermissive AS permissive,
       ARRAY(SELECT CASE WHEN u.oid = 0 THEN 'public' ELSE r.rolname::text END
             FROM pg_catalog.unnest(p.polroles) AS u(oid)
             LEFT JOIN pg_catalog.pg_roles r ON r.oid = u.oid
             ORDER BY 1) AS roles,
       pg_catalog.pg_get_expr(p.polqual,p.polrelid,false) AS using_expr,
       pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid,false) AS check_expr
FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ({SIDE_LIST})
"""
# Include column ACLs; prior 0005 postcondition checked table ACL only.
_ACL = f"""
SELECT c.relname::text AS table_name, ''::text AS column_name,
       CASE WHEN a.grantee = 0 THEN 'public' ELSE r.rolname::text END AS grantee,
       a.privilege_type::text AS privilege, a.is_grantable AS grantable
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(COALESCE(c.relacl,pg_catalog.acldefault('r',c.relowner))) a
LEFT JOIN pg_catalog.pg_roles r ON r.oid = a.grantee
WHERE n.nspname = 'public' AND c.relname IN ({SIDE_LIST}) AND a.grantee <> c.relowner
UNION ALL
SELECT c.relname::text, att.attname::text,
       CASE WHEN a.grantee = 0 THEN 'public' ELSE r.rolname::text END,
       a.privilege_type::text, a.is_grantable
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_attribute att ON att.attrelid = c.oid
CROSS JOIN LATERAL pg_catalog.aclexplode(att.attacl) a
LEFT JOIN pg_catalog.pg_roles r ON r.oid = a.grantee
WHERE n.nspname='public' AND c.relname IN ({SIDE_LIST}) AND a.grantee <> c.relowner
"""
# Roles must not gain financial/base access through PUBLIC or inherited rights.
_EFFECTIVE = f"""
SELECT r.rolname::text AS name,
       NOT pg_catalog.has_schema_privilege(r.oid,'public','CREATE') AS no_create,
       NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname='public' AND c.relname IN ('founders','transactions','audit_events','venture_expense_links')
           AND (pg_catalog.has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
                OR pg_catalog.has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER'))
       ) AS no_financial_or_identity_root_access
FROM pg_catalog.pg_roles r WHERE rolname IN ({ROLE_LIST})
"""
_GUARD = f"""
SELECT p.proname::text AS function_name, p.prosecdef AS definer,
       p.prosrc::text AS source, p.pronargs::int AS nargs,
       p.proconfig AS settings,
       NOT EXISTS (SELECT 1 FROM pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
                  WHERE a.grantee <> p.proowner) AS owner_only_execute,
       t.tgname::text AS trigger_name, t.tgenabled::text AS enabled,
       t.tgtype::int AS trigger_type,
       c.relname::text AS table_name
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
LEFT JOIN pg_catalog.pg_trigger t ON t.tgfoid=p.oid AND NOT t.tgisinternal
LEFT JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
WHERE n.nspname='public' AND p.proname='{FUNCTION}'
"""
_VERSION = "SELECT version_num::text AS version FROM public.alembic_version"
_PG = "SELECT pg_catalog.current_setting('server_version_num')::int BETWEEN 160000 AND 169999 AS pg16"
_LOCK = "LOCK TABLE public.venture_identities, public.venture_selection_history, public.venture_expense_links IN SHARE ROW EXCLUSIVE MODE"


def _norm(s):
    if s is None:
        return None
    # pg_get_expr adds casts/grouping around these exact closed expressions.
    # Only AND and CASE are used; deliberately no OR whose grouping could
    # change meaning after removing redundant deparser parentheses.
    return re.sub(r"\s+|\(|\)|pg_catalog\.|::text|::character varying", "", s).lower()


def _policy(table, suffix, command, roles, using, check):
    return dict(table_name=table, name=table+suffix, command=command, roles=sorted(roles),
                permissive=True, using_expr=_norm(using), check_expr=_norm(check))


def expected_policies(after):
    out = [_policy(t,"_selected_read","r",["public"],CHOSEN,None) for t in TABLES]
    if after:
        for t in TABLES[:2]:
            out.append(_policy(t,"_owner_read_v1","r",[READER,SELECTOR],OWNER,None))
            out.append(_policy(t,"_selected_lock_v1","w",[SELECTOR],CHOSEN,"false"))
        out.append(_policy(TABLES[1],"_selected_append_v1","a",[SELECTOR],None,APPEND))
    return prior._sorted(out)


def expected_acl(after):
    rows=[]
    def add(t,c,r,p):
        rows.append(dict(table_name=t,column_name=c,grantee=r,privilege=p,grantable=False))
    if after:
        for role in (READER, SELECTOR):
            for t,cols in zip(TABLES[:2],(IDENTITY_COLS,HISTORY_COLS),strict=True):
                for col in cols:
                    add(t,col,role,"SELECT")
        add(TABLES[0],"venture_id",SELECTOR,"UPDATE")
        add(TABLES[1],"selection_id",SELECTOR,"UPDATE")
        for col in HISTORY_COLS:
            add(TABLES[1],col,SELECTOR,"INSERT")
    return prior._sorted(rows)


def expected_columns():
    from sqlalchemy.dialects.postgresql import dialect

    from . import venture_storage_preview as store
    types={"UUID":"uuid","BIGINT":"bigint","VARCHAR(8)":"character varying(8)",
           "TIMESTAMP WITH TIME ZONE":"timestamp with time zone"}
    return prior._sorted([dict(table_name=t.name,name=c.name,position=i,data_type=types[str(c.type.compile(dialect=dialect()))],
                not_null=not c.nullable,has_default=False,identity="",generated="")
            for t in store._PROPOSED for i,c in enumerate(t.columns,1)])


def _check_norm(s):
    n=_norm(s)
    if n=="scope_state=anyarray['active','revoked'][]":
        return "scope_statein'active','revoked'"
    return n


def expected_constraints():
    from sqlalchemy import (
        CheckConstraint,
        ForeignKeyConstraint,
        PrimaryKeyConstraint,
        UniqueConstraint,
    )

    from . import venture_storage_preview as store
    fields={"ck_selection_versions":["root_version","selection_version"],
            "ck_selection_state":["scope_state"],"ck_selection_root_active":["scope_state","selection_version"],
            "ck_selection_window":["expires_at","issued_at"],"ck_expense_scope_revision":["selection_version"]}
    out=[]
    for t in store._PROPOSED:
        for c in t.constraints:
            row=dict(table_name=t.name,name=c.name or t.name+"_pkey",validated=True,
                     deferrable=False,deferred=False,is_local=True,inhcount=0,not_child=True,
                     columns=[col.name for col in c.columns],ref_schema=None,ref_table=None,ref_columns=[],
                     on_delete=None,on_update=None,match_type=None,check_expr=None,exact_backing=None)
            if isinstance(c,(PrimaryKeyConstraint,UniqueConstraint)):
                row.update(kind="p" if isinstance(c,PrimaryKeyConstraint) else "u",exact_backing=True)
            elif isinstance(c,ForeignKeyConstraint):
                row.update(kind="f",ref_schema="public",ref_table=c.referred_table.name,
                           ref_columns=[e.column.name for e in c.elements],on_delete="r",on_update="a",match_type="s")
            elif isinstance(c,CheckConstraint):
                row.update(kind="c",columns=fields[c.name],check_expr=_check_norm(str(c.sqltext)))
            else:
                raise MigrationHold("unexpected_sidecar_constraint")
            out.append(row)
    return prior._sorted(out)


def _check(conn, after):
    read=lambda sql:prior._rows(conn,sql)
    expected_tables=[dict(name=t,kind="r",persistence="p",rls=True,forced=True,
                          trusted_owner=True,app_isolated=True) for t in TABLES]
    prior._expect(prior._sorted(read(_TABLES)),prior._sorted(expected_tables),"sidecar_rls_drift")
    prior._expect(prior._sorted(read(_COLUMNS)),expected_columns(),"sidecar_column_drift")
    constraints=read(_CONSTRAINTS)
    for row in constraints:
        row["check_expr"]=_check_norm(row["check_expr"])
        if row["kind"]=="c":
            row["columns"]=sorted(row["columns"])
    prior._expect(prior._sorted(constraints),expected_constraints(),"sidecar_constraint_drift")
    rows=read(_POLICIES)
    for row in rows:
        row["using_expr"]=_norm(row["using_expr"])
        row["check_expr"]=_norm(row["check_expr"])
    prior._expect(prior._sorted(rows),expected_policies(after),"selection_policy_drift")
    prior._expect(prior._sorted(read(_ACL)),expected_acl(after),"selection_acl_drift")
    ep=prior._sorted([dict(name=r,login=False,inherit=False,superuser=False,createdb=False,createrole=False,
                            replication=False,bypass=False,no_memberships=True) for r in (READER,SELECTOR)]) if after else []
    prior._expect(prior._sorted(read(_ROLES)),ep,"role_conflict_or_membership")
    ee=prior._sorted([dict(name=r,no_create=True,no_financial_or_identity_root_access=True)
                     for r in (READER,SELECTOR)]) if after else []
    prior._expect(prior._sorted(read(_EFFECTIVE)),ee,"unexpected_effective_privilege")
    eg=[dict(function_name=FUNCTION,definer=False,source=_FUNCTION_BODY,nargs=0,
             settings=["search_path=pg_catalog, public, pg_temp"],owner_only_execute=True,
             trigger_name=TRIGGER,enabled="O",trigger_type=7,table_name=TABLES[1])] if after else []
    prior._expect(read(_GUARD),eg,"append_guard_conflict_or_drift")


def install(op, env):
    conn=prior._phase(op,env,previous=PREVIOUS,target=REVISION,phase="selection_authority")
    prior._expect(prior._rows(conn,_PG),[{"pg16":True}],"pg16_required")
    prior._expect(prior._rows(conn,_VERSION),[{"version":PREVIOUS}],"predecessor_required")
    _check(conn,False)
    from sqlalchemy import text
    conn.execute(text(_LOCK))
    _check(conn,False)
    for sql in statements():
        op.execute(sql)
    _check(conn,True)


def refuse_downgrade():
    raise MigrationHold("retain_selection_authority_until_separate_role_retirement_review")
