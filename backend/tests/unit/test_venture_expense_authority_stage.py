"""Catalog/DDL source fakes only. No actual migration/index/role/DB."""
import copy
import importlib.util
from pathlib import Path
from types import SimpleNamespace

import pytest
from alembic.script import ScriptDirectory
from sqlalchemy.dialects import postgresql

from app.services.blueprint import reversal_migration_stage as rev
from app.services.blueprint import venture_expense_authority_stage as st
from app.services.blueprint import venture_selection_authority_stage as sel

BASE=Path(__file__).resolve().parents[2]


def side_tables():
    return [dict(name=t,kind="r",persistence="p",rls=True,forced=True,
        trusted_owner=True,app_isolated=True) for t in sel.TABLES]


class Catalogue:
    def __init__(self):
        self.ctx=SimpleNamespace(as_sql=False,dialect=postgresql.dialect(),
            impl=SimpleNamespace(transactional_ddl=True),get_current_heads=lambda:(st.PREVIOUS,))
        self.target=st.REVISION;self.args=["venture_phase=expense_authority"];self.tx=True
        self.ddl=[];self.locked=False;self.drift=False;self.full_visibility=False
        self.before={
            rev._ROLE:[{"pg16":True,"can_see_all_rows":True}],
            rev._ROW_SECURITY:[{"setting":"off"}],
            st._VERSION:[{"version":st.PREVIOUS}],
            rev._OBJECTS:rev._objects(has_index=True),
            rev._COLUMNS:[dict(table_name=t,column_name=c,type_name=typ,not_null=nn) for t,c,typ,nn in rev._COLUMN_ROWS],
            rev._INDEXES:rev._indexes(has_index=True),rev._CONSTRAINTS:rev._constraints(installed=True),
            rev._LEDGER:[dict(rls_enabled=True,rls_forced=True,app_append_only_nonbypass=True)],
            rev._COUNTS:[{k:0 for k in rev._COUNT_FIELDS}],
            sel._TABLES:side_tables(),sel._COLUMNS:sel.expected_columns(),sel._CONSTRAINTS:sel.expected_constraints(),
            sel._POLICIES:sel.expected_policies(True),sel._ACL:sel.expected_acl(True),
            sel._ROLES:[dict(name=r,login=False,inherit=False,superuser=False,createdb=False,createrole=False,
                replication=False,bypass=False,no_memberships=True) for r in (sel.READER,sel.SELECTOR)],
            sel._EFFECTIVE:[dict(name=r,no_create=True,no_financial_or_identity_root_access=True) for r in (sel.READER,sel.SELECTOR)],
            sel._GUARD:[dict(function_name=sel.FUNCTION,definer=False,source=sel._FUNCTION_BODY,nargs=0,
                settings=["search_path=pg_catalog, public, pg_temp"],owner_only_execute=True,
                trigger_name=sel.TRIGGER,enabled="O",trigger_type=7,table_name=sel.TABLES[1])],
            st._BASE_RLS:[dict(name=t,rls=True,forced=True,trusted_owner=True,app_unchanged_authority=True) for t in st.BASE],
            st._BASE_COLS:st._expected_columns(),
            st._POLICIES:st._policies_expected(False),st._ACL:sel.expected_acl(True)+[
                dict(table_name="transactions",column_name="",grantee="sahayak_app",privilege="SELECT",grantable=False),
                dict(table_name="transactions",column_name="",grantee="sahayak_app",privilege="INSERT",grantable=False)],
            st._ROLE:[],st._FORBIDDEN:[],st._INDEXES:st._expected_indexes(),
            st._IMMUTABLE:[{"immutable":True}],
            st._COLLISION:[{"reserved_tx":0,"reserved_audit":0,"preexisting_links":0}],
            st._FUNCS:[],st._TRIGGERS:[],
        }
        self.after=copy.deepcopy(self.before)
        self.after[sel._CONSTRAINTS] += [dict(table_name=st.SIDE[2],name="venture_expense_complete_link_v1",kind="t",
            validated=True,deferrable=True,deferred=True,is_local=True,inhcount=0,not_child=True,
            columns=[],ref_schema=None,ref_table=None,ref_columns=[],on_delete=None,on_update=None,
            match_type=None,check_expr=None,exact_backing=None)]
        self.after[st._POLICIES]=st._policies_expected(True)
        self.after[st._ACL]+=st._new_acl()
        self.after[st._ROLE]=[dict(name=st.WRITER,login=False,inherit=False,superuser=False,bypass=False,
            createdb=False,createrole=False,replication=False,no_memberships=True,no_create=True)]
        self.after[st._FORBIDDEN]=[dict(name=st.WRITER,no_other_tables=True,no_other_actions=True)]
        self.after[st._FUNCS]=[dict(name=n,source=body,definer=False,nargs=2 if a else 0,
            settings=["search_path=pg_catalog, public, pg_temp"],language=lang,returns=ret,trusted_owner=True,
            grantees=[st.WRITER] if allowed else [],no_broad_execute=True)
            for n,(a,ret,lang,body,allowed) in st.FUNCTIONS.items()]
        self.after[st._TRIGGERS]=[dict(name=n,table_name=t,function_name=fn,table_schema="public",function_schema="public",
            enabled="O",trigger_type=5 if deferred else 7,deferrable=deferred,initially_deferred=deferred,
            definition="CREATE TRIGGER "+n+(" WHEN ("+cond+")" if cond else "")+" EXECUTE FUNCTION public."+fn+"()")
            for n,t,fn,deferred,cond in st.TRIGGERS]

    def get_context(self):return self.ctx
    def get_x_argument(self):return self.args
    def get_revision_argument(self):return self.target
    def get_bind(self):return self
    def in_transaction(self):return self.tx
    def execute(self,query):
        sql=str(query)
        if sql==rev._SET_ROW_SECURITY:
            self.full_visibility=True;return
        if sql==st._LOCK:
            assert self.full_visibility and not self.ddl
            self.locked=True
            if self.drift:self.before[st._COLLISION][0]["reserved_tx"]=1
            return
        if sql in self.before:
            rows=copy.deepcopy((self.after if self.ddl else self.before)[sql])
            return SimpleNamespace(mappings=lambda:SimpleNamespace(all=lambda:rows))
        assert self.locked and sql in st.statements()
        self.ddl.append(sql)


