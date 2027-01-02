-- Operator-only, AFTER migrations on a new separate PG16 database.
-- No credentials are in this file. Run with psql as the exact new DB owner.
-- Required psql variables: phone_hash and password_hash generated OFFLINE
-- for the fixed fictional account; explicit consent_attested='yes' only
-- following actual operator adult/synthetic provider consent. Never run on g2.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
 IF current_database() <> 'sahayakai_ai_judge_v1'
 OR current_setting('server_version_num')::int NOT BETWEEN 160000 AND 169999
 OR NOT EXISTS(SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
     WHERE d.datname=current_database() AND r.rolname=current_user)
 OR to_regclass('public.sahayak_ai_judge_install') IS NOT NULL
 THEN RAISE EXCEPTION 'Wrong or previously installed judge database'; END IF;
 IF (SELECT count(*) FROM public.alembic_version) <> 1
 OR (SELECT version_num FROM public.alembic_version) <> '0006_written_quotes_and_barriers'
 THEN RAISE EXCEPTION 'Wrong schema lineage'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='sahayak_ai_judge_app' AND r.rolcanlogin
     AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication)
     AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid))
 THEN RAISE EXCEPTION 'Unsafe or missing runtime role'; END IF;
END $$;
-- Actual table emptiness under a temporary owner-only RLS witness. No
-- imported real founder or test records. Dedicated fresh instance required.
DO $$
DECLARE row record; rows_present boolean;
BEGIN
 FOR row IN SELECT c.relname,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind='r' AND c.relname NOT IN ('alembic_version','spatial_ref_sys')
 LOOP
   IF row.relrowsecurity THEN
      EXECUTE format('CREATE POLICY judge_empty_check ON public.%I FOR SELECT TO %I USING (true)',row.relname,current_user);
   END IF;
   EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I)',row.relname) INTO rows_present;
   IF row.relrowsecurity THEN
      EXECUTE format('DROP POLICY judge_empty_check ON public.%I',row.relname);
   END IF;
   IF rows_present THEN RAISE EXCEPTION 'Judge database must have no imported rows'; END IF;
 END LOOP;
END $$;
SELECT set_config('judge.setup_phone_hash', :'phone_hash', true) AS ignored_phone \gset
SELECT set_config('judge.setup_password_hash', :'password_hash', true) AS ignored_password \gset
SELECT set_config('judge.setup_consent', :'consent_attested', true);
DO $$
BEGIN
 IF current_setting('judge.setup_phone_hash') !~ '^[a-f0-9]{64}$'
 OR current_setting('judge.setup_password_hash') NOT LIKE '$argon2id$%'
 OR current_setting('judge.setup_consent') <> 'yes'
 THEN RAISE EXCEPTION 'Operator identity material or consent held'; END IF;
END $$;
REVOKE CONNECT, TEMPORARY ON DATABASE sahayakai_ai_judge_v1 FROM PUBLIC;
REVOKE CREATE, TEMPORARY ON DATABASE sahayakai_ai_judge_v1 FROM sahayak_ai_judge_app;
GRANT CONNECT ON DATABASE sahayakai_ai_judge_v1 TO sahayak_ai_judge_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC,sahayak_ai_judge_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC,sahayak_ai_judge_app;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC,sahayak_ai_judge_app;
GRANT USAGE ON SCHEMA public TO sahayak_ai_judge_app;
GRANT SELECT ON public.alembic_version, public.founders, public.auth_sessions,
 public.audit_events, public.consents, public.founder_context, public.transactions TO sahayak_ai_judge_app;
