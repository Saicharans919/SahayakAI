"""Exercise exact SQLAlchemy repository + existing service with synthetic sessions only."""
import asyncio
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from uuid import UUID

import pytest

from app.services.blueprint import venture_selection_repository as repo
from app.services.blueprint import venture_selection_service as svc
from app.services.blueprint import venture_write_intent as plan
from app.services.blueprint.venture_attribution import ScopeRef

O,V,W,F,X,S=(UUID(int=i) for i in range(1,7))
NOW=datetime(2032,1,2,3,tzinfo=UTC)
CHECK=plan.Checkpoint(UUID(int=99),tuple((name,sha256(name.encode()).hexdigest()) for name in sorted(plan.SELECTION_CHECKS)))


class TypedDBUUID(UUID):
    pass


def dbtyped(u):return TypedDBUUID(bytes=u.bytes)


class Result:
    def __init__(self,rows=(),scalar=None,count=None):self.rows=rows;self.scalar=scalar;self.rowcount=count
    def all(self):return self.rows
    def scalar_one(self):return self.scalar


class Store:
    def __init__(self):
        self.ventures={(O,V),(O,W),(F,V),(F,X)}
        self.history=[]
        self.calls=[]
        self.mode="ok"
        self.now=NOW
        self.sessions=[]
        self.unit=None

    def seed(self,owner=O,venture=V,sid=S,version=1,state="active",
             issued=NOW-timedelta(minutes=1),expires=NOW+timedelta(minutes=10)):
        self.history.append((owner,venture,sid,version,1,state,issued,expires))

    def make(self):
        def reader():return Session(self,repo.READER)
        def writer():return Session(self,repo.SELECTOR)
        return repo.SQLAlchemyVentureRepository(reader_factory=reader,selector_factory=writer,
                    checkpoint=CHECK,approved_pin=CHECK.digest())


class Transaction:
    def __init__(self,session):self.s=session;self.done=False
    async def commit(self):
        if self.s.role==repo.READER:raise AssertionError("reader commit")
        self.s.store.history=self.s.h.copy()
        self.s.store.calls.append("commit")
        if self.s.store.mode=="commit_unknown":raise RuntimeError("lost acknowledgement")
        self.done=True
    async def rollback(self):
        self.s.store.calls.append("rollback")
        if self.s.store.mode=="rollback_unknown":raise RuntimeError("lost acknowledgement")
        self.done=True


class Session:
    def __init__(self,store,role):
        self.store=store;self.role=role;self.h=store.history.copy();self.bound=False
        self.owner=None;self.venture=None;self.tx=None;self.closed=False
        store.sessions.append(self)
    async def __aenter__(self):return self
    async def __aexit__(self,*args):self.closed=True
    async def begin(self):
        assert self.tx is None
        self.tx=Transaction(self)
        self.store.calls.append(("begin",self.role))
        return self.tx

    async def execute(self,stmt,params=None,execution_options=None):
        assert self.tx and not self.tx.done
        raw=str(stmt)
        if raw.startswith("SET "):
            self.store.calls.append(raw)
            if raw.startswith("SET LOCAL ROLE"):assert raw=="SET LOCAL ROLE "+self.role
            if raw.startswith("SET TRANSACTION"):assert raw.endswith("READ ONLY" if self.role==repo.READER else "READ WRITE")
            return Result()
        if raw==repo._SET_SCOPE:
            self.owner=UUID(params["owner"])
            self.venture=UUID(params["venture"]) if params["venture"] else None
            assert (self.venture is None)==(self.role==repo.READER)
            self.store.calls.append(("scope",self.owner,self.venture))
            return Result()
        if raw==repo._ROLES:
            self.bound=True
            return Result(scalar=self.store.mode not in ("wrong_role","definer_boundary_drift"))
        assert self.bound and execution_options=={"schema_translate_map":{None:"public"}}
        compiled=stmt.compile(dialect=plan.pg.dialect())
        p=compiled.params;s=str(compiled)
        self.store.calls.append(s)
        if s.startswith("SELECT pg_catalog.clock_timestamp"):
            return Result(rows=((self.store.now,),))
        if "FROM venture_identities" in s:
            assert p["founder_id_1"]==self.owner
            if "venture_id_1" in p:
                v=p["venture_id_1"]
                if self.role==repo.SELECTOR:assert v==self.venture and "FOR UPDATE" in s
                else:assert "FOR UPDATE" not in s
                rows=((dbtyped(v),),) if (self.owner,v) in self.store.ventures else ()
                return Result(rows=rows)
            assert self.role==repo.READER and "FOR UPDATE" not in s
            rows=tuple((dbtyped(o),dbtyped(v)) for o,v in sorted(self.store.ventures) if o==self.owner)
            if self.store.mode=="catalogue_foreign":rows+=((F,X),)
            return Result(rows=rows)
        if s.startswith("SELECT") and "FROM venture_selection_history" in s:
            assert p["founder_id_1"]==self.owner
            sid=p["selection_id_1"]
            if "FOR UPDATE" in s:
                assert self.role==repo.SELECTOR and p["venture_id_1"]==self.venture and p["selection_version_1"]==1
                rows=((dbtyped(x[2]),) for x in self.h if x[:3]==(self.owner,self.venture,sid) and x[3]==1)
            else:
                assert "venture_id_1" not in p and "ORDER BY" in s and "LIMIT" not in s
                rows=(tuple(dbtyped(y) if isinstance(y,UUID) else y for y in x) for x in sorted(self.h,key=lambda x:x[3])
                      if x[0]==self.owner and x[2]==sid)
            return Result(rows=tuple(rows))
        if s.startswith("INSERT INTO venture_selection_history"):
            assert self.role==repo.SELECTOR and p["founder_id"]==self.owner and p["venture_id"]==self.venture
            row=tuple(p[k] for k in repo._FIELDS)
            self.h.append(row)
            if self.store.mode in ("append_fail","rollback_unknown"):raise RuntimeError("synthetic append")
            return Result(count=1)
        raise AssertionError("unexpected SQL")


