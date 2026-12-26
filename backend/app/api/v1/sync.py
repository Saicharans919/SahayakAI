"""Flow F04: Idempotent offline queue batch sync deduplicating (founder_id, operation_id) (A10)."""

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_feature
from app.core.ledger import is_owner_operation_conflict, lock_owner_ledger
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.schemas.domain import (
    OfflineExpenseRecoveryStatusRequest,
    OfflineExpenseRecoveryStatusResponse,
    OfflineOperationItem,
    OfflineProofOperationItem,
    OfflineSyncBatchRequest,
    OfflineSyncBatchResponse,
    OfflineSyncItemResult,
)
from app.services.compiler import offline_recovery_proof as recovery
from app.services.compiler.binding import BoundPreviewPayload, verify_preview_binding
from app.services.finance.decimal_utils import quantize_inr


class _Pairs:
    def __init__(self,pairs):
        self.pairs=pairs


def _wire_error():
    return HTTPException(status_code=422,detail=[{"loc":["body"],"msg":"Invalid offline request.","type":"value_error"}])


class _PrivateOfflineRoute(APIRoute):
    """Inspect proof-intent raw JSON before FastAPI collapses duplicate decoded keys.

    For ordinary legacy JSON preserve valid parsing semantics. New purpose and
    status bodies must be UTF-8, finite, unambiguous and bounded. The size bounds
    are application checks, not claims about upstream transport/memory limits.
    No malformed body is reflected.
    """
    def get_route_handler(self):
        original=super().get_route_handler()
        status_path=self.path.endswith("/operations/status-proof")

        async def handler(request: Request):
            raw=await request.body()
            if status_path and len(raw)>1024:
                raise _wire_error()
            duplicated=False
            proof_intent=status_path
            nonfinite=False
            def pairs(values):
                nonlocal duplicated,proof_intent
                keys=[k for k,_ in values]
                duplicated |= len(keys)!=len(set(keys))
                # Inspect every decoded occurrence, not the last value. This
                # also catches malformed/extra nested reserved-origin bodies.
                proof_intent |= any(k=="recovery" or (k=="operation_id" and recovery.is_reserved(v))
                                    for k,v in values)
                return _Pairs(values)
            def constant(value):
                nonlocal nonfinite
                nonfinite=True
                return value
            try:
                json.loads(raw,object_pairs_hook=pairs,parse_constant=constant)
                if proof_intent:
                    if duplicated or nonfinite or len(raw)>2*1024*1024:
                        raise ValueError("ambiguous purpose")
                    if raw.decode("utf-8").startswith("\ufeff"):
                        raise ValueError("noncanonical encoding")
            except (ValueError, UnicodeError, RecursionError):
                raise _wire_error() from None
            try:
                return await original(request)
            except RequestValidationError:
                raise _wire_error() from None
        return handler


router = APIRouter(prefix="/sync", tags=["sync"], route_class=_PrivateOfflineRoute)


@dataclass(frozen=True)
class _SyncMeaning:
    action_id: str
    amount: Decimal
    items: list[dict]
    item_label: str | None
    counterparty: str | None
    note: str


def _meaning(item: OfflineOperationItem | OfflineProofOperationItem) -> _SyncMeaning | None:
    raw = item.payload.model_dump(exclude_unset=True) if isinstance(item, OfflineProofOperationItem) else item.payload
    value = raw.get("amount_inr")
    if type(value) not in (str, int) or len(str(value)) > 40:
        return None
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount <= 0 or amount > Decimal("9999999999.99"):
            return None
        exact = quantize_inr(amount)
        if amount != exact:
            return None
    except (InvalidOperation, ValueError):
        return None
    action_id = raw.get("action_id", item.operation_id)
    items = raw.get("items", [])
    label = raw.get("item")
    counterparty = raw.get("counterparty_label")
    note = raw.get("note", "Offline sync commit")
    if (
        not isinstance(action_id, str)
        or not action_id
        or len(action_id) > 120
        or not isinstance(items, list)
        or any(not isinstance(line, dict) for line in items)
        or (label is not None and not isinstance(label, str))
        or (
            counterparty is not None
            and (not isinstance(counterparty, str) or len(counterparty) > 120)
        )
        or not isinstance(note, str)
    ):
        return None
    try:
        json.dumps(
            [item.operation_id, action_id, items, label, counterparty, note],
            sort_keys=True,
            ensure_ascii=False,
            allow_nan=False,
        ).encode("utf-8")
    except (ValueError, UnicodeError, TypeError, RecursionError):
        return None
    return _SyncMeaning(action_id, exact, items, label, counterparty, note)


