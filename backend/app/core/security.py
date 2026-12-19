"""Authentication, PIN hashing, JWT verification, and server-derived founder_id."""

import hashlib
import hmac
import re
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings

_password_hasher = PasswordHasher()
_bearer_scheme = HTTPBearer(auto_error=False)


def normalize_phone_digits(phone: str) -> str:
    digits = re.sub(r"\D", "", phone)
    if len(digits) < 10:
        raise ValueError("Phone number must contain at least 10 digits.")
    return digits[-10:]


def hash_phone(phone: str) -> str:
    """Deterministic HMAC-SHA256 hash of normalized phone digits (never stores raw phone)."""
    settings = get_settings()
    normalized = normalize_phone_digits(phone)
    return hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        normalized.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def hash_secret(secret: str) -> str:
    """Hash a password or shared-phone PIN using Argon2id."""
    return _password_hasher.hash(secret)


def verify_secret(secret: str, hashed: str) -> bool:
    """Constant-time Argon2 verification."""
    try:
        return _password_hasher.verify(hashed, secret)
    except VerifyMismatchError:
        return False


def create_access_token(founder_id: UUID, *, expires_minutes: int | None = None) -> str:
    """Issue a signed JWT whose subject (`sub`) is the authoritative server founder_id."""
    settings = get_settings()
    ttl = expires_minutes if expires_minutes is not None else settings.jwt_expire_minutes
    now = datetime.now(UTC)
    payload = {
        "sub": str(founder_id),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=ttl)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> UUID:
    """Verify JWT signature/expiry and return server-authenticated founder UUID."""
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
        return UUID(str(subject))
    except (jwt.PyJWTError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc


async def get_current_founder_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> UUID:
    """FastAPI dependency deriving founder_id strictly from the authenticated bearer session."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return decode_access_token(credentials.credentials)


async def get_optional_founder_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> UUID | None:
    """Return authenticated founder UUID if Bearer header is present, else None (Guest Mode)."""
    if credentials is None or not credentials.credentials:
        return None
    return decode_access_token(credentials.credentials)
