"""Separately deployed invited synthetic AI judge API. Never mount in app.main.

The ordinary planner router remains off. Only this exact same-origin service
composes its canonical schemas, state machine, validator, and pinned provider
with the durable judge event. No generic provider or business-write routes.
"""
import asyncio
import json
import os
import stat
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.api.v1 import auth, config, consents, context
from app.api.v1.founder_planner import (
    _authority_context,
    _synthetic_lease_header,
    _validate_case_id,
)
from app.core.config import Settings, get_settings
from app.core.database import dispose_engine, get_engine
from app.core.exceptions import SahayakError
from app.core.guardrails import require_adult_audience, require_egress_allowed
from app.core.rate_limit import rate_limit_dependency
from app.core.revocation_barrier import check_barrier_allows
from app.core.security import get_current_founder_id
from app.schemas.domain import AuthLoginRequest
from app.schemas.founder_planner import (
    FounderPlannerCaseDetail,
    FounderPlannerStatusResponse,
    FounderPlannerSyntheticSessionStatusResponse,
    PlannerRequest,
    PlannerTurn,
    SyntheticTestSessionCreateRequest,
)
from app.services.cofounder.planner.authority import (
    PlannerAuthorityContext,
    PostgresPlannerAuthorityVerifier,
)
from app.services.cofounder.planner.budget import PostgresPlannerAttemptBudget
from app.services.cofounder.planner.gateway import (
    PinnedGeminiPlannerGateway,
    PlannerProviderError,
    get_planner_counters,
    run_check_authorized,
)
from app.services.cofounder.planner.judge_event import (
    HOSTED_JUDGE_DB,
    HOSTED_JUDGE_ORIGIN,
    HOSTED_JUDGE_ROLE,
    JUDGE_CAP,
    JUDGE_MODEL,
    JUDGE_OWNER,
    JUDGE_TTL,
    JudgeAttemptBudget,
    JudgeClaim,
    JudgeInvitation,
    PostgresJudgeEvent,
    _held,
)
from app.services.cofounder.planner.service import (
    create_synthetic_test_session,
    get_planner_case_detail,
    get_synthetic_session_status,
    revoke_synthetic_test_session,
    run_planner_turn,
)

MODE = "isolated-synthetic-judge-v1"
PHONE = "0000000001"
DISPLAY_NAME = "Invited fictional judge"
PREFIX = "/v1/cofounder/planner"
HOST = HOSTED_JUDGE_ORIGIN.removeprefix("https://")
MAX_BODY_BYTES = 32_768
MAX_MODEL_INPUT_BYTES = 131_072


def _profile(settings: Settings) -> None:
    """Exact deployment identity; generic planner/gateways remain disabled."""
    try:
        db = make_url(settings.database_url)
    except Exception:
        raise RuntimeError("Judge DB configuration held") from None
    if (os.environ.get("JUDGE_PROFILE_MODE") != MODE
        or settings.app_env != "staging"
        or settings.cors_origins != HOSTED_JUDGE_ORIGIN
        or db.drivername != "postgresql+asyncpg"
        or db.database != HOSTED_JUDGE_DB or db.username != HOSTED_JUDGE_ROLE
        or not db.password or not db.host or dict(db.query) != {"ssl": "require"}
        or settings.database_admin_url != ""
        or not settings.require_cookie_session_auth or not settings.require_explicit_audience_gate
        or not settings.emergency_stop_writes or not settings.revocation_barrier_required
        or not settings.revocation_barrier_path
        or len(settings.jwt_secret_key) < 32 or settings.jwt_secret_key.startswith("dev-only")
        or settings.jwt_expire_minutes != 15
        or settings.staging_demo_enabled or settings.arena_allow_header_override
        or settings.founder_planner_enabled or settings.founder_planner_live_model_enabled
        or settings.founder_planner_allow_real_founder_data
        or settings.founder_planner_pinned_model != JUDGE_MODEL
        or settings.founder_planner_max_attempts_per_case != JUDGE_CAP
        or settings.founder_planner_max_attempts_per_owner_hour != JUDGE_CAP
        or any((v or "").strip() for v in (
            settings.gemini_api_key, settings.openai_api_key, settings.sarvam_api_key,
            settings.bhashini_api_key, settings.bhashini_user_id,
            settings.asr_provider, settings.tts_provider, settings.llm_provider, settings.vlm_provider,
        ))
        or any(v != "mock" for v in (
            settings.asr_model, settings.tts_model, settings.llm_model, settings.vlm_model,
        ))
        or any(os.environ.get(k) for k in (
            "RENDER_AUTH_TEST_MODE", "RENDER_AUTH_TEST_SOURCE_ADMIN_URL", "RENDER_STAGING_MODE",
        ))):
        raise RuntimeError("Judge deployment profile held")


