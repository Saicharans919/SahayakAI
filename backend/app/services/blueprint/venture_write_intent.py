"""Compile-only protocol design. No executor, transaction, privileges, storage or migration.

The trusted adapter/role and installed schema required by this contract DO NOT exist here.
None of the evidence below is a request DTO. A digest identifies a separately inspected
checkpoint; it does not authenticate its author or prove a database actually enforces it.
"""
import json
import re
from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
from uuid import UUID

from sqlalchemy import column, func, select, table, text
from sqlalchemy.dialects import postgresql as pg

from . import venture_storage_preview as store
from .venture_attribution import (
    CurrentScope,
    Evidence,
    LinkRecord,
    Origin,
    ScopeRef,
    TransactionRef,
    Verdict,
    WriterOutcome,
    _audited,
    plan_attribution,
)

BASE_CHECKS = frozenset({"schema_owner_transaction_unique", "owner_operation_unique", "exact_sidecar_composite_fks",
                         "immutable_selection_history", "one_link_one_dedicated_audit", "complete_owner_evidence",
                         "checked_writer_and_lock_privileges", "same_unit_expense_rail"})
REV_CHECKS = frozenset({"same_unit_internal_reversal", "all_reversal_writers_serialized", "owner_target_unique_edge"})
# Selection is its own narrow authority. Do not certify money/attribution
# rail facts merely to obtain an explicit non-financial visit.
SELECTION_CHECKS = frozenset({"exact_identity_selection_constraints", "complete_owner_catalogue_history",
    "narrow_selector_append_and_lock", "authenticated_role_and_local_guc", "authoritative_transaction_clock"})
# Stronger expense-specific writer proof. A selection-only or older compile
# preview checkpoint cannot opt into the actual append-only money rail.
EXPENSE_CHECKS = BASE_CHECKS | frozenset({"read_committed_owner_ledger_lock","scoped_expense_preview_hmac",
    "reserved_expense_mutual_commit_guard","exact_writer_direct_membership"})
_EXPENSE_OP = re.compile(r"vexp1_[0-9a-f]{32}")
_U64 = re.compile(r"[0-9a-f]{64}")
# Read preview's audit mirror intentionally omits created_at. Emit a local insert-only
# clause with the REAL required ID and timezone-aware created_at. No table registration.
_AUDIT_INSERT = table(store._AUDIT.name, *(column(c.name,c.type) for c in store._AUDIT.c),
                      column("created_at",store._T))


@dataclass(frozen=True, slots=True)
class Checkpoint:
    identity: UUID
    observations: tuple[tuple[str,str], ...]  # named evidence with independent report SHA256

    def digest(self):
        return sha256(json.dumps(["venture-writer-checkpoint-v1",str(self.identity),sorted(self.observations)],
                                 ensure_ascii=True,separators=(",",":")).encode()).hexdigest()


@dataclass(frozen=True, slots=True)
class Actor:
    unit: UUID
    owner: UUID
    chosen_venture: UUID


@dataclass(frozen=True, slots=True)
class Intent:
    kind: str                       # deliberate select / revoke / expense / reversal
    scope: ScopeRef
    operation: str | None = None    # existing owner-wide operation, never regenerated
    target: UUID | None = None      # original expense only for reversal


@dataclass(frozen=True, slots=True)
class SQLShape:
    phase: str
    sql: str
    parameters: tuple[tuple[str,object], ...]


def _compile(name, stmt):
    result = stmt.compile(dialect=pg.dialect())
    return SQLShape(name,str(result),tuple(sorted(result.params.items())))


@dataclass(frozen=True, slots=True)
class Lease:
    actor: Actor
    request: Intent
    checkpoint: str
    locks: tuple[SQLShape, ...]


def _uuid(x):
    return isinstance(x,UUID)


def _time(t):
    return isinstance(t,datetime) and t.utcoffset() is not None


def _revision(x):
    return type(x) is int and 1 <= x <= 2**63-1


