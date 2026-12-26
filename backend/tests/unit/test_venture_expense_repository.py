"""Actual selected service and existing shared compiler rail, synthetic session only."""
import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from hashlib import sha256
from uuid import UUID, uuid4

import pytest

from app.api.v1 import compiler
from app.core.ledger import owner_ledger_lock_key
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.models.founder import FounderContext
from app.services.blueprint import venture_expense_repository as repo
from app.services.blueprint import venture_write_intent as plan
from app.services.blueprint.venture_attribution import ScopeRef
from app.services.blueprint.venture_expense_preview import ExpenseDraft, ExpensePreviewSigner

O,V,S,F,W,T=(UUID(int=i) for i in range(1,7))
NOW=datetime(2032,5,1,12,tzinfo=UTC)
PIN=plan.Checkpoint(UUID(int=99),tuple((n,sha256(n.encode()).hexdigest()) for n in sorted(plan.EXPENSE_CHECKS)))
DRAFT=ExpenseDraft(ScopeRef(V,S,1),1,"19.25","Fictional paper","Actual cash expense","Synthetic counterparty")


def run(coro):return asyncio.run(coro)


class Scalar:
    def __init__(self,rows):self.rows=rows
    def all(self):return list(self.rows)
    def __iter__(self):return iter(self.rows)


class Result:
    def __init__(self,rows=(),scalars=None,scalar=None,count=None):
        self._rows=rows;self._scalars=scalars;self._scalar=scalar;self.rowcount=count
    def all(self):return list(self._rows)
    def scalars(self):return Scalar(self._scalars if self._scalars is not None else [r[0] for r in self._rows])
    def scalar_one(self):return self._scalar
    def scalar_one_or_none(self):
        vals=self.scalars().all()
        assert len(vals)<=1
        return vals[0] if vals else None


class DBUUID(UUID):pass
def dbuuid(u):return DBUUID(bytes=u.bytes)


class Store:
    def __init__(self):
        self.history=[(O,V,S,1,1,"active",NOW-timedelta(minutes=1),NOW+timedelta(minutes=12)),
                      (F,V,S,1,1,"active",NOW-timedelta(minutes=1),NOW+timedelta(minutes=12))]
        self.ventures={(O,V),(O,W),(F,V)}
        self.txns=[];self.audit=[];self.links=[]
        self.calls=[];self.sessions=[];self.mode="ok";self.now=NOW
        self.cap=None
        self.signer=ExpensePreviewSigner(b"z"*32)
    def service(self):
        return repo.SQLAlchemyVentureExpenseService(writer_factory=lambda:Session(self),
            checkpoint=PIN,approved_pin=PIN.digest(),signer=self.signer)


class UnitTx:
    def __init__(self,s):self.s=s;self.done=False
    async def commit(self):
        s=self.s
        assert s.write and s.owner_lock and s.venture_lock and s.root_lock and not s.pending
        s.store.txns=s.txns.copy();s.store.audit=s.audit.copy();s.store.links=s.links.copy()
        s.store.calls.append("commit")
        if s.store.mode=="commit_unknown":raise RuntimeError("synthetic lost ACK")
        self.done=True
    async def rollback(self):
        self.s.store.calls.append("rollback")
        if self.s.store.mode=="rollback_unknown" and self.s.write:raise RuntimeError("synthetic lost rollback ACK")
        self.done=True


