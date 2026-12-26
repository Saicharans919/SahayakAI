"""Independent synthetic transaction adapter; no active schema, network or DB."""
import asyncio
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from uuid import UUID

import pytest

from app.services.blueprint import venture_selection_service as svc
from app.services.blueprint import venture_write_intent as planner
from app.services.blueprint.venture_attribution import ScopeRef

O,V,W,FOREIGN,OTHER,S,U = (UUID(int=i) for i in range(1,8))
NOW=datetime(2032,3,4,12,tzinfo=UTC)
CHECK=planner.Checkpoint(UUID(int=9),tuple((k,sha256(k.encode()).hexdigest()) for k in sorted(planner.BASE_CHECKS)))


class FakeRepository:
    """Trusted adapter contract fixture. Exact SQL binds drive owner-filtered fake rows."""
    def __init__(self):
        self.ventures={(O,V),(O,W),(FOREIGN,V),(FOREIGN,OTHER)}
        self.rows=[]
        self.calls=[]
        self.actors=[]
        self.mode="ok"
        self.now=NOW
        self.count=1
        self.last=None
        self.completion_mode="ok"
        self.mutation=None
        self.override_history=None

    @asynccontextmanager
    async def transaction(self,actor,checkpoint):
        self.actors.append(actor)
        self.calls.append("begin")
        before=self.rows.copy()
        unit=FakeUnit(self,actor,checkpoint)
        self.last=unit
        if self.mode=="wrong_actor":unit.actor=replace(actor,owner=FOREIGN)
        if self.mode=="wrong_pin":unit.checkpoint="bad"
        if self.mode=="early_completion":unit.completion=svc.Completion(actor,checkpoint,"committed")
        try:
            yield unit
        except BaseException:
            self.rows=before
            self.calls.append("rollback")
            if self.mode!="rollback_unknown":
                unit.completion=svc.Completion(actor,checkpoint,"rolled_back")
            if self.mode=="rollback_unknown":
                unit.completion=None
            raise
        else:
            if self.completion_mode=="rolled_back":
                self.rows=before
                self.calls.append("rollback")
                unit.completion=svc.Completion(actor,checkpoint,"rolled_back")
                return
            self.calls.append("commit")
            if self.completion_mode=="no_ack":
                raise RuntimeError("synthetic commit ack lost")
            if self.completion_mode=="no_completion":
                return
            if self.completion_mode=="foreign_completion":
                unit.completion=svc.Completion(replace(actor,unit=U),checkpoint,"committed")
            else:
                unit.completion=svc.Completion(actor,checkpoint,"committed")


class FakeUnit:
    def __init__(self,repo,actor,checkpoint):
        self.repo=repo
        self.actor=actor
        self.checkpoint=checkpoint
        self.completion=None
        self.selection=None
        self.clock_reads=0
        self.reads=0

    async def fetch(self,step):
        r=self.repo
        r.calls.append(step.phase)
        bind=dict(step.parameters)
        assert step.sql.startswith("SELECT ")
        assert "INSERT" not in step.sql
        if step.phase=="venture":
            assert "FOR UPDATE" in step.sql and bind["founder_id_1"]==self.actor.owner
            key=(bind["founder_id_1"],bind["venture_id_1"])
            return ((key[1],),) if key in r.ventures else ()
        if step.phase=="selection_root":
            assert "FOR UPDATE" in step.sql and bind["selection_version_1"]==1
            assert bind["founder_id_1"]==self.actor.owner and bind["venture_id_1"]==self.actor.chosen_venture
            self.selection=bind["selection_id_1"]
            return tuple((row[2],) for row in r.rows if row[:3]==(self.actor.owner,self.actor.chosen_venture,self.selection) and row[3]==1)
        if step.phase=="complete_selection_history":
            # Query must see competing venture rows for the same owner+selection ID.
            assert "ORDER BY venture_selection_history.selection_version ASC" in step.sql
            assert set(bind)=={"founder_id_1","selection_id_1"}
            assert bind["founder_id_1"]==self.actor.owner and bind["selection_id_1"]==self.selection
            assert "LIMIT" not in step.sql and "venture_id =" not in step.sql
            self.reads+=1
            if self.reads==1 and r.override_history is not None:return r.override_history
            got=tuple(sorted((x for x in r.rows if x[0]==self.actor.owner and x[2]==self.selection),key=lambda x:x[3]))
            if self.reads==2 and r.mutation=="wrong_post_row":
                return got[:-1]+(got[-1][:5]+("revoked",)+got[-1][6:],)
            if self.reads==2 and r.mutation=="missing_post_row":return got[:-1]
            if self.reads==2 and r.mutation=="extra_post_row":return got+got[-1:]
            return got
        if step.phase=="server_clock":
            assert not bind and "pg_catalog.clock_timestamp()" in step.sql
            self.clock_reads+=1
            now=r.now
            if r.mutation=="expired_mid_unit" and self.clock_reads==2:now+=svc.VISIT_LIFETIME
            if r.mutation=="clock_regresses" and self.clock_reads==2:now-=timedelta(seconds=1)
            if r.mutation=="invalid_clock":return ((now.replace(tzinfo=None),),)
            return ((now,),)
        pytest.fail("unexpected statement")

    async def append(self,step):
        r=self.repo
        r.calls.append(step.phase)
        assert step.phase=="append_selection_revision"
        assert step.sql.startswith("INSERT INTO venture_selection_history")
        assert "ON CONFLICT" not in step.sql
        p=dict(step.parameters)
        fields=("founder_id","venture_id","selection_id","selection_version","root_version","scope_state","issued_at","expires_at")
        assert set(p)==set(fields) and p["founder_id"]==self.actor.owner and p["venture_id"]==self.actor.chosen_venture
        assert p["selection_id"]==self.selection and p["root_version"]==1
        row=tuple(p[k] for k in fields)
        if any(x[0]==row[0] and x[2:4]==row[2:4] for x in r.rows):raise RuntimeError("synthetic unique conflict")
        r.rows.append(row)
        if r.mode in ("append_error","rollback_unknown"):raise RuntimeError("synthetic append uncertainty")
        if r.mutation=="owner_switched":self.actor=replace(self.actor,owner=FOREIGN)
        return r.count