def service(r):
    return svc.SelectionService(r,enabled=True,checkpoint=CHECK,approved_pin=CHECK.digest())


def run(coro):return asyncio.run(coro)


def test_owner_catalogue_explicit_issue_read_revoke():
    store=Store();r=store.make()
    assert run(r.catalogue(owner=O))==(V,W)
    assert run(r.catalogue(owner=F))==(V,X)
    assert run(r.catalogue(owner=UUID(int=100)))==()
    outcome=run(service(r).issue(owner=O,venture=W))
    assert outcome.status=="recorded" and outcome.receipt.scope.venture_id==W
    ref=outcome.receipt.scope
    assert type(ref.venture_id) is UUID and run(r.read_selection(owner=O,scope=ref))==outcome.receipt
    assert run(r.read_selection(owner=F,scope=ref)) is None
    assert run(r.read_selection(owner=O,scope=ScopeRef(V,ref.selection_id,1))) is None
    assert run(service(r).issue(owner=O,venture=X))==svc.HELD
    ended=run(service(r).revoke(owner=O,scope=ref))
    assert ended.status=="recorded" and ended.receipt.scope.version==2 and ended.receipt.state=="revoked"
    assert run(r.read_selection(owner=O,scope=ref)) is None
    assert run(r.read_selection(owner=O,scope=ended.receipt.scope)) is None
    assert run(service(r).revoke(owner=O,scope=ref))==svc.HELD
    assert len(store.history)==2 and [row[5] for row in store.history]==["active","revoked"]
    assert all(s.closed for s in store.sessions)


def test_multiple_independent_visits_no_global_latest_or_legacy_guess():
    store=Store();r=store.make()
    one=run(service(r).issue(owner=O,venture=V)).receipt
    two=run(service(r).issue(owner=O,venture=W)).receipt
    assert one.scope.selection_id!=two.scope.selection_id
    assert run(r.read_selection(owner=O,scope=one.scope))==one
    assert run(r.read_selection(owner=O,scope=two.scope))==two
    store.now=NOW+timedelta(minutes=15)
    assert run(r.read_selection(owner=O,scope=one.scope)) is None
    assert run(r.read_selection(owner=O,scope=two.scope)) is None


def test_competing_other_venture_selection_not_hidden():
    store=Store();r=store.make()
    store.seed(venture=V);store.seed(venture=W,version=2,state="revoked")
    store.seed(owner=F,venture=V)
    assert run(r.read_selection(owner=O,scope=ScopeRef(V,S,1))) is None
    assert run(service(r).revoke(owner=O,scope=ScopeRef(V,S,1)))==svc.HELD
    assert len(store.history)==3 and not any(isinstance(x,str) and x.startswith("INSERT") for x in store.calls)
    assert run(r.read_selection(owner=F,scope=ScopeRef(V,S,1))) is not None


