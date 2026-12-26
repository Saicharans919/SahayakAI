"""Staged actual SQLAlchemy same-unit ordinary expense adapter.

No configured factory, API, key, DB URL, credential, or automatic activation.
A separate independently checked writer login is injected by trusted server
composition. Selection-only checkpoints/roles confer no finance authority.
"""
import re
from contextlib import asynccontextmanager
from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import func, select, text

from app.api.v1 import compiler
from app.core.ledger import lock_owner_ledger, owner_ledger_lock_key
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.schemas.domain import ActionCommitRequest

from . import venture_selection_repository as selection_repo
from . import venture_selection_service as selection
from . import venture_storage_preview as storage
from . import venture_write_intent as planner
from .venture_attribution import (
    CurrentScope,
    Evidence,
    ExpenseLink,
    LinkRecord,
    Origin,
    ScopeRef,
    TransactionRef,
    WriterOutcome,
)
from .venture_definer_boundary import RUNTIME_NO_DEFINER_EXECUTE
from .venture_expense_preview import (
    ExpenseDraft,
    ExpensePreviewSigner,
    SignedExpensePreview,
    valid_draft,
    valid_scope,
    valid_uuid,
)

WRITER="sahayak_venture_expense_writer"
SCHEMA={"schema_translate_map":{None:"public"}}
_SEQUENCE=("owner_ledger","venture","selection_root","owner_operation")
_BIND_SQL="""SELECT pg_catalog.set_config('app.current_founder_id', :owner, true),
 pg_catalog.set_config('app.current_venture_id', :venture, true),
 pg_catalog.set_config('app.current_selection_id', :selection, true),
 pg_catalog.set_config('app.current_selection_version', '1', true)"""
_ROLE_SQL="""
SELECT current_user::text = 'sahayak_venture_expense_writer'
 AND EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
    AND NOT r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolbypassrls
    AND NOT r.rolcreatedb AND NOT r.rolcreaterole AND NOT r.rolreplication
    AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid))
 AND EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=session_user
    AND r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolbypassrls
    AND NOT r.rolcreatedb AND NOT r.rolcreaterole AND NOT r.rolreplication
    AND (SELECT pg_catalog.count(*) FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)=1
    AND EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles granted ON granted.oid=m.roleid
               WHERE m.member=r.oid AND granted.rolname='sahayak_venture_expense_writer'
                 AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option))
 AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r
      WHERE r.rolname IN ('sahayak_app','sahayak_venture_reader','sahayak_venture_selector')
      AND (r.rolname=session_user OR pg_catalog.pg_has_role(r.oid,current_user,'MEMBER')
           OR pg_catalog.pg_has_role(session_user,r.oid,'MEMBER')))
 AND pg_catalog.current_setting('row_security')='on'
 AND pg_catalog.current_setting('app.current_founder_id',true)=:owner
 AND pg_catalog.current_setting('app.current_venture_id',true)=:venture
 AND pg_catalog.current_setting('app.current_selection_id',true)=:selection
 AND pg_catalog.current_setting('app.current_selection_version',true)='1'
""" + RUNTIME_NO_DEFINER_EXECUTE


class ExpenseHold(RuntimeError):
    pass


def _must(ok):
    if not ok:
        raise ExpenseHold("scoped expense held")


def _checkpoint(cp,pin):
    try:
        names={k for k,_ in cp.observations}
        return (type(cp) is planner.Checkpoint and valid_uuid(cp.identity)
                and names==planner.EXPENSE_CHECKS and len(names)==len(cp.observations)
                and all(type(k) is str and type(v) is str and re.fullmatch("[0-9a-f]{64}",v)
                        for k,v in cp.observations)
                and type(pin) is str and cp.digest()==pin)
    except (AttributeError,TypeError,ValueError):
        return False


async def _bind(session,owner,scope,*,write):
    _must(valid_uuid(owner) and valid_scope(scope))
    await session.execute(text("SET TRANSACTION ISOLATION LEVEL "+("READ COMMITTED READ WRITE" if write else "REPEATABLE READ READ ONLY")))
    await session.execute(text("SET LOCAL ROLE "+WRITER))
    await session.execute(text("SET LOCAL search_path = pg_catalog, public, pg_temp"))
    await session.execute(text("SET LOCAL row_security = on"))
    p={"owner":str(owner),"venture":str(scope.venture_id),"selection":str(scope.selection_id)}
    await session.execute(text(_BIND_SQL),p)
    _must((await session.execute(text(_ROLE_SQL),p)).scalar_one() is True)


@dataclass(frozen=True,slots=True)
class OwnerBudgetWarning:
    warning: bool
    review_needed: bool | None
    over_limit_by: Decimal | None
    message_te: str | None
    message_en: str | None
    message_hi: str | None