def prepare(actor: Actor, request: Intent, observed: Checkpoint | None, *, approved_pin: str | None):
    """Only a separately configured trusted pin may be used; no default or public grant."""
    if observed is None or not _uuid(observed.identity) or not all(
        isinstance(k,str) and isinstance(v,str) and _U64.fullmatch(v) for k,v in observed.observations
    ):
        return None
    names={k for k,_ in observed.observations}
    selection_only = request.kind in ("select","revoke") and names == SELECTION_CHECKS
    expense_only = request.kind == "expense" and names == EXPENSE_CHECKS
    legacy_full = BASE_CHECKS <= names and not names-BASE_CHECKS-REV_CHECKS
    if (observed.digest()!=approved_pin or len(names)!=len(observed.observations) or not (selection_only or expense_only or legacy_full)
            or not all(_uuid(x) for x in (actor.unit,actor.owner,actor.chosen_venture))
            or not isinstance(request.scope,ScopeRef) or not _uuid(request.scope.selection_id)
            or request.scope.venture_id!=actor.chosen_venture or not _revision(request.scope.version)):
        return None
    req=request;v,s,tx=store._V,store._S,store._TX
    if req.kind not in ("select","revoke","expense","reversal"): return None
    if req.kind in ("select","revoke"):
        if req.operation is not None or req.target is not None: return None
    elif not isinstance(req.operation,str) or not req.operation.strip() or len(req.operation)>120: return None
    if req.kind=="select" and req.scope.version!=1: return None
    if req.kind=="reversal":
        if (not _uuid(req.target) or "same_unit_internal_reversal" not in names
                or not names & {"all_reversal_writers_serialized","owner_target_unique_edge"}): return None
    elif req.target is not None: return None
    scope=req.scope
    if expense_only and (scope.version!=1 or not _EXPENSE_OP.fullmatch(req.operation)):
        return None
    steps=[("venture", select(v.c.venture_id).where(v.c.founder_id==actor.owner,v.c.venture_id==actor.chosen_venture)),
           ("selection_root",select(s.c.selection_id).where(s.c.founder_id==actor.owner,s.c.venture_id==actor.chosen_venture,
                                                           s.c.selection_id==scope.selection_id,s.c.selection_version==1))]
    if req.operation is not None:
        steps.append(("owner_operation",select(tx.c.id).where(tx.c.founder_id==actor.owner,tx.c.operation_id==req.operation)))
    if req.target is not None:
        steps.append(("target_expense",select(tx.c.id).where(tx.c.founder_id==actor.owner,tx.c.id==req.target)))
    # Missing selection/operation has no row lock. Venture lock and DB UNIQUE constraints,
    # never SELECT absence or a generated replacement key, arbitrate new first writes.
    if expense_only:
        from app.core.ledger import owner_ledger_lock_key
        # The existing append-only semantic rail requires READ COMMITTED and
        # this owner-wide xact lock before any row/evidence reads. No UPDATE
        # privilege is needed on ledger rows for the exact operation read.
        owner_lock=text("SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))").bindparams(
            lock_key=owner_ledger_lock_key(actor.owner))
        scoped=tuple(_compile(n,stmt if n=="owner_operation" else stmt.with_for_update()) for n,stmt in steps)
        return Lease(actor,req,approved_pin,(_compile("owner_ledger",owner_lock),)+scoped)
    return Lease(actor,req,approved_pin,tuple(_compile(n,stmt.with_for_update()) for n,stmt in steps))


@dataclass(frozen=True, slots=True)
class Version:
    owner: UUID
    ref: ScopeRef
    state: str
    issued_at: datetime
    expires_at: datetime


@dataclass(frozen=True, slots=True)
class Recheck:
    """Trusted after-lock observations from the SAME authenticated database unit, not flags."""
    actor: Actor
    checkpoint: str
    locked_in_order: tuple[str,...]
    now: datetime
    venture_rows: tuple[tuple[UUID,UUID],...]
    history: tuple[Version,...]              # complete owner+selection history ordered ascending
    previous_operation: tuple[TransactionRef,...] = ()
    targets: tuple[TransactionRef,...] = ()
    target_links: tuple[LinkRecord,...] = ()
    reverse_edges: tuple[TransactionRef,...] = ()


@dataclass(frozen=True, slots=True)
class Plan:
    result: str
    steps: tuple[SQLShape,...] = ()


HOLD=Plan("hold_no_intent")


def _common(lease,snap):
    a,r=lease.actor,lease.request
    return (snap.actor==a and snap.checkpoint==lease.checkpoint and _time(snap.now)
            and snap.locked_in_order==tuple(x.phase for x in lease.locks)
            and snap.venture_rows==((a.owner,a.chosen_venture),)
            and all(row.owner==a.owner and row.operation_id==r.operation for row in snap.previous_operation)
            and len(snap.previous_operation)<=1)


def _active(lease,snap):
    a,r=lease.actor,lease.request
    if not snap.history: return False
    last=None
    for i,ver in enumerate(snap.history,1):
        if (ver.owner!=a.owner or ver.ref!=ScopeRef(a.chosen_venture,r.scope.selection_id,i)
                or not _revision(ver.ref.version) or ver.state!="active" or not _time(ver.issued_at)
                or not _time(ver.expires_at) or not ver.issued_at<ver.expires_at
                or (last is not None and ver.issued_at<last)): return False
        last=ver.issued_at
    v=snap.history[-1]
    return v.ref==r.scope and v.issued_at<=snap.now<v.expires_at


def _matching_target(lease,snap):
    a,r=lease.actor,lease.request
    if len(snap.targets)!=1 or len(snap.target_links)!=1: return False
    target=snap.targets[0]; link=snap.target_links[0]
    if not (target.owner==a.owner and target.transaction_id==r.target and target.kind=="expense"
            and target.stored_status=="committed" and target.reverses_id is None and target.operation_id!=r.operation
            and _audited(link,a.owner,r.target) and link.link.scope.venture_id==a.chosen_venture): return False
    if not snap.previous_operation: return not snap.reverse_edges
    old=snap.previous_operation[0]
    return (old.kind=="reversal" and old.stored_status=="reversed" and old.reverses_id==r.target
            and old.transaction_id!=r.target and snap.reverse_edges==(old,))


