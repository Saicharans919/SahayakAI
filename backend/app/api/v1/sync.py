"""Flow F04: Idempotent offline queue batch sync deduplicating (founder_id, operation_id) (A10)."""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.core.database import founder_rls_transaction
from app.core.features import require_feature
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.schemas.domain import (
    OfflineSyncBatchRequest,
    OfflineSyncBatchResponse,
    OfflineSyncItemResult,
)
from app.services.compiler.binding import BoundPreviewPayload, verify_preview_binding
from app.services.finance.decimal_utils import quantize_inr

router = APIRouter(prefix="/sync", tags=["sync"])


@router.post(
    "/batch",
    response_model=OfflineSyncBatchResponse,
    summary="Idempotently commit queued offline operations with atomic rollback option (A10)",
)
async def sync_offline_batch(
    payload: OfflineSyncBatchRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OfflineSyncBatchResponse:
    require_feature("ENABLE_OFFLINE_SYNC")
    results: list[OfflineSyncItemResult] = []
    rolled_back = False

    async with founder_rls_transaction(founder_id) as session:
        savepoint = await session.begin_nested() if payload.atomic_batch else None
        has_failure = False

        for item in payload.operations:
            existing = (
                await session.execute(
                    select(Transaction).where(
                        Transaction.founder_id == founder_id,
                        Transaction.operation_id == item.operation_id,
                    )
                )
            ).scalar_one_or_none()
            if existing is not None:
                results.append(
                    OfflineSyncItemResult(
                        operation_id=item.operation_id,
                        status="deduplicated",
                        reason="already_committed",
                    )
                )
                continue

            raw_amount = item.payload.get("amount_inr")
            if raw_amount is None:
                has_failure = True
                results.append(
                    OfflineSyncItemResult(
                        operation_id=item.operation_id,
                        status="rejected",
                        reason="missing_amount_inr",
                    )
                )
                continue

            amount = quantize_inr(str(raw_amount))
            action_id = str(item.payload.get("action_id", item.operation_id))
            items_list = item.payload.get("items", [])
            expires_at = item.expires_at or item.client_created_at

            # Verify preview hash AND expiration before committing (A01 / B4)
            bound = BoundPreviewPayload(
                founder_id=founder_id,
                action_id=action_id,
                action_type=item.action_type,
                expected_record_version=item.expected_record_version,
                amount_inr=amount,
                items=items_list if isinstance(items_list, list) else [],
                expires_at=expires_at,
            )
            is_valid, reason = verify_preview_binding(
                bound, item.preview_hash, now=datetime.now(UTC)
            )
            if not is_valid:
                has_failure = True
                results.append(
                    OfflineSyncItemResult(
                        operation_id=item.operation_id,
                        status="rejected",
                        reason=reason,
                    )
                )
                continue

            txn_type = "reversal" if item.action_type == "order_cancel" else item.action_type
            txn = Transaction(
                founder_id=founder_id,
                operation_id=item.operation_id,
                txn_type=txn_type,
                amount=amount,
                currency="INR",
                committed_status="committed",
                is_udhaar=item.action_type == "udhaar_sale",
                counterparty_label=item.payload.get("counterparty_label"),
                note=str(item.payload.get("note", "Offline sync commit")),
            )
            session.add(txn)
            await session.flush()

            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type="offline_operation_synced",
                    entity_type="transactions",
                    entity_id=str(txn.id),
                    operation_id=item.operation_id,
                    payload_json={"action_type": item.action_type, "amount_inr": str(amount)},
                )
            )
            results.append(
                OfflineSyncItemResult(
                    operation_id=item.operation_id,
                    status="committed",
                    reason=None,
                )
            )

        if payload.atomic_batch and has_failure and savepoint is not None:
            await savepoint.rollback()
            rolled_back = True
            results = [
                OfflineSyncItemResult(
                    operation_id=r.operation_id,
                    status="rejected" if r.status == "committed" else r.status,
                    reason="atomic_batch_rolled_back" if r.status == "committed" else r.reason,
                )
                for r in results
            ]

    return OfflineSyncBatchResponse(results=results, batch_rolled_back=rolled_back)
