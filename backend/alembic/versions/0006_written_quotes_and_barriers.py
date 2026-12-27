"""Add venture_written_quotes and append-only order_ledger_events with RLS and triggers.

Revision ID: 0006_written_quotes_and_barriers
Revises: 0005_venture_cases_and_rls
Create Date: 2026-12-27 00:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006_written_quotes_and_barriers"
down_revision: str | None = "0005_venture_cases_and_rls"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Private venture-scoped written quotes (EVID-06, EVID-10, DATA-02)
    op.create_table(
        "venture_written_quotes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("founder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("venture_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("quote_code", sa.String(80), nullable=False),
        sa.Column("label", sa.String(160), nullable=False),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("unit_label", sa.String(40), nullable=True),
        sa.Column("moq_packs", sa.Integer(), nullable=True),
        sa.Column("scope_district", sa.String(80), nullable=True),
        sa.Column("issued_on", sa.Date(), nullable=False),
        sa.Column("expires_on", sa.Date(), nullable=True),
        sa.Column("required", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("status", sa.String(24), nullable=False, server_default="active"),
        sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("withdrawn_reason", sa.String(240), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["founder_id", "venture_id"],
            ["venture_cases.founder_id", "venture_cases.venture_id"],
            name="fk_venture_written_quotes_owner_venture",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "founder_id",
            "venture_id",
            "quote_code",
            name="uq_venture_written_quotes_code",
        ),
        sa.CheckConstraint("amount_paise >= 0", name="ck_venture_quotes_amount_nonneg"),
        sa.CheckConstraint(
            "moq_packs IS NULL OR moq_packs >= 1",
            name="ck_venture_quotes_moq_pos",
        ),
        sa.CheckConstraint(
            "status IN ('active', 'withdrawn', 'expired')",
            name="ck_venture_quotes_status",
        ),
    )
    op.create_index(
        "ix_venture_written_quotes_owner_venture",
        "venture_written_quotes",
        ["founder_id", "venture_id"],
    )

    venture_rls_predicate = (
        "founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid "
        "AND ("
        "  NULLIF(current_setting('app.current_venture_id', true), '') IS NULL "
        "  OR venture_id = NULLIF(current_setting('app.current_venture_id', true), '')::uuid"
        ")"
    )
    op.execute("ALTER TABLE public.venture_written_quotes ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.venture_written_quotes FORCE ROW LEVEL SECURITY")
    op.execute(
        f"""
        CREATE POLICY venture_written_quotes_owner_venture_isolation ON public.venture_written_quotes
            USING ({venture_rls_predicate})
            WITH CHECK ({venture_rls_predicate})
        """
    )

    # 2. Append-only order ledger events for exact Kurnool kirana conservation (OPS-04..08)
    op.create_table(
        "order_ledger_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "order_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("operation_id", sa.String(120), nullable=False),
        sa.Column("payload_digest", sa.String(64), nullable=False),
        sa.Column("event_type", sa.String(32), nullable=False),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("payment_channel", sa.String(24), nullable=False),
        sa.Column(
            "allocation_json",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "linked_event_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("order_ledger_events.id"),
            nullable=True,
        ),
        sa.Column("note", sa.String(240), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "founder_id",
            "operation_id",
            name="uq_order_ledger_events_owner_op",
        ),
        sa.CheckConstraint("amount_paise >= 0", name="ck_order_ledger_amount_nonneg"),
        sa.CheckConstraint(
            "event_type IN ('advance', 'handover_settlement', 'credit_return', "
            "'credit_collection', 'collection_reversal', 'collection_replacement')",
            name="ck_order_ledger_event_type",
        ),
        sa.CheckConstraint(
            "payment_channel IN ('cash', 'digital', 'credit', 'advance_applied', "
            "'credit_reduction', 'mixed')",
            name="ck_order_ledger_payment_channel",
        ),
    )
    op.create_index(
        "ix_order_ledger_events_owner_order",
        "order_ledger_events",
        ["founder_id", "order_id"],
    )

    op.execute("ALTER TABLE public.order_ledger_events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.order_ledger_events FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY order_ledger_events_tenant_isolation ON public.order_ledger_events
            USING (
                founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
            )
            WITH CHECK (
                founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
            )
        """
    )

    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_trigger WHERE tgname = 'trg_order_ledger_events_append_only'
            ) THEN
                CREATE TRIGGER trg_order_ledger_events_append_only
                    BEFORE UPDATE OR DELETE ON public.order_ledger_events
                    FOR EACH ROW EXECUTE FUNCTION public.sahayak_prevent_mutation();
            END IF;
        END
        $$;
        """
    )

    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON public.venture_written_quotes TO sahayak_app;
                GRANT SELECT, INSERT ON public.order_ledger_events TO sahayak_app;
                REVOKE UPDATE, DELETE ON public.order_ledger_events FROM sahayak_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute(
        "DROP TRIGGER IF EXISTS trg_order_ledger_events_append_only ON public.order_ledger_events"
    )
    op.drop_table("order_ledger_events")
    op.drop_table("venture_written_quotes")
