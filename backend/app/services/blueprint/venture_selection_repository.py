"""Staged SQLAlchemy adapter for the existing explicit selection service.

No factory is constructed or registered here. Activation requires the staged
role/schema proof and two separately provisioned trusted session factories.
Only server-authenticated UUIDs may reach these methods. No finance/link reads.
"""
import re
from contextlib import asynccontextmanager
from uuid import UUID

from sqlalchemy import func, select, text

from . import venture_selection_service as service
from . import venture_storage_preview as storage
from . import venture_write_intent as planner
from .venture_attribution import ScopeRef
from .venture_definer_boundary import RUNTIME_NO_DEFINER_EXECUTE

READER = "sahayak_venture_reader"
SELECTOR = "sahayak_venture_selector"
MAX_CATALOGUE = 100
_FIELDS = ("founder_id","venture_id","selection_id","selection_version","root_version",
           "scope_state","issued_at","expires_at")
_SEQUENCE = ("venture","selection_root","complete_selection_history","server_clock",
             "append_selection_revision","complete_selection_history","server_clock")
_SCHEMA = {"schema_translate_map": {None: "public"}}
_ROLES = """
SELECT current_user::text = :role AND session_user::text <> 'sahayak_app'
  AND EXISTS (SELECT 1 FROM pg_catalog.pg_roles r
              WHERE r.rolname=current_user AND NOT r.rolcanlogin AND NOT r.rolinherit
                AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreatedb
                AND NOT r.rolcreaterole AND NOT r.rolreplication
                AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid))
  AND EXISTS (SELECT 1 FROM pg_catalog.pg_roles r
              WHERE r.rolname=session_user AND r.rolcanlogin AND NOT r.rolinherit
                AND NOT r.rolsuper AND NOT r.rolbypassrls
                AND NOT r.rolcreatedb AND NOT r.rolcreaterole AND NOT r.rolreplication
                AND (SELECT pg_catalog.count(*) FROM pg_catalog.pg_auth_members m
                     WHERE m.member=r.oid)=1
                AND EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m
                    JOIN pg_catalog.pg_roles granted ON granted.oid=m.roleid
                    WHERE m.member=r.oid AND granted.rolname=CAST(:role AS name)
                      AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option))
  AND pg_catalog.pg_has_role(session_user, CAST(:role AS name), 'MEMBER')
  AND NOT pg_catalog.pg_has_role(session_user, CAST(:other AS name), 'MEMBER')
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r
                  WHERE r.rolname='sahayak_app' AND
                  (pg_catalog.pg_has_role(r.oid, CAST(:role AS name), 'MEMBER')
                   OR pg_catalog.pg_has_role(session_user,r.oid,'MEMBER'))) 
  AND pg_catalog.current_setting('row_security') = 'on'
  AND pg_catalog.current_setting('app.current_founder_id', true) = :owner
  AND pg_catalog.current_setting('app.current_venture_id', true) = :venture
""" + RUNTIME_NO_DEFINER_EXECUTE
_SET_SCOPE = """SELECT pg_catalog.set_config('app.current_founder_id', :owner, true),
                        pg_catalog.set_config('app.current_venture_id', :venture, true)"""


class RepositoryHold(RuntimeError):
    """No raw details, no retry, no privilege or database repair."""


def _must(ok):
    if not ok:
        raise RepositoryHold("venture selection held")


def _valid_owner(x):
    return type(x) is UUID and x.int != 0


def _valid_scope(s):
    return (type(s) is ScopeRef and _valid_owner(s.venture_id) and _valid_owner(s.selection_id)
            and type(s.version) is int and 1 <= s.version <= 2**63-1)


def _valid_checkpoint(cp, pin):
    try:
        names={k for k,v in cp.observations}
        return (type(cp) is planner.Checkpoint and _valid_owner(cp.identity)
                and names == planner.SELECTION_CHECKS and len(cp.observations)==len(names)
                and all(type(k) is str and type(v) is str and re.fullmatch("[0-9a-f]{64}",v)
                        for k,v in cp.observations)
                and type(pin) is str and cp.digest()==pin)
    except (AttributeError, TypeError, ValueError):
        return False


def _native(cell):
    # asyncpg exposes a typed UUID subclass; normalize only actual UUID objects,
    # never parse caller-controlled or arbitrary database text into authority.
    return UUID(bytes=cell.bytes) if isinstance(cell, UUID) and type(cell) is not UUID else cell


