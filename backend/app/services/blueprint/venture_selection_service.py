"""Dormant selection service: a single explicit visit, not a public API or a venture creator.

The trusted repository must bind the authenticated owner, the approved installed-schema/
privilege/complete-read checkpoint, a fresh transaction and the authoritative database clock.
There is no actual repository, feature activation, DB access or grant here. Complete reads
must include all owner+selection rows (including competing venture/version rows) despite RLS.
The default is disabled. Never construct owner or checkpoint authority from request fields.
"""
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal, Protocol
from uuid import UUID, uuid4

from sqlalchemy import func, select

from . import venture_storage_preview as storage
from . import venture_write_intent as planner
from .venture_attribution import ScopeRef

VISIT_LIFETIME = timedelta(minutes=15)


@dataclass(frozen=True, slots=True)
class Completion:
    actor: planner.Actor
    checkpoint: str
    result: Literal["committed", "rolled_back"]


class Unit(Protocol):
    @property
    def actor(self) -> planner.Actor: ...
    @property
    def checkpoint(self) -> str: ...
    @property
    def completion(self) -> Completion | None: ...
    async def fetch(self, step: planner.SQLShape) -> tuple[tuple[object, ...], ...]: ...
    async def append(self, step: planner.SQLShape) -> int: ...


class Repository(Protocol):
    def transaction(self, actor: planner.Actor, checkpoint: str) -> AbstractAsyncContextManager[Unit]: ...


@dataclass(frozen=True, slots=True)
class SelectionReceipt:
    # Stored state/expiry, not current permission. A later caller must recheck.
    scope: ScopeRef
    state: Literal["active", "revoked"]
    issued_at: datetime
    expires_at: datetime


@dataclass(frozen=True, slots=True)
class Outcome:
    status: Literal["held", "recorded", "unknown_completion"]
    receipt: SelectionReceipt | None = None


HELD = Outcome("held")
UNKNOWN = Outcome("unknown_completion")


class _Hold(Exception):
    """Do not commit an incomplete checked command. No private details leave the service."""


def _uuid(value):
    return type(value) is UUID and value.int != 0


def _time(value):
    return type(value) is datetime and value.utcoffset() is not None


def _must(ok):
    if not ok:
        raise _Hold()


def _current(unit, lease):
    _must(unit.actor == lease.actor and unit.checkpoint == lease.checkpoint and unit.completion is None)


def _history_step(lease):
    s = storage._S
    columns = (s.c.founder_id, s.c.venture_id, s.c.selection_id, s.c.selection_version,
               s.c.root_version, s.c.scope_state, s.c.issued_at, s.c.expires_at)
    # Deliberately owner+selection, not owner+venture+selection or latest/limit.
    # A conflicting binding or terminal historical row must not disappear.
    stmt = (select(*columns)
            .where(s.c.founder_id == lease.actor.owner, s.c.selection_id == lease.request.scope.selection_id)
            .order_by(s.c.selection_version.asc()))
    return planner._compile("complete_selection_history", stmt)


_CLOCK = planner._compile("server_clock", select(func.pg_catalog.clock_timestamp()))


def _clock_value(clock):
    _must(type(clock) is tuple and len(clock)==1 and type(clock[0]) is tuple
          and len(clock[0])==1 and _time(clock[0][0]))
    return clock[0][0]


def _versions(rows):
    _must(type(rows) is tuple)
    out = []
    for row in rows:
        _must(type(row) is tuple and len(row) == 8)
        owner, venture, selection_id, revision, root, state, start, expiry = row
        _must(all(_uuid(i) for i in (owner, venture, selection_id))
              and type(revision) is int and 1 <= revision <= 2**63-1 and type(root) is int and root == 1
              and type(state) is str and state in ("active","revoked") and _time(start) and _time(expiry)
              and start < expiry)
        out.append(planner.Version(owner, ScopeRef(venture,selection_id,revision), state,start,expiry))
    return tuple(out)


def _completion(unit, lease, state):
    if unit is None:
        return False
    try:
        return (unit.actor == lease.actor and unit.checkpoint == lease.checkpoint
                and type(unit.completion) is Completion
                and unit.completion == Completion(lease.actor,lease.checkpoint,state))
    except Exception:
        return False


