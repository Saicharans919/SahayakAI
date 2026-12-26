"""No DB/driver/engine. Check compiled PostgreSQL shape and interpret its bounded SELECT AST on fixtures."""
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from sqlalchemy.dialects import postgresql as pg
from sqlalchemy.sql import operators as op
from sqlalchemy.sql.elements import (
    BinaryExpression,
    BindParameter,
    BooleanClauseList,
    Case,
    Cast,
    ColumnClause,
    Grouping,
    Label,
    Null,
)
from sqlalchemy.sql.functions import FunctionElement
from sqlalchemy.sql.selectable import Join, ScalarSelect

from app.services.blueprint import venture_storage_preview as s


def uid(n):
    return UUID(int=n)


O, OTHER, V, V2, SEL, ALT, EXP, REV = map(uid,range(1,9))
NOW = datetime(2031,1,9,tzinfo=UTC)
SINCE = NOW-timedelta(days=1)
UNTIL = NOW+timedelta(days=1)
ARGS=dict(owner=O,venture=V,selection=SEL,revision=1,receipt=EXP,server_time=NOW)


def sample():
    selection=dict(founder_id=O,venture_id=V,selection_id=SEL,selection_version=1,root_version=1,
                   scope_state="active",issued_at=SINCE,expires_at=UNTIL)
    return {"venture_identities":[dict(founder_id=O,venture_id=V)],
            "transactions":[dict(id=EXP,founder_id=O,operation_id="same-op",txn_type="expense",
                                 committed_status="committed",reverses_txn_id=None)],
            "venture_selection_history":[selection],
            "venture_expense_links":[dict(founder_id=O,transaction_id=EXP,venture_id=V,selection_id=SEL,selection_version=1)],
            "audit_events":[dict(founder_id=O,event_type="venture_expense_linked_v1",entity_type="venture_expense_link",
                                 entity_id=str(EXP),operation_id="same-op",payload_json={
                                     "venture_id":str(V),"selection_id":str(SEL),"selection_version":1})]}


# In-memory interpreter for ONLY the nodes emitted by this statement, including
# correlated cardinality. It's not SQL execution, RLS enforcement, or a DB simulation.
class Fixture:
    def __init__(self,data):
        self.data=data

    def rel(self,table,outer):
        if isinstance(table,Join):
            for left in self.rel(table.left,outer):
                for row in self.rel(table.right,left):
                    if self.val(table.onclause,row):
                        yield row
            return
        base=getattr(table,"original",table)
        for obj in self.data[base.name]:
            yield {**outer,table:obj}

    def rows(self,q,outer):
        assert len(q._from_obj)==1
        return [env for env in self.rel(q._from_obj[0],outer) if all(self.val(c,env) for c in q._where_criteria)]

    def val(self,e,env):
        if isinstance(e,ScalarSelect):
            assert list(e.element.selected_columns)[0].name=="count"
            return len(self.rows(e.element,env))
        if isinstance(e,Label): return self.val(e.element,env)
        if isinstance(e,Grouping): return self.val(e.element,env)
        if isinstance(e,ColumnClause): return env[e.table][e.name]
        if isinstance(e,BindParameter): return e.value
        if isinstance(e,Null): return None
        if isinstance(e,Cast):
            v=self.val(e.clause,env)
            return str(v) if v is not None else None
        if isinstance(e,BooleanClauseList):
            parts=(self.val(x,env) for x in e.clauses)
            assert e.operator in (op.and_,op.or_)
            return all(parts) if e.operator is op.and_ else any(parts)
        if isinstance(e,BinaryExpression):
            a,b=self.val(e.left,env),self.val(e.right,env)
            if e.operator is op.is_: return a is b
            if a is None or b is None: return False
            assert e.operator in (op.eq,op.ne,op.lt,op.le,op.gt,op.ge)
            return e.operator(a,b)
        if isinstance(e,Case):
            for when,result in e.whens:
                if self.val(when,env): return self.val(result,env)
            return self.val(e.else_,env)
        if isinstance(e,FunctionElement):
            assert e.name=="jsonb_build_object"
            v=[self.val(x,env) for x in e.clauses]
            return dict(zip(v[::2],v[1::2]))
        raise AssertionError(type(e))

    def read(self,**changes):
        q=s.receipt_statement(**(ARGS|changes))
        return [dict((c.name,self.val(c,row)) for c in q.selected_columns) for row in self.rows(q,{})]


