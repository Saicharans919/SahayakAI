"""Dormant judge event: offline controlled repository tests, no provider."""
import asyncio
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from starlette.requests import Request

from app.core import guardrails, revocation_barrier, security
from app.core.config import Settings
from app.core.exceptions import SahayakError
from app.services.cofounder.planner import judge_event as j
from app.services.cofounder.planner.authority import PlannerAuthorityContext
from app.services.cofounder.planner.gateway import PlannerProviderError


class Result:
    def __init__(self, value):
        self.value=value

    def all(self):
        return self.value

    def scalar_one_or_none(self):
        return self.value

    def scalar_one(self):
        return self.value

    def one_or_none(self):
        return self.value

    def scalars(self):
        return self


@pytest.fixture
def proof(monkeypatch,tmp_path):
    now=datetime.now(UTC)
    barrier=tmp_path/"revoked.jsonl"
    barrier.touch()
    cfg=Settings(app_env="staging",require_cookie_session_auth=True,require_explicit_audience_gate=True,
        emergency_stop_writes=True,emergency_stop_egress=False,revocation_barrier_required=True,
        revocation_barrier_path=str(barrier),arena_allow_header_override=False,gemini_api_key="",
        jwt_secret_key="synthetic-fixture-key",cors_origins=j.JUDGE_ORIGIN,
        database_url=f"postgresql+asyncpg://{j.JUDGE_ROLE}:fixture@127.0.0.1:1/{j.JUDGE_DB}",
        database_admin_url="",asr_provider="",tts_provider="",llm_provider="",vlm_provider="",
        openai_api_key="",sarvam_api_key="",bhashini_api_key="",bhashini_user_id="")
    for module in (j,guardrails,security,revocation_barrier):
        monkeypatch.setattr(module,"get_settings",lambda:cfg)
    token="synthetic-cookie-token"
    csrf="synthetic-csrf-token"
    sid=uuid4()
    authority=PlannerAuthorityContext(j.JUDGE_OWNER,f"cookie:{sid}",1,"cookie",security.hash_session_token(token))
    records=[]
    grants={j.AUDIENCE_ATTESTED_PURPOSE:[uuid4(),"granted"],j.PLANNER_EGRESS_PURPOSE:[uuid4(),"granted"]}
    auth=SimpleNamespace(revoked_at=None,expires_at=now+timedelta(hours=4),
        permission_epoch=1,csrf_token_hash=security.hash_session_token(csrf))
    lock=asyncio.Lock()
    founder=SimpleNamespace(id=j.JUDGE_OWNER,erased_at=None,practice_mode_enabled=False,permission_epoch=1)
    db=SimpleNamespace(calls=0,grants=grants,auth=auth,founder=founder,records=records,
                       canonical={},runtime_identity=True,canonical_hook=None,event_hook=None,barrier=barrier)

    class Session:
        async def execute(self,q,*args):
            db.calls+=1
            text=str(q)
            if "current_database()" in text:
                return Result(db.runtime_identity)
            if "FROM auth_sessions" in text:
                # One joined final authority query, as in PostgreSQL.
                adult=grants[j.AUDIENCE_ATTESTED_PURPOSE]
                egress=grants[j.PLANNER_EGRESS_PURPOSE]
                return Result((auth,founder,adult[0],adult[1],egress[0],egress[1]))
            if "FROM audit_events" in text:
                if "SELECT audit_events.payload_json " in text:
                    if db.canonical_hook:
                        db.canonical_hook()
                    params=q.compile().params
                    return Result(db.canonical.get(params["entity_id_1"],[]))
                if db.event_hook:
                    db.event_hook()
                return Result(list(records))
            raise AssertionError("Unexpected synthetic query")

        def add(self,r):
            assert r.founder_id==j.JUDGE_OWNER and r.entity_id==j.JUDGE_EVENT
            records.append((r.event_type,r.payload_json))

    @asynccontextmanager
    async def owner_tx(owner):
        assert owner==j.JUDGE_OWNER
        async with lock:
            yield Session()

    async def owner_lock(_session,_owner):
        assert lock.locked()

    async def verify(_self,*,require_egress_grant,**kwargs):
        assert kwargs["founder_id"]==j.JUDGE_OWNER
        if auth.revoked_at or grants[j.AUDIENCE_ATTESTED_PURPOSE][1]!="granted" or (
            require_egress_grant and grants[j.PLANNER_EGRESS_PURPOSE][1]!="granted"
        ):
            raise j._held()

    def req(method,path,*,run=None,origin=j.JUDGE_ORIGIN,current=authority,valid_csrf=True):
        headers=[(b"host",b"sahayakai-auth-test.onrender.com"),(b"origin",origin.encode()),
                 (b"x-sahayak-audience",b"adult"),
                 (b"cookie",f"sahayak_session={token}; sahayak_csrf={csrf}".encode())]
        if valid_csrf:
            headers.append((b"x-csrf-token",csrf.encode()))
        if run:
            headers.append((b"x-sahayak-synthetic-session-id",run.encode()))
        request=Request(dict(type="http",method=method,path=path,query_string=b"",scheme="https",
                             server=("sahayakai-auth-test.onrender.com",443),headers=headers))
        request.state.auth_mode="cookie"
        request.state.session_id=sid
        request.state.session_token_hash=current.session_token_hash
        request.state.permission_epoch=current.permission_epoch
        return request

    monkeypatch.setattr(j,"founder_rls_transaction",owner_tx)
    monkeypatch.setattr(j,"lock_owner_ledger",owner_lock)
    monkeypatch.setattr(j.PostgresPlannerAuthorityVerifier,"verify_planner_access",verify)
    invitation=j.JudgeInvitation(True,now+timedelta(minutes=10))
    db.cfg,db.authority,db.req,db.invitation=cfg,authority,req,invitation
    db.event=j.PostgresJudgeEvent(invitation)
    db.open=req("POST",j._BASE+"/synthetic-session")
    db.run="synth-0123456789abcdef"
    db.turn=req("POST",j._BASE+"/turn",run=db.run)
    db.close=req("DELETE",j._BASE+"/synthetic-session",run=db.run)
    return db


