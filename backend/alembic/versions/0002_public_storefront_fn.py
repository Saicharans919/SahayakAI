"""Add narrow SECURITY DEFINER function for public mobile menu storefront (preserves RLS A15).

Revision ID: 0002_public_storefront_fn
Revises: 0001_initial_schema_and_rls
Create Date: 2026-04-16 00:00:00+00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_public_storefront_fn"
down_revision: str | None = "0001_initial_schema_and_rls"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION public_lookup_storefront_menu(p_slug TEXT)
        RETURNS TABLE (
            storefront_slug VARCHAR(80),
            display_name VARCHAR(120),
            menu_payload JSONB
        )
        LANGUAGE sql
        SECURITY DEFINER
        SET search_path = public
        AS $$
            SELECT
                f.storefront_slug,
                f.display_name,
                fc.fact_value AS menu_payload
            FROM public.founders f
            JOIN public.founder_context fc
              ON fc.founder_id = f.id
             AND fc.fact_key = 'public_storefront_menu'
             AND fc.status = 'confirmed'
             AND fc.superseded_by IS NULL
            WHERE f.storefront_slug = p_slug
            ORDER BY fc.version DESC
            LIMIT 1;
        $$;
        """
    )
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN
                GRANT EXECUTE ON FUNCTION public_lookup_storefront_menu(TEXT) TO sahayak_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS public_lookup_storefront_menu(TEXT)")
