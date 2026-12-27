"""Run dormant staged migration bodies against independently formed catalog fakes."""
import copy
import importlib.util
from pathlib import Path
from types import SimpleNamespace

import pytest
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.dialects import postgresql
from test_venture_staged_revisions import good_catalog

from app.services.blueprint import reversal_migration_stage as stage
from app.services.blueprint import venture_migration_stage as prior

B=Path(__file__).resolve().parents[2]
STAGED=B/"alembic/staged_ventures"
V6="0006_reversal_target_index"
V7="0007_reversal_owner_integrity"


def load(name):
    spec=importlib.util.spec_from_file_location("synthetic_"+name,STAGED/(name+".py"))
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def expected_constraints(installed):
    base=dict(table_namespace="public",table_name="transactions",validated=True,deferrable=False,
              deferred=False,local_constraint=True,inheritance_count=0,no_parent=True)
    legacy=dict(base,name="transactions_reverses_txn_id_fkey",kind="f",target_namespace="public",
                target_name="transactions",keys=["reverses_txn_id"],target_keys=["id"],
                match_type="s",update_action="a",delete_action="a",predicate=None,
                supporting_index="transactions_pkey",supporting_namespace="public")
    if not installed:return [legacy]
    return [
        legacy,
        dict(legacy,name="fk_tx_reversal_same_owner",keys=["founder_id","reverses_txn_id"],
             target_keys=["founder_id","id"],delete_action="r",supporting_index="uq_tx_attribution_founder_id_id"),
        dict(base,name="ck_tx_reversal_not_self",kind="c",target_namespace=None,target_name=None,
             keys=[],target_keys=[],match_type=None,update_action=None,delete_action=None,
             predicate="(reverses_txn_id IS DISTINCT FROM id)",supporting_index=None,supporting_namespace=None),
    ]


def expected_catalog(present):
    objects,columns,indexes,_=good_catalog()
    objects.extend(dict(namespace="public",name=n,kind=k,persistence="p") for k,names in [
        ("r",["venture_identities","venture_selection_history","venture_expense_links"]),
        ("i",["venture_identities_pkey","venture_selection_history_pkey","venture_expense_links_pkey",
             "uq_venture_selection_version"])
    ] for n in names)
    columns.extend(dict(table_name="transactions",column_name=c,type_name=t,not_null=n) for c,t,n in [
        ("amount","numeric(12,2)",True),("currency","character varying(3)",True),("order_id","uuid",False)
    ])
    indexes=[dict(x,predicate=None,nulls_not_distinct=False) for x in indexes]
    if present:
        objects.append(dict(namespace="public",name="uq_tx_reversal_founder_target",kind="i",persistence="p"))
        indexes.append(dict(name="uq_tx_reversal_founder_target",table_name="transactions",
            table_namespace="public",index_namespace="public",method="btree",keys=["founder_id","reverses_txn_id"],
            opclasses=["pg_catalog.uuid_ops","pg_catalog.uuid_ops"],options=[0,0],total_attributes=2,key_attributes=2,
            is_unique=True,is_primary=False,immediate=True,valid=True,ready=True,live=True,no_predicate=False,
            no_expressions=True,same_owner=True,matching_collations=True,constraint_name=None,constraint_type=None,
            constraint_validated=None,constraint_deferrable=None,constraint_deferred=None,
            predicate="(reverses_txn_id IS NOT NULL)",nulls_not_distinct=False))
    return [objects,columns,indexes]