def _invitation() -> JudgeInvitation:
    enabled = os.environ.get("JUDGE_ACTUAL_ENABLED") == "true"
    raw = os.environ.get("JUDGE_INVITATION_EXPIRES_AT", "")
    if not enabled:
        return JudgeInvitation(False, None, True)
    try:
        expires = datetime.fromisoformat(raw)
    except (ValueError, TypeError):
        raise RuntimeError("Judge invitation expiry held") from None
    now = datetime.now(UTC)
    if expires.utcoffset() != timedelta(0) or not now < expires <= now + timedelta(seconds=JUDGE_TTL):
        raise RuntimeError("Judge invitation expiry held")
    return JudgeInvitation(True, expires, True)


def _prepare_barrier(settings: Settings, *, initialize: bool, historical_activity: bool) -> None:
    """Cold, held-only creation on the dedicated volume, never repair/reset."""
    path = Path(settings.revocation_barrier_path)
    if (not path.is_absolute() or not path.parent.is_dir() or path.parent.is_symlink()
        or path.is_symlink()
        or (os.environ.get("RENDER") == "true"
            and path != Path("/var/data/judge/revocations.jsonl"))):
        raise RuntimeError("Judge persistent revocation path held")
    if initialize and (historical_activity or not settings.emergency_stop_egress
                       or os.environ.get("JUDGE_ACTUAL_ENABLED") == "true"
                       or os.environ.get("JUDGE_GEMINI_API_KEY")):
        raise RuntimeError("Judge barrier initialization held")
    if not path.exists():
        if not initialize:
            raise RuntimeError("Judge durable revocation file held")
        # Explicit first-install only. Atomic exclusive creation; never truncate,
        # repair, follow a final-component symlink, or reset an existing barrier.
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0)
        try:
            fd = os.open(path, flags, 0o600)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
            directory_fd = os.open(path.parent, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
            try:
                os.fsync(directory_fd)
            finally:
                os.close(directory_fd)
        except OSError:
            raise RuntimeError("Judge first barrier creation held") from None
    info = path.lstat()
    if (not stat.S_ISREG(info.st_mode) or (stat.S_IMODE(info.st_mode) & 0o077)
        or (hasattr(os, "getuid") and info.st_uid != os.getuid())):
        raise RuntimeError("Judge revocation file ownership held")
    if not check_barrier_allows(JUDGE_OWNER, epoch=1, require_existing_file=True)[0]:
        raise RuntimeError("Judge revocation barrier held")


async def _assert_runtime(settings: Settings, *, initialize_barrier: bool = False) -> bool:
    # A DSN name alone is not authority. Verify the actual role on the operator-
    # provisioned *separate* database, with a marker and no business mutations.
    _profile(settings)
    async with get_engine().connect() as conn:
        identity = (await conn.execute(text("""
            SELECT current_database()=:db AND current_user=:role
              AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999
              AND EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=current_user AND r.rolcanlogin
                AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole
                  OR r.rolinherit OR r.rolreplication)
                AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid)
                AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                    WHERE c.relowner=r.oid AND n.nspname='public')
                AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                    WHERE p.proowner=r.oid AND n.nspname='public')
                AND NOT EXISTS(SELECT 1 FROM pg_database d WHERE d.datname=current_database() AND d.datdba=r.oid))
              AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
              AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
              AND (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid())
        """), {"db": HOSTED_JUDGE_DB, "role": HOSTED_JUDGE_ROLE})).scalar_one()
        if identity is not True:
            raise RuntimeError("Judge runtime identity held")
        if (await conn.execute(text("SELECT version_num FROM public.alembic_version"))).scalars().all() != ["0006_written_quotes_and_barriers"]:
            raise RuntimeError("Judge schema lineage held")
        marker = (await conn.execute(text("SELECT mode, owner_id FROM public.sahayak_ai_judge_install"))).all()
        if marker != [(MODE, JUDGE_OWNER)]:
            raise RuntimeError("Judge install marker held")
        forbidden = (await conn.execute(text("""
            SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
              WHERE n.nspname='public' AND c.relkind IN ('r','p')
              AND (
                has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE')
                OR (c.relname NOT IN ('auth_sessions','audit_events')
                    AND has_any_column_privilege(current_user,c.oid,'INSERT'))
                OR (c.relname <> 'auth_sessions'
                    AND has_any_column_privilege(current_user,c.oid,'UPDATE'))
                OR (c.relname='auth_sessions' AND EXISTS(SELECT 1 FROM pg_attribute a
                    WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
                    AND a.attname<>'revoked_at' AND has_column_privilege(current_user,c.oid,a.attnum,'UPDATE')))
              ))
        """))).scalar_one()
        if forbidden is not False:
            raise RuntimeError("Judge unexpected write privileges")
        scoped = (await conn.execute(text("""
            SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relname IN
              ('founders','auth_sessions','consents','audit_events','founder_context')
              AND c.relrowsecurity AND c.relforcerowsecurity
              AND EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=c.oid)
        """))).scalar_one()
        if scoped != 5:
            raise RuntimeError("Judge required forced RLS held")
        if (await conn.execute(text("SELECT count(*) FROM public.founders"))).scalar_one() != 0:
            raise RuntimeError("Judge unscoped founder read held")
        await conn.execute(text("SELECT set_config('app.current_founder_id', :fid, true)"), {"fid": str(JUDGE_OWNER)})
        owner = (await conn.execute(text("SELECT id,display_name,preferred_language,practice_mode_enabled,erased_at FROM public.founders"))).all()
        if owner != [(JUDGE_OWNER, DISPLAY_NAME, "hi", False, None)]:
            raise RuntimeError("Judge fictional owner held")
        # Marker and owner were verified before touching the revocation file.
        # Any login or audit history permanently disqualifies first initialization.
        historical_activity = (await conn.execute(text("""
            SELECT EXISTS(SELECT 1 FROM public.auth_sessions)
              OR EXISTS(SELECT 1 FROM public.audit_events)
        """))).scalar_one()
        _prepare_barrier(settings, initialize=initialize_barrier, historical_activity=historical_activity is not False)
        # A process restart must not report a used invitation as available.
        return (await conn.execute(text("""
            SELECT EXISTS(SELECT 1 FROM public.audit_events
             WHERE founder_id=:fid AND entity_type='planner_judge_event')
        """), {"fid": JUDGE_OWNER})).scalar_one() is True


class _JudgeGateway:
    """Couple *actual* single provider dispatch to one durable judge slot."""
    def __init__(self, event: PostgresJudgeEvent, request: Request, authority: PlannerAuthorityContext,
                 budget: JudgeAttemptBudget, private_settings: Settings, current_enabled):
        self.event, self.request, self.authority = event, request, authority
        self.budget, self.private_settings = budget, private_settings
        self.current_enabled = current_enabled
        self.dispatched = False

    async def verify(self) -> None:
        if not self.current_enabled():
            raise _held()
        require_egress_allowed(self.request, purpose="founder_planner_turn")
        if self.budget.slot is not None:
            await self.event.verify_dispatch_slot(
                self.request, self.authority, self.budget.slot, require_dispatched=self.dispatched
            )

    async def generate_plan_turn(self, *, system_prompt, user_payload, response_schema, check_authorized):
        if self.dispatched or self.budget.slot is None:
            raise _held()
        envelope = len(json.dumps([system_prompt, user_payload, response_schema], ensure_ascii=False).encode("utf-8"))
        if envelope > MAX_MODEL_INPUT_BYTES:
            raise _held("JUDGE_INPUT_LIMIT")
        # Canonical service already checks fixed corpus + lease before budget.
        # Consume the separate durable one-shot dispatch permission first.
        await self.event.claim_dispatch_once(self.request, self.authority, self.budget.slot)
        self.dispatched = True

        async def current() -> None:
            await self.verify()
            await run_check_authorized(check_authorized)

        async with httpx.AsyncClient(trust_env=False, follow_redirects=False) as client:
            gateway = PinnedGeminiPlannerGateway(
                self.private_settings, pinned_model=JUDGE_MODEL, http_client=client
            )
            result = await gateway.generate_plan_turn(
                system_prompt=system_prompt, user_payload=user_payload,
                response_schema=response_schema, check_authorized=current,
            )
        await self.verify()
        return result


def _provider_hold(exc: PlannerProviderError, locale: str) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={
        "error_code": exc.code, "status": "hold", "message": exc.localized_message(locale),
        "retryable": False, "requested_model": exc.requested_model,
        "observed_model": exc.observed_model, "finish_reason": exc.finish_reason,
        "rejection_reason": exc.rejection_reason, "diagnostics": exc.diagnostics,
        "attempts": exc.attempts, "budget_remaining": exc.budget_remaining,
        "provider_status": exc.provider_status, "state_mutated": False,
    })


