"""Auth, shared-phone rate-limited PIN lock/recovery, and session endpoints (Flow F01)."""

from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy import select, text, update

from app.core.config import get_settings
from app.core.database import (
    ensure_founder_exists_in_tx,
    founder_rls_transaction,
    get_session_factory,
)
from app.core.exceptions import SahayakError
from app.core.features import require_feature
from app.core.language import normalize_short_lang
from app.core.rate_limit import rate_limit_dependency
from app.core.revocation_barrier import (
    check_barrier_allows,
    record_min_epoch,
    record_revoked_session_hash,
)
from app.core.rls import set_founder_rls
from app.core.security import (
    CSRF_COOKIE_NAME,
    clear_auth_cookies,
    create_access_token,
    generate_opaque_token,
    get_current_founder_id,
    hash_phone,
    hash_secret,
    hash_session_token,
    mark_founder_revoked_epoch,
    revoke_jwt_jti,
    set_auth_cookies,
    verify_secret,
)
from app.models.audit import AuditEvent
from app.models.founder import AuthSession, Founder
from app.schemas.domain import (
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthSessionStatusResponse,
    AuthTokenResponse,
    FounderPreferencesRequest,
    FounderProfileResponse,
    LogoutResponse,
    PinRecoverRequest,
    PinSetRequest,
    PinVerifyRequest,
    PinVerifyResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


_BETA_LANGUAGES = frozenset({"kn", "ta", "ml"})


def _enforce_language_gate(lang_code: str) -> None:
    if normalize_short_lang(lang_code, default="te") in _BETA_LANGUAGES:
        require_feature("ENABLE_BETA_LANGUAGES")


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("auth.register", max_requests=20))],
    response_model=AuthTokenResponse,
    summary="Register a founder account with RLS-isolated record creation (F01)",
)
async def register_founder(payload: AuthRegisterRequest, response: Response) -> AuthTokenResponse:
    _enforce_language_gate(payload.preferred_language)
    settings = get_settings()
    try:
        phone_digest = hash_phone(payload.phone)
    except ValueError as exc:
        raise SahayakError(
            code="INVALID_PHONE",
            message_en=str(exc),
            message_te="దయచేసి సరైన 10 అంకెల ఫోన్ నంబర్ ఇవ్వండి.",
            message_hi="कृपया सही 10 अंकों का फ़ोन नंबर दर्ज करें।",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    now = datetime.now(UTC)
    max_age_sec = settings.jwt_expire_minutes * 60
    raw_session = generate_opaque_token()
    raw_csrf = generate_opaque_token()

    factory = get_session_factory()
    async with factory() as session:
        async with session.begin():
            existing = (
                await session.execute(
                    text("SELECT id FROM auth_lookup_founder_by_phone_hash(:phone_hash)"),
                    {"phone_hash": phone_digest},
                )
            ).first()
            if existing is not None:
                raise SahayakError(
                    code="ACCOUNT_EXISTS",
                    message_en="An account with this phone number already exists.",
                    message_te="ఈ ఫోన్ నంబర్‌తో ఖాతా ఇప్పటికే ఉంది.",
                    message_hi="इस फ़ोन नंबर से खाता पहले से बना हुआ है।",
                    status_code=status.HTTP_409_CONFLICT,
                )

            founder_id = uuid4()
            await set_founder_rls(session, founder_id)

            founder = Founder(
                id=founder_id,
                phone_hash=phone_digest,
                display_name=payload.display_name.strip(),
                preferred_language=payload.preferred_language,
                password_hash=hash_secret(payload.password),
                pin_hash=hash_secret(payload.pin) if payload.pin else None,
                permission_epoch=1,
            )
            session.add(founder)
            await session.flush()
            session.add(
                AuthSession(
                    id=uuid4(),
                    founder_id=founder_id,
                    session_token_hash=hash_session_token(raw_session),
                    csrf_token_hash=hash_session_token(raw_csrf),
                    permission_epoch=1,
                    expires_at=now + timedelta(seconds=max_age_sec),
                )
            )
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type="founder_registered",
                    entity_type="founders",
                    entity_id=str(founder_id),
                    payload_json={"preferred_language": payload.preferred_language},
                )
            )

    set_auth_cookies(
        response,
        session_token=raw_session,
        csrf_token=raw_csrf,
        max_age_sec=max_age_sec,
    )
    response.headers["Cache-Control"] = "private, no-store"
    token = create_access_token(founder_id, permission_epoch=1)
    return AuthTokenResponse(
        access_token=token,
        founder_id=founder_id,
        display_name=payload.display_name.strip(),
        preferred_language=payload.preferred_language,
        practice_mode_enabled=False,
        csrf_token=raw_csrf,
        permission_epoch=1,
    )


