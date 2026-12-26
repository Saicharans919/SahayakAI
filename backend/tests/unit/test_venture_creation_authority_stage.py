"""DDL/catalog tests only. No migration execution or real database."""
from copy import deepcopy

import pytest

from app.services.blueprint import venture_creation_authority_stage as a


def test_staged_receipt_pair_is_invoker_and_creator_only():
    sql=a.statements()
    assert a.PREVIOUS=="0009a_venture_definer_boundary"
    assert a.EXPENSE_PREVIOUS=="0009_venture_expense_authority"
    assert a.REVISION=="0010_venture_creation_authority"
    a._predecessor_source()
    assert len([x for x in sql if x.startswith("CREATE ROLE ")])==1
    assert "NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS" in sql[0]
    table=next(x for x in sql if x.startswith("CREATE TABLE "))
    assert "PRIMARY KEY (founder_id, creation_id)" in table
    assert "UNIQUE (founder_id, venture_id)" in table
    assert "REFERENCES public.venture_identities(founder_id, venture_id)" in table
    assert "DEFERRABLE INITIALLY DEFERRED" in table
    assert "DEFAULT pg_catalog.clock_timestamp()" in table
    assert "FORCE ROW LEVEL SECURITY" in "\n".join(sql)
    pair=next(x for x in sql if x.startswith(f"CREATE FUNCTION public.{a.PAIR}"))
    assert "SECURITY INVOKER" in pair and "SECURITY DEFINER" not in pair
    assert "INSERT INTO public.venture_identities (founder_id, venture_id)" in pair
    assert "VALUES (NEW.founder_id, NEW.venture_id)" in pair
    executable="\n".join(line.split("--",1)[0] for line in pair.splitlines())
    assert "ON CONFLICT" not in executable and "UPDATE public." not in executable
    guard=next(x for x in sql if x.startswith(f"CREATE CONSTRAINT TRIGGER {a.ID_GUARD}"))
    assert "AFTER INSERT ON public.venture_identities DEFERRABLE INITIALLY DEFERRED" in guard
    assert f"WHEN (CURRENT_USER = '{a.CREATOR}'::name)" in guard
    assert "current_creation_id" in a._ID_BODY and "r.venture_id = NEW.venture_id" in a._ID_BODY
    assert all("GRANT " not in x or ("UPDATE" not in x and "DELETE" not in x) for x in sql)
    assert all("SECURITY DEFINER" not in x for x in sql)


def test_exact_projected_creator_reader_acl():
    rows=a._new_acl()
    for row in rows:
        assert row["grantable"] is False and row["table_name"] in (a.IDENTITY,a.RECEIPT)
        assert row["privilege"] in ("INSERT","SELECT")
        if row["grantee"] == a.READER:
            assert row["table_name"] == a.RECEIPT and row["privilege"]=="SELECT"
            assert row["column_name"] in a.READER_COLUMNS
        else:
            assert row["grantee"]==a.CREATOR
            if row["table_name"]==a.RECEIPT and row["privilege"]=="INSERT":
                assert row["column_name"] != "created_at"
    assert len(rows)==19
    assert "binding" not in a.READER_COLUMNS and "creation_id" not in a.READER_COLUMNS
    assert "sahayak_app" not in [x["grantee"] for x in rows]


def role():
    return dict(name=a.CREATOR,login=False,inherit=False,superuser=False,createdb=False,createrole=False,
                replication=False,bypass=False,no_memberships=True,no_create=True)


def trigger_rows():
    return [dict(name=n,table_name=t,function_name=n,table_schema="public",function_schema="public",
        enabled="O",trigger_type=5,deferrable=d,initially_deferred=d,
        definition=f"CREATE {'CONSTRAINT ' if d else ''}TRIGGER {n} AFTER INSERT ON public.{t} "
        +(f"WHEN ({w}) " if w else "")+f"EXECUTE FUNCTION public.{n}()") for n,t,d,w in a.TRIGGERS]