async def opened(p):
    claim=await p.event.claim(p.open,p.authority,scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)
    return await p.event.bind(p.open,p.authority,claim,p.run)


@pytest.mark.asyncio
async def test_default_off_absolute_stop_wrong_scope_and_csrf_do_not_claim(proof):
    p=proof
    with pytest.raises(SahayakError,match="unavailable") as disabled:
        await j.PostgresJudgeEvent().claim(p.open,p.authority,scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)
    assert disabled.value.code=="JUDGE_DISABLED"
    p.cfg.emergency_stop_egress=True
    with pytest.raises(SahayakError) as held:
        await p.event.claim(p.open,p.authority,scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)
    assert held.value.code=="EMERGENCY_STOP_ACTIVE" and not p.records and p.calls==0
    p.cfg.emergency_stop_egress=False
    wrong=PlannerAuthorityContext(UUID("a1000000-0000-4000-8000-000000000002"),
        p.authority.session_id,1,"cookie",p.authority.session_token_hash)
    for request,authority,scenario in (
        (p.open,wrong,j.JUDGE_SCENARIO),
        (p.open,p.authority,"dairy_en_operating"),
        (p.req("POST",j._BASE+"/synthetic-session",origin="https://example.invalid"),p.authority,j.JUDGE_SCENARIO),
        (p.req("POST",j._BASE+"/synthetic-session",valid_csrf=False),p.authority,j.JUDGE_SCENARIO),
    ):
        with pytest.raises(SahayakError):
            await p.event.claim(request,authority,scenario_id=scenario,ttl_seconds=900,max_attempts=3)
    p.runtime_identity=False
    with pytest.raises(SahayakError):
        await p.event.claim(p.open,p.authority,scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)
    p.runtime_identity=True
    p.cfg.gemini_api_key="synthetic-global-key-that-must-be-rejected"
    with pytest.raises(SahayakError) as key:
        await p.event.claim(p.open,p.authority,scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)
    assert key.value.code=="JUDGE_DISABLED"
    assert not p.records