@router.post(
    "/login",
    dependencies=[Depends(rate_limit_dependency("auth.login", max_requests=30))],
    response_model=AuthTokenResponse,
    summary="Authenticate founder and issue server-derived founder_id JWT + HttpOnly session cookie (F01/DATA-04)",
)
async def login_founder(payload: AuthLoginRequest, response: Response) -> AuthTokenResponse:
    settings = get_settings()
    try:
        phone_digest = hash_phone(payload.phone)
    except ValueError as exc:
        raise SahayakError(
            code="INVALID_PHONE",
            message_en=str(exc),
            message_te="దయచేసి సరైన 10 అంకెల ఫోన్ నంబర్ ఇవ్వండి.",
            message_hi="कृपया सही 10 अंकों का फ़ोन नंबर दर्ज करें।",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    now = datetime.now(UTC)
    max_age_sec = settings.jwt_expire_minutes * 60
    raw_session = generate_opaque_token()
    raw_csrf = generate_opaque_token()

    factory = get_session_factory()
    async with factory() as session:
        async with session.begin():
            row = (
                await session.execute(
                    text(
                        "SELECT id, display_name, preferred_language, password_hash, "
                        "practice_mode_enabled "
                        "FROM auth_lookup_founder_by_phone_hash(:phone_hash)"
                    ),
                    {"phone_hash": phone_digest},
                )
            ).mappings().first()

            if row is None or not verify_secret(payload.password, row["password_hash"]):
                raise SahayakError(
                    code="INVALID_CREDENTIALS",
                    message_en="Invalid phone number or password.",
                    message_te="ఫోన్ నంబర్ లేదా పాస్‌వర్డ్ తప్పుగా ఉంది.",
                    message_hi="फ़ोन नंबर या पासवर्ड गलत है।",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )

            founder_id = UUID(str(row["id"]))
            await set_founder_rls(session, founder_id)
            founder = await ensure_founder_exists_in_tx(session, founder_id)
            epoch = founder.permission_epoch
            allowed, _ = check_barrier_allows(founder_id, epoch=epoch)
            if not allowed:
                raise SahayakError(
                    code="ACCOUNT_ERASED",
                    message_en="This account has been erased or revoked and cannot sign in.",
                    message_te="ఈ ఖాతా తొలగించబడింది లేదా రద్దు చేయబడింది.",
                    message_hi="यह खाता मिटाया या निरस्त किया गया है और लॉगिन नहीं हो सकता।",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )
            session.add(
                AuthSession(
                    id=uuid4(),
                    founder_id=founder_id,
                    session_token_hash=hash_session_token(raw_session),
                    csrf_token_hash=hash_session_token(raw_csrf),
                    permission_epoch=epoch,
                    expires_at=now + timedelta(seconds=max_age_sec),
                )
            )
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type="founder_logged_in",
                    entity_type="founders",
                    entity_id=str(founder_id),
                    payload_json={},
                )
            )

    set_auth_cookies(
        response,
        session_token=raw_session,
        csrf_token=raw_csrf,
        max_age_sec=max_age_sec,
    )
    response.headers["Cache-Control"] = "private, no-store"
    return AuthTokenResponse(
        access_token=create_access_token(founder_id, permission_epoch=epoch),
        founder_id=founder_id,
        display_name=str(row["display_name"]),
        preferred_language=row["preferred_language"],
        practice_mode_enabled=bool(row["practice_mode_enabled"]),
        csrf_token=raw_csrf,
        permission_epoch=epoch,
    )


