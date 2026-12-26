"""Inactive 0010: immutable founder-created identity and naming receipt pairing.

Requires exact reviewed 0009a shared definer boundary, 0009 authority and a new explicit online migration
phase. No legacy naming, no identity rebind, no finance/selection access for the
creator, no memberships or login provisioning, and no automatic downgrade.
"""
import re
from hashlib import sha256
from pathlib import Path

from sqlalchemy import text

from . import reversal_migration_stage as reversal
from . import venture_definer_boundary as boundary
from . import venture_definer_boundary_stage as boundary_stage
from . import venture_expense_authority_stage as expense
from . import venture_migration_stage as prior
from . import venture_selection_authority_stage as sel

REVISION = "0010_venture_creation_authority"
PREVIOUS = "0009a_venture_definer_boundary"
EXPENSE_PREVIOUS = "0009_venture_expense_authority"
BOUNDARY_STAGE_SHA256 = "1015050b4135ab5db9d7c3f4612995be63bae95ac2bf697fe360602b0b623d23"
BOUNDARY_GUARD_SHA256 = "9bad314066a5a92008841862d5bc7a00b1c3d86bb543b79aa22c728da1ac0833"
PREDECESSOR_SHA256 = "8d4828e0ca42d77f9967e83cfd9346adb317ca85546709c3882555d2c46ad9ee"
MigrationHold = prior.MigrationHold
CREATOR = "sahayak_venture_creator"
READER = sel.READER
IDENTITY = sel.TABLES[0]
RECEIPT = "venture_creation_receipts"
RECEIPT_COLUMNS = ("founder_id","creation_id","venture_id","label","created_at","binding")
READER_COLUMNS = ("founder_id","venture_id","label","created_at")
INSERT_COLUMNS = ("founder_id","creation_id","venture_id","label","binding")
CREATION = "creation_id::text = NULLIF(pg_catalog.current_setting('app.current_creation_id', true), '')"
CREATION_SET = "NULLIF(pg_catalog.current_setting('app.current_creation_id', true), '') IS NOT NULL"
RECEIPT_WRITE = sel.CHOSEN + " AND " + CREATION
IDENTITY_WRITE = sel.CHOSEN + " AND " + CREATION_SET
OWNER_COMMAND = sel.OWNER + " AND " + CREATION
PAIR = "venture_creation_pair_v1"
ID_GUARD = "venture_creation_identity_guard_v1"
ID_WHEN = f"CURRENT_USER = '{CREATOR}'::name"
_UUID_NIL = "00000000-0000-0000-0000-000000000000"
_CHECK_IDS = (f"creation_id <> venture_id AND creation_id <> '{_UUID_NIL}'::uuid"
              f" AND venture_id <> '{_UUID_NIL}'::uuid")
_CHECK_LABEL = ("pg_catalog.char_length(label::text) >= 1 AND pg_catalog.char_length(label::text) <= 80"
                " AND pg_catalog.octet_length(label::text) <= 320 AND label::text = pg_catalog.btrim(label::text)"
                " AND label::text !~ '[[:cntrl:]<>@]'::text")
_CHECK_BINDING = "binding::text ~ '^[0-9a-f]{64}$'::text"

