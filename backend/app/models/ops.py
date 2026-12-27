"""Flow F04 operational tables: orders, ingredient stock, Plan Repair daily actions & order ledger."""

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import MONEY_TYPE, QTY_TYPE, Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class Order(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 7: orders — Customer tiffin orders with advance liability & optimistic version."""

    __tablename__ = "orders"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    customer_label: Mapped[str] = mapped_column(String(120), nullable=False)
    items_json: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    advance_paid: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, default=Decimal("0.00"), nullable=False
    )
    business_category: Mapped[str] = mapped_column(String(40), default="food", nullable=False)
    unit_label: Mapped[str] = mapped_column(String(40), default="meal", nullable=False)
    amount_paid: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, default=Decimal("0.00"), nullable=False
    )
    udhaar_due: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, default=Decimal("0.00"), nullable=False
    )
    udhaar_due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    customer_phone_hint: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # Allowed states: draft, confirmed, fulfilled, cancelled, refunded
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)
    record_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    scheduled_for: Mapped[date | None] = mapped_column(Date, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class InventoryStock(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 8: inventory_stock — Ingredient stock-on-hand and per-meal recipe quantities."""

    __tablename__ = "inventory_stock"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    ingredient_name: Mapped[str] = mapped_column(String(120), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
    stock_on_hand: Mapped[Decimal] = mapped_column(
        QTY_TYPE, default=Decimal("0.000"), nullable=False
    )
    per_meal_qty: Mapped[Decimal] = mapped_column(
        QTY_TYPE, default=Decimal("0.000"), nullable=False
    )
    unit_cost: Mapped[Decimal] = mapped_column(MONEY_TYPE, default=Decimal("0.00"), nullable=False)
    record_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class DailyAction(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 15: daily_actions — Mutable top-3 daily tasks refreshed by event-driven Plan Repair."""

    __tablename__ = "daily_actions"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    action_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    rank: Mapped[int] = mapped_column(Integer, nullable=False)
    title_te: Mapped[str] = mapped_column(Text, nullable=False)
    title_en: Mapped[str] = mapped_column(Text, nullable=False)
    trigger_event: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # pending, done, replaced
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class OrderLedgerEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Append-only authoritative order accounting events for exact conservation (OPS-04..08)."""

    __tablename__ = "order_ledger_events"
    __table_args__ = (
        UniqueConstraint("founder_id", "operation_id", name="uq_order_ledger_events_owner_op"),
        CheckConstraint("amount_paise >= 0", name="ck_order_ledger_amount_nonneg"),
        CheckConstraint(
            "event_type IN ('advance', 'handover_settlement', 'credit_return', "
            "'credit_collection', 'collection_reversal', 'collection_replacement')",
            name="ck_order_ledger_event_type",
        ),
        CheckConstraint(
            "payment_channel IN ('cash', 'digital', 'credit', 'advance_applied', "
            "'credit_reduction', 'mixed')",
            name="ck_order_ledger_payment_channel",
        ),
    )

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    order_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False
    )
    operation_id: Mapped[str] = mapped_column(String(120), nullable=False)
    payload_digest: Mapped[str] = mapped_column(String(64), nullable=False)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    payment_channel: Mapped[str] = mapped_column(String(24), nullable=False)
    allocation_json: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    linked_event_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("order_ledger_events.id"), nullable=True
    )
    note: Mapped[str | None] = mapped_column(String(240), nullable=True)
