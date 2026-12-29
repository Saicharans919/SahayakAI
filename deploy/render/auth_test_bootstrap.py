"""Explicit, synthetic authenticated test environment. Never use for real accounts."""
from __future__ import annotations
import asyncio
import hashlib
import json
import hmac
import os
import re
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path
from uuid import UUID

from argon2 import PasswordHasher
from auth_test_g2_source_acl import SOURCE_ANY_PRIVILEGE, SourceAclHold, repair_if_required
from bootstrap import (ACTIVE_REVISIONS, BACKEND, HEAD, RLS, APPEND, SHARED,
                       FIXED, OFF_FLAGS, PROVIDER_CONFIG, connect, generated_secret,
                       make_url, password_literal, safe_origin)

MODE = "authenticated-test-v1"
GENERATION = "g2"
GENERATION_ENV = "RENDER_AUTH_TEST_GENERATION"
LEGACY_DB = "sahayakai_auth_test"
LEGACY_ROLE = "sahayak_auth_test_app"
DB = "sahayakai_auth_test_g2"
SOURCE_DB = "sahayakai_staging"
ADMIN = "sahayak_stage_admin"
ROLE = "sahayak_auth_test_g2_app"
MARKER = "sahayak_auth_test_install_g2"
ACCOUNT_IDS = ("0000000001", "0000000002")
FOUNDERS = (UUID("a1000000-0000-4000-8000-000000000001"), UUID("a1000000-0000-4000-8000-000000000002"))
# Writes/egress remain stopped; the auth routes are an explicit, narrow exception.
TEST_FIXED = {**FIXED, "REVOCATION_BARRIER_PATH": "", "RENDER_AUTH_TEST_RECORDS": "true"}
INSERT_TABLES={"auth_sessions","audit_events","venture_cases","venture_case_revisions","venture_written_quotes","orders","order_ledger_events"}
UPDATE_COLS={"auth_sessions":{"revoked_at"},"venture_cases":{"status","case_revision","withdrawn_dependencies_json","updated_at"},"venture_written_quotes":{"status","withdrawn_at","withdrawn_reason","updated_at"},"orders":{"status","record_version","updated_at"}}
PASSWORD_FIELDS = ("RENDER_AUTH_TEST_PASSWORD_A", "RENDER_AUTH_TEST_PASSWORD_B")
BOOT_LOCK = 424818703  # Separate generation; v1 uses 424818702.

