"""Founder identity, confirmed context facts, and DPDP-aligned granular consents."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class Founder(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 1: founders — Auth identity, language preference, PIN lock, practice-mode flag."""

    __tablename__ = "founders"

    phone_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(10), default="te", nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    pin_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    pin_failed_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pin_locked_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    inactivity_timeout_sec: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    practice_mode_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    storefront_slug: Mapped[str | None] = mapped_column(
        String(80), unique=True, nullable=True, index=True
    )
    permission_epoch: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    erased_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AuthSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Server-side opaque revocable auth sessions for HttpOnly cookie + CSRF auth (DATA-04)."""

    __tablename__ = "auth_sessions"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("founders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_token_hash: Mapped[str] = mapped_column(
        String(64), unique=True, nullable=False, index=True
    )
    csrf_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    permission_epoch: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FounderContext(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 2: founder_context — Structured facts with provenance states & history."""

    __tablename__ = "founder_context"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    fact_key: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    fact_value: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    # Allowed states: confirmed, proposed, inferred, expired, disputed
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="proposed")
    provenance: Mapped[str] = mapped_column(String(60), nullable=False)
    source_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    business_category: Mapped[str] = mapped_column(String(40), default="food", nullable=False)
    economic_archetype: Mapped[str] = mapped_column(
        String(24), default="make_to_order", nullable=False
    )
    unit_label: Mapped[str] = mapped_column(String(40), default="meal", nullable=False)
    offering_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    entry_mode: Mapped[str] = mapped_column(String(24), default="start_new", nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    superseded_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founder_context.id"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class Consent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 16: consents — Granular DPDP-aligned consent records (grant/withdrawal)."""

    __tablename__ = "consents"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    purpose: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    policy_version: Mapped[str] = mapped_column(String(40), nullable=False)
    # Allowed states: granted, withdrawn, deletion_requested
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="granted")
    granted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
