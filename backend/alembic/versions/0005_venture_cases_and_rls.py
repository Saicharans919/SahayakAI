"""Promote transaction reversal integrity and add multi-venture isolated case tables with RLS.

Revision ID: 0005_venture_cases_and_rls
Revises: 0004_auth_sessions_and_dpdp
Create Date: 2026-12-27 00:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005_venture_cases_and_rls"
down_revision: str | None = "0004_auth_sessions_and_dpdp"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Promote composite transaction/reversal integrity from staged 0004/0006/0007
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_tx_attribution_founder_id_id "
        "ON public.transactions (founder_id, id)"
    )
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_tx_reversal_founder_target "
        "ON public.transactions (founder_id, reverses_txn_id) "
        "WHERE reverses_txn_id IS NOT NULL"
    )
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'fk_tx_reversal_same_owner'
            ) THEN
                ALTER TABLE public.transactions
                    ADD CONSTRAINT fk_tx_reversal_same_owner
                    FOREIGN KEY (founder_id, reverses_txn_id)
                    REFERENCES public.transactions (founder_id, id)
                    MATCH SIMPLE ON DELETE RESTRICT;
            END IF;

            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'ck_tx_reversal_not_self'
            ) THEN
                ALTER TABLE public.transactions
                    ADD CONSTRAINT ck_tx_reversal_not_self
                    CHECK (reverses_txn_id IS DISTINCT FROM id);
            END IF;
        END
        $$;
        """
    )

    # 2. Multi-venture case isolation tables (DATA-02, CASE-01..04)
    op.create_table(
        "venture_cases",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("venture_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("label", sa.String(80), nullable=False),
        sa.Column(
            "entry_mode",
            sa.String(32),
            nullable=False,
            server_default="challenge_idea",
        ),
        sa.Column(
            "business_category",
            sa.String(40),
            nullable=False,
            server_default="custom",
        ),
        sa.Column("status", sa.String(24), nullable=False, server_default="active"),
        sa.Column("case_revision", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("work_place", sa.String(120), nullable=True),
        sa.Column("sell_place", sa.String(120), nullable=True),
        sa.Column("channel", sa.String(80), nullable=True),
        sa.Column("authored_text", sa.Text(), nullable=True),
        sa.Column(
            "confirmed_facts_json",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "withdrawn_dependencies_json",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("founder_id", "venture_id", name="uq_venture_cases_owner_venture"),
        sa.CheckConstraint("case_revision >= 1", name="ck_venture_cases_revision_pos"),
    )
    op.create_index("ix_venture_cases_founder_id", "venture_cases", ["founder_id"])

    op.create_table(
        "venture_case_revisions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("founder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("venture_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("case_revision", sa.Integer(), nullable=False),
        sa.Column("event_kind", sa.String(32), nullable=False),
        sa.Column(
            "changed_fields_json",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("snapshot_json", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["founder_id", "venture_id"],
            ["venture_cases.founder_id", "venture_cases.venture_id"],
            name="fk_venture_case_revisions_owner_venture",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "founder_id",
            "venture_id",
            "case_revision",
            name="uq_venture_case_revisions_rev",
        ),
    )
    op.create_index(
        "ix_venture_case_revisions_owner_venture",
        "venture_case_revisions",
        ["founder_id", "venture_id"],
    )

    op.create_table(
        "venture_case_links",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("founder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("venture_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("entity_type", sa.String(40), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("case_revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["founder_id", "venture_id"],
            ["venture_cases.founder_id", "venture_cases.venture_id"],
            name="fk_venture_case_links_owner_venture",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "founder_id",
            "entity_type",
            "entity_id",
            name="uq_venture_case_links_entity",
        ),
    )
    op.create_index(
        "ix_venture_case_links_owner_venture",
        "venture_case_links",
        ["founder_id", "venture_id"],
    )

    # 3. Force RLS with owner + optional venture isolation on all three tables
    rls_predicate = (
        "founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid "
        "AND ("
        "  NULLIF(current_setting('app.current_venture_id', true), '') IS NULL "
        "  OR venture_id = NULLIF(current_setting('app.current_venture_id', true), '')::uuid"
        ")"
    )
    for table in ("venture_cases", "venture_case_revisions", "venture_case_links"):
        op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE public.{table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"""
            CREATE POLICY {table}_owner_venture_isolation ON public.{table}
                USING ({rls_predicate})
                WITH CHECK ({rls_predicate})
            """
        )

    # 4. Append-only trigger on venture_case_revisions
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_trigger WHERE tgname = 'trg_venture_case_revisions_append_only'
            ) THEN
                CREATE TRIGGER trg_venture_case_revisions_append_only
                    BEFORE UPDATE OR DELETE ON public.venture_case_revisions
                    FOR EACH ROW EXECUTE FUNCTION public.sahayak_prevent_mutation();
            END IF;
        END
        $$;
        """
    )

    # 5. Least-privilege grants for sahayak_app
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON
                    public.venture_cases,
                    public.venture_case_links
                TO sahayak_app;
                GRANT SELECT, INSERT ON public.venture_case_revisions TO sahayak_app;
                REVOKE UPDATE, DELETE ON public.venture_case_revisions FROM sahayak_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_venture_case_revisions_append_only ON public.venture_case_revisions")
    op.drop_table("venture_case_links")
    op.drop_table("venture_case_revisions")
    op.drop_table("venture_cases")
    op.execute("ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS ck_tx_reversal_not_self")
    op.execute("ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS fk_tx_reversal_same_owner")
    op.execute("DROP INDEX IF EXISTS public.uq_tx_reversal_founder_target")
    op.execute("DROP INDEX IF EXISTS public.uq_tx_attribution_founder_id_id")