async def _rows(session, stmt):
    result=await session.execute(stmt, execution_options=_SCHEMA)
    return tuple(tuple(_native(v) for v in row) for row in result.all())


async def _bind(session, role, owner, venture=None):
    _must(role in (READER, SELECTOR) and _valid_owner(owner)
          and (venture is None if role==READER else _valid_owner(venture)))
    # Fixed role text; no role names, SQL, owner GUC or login from a request.
    await session.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ " +
                               ("READ ONLY" if role==READER else "READ WRITE")))
    await session.execute(text("SET LOCAL ROLE " + role))
    await session.execute(text("SET LOCAL search_path = pg_catalog, public, pg_temp"))
    await session.execute(text("SET LOCAL row_security = on"))
    params={"owner":str(owner),"venture":str(venture) if venture is not None else ""}
    await session.execute(text(_SET_SCOPE),params)
    check=await session.execute(text(_ROLES),
        {**params,"role":role,"other":SELECTOR if role==READER else READER})
    _must(check.scalar_one() is True)


def _venture(owner,venture,*,lock):
    v=storage._V
    stmt=select(v.c.venture_id).where(v.c.founder_id==owner,v.c.venture_id==venture)
    return stmt.with_for_update() if lock else stmt


def _root(owner,venture,selection):
    s=storage._S
    return select(s.c.selection_id).where(s.c.founder_id==owner,s.c.venture_id==venture,
        s.c.selection_id==selection,s.c.selection_version==1).with_for_update()


def _history(owner,selection):
    s=storage._S
    return (select(*(s.c[k] for k in _FIELDS))
            .where(s.c.founder_id==owner,s.c.selection_id==selection)
            .order_by(s.c.selection_version.asc()))


def _clock():
    return select(func.pg_catalog.clock_timestamp())


class _SelectionUnit:
    """Strict implementation of the existing Unit protocol; no string SQL execution."""
    def __init__(self, session, actor, checkpoint):
        self._session=session
        self.actor=actor
        self.checkpoint=checkpoint
        self.completion=None
        self._pos=0
        self._selection=None
        self._history_before=None
        self._now=None

    def _step(self, step, stmt):
        _must(type(step) is planner.SQLShape and self.completion is None and
              self._pos<len(_SEQUENCE) and _SEQUENCE[self._pos]==step.phase and
              step==planner._compile(step.phase, stmt))
        self._pos+=1

    async def fetch(self, step):
        _must(type(step) is planner.SQLShape)
        o,v=self.actor.owner,self.actor.chosen_venture
        if step.phase=="venture":
            stmt=_venture(o,v,lock=True)
        elif step.phase=="selection_root":
            sid=dict(step.parameters).get("selection_id_1")
            _must(_valid_owner(sid) and sid != self.actor.unit and self._selection is None)
            self._selection=sid
            stmt=_root(o,v,sid)
        elif step.phase=="complete_selection_history":
            _must(_valid_owner(self._selection))
            stmt=_history(o,self._selection)
        elif step.phase=="server_clock":
            stmt=_clock()
        else:
            raise RepositoryHold("venture selection held")
        self._step(step,stmt)
        rows=await _rows(self._session,stmt)
        if self._pos==3:
            self._history_before=service._versions(rows)
        if self._pos==4:
            self._now=service._clock_value(rows)
        return rows

    async def append(self,step):
        _must(type(step) is planner.SQLShape and self._pos==4 and self._history_before is not None
              and service._time(self._now))
        p=dict(step.parameters)
        _must(len(p)==len(step.parameters) and set(p)==set(_FIELDS)
              and p["founder_id"]==self.actor.owner and p["venture_id"]==self.actor.chosen_venture
              and p["selection_id"]==self._selection and type(p["root_version"]) is int and p["root_version"]==1
              and type(p["selection_version"]) is int and p["issued_at"]==self._now
              and service._time(p["expires_at"]) and p["issued_at"] < p["expires_at"])
        old=self._history_before
        if p["selection_version"]==1:
            _must(not old and p["scope_state"]=="active" and p["expires_at"]==self._now+service.VISIT_LIFETIME)
        elif p["selection_version"]==2:
            expect=ScopeRef(self.actor.chosen_venture,self._selection,1)
            _must(len(old)==1 and old[0].owner==self.actor.owner and old[0].ref==expect
                  and old[0].state=="active" and old[0].issued_at<=self._now<old[0].expires_at
                  and p["scope_state"]=="revoked" and p["expires_at"]==old[0].expires_at)
        else:
            raise RepositoryHold("venture selection held")
        stmt=storage._S.insert().values(**p)
        self._step(step,stmt)
        result=await self._session.execute(stmt, execution_options=_SCHEMA)
        return result.rowcount

    def complete(self):
        _must(self._pos==len(_SEQUENCE) and self.completion is None)


