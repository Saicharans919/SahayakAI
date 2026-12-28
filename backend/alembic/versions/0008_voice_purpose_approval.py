"""Server-owned purpose and verified-adult approval projection, default empty.

Revision ID: 0008_voice_purpose_approval
Revises: 0007_voice_session_authority

No verification service is installed by this schema. Render remains pinned to 0006.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0008_voice_purpose_approval"
down_revision: str | None = "0007_voice_session_authority"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_unique_constraint("uq_consents_voice_owner", "consents", ["founder_id", "id"])
    op.create_table(
        "voice_purpose_approvals",
        sa.Column("session_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("founder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("permission_epoch", sa.Integer(), nullable=False),
        sa.Column("generation", sa.BigInteger(), nullable=False),
        sa.Column("grant_id", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("consent_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("policy_version", sa.String(40), nullable=False),
        sa.Column("verified_adult_ref", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("venture_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("scope_revision", sa.BigInteger(), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["founder_id", "session_id"],
            ["auth_sessions.founder_id", "auth_sessions.id"],
            ondelete="CASCADE",
            name="fk_voice_purpose_owner_session",
        ),
        sa.ForeignKeyConstraint(
            ["founder_id", "consent_id"],
            ["consents.founder_id", "consents.id"],
            ondelete="CASCADE",
            name="fk_voice_purpose_owner_consent",
        ),
        sa.ForeignKeyConstraint(
            ["founder_id", "venture_id"],
            ["venture_cases.founder_id", "venture_cases.venture_id"],
            ondelete="CASCADE",
            name="fk_voice_purpose_owner_venture",
        ),
        sa.CheckConstraint(
            "generation > 0 AND permission_epoch > 0 AND scope_revision > 0",
            name="ck_voice_purpose_generation",
        ),
        sa.CheckConstraint(
            "venture_id IS NOT NULL OR scope_revision=1", name="ck_voice_discovery_scope"
        ),
        sa.CheckConstraint(
            "policy_version ~ '^[A-Za-z0-9_.-]{1,40}$'", name="ck_voice_purpose_policy"
        ),
        sa.CheckConstraint(
            "expires_at > issued_at AND expires_at <= issued_at + interval '15 minutes'",
            name="ck_voice_approval_lifetime",
        ),
        sa.CheckConstraint(
            "revoked_at IS NULL OR revoked_at >= issued_at", name="ck_voice_approval_revoked"
        ),
    )
    op.execute("ALTER TABLE public.voice_purpose_approvals ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.voice_purpose_approvals FORCE ROW LEVEL SECURITY")
    predicate = (
        "founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid"
        " AND session_id = NULLIF(current_setting('app.current_voice_session_id', true), '')::uuid"
    )
    op.execute(
        "CREATE POLICY voice_purpose_owner ON public.voice_purpose_approvals "
        f"USING ({predicate}) WITH CHECK ({predicate})"
    )
    # Every privileged grant/revoke also shares the login locks used by lease
    # transitions. Application readers never lock or mutate this approval row.
    op.execute("""
        CREATE FUNCTION public.voice_purpose_generation_guard() RETURNS trigger
        LANGUAGE plpgsql SET search_path=public AS $$
        BEGIN
            PERFORM 1 FROM public.founders WHERE id=NEW.founder_id FOR SHARE;
            PERFORM 1 FROM public.auth_sessions
              WHERE founder_id=NEW.founder_id AND id=NEW.session_id FOR UPDATE;
            IF TG_OP='INSERT' THEN
                IF NEW.generation<>1 OR NEW.revoked_at IS NOT NULL THEN
                    RAISE EXCEPTION 'Invalid initial voice approval';
                END IF;
            ELSE
                IF NEW.founder_id<>OLD.founder_id OR NEW.session_id<>OLD.session_id
                   OR NEW.permission_epoch<>OLD.permission_epoch THEN
                    RAISE EXCEPTION 'Voice approval identity is immutable';
                END IF;
                IF NEW.generation=OLD.generation THEN
                    IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
                       OR (to_jsonb(NEW)-'revoked_at')<>(to_jsonb(OLD)-'revoked_at') THEN
                        RAISE EXCEPTION 'Voice approval may only be revoked once';
                    END IF;
                ELSIF NEW.generation<>OLD.generation+1 OR NEW.revoked_at IS NOT NULL
                      OR NEW.grant_id=OLD.grant_id THEN
                    RAISE EXCEPTION 'Voice approval must advance generation';
                END IF;
            END IF;
            RETURN NEW;
        END $$;
        """)
    op.execute("""
        CREATE TRIGGER trg_voice_purpose_generation
            BEFORE INSERT OR UPDATE ON public.voice_purpose_approvals
            FOR EACH ROW EXECUTE FUNCTION public.voice_purpose_generation_guard();
        """)
    # The app role may read only. It cannot provision, edit, or re-enable an
    # adult/purpose approval. Generic founder consent withdrawal uses consents.
    op.execute("""
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='sahayak_app') THEN
            REVOKE ALL ON public.voice_purpose_approvals FROM sahayak_app;
            GRANT SELECT ON public.voice_purpose_approvals TO sahayak_app;
          END IF;
        END $$;
        """)


def downgrade() -> None:
    op.drop_table("voice_purpose_approvals")
    op.execute("DROP FUNCTION IF EXISTS public.voice_purpose_generation_guard()")
    op.drop_constraint("uq_consents_voice_owner", "consents", type_="unique")
