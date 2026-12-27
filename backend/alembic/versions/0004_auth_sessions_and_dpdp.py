"""Add server-side auth_sessions, founder permission_epoch/erased_at, and append-only triggers.

Revision ID: 0004_auth_sessions_and_dpdp
Revises: 0003_archetypes_and_udhaar
Create Date: 2026-12-27 00:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_auth_sessions_and_dpdp"
down_revision: str | None = "0003_archetypes_and_udhaar"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Add permission_epoch and erased_at tombstone columns to founders
    #    (Never alter auth_lookup_founder_by_phone_hash signature/body — pinned by 0009a)
    op.add_column(
        "founders",
        sa.Column("permission_epoch", sa.Integer(), nullable=False, server_default="1"),
    )
    op.add_column(
        "founders",
        sa.Column("erased_at", sa.DateTime(timezone=True), nullable=True),
    )

    # 2. Server-side opaque revocable auth sessions (DATA-04)
    op.create_table(
        "auth_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("session_token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("csrf_token_hash", sa.String(64), nullable=False),
        sa.Column("permission_epoch", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_auth_sessions_founder_id", "auth_sessions", ["founder_id"])
    op.create_index("ix_auth_sessions_token_hash", "auth_sessions", ["session_token_hash"])

    # 3. Force RLS on auth_sessions
    op.execute("ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.auth_sessions FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY auth_sessions_tenant_isolation ON public.auth_sessions
            USING (
                founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
            )
            WITH CHECK (
                founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
            )
        """
    )

    # 4. SECURITY DEFINER lookup for HttpOnly session cookie validation without opening founders/auth_sessions
    op.execute(
        """
        CREATE OR REPLACE FUNCTION public.auth_lookup_session_by_token_hash(p_token_hash TEXT)
        RETURNS TABLE (
            session_id UUID,
            founder_id UUID,
            csrf_token_hash VARCHAR(64),
            session_epoch INTEGER,
            expires_at TIMESTAMPTZ,
            revoked_at TIMESTAMPTZ,
            founder_epoch INTEGER,
            founder_erased_at TIMESTAMPTZ
        )
        LANGUAGE sql
        SECURITY DEFINER
        SET search_path = public
        AS $$
            SELECT
                s.id,
                s.founder_id,
                s.csrf_token_hash,
                s.permission_epoch,
                s.expires_at,
                s.revoked_at,
                f.permission_epoch,
                f.erased_at
            FROM public.auth_sessions s
            JOIN public.founders f ON f.id = s.founder_id
            WHERE s.session_token_hash = p_token_hash
            LIMIT 1;
        $$;
        """
    )
    op.execute("REVOKE ALL ON FUNCTION public.auth_lookup_session_by_token_hash(TEXT) FROM PUBLIC")

    # 5. Idempotently ensure defense-in-depth append-only trigger function and triggers
    op.execute(
        """
        CREATE OR REPLACE FUNCTION public.sahayak_prevent_mutation()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            IF current_user = 'sahayak_app'
               OR COALESCE(current_setting('app.allow_admin_purge', true), '') <> 'on' THEN
                RAISE EXCEPTION 'Append-only invariant violated on table % (operation: %)', TG_TABLE_NAME, TG_OP
                    USING ERRCODE = '55000';
            END IF;
            RETURN COALESCE(NEW, OLD);
        END;
        $$;
        """
    )
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_transactions_append_only') THEN
                CREATE TRIGGER trg_transactions_append_only
                    BEFORE UPDATE OR DELETE ON public.transactions
                    FOR EACH ROW EXECUTE FUNCTION public.sahayak_prevent_mutation();
            END IF;

            IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_audit_events_append_only') THEN
                CREATE TRIGGER trg_audit_events_append_only
                    BEFORE UPDATE OR DELETE ON public.audit_events
                    FOR EACH ROW EXECUTE FUNCTION public.sahayak_prevent_mutation();
            END IF;

            IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_telemetry_events_append_only') THEN
                CREATE TRIGGER trg_telemetry_events_append_only
                    BEFORE UPDATE OR DELETE ON public.telemetry_events
                    FOR EACH ROW EXECUTE FUNCTION public.sahayak_prevent_mutation();
            END IF;
        END
        $$;
        """
    )

    # 6. Least-privilege role grants for runtime role sahayak_app
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_sessions TO sahayak_app;
                GRANT EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(TEXT) TO sahayak_app;
                REVOKE DELETE ON public.founders FROM sahayak_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS public.auth_lookup_session_by_token_hash(TEXT)")
    op.drop_table("auth_sessions")
    op.drop_column("founders", "erased_at")
    op.drop_column("founders", "permission_epoch")
