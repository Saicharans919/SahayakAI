"""Authentication, PIN hashing, HttpOnly cookie + CSRF double-submit, JWT verification & revocation."""

import hashlib
import hmac
import os
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from uuid import UUID, uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.core.config import get_settings
from app.core.exceptions import SahayakError
from app.core.revocation_barrier import (
    _barrier_unavailable_error,
    check_barrier_allows,
    is_barrier_healthy,
)

SESSION_COOKIE_NAME = "sahayak_session"
CSRF_COOKIE_NAME = "sahayak_csrf"
CSRF_HEADER_NAME = "X-CSRF-Token"
_MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})

_password_hasher = PasswordHasher()
_bearer_scheme = HTTPBearer(auto_error=False)

# Private Render auth-test ingress installs only the two verified synthetic
# digests. No key override for ordinary authentication, and no request or
# general settings input can install this process-local directory.
_TEST_PHONE_IDS = ("0000000001", "0000000002")
_test_phone_digests: tuple[str, str] | None = None


def _auth_test_phone_scope() -> bool:
    settings = get_settings()
    try:
        url = make_url(settings.database_url)
    except Exception:
        return False
    return (
        os.environ.get("RENDER_AUTH_TEST_MODE") == "authenticated-test-v1"
        and os.environ.get("RENDER_AUTH_TEST_BOOTSTRAPPED") == "authenticated-test-v1"
        and os.environ.get("RENDER_AUTH_TEST_GENERATION") == "g2"
        and os.environ.get("RENDER_AUTH_TEST_RECORDS") == "true"
        and re.fullmatch(r"[a-f0-9]{64}", os.environ.get("RENDER_AUTH_TEST_BOOT", "")) is not None
        and settings.app_env == "staging"
        and settings.require_cookie_session_auth
        and settings.require_explicit_audience_gate
        and settings.emergency_stop_writes
        and settings.emergency_stop_egress
        and settings.revocation_barrier_required
        and not settings.staging_demo_enabled
        and not settings.arena_allow_header_override
        and settings.asr_model == settings.tts_model == settings.llm_model == settings.vlm_model == "mock"
        and not settings.founder_planner_enabled
        and not settings.founder_planner_live_model_enabled
        and not settings.founder_planner_allow_real_founder_data
        and url.database == "sahayakai_auth_test_g2"
        and url.username == "sahayak_auth_test_g2_app"
    )


def _install_auth_test_phone_digests(digests: tuple[str, str]) -> None:
    global _test_phone_digests
    if (
        _test_phone_digests is not None
        or not _auth_test_phone_scope()
        or type(digests) is not tuple
        or len(digests) != 2
        or any(type(digest) is not str or re.fullmatch(r"[a-f0-9]{64}", digest) is None
               for digest in digests)
        or digests[0] == digests[1]
    ):
        raise RuntimeError("Synthetic phone directory unavailable")
    _test_phone_digests = digests

# Process-local revocation registry complementing server-side auth_sessions / founders.permission_epoch
_revoked_jtis: set[str] = set()
_revoked_min_epoch: dict[UUID, int] = {}
_erased_founders: set[UUID] = set()


def reset_revocation_cache() -> None:
    """Clear process-local JWT revocation caches (for test isolation)."""
    _revoked_jtis.clear()
    _revoked_min_epoch.clear()
    _erased_founders.clear()


def revoke_jwt_jti(jti: str | None) -> None:
    if jti:
        _revoked_jtis.add(jti)


def mark_founder_revoked_epoch(founder_id: UUID, new_epoch: int) -> None:
    current = _revoked_min_epoch.get(founder_id, 1)
    if new_epoch > current:
        _revoked_min_epoch[founder_id] = new_epoch


def mark_founder_erased(founder_id: UUID) -> None:
    _erased_founders.add(founder_id)


def is_jwt_revoked(founder_id: UUID, *, jti: str | None, epoch: int) -> bool:
    if founder_id in _erased_founders:
        return True
    if jti and jti in _revoked_jtis:
        return True
    min_epoch = _revoked_min_epoch.get(founder_id)
    return bool(min_epoch is not None and epoch < min_epoch)


def normalize_phone_digits(phone: str) -> str:
    digits = re.sub(r"\D", "", phone)
    if len(digits) < 10:
        raise ValueError("Phone number must contain at least 10 digits.")
    return digits[-10:]