@pytest.mark.asyncio
async def test_one_event_three_slots_survive_new_objects_and_concurrent_attempts(proof):
    p=proof
    claim=await opened(p)
    with pytest.raises(SahayakError) as used:
        await j.PostgresJudgeEvent(p.invitation).claim(p.open,p.authority,scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)
    assert used.value.code=="JUDGE_EVENT_ALREADY_USED"
    with pytest.raises(SahayakError):
        await p.event.bind(p.open,p.authority,claim,p.run)
    async def reserve(i):
        return await j.PostgresJudgeEvent(p.invitation).reserve(p.turn,p.authority,claim,
            case_id=f"case-{i}",pinned_model=j.JUDGE_MODEL,synthetic_session_id=p.run)
    results=await asyncio.gather(*(reserve(i) for i in range(6)),return_exceptions=True)
    slots=[r for r in results if isinstance(r,j.JudgeDispatchSlot)]
    assert sorted(s.ordinal for s in slots)==[1,2,3]
    held=[r for r in results if isinstance(r,PlannerProviderError)]
    assert len(held)==3 and all(not e.retryable and e.budget_remaining==0 for e in held)
    status=p.req("GET",j._BASE+"/synthetic-session-status",run=p.run)
    assert await j.PostgresJudgeEvent(p.invitation).attempts_used(status,p.authority,claim)==3
    with pytest.raises(SahayakError):
        await p.event.verify_dispatch_slot(p.turn,p.authority,slots[0])
    current=max(slots,key=lambda slot:slot.ordinal)
    with pytest.raises(SahayakError):
        await p.event.verify_dispatch_slot(p.turn,p.authority,current)
    with pytest.raises(SahayakError):
        await p.event.claim_dispatch_once(p.turn,p.authority,current)
    # Represent the matching canonical budget row (the real PG test actually
    # executes the canonical budget before acquiring a dispatch permission).
    p.canonical[current.case_id]=[{"synthetic_session_id":p.run,"synthetic_session_attempt":current.ordinal,"max_per_synthetic_session":3}]
    await p.event.claim_dispatch_once(p.turn,p.authority,current)
    await p.event.verify_dispatch_slot(p.turn,p.authority,current)
    with pytest.raises(SahayakError):
        await j.PostgresJudgeEvent(p.invitation).claim_dispatch_once(p.turn,p.authority,current)
    await p.event.close(p.close,p.authority,claim)
    assert await p.event.attempts_used(status,p.authority,claim)==3
    with pytest.raises(SahayakError):
        await p.event.verify_dispatch_slot(p.turn,p.authority,slots[-1])
    with pytest.raises(SahayakError):
        await j.PostgresJudgeEvent(p.invitation).claim(p.open,p.authority,scenario_id=j.JUDGE_SCENARIO,ttl_seconds=900,max_attempts=3)


@pytest.mark.asyncio
async def test_revocation_and_regrant_do_not_restore_old_event_authority(proof):
    p=proof
    claim=await opened(p)
    slot=await p.event.reserve(p.turn,p.authority,claim,case_id="case-1",pinned_model=j.JUDGE_MODEL,synthetic_session_id=p.run)
    p.canonical[slot.case_id]=[{"synthetic_session_id":p.run,"synthetic_session_attempt":slot.ordinal,"max_per_synthetic_session":3}]
    await p.event.claim_dispatch_once(p.turn,p.authority,slot)
    p.grants[j.PLANNER_EGRESS_PURPOSE][:]=[uuid4(),"withdrawn"]
    with pytest.raises(SahayakError):
        await p.event.verify_dispatch_slot(p.turn,p.authority,slot)
    p.grants[j.PLANNER_EGRESS_PURPOSE][:]=[uuid4(),"granted"]
    with pytest.raises(SahayakError):
        await p.event.reserve(p.turn,p.authority,claim,case_id="case-2",pinned_model=j.JUDGE_MODEL,synthetic_session_id=p.run)
    p.cfg.emergency_stop_egress=True
    await p.event.close(p.close,p.authority,claim)
    assert len(p.records)==5


@pytest.mark.asyncio
async def test_failed_canonical_reservation_is_not_refunded(proof,monkeypatch):
    p=proof
    claim=await opened(p)
    class Failing:
        async def reserve_attempt(self,**kwargs):
            raise j._exhausted()
        async def get_synthetic_session_attempts_used(self,**kwargs):
            return 0
    monkeypatch.setattr(j,"PostgresPlannerAttemptBudget",Failing)
    wrapper=j.JudgeAttemptBudget(p.event,p.turn,p.authority,claim)
    args=dict(founder_id=j.JUDGE_OWNER,case_id="case-1",pinned_model=j.JUDGE_MODEL,
              max_per_case=3,max_per_owner_hour=3,synthetic_session_id=p.run,max_per_synthetic_session=3)
    with pytest.raises(PlannerProviderError):
        await wrapper.reserve_attempt(**args)
    assert wrapper.slot.ordinal==1
    with pytest.raises(SahayakError):
        await wrapper.reserve_attempt(**args)
    assert await wrapper.get_synthetic_session_attempts_used(founder_id=j.JUDGE_OWNER,synthetic_session_id=p.run)==1
    with pytest.raises(PlannerProviderError):
        await j.JudgeAttemptBudget(p.event,p.turn,p.authority,claim).reserve_attempt(**args)
    assert len(j._read_state(p.records).slots)==2