_PAIR_BODY = f"""
BEGIN
    IF CURRENT_USER <> '{CREATOR}'::name
       OR NEW.founder_id::text IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.current_founder_id', true), '')
       OR NEW.venture_id::text IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.current_venture_id', true), '')
       OR NEW.creation_id::text IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.current_creation_id', true), '')
       OR NEW.created_at > pg_catalog.clock_timestamp() THEN
        RAISE EXCEPTION 'venture creation held' USING ERRCODE = '23514';
    END IF;
    -- No ON CONFLICT, UPDATE, privileged helper or existing-identity repair.
    -- A same-owner existing or concurrent venture PK causes the entire receipt
    -- statement/transaction to fail rather than label an old identity.
    INSERT INTO public.{IDENTITY} (founder_id, venture_id)
        VALUES (NEW.founder_id, NEW.venture_id);
    RETURN NEW;
END;
"""
_ID_BODY = f"""
BEGIN
    IF CURRENT_USER <> '{CREATOR}'::name
       OR NEW.founder_id::text IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.current_founder_id', true), '')
       OR NEW.venture_id::text IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.current_venture_id', true), '')
       OR NOT EXISTS (
          SELECT 1 FROM public.{RECEIPT} r
          WHERE r.founder_id = NEW.founder_id AND r.venture_id = NEW.venture_id
            AND r.creation_id::text = NULLIF(pg_catalog.current_setting('app.current_creation_id', true), '')
       ) THEN
        RAISE EXCEPTION 'venture creation held' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
"""
FUNCTIONS = {PAIR: _PAIR_BODY, ID_GUARD: _ID_BODY}
TRIGGERS = ((PAIR, RECEIPT, False, None), (ID_GUARD, IDENTITY, True, ID_WHEN))


def _new_policies():
    return (
        (IDENTITY, "creator_read_v1", "r", CREATOR, sel.CHOSEN, None),
        (IDENTITY, "creator_insert_v1", "a", CREATOR, None, IDENTITY_WRITE),
        (RECEIPT, "owner_reader_v1", "r", READER, sel.OWNER, None),
        (RECEIPT, "creator_command_read_v1", "r", CREATOR, OWNER_COMMAND, None),
        (RECEIPT, "creator_command_insert_v1", "a", CREATOR, None, RECEIPT_WRITE),
    )


def statements():
    grants = (
        f"GRANT SELECT ({', '.join(sel.IDENTITY_COLS)}) ON public.{IDENTITY} TO {CREATOR}",
        f"GRANT INSERT ({', '.join(sel.IDENTITY_COLS)}) ON public.{IDENTITY} TO {CREATOR}",
        f"GRANT SELECT ({', '.join(RECEIPT_COLUMNS)}) ON public.{RECEIPT} TO {CREATOR}",
        f"GRANT INSERT ({', '.join(INSERT_COLUMNS)}) ON public.{RECEIPT} TO {CREATOR}",
        f"GRANT SELECT ({', '.join(READER_COLUMNS)}) ON public.{RECEIPT} TO {READER}",
    )
    policies = tuple(
        f"CREATE POLICY {table}_{suffix} ON public.{table} FOR "
        + ("SELECT" if mode == "r" else "INSERT")
        + f" TO {role}" + (f" USING ({using})" if using else "") + (f" WITH CHECK ({check})" if check else "")
        for table,suffix,mode,role,using,check in _new_policies()
    )
    functions = tuple(x for name, body in FUNCTIONS.items() for x in (
        f"CREATE FUNCTION public.{name}() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER "
        "SET search_path = pg_catalog, public, pg_temp AS $guard$" + body + "$guard$",
        f"REVOKE ALL ON FUNCTION public.{name}() FROM PUBLIC",
    ))
    create_receipt = f"""CREATE TABLE public.{RECEIPT} (
      founder_id uuid NOT NULL,
      creation_id uuid NOT NULL,
      venture_id uuid NOT NULL,
      label character varying(80) NOT NULL,
      created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.clock_timestamp(),
      binding character varying(64) NOT NULL,
      CONSTRAINT {RECEIPT}_pkey PRIMARY KEY (founder_id, creation_id),
      CONSTRAINT uq_venture_creation_owner_venture UNIQUE (founder_id, venture_id),
      CONSTRAINT fk_venture_creation_owner_venture FOREIGN KEY (founder_id, venture_id)
        REFERENCES public.{IDENTITY}(founder_id, venture_id) ON DELETE RESTRICT ON UPDATE RESTRICT
        DEFERRABLE INITIALLY DEFERRED,
      CONSTRAINT ck_venture_creation_ids CHECK ({_CHECK_IDS}),
      CONSTRAINT ck_venture_creation_label CHECK ({_CHECK_LABEL}),
      CONSTRAINT ck_venture_creation_binding CHECK ({_CHECK_BINDING})
    )"""
    return (
        f"CREATE ROLE {CREATOR} NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS",
        f"GRANT USAGE ON SCHEMA public TO {CREATOR}",
        create_receipt,
        f"ALTER TABLE public.{RECEIPT} ENABLE ROW LEVEL SECURITY",
        f"ALTER TABLE public.{RECEIPT} FORCE ROW LEVEL SECURITY",
        *grants, *policies, *functions,
        f"CREATE TRIGGER {PAIR} AFTER INSERT ON public.{RECEIPT} FOR EACH ROW EXECUTE FUNCTION public.{PAIR}()",
        f"CREATE CONSTRAINT TRIGGER {ID_GUARD} AFTER INSERT ON public.{IDENTITY} DEFERRABLE INITIALLY DEFERRED "
        f"FOR EACH ROW WHEN ({ID_WHEN}) EXECUTE FUNCTION public.{ID_GUARD}()",
    )