def hash_phone(phone: str) -> str:
    """Deterministic HMAC-SHA256 hash of normalized phone digits (never stores raw phone)."""
    settings = get_settings()
    normalized = normalize_phone_digits(phone)
    if _test_phone_digests is not None:
        if not _auth_test_phone_scope() or normalized not in _TEST_PHONE_IDS:
            raise ValueError("Synthetic phone directory unavailable")
        return _test_phone_digests[_TEST_PHONE_IDS.index(normalized)]
    return hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        normalized.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def generate_opaque_token() -> str:
    """Cryptographically strong opaque URL-safe token for session or CSRF cookies."""
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str) -> str:
    """Domain-separated HMAC-SHA256 hash of an opaque session or CSRF token."""
    settings = get_settings()
    key = hashlib.sha256(
        b"sahayakai:session:v1:" + settings.jwt_secret_key.encode("utf-8")
    ).digest()
    return hmac.new(key, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()


def set_auth_cookies(
    response: Response,
    *,
    session_token: str,
    csrf_token: str,
    max_age_sec: int,
) -> None:
    """Set host-only HttpOnly session cookie + readable double-submit CSRF cookie (DATA-04)."""
    settings = get_settings()
    secure = settings.app_env not in ("development", "test")
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_token,
        max_age=max_age_sec,
        path="/",
        samesite="lax",
        secure=secure,
        httponly=True,
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=max_age_sec,
        path="/",
        samesite="lax",
        secure=secure,
        httponly=False,
    )


def clear_auth_cookies(response: Response) -> None:
    """Expire both session and CSRF cookies using matching host-only attributes."""
    settings = get_settings()
    secure = settings.app_env not in ("development", "test")
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        samesite="lax",
        secure=secure,
        httponly=True,
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        path="/",
        samesite="lax",
        secure=secure,
        httponly=False,
    )


def validate_csrf_and_origin(request: Request, expected_csrf_hash: str) -> None:
    """Enforce CSRF double-submit token and Origin allowlist on cookie-authenticated writes."""
    if request.method.upper() not in _MUTATING_METHODS:
        return

    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if origin:
        settings = get_settings()
        allowed = {o.rstrip("/") for o in settings.cors_origins_list}
        request_origin = f"{request.url.scheme}://{request.url.netloc}".rstrip("/")
        if origin not in allowed and origin != request_origin:
            raise SahayakError(
                code="CSRF_VALIDATION_FAILED",
                message_en="Request origin is not allowed for cookie-authenticated changes.",
                message_te="ఈ అభ్యర్థన మూలం అనుమతించబడలేదు.",
                message_hi="इस अनुरोध का स्रोत अनुमत नहीं है।",
                status_code=status.HTTP_403_FORBIDDEN,
            )

    csrf_header = (request.headers.get(CSRF_HEADER_NAME) or "").strip()
    csrf_cookie = (request.cookies.get(CSRF_COOKIE_NAME) or "").strip()
    if (
        not csrf_header
        or not csrf_cookie
        or not hmac.compare_digest(csrf_header, csrf_cookie)
        or not hmac.compare_digest(hash_session_token(csrf_header), expected_csrf_hash)
    ):
        raise SahayakError(
            code="CSRF_VALIDATION_FAILED",
            message_en="Missing or invalid CSRF token.",
            message_te="భద్రతా టోకెన్ (CSRF) లేదు లేదా చెల్లదు.",
            message_hi="सुरक्षा टोकन (CSRF) गायब है या अमान्य है।",
            status_code=status.HTTP_403_FORBIDDEN,
        )


def hash_secret(secret: str) -> str:
    """Hash a password or shared-phone PIN using Argon2id."""
    return _password_hasher.hash(secret)


def verify_secret(secret: str, hashed: str) -> bool:
    """Constant-time Argon2 verification."""
    try:
        return _password_hasher.verify(hashed, secret)
    except VerifyMismatchError:
        return False