def run(coro):return asyncio.run(coro)


def service(r,**kw):
    return svc.SelectionService(r,**{"enabled":True,"checkpoint":CHECK,"approved_pin":CHECK.digest(),**kw})


def seed(r,*,owner=O,venture=V,sel=S,version=1,state="active",start=NOW-timedelta(minutes=1),expiry=NOW+timedelta(minutes=10)):
    row=(owner,venture,sel,version,1,state,start,expiry)
    r.rows.append(row)
    return row


def test_issue_existing_chosen_venture_exact_readback_and_commit():
    r=FakeRepository();a=service(r)
    first=run(a.issue(owner=O,venture=W));assert first.status=="recorded" and first.receipt.state=="active"
    q=first.receipt
    assert q.scope.venture_id==W and q.scope.selection_id.version==4 and q.scope.version==1
    assert q.issued_at==NOW and q.expires_at==NOW+timedelta(minutes=15)
    assert len(r.rows)==1 and r.rows[0][:6]==(O,W,q.scope.selection_id,1,1,"active")
    assert r.calls==["begin","venture","selection_root","complete_selection_history","server_clock",
                     "append_selection_revision","complete_selection_history","server_clock","commit"]
    second=run(a.issue(owner=O,venture=V))
    assert second.status=="recorded" and second.receipt.scope.selection_id!=q.scope.selection_id
    assert r.actors[0].unit!=r.actors[1].unit
    assert len(r.rows)==2 and {x[1] for x in r.rows}=={V,W}


def test_revoke_appends_only_current_terminal_same_scope_and_preserves_other_venture():
    r=FakeRepository();old=seed(r);other=seed(r,venture=W,sel=U)
    # Same selection UUID under another owner is scoped separately, not leaked.
    different_owner=seed(r,owner=FOREIGN,venture=V)
    out=run(service(r).revoke(owner=O,scope=ScopeRef(V,S,1)))
    assert out.status=="recorded" and out.receipt.state=="revoked" and out.receipt.scope==ScopeRef(V,S,2)
    assert r.rows==[old,other,different_owner,(O,V,S,2,1,"revoked",NOW,old[-1])]
    for ref in (ScopeRef(V,S,1),ScopeRef(V,S,2),ScopeRef(W,S,1)):
        assert run(service(r).revoke(owner=O,scope=ref))==svc.HELD
    assert len(r.rows)==4 and r.calls.count("append_selection_revision")==1


@pytest.mark.parametrize("kw",[
    {"enabled":False},{"enabled":1},{"checkpoint":None},{"approved_pin":None},{"approved_pin":"not-approved"},
    {"checkpoint":replace(CHECK,observations=CHECK.observations[:-1])},
    {"checkpoint":replace(CHECK,observations=CHECK.observations+CHECK.observations[:1])},
])
def test_off_or_untrusted_checkpoint_zero_repository_calls(kw):
    r=FakeRepository()
    for result in (run(service(r,**kw).issue(owner=O,venture=V)),
                   run(service(r,**kw).revoke(owner=O,scope=ScopeRef(V,S,1)))):
        assert result==svc.HELD
    assert not r.calls and not r.rows