GRANT INSERT ON public.auth_sessions, public.audit_events TO sahayak_ai_judge_app;
GRANT UPDATE(revoked_at) ON public.auth_sessions TO sahayak_ai_judge_app;
-- SECURITY DEFINER lookup functions must be bound to the fixed fictional owner
-- even when the migration owner lacks BYPASSRLS. No wildcard lookup.
DO $$
BEGIN
 EXECUTE format('CREATE POLICY judge_owner_lookup ON public.founders FOR SELECT TO %I
   USING (id = %L::uuid)', current_user,'a1000000-0000-4000-8000-000000000001');
 EXECUTE format('CREATE POLICY judge_session_lookup ON public.auth_sessions FOR SELECT TO %I
   USING (founder_id = %L::uuid)', current_user,'a1000000-0000-4000-8000-000000000001');
END $$;
CREATE OR REPLACE FUNCTION public.auth_lookup_founder_by_phone_hash(p_phone_hash TEXT)
RETURNS TABLE (id UUID, display_name VARCHAR(120), preferred_language VARCHAR(10),
 password_hash TEXT,pin_hash TEXT,pin_failed_attempts INTEGER,pin_locked_until TIMESTAMPTZ,
 practice_mode_enabled BOOLEAN)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT f.id,f.display_name,f.preferred_language,f.password_hash,f.pin_hash,
    f.pin_failed_attempts,f.pin_locked_until,f.practice_mode_enabled
  FROM public.founders f WHERE f.id='a1000000-0000-4000-8000-000000000001'
    AND p_phone_hash ~ '^[a-f0-9]{64}$' AND f.phone_hash=p_phone_hash LIMIT 1;
$$;
CREATE OR REPLACE FUNCTION public.auth_lookup_session_by_token_hash(p_token_hash TEXT)
RETURNS TABLE (session_id UUID, founder_id UUID, csrf_token_hash VARCHAR(64),session_epoch INTEGER,
 expires_at TIMESTAMPTZ,revoked_at TIMESTAMPTZ,founder_epoch INTEGER,founder_erased_at TIMESTAMPTZ)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
 SELECT s.id,s.founder_id,s.csrf_token_hash,s.permission_epoch,s.expires_at,
   s.revoked_at,f.permission_epoch,f.erased_at
 FROM public.auth_sessions s JOIN public.founders f ON f.id=s.founder_id
 WHERE s.founder_id='a1000000-0000-4000-8000-000000000001'
   AND p_token_hash ~ '^[a-f0-9]{64}$' AND s.session_token_hash=p_token_hash LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.auth_lookup_founder_by_phone_hash(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auth_lookup_session_by_token_hash(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(TEXT) TO sahayak_ai_judge_app;
GRANT EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(TEXT) TO sahayak_ai_judge_app;
SELECT set_config('app.current_founder_id','a1000000-0000-4000-8000-000000000001',true);
INSERT INTO public.founders(id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,
 practice_mode_enabled,pin_failed_attempts,inactivity_timeout_sec,created_at)
 VALUES ('a1000000-0000-4000-8000-000000000001',current_setting('judge.setup_phone_hash'),
 'Invited fictional judge','hi',current_setting('judge.setup_password_hash'),1,false,0,300,now());
INSERT INTO public.consents(id,founder_id,purpose,policy_version,status,granted_at,created_at)
 VALUES (gen_random_uuid(),'a1000000-0000-4000-8000-000000000001','adult_audience_attested','v1','granted',now(),now()),
 (gen_random_uuid(),'a1000000-0000-4000-8000-000000000001','founder_planner_egress','v1','granted',now(),now());
CREATE TABLE public.sahayak_ai_judge_install(
 mode text PRIMARY KEY CHECK(mode='isolated-synthetic-judge-v1'), owner_id uuid NOT NULL
 CHECK(owner_id='a1000000-0000-4000-8000-000000000001'));
INSERT INTO public.sahayak_ai_judge_install VALUES('isolated-synthetic-judge-v1','a1000000-0000-4000-8000-000000000001');
REVOKE ALL ON public.sahayak_ai_judge_install FROM PUBLIC;
GRANT SELECT ON public.sahayak_ai_judge_install TO sahayak_ai_judge_app;
COMMIT;