class Session:
    def __init__(self,store):
        self.store=store;self.txns=store.txns.copy();self.audit=store.audit.copy();self.links=store.links.copy()
        self.pending=[];self.bound=False;self.write=False;self.tx=None;self.owner=None;self.scope=None
        self.owner_lock=False;self.venture_lock=False;self.root_lock=False;self.closed=False
        store.sessions.append(self)
    async def __aenter__(self):return self
    async def __aexit__(self,*args):self.closed=True
    async def begin(self):
        self.tx=UnitTx(self);self.store.calls.append("begin");return self.tx
    def add(self,row):
        assert self.write and self.owner_lock and self.venture_lock and self.root_lock
        assert isinstance(row,(Transaction,AuditEvent))
        self.pending.append(row)
    async def flush(self):
        assert self.write and self.owner_lock and self.root_lock
        for obj in self.pending:
            if obj.id is None:obj.id=dbuuid(uuid4())
            if obj.created_at is None:obj.created_at=self.store.now
            if isinstance(obj,Transaction):
                self.store.calls.append("transaction_flush")
                if self.store.mode=="ledger_fail":raise RuntimeError("synthetic ledger flush fail")
                self.txns.append(obj)
            else:
                self.store.calls.append("compiler_marker_flush")
                self.audit.append(obj)
        self.pending=[]
    async def execute(self,stmt,params=None,execution_options=None):
        assert self.tx and not self.tx.done
        raw=str(stmt)
        if raw.startswith("SET "):
            self.store.calls.append(raw)
            if raw.startswith("SET TRANSACTION"):self.write=raw.endswith("READ WRITE")
            if raw.startswith("SET LOCAL ROLE"):assert raw=="SET LOCAL ROLE "+repo.WRITER
            return Result()
        if raw==repo._BIND_SQL:
            self.owner=UUID(params["owner"])
            self.scope=ScopeRef(UUID(params["venture"]),UUID(params["selection"]),1)
            self.store.calls.append(("scope",self.owner,self.scope))
            return Result()
        if raw==repo._ROLE_SQL:
            self.bound=True
            return Result(scalar=self.store.mode not in ("wrong_role","definer_boundary_drift"))
        assert self.bound
        if raw=="SHOW transaction_isolation":return Result(scalar="read committed" if self.write else "repeatable read")
        if raw.startswith("SELECT pg_advisory_xact_lock("):
            assert self.write and not self.venture_lock and params["lock_key"]==owner_ledger_lock_key(self.owner)
            self.owner_lock=True;self.store.calls.append("lock_owner")
            return Result()
        c=stmt.compile(dialect=plan.pg.dialect());sql=str(c);p=c.params
        if sql.startswith("SELECT pg_catalog.clock_timestamp"):
            later=self.store.now
            if self.store.mode=="expired_after_append" and len(self.txns)>len(self.store.txns):
                later+=timedelta(minutes=6)
            return Result(rows=((later,),))
        if "FROM venture_identities" in sql:
            assert p["founder_id_1"]==self.owner and p["venture_id_1"]==self.scope.venture_id
            if "FOR UPDATE" in sql:
                assert self.write and self.owner_lock
                self.venture_lock=True;self.store.calls.append("lock_venture")
            return Result(rows=((dbuuid(self.scope.venture_id),),) if (self.owner,self.scope.venture_id) in self.store.ventures else ())
        if "FROM venture_selection_history" in sql:
            assert p["founder_id_1"]==self.owner and p["selection_id_1"]==self.scope.selection_id
            if "FOR UPDATE" in sql:
                assert self.write and self.venture_lock and p["venture_id_1"]==self.scope.venture_id
                self.root_lock=True;self.store.calls.append("lock_root")
                return Result(rows=tuple((dbuuid(r[2]),) for r in self.store.history if
                    r[:3]==(self.owner,self.scope.venture_id,self.scope.selection_id) and r[3]==1))
            assert "venture_id_1" not in p and "ORDER BY" in sql and "LIMIT" not in sql
            return Result(rows=tuple(tuple(dbuuid(v) if isinstance(v,UUID) else v for v in r)
                for r in sorted(self.store.history,key=lambda r:r[3]) if r[0]==self.owner and r[2]==self.scope.selection_id))
        if "FROM founder_context LEFT OUTER JOIN audit_events" in sql:
            self.store.calls.append("owner_cap_read")
            if self.store.cap is None:return Result()
            row,witness=self.store.cap;return Result(rows=((row,witness),))
        if sql.startswith("SELECT coalesce(sum("):
            self.store.calls.append("owner_net_spend_read")
            return Result(scalar=sum((t.amount for t in self.txns if t.founder_id==self.owner and t.txn_type=="expense"),Decimal("0")))
        if "FROM transactions" in sql:
            assert "FOR UPDATE" not in sql  # never grant ledger row UPDATE
            if self.write:assert self.owner_lock and self.root_lock
            rows=[t for t in self.txns if t.founder_id==self.owner]
            if "operation_id_1" in p:
                rows=[t for t in rows if t.operation_id==p["operation_id_1"]]
                self.store.calls.append("owner_operation_read")
            if "reverses_txn_id_1" in p:
                rows=[t for t in rows if t.reverses_txn_id==p["reverses_txn_id_1"]]
                self.store.calls.append("reversal_read")
            if sql.startswith("SELECT transactions.id \n"):
                return Result(scalars=tuple(t.id for t in rows))
            return Result(scalars=tuple(rows))
        if "FROM audit_events" in sql:
            rows=[a for a in self.audit if a.founder_id==self.owner]
            for k in ("operation_id","event_type","entity_type","entity_id"):
                if k+"_1" in p:rows=[a for a in rows if getattr(a,k)==p[k+"_1"]]
            if sql.startswith("SELECT audit_events.payload_json"):
                return Result(scalars=tuple(a.payload_json for a in rows))
            return Result(rows=tuple((a.founder_id,a.entity_type,a.entity_id,a.operation_id,a.payload_json) for a in rows))
        if "FROM venture_expense_links" in sql:
            rows=tuple(r for r in self.links if r[0]==self.owner and r[1]==p["transaction_id_1"])
            return Result(rows=rows)
        if sql.startswith("INSERT INTO venture_expense_links"):
            assert self.write and self.owner_lock and self.root_lock and p["founder_id"]==self.owner
            assert p["venture_id"]==self.scope.venture_id and p["selection_id"]==self.scope.selection_id
            self.store.calls.append("link_insert")
            if self.store.mode in ("link_fail","rollback_unknown"):raise RuntimeError("synthetic link failure")
            if self.store.mode=="link_count_wrong":return Result(count=0)
            self.links.append(tuple(p[k] for k in ("founder_id","transaction_id","venture_id","selection_id","selection_version")))
            return Result(count=1)
        if sql.startswith("INSERT INTO audit_events"):
            assert self.write and p["event_type"]=="venture_expense_linked_v1"
            self.store.calls.append("link_marker_insert")
            if self.store.mode=="marker_fail":raise RuntimeError("synthetic link marker failure")
            payload={p[f"jsonb_build_object_{i}"]:p[f"jsonb_build_object_{i+1}"] for i in (1,3,5)}
            self.audit.append(AuditEvent(id=p["id"],founder_id=p["founder_id"],event_type=p["event_type"],
                entity_type=p["entity_type"],entity_id=p["entity_id"],operation_id=p["operation_id"],
                created_at=p["created_at"],payload_json=payload))
            return Result(count=1)
        raise AssertionError("unrecognized synthetic statement: "+sql.splitlines()[0])


