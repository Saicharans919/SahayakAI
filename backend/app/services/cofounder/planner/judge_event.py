"""Fixed-fictional judge authority. No automatic activation or provider here.

A future separately approved private profile must explicitly construct the
invitation, provision existing server Consent rows, and use the canonical
synthetic session/turn validator. The ordinary global stop is absolute.
"""
from __future__ import annotations

import hmac
import re
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import Request
from sqlalchemy import desc, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.guardrails import require_adult_audience, require_egress_allowed
from app.core.ledger import lock_owner_ledger
from app.core.revocation_barrier import check_barrier_allows
from app.core.security import SESSION_COOKIE_NAME, hash_session_token, validate_csrf_and_origin
from app.models.audit import AuditEvent
from app.models.founder import AuthSession, Consent, Founder
from app.services.cofounder.planner.authority import (
    AUDIENCE_ATTESTED_PURPOSE,
    PLANNER_EGRESS_PURPOSE,
    PlannerAuthorityContext,
    PostgresPlannerAuthorityVerifier,
)
from app.services.cofounder.planner.budget import (
    ATTEMPT_AUDIT_EVENT,
    BudgetReservation,
    PostgresPlannerAttemptBudget,
)
from app.services.cofounder.planner.gateway import PlannerProviderError

JUDGE_OWNER = UUID("a1000000-0000-4000-8000-000000000001")
JUDGE_EVENT = "sahayakai-invited-kirana-v1"
JUDGE_ORIGIN = "https://sahayakai-auth-test.onrender.com"
JUDGE_DB = "sahayakai_auth_test_g2"
JUDGE_ROLE = "sahayak_auth_test_g2_app"
# The separate service never inherits the auth-test DB or service origin.
HOSTED_JUDGE_ORIGIN = "https://sahayakai-ai-judge.onrender.com"
HOSTED_JUDGE_DB = "sahayakai_ai_judge_v1"
HOSTED_JUDGE_ROLE = "sahayak_ai_judge_app"
JUDGE_SCENARIO = "kirana_hi_hinglish"
JUDGE_MODEL = "gemini-3.5-flash-lite"
JUDGE_CAP = 3
JUDGE_TTL = 900
_BASE = "/v1/cofounder/planner"
_ENTITY = "planner_judge_event"
_OPEN = "judge_event_opened"
_BIND = "judge_event_bound"
_SLOT = "judge_event_reserved"
_DISPATCH = "judge_event_dispatch_claimed"
_CLOSE = "judge_event_closed"
_TYPES = (_OPEN, _BIND, _SLOT, _DISPATCH, _CLOSE)
_RUN = re.compile(r"synth-[a-f0-9]{16}")
_CASE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,95}")
_HEX = re.compile(r"[a-f0-9]{64}")
_CLAIM = re.compile(r"[a-f0-9]{32}")


def _held(code: str = "JUDGE_SCOPE_HELD", *, status: int = 403) -> SahayakError:
    return SahayakError(
        code=code, status_code=status,
        message_en="This invited fictional AI test is unavailable or already used. No new request was sent.",
        message_te="ఈ ఆహ్వానిత నమూనా AI పరీక్ష అందుబాటులో లేదు. కొత్త అభ్యర్థన పంపలేదు.",
        message_hi="यह आमंत्रित काल्पनिक AI परीक्षण उपलब्ध नहीं है या पहले उपयोग हो चुका है। कोई नया अनुरोध नहीं भेजा गया।",
    )


def _exhausted() -> PlannerProviderError:
    return PlannerProviderError(
        code="PLANNER_ATTEMPT_BUDGET_EXHAUSTED", status_code=429, retryable=False,
        requested_model=JUDGE_MODEL, attempts=0, budget_remaining=0,
        rejection_reason="attempt_budget_exhausted",
    )


@dataclass(frozen=True, slots=True)
class JudgeInvitation:
    """Server-owned release input only. No environment or HTTP reader."""
    enabled: bool = False
    expires_at: datetime | None = None
    hosted_profile: bool = False

    @property
    def identity(self) -> tuple[str, str, str]:
        if self.hosted_profile is True:
            return HOSTED_JUDGE_ORIGIN, HOSTED_JUDGE_DB, HOSTED_JUDGE_ROLE
        return JUDGE_ORIGIN, JUDGE_DB, JUDGE_ROLE


