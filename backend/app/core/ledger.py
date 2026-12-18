"""Shared async ledger queries kept outside app/services/finance/ pure-Python boundary."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.finance import Transaction
from app.services.finance.decimal_utils import quantize_inr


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