LOOKUPS = """
DROP POLICY IF EXISTS auth_test_phone_lookup ON public.founders;
CREATE POLICY auth_test_phone_lookup ON public.founders FOR SELECT TO sahayak_stage_admin
 USING (phone_hash = NULLIF(current_setting('auth_test.lookup_phone', true), '')
        OR id::text = NULLIF(current_setting('auth_test.lookup_id', true), ''));
DROP POLICY IF EXISTS auth_test_session_lookup ON public.auth_sessions;
CREATE POLICY auth_test_session_lookup ON public.auth_sessions FOR SELECT TO sahayak_stage_admin
 USING (session_token_hash = NULLIF(current_setting('auth_test.lookup_token', true), ''));
CREATE OR REPLACE FUNCTION public.auth_lookup_founder_by_phone_hash(p_phone_hash TEXT)
RETURNS TABLE (id UUID, display_name VARCHAR(120), preferred_language VARCHAR(10),
 password_hash TEXT,pin_hash TEXT,pin_failed_attempts INTEGER,pin_locked_until TIMESTAMPTZ,
 practice_mode_enabled BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE prior_phone TEXT := COALESCE(current_setting('auth_test.lookup_phone',true),'');
        prior_id TEXT := COALESCE(current_setting('auth_test.lookup_id',true),'');
BEGIN
 IF p_phone_hash IS NULL OR p_phone_hash !~ '^[a-f0-9]{64}$' THEN RETURN; END IF;
 PERFORM set_config('auth_test.lookup_phone', p_phone_hash, true);
 PERFORM set_config('auth_test.lookup_id','',true);
 RETURN QUERY SELECT f.id,f.display_name,f.preferred_language,f.password_hash,f.pin_hash,
   f.pin_failed_attempts,f.pin_locked_until,f.practice_mode_enabled
   FROM public.founders f WHERE f.phone_hash=p_phone_hash LIMIT 1;
 PERFORM set_config('auth_test.lookup_phone',prior_phone,true);
 PERFORM set_config('auth_test.lookup_id',prior_id,true);
END $$;
CREATE OR REPLACE FUNCTION public.auth_lookup_session_by_token_hash(p_token_hash TEXT)
RETURNS TABLE (session_id UUID, founder_id UUID, csrf_token_hash VARCHAR(64),session_epoch INTEGER,
 expires_at TIMESTAMPTZ,revoked_at TIMESTAMPTZ,founder_epoch INTEGER,founder_erased_at TIMESTAMPTZ)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE scoped_id UUID;
        prior_token TEXT := COALESCE(current_setting('auth_test.lookup_token',true),'');
        prior_id TEXT := COALESCE(current_setting('auth_test.lookup_id',true),'');
        prior_phone TEXT := COALESCE(current_setting('auth_test.lookup_phone',true),'');
BEGIN
 IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN RETURN; END IF;
 PERFORM set_config('auth_test.lookup_token',p_token_hash,true);
 PERFORM set_config('auth_test.lookup_id','',true);
 PERFORM set_config('auth_test.lookup_phone','',true);
 SELECT s.founder_id INTO scoped_id FROM public.auth_sessions s WHERE s.session_token_hash=p_token_hash;
 IF scoped_id IS NOT NULL THEN
 PERFORM set_config('auth_test.lookup_id',scoped_id::text,true);
 RETURN QUERY SELECT s.id,s.founder_id,s.csrf_token_hash,s.permission_epoch,
 s.expires_at,s.revoked_at,f.permission_epoch,f.erased_at
 FROM public.auth_sessions s JOIN public.founders f ON f.id=s.founder_id
 WHERE s.session_token_hash=p_token_hash LIMIT 1;
 END IF;
 PERFORM set_config('auth_test.lookup_token',prior_token,true);
 PERFORM set_config('auth_test.lookup_id',prior_id,true);
 PERFORM set_config('auth_test.lookup_phone',prior_phone,true);
END $$;
REVOKE ALL ON FUNCTION public.auth_lookup_founder_by_phone_hash(TEXT) FROM PUBLIC,sahayak_app;
REVOKE ALL ON FUNCTION public.auth_lookup_session_by_token_hash(TEXT) FROM PUBLIC,sahayak_app;
GRANT EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(TEXT) TO sahayak_auth_test_g2_app;
GRANT EXECUTE ON FUNCTION public.auth_lookup_session_by_token_hash(TEXT) TO sahayak_auth_test_g2_app;
"""


