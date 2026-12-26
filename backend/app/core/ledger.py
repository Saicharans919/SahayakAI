"""Shared async ledger queries kept outside app/services/finance/ pure-Python boundary."""

import hashlib
from decimal import Decimal
from uuid import UUID

from sqlalchemy import exists, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.exceptions import SahayakError
from app.models.finance import Transaction
from app.services.finance.decimal_utils import quantize_inr


def owner_ledger_lock_key(founder_id: UUID) -> int:
    """Stable signed bigint in a versioned, owner-scoped advisory lock namespace."""
    return int.from_bytes(
        hashlib.sha256(b"sahayak.owner-ledger.v1\0" + founder_id.bytes).digest()[:8],
        "big",
        signed=True,
    )


async def lock_owner_ledger(session: AsyncSession, founder_id: UUID) -> None:
    """First inside the outer owner-RLS write unit, before reads or savepoints.

    Immutable ledger rows need no UPDATE privilege. Each cooperating API writer
    serializes on this same transaction-scoped owner key, including first writes
    that have no row to lock. READ COMMITTED gives subsequent statements a fresh
    snapshot after waiting. Other isolation levels must not claim that property.
    This is not authorization or a constraint on uncoordinated/direct writers
    (including demo seeding); durable target uniqueness is a separate gate.
    """
    isolation = (await session.execute(text("SHOW transaction_isolation"))).scalar_one()
    if isolation != "read committed":
        raise SahayakError(
            code="LEDGER_REVIEW_REQUIRED",
            message_en="The ledger cannot be safely checked now. Nothing was recorded.",
            message_te="ఇప్పుడు ఖాతాను సురక్షితంగా తనిఖీ చేయలేము. ఏమీ నమోదు కాలేదు.",
            message_hi="अभी खाते की सुरक्षित जाँच नहीं हो सकती। कुछ भी दर्ज नहीं हुआ।",
            status_code=409,
        )
    await session.execute(
        text("SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))"),
        {"lock_key": owner_ledger_lock_key(founder_id)},
    )


def is_owner_operation_conflict(exc: IntegrityError) -> bool:
    """Recognize only the existing owner-wide operation uniqueness violation."""
    diagnostics = (exc.orig, getattr(exc.orig, "__cause__", None))
    return any(
        getattr(err, "constraint_name", None) == "uq_transactions_founder_operation"
        or getattr(getattr(err, "diag", None), "constraint_name", None)
        == "uq_transactions_founder_operation"
        for err in diagnostics
    )


async def compute_net_expense_spent_inr(
    session: AsyncSession,
    *,
    founder_id: UUID,
) -> Decimal:
    """Sum expense transactions that have NOT been reversed by a linked reversal row (B2)."""
    rev = aliased(Transaction)
    has_reversal = exists(
        select(1).where(
            rev.founder_id == founder_id,
            rev.reverses_txn_id == Transaction.id,
            rev.txn_type == "reversal",
            rev.committed_status == "reversed",
        )
    )
    spent_raw = (
        await session.execute(
            select(func.coalesce(func.sum(Transaction.amount), 0)).where(
                Transaction.founder_id == founder_id,
                Transaction.txn_type == "expense",
                ~has_reversal,
            )
        )
    ).scalar_one()
    return quantize_inr(Decimal(str(spent_raw)))