class SelectionService:
    """One deliberately selected pre-existing venture per issued selection ID.

    No creation, global latest choice, renewal, auto-retry or silent rebinding.
    Methods' owner parameter is for an already authenticated server actor only.
    A caller losing an acknowledgement must not treat a fresh ID as recovery.
    This service is intentionally not mounted by the application.
    """
    def __init__(self, repository: Repository, *, enabled: bool = False,
                 checkpoint: planner.Checkpoint | None = None, approved_pin: str | None = None):
        self._repo = repository
        self._enabled = enabled is True
        self._checkpoint = checkpoint
        self._pin = approved_pin

    async def issue(self, *, owner: UUID, venture: UUID) -> Outcome:
        if not self._enabled or not _uuid(owner) or not _uuid(venture):
            return HELD
        return await self._perform(owner, ScopeRef(venture,uuid4(),1), "select")

    async def revoke(self, *, owner: UUID, scope: ScopeRef) -> Outcome:
        if not self._enabled or not _uuid(owner) or type(scope) is not ScopeRef:
            return HELD
        return await self._perform(owner, scope, "revoke")

    async def _perform(self, owner, scope, kind):
        actor = planner.Actor(uuid4(),owner,scope.venture_id)
        if (not _uuid(actor.unit) or not _uuid(scope.venture_id) or not _uuid(scope.selection_id)
                or actor.unit == scope.selection_id or type(scope.version) is not int
                or not 1 <= scope.version <= 2**63-1):
            return HELD
        try:
            lease = planner.prepare(actor,planner.Intent(kind,scope),self._checkpoint,approved_pin=self._pin)
        except Exception:
            return HELD
        if lease is None:
            return HELD  # Zero repository interactions on missing/invalid independent gates.

        unit = None
        attempted = False
        receipt = None
        try:
            async with self._repo.transaction(actor,lease.checkpoint) as unit:
                _current(unit,lease)
                _must(tuple(x.phase for x in lease.locks) == ("venture","selection_root"))
                roots = await unit.fetch(lease.locks[0])
                _must(type(roots) is tuple and roots == ((scope.venture_id,),))
                _current(unit,lease)
                root = await unit.fetch(lease.locks[1])
                _must(type(root) is tuple and root == (() if kind=="select" else ((scope.selection_id,),)))
                _current(unit,lease)
                history = _versions(await unit.fetch(_history_step(lease)))
                _current(unit,lease)
                now = _clock_value(await unit.fetch(_CLOCK))
                _current(unit,lease)
                expiry = now+VISIT_LIFETIME if kind=="select" else None
                observed = planner.Recheck(actor,lease.checkpoint,tuple(x.phase for x in lease.locks),
                                           now,((owner,scope.venture_id),),history)
                plan = planner.after_lock(lease,observed,expires_at=expiry)
                _must(plan.result=="selection_intent" and len(plan.steps)==1
                      and plan.steps[0].phase=="append_selection_revision")
                next_ref = ScopeRef(scope.venture_id,scope.selection_id,
                                    1 if kind=="select" else scope.version+1)
                row = planner.Version(owner,next_ref,"active" if kind=="select" else "revoked",
                                      now,expiry if kind=="select" else history[-1].expires_at)
                _current(unit,lease)
                attempted = True
                count = await unit.append(plan.steps[0])
                _must(planner.check_effect_counts(plan,((plan.steps[0].phase,count),))
                      == "outer_transaction_still_must_confirm")
                _current(unit,lease)
                # No upgrading a row count alone into a receipt. Confirm the exact
                # prior immutable history plus the one appended row in this same unit.
                _must(_versions(await unit.fetch(_history_step(lease))) == history+(row,))
                _current(unit,lease)
                confirmed_at = _clock_value(await unit.fetch(_CLOCK))
                _must(now <= confirmed_at < row.expires_at)
                _current(unit,lease)
                receipt = SelectionReceipt(row.ref,row.state,row.issued_at,row.expires_at)
        except Exception:
            # Propagated to repository's context manager first. A lost commit ACK
            # or absent rollback evidence is UNKNOWN rather than a claim of rollback.
            return UNKNOWN if attempted and not _completion(unit,lease,"rolled_back") else HELD
        if receipt is not None and _completion(unit,lease,"committed"):
            return Outcome("recorded",receipt)
        return UNKNOWN if attempted and not _completion(unit,lease,"rolled_back") else HELD