@dataclass(frozen=True,slots=True)
class ExpenseReview:
    preview: SignedExpensePreview
    owner_budget: OwnerBudgetWarning


@dataclass(frozen=True,slots=True)
class ExpenseReceipt:
    scope: ScopeRef
    operation_id: str
    transaction_id: UUID
    amount: str
    deduplicated: bool
    owner_budget: OwnerBudgetWarning | None


@dataclass(frozen=True,slots=True)
class ExpenseOutcome:
    status: str
    receipt: ExpenseReceipt | None=None


HELD=ExpenseOutcome("held")
UNKNOWN=ExpenseOutcome("unknown_completion")


def _payload(p:SignedExpensePreview):
    d=p.draft
    # The existing semantic writer consumes the exact shared record DTO, but
    # the old unkeyed preview hash is NOT used to authorize a scoped expense.
    return ActionCommitRequest(operation_id=p.operation_id,action_id=p.action_id,
        action_type="expense",amount_inr=Decimal(d.amount),expected_record_version=d.revision,
        items=[{"item":d.item}],expires_at=p.expires_at,preview_hash=p.tag,practice_mode=False,
        counterparty_label=d.counterparty,note=d.note)


def _ref(row):
    return TransactionRef(selection_repo._native(row.founder_id),selection_repo._native(row.id),
        row.operation_id,row.txn_type,row.committed_status,selection_repo._native(row.reverses_txn_id))


async def _operation(session,owner,operation):
    result=await session.execute(select(Transaction).where(Transaction.founder_id==owner,Transaction.operation_id==operation))
    rows=tuple(result.scalars().all())
    _must(len(rows)<=1 and all(_ref(r).owner==owner and r.operation_id==operation for r in rows))
    return rows


async def _edges(session,owner,receipt):
    result=await session.execute(select(Transaction).where(Transaction.founder_id==owner,Transaction.reverses_txn_id==receipt))
    out=tuple(_ref(r) for r in result.scalars().all())
    _must(all(r.owner==owner and r.reverses_id==receipt for r in out))
    return out


async def _scope_snapshot(session,owner,scope):
    roots=await selection_repo._rows(session,selection_repo._venture(owner,scope.venture_id,lock=False))
    _must(roots==((scope.venture_id,),))
    history=selection._versions(await selection_repo._rows(session,selection_repo._history(owner,scope.selection_id)))
    now=selection._clock_value(await selection_repo._rows(session,selection_repo._clock()))
    _must(len(history)==1)
    v=history[0]
    _must(v.owner==owner and v.ref==scope and v.state=="active" and v.issued_at<=now<v.expires_at)
    return history,now


async def _links(session,owner,txn):
    l=storage._L
    rows=await selection_repo._rows(session,select(l.c.founder_id,l.c.transaction_id,l.c.venture_id,
        l.c.selection_id,l.c.selection_version).where(l.c.founder_id==owner,l.c.transaction_id==txn.id))
    markers=tuple((await session.execute(select(AuditEvent.founder_id,AuditEvent.entity_type,AuditEvent.entity_id,
        AuditEvent.operation_id,AuditEvent.payload_json).where(
        AuditEvent.founder_id==owner,AuditEvent.entity_id==str(txn.id),
        AuditEvent.event_type=="venture_expense_linked_v1"))).all())
    if not rows:
        _must(not markers)  # orphan marker cannot disappear in an empty link list
        return ()
    _must(len(rows)==1 and len(markers)==1)
    o,t,v,s,revision=rows[0]
    _must(o==owner and t==txn.id and valid_uuid(v) and valid_uuid(s) and type(revision) is int and revision==1)
    ref=ScopeRef(v,s,revision)
    link=ExpenseLink(o,t,ref)
    marker=markers[0]
    expected={"venture_id":str(v),"selection_id":str(s),"selection_version":revision}
    payload=marker[4]
    _must(marker[0]==owner and marker[1]=="venture_expense_link" and marker[2]==str(txn.id)
          and marker[3]==txn.operation_id and type(payload) is dict and payload==expected
          and type(payload["selection_version"]) is int)
    return (LinkRecord(link,(link,)),)


def _budget_tuple(values):
    warning,over,te,en,hi,needed=values
    return OwnerBudgetWarning(warning,needed,None if needed else over,te,en,hi)


def _budget_receipt(result):
    return OwnerBudgetWarning(result.capital_reserve_warning,result.budget_review_needed,
        result.over_limit_by_inr,result.warning_te,result.warning_en,result.warning_hi)


def _receipt(p,txn,*,dedup,budget):
    return ExpenseReceipt(p.draft.scope,p.operation_id,selection_repo._native(txn.id),
                          p.draft.amount,dedup,budget)