def prepared(store):
    s=store.service();r=run(s.preview(owner=O,draft=DRAFT));assert r
    return s,r.preview


def test_real_inner_rail_atomic_proof_and_exact_existing_replay():
    store=Store();s,p=prepared(store)
    assert not store.txns and not store.audit and not store.links
    assert run(s.commit(owner=O,preview=p,confirmed=False))==repo.HELD
    result=run(s.commit(owner=O,preview=p,confirmed=True))
    assert result.status=="recorded" and result.receipt.amount=="19.25" and not result.receipt.deduplicated
    assert result.receipt.scope==DRAFT.scope and result.receipt.owner_budget.review_needed is True
    assert len(store.txns)==1 and len(store.links)==1 and len(store.audit)==2
    assert [a.event_type for a in store.audit]==["compiler_action_committed","venture_expense_linked_v1"]
    steps=store.calls
    assert steps.index("lock_owner")<steps.index("lock_venture")<steps.index("lock_root")<steps.index("transaction_flush")<steps.index("compiler_marker_flush")<steps.index("link_insert")<steps.index("link_marker_insert")<steps.index("commit")
    observed=run(s.status(owner=O,preview=p));assert observed.status=="observed" and observed.receipt.transaction_id==result.receipt.transaction_id
    duplicate=run(s.commit(owner=O,preview=p,confirmed=True))
    assert duplicate.status=="recorded" and duplicate.receipt.deduplicated
    assert len(store.txns)==1 and len(store.links)==1 and len(store.audit)==2
    assert all(x.closed for x in store.sessions)


@pytest.mark.parametrize("mode",["ledger_fail","link_fail","link_count_wrong","marker_fail","expired_after_append"])
def test_partial_failure_after_real_inner_append_rolls_all_back(mode):
    store=Store();s,p=prepared(store);store.mode=mode
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.HELD
    assert not store.txns and not store.audit and not store.links and "commit" not in store.calls
    assert "transaction_flush" in store.calls and store.calls[-1]=="rollback"


