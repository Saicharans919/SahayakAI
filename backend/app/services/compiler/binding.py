"""Deterministic server-keyed HMAC-SHA256 binding between Action Compiler previews and commits (LEDGER-01)."""

import hashlib
import hmac
import json
from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from app.core.config import get_settings


def _binding_key() -> bytes:
    secret = get_settings().jwt_secret_key.encode("utf-8")
    return hashlib.sha256(b"sahayakai:preview_binding:v1:" + secret).digest()


class BoundPreviewPayload(BaseModel):
    founder_id: UUID
    action_id: str = Field(min_length=1, max_length=120)
    action_type: str = Field(min_length=1, max_length=40)
    schema_version: str = "1.0.0"
    expected_record_version: int = Field(ge=0, default=1)
    amount_inr: Decimal
    items: list[dict[str, Any]] = Field(default_factory=list)
    expires_at: datetime
    counterparty_label: str | None = None
    note: str | None = None


def _canonical_json(payload: BoundPreviewPayload) -> str:
    data: dict[str, Any] = {
        "founder_id": str(payload.founder_id),
        "action_id": payload.action_id,
        "action_type": payload.action_type,
        "schema_version": payload.schema_version,
        "expected_record_version": payload.expected_record_version,
        "amount_inr": f"{payload.amount_inr:.2f}",
        "items": payload.items,
        "expires_at": payload.expires_at.isoformat(),
    }
    if payload.counterparty_label is not None:
        data["counterparty_label"] = payload.counterparty_label
    if payload.note is not None:
        data["note"] = payload.note
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_preview_hash(payload: BoundPreviewPayload) -> str:
    """Return a server-keyed HMAC-SHA256 digest binding amounts, items, counterparty, note, version, and expiry.

    Any keypad edit (e.g., ₹15,000 -> ₹1,500) or client-side forgery attempt fails verification
    until the user confirms the updated server-signed preview (A01 / LEDGER-01).
    """
    canonical = _canonical_json(payload).encode("utf-8")
    return hmac.new(_binding_key(), canonical, hashlib.sha256).hexdigest()


def verify_preview_binding(
    payload: BoundPreviewPayload,
    submitted_preview_hash: str,
    *,
    now: datetime,
) -> tuple[bool, str]:
    """Verify server-keyed HMAC preview integrity and non-expiration before atomic commit."""
    if now >= payload.expires_at:
        return False, "preview_expired"
    expected_hash = compute_preview_hash(payload)
    if not hmac.compare_digest(expected_hash, submitted_preview_hash):
        return False, "preview_hash_mismatch"
    return True, "valid"