def _new_acl():
    result = []
    for table, role, kind, fields in (
        (IDENTITY, CREATOR, "SELECT", sel.IDENTITY_COLS),
        (IDENTITY, CREATOR, "INSERT", sel.IDENTITY_COLS),
        (RECEIPT, CREATOR, "SELECT", RECEIPT_COLUMNS),
        (RECEIPT, CREATOR, "INSERT", INSERT_COLUMNS),
        (RECEIPT, READER, "SELECT", READER_COLUMNS),
    ):
        result.extend(dict(table_name=table,column_name=c,grantee=role,privilege=kind,grantable=False) for c in fields)
    return prior._sorted(result)


def _literal_norm(value):
    # Only strip deparser formatting/casts outside quoted values. In
    # particular [A-F] is not [a-f], and mixed-case GUCs/literals must hold.
    if value is None:
        return None
    parts=re.split(r"('(?:''|[^'])*')",value)
    return "".join(part if i%2 else re.sub(r"\s+|\(|\)|pg_catalog\.|::text|::character varying","",part).lower()
                   for i,part in enumerate(parts))


def _policy_rows():
    return prior._sorted([dict(table_name=table,name=table+"_"+suffix,command=kind,roles=[role],
                         permissive=True,using_expr=_literal_norm(using),check_expr=_literal_norm(check))
                         for table,suffix,kind,role,using,check in _new_policies()])