@router.get(
    "/session",
    response_model=AuthSessionStatusResponse,
    summary="Inspect the authenticated session mode, permission epoch, and CSRF cookie (DATA-04)",
)
async def get_session_status(
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> AuthSessionStatusResponse:
    response.headers["Cache-Control"] = "private, no-store"
    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        auth_mode: Literal["cookie", "bearer"] = (
            "cookie" if getattr(request.state, "auth_mode", "bearer") == "cookie" else "bearer"
        )
        csrf = request.cookies.get(CSRF_COOKIE_NAME) if auth_mode == "cookie" else None
        return AuthSessionStatusResponse(
            authenticated=True,
            founder_id=founder.id,
            auth_mode=auth_mode,
            permission_epoch=founder.permission_epoch,
            csrf_token=csrf,
        )


@router.get(
    "/me",
    response_model=FounderProfileResponse,
    summary="Return authenticated founder profile and shared-phone lock metadata (F01)",
)
async def get_me(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> FounderProfileResponse:
    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        return FounderProfileResponse(
            id=founder.id,
            display_name=founder.display_name,
            preferred_language=founder.preferred_language,  # type: ignore[arg-type]
            has_pin=founder.pin_hash is not None,
            pin_failed_attempts=founder.pin_failed_attempts,
            pin_locked_until=founder.pin_locked_until,
            inactivity_timeout_sec=founder.inactivity_timeout_sec,
            practice_mode_enabled=founder.practice_mode_enabled,
        )


@router.patch(
    "/preferences",
    response_model=FounderProfileResponse,
    summary="Update language, inactivity lock timeout, or ₹100 practice-mode toggle (F01)",
)
async def update_preferences(
    payload: FounderPreferencesRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> FounderProfileResponse:
    if payload.preferred_language is not None:
        _enforce_language_gate(payload.preferred_language)
    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        if payload.preferred_language is not None:
            founder.preferred_language = payload.preferred_language
        if payload.inactivity_timeout_sec is not None:
            founder.inactivity_timeout_sec = payload.inactivity_timeout_sec
        if payload.practice_mode_enabled is not None:
            founder.practice_mode_enabled = payload.practice_mode_enabled
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="preferences_updated",
                entity_type="founders",
                entity_id=str(founder_id),
                payload_json=payload.model_dump(exclude_none=True),
            )
        )
        return FounderProfileResponse(
            id=founder.id,
            display_name=founder.display_name,
            preferred_language=founder.preferred_language,  # type: ignore[arg-type]
            has_pin=founder.pin_hash is not None,
            pin_failed_attempts=founder.pin_failed_attempts,
            pin_locked_until=founder.pin_locked_until,
            inactivity_timeout_sec=founder.inactivity_timeout_sec,
            practice_mode_enabled=founder.practice_mode_enabled,
        )


@router.post(
    "/pin/set",
    response_model=PinVerifyResponse,
    summary="Set or update the 4-6 digit shared-phone privacy PIN (F01)",
)
async def set_pin(
    payload: PinSetRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> PinVerifyResponse:
    settings = get_settings()
    now = datetime.now(UTC)
    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        if founder.pin_hash is not None:
            is_locked = founder.pin_locked_until is not None and founder.pin_locked_until > now
            password_ok = bool(
                payload.current_password
                and verify_secret(payload.current_password, founder.password_hash)
            )
            current_pin_ok = bool(
                not is_locked
                and payload.current_pin
                and verify_secret(payload.current_pin, founder.pin_hash)
            )
            if is_locked and not password_ok:
                raise SahayakError(
                    code="PIN_LOCKED",
                    message_en="PIN is currently locked. Verify your account password or use PIN recovery.",
                    message_te="పిన్ ప్రస్తుతం లాక్‌లో ఉంది. మీ ఖాతా పాస్‌వర్డ్ నిర్ధారించండి లేదా పిన్ రికవరీ వాడండి.",
                    message_hi="पिन अभी लॉक है। अपने खाते का पासवर्ड सत्यापित करें या पिन रिकवरी का उपयोग करें।",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    details={"locked_until": founder.pin_locked_until.isoformat()},
                )
            if not (password_ok or current_pin_ok):
                raise SahayakError(
                    code="PIN_CHANGE_VERIFICATION_REQUIRED",
                    message_en="Current PIN or account password is required to change an existing PIN.",
                    message_te="ఉన్న పిన్ మార్చడానికి ప్రస్తుత పిన్ లేదా ఖాతా పాస్‌వర్డ్ అవసరం.",
                    message_hi="मौजूदा पिन बदलने के लिए वर्तमान पिन या खाता पासवर्ड ज़रूरी है।",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
        founder.pin_hash = hash_secret(payload.pin)
        founder.pin_failed_attempts = 0
        founder.pin_locked_until = None
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="pin_set",
                entity_type="founders",
                entity_id=str(founder_id),
                payload_json={},
            )
        )
    return PinVerifyResponse(
        verified=True,
        remaining_attempts=settings.pin_max_attempts,
        locked_until=None,
    )


@router.post(
    "/pin/verify",
    response_model=PinVerifyResponse,
    summary="Verify rate-limited shared-phone PIN with automatic lockout protection (F01)",
)
async def verify_pin(
    payload: PinVerifyRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> PinVerifyResponse:
    settings = get_settings()
    now = datetime.now(UTC)

    # Commit failed attempt counts inside the transaction BEFORE raising 401/429
    error_to_raise: SahayakError | None = None
    response_payload: PinVerifyResponse | None = None

    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)

        if founder.pin_hash is None:
            error_to_raise = SahayakError(
                code="PIN_NOT_SET",
                message_en="No shared-phone PIN is configured yet.",
                message_te="ఇంకా ఫోన్ లాక్ పిన్ సెట్ చేయలేదు.",
                message_hi="अभी तक फ़ोन लॉक पिन सेट नहीं किया गया है।",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        elif founder.pin_locked_until is not None and founder.pin_locked_until > now:
            remaining_sec = int((founder.pin_locked_until - now).total_seconds())
            error_to_raise = SahayakError(
                code="PIN_LOCKED",
                message_en=(
                    f"Too many wrong PIN attempts. Try again in {remaining_sec} seconds "
                    "or use PIN recovery."
                ),
                message_te=(
                    f"తప్పు పిన్ ఎక్కువసార్లు నమోదైంది. {remaining_sec} సెకన్ల తర్వాత "
                    "మళ్లీ ప్రయత్నించండి లేదా పిన్ రికవరీ వాడండి."
                ),
                message_hi=(
                    f"गलत पिन कई बार डाला गया। {remaining_sec} सेकंड बाद फिर कोशिश करें "
                    "या पिन रिकवरी का उपयोग करें।"
                ),
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                details={"locked_until": founder.pin_locked_until.isoformat()},
            )
        elif not verify_secret(payload.pin, founder.pin_hash):
            founder.pin_failed_attempts += 1
            remaining = max(0, settings.pin_max_attempts - founder.pin_failed_attempts)
            if founder.pin_failed_attempts >= settings.pin_max_attempts:
                founder.pin_locked_until = now + timedelta(seconds=settings.pin_lockout_seconds)
                session.add(
                    AuditEvent(
                        founder_id=founder_id,
                        event_type="pin_locked",
                        entity_type="founders",
                        entity_id=str(founder_id),
                        payload_json={"failed_attempts": founder.pin_failed_attempts},
                    )
                )
                error_to_raise = SahayakError(
                    code="PIN_LOCKED",
                    message_en="PIN locked due to repeated failed attempts.",
                    message_te="వరుస తప్పు పిన్ ప్రయత్నాల వల్ల లాక్ చేయబడింది.",
                    message_hi="लगातार गलत पिन डालने के कारण लॉक कर दिया गया है।",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    details={"locked_until": founder.pin_locked_until.isoformat()},
                )
            else:
                session.add(
                    AuditEvent(
                        founder_id=founder_id,
                        event_type="pin_failed",
                        entity_type="founders",
                        entity_id=str(founder_id),
                        payload_json={"failed_attempts": founder.pin_failed_attempts},
                    )
                )
                error_to_raise = SahayakError(
                    code="PIN_INVALID",
                    message_en=f"Incorrect PIN. {remaining} attempts remaining.",
                    message_te=f"తప్పు పిన్. ఇంకా {remaining} ప్రయత్నాలు మిగిలి ఉన్నాయి.",
                    message_hi=f"गलत पिन। अभी {remaining} प्रयास बाकी हैं।",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    details={"remaining_attempts": remaining},
                )
        else:
            founder.pin_failed_attempts = 0
            founder.pin_locked_until = None
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type="pin_verified",
                    entity_type="founders",
                    entity_id=str(founder_id),
                    payload_json={},
                )
            )
            response_payload = PinVerifyResponse(
                verified=True,
                remaining_attempts=settings.pin_max_attempts,
                locked_until=None,
            )

    if error_to_raise is not None:
        raise error_to_raise
    assert response_payload is not None
    return response_payload


