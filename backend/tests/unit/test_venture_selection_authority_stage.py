"""Source/catalog fakes only: never execute staged DDL or connect a DB."""
import copy
import importlib.util
from pathlib import Path
from types import SimpleNamespace

import pytest
from alembic.script import ScriptDirectory
from sqlalchemy.dialects import postgresql

from app.services.blueprint import venture_selection_authority_stage as st

BASE=Path(__file__).resolve().parents[2]
ROLES=(st.READER,st.SELECTOR)


class Catalog:
    def __init__(self):
        self.context=SimpleNamespace(as_sql=False,dialect=postgresql.dialect(),impl=SimpleNamespace(transactional_ddl=True),
            get_current_heads=lambda:(st.PREVIOUS,))
        self.args=["venture_phase=selection_authority"]
        self.target=st.REVISION
        self.tx=True
        self.ddl=[]
        self.locked=False
        self.pre={}
        self.post={}
        self.pre[st._PG]=[{"pg16":True}]
        self.pre[st._VERSION]=[{"version":st.PREVIOUS}]
        self.pre[st._TABLES]=[dict(name=t,kind="r",persistence="p",rls=True,forced=True,
            trusted_owner=True,app_isolated=True) for t in st.TABLES]
        self.pre[st._COLUMNS]=st.expected_columns()
        self.pre[st._CONSTRAINTS]=st.expected_constraints()
        self.pre[st._POLICIES]=st.expected_policies(False)
        for key in (st._ACL, st._ROLES,st._EFFECTIVE,st._GUARD):self.pre[key]=[]
        self.post=copy.deepcopy(self.pre)
        self.post[st._POLICIES]=st.expected_policies(True)
        self.post[st._ACL]=st.expected_acl(True)
        self.post[st._ROLES]=[dict(name=r,login=False,inherit=False,superuser=False,createdb=False,createrole=False,
            replication=False,bypass=False,no_memberships=True) for r in ROLES]
        self.post[st._EFFECTIVE]=[dict(name=r,no_create=True,no_financial_or_identity_root_access=True) for r in ROLES]
        self.post[st._GUARD]=[dict(function_name=st.FUNCTION,definer=False,source=st._FUNCTION_BODY,nargs=0,
            settings=["search_path=pg_catalog, public, pg_temp"],owner_only_execute=True,
            trigger_name=st.TRIGGER,enabled="O",trigger_type=7,table_name=st.TABLES[1])]
        self.lock_drift=False

    def get_context(self):return self.context
    def get_x_argument(self):return self.args
    def get_revision_argument(self):return self.target
    def get_bind(self):return self
    def in_transaction(self):return self.tx
    def execute(self,statement):
        sql=str(statement)
        if sql==st._LOCK:
            self.locked=True
            if self.lock_drift: self.pre[st._ACL]=[{"unexpected":"column grant"}]
            return
        if sql in self.pre:
            rows=copy.deepcopy((self.post if self.ddl else self.pre)[sql])
            return SimpleNamespace(mappings=lambda: SimpleNamespace(all=lambda:rows))
        assert self.locked and sql in st.statements()
        self.ddl.append(sql)