def plan(env):
    if any(k in env for k in (GENERATION_ENV, "RENDER_AUTH_TEST_BOOT", "RENDER_AUTH_TEST_BOOTSTRAPPED")):
        raise RuntimeError("Runtime generation is minted only by isolated boot")
    if env.get("RENDER_AUTH_TEST_MODE") != MODE or env.get("RENDER_STAGING_MODE"):
        raise RuntimeError("Explicit distinct auth-test opt-in required")
    if any(env.get(k, "").lower() != v for k,v in TEST_FIXED.items()):
        raise RuntimeError("Operational safety settings disagree")
    if any(env.get(k) for k in PROVIDER_CONFIG) or any(env.get(k,"false").lower()!="false" for k in OFF_FLAGS):
        raise RuntimeError("External or optional action configuration forbidden")
    if any(env.get(k) for k in ("DATABASE_URL","DATABASE_ADMIN_URL","CORS_ORIGINS","RENDER_STAGING_ADMIN_URL","RENDER_STAGING_APP_PASSWORD")):
        raise RuntimeError("Do not attach other database/environment settings")
    origin=safe_origin(env)
    hosted=env.get("RENDER")=="true"
    if hosted and env.get("RENDER_LOCAL_DISPOSABLE_SMOKE"):
        raise RuntimeError("Local proof mode forbidden on Render")
    source=make_url(env.get("RENDER_AUTH_TEST_SOURCE_ADMIN_URL",""))
    if (source.drivername not in {"postgres","postgresql","postgresql+asyncpg"}
        or source.database!=SOURCE_DB or source.username!=ADMIN or not source.password
        or source.port not in {None,5432} or set(source.query)-{"sslmode"}
        or (source.query and source.query.get("sslmode")!="require")):
        raise RuntimeError("Expected the managed internal source-instance admin connection")
    if hosted and not re.fullmatch(r"dpg-[a-z0-9-]+",source.host or ""):
        raise RuntimeError("Internal managed database host required")
    if not hosted and source.host!="sahayak-auth-test-proof-db":
        raise RuntimeError("Local proof database alias required")
    # Four separate generated secrets. Password limit is the real API maximum.
    pw=env.get("RENDER_AUTH_TEST_APP_PASSWORD","")
    jwt=env.get("JWT_SECRET_KEY","")
    passwords=tuple(env.get(k,"") for k in PASSWORD_FIELDS)
    if (not all(generated_secret(s) for s in (pw,jwt,*passwords))
        or any(len(s)>128 for s in passwords)
        or len({pw,jwt,*passwords,source.password})!=5):
        raise RuntimeError("Distinct generated test credentials required")
    origin_url=source.set(drivername="postgresql+asyncpg", query={"ssl":"require" if hosted else "disable"})
    admin=origin_url.set(database=DB)
    # Reuse approved existing dashboard seed values without reusing the v1
    # database password. Generation domain is fixed, not a configurable DB name.
    derived=hmac.digest(pw.encode(),b"sahayak-auth-test-g2-runtime-password","sha256").hex()
    runtime=admin.set(username=ROLE,password=derived)
    return origin_url,admin,runtime,origin,jwt,passwords