def after_lock(lease: Lease, snap: Recheck, *, expires_at: datetime | None = None):
    if not _common(lease,snap): return HOLD
    a,r=lease.actor,lease.request
    if r.kind!="reversal" and (snap.targets or snap.target_links or snap.reverse_edges): return HOLD
    if r.kind=="select":
        if snap.history or snap.previous_operation or not _time(expires_at) or not snap.now<expires_at: return HOLD
        rev,state,expiry=1,"active",expires_at
    else:
        if expires_at is not None or not _active(lease,snap): return HOLD
        if r.kind=="revoke":
            if snap.previous_operation or r.scope.version==2**63-1: return HOLD
            rev,state,expiry=r.scope.version+1,"revoked",snap.history[-1].expires_at
        else:
            if snap.previous_operation and snap.previous_operation[0].kind!=r.kind: return HOLD
            if r.kind=="reversal" and not _matching_target(lease,snap): return HOLD
            return Plan("existing_same_unit_rail_must_verify")
    stmt=store._S.insert().values(founder_id=a.owner,venture_id=a.chosen_venture,selection_id=r.scope.selection_id,
             selection_version=rev,root_version=1,scope_state=state,issued_at=snap.now,expires_at=expiry)
    return Plan("selection_intent",(_compile("append_selection_revision",stmt),))


@dataclass(frozen=True, slots=True)
class RailReceipt:
    """Result from an EXISTING semantic writer, not an operation-ID-only lookup or caller assertion."""
    unit: UUID
    result: WriterOutcome
    evidence: Evidence


def after_rail(lease: Lease, locked: Recheck, current: Recheck, rail: RailReceipt, *, audit_id: UUID | None = None):
    """Future adapter must roll back its scoped command on any hold/error; never issue a financial write here."""
    if (after_lock(lease,locked).result!="existing_same_unit_rail_must_verify" or not _common(lease,current)
            or not _active(lease,current) or current.now<locked.now or current.history!=locked.history
            or current.targets!=locked.targets or current.target_links!=locked.target_links
            or rail.unit!=lease.actor.unit):
        return HOLD
    a,r=lease.actor,lease.request
    result,e=rail.result,rail.evidence;row=result.transaction
    if (current.previous_operation!=(row,) or current.reverse_edges!=((row,) if r.kind=="reversal" else ())
            or r.kind!=row.kind or e.selections!=(CurrentScope(a.owner,r.scope,True),)
            or (r.kind=="reversal" and (row.reverses_id!=r.target or e.target_expenses!=locked.targets
                                        or e.expense_links!=locked.target_links))): return HOLD
    if result.origin is Origin.NEW_ROW_IN_THIS_UNIT:
        if locked.previous_operation: return HOLD
    elif result.origin is Origin.EXACT_EXISTING_RECEIPT:
        # A concurrent insert after an absence must restart the whole unit and recheck. Do not
        # convert an INSERT/UNIQUE exception or late winner into a successful retry.
        if locked.previous_operation!=(row,): return HOLD
    else: return HOLD
    verdict=plan_attribution(a.owner,r.scope,r.operation,result,e)
    if verdict.verdict in (Verdict.ALREADY_LINKED,Verdict.SAME_VENTURE_REVERSAL):
        return Plan("no_attribution_writes")
    if verdict.verdict is not Verdict.PROPOSE_EXPENSE_LINK or not _uuid(audit_id): return HOLD
    link=verdict.proposal
    stmt=store._L.insert().values(founder_id=link.owner,transaction_id=link.transaction_id,
         venture_id=link.scope.venture_id,selection_id=link.scope.selection_id,selection_version=link.scope.version)
    marker=_AUDIT_INSERT.insert().values(id=audit_id,created_at=current.now,founder_id=a.owner,
         event_type="venture_expense_linked_v1",entity_type="venture_expense_link",entity_id=str(row.transaction_id),
         operation_id=row.operation_id,payload_json=func.jsonb_build_object(
             "venture_id",str(link.scope.venture_id),"selection_id",str(link.scope.selection_id),
             "selection_version",link.scope.version))
    return Plan("sidecar_and_audit_intent",(_compile("insert_expense_link",stmt),_compile("insert_link_audit",marker)))


def check_effect_counts(plan: Plan, results: tuple[tuple[str,int],...]):
    """Only an outer DB transaction owned by the future writer may commit or roll back."""
    phases={"selection_intent":("append_selection_revision",),"no_attribution_writes":(),
            "sidecar_and_audit_intent":("insert_expense_link","insert_link_audit")}.get(plan.result)
    if phases is None or tuple(s.phase for s in plan.steps)!=phases:
        return "outer_rollback_required"
    expected=tuple((phase,1) for phase in phases)
    if any(type(count) is not int for _,count in results) or results!=expected:
        return "outer_rollback_required"
    return "outer_transaction_still_must_confirm"