def test_staged_graph_role_and_reserved_mutual_invariant():
    assert ScriptDirectory(str(BASE/"alembic")).get_heads()==["0006_written_quotes_and_barriers"]
    p=BASE/"alembic/staged_ventures/0009_venture_expense_authority.py"
    spec=importlib.util.spec_from_file_location("staged_expense_source_only",p)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    assert mod.revision==st.REVISION and mod.down_revision==sel.REVISION and len(mod.revision)<=32
    assert not (BASE/"alembic/versions"/p.name).exists()
    c=Catalogue();mod.op=mod.context=c;mod.upgrade()
    assert c.ddl==list(st.statements())
    assert c.locked and c.full_visibility
    assert len(st.EXTERNAL_INDEX_SQL)==2 and all(x.startswith("CREATE UNIQUE INDEX CONCURRENTLY") for x in st.EXTERNAL_INDEX_SQL)
    assert all(not x.startswith("CREATE INDEX") and not x.startswith("CREATE UNIQUE INDEX") for x in c.ddl)
    assert "WHERE event_type = 'venture_expense_linked_v1'" in st.EXTERNAL_INDEX_SQL[0]
    assert "starts_with(operation_id, 'vexp1_')" in st.EXTERNAL_INDEX_SQL[1]
    grants=[x for x in c.ddl if x.startswith("GRANT")]
    assert all("sahayak_app" not in x and " TO PUBLIC" not in x and "sahayak_venture_reader" not in x and
        "sahayak_venture_selector" not in x for x in grants)
    assert [x for x in grants if x.startswith("GRANT UPDATE")]==[
        "GRANT UPDATE (venture_id) ON public.venture_identities TO sahayak_venture_expense_writer",
        "GRANT UPDATE (selection_id) ON public.venture_selection_history TO sahayak_venture_expense_writer"]
    assert all("INSERT" not in x for x in grants if "venture_identities" in x or "venture_selection_history" in x)
    assert all("DELETE" not in x and "TRUNCATE" not in x for x in grants)
    assert "AS RESTRICTIVE FOR INSERT" in next(x for x in c.ddl if "transactions_expense_append_v1" in x)
    assert "AS RESTRICTIVE FOR SELECT" in next(x for x in c.ddl if "founder_context_expense_cap_read_v1" in x)
    assert "fact_key='capital_firewall'" in next(x for x in c.ddl if "founder_context_expense_cap_read_v1" in x)
    funcs=[x for x in c.ddl if x.startswith("CREATE FUNCTION")]
    assert all("SECURITY INVOKER" in x and "SECURITY DEFINER" not in x for x in funcs)
    assert len([x for x in c.ddl if "CREATE CONSTRAINT TRIGGER" in x and "DEFERRABLE INITIALLY DEFERRED" in x])==3
    assert "clock_timestamp()" in st._SCOPE_BODY and "read committed" in st._SCOPE_BODY
    assert "selection_version=1" in st._LINK_BODY
    assert "venture_expense_links" in st._ASSERT_BODY and "compiler_action_committed" in st._ASSERT_BODY
    assert "venture_expense_linked_v1" in st._ASSERT_BODY and "reverses_txn_id=receipt_id" in st._ASSERT_BODY
    assert "starts_with(NEW.operation_id,'vexp1_')" in st._TX_BODY
    assert "starts_with(NEW.operation_id,'vexp1_')" in st._AUDIT_BODY
    with pytest.raises(st.MigrationHold):mod.downgrade()