class Fake:
    def __init__(self,target=V6,*,present=True):
        self.target=target;self.prev="0005_venture_scope_tables" if target==V6 else V6
        self.args=["venture_phase="+("reversal_target_index" if target==V6 else "reversal_owner_integrity")]
        self.ctx=SimpleNamespace(as_sql=False,dialect=postgresql.dialect(),
                                 impl=SimpleNamespace(transactional_ddl=True),get_current_heads=lambda:(self.prev,))
        self.catalog=expected_catalog(present)
        self.role=[dict(pg16=True,can_see_all_rows=True)]
        self.ledger=[dict(rls_enabled=True,rls_forced=True,app_append_only_nonbypass=True)]
        self.counts=[dict(duplicate_target_groups=0,missing_targets=0,cross_owner_targets=0,
                          self_targets=0,malformed_linked_rows=0)]
        self.constraints=expected_constraints(False)
        self.after_constraints=expected_constraints(True)
        self.version=[dict(version="0005_venture_scope_tables")]
        self.tx=True;self.row_security="on";self.allow_off=True;self.locked=False
        self.reads=[];self.ddl=[];self.mutations=[];self.after_lock=None;self.fail_at=None
        self.fail_read=False

    def get_context(self):return self.ctx
    def get_x_argument(self):return self.args
    def get_revision_argument(self):return self.target
    def get_bind(self):return self
    def in_transaction(self):return self.tx

    def execute(self,statement):
        s=str(statement)
        if s==stage._SET_ROW_SECURITY:
            self.mutations.append(s)
            if self.allow_off:self.row_security="off"
            return
        if s==stage._LOCK:
            assert self.tx and self.row_security=="off" and not self.ddl
            self.locked=True;self.mutations.append(s)
            if self.after_lock:self.after_lock(self)
            return
        rows_by_sql={stage._ROLE:self.role,stage._ROW_SECURITY:[dict(setting=self.row_security)],
                     stage._VERSION:self.version,stage._OBJECTS:self.catalog[0],stage._COLUMNS:self.catalog[1],
                     stage._INDEXES:self.catalog[2],stage._CONSTRAINTS:self.constraints if len(self.ddl)<4 else self.after_constraints,
                     stage._LEDGER:self.ledger,stage._COUNTS:self.counts}
        if s in rows_by_sql:
            if s==stage._COUNTS:
                assert self.locked and self.row_security=="off"
                if self.fail_read:raise RuntimeError("synthetic incomplete visibility")
            self.reads.append(s)
            return SimpleNamespace(mappings=lambda:SimpleNamespace(all=lambda:copy.deepcopy(rows_by_sql[s])))
        assert self.locked and self.tx and self.target==V7 and s.startswith("ALTER TABLE public.transactions ")
        self.ddl.append(s)
        if self.fail_at==len(self.ddl):raise RuntimeError("synthetic DDL failure")


def migrate(f):
    m=load(f.target);m.op=m.context=f;m.upgrade()


def test_inactive_chain_and_unchanged_active_head():
    assert set(ScriptDirectory(str(B/"alembic")).get_heads())=={"0006_written_quotes_and_barriers"}
    for target,prev in [(V6,"0005_venture_scope_tables"),(V7,V6)]:
        m=load(target)
        assert m.revision==target and m.down_revision==prev and m.branch_labels is m.depends_on is None
        assert not (B/"alembic/versions"/(target+".py")).exists()
        with pytest.raises(prior.MigrationHold):m.downgrade()


def test_external_preflight_counts_only_and_exact_manual_index_command():
    f=Fake(present=False)
    assert stage.preflight_external_index(f)==f.counts[0]
    assert f.mutations==[stage._SET_ROW_SECURITY,stage._LOCK] and not f.ddl
    expected=("CREATE UNIQUE INDEX CONCURRENTLY uq_tx_reversal_founder_target "
              "ON public.transactions (founder_id, reverses_txn_id) WHERE reverses_txn_id IS NOT NULL")
    assert stage.EXTERNAL_INDEX_SQL==expected
    assert not text(expected).compile(dialect=postgresql.dialect()).params
    assert "WHERE e.reverses_txn_id IS NOT NULL" in stage._COUNTS
    assert "GROUP BY founder_id, reverses_txn_id" in stage._COUNTS
    assert "WHERE txn_type =" not in stage._COUNTS
    assert "founder_id <> original_owner" in stage._COUNTS
    assert "id = reverses_txn_id" in stage._COUNTS
    assert "amount IS DISTINCT FROM original_amount" in stage._COUNTS
    assert "currency IS DISTINCT FROM original_currency" in stage._COUNTS
    assert "original_id IS NULL" in stage._COUNTS


