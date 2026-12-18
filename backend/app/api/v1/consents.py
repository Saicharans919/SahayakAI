"""DPDP-aligned granular consent grant, withdrawal, and deletion endpoints (F01 & F05)."""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select

from app.core.database import founder_rls_transaction
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.founder import Consent
from app.schemas.domain import (
    ConsentListResponse,
    ConsentRecordResponse,
    ConsentUpdateRequest,
)

router = APIRouter(prefix="/consents", tags=["consents"])

_ACTION_TO_STATUS = {
    "grant": "granted",
    "withdraw": "withdrawn",
    "request_deletion": "deletion_requested",
}


@router.get(
    "",
    response_model=ConsentListResponse,
    summary="List granular DPDP-aligned consent records for the authenticated founder (F01)",
)
async def list_consents(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ConsentListResponse:
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(Consent)
                .where(Consent.founder_id == founder_id)
                .order_by(desc(Consent.created_at))
            )
        ).scalars().all()
        return ConsentListResponse(
            consents=[
                ConsentRecordResponse(
                    id=row.id,
                    purpose=row.purpose,
                    policy_version=row.policy_version,
                    status=row.status,  # type: ignore[arg-type]
                    granted_at=row.granted_at,
                    withdrawn_at=row.withdrawn_at,
                )
                for row in rows
            ]
        )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ConsentRecordResponse,
    summary="Grant, withdraw, or request deletion for a specific consent purpose (F01/F05)",
)
async def update_consent(
    payload: ConsentUpdateRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ConsentRecordResponse:
    now = datetime.now(UTC)
    new_status = _ACTION_TO_STATUS[payload.action]
    withdrawn_at = None if payload.action == "grant" else now

    async with founder_rls_transaction(founder_id) as session:
        record = Consent(
            founder_id=founder_id,
            purpose=payload.purpose,
            policy_version=payload.policy_version,
            status=new_status,
            granted_at=now,
            withdrawn_at=withdrawn_at,
        )
        session.add(record)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type=f"consent_{new_status}",
                entity_type="consents",
                entity_id=str(record.id),
                payload_json={
                    "purpose": payload.purpose,
                    "policy_version": payload.policy_version,
                    "status": new_status,
                },
            )
        )

        return ConsentRecordResponse(
            id=record.id,
            purpose=record.purpose,
            policy_version=record.policy_version,
            status=record.status,  # type: ignore[arg-type]
            granted_at=record.granted_at,
            withdrawn_at=record.withdrawn_at,
        )