def create_judge_app() -> FastAPI:
    cfg = get_settings()
    _profile(cfg)
    invitation = _invitation()
    initialize_barrier = os.environ.get("JUDGE_INITIALIZE_BARRIER") == "true"
    if initialize_barrier and (invitation.enabled or not cfg.emergency_stop_egress
                               or os.environ.get("JUDGE_GEMINI_API_KEY")):
        raise RuntimeError("Judge barrier initialization requires held profile")
    # Gateway-only secret, deliberately not the global GEMINI_API_KEY. No
    # provider egress at import/startup. Do not pass it to frontend/children.
    private_key = os.environ.pop("JUDGE_GEMINI_API_KEY", "")
    if invitation.enabled and (not private_key.strip() or cfg.emergency_stop_egress
        or private_key in (cfg.jwt_secret_key, make_url(cfg.database_url).password)):
        raise RuntimeError("Judge live scope held")
    if not invitation.enabled and private_key:
        raise RuntimeError("Unapproved judge secret configuration held")
    private_cfg = cfg.model_copy(update={"gemini_api_key": private_key})
    event = PostgresJudgeEvent(invitation)
    verifier = PostgresPlannerAuthorityVerifier()
    claim: JudgeClaim | None = None
    aborted = False
    lock = asyncio.Lock()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        nonlocal aborted
        try:
            aborted = await _assert_runtime(cfg, initialize_barrier=initialize_barrier)
            yield
        finally:
            await dispose_engine()

    app = FastAPI(title=MODE, docs_url=None, redoc_url=None, openapi_url=None,
                  redirect_slashes=False, lifespan=lifespan)
    routes = APIRouter()

    def available() -> bool:
        return (invitation.enabled and invitation.expires_at is not None
                and datetime.now(UTC) < invitation.expires_at and not cfg.emergency_stop_egress
                and not aborted)

    @app.middleware("http")
    async def exclusive_ingress(request: Request, call_next):
        # Render's /ready probe is deliberately the only anonymous service probe;
        # all browser API requests have exact origin/host and adult audience.
        path = request.url.path
        if path != "/ready":
            origins = request.headers.getlist("origin")
            exact_origin = len(origins) <= 1 and (not origins or origins[0] == HOSTED_JUDGE_ORIGIN)
            if (request.headers.getlist("host") != [HOST] or not exact_origin
                or (request.method in {"POST", "DELETE"} and origins != [HOSTED_JUDGE_ORIGIN])
                or request.headers.getlist("authorization")
                or request.headers.getlist("x-sahayak-audience") != ["adult"]
                or (request.method != "GET" and request.url.query)
                or len(request.headers.getlist("x-csrf-token")) > 1
                or len(request.headers.getlist("x-sahayak-synthetic-session-id")) > 1):
                return JSONResponse(status_code=403, content={"status":"hold"}, headers={"Cache-Control":"private, no-store"})
            if request.method in {"POST", "DELETE"}:
                raw = request.headers.getlist("content-length")
                if (len(raw) != 1 or not raw[0].isdigit() or int(raw[0]) > MAX_BODY_BYTES):
                    return JSONResponse(status_code=413, content={"status":"hold"}, headers={"Cache-Control":"private, no-store"})
                body = await request.body()
                if len(body) != int(raw[0]) or len(body) > MAX_BODY_BYTES:
                    return JSONResponse(status_code=413, content={"status":"hold"}, headers={"Cache-Control":"private, no-store"})
        try:
            response = await call_next(request)
        except Exception:
            # ServerErrorMiddleware may otherwise re-raise to Uvicorn after
            # sending an error response. Keep upstream DB/provider errors and
            # request content out of server exception logs.
            response = JSONResponse(status_code=500, content={
                "status": "hold", "message": "Judge service unavailable."
            })
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(RequestValidationError)
    async def private_validation(_request: Request, _exc: RequestValidationError):
        return JSONResponse(status_code=422, content={"status":"hold","message":"Check the fictional input."})

    @app.exception_handler(SahayakError)
    async def private_hold(_request: Request, exc: SahayakError):
        return JSONResponse(status_code=exc.status_code, content={"error":{
            "code":exc.code, "message_en":exc.message_en, "message_te":exc.message_te,
            "message_hi":exc.message_hi, "details":{}}})

    @app.exception_handler(Exception)
    async def private_internal(_request: Request, _exc: Exception):
        # Do not echo/log provider keys, arbitrary rejected text or DSNs.
        return JSONResponse(status_code=500, content={"status":"hold","message":"Judge service unavailable."})

    @routes.get("/ready")
    async def readiness():
        return {"status":"ready" if available() else "held", "mode":MODE,
                "real_founder_data_allowed":False, "max_attempts":JUDGE_CAP}

    async def owner(request: Request, fid: Annotated[UUID, Depends(get_current_founder_id)]) -> UUID:
        require_adult_audience(request)
        if fid != JUDGE_OWNER or getattr(request.state, "auth_mode", None) != "cookie":
            raise _held()
        allowed, _ = check_barrier_allows(fid, epoch=request.state.permission_epoch,
                            session_token_hash=request.state.session_token_hash,
                            require_existing_file=True)
        if not allowed:
            raise _held()
        return fid

    Owner = Annotated[UUID, Depends(owner)]

    @routes.post("/v1/auth/login", dependencies=[Depends(rate_limit_dependency("judge.login", max_requests=10))])
    async def login(payload: AuthLoginRequest, request: Request, response: Response):
        require_adult_audience(request)
        if not available() or payload.phone != PHONE:
            raise _held("JUDGE_INVITATION_UNAVAILABLE")
        if not check_barrier_allows(JUDGE_OWNER, epoch=1, require_existing_file=True)[0]:
            raise _held("JUDGE_REVOCATION_HELD")
        result = await auth.login_founder(payload, response)
        if result.founder_id != JUDGE_OWNER:
            raise _held()
        return result

    @routes.get("/v1/auth/session")
    async def auth_session(request: Request, response: Response, fid: Owner):
        return await auth.get_session_status(request, response, fid)

    @routes.get("/v1/auth/me")
    async def me(fid: Owner):
        return await auth.get_me(fid)

    @routes.get("/v1/config/bootstrap")
    async def bootstrap():
        return await config.get_bootstrap_config()

    @routes.get("/v1/context/business-profile")
    async def business_profile(fid: Owner):
        return await context.get_business_profile(fid)

    @routes.get("/v1/context/capital-firewall")
    async def capital_firewall(fid: Owner):
        return await context.get_capital_firewall_status(fid)

    @routes.get("/v1/consents")
    async def consent_read(fid: Owner):
        return await consents.list_consents(fid)

    @routes.post("/v1/auth/logout")
    async def logout(request: Request, response: Response, fid: Owner):
        nonlocal aborted
        # Do not wait behind an in-flight provider dispatch. Retire it now;
        # the canonical postflight also rechecks the revoked cookie session.
        if claim is not None:
            aborted = True
        return await auth.logout_founder(request, response, fid, revoke_all=False)

    def canonical(authority, budget):
        return dict(authority=authority, authority_verifier=verifier, budget=budget,
            pinned_model=JUDGE_MODEL, live_model_enabled=available(),
            real_founder_data_allowed=False, emergency_stop_egress=cfg.emergency_stop_egress,
            app_env=cfg.app_env, has_injected_gateway=False, hosted_judge=invitation)

    def bound(request: Request, authority: PlannerAuthorityContext) -> JudgeClaim:
        if claim is None or claim.auth_session_id != authority.session_id.removeprefix("cookie:"):
            raise _held()
        if _synthetic_lease_header(request, authority, required=True) != claim.synthetic_session_id:
            raise _held()
        return claim

    @routes.get(PREFIX+"/status", response_model=FounderPlannerStatusResponse)
    async def planner_status(request: Request, fid: Owner):
        authority = _authority_context(request, fid)
        await event.verify_read(request, authority)
        counters = get_planner_counters()
        return FounderPlannerStatusResponse(planner_enabled=available(), live_model_enabled=available(),
            pinned_model=JUDGE_MODEL, real_founder_data_allowed=False,
            emergency_stop_egress=cfg.emergency_stop_egress, emergency_stop_writes=True,
            real_calls_observed=counters["real_calls"], mock_calls_observed=counters["mock_calls"],
            failed_calls_observed=counters["failed_calls"])

    @routes.post(PREFIX+"/synthetic-session", status_code=201,
                 response_model=FounderPlannerSyntheticSessionStatusResponse)
    async def open_lease(payload: SyntheticTestSessionCreateRequest, request: Request, fid: Owner):
        nonlocal claim, aborted
        async with lock:
            if not available() or claim is not None:
                raise _held()
            authority = _authority_context(request, fid)
            opened = await event.claim(request, authority, scenario_id=payload.scenario_id,
                                       ttl_seconds=payload.ttl_seconds, max_attempts=payload.max_attempts)
            try:
                result = await create_synthetic_test_session(payload=payload, max_attempts_per_case=JUDGE_CAP,
                    **canonical(authority, PostgresPlannerAttemptBudget()))
                if result.synthetic_session is None:
                    raise _held()
                claim = await event.bind(request, authority, opened, result.synthetic_session.synthetic_session_id)
                return result
            except BaseException:
                aborted = True
                raise

    @routes.get(PREFIX+"/synthetic-session-status",
                response_model=FounderPlannerSyntheticSessionStatusResponse)
    async def lease_status(request: Request, fid: Owner, case_id: str | None = None):
        async with lock:
            authority = _authority_context(request, fid)
            await event.verify_read(request, authority)
            expected = _synthetic_lease_header(request, authority, required=(case_id is not None))
            budget = PostgresPlannerAttemptBudget()
            if claim is not None:
                # A lease-free status is valid only for the exact event owner
                # cookie; it conveys no new grant or invitation.
                if claim.auth_session_id != authority.session_id.removeprefix("cookie:"):
                    raise _held()
                budget = JudgeAttemptBudget(event, request, authority, claim)
            return await get_synthetic_session_status(case_id=_validate_case_id(case_id) if case_id is not None else None,
                expected_synthetic_session_id=expected, **canonical(authority, budget))

    @routes.post(PREFIX+"/turn", response_model=PlannerTurn,
                 dependencies=[Depends(rate_limit_dependency("judge.turn", max_requests=12))])
    async def turn(payload: PlannerRequest, request: Request, fid: Owner):
        nonlocal aborted
        async with lock:
            if not available():
                raise _held()
            authority = _authority_context(request, fid)
            current_claim = bound(request, authority)
            budget = JudgeAttemptBudget(event, request, authority, current_claim)
            gateway = _JudgeGateway(event, request, authority, budget, private_cfg, available)
            try:
                return await run_planner_turn(payload=payload, authority=authority,
                    authority_verifier=verifier, budget=budget, pinned_model=JUDGE_MODEL,
                    max_attempts_per_case=JUDGE_CAP, max_attempts_per_owner_hour=JUDGE_CAP,
                    gateway=gateway, check_authorized=gateway.verify, enforce_synthetic_only=True,
                    expected_synthetic_session_id=current_claim.synthetic_session_id)
            except PlannerProviderError as exc:
                aborted = True
                return _provider_hold(exc, payload.locale)
            except BaseException:
                if budget.slot is not None:
                    aborted = True
                raise

    @routes.get(PREFIX+"/cases/{case_id}", response_model=FounderPlannerCaseDetail)
    async def read_case(case_id: str, request: Request, fid: Owner):
        async with lock:
            authority = _authority_context(request, fid)
            current_claim = bound(request, authority)
            await event.attempts_used(request, authority, current_claim)
            return await get_planner_case_detail(case_id=_validate_case_id(case_id), authority=authority,
                authority_verifier=verifier, expected_synthetic_session_id=current_claim.synthetic_session_id)

    @routes.delete(PREFIX+"/synthetic-session", response_model=FounderPlannerSyntheticSessionStatusResponse)
    async def close(request: Request, fid: Owner):
        nonlocal aborted
        # Stop is not serialized behind the model. Once a valid current lease
        # asks to close, fail closed immediately and persist its retirement.
        authority = _authority_context(request, fid)
        current_claim = bound(request, authority)
        aborted = True
        await event.close(request, authority, current_claim)
        return await revoke_synthetic_test_session(expected_synthetic_session_id=current_claim.synthetic_session_id,
            **canonical(authority, JudgeAttemptBudget(event, request, authority, current_claim)))

    app.include_router(routes)
    return app
