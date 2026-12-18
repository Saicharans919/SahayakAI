"""Flow F02 tables: competitor observations, 7-day pilot experiments, and provenance evidence."""

from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import MONEY_TYPE, Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class CompetitorObservation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 3: competitor_observations — Founder-observed local rivals & capacity bounds."""

    __tablename__ = "competitor_observations"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    competitor_label: Mapped[str] = mapped_column(String(120), nullable=False)
    item_name: Mapped[str] = mapped_column(String(120), nullable=False)
    observed_price: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    service_radius_km: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    reachable_customers: Mapped[int] = mapped_column(Integer, nullable=False)
    daily_capacity_bound: Mapped[int] = mapped_column(Integer, nullable=False)
    observed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class PilotExperiment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 4: pilot_experiments — 7-day validation pilot config, spend cap, Telugu assets."""

    __tablename__ = "pilot_experiments"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    option_title: Mapped[str] = mapped_column(String(160), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, default=7, nullable=False)
    spend_cap: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    stop_rule_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    menu_card_payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    outreach_script_te: Mapped[str] = mapped_column(Text, nullable=False)
    survey_payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)


class PilotEvidence(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 5: pilot_evidence — Deduped evidence separating family bias from paid orders."""

    __tablename__ = "pilot_evidence"
    __table_args__ = (
        UniqueConstraint("pilot_id", "response_uid", name="uq_pilot_evidence_pilot_response"),
    )

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    pilot_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("pilot_experiments.id", ondelete="CASCADE"),
        nullable=False,
    )
    response_uid: Mapped[str] = mapped_column(String(120), nullable=False)
    # Optional relationship tag for family-bias detection (family, friend, neighbour, stranger)
    relationship_tag: Mapped[str | None] = mapped_column(String(30), nullable=True)
    offered_price: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    amount_received: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, default=Decimal("0.00"), nullable=False
    )
    payment_status: Mapped[str] = mapped_column(String(24), default="unpaid", nullable=False)
    fulfilment_status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)
    refund_status: Mapped[str] = mapped_column(String(24), default="none", nullable=False)
    # self_reported vs corroborated
    evidence_source: Mapped[str] = mapped_column(
        String(24), default="self_reported", nullable=False
    )