@pytest.mark.parametrize("why",["index_missing","index_invalid","wrong_predicate","wrong_key","mutable_prefix",
    "legacy_tx_collision","legacy_marker","legacy_link","role_collision","old_acl","wrong_owner","wrong_phase","wrong_head",
    "guard_collision","lock_drift"])
def test_authority_preflight_fail_closed_before_ddl(why):
    c=Catalogue()
    if why=="index_missing":c.before[st._INDEXES]=[]
    elif why=="index_invalid":c.before[st._INDEXES][0]["valid"]=False
    elif why=="wrong_predicate":c.before[st._INDEXES][0]["predicate"]="true"
    elif why=="wrong_key":c.before[st._INDEXES][0]["keys"]=["founder_id","operation_id"]
    elif why=="mutable_prefix":c.before[st._IMMUTABLE]=[dict(immutable=False)]
    elif why=="legacy_tx_collision":c.before[st._COLLISION][0]["reserved_tx"]=1
    elif why=="legacy_marker":c.before[st._COLLISION][0]["reserved_audit"]=1
    elif why=="legacy_link":c.before[st._COLLISION][0]["preexisting_links"]=1
    elif why=="role_collision":c.before[st._ROLE]=[dict(name=st.WRITER)]
    elif why=="old_acl":c.before[sel._ACL]=[]
    elif why=="wrong_owner":c.before[st._BASE_RLS][0]["trusted_owner"]=False
    elif why=="wrong_phase":c.args=[]
    elif why=="wrong_head":c.ctx.get_current_heads=lambda:("0003_archetypes_and_udhaar",)
    elif why=="guard_collision":c.before[st._TRIGGERS]=[dict(name="collision",definition="")]
    elif why=="lock_drift":c.drift=True
    with pytest.raises(st.MigrationHold):st.install(c,c)
    assert not c.ddl


@pytest.mark.parametrize("field,key",[(st._ROLE,"no_memberships"),(st._POLICIES,"permissive"),
    (st._INDEXES,"immediate"),(st._FUNCS,"definer"),(st._TRIGGERS,"deferrable"),
    (st._FORBIDDEN,"no_other_actions"),(st._BASE_RLS,"app_unchanged_authority")])
def test_postcondition_drift_requires_transaction_rollback_no_repair(field,key):
    c=Catalogue();c.after[field][0][key]=not c.after[field][0][key]
    with pytest.raises(st.MigrationHold):st.install(c,c)
    assert c.ddl==list(st.statements())


def test_numeric_deparser_cast_only_exact_zero_equivalent():
    c=Catalogue()
    policy=next(x for x in c.after[st._POLICIES] if x["name"]=="transactions_expense_append_v1")
    policy["check_expr"]=policy["check_expr"].replace("amount>0","amount>0::numeric")
    st.install(c,c)
    c=Catalogue()
    policy=next(x for x in c.after[st._POLICIES] if x["name"]=="transactions_expense_append_v1")
    policy["check_expr"]=policy["check_expr"].replace("amount>0","amount>1::numeric")
    with pytest.raises(st.MigrationHold):st.install(c,c)
