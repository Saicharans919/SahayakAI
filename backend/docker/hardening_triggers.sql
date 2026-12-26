-- SahayakAI Defense-in-Depth PostgreSQL Hardening (Idempotent)
-- Staged outside backend/alembic/versions/ so staged-migration head pins (0003_archetypes_and_udhaar)
-- remain untouched until post-merge promotion alongside staged_ventures/0004..0010.
-- Apply via: uv run python scripts/apply_hardening_sql.py

CREATE OR REPLACE FUNCTION public.sahayak_prevent_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    -- Runtime role sahayak_app can NEVER bypass append-only guarantees.
    IF current_user = 'sahayak_app'
       OR COALESCE(current_setting('app.allow_admin_purge', true), '') <> 'on' THEN
        RAISE EXCEPTION 'Append-only invariant violated on table % (operation: %)', TG_TABLE_NAME, TG_OP
            USING ERRCODE = '55000';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;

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

-- Prevent cascading deletes of founder history by runtime role
REVOKE DELETE ON public.founders FROM sahayak_app;

-- Revoke PUBLIC execute on SECURITY DEFINER helper if present
DO $$
BEGIN
    IF to_regprocedure('public.get_public_storefront(text)') IS NOT NULL THEN
        EXECUTE 'REVOKE ALL ON FUNCTION public.get_public_storefront(text) FROM PUBLIC';
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_public_storefront(text) TO sahayak_app';
    END IF;
END
$$;
