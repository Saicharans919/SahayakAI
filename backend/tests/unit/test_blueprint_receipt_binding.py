"""Synthetic, offline functional cases for an isolated receipt comparator."""

from dataclasses import replace
from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

import pytest

from app.services.blueprint.receipt_binding import (
    ConfirmedLine,
    ConfirmedOperation,
    check_receipt_reuse,
)
from app.services.finance.blueprint_cash import MAX_EXACT

NOW = datetime(2026, 1, 15, 12, tzinfo=UTC)
EXPIRES = NOW + timedelta(minutes=5)
OP = ConfirmedOperation(
    founder_id=UUID("20000000-0000-4000-8000-000000000001"),
    venture_ref="fixture-home-idli",
    operation_id="example-op-001",
    preview_ref="example-preview-001",
    action_type="expense",
    recipient_ref="fixture-counterparty",
    amount_paise=906700,
    expected_record_version=3,
    catalog_revision="fixture-catalog-1",
    evidence_revision="fixture-evidence-1",
    grant_revision=1,
    expires_at=EXPIRES,
    items=(ConfirmedLine("fixture-item-1", 2, 406700), ConfirmedLine("fixture-item-2", 1, 500000)),
)


def test_exact_equivalent_confirmed_operation_reuses_existing_receipt():
    retry = replace(
        OP,
        expires_at=EXPIRES.astimezone(timezone(timedelta(hours=5, minutes=30))),
        items=tuple(replace(item) for item in OP.items),
    )
    assert check_receipt_reuse(committed=OP, retry=retry, now=NOW) == "reusable"
    assert (
        check_receipt_reuse(
            committed=OP, retry=replace(OP), now=EXPIRES - timedelta(microseconds=1)
        )
        == "reusable"
    )
    cash_sale = replace(OP, action_type="sale", recipient_ref=None, items=())
    assert check_receipt_reuse(committed=cash_sale, retry=replace(cash_sale), now=NOW) == "reusable"


@pytest.mark.parametrize(
    "changes",
    [
        {"operation_id": "example-op-002"},
        {"preview_ref": "example-preview-002"},
        {"founder_id": UUID("20000000-0000-4000-8000-000000000002")},
        {"venture_ref": "fixture-other-venture"},
        {"action_type": "sale"},
        {"recipient_ref": "fixture-other-counterparty"},
        {"recipient_ref": None},
        {
            "amount_paise": 906701,
            "items": (
                ConfirmedLine("fixture-item-1", 2, 406701),
                ConfirmedLine("fixture-item-2", 1, 500000),
            ),
        },
        {"expected_record_version": 4},
        {"catalog_revision": "fixture-catalog-2"},
        {"evidence_revision": "fixture-evidence-2"},
        {"grant_revision": 2},
        {"expires_at": EXPIRES + timedelta(minutes=1)},
        {"items": tuple(reversed(OP.items))},
        {"items": (ConfirmedLine("fixture-consolidated", 3, 906700),)},
    ],
)
def test_changed_confirmed_fields_require_review(changes):
    retry = replace(OP, **changes)
    assert check_receipt_reuse(committed=OP, retry=retry, now=NOW) == "needs_review"


@pytest.mark.parametrize(
    "changes",
    [
        {"schema_version": 2},
        {"schema_version": True},
        {"founder_id": UUID(int=0)},
        {"founder_id": str(OP.founder_id)},
        {"venture_ref": "not canonical"},
        {"operation_id": "short"},
        {"preview_ref": ""},
        {"action_type": "advance"},
        {"recipient_ref": []},
        {"amount_paise": 0},
        {"amount_paise": 906700.0},
        {"amount_paise": Decimal("906700")},
        {"amount_paise": True},
        {"amount_paise": MAX_EXACT + 1},
        {"expected_record_version": True},
        {"catalog_revision": ""},
        {"evidence_revision": " https://example.invalid "},
        {"grant_revision": 0},
        {"expires_at": EXPIRES.replace(tzinfo=None)},
        {"currency": "USD"},
        {"items": list(OP.items)},
        {"items": (ConfirmedLine("fixture-item-1", 2, 906699),)},
        {"items": (ConfirmedLine("fixture-item-1", True, 906700),)},
        {"items": (ConfirmedLine("fixture-item-1", 2, 906701),)},
        {"items": (ConfirmedLine("fixture-item-1", 2, 0),) * 101},
    ],
)
def test_invalid_records_do_not_become_reusable_by_matching_each_other(changes):
    malformed = replace(OP, **changes)
    assert check_receipt_reuse(committed=malformed, retry=malformed, now=NOW) == "needs_review"
    assert check_receipt_reuse(committed=OP, retry=malformed, now=NOW) == "needs_review"


@pytest.mark.parametrize(
    "clock", [EXPIRES, EXPIRES + timedelta(seconds=1), NOW.replace(tzinfo=None)]
)
def test_expired_or_invalid_clock_cannot_reuse(clock):
    assert check_receipt_reuse(committed=OP, retry=OP, now=clock) == "needs_review"


def test_legacy_absent_or_unvalidated_binding_gets_same_generic_result():
    assert check_receipt_reuse(committed=None, retry=OP, now=NOW) == "needs_review"
    assert check_receipt_reuse(committed={}, retry=OP, now=NOW) == "needs_review"
    assert check_receipt_reuse(committed=OP, retry={"operation_id": OP.operation_id}, now=NOW) == (
        "needs_review"
    )
