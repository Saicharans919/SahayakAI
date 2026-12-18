"""Flow F04 operational tables: orders, ingredient stock, and Plan Repair daily actions."""

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text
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