def test_lost_commit_ack_status_is_read_only_exact_original_operation():
    store=Store();s,p=prepared(store);store.mode="commit_unknown"
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.UNKNOWN
    assert len(store.txns)==len(store.links)==1 and len(store.audit)==2 and store.calls.count("commit")==1
    store.mode="ok"
    result=run(s.status(owner=O,preview=p))
    assert result.status=="observed"
    assert store.calls.count("commit")==1 and len(store.txns)==1


def test_lost_rollback_after_attempt_is_unknown_but_role_drift_before_is_held():
    store=Store();s,p=prepared(store);store.mode="rollback_unknown"
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.UNKNOWN
    assert not store.txns and "transaction_flush" in store.calls
    store.mode="wrong_role"
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.HELD


def test_scope_and_hmac_drift_never_append():
    store=Store();s,p=prepared(store);base=len(store.sessions)
    assert run(s.commit(owner=F,preview=p,confirmed=True))==repo.HELD
    assert run(s.commit(owner=O,preview=replace(p,draft=replace(DRAFT,amount="20.00")),confirmed=True))==repo.HELD
    assert len(store.sessions)==base
    store.history.append((O,W,S,2,1,"revoked",NOW,NOW+timedelta(minutes=12)))
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.HELD
    assert not store.links and not store.txns
    assert run(s.preview(owner=O,draft=DRAFT)) is None


def test_existing_exact_legacy_unlinked_row_never_attributed():
    store=Store();s,p=prepared(store)
    payload=repo._payload(p)
    row=Transaction(id=uuid4(),founder_id=O,operation_id=p.operation_id,txn_type="expense",
        amount=Decimal(DRAFT.amount),currency="INR",committed_status="committed",is_udhaar=False,
        counterparty_label=DRAFT.counterparty,note=DRAFT.note)
    store.txns.append(row)
    store.audit.append(AuditEvent(founder_id=O,event_type="compiler_action_committed",entity_type="transactions",
        entity_id=str(row.id),operation_id=row.operation_id,payload_json=compiler._commit_identity(O,row,payload,row.amount)))
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.HELD
    assert run(s.status(owner=O,preview=p))==repo.HELD
    assert len(store.txns)==1 and len(store.audit)==1 and not store.links


def test_reversed_or_duplicate_markers_hold_status_and_replay():
    store=Store();s,p=prepared(store)
    result=run(s.commit(owner=O,preview=p,confirmed=True));assert result.status=="recorded"
    prior=store.txns[0]
    store.txns.append(Transaction(id=uuid4(),founder_id=O,operation_id="legacy-reversal",
        txn_type="reversal",committed_status="reversed",amount=prior.amount,currency="INR",reverses_txn_id=prior.id))
    assert run(s.status(owner=O,preview=p))==repo.HELD
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.HELD
    store.txns.pop();store.audit.append(store.audit[-1])
    assert run(s.status(owner=O,preview=p))==repo.HELD
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.HELD
    assert len(store.links)==1


def test_owner_cap_warning_is_not_venture_limit_or_record_block():
    store=Store()
    row=FounderContext(id=uuid4(),founder_id=O,fact_key="capital_firewall",status="confirmed",version=1,
        fact_value={"total_savings_inr":"30.00","household_reserve_inr":"20.00","business_limit_inr":"10.00"})
    store.cap=(row,{"fact_key":"capital_firewall","version":1})
    s=store.service();review=run(s.preview(owner=O,draft=DRAFT));assert review
    assert review.owner_budget.warning and review.owner_budget.over_limit_by==Decimal("9.25")
    outcome=run(s.commit(owner=O,preview=review.preview,confirmed=True))
    assert outcome.status=="recorded" and outcome.receipt.owner_budget.warning
    assert outcome.receipt.owner_budget.over_limit_by==Decimal("9.25")


