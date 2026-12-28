"""Default-off durable adult voice turn authority.

The only persistent values are login, scope and short-lived keyed digests.
No provider, recording, raw transcript, reasoning or financial write runs here.
Each action linearizes under PostgreSQL locks; dispatchers must not retry a
consumed lease, and must discard any result when completion is stale.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import founder_rls_transaction
from app.core.revocation_barrier import check_barrier_allows
from app.services.gateways.sarvam_speech import MAX_TRANSCRIPT, VOICES, SpeechRejected, _utterance

LEASE_SECONDS = 180
_TOKEN = re.compile(r"^[A-Za-z0-9_-]{43}$")
_ACTIVE = frozenset({"granted", "asr_claimed", "review", "confirmed"})


@dataclass(frozen=True, slots=True)
class Principal:
    founder_id: UUID
    session_id: UUID
    permission_epoch: int
    session_hash: str


@dataclass(frozen=True, slots=True)
class Approval:
    """Verified *server* projection, not user-provided audience/eligibility.

    Initial discovery may use the login as scope_id. Existing cases must use
    their verified current owner/case revision; re-check on every operation.
    No account age record or provider-retention proof is inferred here.
    """

    adult: bool
    permitted: bool
    scope_id: UUID
    grant_id: UUID
    scope_revision: int
    policy_version: str
    expires_at: datetime

    def valid(self, now: datetime) -> bool:
        return (
            self.adult is True
            and self.permitted is True
            and type(self.scope_id) is UUID
            and type(self.grant_id) is UUID
            and type(self.scope_revision) is int
            and 0 < self.scope_revision <= 2**63 - 1
            and isinstance(self.policy_version, str)
            and bool(re.fullmatch(r"[A-Za-z0-9_.-]{1,40}", self.policy_version))
            and isinstance(self.expires_at, datetime)
            and self.expires_at.tzinfo is not None
            and now < self.expires_at <= now + timedelta(minutes=15)
        )


Authorizer = Callable[[AsyncSession, Principal], Awaitable[Approval | None]]


def _reject(status=409, code="voice_turn_stale"):
    raise HTTPException(status_code=status, detail=code)


def _valid_text(value: str) -> None:
    try:
        _utterance(value, MAX_TRANSCRIPT)
    except SpeechRejected:
        _reject(422, "voice_text_invalid")


class VoiceAuthority:
    """PostgreSQL CAS authority shared across workers, never auto-enabled."""

    def __init__(
        self,
        *,
        enabled: bool = False,
        hmac_key: bytes = b"",
        approve: Authorizer | None = None,
    ):
        if enabled and (not isinstance(hmac_key, bytes) or len(hmac_key) < 32 or approve is None):
            raise ValueError("Voice authority requires independent server approval and key")
        self.enabled = enabled is True
        self.key = hmac_key
        self.approve = approve

    def _mac(self, purpose: bytes, principal: Principal, token: str, value: str = "") -> str:
        frame = (
            purpose
            + b"\0"
            + principal.founder_id.bytes
            + principal.session_id.bytes
            + principal.permission_epoch.to_bytes(8, "big")
            + token.encode("ascii")
            + b"\0"
            + value.encode("utf-8")
        )
        return hmac.new(self.key, frame, hashlib.sha256).hexdigest()

    def _available(self, *, processing: bool) -> None:
        if not self.enabled or (
            processing
            and (get_settings().emergency_stop_egress or get_settings().emergency_stop_writes)
        ):
            _reject(403, "voice_not_available")

    @asynccontextmanager
    async def _locked(self, p: Principal, *, processing=True):
        self._available(processing=False)
        if (
            type(p.founder_id) is not UUID
            or type(p.session_id) is not UUID
            or type(p.permission_epoch) is not int
            or not 0 < p.permission_epoch <= 2**31 - 1
            or not isinstance(p.session_hash, str)
            or not re.fullmatch(r"[0-9a-f]{64}", p.session_hash)
        ):
            _reject(403, "voice_not_available")
        # All paths use the same lock order: founder first, then auth session,
        # then authority. Existing logout/erase/epoch changes invalidate grants.
        # No network await is permitted inside this transaction or authorizer.
        try:
            async with founder_rls_transaction(p.founder_id) as db:
                await db.execute(
                    text("SELECT set_config('app.current_voice_session_id', :sid, true)"),
                    {"sid": str(p.session_id)},
                )
                bind = {"owner": p.founder_id, "sid": p.session_id}
                owner = (
                    (
                        await db.execute(
                            text(
                                "SELECT permission_epoch, erased_at FROM founders "
                                "WHERE id=:owner FOR SHARE"
                            ),
                            bind,
                        )
                    )
                    .mappings()
                    .first()
                )
                login = (
                    (
                        await db.execute(
                            text(
                                "SELECT permission_epoch, expires_at, revoked_at, session_token_hash "
                                "FROM auth_sessions WHERE founder_id=:owner AND id=:sid FOR UPDATE"
                            ),
                            bind,
                        )
                    )
                    .mappings()
                    .first()
                )
                now = (await db.execute(text("SELECT clock_timestamp()"))).scalar_one()
                if (
                    not owner
                    or not login
                    or owner["erased_at"] is not None
                    or login["revoked_at"] is not None
                    or login["expires_at"] <= now
                    or owner["permission_epoch"] != p.permission_epoch
                    or login["permission_epoch"] != p.permission_epoch
                    or not hmac.compare_digest(login["session_token_hash"], p.session_hash)
                ):
                    _reject(403, "voice_not_available")
                allowed, _ = check_barrier_allows(
                    p.founder_id, epoch=p.permission_epoch, session_token_hash=p.session_hash
                )
                if not allowed:
                    _reject(403, "voice_not_available")
                current = (
                    (
                        await db.execute(
                            text(
                                "SELECT * FROM voice_session_authority "
                                "WHERE founder_id=:owner AND session_id=:sid FOR UPDATE"
                            ),
                            bind,
                        )
                    )
                    .mappings()
                    .first()
                )
                approval = None
                if processing:
                    if not (
                        get_settings().emergency_stop_egress or get_settings().emergency_stop_writes
                    ):
                        approval = await self.approve(db, p) if self.approve is not None else None
                    now = (await db.execute(text("SELECT clock_timestamp()"))).scalar_one()
                    allowed, _ = check_barrier_allows(
                        p.founder_id, epoch=p.permission_epoch, session_token_hash=p.session_hash
                    )
                    denied = (
                        not allowed
                        or login["expires_at"] <= now
                        or get_settings().emergency_stop_egress
                        or get_settings().emergency_stop_writes
                        or type(approval) is not Approval
                        or not approval.valid(now)
                    )
                    superseded = (
                        not denied
                        and current
                        and current["state"] in _ACTIVE
                        and (
                            current["expires_at"] <= now
                            or current["grant_id"] != approval.grant_id
                            or current["scope_id"] != approval.scope_id
                            or current["scope_revision"] != approval.scope_revision
                            or current["policy_version"] != approval.policy_version
                        )
                    )
                    if (denied or superseded) and current and current["state"] in _ACTIVE:
                        await self._retire(db, bind, current, "cancelled")
                    if not denied and not superseded:
                        yield db, bind, current, approval, now, login["expires_at"]
                        return
                else:
                    yield db, bind, current, approval, now, login["expires_at"]
                    return
            # Commit retirement before returning stale/denied authorization.
            if superseded:
                _reject()
            _reject(403, "voice_not_available")
        except HTTPException:
            raise
        except Exception:
            # Never expose query bindings, auth/session records, or transcript MACs.
            _reject(503, "voice_not_available")

    @staticmethod
    def _revision(row, expected: int) -> None:
        if type(expected) is not int or expected != (row["revision"] if row else 0):
            _reject()

    def _require(self, row, p, expected, token, state, approval, now):
        self._revision(row, expected)
        if (
            not row
            or row["state"] != state
            or row["expires_at"] <= now
            or row["permission_epoch"] != p.permission_epoch
            or not isinstance(token, str)
            or not _TOKEN.fullmatch(token)
            or not hmac.compare_digest(row["token_mac"], self._mac(b"turn", p, token))
            or row["grant_id"] != approval.grant_id
            or row["scope_id"] != approval.scope_id
            or row["scope_revision"] != approval.scope_revision
            or row["policy_version"] != approval.policy_version
        ):
            _reject()

    @staticmethod
    async def _retire(db, bind, row, state):
        # Keep only the monotonically increasing revision and terminal status.
        await db.execute(
            text(
                "UPDATE voice_session_authority SET revision=revision+1, state=:state, "
                "scope_id=NULL, grant_id=NULL, scope_revision=NULL, policy_version=NULL, locale=NULL, "
                "token_mac=NULL, text_mac=NULL, expires_at=NULL "
                "WHERE founder_id=:owner AND session_id=:sid AND revision=:rev"
            ),
            {**bind, "rev": row["revision"], "state": state},
        )

    async def status(self, p: Principal) -> dict:
        # Status never resumes a grant or returns a token. Expired data is retired.
        async with self._locked(p, processing=False) as (db, bind, row, _, now, _):
            if not row:
                return {"revision": 0, "state": "idle"}
            if row["state"] in _ACTIVE and (
                row["expires_at"] <= now or row["permission_epoch"] != p.permission_epoch
            ):
                await self._retire(db, bind, row, "cancelled")
                return {"revision": row["revision"] + 1, "state": "cancelled"}
            return {"revision": row["revision"], "state": row["state"]}

    async def start(self, p: Principal, *, expected: int, locale: str, consent: bool):
        if consent is not True or locale not in VOICES:
            _reject(422, "voice_consent_required")
        async with self._locked(p) as (db, bind, row, approval, now, login_expires):
            self._revision(row, expected)
            token = secrets.token_urlsafe(32)
            expires = min(
                now + timedelta(seconds=LEASE_SECONDS), approval.expires_at, login_expires
            )
            values = {
                **bind,
                "rev": expected + 1,
                "epoch": p.permission_epoch,
                "scope": approval.scope_id,
                "grant": approval.grant_id,
                "scope_rev": approval.scope_revision,
                "policy": approval.policy_version,
                "locale": locale,
                "token": self._mac(b"turn", p, token),
                "expires": expires,
            }
            # Session row lock serializes first insert as well as replacement.
            await db.execute(
                text(
                    "INSERT INTO voice_session_authority ("
                    "founder_id,session_id,revision,permission_epoch,state,scope_id,grant_id,scope_revision,"
                    "policy_version,locale,token_mac,expires_at) VALUES "
                    "(:owner,:sid,:rev,:epoch,'granted',:scope,:grant,:scope_rev,:policy,:locale,:token,:expires) "
                    "ON CONFLICT(session_id) DO UPDATE SET revision=EXCLUDED.revision,"
                    "permission_epoch=EXCLUDED.permission_epoch,state='granted',"
                    "scope_id=EXCLUDED.scope_id,grant_id=EXCLUDED.grant_id,scope_revision=EXCLUDED.scope_revision,"
                    "policy_version=EXCLUDED.policy_version,locale=EXCLUDED.locale,"
                    "token_mac=EXCLUDED.token_mac,text_mac=NULL,expires_at=EXCLUDED.expires_at"
                ),
                values,
            )
            return {"revision": expected + 1, "state": "granted", "turn_token": token}

    async def cancel(self, p: Principal, *, expected: int):
        # Cancellation can still retire a valid login's lease if policy/egress
        # was withdrawn; it cannot touch a newer turn or another login.
        async with self._locked(p, processing=False) as (db, bind, row, _, _, _):
            self._revision(row, expected)
            if not row or row["state"] not in _ACTIVE:
                return {"revision": expected, "state": row["state"] if row else "idle"}
            await self._retire(db, bind, row, "cancelled")
            return {"revision": expected + 1, "state": "cancelled"}

    async def claim_asr(self, p: Principal, *, expected: int, token: str, locale: str):
        """Internal only, after media validation immediately before a single ASR send."""
        async with self._locked(p) as (db, bind, row, approval, now, _):
            self._require(row, p, expected, token, "granted", approval, now)
            if row["locale"] != locale:
                _reject()
            await self._advance(db, bind, expected, "asr_claimed")
            return expected + 1

    async def complete_asr(self, p: Principal, *, expected: int, token: str, locale: str):
        """Internal only, after validated ASR result; no transcript is persisted here."""
        async with self._locked(p) as (db, bind, row, approval, now, _):
            self._require(row, p, expected, token, "asr_claimed", approval, now)
            if row["locale"] != locale:
                _reject()
            await self._advance(db, bind, expected, "review")
            return {"revision": expected + 1, "state": "review"}

    @staticmethod
    async def _advance(db, bind, expected, state, text_mac=None):
        result = await db.execute(
            text(
                "UPDATE voice_session_authority SET revision=revision+1,state=:state,"
                "text_mac=:mac WHERE founder_id=:owner AND session_id=:sid AND revision=:rev"
            ),
            {**bind, "rev": expected, "state": state, "mac": text_mac},
        )
        if result.rowcount != 1:
            _reject()

    async def confirm(
        self, p: Principal, *, expected: int, token: str, transcript: str, confirmed: bool
    ):
        if confirmed is not True:
            _reject(422, "voice_confirmation_required")
        _valid_text(transcript)
        async with self._locked(p) as (db, bind, row, approval, now, _):
            self._require(row, p, expected, token, "review", approval, now)
            mac = self._mac(b"confirmed-text", p, token, transcript)
            await self._advance(db, bind, expected, "confirmed", mac)
            return {"revision": expected + 1, "state": "confirmed"}

    async def consume(self, p: Principal, *, expected: int, token: str, transcript: str):
        """Internal one-use gate before *separately approved* reasoning. No writes."""
        _valid_text(transcript)
        async with self._locked(p) as (db, bind, row, approval, now, _):
            self._require(row, p, expected, token, "confirmed", approval, now)
            if not hmac.compare_digest(
                row["text_mac"], self._mac(b"confirmed-text", p, token, transcript)
            ):
                _reject()
            await self._retire(db, bind, row, "consumed")
            return {"revision": expected + 1, "state": "consumed"}