def new_catalog(after):
    before={a._ROLE:[],a._RESERVED:[dict(no_relations=True,no_constraints=True,no_policies=True)],
            a._FUNCS:[],a._TRIGGERS:[]}
    if not after:return before
    return {
        a._ROLE:[role()],
        a._FORBIDDEN:[dict(name=a.CREATOR,no_other_tables=True,no_other_actions=True)],
        a._TABLE:[dict(name=a.RECEIPT,kind="r",persistence="p",rls=True,forced=True,trusted_owner=True,app_isolated=True)],
        a._COLS:a._expected_receipt_columns(),
        a._DEFAULT:[dict(name="created_at",expression="clock_timestamp()")],
        a._CONSTRAINTS:a._expected_receipt_constraints(),
        a._POLICIES:[r for r in a._policy_rows() if r["table_name"]==a.RECEIPT],
        a._ACL:[r for r in a._new_acl() if r["table_name"]==a.RECEIPT],
        a._FUNCS:a._expected_function_rows(a.FUNCTIONS),
        a._TRIGGERS:trigger_rows(),
        a._EFFECTIVE:[{"exact_separation":True}],
    }


def fake_reads(monkeypatch,catalog):
    calls=[]
    def read(conn,q):
        calls.append(q)
        assert q in catalog, "Unexpected query"
        return deepcopy(catalog[q])
    monkeypatch.setattr(a.prior,"_rows",read)
    return calls


def test_exact_new_catalog_before_after(monkeypatch):
    before=new_catalog(False)
    fake_reads(monkeypatch,before);a._check_new(object(),False)
    after=new_catalog(True)
    calls=fake_reads(monkeypatch,after);a._check_new(object(),True)
    assert a._EFFECTIVE in calls


@pytest.mark.parametrize("which,mutate",[
    ("_ROLE",lambda x:x[0].update(no_memberships=False)),
    ("_FORBIDDEN",lambda x:x[0].update(no_other_tables=False)),
    ("_TABLE",lambda x:x[0].update(forced=False)),
    ("_COLS",lambda x:x[0].update(not_null=False)),
    ("_DEFAULT",lambda x:x[0].update(expression="now()")),
    ("_CONSTRAINTS",lambda x:next(v for v in x if v["kind"]=="f").update(deferred=False)),
    ("_CONSTRAINTS",lambda x:next(v for v in x if v["name"]=="ck_venture_creation_binding").update(check_expr="binding ~ '^[0-9A-F]{64}$'")),
    ("_POLICIES",lambda x:next(v for v in x if v["command"]=="a").update(check_expr=next(v["check_expr"] for v in x if v["command"]=="a").replace("app.current_creation_id","APP.current_creation_id"))),
    ("_ACL",lambda x:x.append(dict(table_name=a.RECEIPT,column_name="binding",grantee=a.READER,privilege="SELECT",grantable=False))),
    ("_FUNCS",lambda x:x[0].update(definer=True)),
    ("_TRIGGERS",lambda x:x[0].update(enabled="D")),
    ("_EFFECTIVE",lambda x:x[0].update(exact_separation=False)),
])
def test_new_catalog_drift_holds(monkeypatch,which,mutate):
    catalog=new_catalog(True)
    mutate(catalog[getattr(a,which)])
    fake_reads(monkeypatch,catalog)
    with pytest.raises(a.MigrationHold):a._check_new(object(),True)


def test_reserved_namespace_collision_holds_before_any_ddl(monkeypatch):
    catalog=new_catalog(False)
    catalog[a._RESERVED][0]["no_relations"]=False
    fake_reads(monkeypatch,catalog)
    with pytest.raises(a.MigrationHold):a._check_new(object(),False)