@dataclass(frozen=True, slots=True)
class JudgeClaim:
    claim_id: str
    auth_session_id: str
    permission_epoch: int
    expires_at: datetime
    adult_grant_id: str
    egress_grant_id: str
    synthetic_session_id: str | None = None


@dataclass(frozen=True, slots=True)
class JudgeDispatchSlot:
    claim: JudgeClaim
    ordinal: int
    case_id: str


@dataclass(frozen=True, slots=True)
class _EventState:
    claim: JudgeClaim
    slots: tuple[JudgeDispatchSlot, ...]
    dispatched: frozenset[int]
    closed: bool


def _utc(value: object) -> datetime:
    if not isinstance(value, str):
        raise _held()
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        raise _held() from None
    if parsed.tzinfo is None or parsed.utcoffset() != timedelta(0):
        raise _held()
    return parsed


def _uuid_text(value: object) -> str:
    if not isinstance(value,str):
        raise _held()
    try:
        parsed=UUID(value)
    except ValueError:
        raise _held() from None
    if str(parsed)!=value:
        raise _held()
    return value


def _cookie_session_id(value: str) -> str:
    if not isinstance(value, str) or not value.startswith("cookie:"):
        raise _held()
    try:
        sid = UUID(value[7:])
    except ValueError:
        raise _held() from None
    if value != f"cookie:{sid}":
        raise _held()
    return str(sid)


def _exact(data: object, keys: set[str]) -> bool:
    return isinstance(data, dict) and set(data) == keys


def _read_state(rows: list[tuple[str, dict]]) -> _EventState | None:
    """Decode even internally written audit rows closed: no missing/extra/duplicate
    events, false counts, second lease, or caller-selected event identity."""
    if not rows:
        return None
    if any(kind not in _TYPES for kind, _ in rows):
        raise _held()
    opened = [p for k, p in rows if k == _OPEN]
    bound = [p for k, p in rows if k == _BIND]
    closed = [p for k, p in rows if k == _CLOSE]
    reservations = [p for k, p in rows if k == _SLOT]
    dispatches = [p for k,p in rows if k == _DISPATCH]
    if (len(opened)!=1 or len(bound)>1 or len(closed)>1 or len(reservations)>JUDGE_CAP
        or len(dispatches)>len(reservations)):
        raise _held()
    o = opened[0]
    if (not _exact(o, {"claim_id","auth_session_id","permission_epoch","expires_at","adult_grant_id","egress_grant_id",
                       "scenario","model","max_attempts"})
        or not isinstance(o["claim_id"], str) or not _CLAIM.fullmatch(o["claim_id"])
        or type(o["permission_epoch"]) is not int or o["permission_epoch"] < 1
        or o["scenario"] != JUDGE_SCENARIO or o["model"] != JUDGE_MODEL
        or type(o["max_attempts"]) is not int or o["max_attempts"] != JUDGE_CAP):
        raise _held()
    claim = JudgeClaim(o["claim_id"],_cookie_session_id(o["auth_session_id"]),o["permission_epoch"],
                       _utc(o["expires_at"]),_uuid_text(o["adult_grant_id"]),_uuid_text(o["egress_grant_id"]))
    if bound:
        b = bound[0]
        if (not _exact(b,{"claim_id","synthetic_session_id"}) or b["claim_id"] != claim.claim_id
            or not isinstance(b["synthetic_session_id"],str) or not _RUN.fullmatch(b["synthetic_session_id"])):
            raise _held()
        claim=replace(claim,synthetic_session_id=b["synthetic_session_id"])
    if (reservations or dispatches or closed) and not bound:
        raise _held()
    slots=[]
    for r in reservations:
        if (not _exact(r,{"claim_id","synthetic_session_id","ordinal","case_id"})
            or r["claim_id"] != claim.claim_id or r["synthetic_session_id"] != claim.synthetic_session_id
            or type(r["ordinal"]) is not int or not isinstance(r["case_id"],str) or not _CASE.fullmatch(r["case_id"])):
            raise _held()
        slots.append(JudgeDispatchSlot(claim,r["ordinal"],r["case_id"]))
    slots.sort(key=lambda s:s.ordinal)
    if [s.ordinal for s in slots] != list(range(1,len(slots)+1)):
        raise _held()
    dispatched=set()
    for d in dispatches:
        if (not _exact(d,{"claim_id","synthetic_session_id","ordinal","case_id"})
            or type(d["ordinal"]) is not int or d["ordinal"] in dispatched
            or not any(d==_slot_payload(s) for s in slots)):
            raise _held()
        dispatched.add(d["ordinal"])
    if closed and (not _exact(closed[0],{"claim_id","synthetic_session_id"})
        or closed[0] != {"claim_id":claim.claim_id,"synthetic_session_id":claim.synthetic_session_id}):
        raise _held()
    return _EventState(claim,tuple(slots),frozenset(dispatched),bool(closed))


