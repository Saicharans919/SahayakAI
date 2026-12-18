"""Flow F03 & F04 financial tables: saved Decimal scenarios and append-only ledger."""

from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import MONEY_TYPE, Base, TimestampMixin, UUIDPrimaryKeyMixin


class FinancialScenario(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 6: financial_scenarios — Saved pure-Python Decimal snapshots."""

    __tablename__ = "financial_scenarios"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    scenario_name: Mapped[str] = mapped_column(String(160), nullable=False)
    scenario_type: Mapped[str] = mapped_column(String(40), nullable=False)
    business_category: Mapped[str] = mapped_column(String(40), default="food", nullable=False)
    economic_archetype: Mapped[str] = mapped_column(
        String(24), default="make_to_order", nullable=False
    )
    unit_label: Mapped[str] = mapped_column(String(40), default="meal", nullable=False)
    offering_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    entry_mode: Mapped[str] = mapped_column(String(24), default="start_new", nullable=False)
    inputs_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    outputs_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    engine_version: Mapped[str] = mapped_column(String(24), default="2.0.0", nullable=False)


class Transaction(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 9: transactions — Append-only sales, expenses, advances, draws, Udhaar, reversals."""

    __tablename__ = "transactions"
    __table_args__ = (
        UniqueConstraint("founder_id", "operation_id", name="uq_transactions_founder_operation"),
    )

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    operation_id: Mapped[str] = mapped_column(String(120), nullable=False)
    # Allowed types: sale, expense, advance, owner_draw, reversal, udhaar_sale, udhaar_settlement
    txn_type: Mapped[str] = mapped_column(String(24), nullable=False)
    amount: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="INR", nullable=False)
    # committed vs recoverable vs reversed
    committed_status: Mapped[str] = mapped_column(String(24), default="committed", nullable=False)
    reverses_txn_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("transactions.id"), nullable=True
    )
    order_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("orders.id"), nullable=True
    )
    is_udhaar: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    counterparty_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    udhaar_settled_for_txn_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("transactions.id"), nullable=True
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