_ROLE = expense._ROLE.replace(expense.WRITER, CREATOR)
_FORBIDDEN = expense._FORBIDDEN.replace(expense.WRITER, CREATOR).replace(
    expense.TABLE_LIST, f"'{IDENTITY}', '{RECEIPT}'"
).replace("c.relkind='r'", "c.relkind IN ('r','p','v','m','f')")
_RECEIPT_LIST = f"'{RECEIPT}'"
_TABLE = sel._TABLES.replace(sel.SIDE_LIST,_RECEIPT_LIST)
_COLS = sel._COLUMNS.replace(sel.SIDE_LIST,_RECEIPT_LIST)
_CONSTRAINTS = sel._CONSTRAINTS.replace(sel.SIDE_LIST,_RECEIPT_LIST)
_POLICIES = sel._POLICIES.replace(sel.SIDE_LIST,_RECEIPT_LIST)
_ACL = sel._ACL.replace(sel.SIDE_LIST,_RECEIPT_LIST)
_DEFAULT = f"""
SELECT a.attname::text AS name, pg_catalog.pg_get_expr(d.adbin,d.adrelid,false) AS expression
FROM pg_catalog.pg_attrdef d JOIN pg_catalog.pg_class c ON c.oid=d.adrelid
JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
WHERE n.nspname='public' AND c.relname='{RECEIPT}'
"""
_NAMES = f"'{PAIR}', '{ID_GUARD}'"
_FUNCS = expense._FUNCS.replace(expense._FUNC_NAMES,_NAMES)
_TRIGGERS = expense._TRIGGERS.replace(expense._TRIGGER_NAMES,_NAMES)
_RESERVED = f"""
SELECT NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relname IN ('{RECEIPT}','{RECEIPT}_pkey','uq_venture_creation_owner_venture')) AS no_relations,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class t ON t.oid=c.conrelid
   JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public'
   AND c.conname IN ('{ID_GUARD}','fk_venture_creation_owner_venture','ck_venture_creation_ids',
   'ck_venture_creation_label','ck_venture_creation_binding','uq_venture_creation_owner_venture','{RECEIPT}_pkey')) AS no_constraints,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class t ON t.oid=p.polrelid
   JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public'
   AND (p.polname IN ('{IDENTITY}_creator_read_v1','{IDENTITY}_creator_insert_v1',
       '{RECEIPT}_owner_reader_v1','{RECEIPT}_creator_command_read_v1','{RECEIPT}_creator_command_insert_v1'))) AS no_policies
"""
_EFFECTIVE = f"""
SELECT NOT pg_catalog.has_any_column_privilege('{CREATOR}', 'public.{IDENTITY}', 'UPDATE,REFERENCES')
 AND NOT pg_catalog.has_any_column_privilege('{CREATOR}', 'public.{RECEIPT}', 'UPDATE,REFERENCES')
 AND NOT pg_catalog.has_column_privilege('{CREATOR}', 'public.{RECEIPT}', 'created_at','INSERT')
 AND NOT pg_catalog.has_column_privilege('{READER}', 'public.{RECEIPT}', 'binding','SELECT')
 AND NOT pg_catalog.has_column_privilege('{READER}', 'public.{RECEIPT}', 'creation_id','SELECT')
 AND NOT pg_catalog.has_any_column_privilege('{READER}', 'public.{RECEIPT}', 'INSERT,UPDATE,REFERENCES')
 AND NOT pg_catalog.has_table_privilege('{READER}', 'public.{RECEIPT}', 'DELETE,TRUNCATE,TRIGGER')
 AND NOT pg_catalog.has_any_column_privilege('{sel.SELECTOR}', 'public.{RECEIPT}', 'SELECT,INSERT,UPDATE,REFERENCES')
 AND NOT pg_catalog.has_table_privilege('{sel.SELECTOR}', 'public.{RECEIPT}', 'DELETE,TRUNCATE,TRIGGER')
 AND NOT pg_catalog.has_any_column_privilege('{expense.WRITER}', 'public.{RECEIPT}', 'SELECT,INSERT,UPDATE,REFERENCES')
 AND NOT pg_catalog.has_table_privilege('{expense.WRITER}', 'public.{RECEIPT}', 'DELETE,TRUNCATE,TRIGGER')
 AND NOT pg_catalog.pg_has_role('sahayak_app','{CREATOR}','MEMBER')
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind='S'
     AND CASE WHEN c.relkind='S' THEN pg_catalog.has_sequence_privilege('{CREATOR}',c.oid,'USAGE,SELECT,UPDATE')
         ELSE FALSE END)
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prosecdef AND pg_catalog.has_function_privilege('{CREATOR}',p.oid,'EXECUTE'))
 AS exact_separation
"""


def _constraint(table,name,kind,cols=(),**extra):
    row=dict(table_name=table,name=name,kind=kind,validated=True,deferrable=False,deferred=False,
             is_local=True,inhcount=0,not_child=True,columns=list(cols),ref_schema=None,ref_table=None,
             ref_columns=[],on_delete=None,on_update=None,match_type=None,check_expr=None,exact_backing=None)
    row.update(extra)
    return row


def _expected_receipt_constraints():
    return prior._sorted([
        _constraint(RECEIPT,RECEIPT+"_pkey","p",("founder_id","creation_id"),exact_backing=True),
        _constraint(RECEIPT,"uq_venture_creation_owner_venture","u",("founder_id","venture_id"),exact_backing=True),
        _constraint(RECEIPT,"fk_venture_creation_owner_venture","f",("founder_id","venture_id"),
                    ref_schema="public",ref_table=IDENTITY,ref_columns=["founder_id","venture_id"],
                    deferrable=True,deferred=True,on_delete="r",on_update="r",match_type="s"),
        _constraint(RECEIPT,"ck_venture_creation_ids","c",("creation_id","venture_id"),check_expr=_literal_norm(_CHECK_IDS)),
        _constraint(RECEIPT,"ck_venture_creation_label","c",("label",),check_expr=_literal_norm(_CHECK_LABEL)),
        _constraint(RECEIPT,"ck_venture_creation_binding","c",("binding",),check_expr=_literal_norm(_CHECK_BINDING)),
    ])