def _slot_payload(slot: JudgeDispatchSlot) -> dict:
    return {"claim_id":slot.claim.claim_id,"synthetic_session_id":slot.claim.synthetic_session_id,
            "ordinal":slot.ordinal,"case_id":slot.case_id}


def _scope_gate(invitation: JudgeInvitation, request: Request,
                authority: PlannerAuthorityContext, *, purpose: bool) -> datetime:
    """Check global stop, server-only opt-in, exact owner and authenticated
    request context. Existing guardrails remain the authority for egress."""
    cfg=get_settings()
    now=datetime.now(UTC)
    exp=invitation.expires_at
    expected_origin, expected_db, expected_role = invitation.identity
    try:
        db=make_url(cfg.database_url)
    except Exception:
        raise _held("JUDGE_DISABLED") from None
    if (invitation.enabled is not True or cfg.app_env != "staging"
        or not cfg.require_cookie_session_auth or not cfg.require_explicit_audience_gate
        or not cfg.emergency_stop_writes or not cfg.revocation_barrier_required
        or cfg.founder_planner_enabled or cfg.founder_planner_live_model_enabled
        or cfg.founder_planner_allow_real_founder_data or cfg.arena_allow_header_override
        or cfg.staging_demo_enabled or cfg.database_admin_url!="" or cfg.cors_origins!=expected_origin
        or db.database!=expected_db or db.username!=expected_role
        or any((value or "").strip() for value in (
            cfg.gemini_api_key,cfg.openai_api_key,cfg.sarvam_api_key,cfg.bhashini_api_key,cfg.bhashini_user_id,
            cfg.asr_provider,cfg.tts_provider,cfg.llm_provider,cfg.vlm_provider,
        ))
        or cfg.asr_model != "mock" or cfg.tts_model != "mock" or cfg.llm_model != "mock" or cfg.vlm_model != "mock"
        or exp is None or not isinstance(exp,datetime) or exp.utcoffset()!=timedelta(0)):
        raise _held("JUDGE_DISABLED")
    if purpose:
        # Never override EMERGENCY_STOP_EGRESS, even for this synthetic event.
        require_egress_allowed(request,purpose="founder_planner_turn")
        if not now < exp <= now+timedelta(seconds=JUDGE_TTL):
            raise _held("JUDGE_INVITATION_EXPIRED")
    else:
        require_adult_audience(request)
    sid=_cookie_session_id(authority.session_id)
    state=request.state
    digest=authority.session_token_hash
    cookie=request.cookies.get(SESSION_COOKIE_NAME)
    if (authority.founder_id != JUDGE_OWNER or authority.auth_mode!="cookie"
        or type(authority.permission_epoch) is not int or authority.permission_epoch<1
        or not isinstance(digest,str) or not _HEX.fullmatch(digest)
        or not cookie or not hmac.compare_digest(hash_session_token(cookie),digest)
        or getattr(state,"auth_mode",None)!="cookie" or str(getattr(state,"session_id",""))!=sid
        or getattr(state,"session_token_hash",None)!=digest
        or getattr(state,"permission_epoch",None)!=authority.permission_epoch
        or request.headers.get("authorization") or request.headers.get("host")!=expected_origin.removeprefix("https://")):
        raise _held()
    origins=request.headers.getlist("origin")
    origin=request.headers.get("origin")
    if (len(origins)>1 or len(request.headers.getlist("x-csrf-token"))>1
        or len(request.headers.getlist("x-sahayak-audience"))!=1
        or len(request.headers.getlist("x-sahayak-synthetic-session-id"))>1):
        raise _held()
    if (request.method in {"POST","DELETE"} and (origin!=expected_origin or request.url.query)
        or request.method not in {"GET","POST","DELETE"} or (origin and origin!=expected_origin)):
        raise _held()
    return exp


