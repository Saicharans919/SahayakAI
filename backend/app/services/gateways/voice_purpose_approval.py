"""Persistent, server-owned purpose approval projection for dormant voice authority.

The project has no real verified-adult identity service yet. An authenticated
operator/evidence service must supply an opaque, verified adult evidence reference;
the browser never supplies it. No issuance or verification endpoint is mounted.
Runtime app has SELECT only on the approval table. Never pass sensitive identity
documents or DOBs here.
"""

from __future__ import annotations

import hmac
import re
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.revocation_barrier import check_barrier_allows
from app.core.rls import set_founder_rls
from app.services.gateways.voice_session_authority import Approval, Principal, VoiceAuthority


class ApprovalDenied(RuntimeError):
    """Stable error without evidence identifiers, tokens or owner content."""


@dataclass(frozen=True, slots=True)
class VerifiedAdultEvidence:
    """Trusted control-plane result only, NOT a verifier or a user declaration."""

    owner: UUID
    evidence_ref: UUID
    valid_until: datetime

    def valid(self, owner: UUID, now: datetime) -> bool:
        return (
            type(self.owner) is UUID
            and self.owner == owner
            and type(self.evidence_ref) is UUID
            and self.evidence_ref.int != 0
            and isinstance(self.valid_until, datetime)
            and self.valid_until.tzinfo is not None
            and self.valid_until > now
        )


async def _latest_consent(db: AsyncSession, owner: UUID):
    # Existing voice consent writer locks this founder exclusively before adding
    # status and assigns monotonic granted_at. Voice authority holds FOR SHARE.
    rows = (
        (
            await db.execute(
                text(
                    "SELECT id, status, policy_version,granted_at FROM consents "
                    "WHERE founder_id=:owner AND purpose='voice_transcription' "
                    "ORDER BY granted_at DESC,id DESC LIMIT 2"
                ),
                {"owner": owner},
            )
        )
        .mappings()
        .all()
    )
    if not rows or (len(rows) == 2 and rows[0]["granted_at"] == rows[1]["granted_at"]):
        return None  # Old ambiguous imports must not be ordered by random UUID.
    return rows[0]


async def _case(db: AsyncSession, owner: UUID, venture: UUID):
    # Lock the current revision for the exact owner, not a stale displayed case.
    return (
        (
            await db.execute(
                text(
                    "SELECT case_revision,status FROM venture_cases "
                    "WHERE founder_id=:owner AND venture_id=:venture FOR SHARE"
                ),
                {"owner": owner, "venture": venture},
            )
        )
        .mappings()
        .first()
    )


async def read_persisted_approval(db: AsyncSession, p: Principal) -> Approval | None:
    """Read-only projection invoked inside VoiceAuthority's locked transaction."""
    row = (
        (
            await db.execute(
                text(
                    "SELECT generation,grant_id,permission_epoch,consent_id,policy_version,"
                    "verified_adult_ref,venture_id,scope_revision,issued_at,expires_at,revoked_at "
                    "FROM voice_purpose_approvals WHERE founder_id=:owner AND session_id=:sid"
                ),
                {"owner": p.founder_id, "sid": p.session_id},
            )
        )
        .mappings()
        .first()
    )
    now = (await db.execute(text("SELECT clock_timestamp()"))).scalar_one()
    if (
        not row
        or row["permission_epoch"] != p.permission_epoch
        or row["revoked_at"] is not None
        or row["issued_at"] > now
        or row["expires_at"] <= now
        or row["verified_adult_ref"].int == 0
    ):
        return None
    current = await _latest_consent(db, p.founder_id)
    if (
        not current
        or current["status"] != "granted"
        or current["granted_at"] > now
        or current["id"] != row["consent_id"]
        or current["policy_version"] != row["policy_version"]
    ):
        return None
    if row["venture_id"] is not None:
        case = await _case(db, p.founder_id, row["venture_id"])
        if not case or case["status"] != "active" or case["case_revision"] != row["scope_revision"]:
            return None
    # Discovery without a saved case is login-scoped, not a made-up case record.
    # New random grant identity plus monotonic generation prevents resurrecting
    # an older lease even after deletion/recreation of an approval row.
    return Approval(
        adult=True,
        permitted=True,
        scope_id=UUID(str(row["venture_id"])) if row["venture_id"] is not None else p.session_id,
        grant_id=UUID(str(row["grant_id"])),
        scope_revision=row["scope_revision"],
        policy_version=row["policy_version"],
        expires_at=row["expires_at"],
    )


def persisted_voice_authority(*, enabled: bool = False, hmac_key: bytes = b""):
    """Reusable factory; never called by shared app/Render bootstrap."""
    return VoiceAuthority(enabled=enabled, hmac_key=hmac_key, approve=read_persisted_approval)


