# Operator checklist: isolated hosted judge (proof only)

**Do not create infrastructure, add payment details, inject credentials or
activate a model until the owner approves the exact candidate and deployment
plan.** The existing sahayakai-auth-test g2 is not the judge service. This
profile is API-only; it is not the general product or an authenticated
end-to-end founder management demo. It demonstrates one invited Hindi synthetic
planner event, without real business writes or voice.

## 1. Review and provision the distinct authority

- Require the final exact SHA of the code, successful dedicated real PG16/TLS
  workflow (one passed, zero skipped), and independent security review.
  Verify current availability, actual charges, and persistent volume support
  for the chosen Render region/plan at approval time. The example blueprint
  uses a new starter service and 1 GB persistent disk, not free g2 hosting.
- Create a new, separate PG16/pgvector instance and database
  **sahayakai_ai_judge_v1**. Do not clone, restore, connect to, or provision
  from any existing SahayakAI database. Its independent administrator must be
  database owner. In the private database admin terminal, create the runtime
  role (do not put a password literal in a command or source):

      CREATE ROLE sahayak_ai_judge_app LOGIN NOINHERIT
        NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      \password sahayak_ai_judge_app

  Use a new generated password and an independent JWT secret; keep both in
  the private secret manager. Confirm the actual admin/database identities.
- In a clean isolated checkout of the approved SHA, provide the fresh admin DSN
  via temporary hidden-input environment handoff only (no .env, no chat, no
  command-line credential). Supply the exact runtime DSN separately. Both
  PostgreSQL URLs must use TLS. Run from backend:

      uv sync --locked --no-dev
      uv run --no-sync alembic upgrade head

  Verify migration head 0006_written_quotes_and_barriers. Remove admin DSN
  from the shell afterwards; never supply it to the deployed service.
- For one explicitly authorized adult using fictional-only inputs, compute
  HMAC-SHA256 of fixed fictional login 0000000001 with the independent JWT
  secret, and Argon2id hash of the generated fictional login password.
  Both secrets entered through hidden private prompts (use Python getpass and
  argon2 PasswordHasher; output only derived hashes to your private terminal).
  In the same new database admin private psql session, turn history off
  (PSQL_HISTORY=/dev/null on POSIX), set its three variables:

      \set phone_hash '<derived lowercase HMAC>'
      \set password_hash '<derived Argon2id hash>'
      \set consent_attested yes
      \i deploy/render/prepare-ai-judge.sql

  consent_attested=yes means the operator has actually confirmed adult
  audience and grant for this bounded synthetic provider use; never auto-grant
  for a real user. The script enforces new empty data, fixed marker and owner,
  restricted runtime ACLs and fixed lookup functions. Stop if any guard holds.
- Confirm exact non-superuser role, no memberships, no database CREATE/TEMP or
  business mutation privileges, forced RLS and exact install marker. No
  admin key, no real user credentials, no source database admin link in Render.

## 2. First held deployment and durable barrier

Create only the separately approved **sahayakai-ai-judge** Render web service,
origin https://sahayakai-ai-judge.onrender.com, from the approved SHA and
deploy/render/Dockerfile.ai-judge, one worker, automatic deploy disabled.
Use the reviewed values in render-ai-judge.yaml, but first explicitly set:

- JUDGE_PROFILE_MODE=isolated-synthetic-judge-v1
- JUDGE_ACTUAL_ENABLED=false
- JUDGE_INITIALIZE_BARRIER=true
- EMERGENCY_STOP_EGRESS=true; EMERGENCY_STOP_WRITES=true
- REVOCATION_BARRIER_REQUIRED=true and
  REVOCATION_BARRIER_PATH=/var/data/judge/revocations.jsonl
- Mount the approved persistent volume at /var/data/judge, writable by the
  dedicated app user (never make the volume world-writable).
- DATABASE_URL=the exact new runtime postgresql+asyncpg TLS DSN with
  ?ssl=require, set as a secret; DATABASE_ADMIN_URL empty; independent JWT
  secret as a secret. No gateway key and no invitation expiry yet. All generic
  planner, external-provider and override settings remain OFF/mock.

Start held. The app checks actual PG identity/TLS/schema/marker and zero
auth/audit history before O_EXCL 0600 creation. Check /ready reports held
with mode isolated-synthetic-judge-v1. Check there are no business rows, no
provider calls and no login accepted. Disable JUDGE_INITIALIZE_BARRIER
(set false), redeploy still held, then verify /ready remains held with the
same durable file. Do not copy, erase, edit or recreate the barrier on any
later deployment. Missing, unsafe, corrupted or retired history means HOLD.

## 3. Optional one-time model invitation (separate approval)

An exact reviewed same-origin frontend must be delivered and tested first;
the current API-only factory does not serve an unrestricted web app. As an
alternative the separately reviewed loopback React proof can be operator-run
without this hosted service. Keep the existing g2 link truthful/non-AI.

For one genuinely authorized synthetic invited run, confirm the provider
project quota/spend boundary and private synthetic adult grant. In the new
judge service ONLY:

- JUDGE_INITIALIZE_BARRIER=false
- Securely inject JUDGE_GEMINI_API_KEY (not GEMINI_API_KEY).
- Set JUDGE_INVITATION_EXPIRES_AT to an absolute UTC time no more than 900 s
  from process start; when actual activation will miss this window, HOLD.
- JUDGE_ACTUAL_ENABLED=true; EMERGENCY_STOP_EGRESS=false.
- Never enable general planner flags, arbitrary text, voice, signup, records
  or generic data egress. Keep generic writes stopped.

Check /ready active, log in via the fixed fictional account from exact HTTPS
origin with adult audience and real cookie/CSRF, open only kirana_hi_hinglish
(900 s, max 3), use only current canonical allowed actions and the exact
lease/case revision. Record observed model/STOP/input/output/latency and
provisional roadmap. No mocked proof or provider error is actual live success.
Stop on any hold; close the lease and logout; verify durable nonrefundable
reservation counts <=3 and no business writes. Restore global egress stop,
disable actual invitation, remove the gateway key. The event cannot reopen
on restart. Review/redact evidence before sharing.

## 4. C1 broad conversational product integration (future, gated)

Do not expand this fixed fixture authorization to real founder requests.
Review C1's exact incoming endpoint contract & code first: server-owned
conversation and case identity/revision, typed proposals, explicit founder
confirmation, durable case save and setup-to-operation link. Build a new
role/endpoint allowlist for required reads and explicitly allowed real writes,
not broad route inclusion. Validate owner/session/consent and purpose at
pre-dispatch and post-response, fixed schema/usage/latency, model failure,
replay/withdrawal/reload, child/privacy/no-loan boundaries and deterministic
cash/stock/order state. Verify policy evidence separately.

Acceptance is a single coherent journey: idea or skill input -> contextual
questions and compared ideas -> explicit saved venture/setup -> order and
inventory/materials, cash/payment due and next task tied to the SAME owned
case; no invented demand, guaranteed benefits, hidden expenses or model math.
Prove authorized synthetic real-provider journeys and independent actual
authenticated browser/PG record continuity first. Unrestricted real founder
input requires a separately authorized data-processing/retention/consent and
security release; a new provider key alone does not grant those actions.