def _strict_scope_barrier(invitation: JudgeInvitation,request: Request,
                          authority: PlannerAuthorityContext,*,purpose: bool) -> datetime:
    exp=_scope_gate(invitation,request,authority,purpose=purpose)
    allowed,_=check_barrier_allows(JUDGE_OWNER,epoch=authority.permission_epoch,
        session_token_hash=authority.session_token_hash,require_existing_file=True)
    if not allowed:
        raise _held()
    return exp


async def _read(session: AsyncSession) -> _EventState | None:
    rows=(await session.execute(select(AuditEvent.event_type,AuditEvent.payload_json).where(
        AuditEvent.founder_id==JUDGE_OWNER,AuditEvent.entity_type==_ENTITY,AuditEvent.entity_id==JUDGE_EVENT
    ).limit(2*JUDGE_CAP+4))).all()
    return _read_state([(kind,payload) for kind,payload in rows])


def _append(session: AsyncSession,kind: str,data: dict) -> None:
    session.add(AuditEvent(founder_id=JUDGE_OWNER,event_type=kind,entity_type=_ENTITY,
                           entity_id=JUDGE_EVENT,model_version=JUDGE_MODEL,payload_json=data))


class PostgresJudgeEvent:
    """One event lifetime, irrespective of login, session, case, process or hour.

    No gateway reference. Uses existing consent/session verifier and owner lock.
    All durable authority records are append-only audit_events, never business
    records. Lost responses/failed attempts are deliberately not refunded.
    """

    def __init__(self, invitation: JudgeInvitation = JudgeInvitation()) -> None:
        self._invitation=invitation

    async def _authorize(self,request: Request,authority: PlannerAuthorityContext,*,purpose: bool) -> datetime:
        _strict_scope_barrier(self._invitation,request,authority,purpose=purpose)
        await PostgresPlannerAuthorityVerifier().verify_planner_access(
            founder_id=JUDGE_OWNER,permission_epoch=authority.permission_epoch,
            session_id=authority.session_id,session_token_hash=authority.session_token_hash,
            require_egress_grant=purpose,
        )
        return _strict_scope_barrier(self._invitation,request,authority,purpose=purpose)

    async def _session(self,session: AsyncSession,request: Request,authority: PlannerAuthorityContext,*,purpose: bool) -> tuple[str,str] | None:
        # Recheck the absolute stop/current invitation after waiting for owner
        # lock, and current exact cookie/CSRF against its actual database row.
        _strict_scope_barrier(self._invitation,request,authority,purpose=purpose)
        sid=UUID(_cookie_session_id(authority.session_id))
        # A configured DSN alone is not proof. Actual runtime must be the
        # isolated non-elevated g2 role and database, never a source/app/admin.
        identity=(await session.execute(text("""SELECT current_database()=:db AND current_user=:role
            AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolcanlogin
            AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication)
            AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid))"""),
            {"db":self._invitation.identity[1],"role":self._invitation.identity[2]})).scalar_one()
        if identity is not True:
            raise _held()

        def latest(field,consent_purpose):
            return select(field).where(
                Consent.founder_id==JUDGE_OWNER,Consent.purpose==consent_purpose
            ).order_by(desc(Consent.created_at),desc(Consent.id)).limit(1).scalar_subquery()

        # One final authority statement, not separate founder/session/consent
        # awaits. Check current practice/erasure/epoch and both current grant
        # identities together against the same READ COMMITTED snapshot.
        row=(await session.execute(select(
            AuthSession,Founder,
            latest(Consent.id,AUDIENCE_ATTESTED_PURPOSE),
            latest(Consent.status,AUDIENCE_ATTESTED_PURPOSE),
            latest(Consent.id,PLANNER_EGRESS_PURPOSE),
            latest(Consent.status,PLANNER_EGRESS_PURPOSE),
        ).select_from(AuthSession).join(Founder,Founder.id==AuthSession.founder_id).where(
            AuthSession.id==sid,AuthSession.founder_id==JUDGE_OWNER,
            AuthSession.session_token_hash==authority.session_token_hash,
        ))).one_or_none()
        if row is None:
            raise _held()
        auth,founder,adult_id,adult_status,egress_id,egress_status=row
        if (auth.revoked_at is not None or auth.expires_at<=datetime.now(UTC)
            or auth.permission_epoch!=authority.permission_epoch
            or founder.id!=JUDGE_OWNER or founder.erased_at is not None
            or founder.practice_mode_enabled is not False
            or founder.permission_epoch!=authority.permission_epoch
            or adult_id is None or adult_status!="granted"
            or purpose and (egress_id is None or egress_status!="granted")):
            raise _held()
        validate_csrf_and_origin(request,auth.csrf_token_hash)
        # Final synchronous scope and strict barrier check after the awaited
        # current DB authority read; missing required file fails closed.
        _strict_scope_barrier(self._invitation,request,authority,purpose=purpose)
        return (str(adult_id),str(egress_id)) if purpose else None

    def _match(self,state: _EventState | None,claim: JudgeClaim,authority: PlannerAuthorityContext,
               *,active: bool,grants: tuple[str,str] | None=None) -> _EventState:
        if (state is None or state.claim!=claim or claim.auth_session_id!=_cookie_session_id(authority.session_id)
            or claim.permission_epoch!=authority.permission_epoch
            or (active and (state.closed or datetime.now(UTC)>=claim.expires_at
                or claim.expires_at!=self._invitation.expires_at
                or grants!=(claim.adult_grant_id,claim.egress_grant_id)))):
            raise _held()
        return state

    async def claim(self,request: Request,authority: PlannerAuthorityContext,*,
                    scenario_id: str,ttl_seconds: int,max_attempts: int) -> JudgeClaim:
        if ((request.method,request.url.path)!=("POST",_BASE+"/synthetic-session")
            or scenario_id!=JUDGE_SCENARIO or type(ttl_seconds) is not int or ttl_seconds!=JUDGE_TTL
            or type(max_attempts) is not int or max_attempts!=JUDGE_CAP):
            raise _held()
        exp=await self._authorize(request,authority,purpose=True)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            await lock_owner_ledger(session,JUDGE_OWNER)
            state=await _read(session)
            grants=await self._session(session,request,authority,purpose=True)
            if grants is None:
                raise _held()
            if state is not None:
                raise _held("JUDGE_EVENT_ALREADY_USED",status=409)
            claim=JudgeClaim(uuid4().hex,_cookie_session_id(authority.session_id),
                             authority.permission_epoch,exp,*grants)
            _append(session,_OPEN,{"claim_id":claim.claim_id,"auth_session_id":authority.session_id,
                "permission_epoch":claim.permission_epoch,"expires_at":claim.expires_at.isoformat(),
                "adult_grant_id":claim.adult_grant_id,"egress_grant_id":claim.egress_grant_id,
                "scenario":JUDGE_SCENARIO,"model":JUDGE_MODEL,"max_attempts":JUDGE_CAP})
        # A failed or lost postflight consumes the invitation.
        await self._authorize(request,authority,purpose=True)
        return claim

    async def bind(self,request: Request,authority: PlannerAuthorityContext,claim: JudgeClaim,
                   synthetic_session_id: str) -> JudgeClaim:
        if ((request.method,request.url.path)!=("POST",_BASE+"/synthetic-session")
            or not isinstance(synthetic_session_id,str) or not _RUN.fullmatch(synthetic_session_id)
            or claim.synthetic_session_id is not None):
            raise _held()
        await self._authorize(request,authority,purpose=True)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            await lock_owner_ledger(session,JUDGE_OWNER)
            state=await _read(session)
            grants=await self._session(session,request,authority,purpose=True)
            self._match(state,claim,authority,active=True,grants=grants)
            _append(session,_BIND,{"claim_id":claim.claim_id,"synthetic_session_id":synthetic_session_id})
        await self._authorize(request,authority,purpose=True)
        return replace(claim,synthetic_session_id=synthetic_session_id)

    async def reserve(self,request: Request,authority: PlannerAuthorityContext,claim: JudgeClaim,*,
                      case_id: str,pinned_model: str,synthetic_session_id: str) -> JudgeDispatchSlot:
        if ((request.method,request.url.path)!=("POST",_BASE+"/turn") or pinned_model!=JUDGE_MODEL
            or not isinstance(case_id,str) or not _CASE.fullmatch(case_id)
            or claim.synthetic_session_id is None or synthetic_session_id!=claim.synthetic_session_id
            or request.headers.get("x-sahayak-synthetic-session-id")!=synthetic_session_id):
            raise _held()
        await self._authorize(request,authority,purpose=True)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            await lock_owner_ledger(session,JUDGE_OWNER)
            state=await _read(session)
            grants=await self._session(session,request,authority,purpose=True)
            state=self._match(state,claim,authority,active=True,grants=grants)
            if len(state.slots)>=JUDGE_CAP:
                raise _exhausted()
            slot=JudgeDispatchSlot(claim,len(state.slots)+1,case_id)
            _append(session,_SLOT,_slot_payload(slot))
        await self._authorize(request,authority,purpose=True)
        return slot

    async def _canonical_slot(self,session: AsyncSession,slot: JudgeDispatchSlot) -> None:
        # Never treat the lifetime reservation alone as permission to call a
        # model. Require the canonical budget's separate actual reservation for
        # the same owner, case, synthetic lease, pinned model and ordinal.
        rows=(await session.execute(select(AuditEvent.payload_json).where(
            AuditEvent.founder_id==JUDGE_OWNER,AuditEvent.event_type==ATTEMPT_AUDIT_EVENT,
            AuditEvent.entity_type=="planner_cases",AuditEvent.entity_id==slot.case_id,
            AuditEvent.model_version==JUDGE_MODEL,
            AuditEvent.payload_json["synthetic_session_id"].astext==slot.claim.synthetic_session_id,
            AuditEvent.payload_json["synthetic_session_attempt"].astext==str(slot.ordinal),
        ).limit(2))).scalars().all()
        if (len(rows)!=1 or not isinstance(rows[0],dict)
            or rows[0].get("synthetic_session_id")!=slot.claim.synthetic_session_id
            or type(rows[0].get("synthetic_session_attempt")) is not int
            or rows[0]["synthetic_session_attempt"]!=slot.ordinal
            or type(rows[0].get("max_per_synthetic_session")) is not int
            or rows[0]["max_per_synthetic_session"]!=JUDGE_CAP):
            raise _held()

    async def claim_dispatch_once(self,request: Request,authority: PlannerAuthorityContext,
                                  slot: JudgeDispatchSlot) -> None:
        """Durably consume a reserved slot once before the actual gateway.
        A lost response or process crash cannot make that slot dispatchable again."""
        if ((request.method,request.url.path)!=("POST",_BASE+"/turn")
            or request.headers.get("x-sahayak-synthetic-session-id")!=slot.claim.synthetic_session_id):
            raise _held()
        await self._authorize(request,authority,purpose=True)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            await lock_owner_ledger(session,JUDGE_OWNER)
            state=await _read(session)
            await self._canonical_slot(session,slot)
            grants=await self._session(session,request,authority,purpose=True)
            state=self._match(state,slot.claim,authority,active=True,grants=grants)
            if not state.slots or state.slots[-1]!=slot or slot.ordinal in state.dispatched:
                raise _held()
            _append(session,_DISPATCH,_slot_payload(slot))
        await self.verify_dispatch_slot(request,authority,slot)

    async def verify_dispatch_slot(self,request: Request,authority: PlannerAuthorityContext,
                                   slot: JudgeDispatchSlot,*,require_dispatched: bool=True) -> None:
        """Future canonical gateway must check pre-dispatch AND post-response,
        alongside its current synthetic case/action checks. No new reservation."""
        if ((request.method,request.url.path)!=("POST",_BASE+"/turn")
            or request.headers.get("x-sahayak-synthetic-session-id")!=slot.claim.synthetic_session_id):
            raise _held()
        await self._authorize(request,authority,purpose=True)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            await lock_owner_ledger(session,JUDGE_OWNER)
            state=await _read(session)
            await self._canonical_slot(session,slot)
            grants=await self._session(session,request,authority,purpose=True)
            state=self._match(state,slot.claim,authority,active=True,grants=grants)
            if (not state.slots or state.slots[-1]!=slot
                or (require_dispatched and slot.ordinal not in state.dispatched)):
                raise _held()
        # The transaction release is also awaited. No successful return after
        # a newly missing/retired barrier or global stop, even at this boundary.
        _strict_scope_barrier(self._invitation,request,authority,purpose=True)

    async def attempts_used(self,request: Request,authority: PlannerAuthorityContext,claim: JudgeClaim) -> int:
        if (request.url.path not in {_BASE+"/synthetic-session",_BASE+"/synthetic-session-status",_BASE+"/turn"}
            and not (request.method == "GET" and request.url.path.startswith(_BASE+"/cases/"))):
            raise _held()
        await self._authorize(request,authority,purpose=False)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            state=await _read(session)
            await self._session(session,request,authority,purpose=False)
            count=len(self._match(state,claim,authority,active=False).slots)
        _strict_scope_barrier(self._invitation,request,authority,purpose=False)
        return count

    async def verify_read(self, request: Request, authority: PlannerAuthorityContext) -> None:
        """Verify an adult cookie within the exact profile before any status/read."""
        await self._authorize(request, authority, purpose=False)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            await self._session(session, request, authority, purpose=False)

    async def close(self,request: Request,authority: PlannerAuthorityContext,claim: JudgeClaim) -> None:
        if ((request.method,request.url.path)!=("DELETE",_BASE+"/synthetic-session")
            or not claim.synthetic_session_id
            or request.headers.get("x-sahayak-synthetic-session-id")!=claim.synthetic_session_id):
            raise _held()
        # Explicit close still permitted after stop, expiry or purpose
        # withdrawal, for the same still-authenticated adult owner/session.
        await self._authorize(request,authority,purpose=False)
        async with founder_rls_transaction(JUDGE_OWNER) as session:
            await lock_owner_ledger(session,JUDGE_OWNER)
            state=await _read(session)
            await self._session(session,request,authority,purpose=False)
            state=self._match(state,claim,authority,active=False)
            if not state.closed:
                _append(session,_CLOSE,{"claim_id":claim.claim_id,"synthetic_session_id":claim.synthetic_session_id})