def previous_catalog(after):
    s,e=a.sel,a.expense
    expected=s.expected_constraints()+[a._constraint(s.TABLES[2],"venture_expense_complete_link_v1","t",deferrable=True,deferred=True)]
    if after:expected.append(a._constraint(a.IDENTITY,a.ID_GUARD,"t",deferrable=True,deferred=True))
    policies=e._policies_expected(True)
    if after:policies += [r for r in a._policy_rows() if r["table_name"]==a.IDENTITY]
    acl=s.expected_acl(True)+e._new_acl()
    if after:acl += [r for r in a._new_acl() if r["table_name"]==a.IDENTITY]
    previous_trigger_rows=[dict(name=n,table_name=t,function_name=fn,table_schema="public",function_schema="public",
        enabled="O",trigger_type=5 if d else 7,deferrable=d,initially_deferred=d,
        definition=f"CREATE TRIGGER {n} ON public.{t} "+(f"WHEN ({w}) " if w else "")+f"EXECUTE FUNCTION public.{fn}()")
        for n,t,fn,d,w in e.TRIGGERS]
    return {
        s._TABLES:[dict(name=t,kind="r",persistence="p",rls=True,forced=True,trusted_owner=True,app_isolated=True) for t in s.TABLES],
        s._COLUMNS:s.expected_columns(),
        s._CONSTRAINTS:expected,
        e._BASE_RLS:[dict(name=t,rls=True,forced=True,trusted_owner=True,app_unchanged_authority=True) for t in e.BASE],
        e._BASE_COLS:[],
        e._POLICIES:policies,
        e._ACL:acl,
        s._ROLES:[dict(name=x,login=False,inherit=False,superuser=False,createdb=False,createrole=False,replication=False,bypass=False,no_memberships=True) for x in (s.READER,s.SELECTOR)],
        s._EFFECTIVE:[dict(name=x,no_create=True,no_financial_or_identity_root_access=True) for x in (s.READER,s.SELECTOR)],
        s._GUARD:[dict(function_name=s.FUNCTION,definer=False,source=s._FUNCTION_BODY,nargs=0,settings=["search_path=pg_catalog, public, pg_temp"],owner_only_execute=True,trigger_name=s.TRIGGER,enabled="O",trigger_type=7,table_name=s.TABLES[1])],
        e._ROLE:[dict(name=e.WRITER,login=False,inherit=False,superuser=False,bypass=False,createdb=False,createrole=False,replication=False,no_memberships=True,no_create=True)],
        e._FORBIDDEN:[dict(name=e.WRITER,no_other_tables=True,no_other_actions=True)],
        e._IMMUTABLE:[{"immutable":True}],
        e._INDEXES:e._expected_indexes(),
        e._FUNCS:[dict(name=n,source=body,definer=False,nargs=2 if arg else 0,settings=["search_path=pg_catalog, public, pg_temp"],
            language=lang,returns=ret,trusted_owner=True,grantees=[e.WRITER] if allowed else [],no_broad_execute=True)
            for n,(arg,ret,lang,body,allowed) in e.FUNCTIONS.items()],
        e._TRIGGERS:previous_trigger_rows,
    }


def test_predecessor_projection_keeps_expense_authority_without_empty_history_requirement(monkeypatch):
    # Scope to the catalog comparison; 0009 base-column model projection has
    # its own independent tests. No existing financial rows are inspected.
    monkeypatch.setattr(a.expense,"_expected_columns",lambda:[])
    calls=fake_reads(monkeypatch,previous_catalog(False));base=a._prior_projection(object(),False)
    assert a.expense._COLLISION not in calls
    calls=fake_reads(monkeypatch,previous_catalog(True))
    assert a._prior_projection(object(),True,base)==base
    assert a.expense._COLLISION not in calls


def test_preceding_writer_acl_drift_holds(monkeypatch):
    monkeypatch.setattr(a.expense,"_expected_columns",lambda:[])
    catalog=previous_catalog(False)
    catalog[a.expense._ACL].append(dict(table_name=a.IDENTITY,column_name="venture_id",grantee=a.expense.WRITER,privilege="INSERT",grantable=False))
    fake_reads(monkeypatch,catalog)
    with pytest.raises(a.MigrationHold):a._prior_projection(object(),False)