def _replay_marker(
    owner: UUID, txn: Transaction, item: OfflineOperationItem, facts: _SyncMeaning
) -> dict[str, str]:
    # Semantic equality, not a credential: exclude the expiring receipt.
    # Preserve ordered items and exact text, without copying private draft fields into the audit.
    canonical = json.dumps(
        [
            str(owner),
            str(txn.id),
            item.operation_id,
            facts.action_id,
            item.action_type,
            item.expected_record_version,
            format(facts.amount, ".2f"),
            facts.items,
            facts.item_label,
            facts.counterparty,
            facts.note,
        ],
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    ).encode("utf-8")
    return {"replay_identity_version": "1", "request_digest": hashlib.sha256(canonical).hexdigest()}


async def _is_exact_commit(
    session, owner: UUID, txn: Transaction, item: OfflineOperationItem, facts: _SyncMeaning
) -> bool:
    txn_type = "reversal" if item.action_type == "order_cancel" else item.action_type
    if (
        txn.id is None
        or txn.founder_id != owner
        or txn.operation_id != item.operation_id
        or txn.committed_status != "committed"
        or txn.currency != "INR"
        or txn.txn_type != txn_type
        or txn.amount != facts.amount
        or txn.counterparty_label != facts.counterparty
        or txn.note != facts.note
        or txn.is_udhaar is not (item.action_type == "udhaar_sale")
        or txn.order_id is not None
        or txn.udhaar_settled_for_txn_id is not None
        or txn.reverses_txn_id is not None
    ):
        return False
    # A linked reversal can exist without any mutation to the original append-only row.
    reversed_id = (
        await session.execute(
            select(Transaction.id)
            .where(
                Transaction.founder_id == owner,
                Transaction.reverses_txn_id == txn.id,
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    if reversed_id is not None:
        return False
    markers = list(
        (
            await session.execute(
                select(AuditEvent.payload_json)
                .where(
                    AuditEvent.founder_id == owner,
                    AuditEvent.event_type == "offline_operation_synced",
                    AuditEvent.entity_type == "transactions",
                    AuditEvent.entity_id == str(txn.id),
                    AuditEvent.operation_id == item.operation_id,
                )
                .limit(2)
            )
        ).scalars()
    )
    return len(markers) == 1 and markers[0] == _replay_marker(owner, txn, item, facts)


def _reviewed_proof(owner, item: OfflineProofOperationItem) -> str | None:
    try:
        p=item.payload
        digest=recovery.proof_digest(owner=owner,nonce=item.recovery.nonce,operation_id=item.operation_id,
                 action_id=p.action_id,revision=item.expected_record_version,amount=p.amount_inr,
                 created_at=item.client_created_at,items=[x.item for x in p.items],
                 item_label=p.item,counterparty=p.counterparty_label)
        return digest if digest==item.recovery.expected_proof else None
    except (ValueError,UnicodeError,TypeError):
        return None


async def _matches_proof(session, owner, txn, expected_proof, *, replay=None):
    """Require exactly both server-issued markers; wrong entity/origin cannot be hidden by filtering."""
    rows=(await session.execute(select(AuditEvent.event_type,AuditEvent.entity_type,
                                      AuditEvent.entity_id,AuditEvent.payload_json)
             .where(AuditEvent.founder_id==owner,AuditEvent.operation_id==txn.operation_id,
                    AuditEvent.event_type.in_((recovery.OLD_EVENT,recovery.EVENT,recovery.ONLINE_EVENT))).limit(3))).all()
    if len(rows)!=2 or any((r[1],r[2])!=("transactions",str(txn.id)) for r in rows):
        return False
    markers={r[0]:r[3] for r in rows}
    if set(markers)!={recovery.OLD_EVENT,recovery.EVENT}:
        return False
    old=markers[recovery.OLD_EVENT]
    if replay is not None and replay!=old:
        return False
    try:
        expected=recovery.marker(owner,txn,expected_proof,old)
    except (ValueError,TypeError,UnicodeError):
        return False
    return markers[recovery.EVENT]==expected


def _unknown_proof():
    return HTTPException(status_code=404,detail="Offline expense status not matched.")


@router.post("/operations/status-proof", response_model=OfflineExpenseRecoveryStatusResponse,
             summary="Check one purpose-bound recorded offline expense without recording anything")
async def check_offline_expense_status(payload: OfflineExpenseRecoveryStatusRequest,
        founder_id: Annotated[UUID,Depends(get_current_founder_id)]) -> OfflineExpenseRecoveryStatusResponse:
    require_feature("ENABLE_OFFLINE_SYNC")
    if not get_settings().offline_expense_recovery_enabled or not recovery.is_operation(payload.operation_id):
        raise _unknown_proof()
    async with founder_rls_transaction(founder_id) as session:
        rows=(await session.execute(select(
            Transaction.id,Transaction.founder_id,Transaction.operation_id,Transaction.txn_type,
            Transaction.currency,Transaction.amount,Transaction.committed_status,Transaction.is_udhaar,
            Transaction.order_id,Transaction.udhaar_settled_for_txn_id,Transaction.reverses_txn_id,
            Transaction.note,Transaction.counterparty_label,
        ).where(Transaction.founder_id==founder_id,Transaction.operation_id==payload.operation_id).limit(2))).all()
        if len(rows)!=1:
            raise _unknown_proof()
        txn=rows[0]
        try:
            recovery.receipt_digest(founder_id,txn)
        except (ValueError,TypeError,UnicodeError):
            raise _unknown_proof() from None
        if txn.operation_id!=payload.operation_id or not await _matches_proof(session,founder_id,txn,payload.expected_proof):
            raise _unknown_proof()
        edges=(await session.execute(select(
            Transaction.id,Transaction.founder_id,Transaction.operation_id,Transaction.txn_type,
            Transaction.currency,Transaction.amount,Transaction.committed_status,Transaction.is_udhaar,
            Transaction.order_id,Transaction.udhaar_settled_for_txn_id,Transaction.reverses_txn_id,
        ).where(Transaction.founder_id==founder_id,Transaction.reverses_txn_id==txn.id).limit(2))).all()
        if len(edges)>1:
            raise _unknown_proof()
        if edges:
            edge=edges[0]
            if (not isinstance(edge.id, UUID) or edge.id==txn.id or edge.founder_id!=founder_id
                    or not edge.operation_id or edge.operation_id==txn.operation_id
                    or (edge.txn_type,edge.currency,edge.amount,edge.committed_status,edge.is_udhaar,
                        edge.order_id,edge.udhaar_settled_for_txn_id,edge.reverses_txn_id)
                       !=("reversal","INR",txn.amount,"reversed",False,None,None,txn.id)
                    or edge.is_udhaar is not False):
                raise _unknown_proof()
        return OfflineExpenseRecoveryStatusResponse(operation_id=payload.operation_id,transaction_id=txn.id,
                       status="reversed" if edges else "committed",reversal_txn_id=edges[0].id if edges else None)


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
    # Decide only the new purpose before entering the existing write unit.
    prepared = []
    for item in payload.operations:
        if isinstance(item, OfflineProofOperationItem):
            digest = (_reviewed_proof(founder_id,item) if get_settings().offline_expense_recovery_enabled else None)
            prepared.append((item,digest,digest is None))
        else:
            prepared.append((item,None,recovery.is_reserved(item.operation_id)))
    if all(held for _,_,held in prepared):
        return OfflineSyncBatchResponse(results=[
            OfflineSyncItemResult(operation_id=item.operation_id,status="rejected",reason="offline_proof_needs_review")
            for item,_,_ in prepared],batch_rolled_back=False)

    async with founder_rls_transaction(founder_id) as session:
        await lock_owner_ledger(session, founder_id)
        savepoint = await session.begin_nested() if payload.atomic_batch else None
        has_failure = False
        created_here: set[str] = set()

        for item, proof, held in prepared:
            if held:
                has_failure=True
                results.append(OfflineSyncItemResult(operation_id=item.operation_id,status="rejected",
                                                    reason="offline_proof_needs_review"))
                continue
            existing = (
                await session.execute(
                    select(Transaction)
                    .where(
                        Transaction.founder_id == founder_id,
                        Transaction.operation_id == item.operation_id,
                    )
                )
            ).scalar_one_or_none()
            facts = _meaning(item)
            if existing is not None:
                exact = facts is not None and await _is_exact_commit(
                    session, founder_id, existing, item, facts
                )
                if exact and proof is not None:
                    exact = await _matches_proof(session,founder_id,existing,proof,
                                                  replay=_replay_marker(founder_id,existing,item,facts))
                has_failure |= not exact
                results.append(
                    OfflineSyncItemResult(
                        operation_id=item.operation_id,
                        status="deduplicated" if exact else "conflict",
                        reason="already_committed" if exact else "committed_operation_needs_review",
                    )
                )
                continue

            if facts is None:
                has_failure = True
                results.append(
                    OfflineSyncItemResult(
                        operation_id=item.operation_id,
                        status="rejected",
                        reason="missing_amount_inr"
                        if item.payload.get("amount_inr") is None
                        else "invalid_operation_content",
                    )
                )
                continue

            if item.action_type == "order_cancel":
                has_failure = True
                results.append(
                    OfflineSyncItemResult(
                        operation_id=item.operation_id,
                        status="rejected",
                        reason="order_cancel_review_required",
                    )
                )
                continue

            if item.action_type == "udhaar_sale":
                require_feature("ENABLE_UDHAAR")

            amount = facts.amount
            expires_at = item.expires_at or item.client_created_at

            # Verify preview hash AND expiration before committing (A01 / B4)
            bound = BoundPreviewPayload(
                founder_id=founder_id,
                action_id=facts.action_id,
                action_type=item.action_type,
                expected_record_version=item.expected_record_version,
                amount_inr=amount,
                items=facts.items,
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
                counterparty_label=facts.counterparty,
                note=facts.note,
            )
            session.add(txn)
            try:
                await session.flush()
            except IntegrityError as exc:
                if not is_owner_operation_conflict(exc):
                    raise
                # Uncoordinated writer won the existing unique reference. The
                # outer transaction must roll back; never report a false receipt.
                raise SahayakError(
                    code="OPERATION_CONTENT_CONFLICT",
                    message_en="An entry could not be matched. Check its status before recording anything else.",
                    message_te="నమోదును సరిపోల్చలేకపోయాము. మరొక నమోదు ముందు దాని స్థితిని తనిఖీ చేయండి.",
                    message_hi="प्रविष्टि का मिलान नहीं हो सका। कुछ और दर्ज करने से पहले उसकी स्थिति जाँचें।",
                    status_code=409,
                ) from exc

            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type="offline_operation_synced",
                    entity_type="transactions",
                    entity_id=str(txn.id),
                    operation_id=item.operation_id,
                    payload_json=_replay_marker(founder_id, txn, item, facts),
                )
            )
            if proof is not None:
                # Same write unit as the new ledger row and unchanged replay
                # marker. An unsupported persisted row must fail the transaction.
                session.add(AuditEvent(founder_id=founder_id,event_type=recovery.EVENT,
                    entity_type="transactions",entity_id=str(txn.id),operation_id=item.operation_id,
                    payload_json=recovery.marker(founder_id,txn,proof,_replay_marker(founder_id,txn,item,facts))))
            await (
                session.flush()
            )  # Session autoflush is disabled; same-batch retries must see both markers.
            created_here.add(item.operation_id)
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
                    status="rejected",
                    reason="atomic_batch_rolled_back",
                )
                if r.operation_id in created_here and r.status in {"committed", "deduplicated"}
                else r
                for r in results
            ]

    return OfflineSyncBatchResponse(results=results, batch_rolled_back=rolled_back)
