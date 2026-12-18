"""Deterministic cryptographic binding between Action Compiler previews and commits (A01)."""

import hashlib
import hmac
import json
from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class BoundPreviewPayload(BaseModel):
    founder_id: UUID
    action_id: str = Field(min_length=1, max_length=120)
    action_type: str = Field(min_length=1, max_length=40)
    schema_version: str = "1.0.0"
    expected_record_version: int = Field(ge=0, default=1)
    amount_inr: Decimal
    items: list[dict[str, Any]] = Field(default_factory=list)
    expires_at: datetime


def _canonical_json(payload: BoundPreviewPayload) -> str:
    data = {
        "founder_id": str(payload.founder_id),
        "action_id": payload.action_id,
        "action_type": payload.action_type,
        "schema_version": payload.schema_version,
        "expected_record_version": payload.expected_record_version,
        "amount_inr": f"{payload.amount_inr:.2f}",
        "items": payload.items,
        "expires_at": payload.expires_at.isoformat(),
    }
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_preview_hash(payload: BoundPreviewPayload) -> str:
    """Return a SHA-256 digest uniquely binding exact amounts, items, version, and expiry.

    Any keypad edit (e.g., ₹15,000 -> ₹1,500) produces a different digest and invalidates
    the previous preview until the user confirms the updated readback (A01).
    """
    canonical = _canonical_json(payload).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def verify_preview_binding(
    payload: BoundPreviewPayload,
    submitted_preview_hash: str,
    *,
    now: datetime,
) -> tuple[bool, str]:
    """Verify preview digest integrity and non-expiration before atomic commit."""
    if now >= payload.expires_at:
        return False, "preview_expired"
    expected_hash = compute_preview_hash(payload)
    if not hmac.compare_digest(expected_hash, submitted_preview_hash):
        return False, "preview_hash_mismatch"
    return True, "valid"
