"""Server-verified authority, session liveness, audience attestation, and purpose grants.

Caller headers (`X-Sahayak-Audience`, `X-Sahayak-Purpose-Grant`, etc.) may ONLY narrow
or deny access; they can NEVER grant authorization on their own.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol
from uuid import UUID

from fastapi import status
from sqlalchemy import desc, select

from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.models.founder import AuthSession, Consent, Founder

AUDIENCE_ATTESTED_PURPOSE = "adult_audience_attested"
PLANNER_EGRESS_PURPOSE = "founder_planner_egress"


@dataclass(frozen=True, slots=True)
class PlannerAuthorityContext:
    founder_id: UUID
    session_id: str
    permission_epoch: int
    auth_mode: str
    session_token_hash: str | None = None


class PlannerAuthorityVerifier(Protocol):
    async def verify_planner_access(
        self,
        *,
        founder_id: UUID,
        permission_epoch: int,
        session_id: str,
        session_token_hash: str | None,
        require_egress_grant: bool,
    ) -> None: ...


class PostgresPlannerAuthorityVerifier:
    """Authoritative PostgreSQL verifier backed by Founders, AuthSessions, and Consents."""

    async def verify_planner_access(
        self,
        *,
        founder_id: UUID,
        permission_epoch: int,
        session_id: str,
        session_token_hash: str | None,
        require_egress_grant: bool,
    ) -> None:
        if not session_id:
            raise SahayakError(
                code="SESSION_REQUIRED",
                message_en="An identifiable authenticated session is required.",
                message_te="చెల్లుబాటు అయ్యే లాగిన్ సెషన్ అవసరం.",
                message_hi="मान्य लॉगिन सत्र आवश्यक है।",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        now = datetime.now(UTC)
        async with founder_rls_transaction(founder_id) as session:
            founder = (
                await session.execute(select(Founder).where(Founder.id == founder_id))
            ).scalar_one_or_none()
            if founder is None:
                raise SahayakError(
                    code="FOUNDER_NOT_FOUND",
                    message_en="Founder account not found.",
                    message_te="ఖాతా కనుగొనబడలేదు.",
                    message_hi="खाता नहीं मिला।",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )
            if founder.erased_at is not None:
                raise SahayakError(
                    code="ACCOUNT_ERASED",
                    message_en="This account has been erased and can no longer be accessed.",
                    message_te="ఈ ఖాతా తొలగించబడింది.",
                    message_hi="यह खाता मिटा दिया गया है।",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )
            if int(founder.permission_epoch) != int(permission_epoch):
                raise SahayakError(
                    code="SESSION_EPOCH_MISMATCH",
                    message_en="Session is no longer valid due to a security or permission update.",
                    message_te="భద్రతా మార్పుల వల్ల ఈ సెషన్ రద్దు చేయబడింది.",
                    message_hi="सुरक्षा बदलाव के कारण यह सत्र अमान्य हो गया है।",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )

            if session_token_hash:
                auth_sess = (
                    await session.execute(
                        select(AuthSession).where(
                            AuthSession.founder_id == founder_id,
                            AuthSession.session_token_hash == session_token_hash,
                        )
                    )
                ).scalar_one_or_none()
                if (
                    auth_sess is None
                    or auth_sess.revoked_at is not None
                    or auth_sess.expires_at <= now
                    or int(auth_sess.permission_epoch) != int(permission_epoch)
                ):
                    raise SahayakError(
                        code="SESSION_REVOKED",
                        message_en="Session has been revoked or expired.",
                        message_te="సెషన్ రద్దు చేయబడింది లేదా గడువు ముగిసింది.",
                        message_hi="सत्र समाप्त या रद्द कर दिया गया है।",
                        status_code=status.HTTP_401_UNAUTHORIZED,
                    )

            # Server-verified adult audience attestation (never trust X-Sahayak-Audience alone)
            audience_status = (
                await session.execute(
                    select(Consent.status)
                    .where(
                        Consent.founder_id == founder_id,
                        Consent.purpose == AUDIENCE_ATTESTED_PURPOSE,
                    )
                    .order_by(desc(Consent.created_at), desc(Consent.id))
                    .limit(1)
                )
            ).scalar_one_or_none()
            if audience_status != "granted":
                raise SahayakError(
                    code="AUDIENCE_NOT_ATTESTED",
                    message_en="Server-verified adult audience attestation is required.",
                    message_te="సర్వర్ నిర్ధారించిన పెద్దల అనుమతి అవసరం.",
                    message_hi="सर्वर द्वारा सत्यापित वयस्क पुष्टि आवश्यक है।",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

            if require_egress_grant:
                grant_status = (
                    await session.execute(
                        select(Consent.status)
                        .where(
                            Consent.founder_id == founder_id,
                            Consent.purpose == PLANNER_EGRESS_PURPOSE,
                        )
                        .order_by(desc(Consent.created_at), desc(Consent.id))
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if grant_status != "granted":
                    raise SahayakError(
                        code="PURPOSE_GRANT_REQUIRED",
                        message_en=(
                            "Explicit server-recorded consent for founder planner processing "
                            "is required before running a planning turn."
                        ),
                        message_te="ప్లానర్ కోసం స్పష్టమైన సర్వర్ అనుమతి నమోదు చేయబడలేదు.",
                        message_hi="प्लानर चलाने से पहले सर्वर पर स्पष्ट अनुमति दर्ज होना ज़रूरी है।",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