class SQLAlchemyVentureRepository:
    """No defaults; separately approved deployment injects two session factories.

    The permission checkpoint is independent deployment evidence, not request
    input. No real role is assumed merely because code or DDL exists.
    """
    def __init__(self, *, reader_factory, selector_factory, checkpoint, approved_pin):
        _must(callable(reader_factory) and callable(selector_factory) and reader_factory is not selector_factory
              and _valid_checkpoint(checkpoint,approved_pin))
        self._reader=reader_factory
        self._selector=selector_factory
        self._checkpoint=checkpoint
        self._pin=approved_pin

    def selection_service(self):
        """Explicit registered server composition, with no new authority or settings lookup."""
        if not _valid_checkpoint(self._checkpoint,self._pin):
            return None
        return service.SelectionService(self,enabled=True,checkpoint=self._checkpoint,approved_pin=self._pin)

    @asynccontextmanager
    async def transaction(self, actor, checkpoint):
        _must(type(actor) is planner.Actor and all(_valid_owner(x) for x in (actor.unit,actor.owner,actor.chosen_venture))
              and checkpoint==self._pin and _valid_checkpoint(self._checkpoint,self._pin))
        async with self._selector() as session:
            tx=await session.begin()
            unit=_SelectionUnit(session,actor,checkpoint)
            try:
                await _bind(session,SELECTOR,actor.owner,actor.chosen_venture)
                yield unit
                unit.complete()
            except BaseException:
                # If rollback acknowledgement itself fails, completion stays
                # None. Never upgrade an ambiguous commit or cancellation.
                await tx.rollback()
                unit.completion=service.Completion(actor,checkpoint,"rolled_back")
                raise
            else:
                await tx.commit()
                unit.completion=service.Completion(actor,checkpoint,"committed")

    @asynccontextmanager
    async def _read(self,owner):
        _must(_valid_owner(owner) and _valid_checkpoint(self._checkpoint,self._pin))
        async with self._reader() as session:
            tx=await session.begin()
            try:
                await _bind(session,READER,owner)
                yield session
            finally:
                # Explicitly close read-only transaction; no commit authority.
                await tx.rollback()

    async def catalogue(self, *, owner):
        """Owner's existing opaque identity IDs only. None=held, ()=verified empty."""
        try:
            async with self._read(owner) as session:
                v=storage._V
                stmt=select(v.c.founder_id,v.c.venture_id).where(v.c.founder_id==owner).order_by(v.c.venture_id.asc()).limit(MAX_CATALOGUE+1)
                rows=await _rows(session,stmt)
                _must(len(rows)<=MAX_CATALOGUE and all(len(row)==2 and row[0]==owner and
                      _valid_owner(row[1]) for row in rows))
                ids=tuple(row[1] for row in rows)
                _must(len(set(ids))==len(ids) and tuple(sorted(ids))==ids)
                return ids
        except Exception:
            return None

    async def read_selection(self, *, owner, scope):
        """Exact current visit snapshot only; no implicit latest/global selection.

        Receipt is historical immediately after transaction; writers must recheck
        their own current authority under locks. No amounts or legacy guessing.
        """
        if not _valid_scope(scope) or not _valid_owner(owner):
            return None
        try:
            async with self._read(owner) as session:
                roots=await _rows(session,_venture(owner,scope.venture_id,lock=False))
                _must(roots==((scope.venture_id,),))
                rows=service._versions(await _rows(session,_history(owner,scope.selection_id)))
                now=service._clock_value(await _rows(session,_clock()))
                _must(len(rows)==1 and scope.version==1)
                r=rows[0]
                _must(r.owner==owner and r.ref==scope and r.state=="active"
                      and r.issued_at<=now<r.expires_at)
                return service.SelectionReceipt(r.ref,r.state,r.issued_at,r.expires_at)
        except Exception:
            return None
