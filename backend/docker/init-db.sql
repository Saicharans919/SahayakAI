-- Initialize required PostgreSQL 16 extensions and non-superuser RLS runtime role.
-- Superusers bypass Row-Level Security even with FORCE ROW LEVEL SECURITY,
-- so FastAPI MUST connect using sahayak_app (NOSUPERUSER NOBYPASSRLS).

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN
        CREATE ROLE sahayak_app
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOINHERIT
            NOBYPASSRLS
            PASSWORD 'sahayak_app_dev';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE sahayakai TO sahayak_app;
GRANT USAGE ON SCHEMA public TO sahayak_app;