def test_no_creation_or_foreign_venture_lookup():
    r=FakeRepository();initial=set(r.ventures)
    assert run(service(r).issue(owner=O,venture=OTHER))==svc.HELD
    assert r.calls==["begin","venture","rollback"] and r.ventures==initial and not r.rows
    assert run(service(r).issue(owner="untrusted-id",venture=V))==svc.HELD
    assert run(service(r).revoke(owner=O,scope=ScopeRef(V,S,True)))==svc.HELD
    assert r.calls.count("begin")==1


@pytest.mark.parametrize("mode",["wrong_actor","wrong_pin","early_completion"])
def test_unit_binding_required(mode):
    r=FakeRepository();r.mode=mode
    assert run(service(r).issue(owner=O,venture=V))==svc.HELD
    assert r.calls==["begin","rollback"] and not r.rows


@pytest.mark.parametrize("variant",["expired","future","rebind","terminal","wrong_revision","gap","duplicate","wrong_owner","root_bool","different_selection"])
def test_complete_history_invalid_never_appends(variant):
    r=FakeRepository();old=seed(r)
    if variant=="expired":r.rows[0]=old[:-1]+(NOW,)
    if variant=="future":r.rows[0]=old[:-2]+(NOW+timedelta(minutes=1),old[-1])
    if variant=="rebind":seed(r,venture=W,version=2)
    if variant=="terminal":seed(r,version=2,state="revoked")
    if variant=="gap":seed(r,version=3)
    if variant=="duplicate":seed(r)
    if variant=="wrong_owner":r.override_history=(replace_owner(old),)
    if variant=="root_bool":r.override_history=(old[:4]+(True,)+old[5:],)
    if variant=="different_selection":r.override_history=(old[:2]+(U,)+old[3:],)
    expected=ScopeRef(V,S,2 if variant in ("rebind","terminal","wrong_revision") else 1)
    prior=r.rows.copy()
    assert run(service(r).revoke(owner=O,scope=expected))==svc.HELD
    assert r.rows==prior and "append_selection_revision" not in r.calls


def replace_owner(row):return (FOREIGN,)+row[1:]


def test_collision_of_fresh_selection_reference_holds_not_retry(monkeypatch):
    r=FakeRepository();seed(r,venture=W)
    ids=iter((S,U));monkeypatch.setattr(svc,"uuid4",lambda:next(ids))
    assert run(service(r).issue(owner=O,venture=V))==svc.HELD
    assert r.calls.count("begin")==1 and "append_selection_revision" not in r.calls and len(r.rows)==1


@pytest.mark.parametrize("count",[0,2,-1,True,None])
def test_effect_count_not_exact_rolls_back_no_receipt(count):
    r=FakeRepository();r.count=count
    assert run(service(r).issue(owner=O,venture=V))==svc.HELD
    assert r.calls[-1]=="rollback" and not r.rows and r.calls.count("append_selection_revision")==1


@pytest.mark.parametrize("mutation",["wrong_post_row","missing_post_row","extra_post_row","clock_regresses","expired_mid_unit","owner_switched","invalid_clock"])
def test_readback_and_clock_or_identity_drift_roll_back(mutation):
    r=FakeRepository();r.mutation=mutation
    out=run(service(r).issue(owner=O,venture=V))
    assert out==(svc.UNKNOWN if mutation=="owner_switched" else svc.HELD) and not r.rows and r.calls[-1]=="rollback"


@pytest.mark.parametrize("mode",["no_ack","no_completion","foreign_completion"])
def test_uncertain_commit_never_receipt_or_retry(mode):
    r=FakeRepository();r.completion_mode=mode
    assert run(service(r).issue(owner=O,venture=V))==svc.UNKNOWN
    assert r.calls.count("append_selection_revision")==r.calls.count("begin")==1
    assert len(r.rows)==1


def test_known_rollback_and_unknown_rollback_differ():
    r=FakeRepository();r.mode="append_error"
    assert run(service(r).issue(owner=O,venture=V))==svc.HELD and not r.rows
    r.mode="rollback_unknown"
    assert run(service(r).issue(owner=O,venture=V))==svc.UNKNOWN and not r.rows
    r.mode="ok";r.completion_mode="rolled_back"
    assert run(service(r).issue(owner=O,venture=V))==svc.HELD and not r.rows