@pytest.mark.asyncio
async def test_corrupt_or_mismatched_event_rows_fail_closed(proof):
    p=proof
    claim=await opened(p)
    await p.event.reserve(p.turn,p.authority,claim,case_id="case-1",pinned_model=j.JUDGE_MODEL,synthetic_session_id=p.run)
    valid=list(p.records)
    for bad in ([*valid,valid[0]],[*valid,valid[-1]],
                [*valid[:-1],(j._SLOT,{**valid[-1][1],"ordinal":True})],
                [*valid[:-1],(j._SLOT,{**valid[-1][1],"synthetic_session_id":"synth-aaaaaaaaaaaaaaaa"})]):
        with pytest.raises(SahayakError):
            j._read_state(bad)


@pytest.mark.asyncio
async def test_required_barrier_missing_never_opens_or_dispatches(proof):
    p=proof
    p.barrier.unlink()
    with pytest.raises(SahayakError) as missing:
        await opened(p)
    assert missing.value.code=="REVOCATION_BARRIER_UNAVAILABLE"
    assert not p.records
    p.barrier.touch()
    claim=await opened(p)
    slot=await p.event.reserve(p.turn,p.authority,claim,case_id="case-missing",
        pinned_model=j.JUDGE_MODEL,synthetic_session_id=p.run)
    p.canonical[slot.case_id]=[{"synthetic_session_id":p.run,"synthetic_session_attempt":1,"max_per_synthetic_session":3}]
    # Missing file appears only during an awaited canonical-budget read.
    p.canonical_hook=p.barrier.unlink
    with pytest.raises(SahayakError) as held:
        await p.event.claim_dispatch_once(p.turn,p.authority,slot)
    assert held.value.code=="REVOCATION_BARRIER_UNAVAILABLE"
    assert not j._read_state(p.records).dispatched


@pytest.mark.asyncio
@pytest.mark.parametrize("drift",("practice","erased","founder_epoch","session_epoch","consent"))
async def test_final_joined_authority_rechecked_after_canonical_read(proof,drift):
    p=proof
    claim=await opened(p)
    slot=await p.event.reserve(p.turn,p.authority,claim,case_id="case-drift",
        pinned_model=j.JUDGE_MODEL,synthetic_session_id=p.run)
    p.canonical[slot.case_id]=[{"synthetic_session_id":p.run,"synthetic_session_attempt":1,"max_per_synthetic_session":3}]
    await p.event.claim_dispatch_once(p.turn,p.authority,slot)
    await p.event.verify_dispatch_slot(p.turn,p.authority,slot)

    def mutate_during_await():
        if drift=="practice":
            p.founder.practice_mode_enabled=True
        elif drift=="erased":
            p.founder.erased_at=datetime.now(UTC)
        elif drift=="founder_epoch":
            p.founder.permission_epoch+=1
        elif drift=="session_epoch":
            p.auth.permission_epoch+=1
        else:
            p.grants[j.PLANNER_EGRESS_PURPOSE][:]=[uuid4(),"granted"]

    # The existing authority verifier succeeds before the canonical slot
    # read. A change during that read must still hold the final dispatch.
    p.canonical_hook=mutate_during_await
    with pytest.raises(SahayakError):
        await p.event.verify_dispatch_slot(p.turn,p.authority,slot)
    assert j._read_state(p.records).dispatched==frozenset({1})


@pytest.mark.asyncio
async def test_founder_transition_during_event_read_prevents_new_slot(proof):
    p=proof
    claim=await opened(p)
    p.event_hook=lambda:setattr(p.founder,"practice_mode_enabled",True)
    with pytest.raises(SahayakError):
        await p.event.reserve(p.turn,p.authority,claim,case_id="case-drift",
            pinned_model=j.JUDGE_MODEL,synthetic_session_id=p.run)
    assert not j._read_state(p.records).slots