def test_0006_only_verifies_and_0007_exact_additive_validated_constraints():
    f=Fake(V6);migrate(f)
    assert f.reads.count(stage._OBJECTS)==f.reads.count(stage._INDEXES)==2
    assert f.reads.count(stage._COUNTS)==1 and f.mutations==[stage._SET_ROW_SECURITY,stage._LOCK] and not f.ddl
    g=Fake(V7);migrate(g)
    assert g.ddl==[
      "ALTER TABLE public.transactions ADD CONSTRAINT fk_tx_reversal_same_owner FOREIGN KEY "
      "(founder_id, reverses_txn_id) REFERENCES public.transactions (founder_id, id) MATCH SIMPLE "
      "ON DELETE RESTRICT ON UPDATE NO ACTION NOT DEFERRABLE INITIALLY IMMEDIATE NOT VALID",
      "ALTER TABLE public.transactions ADD CONSTRAINT ck_tx_reversal_not_self CHECK "
      "(reverses_txn_id IS DISTINCT FROM id) NOT VALID",
      "ALTER TABLE public.transactions VALIDATE CONSTRAINT fk_tx_reversal_same_owner",
      "ALTER TABLE public.transactions VALIDATE CONSTRAINT ck_tx_reversal_not_self",
    ]
    assert g.reads.count(stage._COUNTS)==2 and g.reads.count(stage._CONSTRAINTS)==3
    assert all(not text(s).compile(dialect=postgresql.dialect()).params for s in g.ddl)
    assert not any(s.startswith(("UPDATE","DELETE","CREATE INDEX","DROP","GRANT","REVOKE","INSERT")) for s in g.ddl)


@pytest.mark.parametrize("target",[V6,V7])
@pytest.mark.parametrize("change",["offline","dialect","previous","phase","target","not_transactional","no_transaction","extra_phase"])
def test_exact_stage_gate_before_any_catalog(target,change):
    f=Fake(target)
    if change=="offline":f.ctx.as_sql=True
    if change=="dialect":f.ctx.dialect=SimpleNamespace(name="sqlite")
    if change=="previous":f.prev="0003_archetypes_and_udhaar"
    if change=="phase":f.args=["venture_phase=wrong"]
    if change=="target":
        m=load(target);m.op=m.context=f;f.target="head"
        with pytest.raises(prior.MigrationHold):m.upgrade()
        assert not f.reads and not f.mutations and not f.ddl
        return
    if change=="not_transactional":f.ctx.impl.transactional_ddl=False
    if change=="no_transaction":f.tx=False
    if change=="extra_phase":f.args.append("another=value")
    with pytest.raises(prior.MigrationHold):migrate(f)
    assert not f.reads and not f.mutations and not f.ddl


@pytest.mark.parametrize("bad",["wrong_major","no_full_visibility","cannot_disable_filtered_reads","wrong_app_privilege",
                                "rls_not_forced","shadow","wrong_columns","missing_old_fk","prior_fk_unvalidated",
                                "new_fk_exists","new_check_exists","missing_prior_index","prior_invalid"])
def test_closed_preconditions_hold_before_ddl(bad):
    f=Fake(V7)
    if bad=="wrong_major":f.role[0]["pg16"]=False
    if bad=="no_full_visibility":f.role[0]["can_see_all_rows"]=False
    if bad=="cannot_disable_filtered_reads":f.allow_off=False
    if bad=="wrong_app_privilege":f.ledger[0]["app_append_only_nonbypass"]=False
    if bad=="rls_not_forced":f.ledger[0]["rls_forced"]=False
    if bad=="shadow":f.catalog[0].append(dict(f.catalog[0][-1],namespace="shadow"))
    if bad=="wrong_columns":f.catalog[1][-3]["type_name"]="text"
    if bad=="missing_old_fk":f.constraints=[]
    if bad=="prior_fk_unvalidated":f.constraints[0]["validated"]=False
    if bad=="new_fk_exists":f.constraints.append(expected_constraints(True)[1])
    if bad=="new_check_exists":f.constraints.append(expected_constraints(True)[2])
    if bad=="missing_prior_index":f.catalog[2].pop(-2)
    if bad=="prior_invalid":f.catalog[2][-2]["valid"]=False
    with pytest.raises(prior.MigrationHold):migrate(f)
    assert not f.ddl and not f.locked
    if bad=="no_full_visibility":assert not f.mutations