async def verify_runtime(admin, runtime):
    role=await admin.fetchrow("""SELECT oid,rolcanlogin,rolsuper,rolbypassrls,rolcreatedb,
      rolcreaterole,rolinherit,rolreplication FROM pg_roles WHERE rolname=$1""",ROLE)
    if (not role or not role["rolcanlogin"] or any(role[k] for k in
        ("rolsuper","rolbypassrls","rolcreatedb","rolcreaterole","rolinherit","rolreplication"))
        or await admin.fetchval("SELECT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=$1)",role["oid"])):
        raise RuntimeError("Test runtime privilege violation")
    if await admin.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n
         ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner=$1)
         OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
         WHERE n.nspname='public' AND p.proowner=$1)
         OR EXISTS(SELECT 1 FROM pg_database WHERE datname=current_database() AND datdba=$1)""",role["oid"]):
        raise RuntimeError("Test runtime owns protected data")
    if (await admin.fetchval("SELECT has_schema_privilege($1,'public','CREATE')",ROLE)
        or await admin.fetchval("SELECT has_database_privilege($1,current_database(),'CREATE')",ROLE)
        or await admin.fetchval("SELECT has_database_privilege('sahayak_app',current_database(),'CONNECT')")
        or await admin.fetchval("SELECT has_database_privilege($1,current_database(),'CONNECT')",LEGACY_ROLE)
        or await admin.fetchval("SELECT has_database_privilege($1,$2,'CONNECT')",ROLE,LEGACY_DB)):
        raise RuntimeError("Cross-role or creation privilege")
    heads={r["version_num"] for r in await admin.fetch("SELECT version_num FROM public.alembic_version")}
    if heads!={HEAD}: raise RuntimeError("Unexpected migration head")
    forced={r["relname"] for r in await admin.fetch("""SELECT relname FROM pg_class JOIN pg_namespace
      ON relnamespace=pg_namespace.oid WHERE nspname='public' AND relrowsecurity AND relforcerowsecurity
      AND EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=pg_class.oid)""")}
    if not RLS <= forced: raise RuntimeError("Forced RLS missing")
    for fn in ("auth_lookup_founder_by_phone_hash","auth_lookup_session_by_token_hash"):
        row=await admin.fetchrow("""SELECT p.prosecdef,r.rolname,p.proconfig
            FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='public' AND p.proname=$1""",fn)
        if not row or not row["prosecdef"] or row["rolname"]!=ADMIN or "search_path=pg_catalog, public" not in row["proconfig"]:
            raise RuntimeError("Lookup authority mismatch")
    for table in RLS:
        for op in ("INSERT","UPDATE","DELETE","TRUNCATE"):
            allowed=(table in INSERT_TABLES and op=="INSERT")
            if bool(await admin.fetchval("SELECT has_table_privilege($1,$2,$3)",ROLE,"public."+table,op)) != allowed:
                raise RuntimeError("Unexpected test table write grant")
    for table in RLS:
        columns=await admin.fetch("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1",table)
        for row in columns:
            col=row["column_name"]
            actual=bool(await admin.fetchval("SELECT has_column_privilege($1,$2,$3,'UPDATE')",ROLE,"public."+table,col))
            if actual!=(col in UPDATE_COLS.get(table,set())):raise RuntimeError("Unexpected test column update privilege")
    conn=await connect(runtime)
    try:
        if not await conn.fetchval("SELECT current_user=$1 AND current_database()=$2",ROLE,DB):
            raise RuntimeError("Runtime identity mismatch")
        if await conn.fetchval("SELECT count(*) FROM public.founders")!=0:
            raise RuntimeError("Unscoped founder read")
    finally: await conn.close()


async def prepare(source, admin, runtime, boot, key, passwords):
    # Source catalog metadata and one narrowly guarded PUBLIC lookup ACL repair.
    # No source rows, other permissions or original runtime credentials change.
    anchor=await connect(source)
    try:
        if not await anchor.fetchval("SELECT current_user=$1 AND current_database()=$2 AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999",ADMIN,SOURCE_DB):
            raise RuntimeError("Wrong source instance")
        # Prove this is the same existing synthetic cluster, and refuse an
        # unknown anchor. No connection, DDL, ACL or data read in v1.
        if not await anchor.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)
            AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$2 AND rolcanlogin
            AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication)
            AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid))""",LEGACY_DB,LEGACY_ROLE):
            raise RuntimeError("Existing isolated v1 lineage/role required")
        if not await anchor.fetchval("""SELECT rolcreatedb AND rolcreaterole FROM pg_roles
            WHERE rolname=current_user"""):
            raise RuntimeError("Managed administrator cannot create isolated generation")
        await anchor.execute("SELECT pg_advisory_lock($1::bigint)",BOOT_LOCK)
        repaired = await repair_if_required(anchor, lambda: connect(admin))
        print("AUTH_G2_STARTUP source_acl=" + ("corrected" if repaired else "unchanged"), flush=True)
        created=not await anchor.fetchval("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)",DB)
        if repaired and created:
            raise SourceAclHold("partial_generation")
        if created:
            if await anchor.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)",ROLE):
                raise RuntimeError("Test role name already occupied")
            # The local disposable PG harness installs extensions in its fresh
            # template1; hosted boot always uses the clean managed template0.
            template="template1" if os.environ.get("RENDER_LOCAL_DISPOSABLE_SMOKE")=="true" else "template0"
            # No interval with PUBLIC CONNECT before the generation ACL is set.
            await anchor.execute("CREATE DATABASE sahayakai_auth_test_g2 TEMPLATE "+template+" ALLOW_CONNECTIONS false")
            await anchor.execute("REVOKE CONNECT ON DATABASE sahayakai_auth_test_g2 FROM PUBLIC,sahayak_app,sahayak_auth_test_app")
            await anchor.execute("ALTER DATABASE sahayakai_auth_test_g2 ALLOW_CONNECTIONS true")
        conn=await connect(admin)
        try:
            if not await conn.fetchval("SELECT current_user=$1 AND current_database()=$2",ADMIN,DB):
                raise RuntimeError("Wrong test database")
            if await conn.fetchval("SELECT to_regclass('public.sahayak_auth_test_install') IS NOT NULL"):
                raise RuntimeError("Unexpected legacy marker in generation database")
            marker=await conn.fetchval("SELECT to_regclass('public.sahayak_auth_test_install_g2') IS NOT NULL")
            if not marker:
                if not created or await conn.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n
                  ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f'))"""):
                    raise RuntimeError("Refusing existing unknown logical database")
                await conn.execute("""CREATE TABLE public.sahayak_auth_test_install_g2
                    (mode text PRIMARY KEY CHECK(mode='authenticated-test-v1'),
                     generation text NOT NULL CHECK(generation='g2'),boot text NOT NULL);
                    INSERT INTO public.sahayak_auth_test_install_g2 VALUES ('authenticated-test-v1','g2','held');
                    REVOKE ALL ON public.sahayak_auth_test_install_g2 FROM PUBLIC,sahayak_app,sahayak_auth_test_app;""")
            if [(r["mode"],r["generation"]) for r in await conn.fetch(
                "SELECT mode,generation FROM public.sahayak_auth_test_install_g2")]!=[(MODE,GENERATION)]:
                raise RuntimeError("Test lineage not recognized")
            if await conn.fetchval("SELECT to_regclass('public.alembic_version') IS NOT NULL"):
                heads=[r["version_num"] for r in await conn.fetch("SELECT version_num FROM public.alembic_version")]
                if len(heads)!=1 or heads[0] not in ACTIVE_REVISIONS: raise RuntimeError("Unknown migration lineage")
            # Hold only a previous g2 boot; the v1 generation is untouched.
            await conn.execute("UPDATE public.sahayak_auth_test_install_g2 SET boot='held'")
            literal=await password_literal(conn,runtime.password)
            if not await conn.fetchval("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)",ROLE):
                await conn.execute("CREATE ROLE sahayak_auth_test_g2_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD "+literal)
            else:
                # Do not reset an unexpected elevated or externally-owned role.
                if not await conn.fetchval("""SELECT rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication)
                   AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid)
                   FROM pg_roles WHERE rolname=$1""",ROLE): raise RuntimeError("Unexpected existing test role")
                await conn.execute("ALTER ROLE sahayak_auth_test_g2_app PASSWORD "+literal)
            await conn.execute("""REVOKE CREATE ON SCHEMA public FROM PUBLIC;
              REVOKE CONNECT ON DATABASE sahayakai_auth_test_g2 FROM PUBLIC,sahayak_app,sahayak_auth_test_app;
              GRANT CONNECT ON DATABASE sahayakai_auth_test_g2 TO sahayak_auth_test_g2_app;
              GRANT USAGE ON SCHEMA public TO sahayak_auth_test_g2_app;""")
            # Check both generation directions before migration or seed.
            if (await conn.fetchval("SELECT has_database_privilege($1,$2,'CONNECT')",ROLE,LEGACY_DB)
                or await conn.fetchval("SELECT has_database_privilege($1,current_database(),'CONNECT')",LEGACY_ROLE)):
                raise RuntimeError("Cross-generation database connection refused")
            # Original fictional source may retain PUBLIC CONNECT. Independent
            # post-boot check: no sensitive table/lookup privileges from g2.
            # No source rows are read.
            if await anchor.fetchval(SOURCE_ANY_PRIVILEGE, ROLE):
                raise RuntimeError("Unexpected source database data privilege")
            print("AUTH_G2_STARTUP stage=migration_upgrade", flush=True)
            child_env=dict(os.environ)
            child_env.update(DATABASE_ADMIN_URL=admin.render_as_string(hide_password=False),
                             DATABASE_URL=runtime.render_as_string(hide_password=False))
            p=await asyncio.create_subprocess_exec(sys.executable,"-m","alembic","upgrade",HEAD,cwd=BACKEND,
                env=child_env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            try: rc=await asyncio.wait_for(p.wait(),240)
            except TimeoutError:
                p.kill(); await p.wait(); raise RuntimeError("Migration timed out") from None
            if rc: raise RuntimeError("Active migration upgrade failed")
            print("AUTH_G2_STARTUP stage=seed_and_grants", flush=True)
            async with conn.transaction():
                await conn.execute("""REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sahayak_app,sahayak_auth_test_app,sahayak_auth_test_g2_app;
                    REVOKE ALL ON SCHEMA public FROM sahayak_app;
                    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM sahayak_app;
                    GRANT USAGE ON SCHEMA public TO sahayak_auth_test_g2_app;""")
                for table in sorted(RLS):
                    await conn.execute(f"GRANT SELECT ON public.{table} TO sahayak_auth_test_g2_app")
                await conn.execute("GRANT SELECT ON public.sahayak_auth_test_install_g2 TO sahayak_auth_test_g2_app")
                for table in sorted(INSERT_TABLES): await conn.execute(f"GRANT INSERT ON public.{table} TO sahayak_auth_test_g2_app")
                for table,cols in UPDATE_COLS.items(): await conn.execute(f"GRANT UPDATE({','.join(sorted(cols))}) ON public.{table} TO sahayak_auth_test_g2_app")
                await conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_test_owner_case_label ON public.venture_cases(founder_id,label)")
                await conn.execute(LOOKUPS)
                hasher=PasswordHasher()
                for i,(fid,phone,pw) in enumerate(zip(FOUNDERS,ACCOUNT_IDS,passwords)):
                    await conn.execute("SELECT set_config('app.current_founder_id',$1,true)",str(fid))
                    digest=hmac.new(key.encode(),phone.encode(),hashlib.sha256).hexdigest()
                    # No registration, real identity or user-supplied business data.
                    await conn.execute("""INSERT INTO public.founders(id,phone_hash,display_name,preferred_language,password_hash,created_at)
                       VALUES($1,$2,$3,'en',$4,now())
                       ON CONFLICT (id) DO UPDATE SET phone_hash=EXCLUDED.phone_hash,password_hash=EXCLUDED.password_hash
                       WHERE founders.display_name=EXCLUDED.display_name AND founders.erased_at IS NULL""",
                       fid,digest,"Test Owner "+("A" if i==0 else "B"),hasher.hash(pw))
                    if not await conn.fetchval("SELECT EXISTS(SELECT 1 FROM public.founders WHERE id=$1 AND phone_hash=$2)",fid,digest):
                        raise RuntimeError("Synthetic account seed mismatch")
                    # Fixed, labelled synthetic records prove real cross-owner RLS,
                    # not current market facts or an invented approval.
                    vid=UUID("a2000000-0000-4000-8000-"+str(i+1).zfill(12))
                    cid=UUID("a3000000-0000-4000-8000-"+str(i+1).zfill(12))
                    rid=UUID("a4000000-0000-4000-8000-"+str(i+1).zfill(12))
                    label="Test A retail exercise" if i==0 else "Test B repair exercise"
                    await conn.execute("SELECT set_config('app.current_venture_id',$1,true)",str(vid))
                    exists=await conn.fetchval("SELECT EXISTS(SELECT 1 FROM public.venture_cases WHERE founder_id=$1 AND venture_id=$2)",fid,vid)
                    if not exists:
                        snapshot={"label":label,"entry_mode":"challenge_idea","business_category":"custom","status":"active","case_revision":1,
                                  "work_place":None,"sell_place":None,"channel":None,"confirmed_fact_keys":[],"withdrawn_count":0}
                        await conn.execute("""INSERT INTO public.venture_cases(id,founder_id,venture_id,label,authored_text,created_at,updated_at)
                              VALUES($1,$2,$3,$4,'Synthetic test case. No verified demand, costs or terms.',now(),now())""",cid,fid,vid,label)
                        await conn.execute("""INSERT INTO public.venture_case_revisions(id,founder_id,venture_id,case_revision,event_kind,changed_fields_json,snapshot_json,created_at)
                           VALUES($1,$2,$3,1,'created',$4::jsonb,$5::jsonb,now())""",rid,fid,vid,json.dumps(sorted(snapshot)),json.dumps(snapshot))
                    elif not await conn.fetchval("SELECT EXISTS(SELECT 1 FROM public.venture_cases WHERE founder_id=$1 AND venture_id=$2 AND label=$3)",fid,vid,label):
                        raise RuntimeError("Unexpected existing synthetic case")
                    await conn.execute("SELECT set_config('app.current_venture_id','',true)")
                    order=UUID("a5000000-0000-4000-8000-"+str(i+1).zfill(12))
                    stock=UUID("a6000000-0000-4000-8000-"+str(i+1).zfill(12))
                    # Actual owner rows, no received money and no fake receipt.
                    # These initially seeded records are never overwritten on restart.
                    await conn.execute("""INSERT INTO public.orders(id,founder_id,customer_label,items_json,total_amount,advance_paid,amount_paid,udhaar_due,business_category,unit_label,status,scheduled_for,created_at,updated_at)
                         VALUES($1,$2,$3,$4::jsonb,3000,0,0,0,'retail_vending','pack','confirmed',CURRENT_DATE,now(),now())
                         ON CONFLICT(id) DO NOTHING""",order,fid,"Test Customer "+("A" if i==0 else "B"),json.dumps([{"name":"Test pack","qty":30,"unit":"pack"}]))
                    await conn.execute("""INSERT INTO public.inventory_stock(id,founder_id,ingredient_name,unit,stock_on_hand,per_meal_qty,unit_cost,created_at,updated_at)
                          VALUES($1,$2,'Test pack material','pack',$3,1,80,now(),now()) ON CONFLICT(id) DO NOTHING""",stock,fid,24 if i==0 else 12)
                await conn.execute("SELECT set_config('app.current_founder_id','',true)")
                await conn.execute("UPDATE public.sahayak_auth_test_install_g2 SET boot=$1",boot)
            print("AUTH_G2_STARTUP stage=runtime_verify", flush=True)
            await verify_runtime(conn,runtime)
        finally: await conn.close()
    finally: await anchor.close()


def main():
    source,admin,runtime,origin,base,passwords=plan(dict(os.environ))
    boot=secrets.token_hex(32)
    # Free test storage is not a durable revocation service: invalidate every
    # previous opaque token AND JWT on each boot. No real accounts/restore.
    key=hmac.digest(base.encode(),("auth-test-g2-boot:"+boot).encode(),"sha256").hex()
    temp=Path(tempfile.mkdtemp(prefix="sahayak-auth-test-g2-"))
    barrier=temp/"barrier.jsonl"
    barrier.touch(mode=0o600,exist_ok=False)
    asyncio.run(prepare(source,admin,runtime,boot,key,passwords))
    for name in ("RENDER_AUTH_TEST_SOURCE_ADMIN_URL","RENDER_AUTH_TEST_APP_PASSWORD",*PASSWORD_FIELDS):
        os.environ.pop(name,None)
    os.environ.update(DATABASE_URL=runtime.render_as_string(hide_password=False),DATABASE_ADMIN_URL="",
        CORS_ORIGINS=origin,JWT_SECRET_KEY=key,REVOCATION_BARRIER_PATH=str(barrier),
        RENDER_AUTH_TEST_BOOT=boot,RENDER_AUTH_TEST_BOOTSTRAPPED=MODE,RENDER_AUTH_TEST_GENERATION=GENERATION)
    port=int(os.environ.get("PORT","10000"))
    if not 1<=port<=65535: raise RuntimeError("Invalid port")
    print("Isolated authenticated test g2 database and boot boundary verified. Fresh synthetic workspace; prior generation preserved. Only approved synthetic record routes; no real accounts or external actions.",flush=True)
    os.execv(sys.executable,[sys.executable,"-m","uvicorn","auth_test:app","--host","0.0.0.0","--port",str(port),"--workers","1","--no-access-log"])


if __name__=="__main__":
    try: main()
    except SourceAclHold as exc:
        print("AUTH_G2_STARTUP held=" + exc.code, file=sys.stderr, flush=True)
        sys.exit(1)
    except Exception as exc:
        print("Authenticated test startup blocked: "+type(exc).__name__,file=sys.stderr,flush=True)
        sys.exit(1)