class SQLAlchemyVentureExpenseService:
    """Separate staged writer session factory and ephemeral preview signer."""
    def __init__(self,*,writer_factory,checkpoint,approved_pin,signer):
        _must(callable(writer_factory) and _checkpoint(checkpoint,approved_pin)
              and type(signer) is ExpensePreviewSigner)
        self._factory=writer_factory
        self._checkpoint=checkpoint
        self._pin=approved_pin
        self._signer=signer

    def _ready(self):
        return _checkpoint(self._checkpoint,self._pin)

    @asynccontextmanager
    async def _read(self,owner,scope):
        _must(self._ready())
        async with self._factory() as session:
            tx=await session.begin()
            try:
                await _bind(session,owner,scope,write=False)
                yield session
            finally:
                await tx.rollback()

    async def preview(self,*,owner,draft:ExpenseDraft):
        """No writes. Exact observed selection and owner-only cap readout."""
        if not valid_uuid(owner) or not valid_draft(draft) or not self._ready():
            return None
        try:
            async with self._read(owner,draft.scope) as session:
                h,now=await _scope_snapshot(session,owner,draft.scope)
                budget=_budget_tuple(await compiler._expense_budget_review(session,founder_id=owner,
                    action_type="expense",amount_inr=Decimal(draft.amount)))
                signed=self._signer.mint(owner=owner,draft=draft,now=now,selection_expiry=h[0].expires_at)
                _must(signed is not None)
                return ExpenseReview(signed,budget)
        except Exception:
            return None

    async def _locked(self,session,lease):
        a,request=lease.actor,lease.request
        scope=request.scope
        _must(tuple(x.phase for x in lease.locks)==_SEQUENCE)
        lock=text("SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))").bindparams(
            lock_key=owner_ledger_lock_key(a.owner))
        _must(lease.locks[0]==planner._compile("owner_ledger",lock))
        await lock_owner_ledger(session,a.owner)
        vstmt=selection_repo._venture(a.owner,a.chosen_venture,lock=True)
        rootstmt=selection_repo._root(a.owner,a.chosen_venture,scope.selection_id)
        _must(lease.locks[1]==planner._compile("venture",vstmt) and
              lease.locks[2]==planner._compile("selection_root",rootstmt))
        _must(await selection_repo._rows(session,vstmt)==((a.chosen_venture,),))
        _must(await selection_repo._rows(session,rootstmt)==((scope.selection_id,),))
        tx=storage._TX
        plain=select(tx.c.id).where(tx.c.founder_id==a.owner,tx.c.operation_id==request.operation)
        _must(lease.locks[3]==planner._compile("owner_operation",plain))
        # Plain complete owner-operation read after the advisory lock, never
        # transaction FOR UPDATE or a forged absence row.
        return await self._snapshot(session,lease)

    async def _snapshot(self,session,lease):
        a,request=lease.actor,lease.request
        history,now=await _scope_snapshot(session,a.owner,request.scope)
        rows=await _operation(session,a.owner,request.operation)
        return planner.Recheck(a,lease.checkpoint,_SEQUENCE,now,
            ((a.owner,a.chosen_venture),),history,tuple(_ref(r) for r in rows)),rows

    async def _write_link(self,session,lease,plan,txn,now,audit_id):
        req=lease.request;a=lease.actor
        scope=req.scope
        link=storage._L.insert().values(founder_id=a.owner,transaction_id=txn.id,
            venture_id=scope.venture_id,selection_id=scope.selection_id,selection_version=scope.version)
        marker=planner._AUDIT_INSERT.insert().values(id=audit_id,created_at=now,founder_id=a.owner,
            event_type="venture_expense_linked_v1",entity_type="venture_expense_link",entity_id=str(txn.id),
            operation_id=txn.operation_id,payload_json=func.jsonb_build_object(
                "venture_id",str(scope.venture_id),"selection_id",str(scope.selection_id),
                "selection_version",scope.version))
        expected=(planner._compile("insert_expense_link",link),planner._compile("insert_link_audit",marker))
        _must(plan.result=="sidecar_and_audit_intent" and plan.steps==expected)
        lr=await session.execute(link,execution_options=SCHEMA)
        ar=await session.execute(marker,execution_options=SCHEMA)
        _must(planner.check_effect_counts(plan,(("insert_expense_link",lr.rowcount),("insert_link_audit",ar.rowcount)))
              =="outer_transaction_still_must_confirm")

    async def commit(self,*,owner,preview:SignedExpensePreview,confirmed):
        """Exact reviewed scoped expense only. Unknown ACK is not permission to reissue."""
        if confirmed is not True or not self._ready() or not self._signer.verify(owner=owner,preview=preview):
            return HELD
        p=preview;scope=p.draft.scope
        actor=planner.Actor(uuid4(),owner,scope.venture_id)
        lease=planner.prepare(actor,planner.Intent("expense",scope,operation=p.operation_id),
            self._checkpoint,approved_pin=self._pin)
        if lease is None:return HELD
        payload=_payload(p);attempted=False;record=None;ack=False

        def mark_append():
            nonlocal attempted
            attempted=True

        try:
            async with self._factory() as session:
                tx=await session.begin()
                try:
                    await _bind(session,owner,scope,write=True)
                    locked,old=await self._locked(session,lease)
                    _must(locked.now<p.expires_at and planner.after_lock(lease,locked).result=="existing_same_unit_rail_must_verify")
                    # No separate transaction around the existing semantic rail.
                    result=await compiler._commit_bound_in_locked_tx(session,founder_id=owner,payload=payload,
                        amount=Decimal(p.draft.amount),on_append=mark_append)
                    _must(result.committed and not result.practice_mode and result.operation_id==p.operation_id
                          and result.amount_inr==Decimal(p.draft.amount) and result.transaction_id is not None)
                    _must(result.deduplicated==bool(old) and attempted!=bool(old))
                    await session.flush()  # includes pending compiler audit marker
                    current,rows=await self._snapshot(session,lease)
                    _must(len(rows)==1 and rows[0].id==result.transaction_id and current.now<p.expires_at)
                    txn=rows[0];ref=_ref(txn)
                    _must(await compiler._same_compiler_commit(session,owner,txn,payload,Decimal(p.draft.amount)))
                    links=await _links(session,owner,txn);edges=await _edges(session,owner,txn.id)
                    evidence=Evidence((CurrentScope(owner,scope,True),),(ref,),links,(),edges)
                    origin=Origin.EXACT_EXISTING_RECEIPT if result.deduplicated else Origin.NEW_ROW_IN_THIS_UNIT
                    rail=planner.RailReceipt(actor.unit,WriterOutcome(origin,ref),evidence)
                    aid=uuid4();plan=planner.after_rail(lease,locked,current,rail,audit_id=aid)
                    if plan.result=="sidecar_and_audit_intent":
                        await self._write_link(session,lease,plan,txn,current.now,aid)
                    else:
                        _must(result.deduplicated and plan.result=="no_attribution_writes" and not plan.steps)
                    # Exact complete post-write recheck. No legacy link repair,
                    # invalid/ambiguous/unlinked replay or reversed status can
                    # be upgraded into a recorded scoped expense.
                    await session.flush()
                    final,final_rows=await self._snapshot(session,lease)
                    expected_link=ExpenseLink(owner,ref.transaction_id,scope)
                    _must(final.history==locked.history and final.now>=current.now and final.now<p.expires_at
                          and len(final_rows)==1 and _ref(final_rows[0])==ref
                          and await _links(session,owner,final_rows[0])==(LinkRecord(expected_link,(expected_link,)),)
                          and not await _edges(session,owner,ref.transaction_id)
                          and await compiler._same_compiler_commit(session,owner,final_rows[0],payload,Decimal(p.draft.amount)))
                    record=_receipt(p,final_rows[0],dedup=result.deduplicated,budget=_budget_receipt(result))
                except BaseException as exc:
                    try:await tx.rollback()
                    except Exception:
                        if isinstance(exc,Exception):return UNKNOWN if attempted else HELD
                        raise exc from None
                    if not isinstance(exc,Exception):raise
                    return HELD
                try:
                    await tx.commit()
                    ack=True
                except Exception:
                    return UNKNOWN if attempted else HELD
            return ExpenseOutcome("recorded",record) if ack and record is not None else HELD
        except Exception:
            return ExpenseOutcome("recorded",record) if ack and record is not None else (UNKNOWN if attempted else HELD)

    async def status(self,*,owner,preview:SignedExpensePreview):
        """Read-only exact original active scope/op proof; no retry or renewal.

        Preview expiry itself does not erase an already recorded receipt, but
        the original selection must still be active and the exact compiler and
        link markers present. Reversed or unproven records are held.
        """
        if not self._ready() or not self._signer.verify(owner=owner,preview=preview):
            return HELD
        scope=preview.draft.scope
        payload=_payload(preview)
        try:
            async with self._read(owner,scope) as session:
                await _scope_snapshot(session,owner,scope)
                rows=await _operation(session,owner,preview.operation_id)
                _must(len(rows)==1)
                txn=rows[0];ref=_ref(txn)
                link=ExpenseLink(owner,ref.transaction_id,scope)
                _must(await compiler._same_compiler_commit(session,owner,txn,payload,Decimal(preview.draft.amount))
                      and await _links(session,owner,txn)==(LinkRecord(link,(link,)),)
                      and not await _edges(session,owner,ref.transaction_id))
                # Same repeatable-read snapshot, fresh authoritative clock.
                await _scope_snapshot(session,owner,scope)
                return ExpenseOutcome("observed",_receipt(preview,txn,dedup=True,budget=None))
        except Exception:
            return HELD