def _normalized_constraints(rows, *, new=False):
    for x in rows:
        x["check_expr"]=_literal_norm(x["check_expr"]) if new else sel._check_norm(x["check_expr"])
        if x["kind"]=="c":
            x["columns"]=sorted(x["columns"])
    return prior._sorted(rows)


def _expected_receipt_columns():
    types=("uuid","uuid","uuid","character varying(80)","timestamp with time zone","character varying(64)")
    return prior._sorted([dict(table_name=RECEIPT,name=n,position=i,data_type=t,not_null=True,
                               has_default=n=="created_at",identity="",generated="")
                          for i,(n,t) in enumerate(zip(RECEIPT_COLUMNS,types,strict=True),1)])


def _normalized_triggers(rows, *, new=False):
    for row in rows:
        normalized=(_literal_norm if new else sel._norm)(row.pop("definition"))
        row["condition"]=normalized.split("when",1)[1].split("executefunction",1)[0] if "when" in normalized else None
    return prior._sorted(rows)


def _expected_function_rows(functions, role=None):
    return prior._sorted([dict(name=name,source=body,definer=False,nargs=0,
        settings=["search_path=pg_catalog, public, pg_temp"],language="plpgsql",returns="trigger",
        trusted_owner=True,grantees=[] if role is None else [role],no_broad_execute=True)
        for name,body in functions.items()])


def _expected_triggers():
    return prior._sorted([dict(name=n,table_name=t,function_name=n,table_schema="public",function_schema="public",
        enabled="O",trigger_type=5,deferrable=d,initially_deferred=d,condition=_literal_norm(w))
        for n,t,d,w in TRIGGERS])


