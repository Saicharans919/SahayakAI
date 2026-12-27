"""Load the *inactive* revision modules and execute only against synthetic catalog/DDL fakes."""
import copy
import importlib.util
from pathlib import Path
from types import SimpleNamespace

import pytest
from alembic.script import ScriptDirectory
from sqlalchemy.dialects import postgresql

from app.services.blueprint import venture_migration_preflight as preflight
from app.services.blueprint import venture_migration_stage as stage
from app.services.blueprint import venture_storage_preview as storage

B = Path(__file__).resolve().parents[2]
STAGED = B / "alembic/staged_ventures"


def load(revision):
    spec = importlib.util.spec_from_file_location("synthetic_" + revision, STAGED / (revision + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def good_catalog():
    # Independent expected names and key order; no application rows.
    objects = [{"namespace":"public", "name":n,"kind":kind,"persistence":"p"} for kind,names in (
        ("r",("founders","transactions","audit_events")),
        ("i",("founders_pkey","transactions_pkey","uq_transactions_founder_operation","uq_tx_attribution_founder_id_id")),
    ) for n in names]
    columns = [dict(table_name=t,column_name=c,type_name=typ,not_null=nullable)
               for t,c,typ,nullable in stage._COLUMN_ROWS]
    def index(name,table,keys,classes,primary=False,constraint=None):
        return dict(name=name,table_name=table,table_namespace="public",index_namespace="public",method="btree",
                    keys=list(keys),opclasses=["pg_catalog."+x for x in classes],options=[0]*len(keys),
                    total_attributes=len(keys),key_attributes=len(keys),is_unique=True,is_primary=primary,
                    immediate=True,valid=True,ready=True,live=True,no_predicate=True,no_expressions=True,
                    same_owner=True,matching_collations=True,constraint_name=name if constraint else None,
                    constraint_type=constraint,constraint_validated=True if constraint else None,
                    constraint_deferrable=False if constraint else None,constraint_deferred=False if constraint else None)
    indexes=[
        index("founders_pkey","founders",["id"],["uuid_ops"],True,"p"),
        index("transactions_pkey","transactions",["id"],["uuid_ops"],True,"p"),
        index("uq_transactions_founder_operation","transactions",["founder_id","operation_id"],["uuid_ops","text_ops"],constraint="u"),
        index("uq_tx_attribution_founder_id_id","transactions",["founder_id","id"],["uuid_ops","uuid_ops"]),
    ]
    post=[dict(name=n,rls_enabled=True,rls_forced=True,policy_count=1,selected_read_only=True,
               no_nonowner_grants=True) for n in ("venture_identities","venture_selection_history","venture_expense_links")]
    return [objects,columns,indexes,post]


class Fake:
    def __init__(self,target):
        self.target=target
        self.prev=stage.BASE if target==stage.INDEX else stage.INDEX
        self.args=["venture_phase=owner_tx_index" if target==stage.INDEX else "venture_phase=scope_tables"]
        self.context=SimpleNamespace(as_sql=False,dialect=postgresql.dialect(),
                                     impl=SimpleNamespace(transactional_ddl=True),
                                     get_current_heads=lambda:(self.prev,))
        self.catalog=good_catalog()
        self.locked=False
        self.reads=[]
        self.ddl=[]
        self.tx=True
        self.fail=None
        self.change_after_lock=False

    def get_x_argument(self):return self.args
    def get_revision_argument(self):return self.target
    def get_context(self):return self.context
    def get_bind(self):return self
    def in_transaction(self):return self.tx

    def execute(self, statement):
        # Only used by guard or emitted Alembic DDL. No live engine or SQL invocation.
        s=str(statement)
        if s.startswith("LOCK TABLE"):
            assert self.target==stage.TABLES and not self.ddl
            self.locked=True
            if self.change_after_lock:self.catalog[2][-1]["valid"]=False
            return None
        for i,key in enumerate((stage._OBJECTS,stage._COLUMNS,stage._INDEXES,stage._POST)):
            if s==key:
                self.reads.append(i)
                rows=copy.deepcopy(self.catalog[i])
                return SimpleNamespace(mappings=lambda rows=rows:SimpleNamespace(all=lambda rows=rows:rows))
        assert self.locked
        self.ddl.append(s)
        if self.fail==len(self.ddl):raise RuntimeError("synthetic DDL failure")


def upgrade(target,fake):
    mod=load(target)
    mod.op=mod.context=fake
    mod.upgrade()


def test_active_revisions_still_0003_and_dormant_chain_metadata_exact():
    assert set(ScriptDirectory(str(B / "alembic")).get_heads()) == {"0006_written_quotes_and_barriers"}
    for target,previous in ((stage.INDEX,stage.BASE),(stage.TABLES,stage.INDEX)):
        module=load(target)
        assert module.revision == target and module.down_revision == previous
        assert module.branch_labels is module.depends_on is None
        assert not (B / "alembic/versions" / (target+".py")).exists()


def test_0004_only_reads_catalog_preserves_index_and_never_executes_ddl():
    f=Fake(stage.INDEX);upgrade(stage.INDEX,f)
    assert f.reads==[0,1,2] and not f.ddl and not f.locked


def test_0005_exact_reviewed_additive_ddl_and_policy_order():
    f=Fake(stage.TABLES);upgrade(stage.TABLES,f)
    assert f.reads==[0,1,2,0,1,2,3] and f.locked
    assert len(f.ddl)==12 and len(set(f.ddl))==12
    assert preflight.intent_digests()==stage.PINNED_DDL
    expected=storage.ddl_intent()
    normalized=[s.replace("public.","").replace("pg_catalog.current_setting","current_setting") for s in f.ddl]
    assert normalized==list(expected.proposed_tables + expected.read_policies)
    assert all(s.startswith("CREATE TABLE public.venture_") for s in f.ddl[:3])
    for table in ("founders","transactions","venture_identities","venture_selection_history"):
        assert any("REFERENCES public."+table in s for s in f.ddl[:3])
    assert all(s.startswith(("CREATE TABLE","ALTER TABLE","CREATE POLICY")) for s in f.ddl)
    assert sum("FORCE ROW LEVEL SECURITY" in s for s in f.ddl)==3
    policy=[s for s in f.ddl if s.startswith("CREATE POLICY")]
    assert len(policy)==3 and all("FOR SELECT" in s and " AND " in s and "app.current_founder_id" in s
                                  and "app.current_venture_id" in s for s in policy)
    assert all("GRANT" not in s and "INSERT" not in s and "DROP" not in s for s in f.ddl)
    # Compile emitted SQL under PostgreSQL dialect only.
    from sqlalchemy import text
    for s in f.ddl:
        assert not text(s).compile(dialect=postgresql.dialect()).params


@pytest.mark.parametrize("target",[stage.INDEX,stage.TABLES])
@pytest.mark.parametrize("change",["offline","wrong_dialect","wrong_prev","wrong_phase","wrong_target","extra_phase","not_transactional","no_tx"])
def test_gate_fails_before_any_catalog_or_ddl(target,change):
    f=Fake(target)
    if change=="offline":f.context.as_sql=True
    if change=="wrong_dialect":f.context.dialect=SimpleNamespace(name="sqlite")
    if change=="wrong_prev":f.prev="0002_public_storefront_fn"
    if change=="wrong_phase":f.args=["venture_phase=other"]
    if change=="wrong_target":f.target="head"
    if change=="extra_phase":f.args+=["venture_phase=other"]
    if change=="not_transactional":f.context.impl.transactional_ddl=False
    if change=="no_tx":f.tx=False
    with pytest.raises(stage.MigrationHold):upgrade(target,f)
    assert not f.reads and not f.ddl and not f.locked


@pytest.mark.parametrize("target",[stage.INDEX,stage.TABLES])
@pytest.mark.parametrize("field,value",[
    ("valid",False),("ready",False),("is_unique",False),("live",False),("no_predicate",False),
    ("no_expressions",False),("same_owner",False),("immediate",False),("is_primary",True),
    ("keys",["id","founder_id"]),("total_attributes",3),("key_attributes",1),
    ("table_namespace","other"),("index_namespace","other"),("table_name","audit_events"),
    ("method","hash"),("opclasses",["pg_catalog.text_ops","pg_catalog.uuid_ops"]),
    ("options",[1,0]),("matching_collations",False),("constraint_name","unexpected"),
])
def test_prerequisite_index_shape_not_just_name(target,field,value):
    f=Fake(target);f.catalog[2][-1][field]=value
    with pytest.raises(stage.MigrationHold,match="index_or_constraint_not_exact"):upgrade(target,f)
    assert not f.ddl and not f.locked


@pytest.mark.parametrize("variant",["missing","shadow","sidecar","base_pk","owner_op","column","duplicated_row","inexact_bool"])
def test_base_and_absence_complete(variant):
    f=Fake(stage.TABLES)
    if variant=="missing":f.catalog[0].pop()
    if variant=="shadow":f.catalog[0].append(dict(f.catalog[0][0],namespace="shadow"))
    if variant=="sidecar":f.catalog[0].append(dict(namespace="public",name="venture_expense_links",kind="r",persistence="p"))
    if variant=="base_pk":f.catalog[2][1]["constraint_type"]="u"
    if variant=="owner_op":f.catalog[2][2]["keys"]=["operation_id"]
    if variant=="column":f.catalog[1][0]["type_name"]="text"
    if variant=="duplicated_row":f.catalog[2].append(f.catalog[2][-1])
    if variant=="inexact_bool":f.catalog[2][-1]["valid"]=1
    with pytest.raises(stage.MigrationHold):upgrade(stage.TABLES,f)
    assert not f.ddl and not f.locked


def test_recheck_after_lock_holds_without_writes():
    f=Fake(stage.TABLES);f.change_after_lock=True
    with pytest.raises(stage.MigrationHold):upgrade(stage.TABLES,f)
    assert f.locked and not f.ddl


@pytest.mark.parametrize("field,value",[("rls_enabled",False),("rls_forced",False),
    ("policy_count",2),("selected_read_only",False),("no_nonowner_grants",False)])
def test_rls_default_privilege_hold_propagates(field,value):
    f=Fake(stage.TABLES);f.catalog[3][-1][field]=value
    with pytest.raises(stage.MigrationHold,match="rls_policy_or_default_acl_drift"):upgrade(stage.TABLES,f)
    # Source-only: error reaches caller; real Alembic transactional rollback remains unverified.
    assert len(f.ddl)==12


@pytest.mark.parametrize("fail",[1,4,12])
def test_exception_propagates_without_retry_or_later_statements(fail):
    f=Fake(stage.TABLES);f.fail=fail
    with pytest.raises(RuntimeError,match="synthetic DDL failure"):upgrade(stage.TABLES,f)
    assert len(f.ddl)==fail and 3 not in f.reads


@pytest.mark.parametrize("target",[stage.INDEX,stage.TABLES])
def test_downgrade_never_discards_data(target):
    f=Fake(target);module=load(target);module.op=module.context=f
    with pytest.raises(stage.MigrationHold,match="retain_venture_history"):module.downgrade()
    assert not f.ddl and not f.reads


def test_design_digest_changed_holds_before_query(monkeypatch):
    f=Fake(stage.TABLES);monkeypatch.setattr(preflight,"intent_digests",lambda:("a","b","c"))
    with pytest.raises(stage.MigrationHold,match="reviewed_ddl_changed"):upgrade(stage.TABLES,f)
    assert not f.ddl and not f.reads
