"""Multi-venture isolated case, immutable revision log, and entity link models (DATA-02, CASE-01..04)."""

from datetime import date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class VentureCase(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Owner- and venture-isolated business case with monotonic revision and role-specific places."""

    __tablename__ = "venture_cases"
    __table_args__ = (
        UniqueConstraint("founder_id", "venture_id", name="uq_venture_cases_owner_venture"),
        CheckConstraint("case_revision >= 1", name="ck_venture_cases_revision_pos"),
    )

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    venture_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    entry_mode: Mapped[str] = mapped_column(String(32), default="challenge_idea", nullable=False)
    business_category: Mapped[str] = mapped_column(String(40), default="custom", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False)
    case_revision: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    work_place: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sell_place: Mapped[str | None] = mapped_column(String(120), nullable=True)
    channel: Mapped[str | None] = mapped_column(String(80), nullable=True)
    authored_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    confirmed_facts_json: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    withdrawn_dependencies_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, default=list, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class VentureCaseRevision(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Append-only snapshot log for every venture case creation, edit, or scope revocation."""

    __tablename__ = "venture_case_revisions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["founder_id", "venture_id"],
            ["venture_cases.founder_id", "venture_cases.venture_id"],
            name="fk_venture_case_revisions_owner_venture",
            ondelete="CASCADE",
        ),
        UniqueConstraint(
            "founder_id",
            "venture_id",
            "case_revision",
            name="uq_venture_case_revisions_rev",
        ),
    )

    founder_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    venture_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    case_revision: Mapped[int] = mapped_column(Integer, nullable=False)
    event_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    changed_fields_json: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    snapshot_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)


class VentureCaseLink(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Composite owner+venture binding between a venture case and a scenario/order/txn/receipt."""

    __tablename__ = "venture_case_links"
    __table_args__ = (
        ForeignKeyConstraint(
            ["founder_id", "venture_id"],
            ["venture_cases.founder_id", "venture_cases.venture_id"],
            name="fk_venture_case_links_owner_venture",
            ondelete="CASCADE",
        ),
        UniqueConstraint(
            "founder_id",
            "entity_type",
            "entity_id",
            name="uq_venture_case_links_entity",
        ),
    )

    founder_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    venture_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    case_revision: Mapped[int] = mapped_column(Integer, nullable=False)


class VentureWrittenQuote(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Owner- and venture-scoped written quote with expiry/withdrawal tracking (EVID-06, EVID-10)."""

    __tablename__ = "venture_written_quotes"
    __table_args__ = (
        ForeignKeyConstraint(
            ["founder_id", "venture_id"],
            ["venture_cases.founder_id", "venture_cases.venture_id"],
            name="fk_venture_written_quotes_owner_venture",
            ondelete="CASCADE",
        ),
        UniqueConstraint(
            "founder_id",
            "venture_id",
            "quote_code",
            name="uq_venture_written_quotes_code",
        ),
        CheckConstraint("amount_paise >= 0", name="ck_venture_quotes_amount_nonneg"),
        CheckConstraint(
            "moq_packs IS NULL OR moq_packs >= 1",
            name="ck_venture_quotes_moq_pos",
        ),
        CheckConstraint(
            "status IN ('active', 'withdrawn', 'expired')",
            name="ck_venture_quotes_status",
        ),
    )

    founder_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    venture_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    quote_code: Mapped[str] = mapped_column(String(80), nullable=False)
    label: Mapped[str] = mapped_column(String(160), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    unit_label: Mapped[str | None] = mapped_column(String(40), nullable=True)
    moq_packs: Mapped[int | None] = mapped_column(Integer, nullable=True)
    scope_district: Mapped[str | None] = mapped_column(String(80), nullable=True)
    issued_on: Mapped[date] = mapped_column(Date, nullable=False)
    expires_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    required: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False)
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    withdrawn_reason: Mapped[str | None] = mapped_column(String(240), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
