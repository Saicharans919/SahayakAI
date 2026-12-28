"""Opt-in durable voice authority; no audio or transcript content is persisted.

Revision ID: 0007_voice_session_authority
Revises: 0006_written_quotes_and_barriers

Render currently pins 0006. Do not advance hosted databases until release review.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0007_voice_session_authority"
down_revision: str | None = "0006_written_quotes_and_barriers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_unique_constraint(
        "uq_auth_sessions_voice_owner", "auth_sessions", ["founder_id", "id"]
    )
    op.create_table(
        "voice_session_authority",
        sa.Column("session_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("founder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("revision", sa.BigInteger(), nullable=False),
        sa.Column("permission_epoch", sa.Integer(), nullable=False),
        sa.Column("state", sa.String(20), nullable=False),
        sa.Column("scope_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("grant_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("scope_revision", sa.BigInteger(), nullable=True),
        sa.Column("policy_version", sa.String(40), nullable=True),
        sa.Column("locale", sa.String(10), nullable=True),
        sa.Column("token_mac", sa.String(64), nullable=True),
        sa.Column("text_mac", sa.String(64), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["founder_id", "session_id"],
            ["auth_sessions.founder_id", "auth_sessions.id"],
            ondelete="CASCADE",
            name="fk_voice_auth_owner_session",
        ),
        sa.CheckConstraint("revision > 0 AND permission_epoch > 0", name="ck_voice_revision"),
        sa.CheckConstraint(
            "state IN ('granted','asr_claimed','review','confirmed','consumed','cancelled')",
            name="ck_voice_state",
        ),
        sa.CheckConstraint(
            """(state IN ('consumed','cancelled') AND scope_id IS NULL
                AND scope_revision IS NULL AND grant_id IS NULL AND policy_version IS NULL
                AND locale IS NULL AND token_mac IS NULL AND text_mac IS NULL
                AND expires_at IS NULL)
                OR (state IN ('granted','asr_claimed','review','confirmed')
                    AND scope_id IS NOT NULL AND grant_id IS NOT NULL AND scope_revision IS NOT NULL AND scope_revision > 0
                    AND policy_version IS NOT NULL AND locale IS NOT NULL AND locale IN ('en-IN','te-IN','hi-IN')
                    AND token_mac IS NOT NULL AND token_mac ~ '^[0-9a-f]{64}$' AND expires_at IS NOT NULL
                    AND ((state = 'confirmed' AND text_mac IS NOT NULL AND text_mac ~ '^[0-9a-f]{64}$')
                        OR (state <> 'confirmed' AND text_mac IS NULL)))""",
            name="ck_voice_state_fields",
        ),
    )
    op.execute("ALTER TABLE public.voice_session_authority ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.voice_session_authority FORCE ROW LEVEL SECURITY")
    predicate = (
        "founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid"
        " AND session_id = NULLIF(current_setting('app.current_voice_session_id', true), '')::uuid"
    )
    op.execute(
        f"CREATE POLICY voice_session_owner ON public.voice_session_authority "
        f"USING ({predicate}) WITH CHECK ({predicate})"
    )
    # Runtime can change only a row bound to BOTH authenticated founder and session.
    # Never grant to the hosted fictional test role as an implicit activation.
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN
                GRANT SELECT, INSERT, UPDATE ON public.voice_session_authority TO sahayak_app;
            END IF;
        END $$;
        """)


def downgrade() -> None:
    op.drop_table("voice_session_authority")
    op.drop_constraint("uq_auth_sessions_voice_owner", "auth_sessions", type_="unique")