def test_staged_install_never_executes_on_preflight_failure(monkeypatch):
    class FakeOp:
        def execute(self,_):raise AssertionError("DDL must not execute")
    monkeypatch.setattr(a,"_predecessor_source",lambda:(_ for _ in ()).throw(a.MigrationHold("source drift")))
    with pytest.raises(a.MigrationHold):a.install(FakeOp(),object())
    with pytest.raises(a.MigrationHold):a.refuse_downgrade()


def test_effective_privilege_sequence_kind_guard_is_conditional():
    # PG may reorder WHERE conjuncts before evaluating the join filter.
    # A row-dependent CASE (not merely AND relkind='S') prevents passing a
    # non-sequence oid to the sequence-specific privilege function.
    from sqlalchemy import text
    from sqlalchemy.dialects.postgresql import asyncpg
    statement = a._EFFECTIVE
    expected = ("CASE WHEN c.relkind='S' THEN "
                f"pg_catalog.has_sequence_privilege('{a.CREATOR}',c.oid,'USAGE,SELECT,UPDATE')")
    assert "WHERE n.nspname='public' AND c.relkind='S'" in statement
    assert expected in statement and "ELSE FALSE END)" in statement
    assert statement.count("has_sequence_privilege(") == 1
    assert not text(statement).compile(dialect=asyncpg.dialect()).params
    assert f"pg_catalog.has_function_privilege('{a.CREATOR}',p.oid,'EXECUTE')" in statement
    assert "AS exact_separation" in statement


def test_shared_definer_boundary_is_required_before_and_after_new_creator(monkeypatch):
    calls=[]
    class FakeConn:
        def execute(self,_): calls.append("identity_lock")
    conn=FakeConn()
    class FakeOp:
        def execute(self,sql): calls.append(("ddl",sql))
    monkeypatch.setattr(a.prior,"_phase",lambda *args,**kw:conn)
    monkeypatch.setattr(a.reversal,"_full_visibility",lambda _:None)
    monkeypatch.setattr(a.reversal,"_catalog",lambda *args,**kw:None)
    monkeypatch.setattr(a.prior,"_rows",lambda _,q: [{"pg16":True}] if q==a.sel._PG else [{"version":a.PREVIOUS}])
    monkeypatch.setattr(a,"_prior_projection",lambda *args: [])
    monkeypatch.setattr(a,"_check_new",lambda _,after:calls.append(("creator_check",after)))
    monkeypatch.setattr(a.boundary_stage,"check_boundary",lambda _,*,include_creator=False:calls.append(("boundary",include_creator)))
    a.install(FakeOp(),object())
    assert calls.count(("boundary",False))==2 and calls.count(("boundary",True))==1
    first_ddl=next(i for i,v in enumerate(calls) if type(v) is tuple and v[0]=="ddl")
    last_ddl=max(i for i,v in enumerate(calls) if type(v) is tuple and v[0]=="ddl")
    assert calls.index(("boundary",False))<calls.index("identity_lock")<first_ddl
    assert max(i for i,v in enumerate(calls) if v==("boundary",False))<first_ddl
    assert calls.index(("boundary",True))>last_ddl
    assert not any("REVOKE EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash" in v[1] for v in calls if type(v) is tuple and v[0]=="ddl")


def test_missing_shared_definer_boundary_stops_creation_before_ddl(monkeypatch):
    class NoWrite:
        def execute(self,_):raise AssertionError("No creation DDL or table lock")
    monkeypatch.setattr(a.prior,"_phase",lambda *args,**kw:NoWrite())
    monkeypatch.setattr(a.reversal,"_full_visibility",lambda _:None)
    monkeypatch.setattr(a.reversal,"_catalog",lambda *args,**kw:None)
    monkeypatch.setattr(a.prior,"_rows",lambda _,q: [{"pg16":True}] if q==a.sel._PG else [{"version":a.PREVIOUS}])
    def held(*args,**kwargs):raise a.MigrationHold("shared definer boundary drift")
    monkeypatch.setattr(a.boundary_stage,"check_boundary",held)
    with pytest.raises(a.MigrationHold,match="shared definer boundary drift"):
        a.install(NoWrite(),object())