@pytest.mark.parametrize("field,value",[
    ("keys",["reverses_txn_id","founder_id"]),("is_unique",False),("valid",False),("ready",False),
    ("live",False),("immediate",False),("no_predicate",True),("predicate",None),
    ("predicate","((reverses_txn_id IS NOT NULL) AND (txn_type = 'reversal'))"),
    ("no_expressions",False),("same_owner",False),("index_namespace","other"),("table_namespace","other"),
    ("method","hash"),("options",[0,1]),("opclasses",["pg_catalog.uuid_ops","pg_catalog.text_ops"]),
    ("total_attributes",3),("key_attributes",1),("matching_collations",False),("nulls_not_distinct",True),
    ("constraint_name","unexpected"),("is_primary",True)
])
def test_exact_partial_index_not_name_only(field,value):
    f=Fake(V6);f.catalog[2][-1][field]=value
    with pytest.raises(prior.MigrationHold,match="reversal_index_or_prerequisite_not_exact"):migrate(f)
    assert not f.ddl and not f.locked


@pytest.mark.parametrize("field",["duplicate_target_groups","missing_targets","cross_owner_targets",
                                  "self_targets","malformed_linked_rows"])
@pytest.mark.parametrize("target",[V6,V7])
def test_existing_link_anomalies_hold_without_repairs(field,target):
    f=Fake(target);f.counts[0][field]=2
    with pytest.raises(prior.MigrationHold,match="linked_edge_history_needs_review") as exc:migrate(f)
    assert field in str(exc.value) and f.locked and not f.ddl


@pytest.mark.parametrize("change",["already_exists","wrong_head","duplicate","malformed_count"])
def test_external_index_preflight_holds_before_manual_execution(change):
    f=Fake(present=change=="already_exists")
    if change=="wrong_head":f.version=[dict(version="0003_archetypes_and_udhaar")]
    if change=="duplicate":f.counts[0]["duplicate_target_groups"]=1
    if change=="malformed_count":f.counts[0]["missing_targets"]=True
    with pytest.raises(prior.MigrationHold):stage.preflight_external_index(f)
    assert not f.ddl


def test_recheck_and_incomplete_visibility_hold_before_ddl():
    f=Fake(V7);f.after_lock=lambda f:f.catalog[2][-1].update(ready=False)
    with pytest.raises(prior.MigrationHold):migrate(f)
    assert f.locked and not f.ddl
    g=Fake(V7);g.after_lock=lambda f:f.counts[0].update(duplicate_target_groups=1)
    with pytest.raises(prior.MigrationHold):migrate(g)
    assert not g.ddl
    h=Fake(V7);h.fail_read=True
    with pytest.raises(RuntimeError,match="incomplete visibility"):migrate(h)
    assert not h.ddl


@pytest.mark.parametrize("variant",["not_validated","target_wrong","wrong_delete","wrong_check","missing","extra","wrong_index"])
def test_postcondition_drift_raises_for_outer_transaction_rollback(variant):
    f=Fake(V7)
    if variant=="not_validated":f.after_constraints[1]["validated"]=False
    if variant=="target_wrong":f.after_constraints[1]["target_keys"]=["id","founder_id"]
    if variant=="wrong_delete":f.after_constraints[1]["delete_action"]="c"
    if variant=="wrong_check":f.after_constraints[2]["predicate"]="true"
    if variant=="missing":f.after_constraints.pop()
    if variant=="extra":f.after_constraints.append(f.after_constraints[-1])
    if variant=="wrong_index":f.after_constraints[1]["supporting_index"]="transactions_pkey"
    with pytest.raises(prior.MigrationHold,match="reversal_constraint_not_exact"):migrate(f)
    assert len(f.ddl)==4


@pytest.mark.parametrize("step",[1,2,3,4])
def test_ddl_error_propagates_no_silent_repair(step):
    f=Fake(V7);f.fail_at=step
    with pytest.raises(RuntimeError,match="synthetic DDL failure"):migrate(f)
    assert len(f.ddl)==step