class JudgeAttemptBudget:
    """A dormant request-bound supplemental lifetime guard for the existing
    canonical budget protocol. The event reservation is committed first and
    NEVER refunded even if the normal budget or later provider fails.
    """

    def __init__(self,event: PostgresJudgeEvent,request: Request,authority: PlannerAuthorityContext,
                 claim: JudgeClaim) -> None:
        self._event,self._request,self._authority,self._claim=event,request,authority,claim
        self._canonical=PostgresPlannerAttemptBudget()
        self.slot: JudgeDispatchSlot | None = None
        self._invoked=False

    async def reserve_attempt(self,*,founder_id: UUID,case_id: str,pinned_model: str,max_per_case: int,
                              max_per_owner_hour: int,synthetic_session_id: str | None=None,
                              max_per_synthetic_session: int | None=None) -> BudgetReservation:
        if (self._invoked or founder_id!=JUDGE_OWNER or max_per_synthetic_session!=JUDGE_CAP
            or synthetic_session_id is None or not 1<=max_per_case<=JUDGE_CAP or max_per_owner_hour<1):
            raise _held()
        self._invoked=True
        self.slot=await self._event.reserve(self._request,self._authority,self._claim,
            case_id=case_id,pinned_model=pinned_model,synthetic_session_id=synthetic_session_id)
        ordinary=await self._canonical.reserve_attempt(founder_id=founder_id,case_id=case_id,
            pinned_model=pinned_model,max_per_case=max_per_case,max_per_owner_hour=max_per_owner_hour,
            synthetic_session_id=synthetic_session_id,max_per_synthetic_session=max_per_synthetic_session)
        # Any earlier event reservation that never became a canonical budget
        # reservation is terminal; never authorize a different ordinal later.
        if ordinary.synthetic_session_attempts_used!=self.slot.ordinal:
            raise _held()
        await self._event.verify_dispatch_slot(self._request,self._authority,self.slot,require_dispatched=False)
        remaining=JUDGE_CAP-self.slot.ordinal
        return replace(ordinary,case_remaining=min(ordinary.case_remaining,remaining),
                       owner_hour_remaining=min(ordinary.owner_hour_remaining,remaining),
                       synthetic_session_attempts_used=self.slot.ordinal,synthetic_session_remaining=remaining)

    async def get_synthetic_session_attempts_used(self,*,founder_id: UUID,synthetic_session_id: str) -> int:
        if founder_id!=JUDGE_OWNER or synthetic_session_id!=self._claim.synthetic_session_id:
            raise _held()
        count=await self._event.attempts_used(self._request,self._authority,self._claim)
        normal=await self._canonical.get_synthetic_session_attempts_used(
            founder_id=founder_id,synthetic_session_id=synthetic_session_id)
        if normal>count:
            raise _held()
        return count
