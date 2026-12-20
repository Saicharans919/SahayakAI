"""Pure, additive v1 comparison for duplicate committed receipt lookups.

This supplements rather than replaces the compiler's preview integrity/expiry
check. It does not mint a preview, verify approval, query storage, compare a
client hash, or allow a second business effect. Bind only canonical structured
fields from the server-validated confirmation and the committed owner-scoped
receipt. Unknown, malformed, legacy and incomplete forms need review.

When integrating, authenticate actor, venture and operation first, recheck the
current release, evidence, grant, privacy state, expiry, active approval and
revocations, and check the server's record-version rules. In the same
owner-scoped transaction, load the immutable committed binding and compare it
before returning any existing receipt. Use a unique operation key and persist
the binding and receipt with the first effect atomically; if a concurrent
first-write wins, reread the committed binding under the same checks. Do not
hydrate the committed binding from a retry or claim that a reused receipt
committed again. A read-only receipt history flow can separately handle expired
previews without changing their approvals or effects.
"""

import re
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from app.services.finance.blueprint_cash import MAX_EXACT

_REF = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}")
_MAX_LINES = 100
_SCHEMA_VERSION = 1

ReuseDecision = Literal["reusable", "needs_review"]


@dataclass(frozen=True, slots=True, repr=False)
class ConfirmedLine:
    item_ref: str
    quantity: int
    total_paise: int  # A confirmed line total; no implied unit price.


@dataclass(frozen=True, slots=True, repr=False)
class ConfirmedOperation:
    """Canonical v1 subset: recorded sales and expenses in integer INR paise.

    References are opaque system IDs, not labels, phone numbers or free-form
    notes. If an action has additional effect-bearing data that cannot be
    represented exactly, do not use this subset or project away those fields.
    """

    founder_id: UUID
    venture_ref: str
    operation_id: str
    preview_ref: str
    action_type: Literal["sale", "expense"]
    recipient_ref: str | None
    amount_paise: int
    expected_record_version: int
    catalog_revision: str
    evidence_revision: str
    grant_revision: int
    expires_at: datetime
    items: tuple[ConfirmedLine, ...] = ()
    currency: Literal["INR"] = "INR"
    schema_version: int = _SCHEMA_VERSION


def _id(value: object) -> bool:
    return type(value) is str and _REF.fullmatch(value) is not None


def _integer(value: object, minimum: int = 0) -> bool:
    return type(value) is int and minimum <= value <= MAX_EXACT


def _utc(value: object) -> datetime | None:
    if type(value) is not datetime:
        return None
    try:
        return value.astimezone(UTC) if value.utcoffset() is not None else None
    except (OverflowError, ValueError, TypeError):
        return None


def _strict_binding(value: object, *, now: datetime) -> ConfirmedOperation | None:
    if type(value) is not ConfirmedOperation:
        return None
    if not (
        type(value.founder_id) is UUID
        and value.founder_id.int != 0
        and _id(value.venture_ref)
        and _id(value.operation_id)
        and len(value.operation_id) >= 8
        and _id(value.preview_ref)
        and type(value.action_type) is str
        and value.action_type in ("sale", "expense")
        and (value.recipient_ref is None or _id(value.recipient_ref))
        and _integer(value.amount_paise, 1)
        and _integer(value.expected_record_version)
        and _id(value.catalog_revision)
        and _id(value.evidence_revision)
        and _integer(value.grant_revision, 1)
        and type(value.currency) is str
        and value.currency == "INR"
        and type(value.schema_version) is int
        and value.schema_version == _SCHEMA_VERSION
        and type(value.items) is tuple
        and len(value.items) <= _MAX_LINES
    ):
        return None
    expiry = _utc(value.expires_at)
    if expiry is None or now >= expiry:
        return None

    total = 0
    for line in value.items:
        if not (
            type(line) is ConfirmedLine
            and _id(line.item_ref)
            and _integer(line.quantity, 1)
            and _integer(line.total_paise)
        ):
            return None
        total += line.total_paise
        if total > value.amount_paise:
            return None
    if value.items and total != value.amount_paise:
        return None
    return replace(value, expires_at=expiry)


def check_receipt_reuse(
    *,
    committed: ConfirmedOperation | None,
    retry: ConfirmedOperation,
    now: datetime,
) -> ReuseDecision:
    """Return only good-to-reuse or generic needs-review, never receipt details.

    The caller's separate authorization, approval and version checks still
    govern whether any receipt can be returned. Missing committed bindings
    are not instructions to insert, repair, retry or fall back to legacy data.
    """
    clock = _utc(now)
    if clock is not None:
        prior = _strict_binding(committed, now=clock)
        candidate = _strict_binding(retry, now=clock)
        if prior is not None and prior == candidate:
            return "reusable"
    return "needs_review"