def _prior_projection(conn, after, base_acl=None):
    """Exact 0009 catalog projection, without requiring empty expense history.

    Migration is not permitted after unrelated grant/schema drift. This does
    not read transaction amounts or label any preexisting identity.
    """
    read=lambda q:prior._rows(conn,q)
    expect=prior._expect
    expected_tables=[dict(name=t,kind="r",persistence="p",rls=True,forced=True,trusted_owner=True,app_isolated=True)
                     for t in sel.TABLES]
    expect(prior._sorted(read(sel._TABLES)),prior._sorted(expected_tables),"preceding_sidecar_rls_drift")
    expect(prior._sorted(read(sel._COLUMNS)),sel.expected_columns(),"preceding_sidecar_columns_drift")
    expected=sel.expected_constraints()+[_constraint(sel.TABLES[2],"venture_expense_complete_link_v1","t",
                                                     deferrable=True,deferred=True)]
    if after:
        expected.append(_constraint(IDENTITY,ID_GUARD,"t",deferrable=True,deferred=True))
    expect(_normalized_constraints(read(sel._CONSTRAINTS)),prior._sorted(expected),"preceding_sidecar_constraints_drift")
    expect(prior._sorted(read(expense._BASE_RLS)),prior._sorted([dict(name=t,rls=True,forced=True,
        trusted_owner=True,app_unchanged_authority=True) for t in expense.BASE]),"preceding_base_rls_drift")
    wanted=expense._expected_columns()
    keys={(r["table_name"],r["name"]) for r in wanted}
    expect(prior._sorted([r for r in read(expense._BASE_COLS) if (r["table_name"],r["name"]) in keys]),
           wanted,"preceding_projected_columns_drift")
    policies=read(expense._POLICIES)
    new_names={r["name"] for r in _policy_rows() if r["table_name"]==IDENTITY}
    for row in policies:
        norm=_literal_norm if row["name"] in new_names and row["table_name"]==IDENTITY else expense._policy_norm
        row["using_expr"]=norm(row["using_expr"])
        row["check_expr"]=norm(row["check_expr"])
    expected=expense._policies_expected(True)
    if after:expected+= [r for r in _policy_rows() if r["table_name"]==IDENTITY]
    expect(prior._sorted(policies),prior._sorted(expected),"preceding_policy_drift")
    acl=read(expense._ACL)
    expect(prior._sorted([r for r in acl if r["grantee"]==expense.WRITER]),expense._new_acl(),"preceding_writer_acl_drift")
    expected=sel.expected_acl(True)
    if after:expected += [r for r in _new_acl() if r["table_name"]==IDENTITY]
    expect(prior._sorted([r for r in acl if r["table_name"] in sel.TABLES and r["grantee"]!=expense.WRITER]),
           prior._sorted(expected),"preceding_sidecar_acl_drift")
    observed_base=prior._sorted([r for r in acl if r["table_name"] in expense.BASE and r["grantee"]!=expense.WRITER])
    if base_acl is not None:expect(observed_base,base_acl,"legacy_acl_drift")
    expected_roles=prior._sorted([dict(name=x,login=False,inherit=False,superuser=False,createdb=False,createrole=False,
        replication=False,bypass=False,no_memberships=True) for x in (sel.READER,sel.SELECTOR)])
    expect(prior._sorted(read(sel._ROLES)),expected_roles,"preceding_selector_roles_drift")
    expect(prior._sorted(read(sel._EFFECTIVE)),prior._sorted([dict(name=x,no_create=True,
        no_financial_or_identity_root_access=True) for x in (sel.READER,sel.SELECTOR)]),"preceding_selector_grants_drift")
    expect(read(sel._GUARD),[dict(function_name=sel.FUNCTION,definer=False,source=sel._FUNCTION_BODY,nargs=0,
        settings=["search_path=pg_catalog, public, pg_temp"],owner_only_execute=True,trigger_name=sel.TRIGGER,
        enabled="O",trigger_type=7,table_name=sel.TABLES[1])],"preceding_selection_guard_drift")
    expect(read(expense._ROLE),[dict(name=expense.WRITER,login=False,inherit=False,superuser=False,bypass=False,
        createdb=False,createrole=False,replication=False,no_memberships=True,no_create=True)],"preceding_writer_role_drift")
    expect(read(expense._FORBIDDEN),[dict(name=expense.WRITER,no_other_tables=True,no_other_actions=True)],
           "preceding_writer_effective_privilege_drift")
    expect(read(expense._IMMUTABLE),[{"immutable":True}],"preceding_index_predicate_drift")
    indexes=read(expense._INDEXES)
    for row in indexes:row["predicate"]=sel._norm(row["predicate"])
    expect(prior._sorted(indexes),expense._expected_indexes(),"preceding_exact_indexes_required")
    expected_functions=[dict(name=n,source=body,definer=False,nargs=2 if a else 0,
        settings=["search_path=pg_catalog, public, pg_temp"],language=lang,returns=ret,trusted_owner=True,
        grantees=[expense.WRITER] if allowed else [],no_broad_execute=True)
        for n,(a,ret,lang,body,allowed) in expense.FUNCTIONS.items()]
    expect(prior._sorted(read(expense._FUNCS)),prior._sorted(expected_functions),"preceding_expense_functions_drift")
    expected_triggers=[dict(name=n,table_name=t,function_name=fn,table_schema="public",function_schema="public",
        enabled="O",trigger_type=5 if d else 7,deferrable=d,initially_deferred=d,condition=sel._norm(w))
        for n,t,fn,d,w in expense.TRIGGERS]
    expect(_normalized_triggers(read(expense._TRIGGERS)),prior._sorted(expected_triggers),"preceding_expense_triggers_drift")
    return observed_base