@pytest.mark.parametrize("mode,outcome",[("wrong_role",svc.HELD),("append_fail",svc.HELD),
    ("rollback_unknown",svc.UNKNOWN),("commit_unknown",svc.UNKNOWN)])
def test_known_and_ambiguous_completion(mode,outcome):
    store=Store();store.mode=mode;r=store.make()
    assert run(service(r).issue(owner=O,venture=V))==outcome
    assert len(store.sessions)==1
    assert len(store.history)==(1 if mode=="commit_unknown" else 0)
    assert store.calls.count("commit")==int(mode=="commit_unknown")


def test_role_gate_demands_dedicated_pg16_login_direct_set_only_membership():
    # Source gate (live membership combinations are reserved for the separate
    # real disposable cluster proof). Permission role has no memberships itself;
    # login has exactly one direct grant to this role, not inheritance/admin.
    sql=" ".join(repo._ROLES.split())
    login=sql.split("WHERE r.rolname=session_user",1)[1]
    assert "r.rolcanlogin AND NOT r.rolinherit" in login
    assert "FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)=1" in login
    assert "granted.rolname=CAST(:role AS name)" in login
    assert "m.set_option AND NOT m.inherit_option AND NOT m.admin_option" in login
    assert "NOT pg_catalog.pg_has_role(session_user, CAST(:other AS name), 'MEMBER')" in login
    assert "r.rolname='sahayak_app'" in login and "pg_catalog.pg_has_role(session_user,r.oid,'MEMBER')" in login
    assert "NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)" in sql.split("WHERE r.rolname=session_user",1)[0]


def test_corrupt_catalogue_holds_and_no_other_role():
    store=Store();store.mode="catalogue_foreign";r=store.make()
    assert run(r.catalogue(owner=O)) is None
    assert run(r.catalogue(owner="not auth")) is None
    assert len(store.sessions)==1
    assert "commit" not in store.calls


def test_checkpoint_selection_only_never_financial_or_reversal():
    a=plan.Actor(UUID(int=91),O,V);ref=ScopeRef(V,S,1)
    assert plan.prepare(a,plan.Intent("select",ref),CHECK,approved_pin=CHECK.digest())
    assert plan.prepare(a,plan.Intent("revoke",ref),CHECK,approved_pin=CHECK.digest())
    for k in ("expense","reversal"):
        assert plan.prepare(a,plan.Intent(k,ref,operation="old-op",target=X if k=="reversal" else None),
                            CHECK,approved_pin=CHECK.digest()) is None
    with pytest.raises(repo.RepositoryHold):
        repo.SQLAlchemyVentureRepository(reader_factory=lambda:None,selector_factory=lambda:None,
                                         checkpoint=CHECK,approved_pin="0"*64)


async def test_arbitrary_sqlshape_and_incomplete_unit_cannot_commit():
    store=Store();r=store.make()
    a=plan.Actor(UUID(int=91),O,V)
    lease=plan.prepare(a,plan.Intent("select",ScopeRef(V,S,1)),CHECK,approved_pin=CHECK.digest())
    with pytest.raises(repo.RepositoryHold):
        async with r.transaction(a,CHECK.digest()) as unit:
            real=lease.locks[0]
            await unit.fetch(plan.SQLShape(real.phase,"SELECT arbitrary",real.parameters))
    assert store.calls[-1]=="rollback" and "commit" not in store.calls
    with pytest.raises(repo.RepositoryHold):
        async with r.transaction(a,CHECK.digest()) as unit:
            await unit.fetch(lease.locks[0])
    assert store.calls[-1]=="rollback" and "commit" not in store.calls


def test_current_role_definer_boundary_hold_precedes_any_catalogue_or_selection_read():
    from app.services.blueprint.venture_definer_boundary import RUNTIME_NO_DEFINER_EXECUTE
    assert repo._ROLES.endswith(RUNTIME_NO_DEFINER_EXECUTE)
    store=Store();store.mode="definer_boundary_drift";r=store.make()
    assert run(r.catalogue(owner=O)) is None
    assert run(r.read_selection(owner=O,scope=ScopeRef(V,S,1))) is None
    assert run(service(r).issue(owner=O,venture=V))==svc.HELD
    assert not store.history and "commit" not in store.calls
    assert not any(isinstance(x,str) and x.startswith(("SELECT","INSERT")) for x in store.calls)
