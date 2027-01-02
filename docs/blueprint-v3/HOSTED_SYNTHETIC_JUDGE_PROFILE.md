# Separate hosted synthetic judge API — deployment HOLD
This is an implementation candidate for a bounded, invited **fictional** Hindi
founder demonstration, not a general live-AI product. Existing Render g2 stays
unchanged (non-AI). No provisioning, charges, keys, genuine provider calls,
real founder records, or hosted tests have occurred.

## Boundaries and actual code
- A new ASGI factory `app.judge_service:create_judge_app` mounts only the canonical
  planner contract (status, open/read/close lease, turn, case), selected readonly
  account hydration and fixed synthetic account login/logout. No general app
  router, registration, consent mutation, model arena, data/finance/ops writes,
  voice, review-save, or provider proxies.
- Separate HTTPS origin `https://sahayakai-ai-judge.onrender.com`; exact database
  `sahayakai_ai_judge_v1` and non-elevated role `sahayak_ai_judge_app` on a fresh
  separate PG16 instance; not auth-test/staging logical databases. Actual runtime
  identity, install marker, forced RLS, absence of business mutation grants,
  and persistent revocation barrier verified in startup. Do not clone g2 data.
- Global planner flags remain off, normal app staging/dev guards unchanged.
  Canonical service accepts a server-only exact hosted invitation to create a
  private synthetic lease; no request field/header can set that invitation.
  Real data remains blocked by full-corpus/context and canonical action checks.
- One fixed Hindi `kirana_hi_hinglish` scenario, one durable invitation per
  database, maximum three attempts, pinned Gemini model, 15-minute maximum
  expiry, fixed corpus and max input bytes, one provider request per consumed
  slot, canonical maxOutputTokens=4096, strict response model/STOP/usage checks.
  No automatic retries, repair, fallback or voice. A dispatched hold closes
  further attempts in the process; crash/restart cannot reclaim the durable
  invitation. Stop and logout do not queue behind an in-flight model.
- `JUDGE_GEMINI_API_KEY` is a gateway-only server secret. It is not the ordinary
  GEMINI_API_KEY, not a build argument, not embedded in assets or returned.
  Separate HTTP client disallows redirects and environment proxies.
- Three requests are an application-side cap, **not** a guaranteed monetary cap
  from the provider. Confirm a dedicated project API quota/spend limit before
  activation; do not rely on successful responses to count billed failures.
- The host serves the API only; the distinct same-origin reviewed React adapter
  must be included in a later reviewed frontend build. No real hosted judge
  UI, local cash linkage, native audio/voice or public founder suitability claim.

## Private provisioning (operator-only, not run)
1. First create a truly new independent PG16 database instance; assign the exact
   new database name. Create the exact runtime LOGIN role with no superuser,
   inherit, create-role/create-db, replication, or bypass-RLS; no memberships.
   No other app should connect. No admin credential is deployed in Render.
2. With a dedicated DB owner role on this new instance ONLY, migrate using
   exact repository backend Alembic head `0006_written_quotes_and_barriers`.
   Review the companion `deploy/render/prepare-ai-judge.sql` and execute in
   the isolated database via private psql. It installs a marker, narrows ACLs,
   and installs fixed-owner lookup functions and their RLS policies. The
   script refuses a database other than the exact new target or already
   installed marker. The operator generates the **independent** JWT secret and
   test account password offline; compute phone HMAC and Argon2 password hash,
   then use its three private psql variables phone_hash, password_hash, and consent_attested=yes
   (after actual adult/egress attestation) in a private operator session. Do
   not pass plaintext passwords or the JWT key in SQL/CLI logs. The SQL only
   consumes hashes and seeds the single fixed fictional owner and two separate
   consent rows. The phone HMAC is HMAC-SHA256(independent JWT secret, 0000000001)
   in lowercase hex; the password hash is Argon2id via the backend hash_secret
   function. Provide the JWT secret itself only through the deployment secret settings. Do not copy
   authentication, test-account passwords, consent rows, real data, or source
   credentials from g2. Never grant business writes.
3. Provision a separate persistent volume. On the first held deployment only,
   set JUDGE_INITIALIZE_BARRIER=true with JUDGE_ACTUAL_ENABLED=false, global
   EMERGENCY_STOP_EGRESS=true, and no JUDGE_GEMINI_API_KEY. Startup verifies
   actual DB/role/marker/owner and zero auth/audit history before exclusive
   0600 creation (never truncate or follow a symlink). Verify held readiness,
   disable the initialization flag, redeploy held, and only then consider
   activation. A missing/corrupt file after any history is HOLD, never recreate.
   A persistent disk requires an appropriate hosting plan; verify availability
   and actual cost at approval. The sample blueprint is preparation only,
   not permission to commission paid infrastructure.
4. Apply reviewed `render-ai-judge.yaml` with global stops held and no key.
   Use exactly the runtime postgresql+asyncpg DSN with ssl=require and independent JWT secret via the secret
   settings; ensure actual origin exactly matches. No automatic deployment.
   /ready must return held. Independent security review and actual fresh PG16
   login/authority/role/negative route checks required before live activation.
5. Only after approval for one short private synthetic demonstration, securely
   inject the gateway-only key, set expiry to an absolute UTC instant within
   900 seconds of startup, set JUDGE_ACTUAL_ENABLED=true, and set
   EMERGENCY_STOP_EGRESS=false **in this service only**. Never enable generic
   flags. Confirm fixed Hindi synthetic entry and authorized adult before
   opening the lease. Operator may stop by closing lease/logging out or restoring
   global egress stop; retire credentials after the event. No retry if held.
6. Capture verified model ID, usage, STOP, revision, no-spend task and provisional
   roadmap from the canonical response. Do not call it live unless actual
   provider attestation is present. Mark any test/mock and separate local cash
   accurately. Do not submit private account details, raw logs, or credentials.

## Future product integration
Keep this proof entrypoint separate from the eventual actual founder service. When C1 provides
reviewed broad conversational endpoints, re-evaluate owner-scoped intake, consent, retention,
real-case identity/update/revision, explicit save, setup-to-operate continuity and least-privilege
operations writes. A new route is not admitted by this judge runtime or by copying its fixture
identity. No extension of arbitrary real-data egress or business mutations is authorized here.