def test_only_inactive_source_gate_and_exact_role_separation():
    assert set(ScriptDirectory(str(BASE/"alembic")).get_heads())=={"0006_written_quotes_and_barriers"}
    path=BASE/"alembic/staged_ventures/0008_venture_selection_authority.py"
    spec=importlib.util.spec_from_file_location("synthetic_0008",path)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    assert mod.revision==st.REVISION and mod.down_revision==st.PREVIOUS
    assert len(mod.revision)<=32 and not (BASE/"alembic/versions"/path.name).exists()
    c=Catalog();mod.op=mod.context=c;mod.upgrade()
    assert c.ddl==list(st.statements()) and c.locked
    roles=[x for x in c.ddl if x.startswith("CREATE ROLE")]
    assert len(roles)==2 and all(all(flag in x for flag in ("NOLOGIN","NOINHERIT","NOSUPERUSER","NOCREATEROLE","NOBYPASSRLS","NOCREATEDB","NOREPLICATION")) for x in roles)
    grants=[x for x in c.ddl if x.startswith("GRANT")]
    assert all("sahayak_app" not in x and " TO PUBLIC" not in x and "transactions" not in x and
               "audit_events" not in x and "venture_expense_links" not in x for x in grants)
    assert [s for s in grants if s.startswith("GRANT UPDATE")] == [
        "GRANT UPDATE (venture_id) ON public.venture_identities TO sahayak_venture_selector",
        "GRANT UPDATE (selection_id) ON public.venture_selection_history TO sahayak_venture_selector"]
    assert len([s for s in grants if s.startswith("GRANT INSERT")])==1
    policies=[x for x in c.ddl if x.startswith("CREATE POLICY")]
    assert len(policies)==5
    assert all("app.current_founder_id" in x for x in policies)
    assert len([x for x in policies if "FOR UPDATE TO" in x and "WITH CHECK (false)" in x and "app.current_venture_id" in x])==2
    assert all("app.current_venture_id" not in x for x in policies if "FOR SELECT TO" in x)
    append=next(x for x in policies if "FOR INSERT TO" in x)
    assert "CASE selection_version WHEN 1 THEN 'active' WHEN 2 THEN 'revoked'" in append
    assert "app.current_venture_id" in append and "root_version = 1" in append
    function=next(x for x in c.ddl if x.startswith("CREATE FUNCTION"))
    assert "SECURITY INVOKER" in function and "SECURITY DEFINER" not in function
    assert "oldest.expires_at = NEW.expires_at" in function and "oldest.founder_id = NEW.founder_id" in function
    assert "clock_timestamp()" in function and "interval '15 minutes'" in function
    assert any(x.startswith("REVOKE ALL ON FUNCTION") and x.endswith("FROM PUBLIC") for x in c.ddl)
    with pytest.raises(st.MigrationHold):mod.downgrade()


@pytest.mark.parametrize("why",["wrong_phase","wrong_head","wrong_target","wrong_pg","no_tx","offline"])
def test_hold_before_ddl_on_wrong_operator_phase(why):
    c=Catalog()
    if why=="wrong_phase":c.args=[]
    if why=="wrong_head":c.context.get_current_heads=lambda:("0003_archetypes_and_udhaar",)
    if why=="wrong_target":c.target="head"
    if why=="wrong_pg":c.pre[st._PG]=[{"pg16":False}]
    if why=="no_tx":c.tx=False
    if why=="offline":c.context.as_sql=True
    with pytest.raises(st.MigrationHold):st.install(c,c)
    assert not c.ddl


@pytest.mark.parametrize("why",["public_grant","column_grant","role_collision","policy_drift","rls_drift","guard_collision","column_drift","constraint_drift","owner_drift","app_owner_or_effective_grant","after_lock"])
def test_preexisting_authority_and_drift_never_repaired(why):
    c=Catalog()
    if why in ("public_grant","column_grant"):
        c.pre[st._ACL]=[{"grantee":"public" if why=="public_grant" else "sahayak_app"}]
    if why=="role_collision":c.pre[st._ROLES]=[{"name":st.READER}]
    if why=="policy_drift":c.pre[st._POLICIES][0]["using_expr"]="true"
    if why=="rls_drift":c.pre[st._TABLES][0]["forced"]=False
    if why=="guard_collision":c.pre[st._GUARD]=[{"function_name":st.FUNCTION}]
    if why=="column_drift":c.pre[st._COLUMNS][0]["not_null"]=False
    if why=="constraint_drift":c.pre[st._CONSTRAINTS][0]["validated"]=False
    if why=="owner_drift":c.pre[st._TABLES][0]["trusted_owner"]=False
    if why=="app_owner_or_effective_grant":c.pre[st._TABLES][0]["app_isolated"]=False
    if why=="after_lock":c.lock_drift=True
    with pytest.raises(st.MigrationHold):st.install(c,c)
    assert not c.ddl


@pytest.mark.parametrize("field,key",[(st._ROLES,"bypass"),(st._ROLES,"no_memberships"),
    (st._EFFECTIVE,"no_create"),(st._EFFECTIVE,"no_financial_or_identity_root_access"),
    (st._ACL,"grantable"),(st._GUARD,"definer"),(st._POLICIES,"permissive"),
    (st._TABLES,"trusted_owner"),(st._TABLES,"app_isolated")])
def test_postcondition_failure_holds_transaction_no_auto_repair(field,key):
    c=Catalog();c.post[field][0][key]=not c.post[field][0][key]
    with pytest.raises(st.MigrationHold):st.install(c,c)
    assert c.ddl==list(st.statements())  # caller's transactional DDL must roll back