def test_compile_only_separate_index_and_exact_composite_references():
    ddl=s.ddl_intent()
    assert ddl.prerequisite=="CREATE UNIQUE INDEX CONCURRENTLY uq_tx_attribution_founder_id_id ON transactions (founder_id, id)"
    names=[t.split()[2] for t in ddl.proposed_tables]
    assert names==["venture_identities","venture_selection_history","venture_expense_links"]
    identity,selection,links=ddl.proposed_tables
    assert "PRIMARY KEY (founder_id, venture_id)" in identity
    assert "UNIQUE (founder_id, selection_id, selection_version)" in selection
    assert "selection_version > 0" in selection and "issued_at < expires_at" in selection
    assert "REFERENCES venture_selection_history (founder_id, venture_id, selection_id, selection_version)" in selection
    assert "PRIMARY KEY (founder_id, transaction_id)" in links
    for x in ["FOREIGN KEY(founder_id, transaction_id) REFERENCES transactions (founder_id, id)",
              "FOREIGN KEY(founder_id, venture_id) REFERENCES venture_identities (founder_id, venture_id)",
              "FOREIGN KEY(founder_id, venture_id, selection_id, selection_version) REFERENCES venture_selection_history"]:
        assert x in links
    assert {tuple(c.columns.keys()) for c in s._TX.constraints} >= {("founder_id","operation_id"),("id",)}
    assert all(t.metadata is s._META for t in s._PROPOSED)
    assert all("DROP " not in part and "GRANT " not in part for part in ddl.proposed_tables+ddl.read_policies)


def test_rls_intent_selects_only_same_owner_and_server_selected_venture():
    ddl=s.ddl_intent()
    assert len(ddl.read_policies)==9
    for i,t in enumerate(s._PROPOSED):
        enabled,forced,policy=ddl.read_policies[i*3:i*3+3]
        assert enabled==f"ALTER TABLE {t.name} ENABLE ROW LEVEL SECURITY"
        assert forced==f"ALTER TABLE {t.name} FORCE ROW LEVEL SECURITY"
        assert f" ON {t.name} FOR SELECT USING (" in policy
        assert "founder_id::text = NULLIF(current_setting('app.current_founder_id', true), '') AND venture_id::text = NULLIF(current_setting('app.current_venture_id', true), '')" in policy
        assert "WITH CHECK" not in policy and "FOR ALL" not in policy


def test_compiled_read_binds_refs_and_excludes_business_details():
    stmt=s.receipt_statement(**ARGS);c=stmt.compile(dialect=pg.dialect());sql=str(c).lower()
    assert tuple(stmt.selected_columns.keys())==("receipt_id","relation")
    assert c.params["owner"]==O and c.params["venture"]==V and c.params["receipt"]==EXP
    assert c.params["selection"]==SEL and c.params["revision"]==1 and c.params["server_time"]==NOW
    assert str(EXP) not in sql and "count(" in sql
    for word in ("amount","note","counterparty","order_id","capital_firewall","sum(","update ","insert ","delete "):
        assert word not in sql


@pytest.mark.parametrize("arg", [{"owner":"owner"},{"venture":1},{"selection":None},{"receipt":"receipt"},
                                 {"revision":True},{"revision":0},{"revision":2**63},{"server_time":NOW.replace(tzinfo=None)}])
def test_invalid_bindings_reject(arg):
    with pytest.raises(ValueError): s.receipt_statement(**(ARGS|arg))


def test_exact_attributed_expense_only_same_owner_and_venture():
    d=sample()
    # A second owner's permitted reuse of an operation ID and another same-owner
    # venture do not affect this receipt or produce identifiers on a nonmatch.
    d["transactions"].append(dict(d["transactions"][0],id=uid(40),founder_id=OTHER))
    d["venture_identities"].append(dict(founder_id=O,venture_id=V2))
    d["venture_selection_history"].append(dict(d["venture_selection_history"][0],venture_id=V2,selection_id=ALT))
    f=Fixture(d)
    assert f.read()==[{"receipt_id":EXP,"relation":"expense_recorded"}]
    assert f.read(venture=V2,selection=ALT)==[] and f.read(owner=OTHER)==[] and f.read(receipt=uid(40))==[]
    # The receipt selector cannot issue a new write or recover an op ID as another venture.
    assert len(d["transactions"])==2 and len(d["venture_expense_links"])==1


@pytest.mark.parametrize("fault", ["no marker","duplicate marker","extra invalid marker","no link","duplicate link",
    "foreign audit","wrong entity","wrong operation","wrong venture","wrong audit version","extra payload","no origin identity",
    "wrong kind","uncommitted","unlinked receipt","no selection","old revision","revoked","expired","not yet issued"])