@router.post(
    "/pin/recover",
    response_model=PinVerifyResponse,
    summary="Recover a locked shared-phone PIN after verifying account password (F01)",
)
async def recover_pin(
    payload: PinRecoverRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> PinVerifyResponse:
    settings = get_settings()
    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        if not verify_secret(payload.password, founder.password_hash):
            raise SahayakError(
                code="INVALID_PASSWORD",
                message_en="Account password verification failed for PIN recovery.",
                message_te="పిన్ రికవరీ కోసం పాస్‌వర్డ్ సరిపోలలేదు.",
                message_hi="पिन रिकवरी के लिए खाता पासवर्ड मेल नहीं खाया।",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        founder.pin_hash = hash_secret(payload.new_pin)
        founder.pin_failed_attempts = 0
        founder.pin_locked_until = None
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="pin_recovered",
                entity_type="founders",
                entity_id=str(founder_id),
                payload_json={},
            )
        )
    return PinVerifyResponse(
        verified=True,
        remaining_attempts=settings.pin_max_attempts,
        locked_until=None,
    )


@router.post(
    "/logout",
    response_model=LogoutResponse,
    summary="Revoke server session(s), clear auth cookies, and instruct PWA to purge sensitive local cache (F01/DATA-04)",
)
async def logout_founder(
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    revoke_all: bool = Query(default=False),
) -> LogoutResponse:
    now = datetime.now(UTC)
    session_id: UUID | None = getattr(request.state, "session_id", None)
    jwt_jti: str | None = getattr(request.state, "jwt_jti", None)
    new_epoch: int | None = None

    async with founder_rls_transaction(founder_id) as session:
        if revoke_all:
            founder = (
                await session.execute(select(Founder).where(Founder.id == founder_id))
            ).scalar_one_or_none()
            if founder is not None:
                founder.permission_epoch += 1
                new_epoch = founder.permission_epoch
            await session.execute(
                update(AuthSession)
                .where(AuthSession.founder_id == founder_id, AuthSession.revoked_at.is_(None))
                .values(revoked_at=now)
            )
        elif session_id is not None:
            await session.execute(
                update(AuthSession)
                .where(
                    AuthSession.id == session_id,
                    AuthSession.founder_id == founder_id,
                    AuthSession.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="founder_logged_out",
                entity_type="founders",
                entity_id=str(founder_id),
                payload_json={
                    "purge_local_cache_required": True,
                    "revoke_all": revoke_all,
                },
            )
        )

    if jwt_jti is not None:
        revoke_jwt_jti(jwt_jti)
    session_token_hash: str | None = getattr(request.state, "session_token_hash", None)
    if session_token_hash is not None:
        record_revoked_session_hash(session_token_hash)
    if new_epoch is not None:
        mark_founder_revoked_epoch(founder_id, new_epoch)
        record_min_epoch(founder_id, new_epoch)
    clear_auth_cookies(response)
    response.headers["Cache-Control"] = "private, no-store"
    return LogoutResponse(logged_out=True, purge_local_cache_required=True)