def _check_new(conn, after):
    read=lambda q:prior._rows(conn,q)
    expect=prior._expect
    expect(read(_ROLE),[dict(name=CREATOR,login=False,inherit=False,superuser=False,createdb=False,createrole=False,
        replication=False,bypass=False,no_memberships=True,no_create=True)] if after else [],"creator_role_conflict")
    if not after:
        expect(read(_RESERVED),[dict(no_relations=True,no_constraints=True,no_policies=True)],"creation_names_conflict")
        expect(read(_FUNCS),[],"creation_functions_conflict")
        expect(read(_TRIGGERS),[],"creation_triggers_conflict")
        return
    expect(read(_FORBIDDEN),[dict(name=CREATOR,no_other_tables=True,no_other_actions=True)],"creator_broad_grant")
    expect(read(_TABLE),[dict(name=RECEIPT,kind="r",persistence="p",rls=True,forced=True,trusted_owner=True,app_isolated=True)],
           "creation_receipt_rls_drift")
    expect(prior._sorted(read(_COLS)),_expected_receipt_columns(),"creation_receipt_column_drift")
    defaults=read(_DEFAULT)
    for row in defaults:row["expression"]=_literal_norm(row["expression"])
    expect(defaults,[dict(name="created_at",expression=_literal_norm("pg_catalog.clock_timestamp()"))],"creation_db_clock_default")
    expect(_normalized_constraints(read(_CONSTRAINTS),new=True),_expected_receipt_constraints(),"creation_receipt_constraint_drift")
    policies=read(_POLICIES)
    for row in policies:row["using_expr"]=_literal_norm(row["using_expr"]);row["check_expr"]=_literal_norm(row["check_expr"])
    expect(prior._sorted(policies),[r for r in _policy_rows() if r["table_name"]==RECEIPT],"creation_receipt_policy_drift")
    expect(prior._sorted(read(_ACL)),[r for r in _new_acl() if r["table_name"]==RECEIPT],"creation_receipt_acl_drift")
    expect(prior._sorted(read(_FUNCS)),_expected_function_rows(FUNCTIONS),"creation_guard_function_drift")
    expect(_normalized_triggers(read(_TRIGGERS),new=True),_expected_triggers(),"creation_guard_trigger_drift")
    expect(read(_EFFECTIVE),[{"exact_separation":True}],"creation_effective_grant_drift")


def _predecessor_source():
    if expense.REVISION != EXPENSE_PREVIOUS or sha256(Path(expense.__file__).read_bytes()).hexdigest() != PREDECESSOR_SHA256:
        raise MigrationHold("reviewed_0009_source_required")
    if (boundary_stage.REVISION != PREVIOUS or boundary_stage.PREVIOUS != EXPENSE_PREVIOUS
        or sha256(Path(boundary_stage.__file__).read_bytes()).hexdigest() != BOUNDARY_STAGE_SHA256
        or sha256(Path(boundary.__file__).read_bytes()).hexdigest() != BOUNDARY_GUARD_SHA256):
        raise MigrationHold("reviewed_0009a_source_required")


def install(op,env):
    _predecessor_source()
    conn=prior._phase(op,env,previous=PREVIOUS,target=REVISION,phase="creation_authority")
    reversal._full_visibility(conn)
    prior._expect(prior._rows(conn,sel._PG),[{"pg16":True}],"pg16_required")
    prior._expect(prior._rows(conn,sel._VERSION),[{"version":PREVIOUS}],"predecessor_required")
    # Only the identity table is affected; no finance lock, allocation or row
    # rewrite. The exact catalog projections are compared before and after.
    reversal._catalog(conn,has_index=True,installed=True)
    boundary_stage.check_boundary(conn, include_creator=False)
    base_acl=_prior_projection(conn,False)
    _check_new(conn,False)
    conn.execute(text(f"LOCK TABLE public.{IDENTITY} IN SHARE ROW EXCLUSIVE MODE"))
    _prior_projection(conn,False,base_acl)
    _check_new(conn,False)
    boundary_stage.check_boundary(conn, include_creator=False)
    for sql in statements():
        op.execute(sql)
    _prior_projection(conn,True,base_acl)
    _check_new(conn,True)
    boundary_stage.check_boundary(conn, include_creator=True)
    reversal._catalog(conn,has_index=True,installed=True)


def refuse_downgrade():
    raise MigrationHold("retain_creation_receipts_and_identities_no_automatic_downgrade")