async def _operator_lock(db: AsyncSession, p: Principal):
    # The caller is an isolated control-plane transaction with narrowly reviewed
    # issuance privileges, never the ordinary runtime connection or browser.
    privileged = (
        await db.execute(
            text(
                "SELECT has_table_privilege(current_user,'public.voice_purpose_approvals','INSERT') "
                "AND has_table_privilege(current_user,'public.voice_purpose_approvals','UPDATE')"
            )
        )
    ).scalar_one()
    if not privileged:
        raise ApprovalDenied("voice_approval_denied")
    await set_founder_rls(db, p.founder_id)
    await db.execute(
        text("SELECT set_config('app.current_voice_session_id', :sid, true)"),
        {"sid": str(p.session_id)},
    )
    args = {"owner": p.founder_id, "sid": p.session_id}
    owner = (
        (
            await db.execute(
                text("SELECT permission_epoch,erased_at FROM founders WHERE id=:owner FOR SHARE"),
                args,
            )
        )
        .mappings()
        .first()
    )
    login = (
        (
            await db.execute(
                text(
                    "SELECT permission_epoch,revoked_at,expires_at,session_token_hash "
                    "FROM auth_sessions WHERE founder_id=:owner AND id=:sid FOR UPDATE"
                ),
                args,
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
        or not check_barrier_allows(
            p.founder_id, epoch=p.permission_epoch, session_token_hash=p.session_hash
        )[0]
    ):
        raise ApprovalDenied("voice_approval_denied")
    previous = (
        (
            await db.execute(
                text(
                    "SELECT generation,revoked_at,consent_id FROM voice_purpose_approvals "
                    "WHERE founder_id=:owner AND session_id=:sid FOR UPDATE"
                ),
                args,
            )
        )
        .mappings()
        .first()
    )
    return args, previous, now, login["expires_at"]


async def issue_verified_approval(
    db: AsyncSession,
    p: Principal,
    *,
    evidence: VerifiedAdultEvidence,
    consent_id: UUID,
    venture_id: UUID | None,
    expected_generation: int,
) -> int:
    """Operator-only service primitive, not a real age verification service.

    Call only after separately verified evidence AND current purpose consent.
    The application runtime lacks write privileges, even if called incorrectly.
    The operator must never turn an audience header or self-declaration into proof.
    """
    args, previous, now, login_expires = await _operator_lock(db, p)
    if (
        get_settings().emergency_stop_egress
        or get_settings().emergency_stop_writes
        or type(evidence) is not VerifiedAdultEvidence
        or not evidence.valid(p.founder_id, now)
        or type(consent_id) is not UUID
        or type(expected_generation) is not int
        or expected_generation != (previous["generation"] if previous else 0)
    ):
        raise ApprovalDenied("voice_approval_denied")
    consent = await _latest_consent(db, p.founder_id)
    if (
        not consent
        or consent["status"] != "granted"
        or consent["granted_at"] > now
        or consent["id"] != consent_id
        or not re.fullmatch(r"[A-Za-z0-9_.-]{1,40}", consent["policy_version"])
        or (
            previous and previous["revoked_at"] is not None and previous["consent_id"] == consent_id
        )
    ):
        # After explicit operator revocation require a fresh positive consent
        # record, not automatic re-enable of the older grant.
        raise ApprovalDenied("voice_approval_denied")
    if venture_id is not None and type(venture_id) is not UUID:
        raise ApprovalDenied("voice_approval_denied")
    case = await _case(db, p.founder_id, venture_id) if venture_id is not None else None
    if venture_id is not None and (not case or case["status"] != "active"):
        raise ApprovalDenied("voice_approval_denied")
    next_gen = expected_generation + 1
    if next_gen > 2**63 - 1:
        raise ApprovalDenied("voice_approval_denied")
    # INSERT and UPDATE are separate because BEFORE INSERT triggers execute
    # even on INSERT ... ON CONFLICT before reaching UPDATE generation rules.
    command = (
        "UPDATE voice_purpose_approvals SET generation=:generation,grant_id=:grant_id,consent_id=:consent,"
        "policy_version=:policy,verified_adult_ref=:proof,venture_id=:venture,"
        "scope_revision=:revision,issued_at=:now,expires_at=:expiry,revoked_at=NULL "
        "WHERE founder_id=:owner AND session_id=:sid"
        if previous
        else "INSERT INTO voice_purpose_approvals (session_id,founder_id,permission_epoch,generation,grant_id,"
        "consent_id,policy_version,verified_adult_ref,venture_id,scope_revision,issued_at,expires_at) "
        "VALUES (:sid,:owner,:epoch,:generation,:grant_id,:consent,:policy,:proof,:venture,:revision,:now,:expiry)"
    )
    await db.execute(
        text(command),
        {
            **args,
            "epoch": p.permission_epoch,
            "generation": next_gen,
            "grant_id": uuid4(),
            "consent": consent_id,
            "policy": consent["policy_version"],
            "proof": evidence.evidence_ref,
            "venture": venture_id,
            "revision": case["case_revision"] if case else 1,
            "now": now,
            "expiry": min(now + timedelta(minutes=15), evidence.valid_until, login_expires),
        },
    )
    return next_gen


async def revoke_verified_approval(db: AsyncSession, p: Principal, *, expected_generation: int):
    """Operator-only CAS revoke. Later reissue requires new purpose consent."""
    args, previous, now, _ = await _operator_lock(db, p)
    if (
        type(expected_generation) is not int
        or not previous
        or previous["generation"] != expected_generation
    ):
        raise ApprovalDenied("voice_approval_denied")
    if previous["revoked_at"] is None:
        await db.execute(
            text(
                "UPDATE voice_purpose_approvals SET revoked_at=:now "
                "WHERE founder_id=:owner AND session_id=:sid AND generation=:generation"
            ),
            {**args, "now": now, "generation": expected_generation},
        )