def create_access_token(
    founder_id: UUID,
    *,
    expires_minutes: int | None = None,
    permission_epoch: int = 1,
) -> str:
    """Issue a signed JWT whose subject (`sub`) is the authoritative server founder_id."""
    settings = get_settings()
    ttl = expires_minutes if expires_minutes is not None else settings.jwt_expire_minutes
    now = datetime.now(UTC)
    payload = {
        "sub": str(founder_id),
        "jti": uuid4().hex,
        "epoch": permission_epoch,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=ttl)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token_claims(token: str) -> dict[str, Any]:
    """Verify JWT signature/expiry and return claims dict."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        subject = payload.get("sub")
        if not subject:
            raise ValueError("Missing subject claim")
        UUID(str(subject))
        return payload
    except (jwt.PyJWTError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc


def decode_access_token(token: str) -> UUID:
    """Verify JWT signature/expiry and return server-authenticated founder UUID."""
    claims = decode_access_token_claims(token)
    return UUID(str(claims["sub"]))


async def _authenticate_cookie_session(request: Request, raw_session_token: str) -> UUID:
    from app.core.database import get_session_factory

    if get_settings().revocation_barrier_required and not is_barrier_healthy():
        raise _barrier_unavailable_error()
    token_hash = hash_session_token(raw_session_token)
    now = datetime.now(UTC)
    factory = get_session_factory()
    async with factory() as session:
        async with session.begin():
            row = (
                await session.execute(
                    text(
                        "SELECT session_id, founder_id, csrf_token_hash, session_epoch, "
                        "expires_at, revoked_at, founder_epoch, founder_erased_at "
                        "FROM public.auth_lookup_session_by_token_hash(:token_hash)"
                    ),
                    {"token_hash": token_hash},
                )
            ).mappings().first()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session.",
        )
    if row["revoked_at"] is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been revoked.",
        )
    expires_at = row["expires_at"]
    if expires_at is None or expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has expired.",
        )
    if row["founder_erased_at"] is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account has been erased.",
        )
    if int(row["session_epoch"]) != int(row["founder_epoch"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session invalidated due to permission epoch change.",
        )

    validate_csrf_and_origin(request, str(row["csrf_token_hash"]))

    founder_id = UUID(str(row["founder_id"]))
    founder_epoch = int(row["founder_epoch"])
    allowed, reason = check_barrier_allows(
        founder_id,
        epoch=founder_epoch,
        session_token_hash=token_hash,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Session blocked by security barrier ({reason}).",
        )
    request.state.auth_mode = "cookie"
    request.state.session_id = UUID(str(row["session_id"]))
    request.state.session_token_hash = token_hash
    request.state.permission_epoch = founder_epoch
    return founder_id


async def _authenticate_bearer(request: Request, token: str) -> UUID:
    if get_settings().revocation_barrier_required and not is_barrier_healthy():
        raise _barrier_unavailable_error()
    if get_settings().require_cookie_session_auth:
        raise SahayakError(
            code="COOKIE_SESSION_REQUIRED",
            message_en="Legacy Bearer token auth is disabled; use HttpOnly session cookie auth.",
            message_te="పాత టోకెన్ లాగిన్ ఆపివేయబడింది. దయచేసి మళ్లీ లాగిన్ చేయండి.",
            message_hi="पुराना टोकन लॉगिन बंद है। कृपया दोबारा लॉगिन करें।",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    claims = decode_access_token_claims(token)
    founder_id = UUID(str(claims["sub"]))
    raw_jti = claims.get("jti")
    jti = str(raw_jti) if raw_jti else None
    raw_epoch = claims.get("epoch", 1)
    epoch = raw_epoch if isinstance(raw_epoch, int) else 1
    if is_jwt_revoked(founder_id, jti=jti, epoch=epoch):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has been revoked.",
        )
    allowed, reason = check_barrier_allows(founder_id, epoch=epoch)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication blocked by security barrier ({reason}).",
        )
    request.state.auth_mode = "bearer"
    request.state.jwt_jti = jti
    request.state.permission_epoch = epoch
    return founder_id


async def get_current_founder_id(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> UUID:
    """Derive founder_id from HttpOnly cookie + CSRF or (when allowed) Bearer JWT."""
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if credentials is not None and credentials.credentials:
        if get_settings().require_cookie_session_auth and cookie_token:
            return await _authenticate_cookie_session(request, cookie_token)
        return await _authenticate_bearer(request, credentials.credentials)
    if cookie_token:
        return await _authenticate_cookie_session(request, cookie_token)
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required.",
    )


async def get_optional_founder_id(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> UUID | None:
    """Return authenticated founder UUID if session cookie or (when allowed) Bearer is present, else None."""
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if credentials is not None and credentials.credentials:
        if get_settings().require_cookie_session_auth and cookie_token:
            return await _authenticate_cookie_session(request, cookie_token)
        return await _authenticate_bearer(request, credentials.credentials)
    if cookie_token:
        return await _authenticate_cookie_session(request, cookie_token)
    return None