def test_ambiguous_unproven_or_stale_receipt_is_nondisclosing(fault):
    d=sample();aud=d["audit_events"];tx=d["transactions"][0];links=d["venture_expense_links"];sc=d["venture_selection_history"]
    if fault=="no marker": aud.clear()
    elif fault=="duplicate marker": aud.append(deepcopy(aud[0]))
    elif fault=="extra invalid marker": aud.append(dict(aud[0],payload_json={}))
    elif fault=="no link": links.clear()
    elif fault=="duplicate link": links.append(dict(links[0],venture_id=V2))
    elif fault=="foreign audit": aud[0]["founder_id"]=OTHER
    elif fault=="wrong entity": aud[0]["entity_type"]="wrong"
    elif fault=="wrong operation": aud[0]["operation_id"]="other-op"
    elif fault=="wrong venture": aud[0]["payload_json"]["venture_id"]=str(V2)
    elif fault=="wrong audit version": aud[0]["payload_json"]["selection_version"]=2
    elif fault=="extra payload": aud[0]["payload_json"]["note"]="not reviewed"
    elif fault=="no origin identity": d["venture_identities"].clear()
    elif fault=="wrong kind": tx["txn_type"]="sale"
    elif fault=="uncommitted": tx["committed_status"]="recoverable"
    elif fault=="unlinked receipt": links[0]["transaction_id"]=uid(87)
    elif fault=="no selection": sc.clear()
    elif fault=="old revision": sc.append(dict(sc[0],selection_version=2))
    elif fault=="revoked": sc[0]["scope_state"]="revoked"
    elif fault=="expired": sc[0]["expires_at"]=NOW
    elif fault=="not yet issued": sc[0]["issued_at"]=NOW+timedelta(seconds=1)
    assert Fixture(d).read()==[]


def reversed_data():
    d=sample();d["transactions"].append(dict(id=REV,founder_id=O,operation_id="reverse-op",txn_type="reversal",
                                            committed_status="reversed",reverses_txn_id=EXP))
    return d


def test_reversal_is_read_from_its_target_not_a_second_sidecar():
    d=reversed_data();f=Fixture(d)
    assert f.read()==[{"receipt_id":EXP,"relation":"expense_reversed"}]
    assert f.read(receipt=REV)==[{"receipt_id":REV,"relation":"reversal_of_attributed_expense"}]
    assert f.read(receipt=REV,venture=V2)==[] and f.read(receipt=REV,owner=OTHER)==[]
    assert len(d["venture_expense_links"])==1
    # Fresh explicit v2 selection of the same venture can read an audited v1 expense.
    d["venture_selection_history"].append(dict(d["venture_selection_history"][0],selection_version=2))
    assert f.read(receipt=REV)==[] and f.read(receipt=REV,revision=2)==[{"receipt_id":REV,"relation":"reversal_of_attributed_expense"}]


@pytest.mark.parametrize("fault",["duplicate","extra malformed","wrong type","wrong status","same operation","missing target",
                                 "no audit","no link","foreign target","self-reversal"])
def test_invalid_reversal_never_certifies_a_reversal(fault):
    d=reversed_data();original,rev=d["transactions"]
    if fault in ("duplicate","extra malformed"):
        d["transactions"].append(dict(rev,id=uid(90),txn_type="sale" if fault=="extra malformed" else "reversal"))
    elif fault=="wrong type": rev["txn_type"]="expense"
    elif fault=="wrong status": rev["committed_status"]="committed"
    elif fault=="same operation": rev["operation_id"]=original["operation_id"]
    elif fault=="missing target": rev["reverses_txn_id"]=uid(77)
    elif fault=="no audit": d["audit_events"].clear()
    elif fault=="no link": d["venture_expense_links"].clear()
    elif fault=="foreign target": original["founder_id"]=OTHER
    elif fault=="self-reversal": rev["reverses_txn_id"]=REV
    f=Fixture(d);assert f.read(receipt=REV)==[]
    if fault in ("duplicate","extra malformed","wrong type","wrong status","same operation"):
        assert f.read()==[]  # every candidate edge is counted, not only the last well-formed one

def test_conflicting_direct_reversal_link_is_not_ignored():
    d=reversed_data()
    d["venture_expense_links"].append(dict(d["venture_expense_links"][0],transaction_id=REV))
    assert Fixture(d).read()==[] and Fixture(d).read(receipt=REV)==[]


def test_revoked_selection_is_not_resurrected_by_newer_active_revision():
    d=sample();prior=d["venture_selection_history"][0]
    d["venture_selection_history"].extend([dict(prior,scope_state="revoked",selection_version=2),
                                           dict(prior,selection_version=3)])
    assert Fixture(d).read(revision=3)==[]
