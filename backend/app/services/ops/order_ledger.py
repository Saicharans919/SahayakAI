"""Pure-Python Kurnool kirana order accounting projection & conservation validator (OPS-04..08).

All currency arithmetic uses exact integer paise (zero floats, zero LLM/DB imports).
Conservation invariant after handover:
  physical_cash_received_paise + digital_received_paise + outstanding_credit_paise == recognized_sales_paise
"""

import hashlib
import json
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

OrderLedgerEventType = Literal[
    "advance",
    "handover_settlement",
    "credit_return",
    "credit_collection",
    "collection_reversal",
    "collection_replacement",
]

OrderPaymentChannel = Literal[
    "cash",
    "digital",
    "credit",
    "advance_applied",
    "credit_reduction",
    "mixed",
]


class OrderLedgerRuleError(ValueError):
    """Raised when an event violates conservation, over-collection, or state rules."""

    def __init__(self, code: str, message: str, *, status_code: int = 422) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True, slots=True)
class LedgerEventRecord:
    id: UUID
    event_type: str
    amount_paise: int
    payment_channel: str
    allocation_json: dict[str, Any]
    linked_event_id: UUID | None


@dataclass(frozen=True, slots=True)
class OrderLedgerProjection:
    order_total_paise: int
    recognized_sales_paise: int
    advance_liability_paise: int
    physical_cash_received_paise: int
    digital_received_paise: int
    outstanding_credit_paise: int
    net_returns_paise: int
    handover_completed: bool
    event_count: int
    conservation_balanced: bool


