"""Flow F05 tables: untrusted documents, auditable policy rules, pgvector chunks, Connect."""

from datetime import date, datetime
from typing import Any
from uuid import UUID

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class Document(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 10: documents — Redacted printed bills, forms, bank rejection letters."""

    __tablename__ = "documents"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    # supplier_bill, application_form, bank_rejection_letter
    doc_type: Mapped[str] = mapped_column(String(40), nullable=False)
    redacted_storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    extracted_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    redaction_summary: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    # unconfirmed, confirmed, rejected
    confirmation_status: Mapped[str] = mapped_column(
        String(24), default="unconfirmed", nullable=False
    )


class SchemeRule(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 11: scheme_rules — Auditable effective-dated 2026 policy & legal rule table."""

    __tablename__ = "scheme_rules"

    rule_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    scheme_name: Mapped[str] = mapped_column(String(200), nullable=False)
    authority: Mapped[str] = mapped_column(String(200), nullable=False)
    document_id: Mapped[str] = mapped_column(String(120), nullable=False)
    clause: Mapped[str] = mapped_column(Text, nullable=False)
    source_url: Mapped[str] = mapped_column(Text, nullable=False)
    source_sha256: Mapped[str] = mapped_column(String(128), nullable=False)
    jurisdiction: Mapped[str] = mapped_column(String(64), nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewer: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Allowed states: active, paused, superseded
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    required_facts: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    conditions_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    guardrail_text: Mapped[str] = mapped_column(Text, nullable=False)
    fallback_rule_codes: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)


class PolicyChunk(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 12: policy_chunks — pgvector chunks strictly for post-rule cited explanations."""

    __tablename__ = "policy_chunks"

    rule_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("scheme_rules.id", ondelete="CASCADE"), nullable=False
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    content_en: Mapped[str] = mapped_column(Text, nullable=False)
    content_te: Mapped[str | None] = mapped_column(Text, nullable=True)
    citation_ref: Mapped[str] = mapped_column(String(160), nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(768), nullable=True)


class SupportResource(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 13: support_resources — Verified district directory (mentor/SHG/CSC/DIC/bank BC)."""

    __tablename__ = "support_resources"

    # mentor, shg, csc, dic, bank_bc
    category: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    district: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    state: Mapped[str] = mapped_column(String(80), nullable=False)
    contact_channel: Mapped[str] = mapped_column(String(160), nullable=False)
    address_or_portal: Mapped[str] = mapped_column(Text, nullable=False)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    verified_by: Mapped[str] = mapped_column(String(80), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Referral(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Table 14: referrals — 7-step SahayakAI Connect referral lifecycle + fallback pointer."""

    __tablename__ = "referrals"

    founder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("founders.id", ondelete="CASCADE"), nullable=False
    )
    resource_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("support_resources.id"), nullable=False
    )
    fallback_resource_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("support_resources.id"), nullable=True
    )
    consent_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("consents.id"), nullable=True
    )
    # prepared -> consent_confirmed -> shared -> scheduled -> visited -> outcome_logged -> closed
    status: Mapped[str] = mapped_column(String(30), default="prepared", nullable=False)
    summary_payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    questions_te: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    outcome_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