def test_expense_checkpoint_plain_read_not_legacy_or_selection_or_reversal():
    a=plan.Actor(UUID(int=99),O,V);op="vexp1_"+"a"*32
    lease=plan.prepare(a,plan.Intent("expense",DRAFT.scope,operation=op),PIN,approved_pin=PIN.digest())
    assert tuple(x.phase for x in lease.locks)==("owner_ledger","venture","selection_root","owner_operation")
    assert "pg_advisory_xact_lock" in lease.locks[0].sql
    assert all("FOR UPDATE" in x.sql for x in lease.locks[1:3]) and "FOR UPDATE" not in lease.locks[3].sql
    for kind in ("select","revoke","reversal"):
        assert plan.prepare(a,plan.Intent(kind,DRAFT.scope,operation=op if kind=="reversal" else None,
            target=T if kind=="reversal" else None),PIN,approved_pin=PIN.digest()) is None
    assert plan.prepare(a,plan.Intent("expense",DRAFT.scope,operation="legacy-op"),PIN,approved_pin=PIN.digest()) is None
    other=plan.Checkpoint(UUID(int=98),tuple((n,sha256(n.encode()).hexdigest()) for n in sorted(plan.SELECTION_CHECKS)))
    assert plan.prepare(a,plan.Intent("expense",DRAFT.scope,operation=op),other,approved_pin=other.digest()) is None


@pytest.mark.parametrize("operation",["vexp1_"+"a"*32,"vexp1_invalid"])
def test_legacy_reserved_namespace_is_rejected_before_repository(monkeypatch,operation):
    from contextlib import asynccontextmanager
    from datetime import UTC

    from fastapi import FastAPI
    from httpx import ASGITransport, AsyncClient

    from app.core.exceptions import register_exception_handlers
    from app.schemas.domain import ActionCommitRequest

    # Only synthetic guard input and a valid ordinary preview shape.
    # No existing rows or replay execution are needed to prove this boundary.
    bound=compiler.BoundPreviewPayload(
        founder_id=O,action_id="ordinary-synthetic",action_type="expense",
        expected_record_version=1,amount_inr=Decimal("19.25"),
        items=[{"item":"fictional paper"}],expires_at=datetime.now(UTC)+timedelta(minutes=5))
    ordinary=ActionCommitRequest(
        operation_id=operation,action_id=bound.action_id,action_type=bound.action_type,
        amount_inr=bound.amount_inr,expected_record_version=bound.expected_record_version,
        items=bound.items,expires_at=bound.expires_at,preview_hash=compiler.compute_preview_hash(bound))
    calls=[]
    @asynccontextmanager
    async def forbidden(owner):
        calls.append(owner)
        raise AssertionError("reserved legacy route entered an owner transaction")
        yield
    monkeypatch.setattr(compiler,"founder_rls_transaction",forbidden)
    app=FastAPI();register_exception_handlers(app);app.include_router(compiler.router)
    app.dependency_overrides[compiler.get_current_founder_id]=lambda:O

    async def check():
        async with AsyncClient(transport=ASGITransport(app=app),base_url="http://synthetic.invalid") as c:
            body=ordinary.model_dump(mode="json")
            for practice in (False,True):
                response=await c.post("/compiler/commit",json={**body,"practice_mode":practice})
                assert response.status_code==409 and response.json()["error"]["code"]=="OPERATION_CONTENT_CONFLICT"
                assert response.json()["error"]["details"]=={} and operation not in response.text
            for raw in (operation," "+operation+" "):
                response=await c.get("/compiler/operations/"+raw)
                assert response.status_code==409 and response.json()["error"]["code"]=="OPERATION_CONTENT_CONFLICT"
                assert response.json()["error"]["details"]=={} and operation not in response.text
    run(check())
    assert not calls

def test_current_writer_definer_boundary_hold_before_expense_access():
    from app.services.blueprint.venture_definer_boundary import RUNTIME_NO_DEFINER_EXECUTE
    assert repo._ROLE_SQL.endswith(RUNTIME_NO_DEFINER_EXECUTE)
    store=Store();s,p=prepared(store);start=len(store.calls)
    store.mode="definer_boundary_drift"
    assert run(s.preview(owner=O,draft=DRAFT)) is None
    assert run(s.status(owner=O,preview=p))==repo.HELD
    assert run(s.commit(owner=O,preview=p,confirmed=True))==repo.HELD
    assert not store.txns and not store.links and not store.audit
    assert not any(x in store.calls[start:] for x in ("lock_owner","transaction_flush","commit"))