def compute_order_event_digest(
    *,
    order_id: UUID,
    operation_id: str,
    event_type: str,
    amount_paise: int,
    payment_channel: str,
    allocation: dict[str, Any],
    linked_event_id: UUID | None,
) -> str:
    """Canonical SHA-256 digest binding operation_id to its exact normalized body (OPS-04)."""
    canonical = json.dumps(
        {
            "order_id": str(order_id),
            "operation_id": operation_id,
            "event_type": event_type,
            "amount_paise": amount_paise,
            "payment_channel": payment_channel,
            "allocation": allocation,
            "linked_event_id": str(linked_event_id) if linked_event_id else None,
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def _nonneg_int(mapping: dict[str, Any], key: str) -> int:
    val = mapping.get(key, 0)
    if type(val) is not int or val < 0:
        raise OrderLedgerRuleError(
            "INVALID_ALLOCATION",
            f"Allocation field '{key}' must be a non-negative integer in paise.",
        )
    return val


def project_order_ledger(
    *,
    order_total_paise: int,
    events: list[LedgerEventRecord],
) -> OrderLedgerProjection:
    """Project authoritative order balances from append-only events in chronological order."""
    recognized_sales = 0
    advance_liability = 0
    cash_received = 0
    digital_received = 0
    outstanding_credit = 0
    net_returns = 0
    handover_completed = False

    for ev in events:
        if ev.event_type == "advance":
            advance_liability += ev.amount_paise
            if ev.payment_channel == "cash":
                cash_received += ev.amount_paise
            elif ev.payment_channel == "digital":
                digital_received += ev.amount_paise
        elif ev.event_type == "handover_settlement":
            alloc = ev.allocation_json or {}
            adv_applied = _nonneg_int(alloc, "advance_applied_paise")
            cash_part = _nonneg_int(alloc, "cash_paise")
            dig_part = _nonneg_int(alloc, "digital_paise")
            cred_part = _nonneg_int(alloc, "credit_paise")
            recognized_sales += order_total_paise
            advance_liability -= adv_applied
            cash_received += cash_part
            digital_received += dig_part
            outstanding_credit += cred_part
            handover_completed = True
        elif ev.event_type == "credit_return":
            recognized_sales -= ev.amount_paise
            outstanding_credit -= ev.amount_paise
            net_returns += ev.amount_paise
        elif ev.event_type in ("credit_collection", "collection_replacement"):
            outstanding_credit -= ev.amount_paise
            if ev.payment_channel == "cash":
                cash_received += ev.amount_paise
            elif ev.payment_channel == "digital":
                digital_received += ev.amount_paise
        elif ev.event_type == "collection_reversal":
            outstanding_credit += ev.amount_paise
            if ev.payment_channel == "cash":
                cash_received -= ev.amount_paise
            elif ev.payment_channel == "digital":
                digital_received -= ev.amount_paise

    if handover_completed:
        balanced = (
            advance_liability == 0
            and cash_received + digital_received + outstanding_credit == recognized_sales
        )
    else:
        balanced = recognized_sales == 0 and cash_received + digital_received == advance_liability

    return OrderLedgerProjection(
        order_total_paise=order_total_paise,
        recognized_sales_paise=recognized_sales,
        advance_liability_paise=advance_liability,
        physical_cash_received_paise=cash_received,
        digital_received_paise=digital_received,
        outstanding_credit_paise=outstanding_credit,
        net_returns_paise=net_returns,
        handover_completed=handover_completed,
        event_count=len(events),
        conservation_balanced=balanced,
    )


def validate_new_order_event(
    *,
    projection: OrderLedgerProjection,
    existing_events: list[LedgerEventRecord],
    event_type: str,
    amount_paise: int,
    payment_channel: str,
    allocation: dict[str, Any],
    linked_event_id: UUID | None,
) -> None:
    """Validate a candidate append-only event against the current authoritative projection."""
    by_id = {ev.id: ev for ev in existing_events}
    reversed_targets = {
        ev.linked_event_id
        for ev in existing_events
        if ev.event_type == "collection_reversal" and ev.linked_event_id is not None
    }

    if event_type == "advance":
        if projection.handover_completed:
            raise OrderLedgerRuleError(
                "ADVANCE_AFTER_HANDOVER",
                "Cannot record a pre-fulfilment advance after handover settlement.",
                status_code=409,
            )
        if amount_paise <= 0 or payment_channel not in ("cash", "digital"):
            raise OrderLedgerRuleError(
                "INVALID_ADVANCE",
                "Advance must have positive amount and payment_channel 'cash' or 'digital'.",
            )
        if projection.advance_liability_paise + amount_paise > projection.order_total_paise:
            raise OrderLedgerRuleError(
                "ADVANCE_EXCEEDS_ORDER_TOTAL",
                "Cumulative advance cannot exceed order total.",
            )
        return

    if event_type == "handover_settlement":
        if projection.handover_completed:
            raise OrderLedgerRuleError(
                "HANDOVER_ALREADY_RECORDED",
                "Handover settlement has already been recorded for this order.",
                status_code=409,
            )
        if payment_channel != "mixed":
            raise OrderLedgerRuleError(
                "INVALID_HANDOVER_CHANNEL",
                "handover_settlement requires payment_channel='mixed' with explicit allocations.",
            )
        adv_applied = _nonneg_int(allocation, "advance_applied_paise")
        cash_part = _nonneg_int(allocation, "cash_paise")
        dig_part = _nonneg_int(allocation, "digital_paise")
        cred_part = _nonneg_int(allocation, "credit_paise")
        if adv_applied > projection.advance_liability_paise:
            raise OrderLedgerRuleError(
                "ADVANCE_OVERAPPLIED",
                "advance_applied_paise exceeds unapplied advance liability.",
            )
        if adv_applied + cash_part + dig_part + cred_part != projection.order_total_paise:
            raise OrderLedgerRuleError(
                "ALLOCATION_MISMATCH",
                "Sum of advance_applied, cash, digital, and credit must equal order total exactly.",
            )
        if amount_paise != projection.order_total_paise:
            raise OrderLedgerRuleError(
                "HANDOVER_AMOUNT_MISMATCH",
                "handover_settlement amount_paise must equal order total.",
            )
        return

    if not projection.handover_completed:
        raise OrderLedgerRuleError(
            "HANDOVER_REQUIRED",
            f"Event '{event_type}' requires handover settlement first.",
            status_code=409,
        )

    if event_type == "credit_return":
        if payment_channel != "credit_reduction":
            raise OrderLedgerRuleError(
                "INVALID_RETURN_CHANNEL",
                "credit_return must use payment_channel='credit_reduction' (never invents cash refund).",
            )
        if amount_paise <= 0 or amount_paise > projection.outstanding_credit_paise:
            raise OrderLedgerRuleError(
                "RETURN_EXCEEDS_CREDIT",
                "Return applied against credit cannot exceed outstanding receivable.",
            )
        return

    if event_type == "credit_collection":
        if payment_channel not in ("cash", "digital"):
            raise OrderLedgerRuleError(
                "INVALID_COLLECTION_CHANNEL",
                "credit_collection must use payment_channel 'cash' or 'digital'.",
            )
        if amount_paise <= 0:
            raise OrderLedgerRuleError(
                "INVALID_COLLECTION_AMOUNT",
                "credit_collection amount must be greater than zero.",
            )
        if amount_paise > projection.outstanding_credit_paise:
            raise OrderLedgerRuleError(
                "CREDIT_OVERCOLLECTION",
                "Collected amount exceeds outstanding receivable. Nothing was clamped or recorded.",
            )
        return

    if event_type == "collection_reversal":
        if linked_event_id is None or linked_event_id not in by_id:
            raise OrderLedgerRuleError(
                "REVERSAL_TARGET_NOT_FOUND",
                "linked_event_id must reference an existing collection event on this order.",
                status_code=404,
            )
        target = by_id[linked_event_id]
        if target.event_type != "credit_collection":
            raise OrderLedgerRuleError(
                "INVALID_REVERSAL_TARGET",
                "Only a 'credit_collection' event can be reversed with 'collection_reversal'.",
            )
        if target.id in reversed_targets:
            raise OrderLedgerRuleError(
                "ALREADY_REVERSED",
                "This collection event has already been reversed.",
                status_code=409,
            )
        if amount_paise != target.amount_paise or payment_channel != target.payment_channel:
            raise OrderLedgerRuleError(
                "REVERSAL_MISMATCH",
                "Reversal amount and payment channel must exactly match the original collection.",
            )
        return

    if event_type == "collection_replacement":
        if linked_event_id is None or linked_event_id not in by_id:
            raise OrderLedgerRuleError(
                "REPLACEMENT_TARGET_NOT_FOUND",
                "linked_event_id must reference a reversed collection or its reversal event.",
                status_code=404,
            )
        target = by_id[linked_event_id]
        if target.event_type == "credit_collection":
            if target.id not in reversed_targets:
                raise OrderLedgerRuleError(
                    "TARGET_NOT_REVERSED",
                    "Reverse the original collection before appending a replacement receipt.",
                    status_code=409,
                )
        elif target.event_type != "collection_reversal":
            raise OrderLedgerRuleError(
                "INVALID_REPLACEMENT_TARGET",
                "Replacement must link to a reversed credit_collection or its collection_reversal.",
            )
        if payment_channel not in ("cash", "digital"):
            raise OrderLedgerRuleError(
                "INVALID_REPLACEMENT_CHANNEL",
                "collection_replacement must use payment_channel 'cash' or 'digital'.",
            )
        if amount_paise <= 0 or amount_paise > projection.outstanding_credit_paise:
            raise OrderLedgerRuleError(
                "CREDIT_OVERCOLLECTION",
                "Replacement collection amount must be positive and not exceed outstanding credit.",
            )
        return

    raise OrderLedgerRuleError("UNKNOWN_EVENT_TYPE", f"Unsupported order ledger event: {event_type}")
