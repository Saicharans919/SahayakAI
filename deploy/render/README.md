# SahayakAI — Render free fictional staging

## Status and strict scope

Prepared from committed integrated main `a5662cda27566d3b223bbba2bc15f7b12086b90e` plus independently reviewed Wave 2 `d79919277a139ff060b2546d23facb2a40c2cb69` on a separate `deploy/render-staging` branch. This is a deployment candidate, **not a live deployment**. Review and publish the isolated branch before applying the Blueprint. Do not apply it to an existing app/database or change production branches.

The public artifact opens the actual founder journey and adult workspace with **fictional** details. Choose Telugu, Hindi or English; the learning lane stays separate. Adults can explore the existing Co-founder, My Business, plan, ledger, order ledger, finance and settings screens. The fictional adapter seeds a small sample business and permits local review of example entries, inventory, orders, venture cases, written quotes and bounded calculations. No actual founder login, identity, bank/payment, PIN, export, file upload, media/provider use, external navigation or local-market verification is connected. Unimplemented live operations explicitly remain unavailable; example advice is not evidence.

The actual backend remains behind the same server read-only ingress. The owner display uses a dedicated in-memory demo session, not a real account or browser credential. All API methods route to explicit synthetic handlers (unsupported methods fail closed); any other application fetch is denied. Browser storage and IndexedDB semantics use only ephemeral memory, not device records. Exit/reload discard the fictional state, and child/direct hash cannot restore owner data. Workbox caches the public compiled assets only. All operations are hypothetical; no recorded amount implies money received. Normal builds outside this artifact retain existing behavior.

## Joined fictional decision flow

After choosing a language and the adult audience, choose the guided founder decision or the fictional operating workspace. The guide uses the existing deterministic founder journey. After reviewing a rehearsal receipt and choosing the next action, the explicit transfer control copies only its reviewed plan, assumptions and founder-selected next decision into Venture cases. It never turns a practice handover or payment into a financial entry. Exit/reload clears the fixture.

The Co-founder local examples review editable labelled quantity, time, unit cost, fixed cost and available cash inputs using the same existing reducer. Unknown facts remain unknown; a hypothetical fit is not demand evidence, financing advice or spend approval. Arbitrary text outside this limited input contract receives an honest prompt to use the guided decision. No external model, policy verification, supplier or market provider is called. The demo ledger's order and credit views share one current projection; use the order ledger to choose the actual simulated collection channel rather than enter the same debt receipt twice.

Run node deploy/render/smoke-joined.cjs in addition to the existing two browser suites for contrastive local calculations, the explicit reviewed founder transfer and visible ledger/credit consistency. All tests use temporary fictional state.

## Verify the free-plan constraints before approval

- Render's [free-tier page](https://render.com/docs/free) currently specifies 750 free web-instance hours per workspace per month; idle services stop after 15 minutes and wake on demand. Build and network allowances also apply; check available usage and spending controls before applying. Do not assume an unlimited zero-cost plan.
- One free database is permitted per workspace, fixed at 1 GB; expiration is 30 days from creation. An expired database is inaccessible; the provider describes a 14-day upgrade window before permanent deletion. Free databases have no managed backups or pooling. Free web services have ephemeral local files and no persistent disk.
- [Blueprint fields](https://render.com/docs/blueprint-spec), [Docker runtime](https://render.com/docs/docker), [environment and secrets](https://render.com/docs/configure-environment-variables), [web-service PORT](https://render.com/docs/web-services), [external URL environment](https://render.com/docs/environment-variables), [database connections and TLS](https://render.com/docs/postgresql-creating-connecting), [supported extensions](https://render.com/docs/postgresql-extensions), [health checks](https://render.com/docs/health-checks). These are the official configuration references used.

No durable external revocation barrier means the free tier cannot safely run *real* founder accounts. Required revocation is deliberately left **enabled and unavailable**, not bypassed with an in-memory or ephemeral file. Existing backend `/health` honestly reports degraded and inactive barrier, emergency write/egress stops, mock adapters and cookie-only auth setting. The free preview `/ready` checks the dedicated restricted database credential and signals readiness only for the fictional stage. It is not real-account readiness.

## First-time setup (requires user's approval; not yet performed)

1. Review and commit/push only the `deploy/render-staging` candidate. Ensure repository access is explicitly granted to the Render workspace. Use the isolated branch, not the active main checkout with other contributors' uncommitted changes.
2. Sign in to the intended Render workspace. Check that no existing free PostgreSQL instance or resources use the names in `render.yaml`; never adopt/erase an existing database. If names are occupied, select a new dedicated resource pair and review the two matching Blueprint names, preserving the dedicated database name/user and branch.
3. Choose a new Blueprint from the repository, select the exact deployment branch and `render.yaml`, and inspect the review screen: **one Free Docker Web Service and one Free PostgreSQL 16 instance, both Singapore; no additional services, disks, paid add-ons, previews or auto-deploy**. Database external IP allowlist must be empty. Do not apply a paid plan without approval.
4. Apply only after the user approves. Render creates the private DB connection value and two generated secrets. The Docker image publishes only port `PORT` (normally 10000) on all container interfaces; Render terminates HTTPS. No separate frontend service or managed proxy is needed.
5. Inspect startup log for the safe success message establishing exact active migrations and restricted runtime role. A boot that fails DB credentials, lineage, extension installation, grants, or required RLS/append-only checks does not launch the web service. Never switch runtime to admin credentials, disable FORCE RLS or stamp or skip migrations. If Render's managed account cannot execute a required migration/extension step, keep staging held and resolve it with the database owner under provider-supported permissions. Free services have no pre-deploy shell; migrations occur at bounded, locked startup.
6. Open the resulting `https://<assigned-name>.onrender.com/`: there must be a visible fictional-details notice, the three active languages, neutral audience choice, the actual guided journey and fictional adult workspace. Run the route acceptance matrix below. Keep the preview URL private where practicable, despite the technical public-web access model. Never type real personal or business data. `noindex` is not access control.
7. Check Render dashboard limits and record the database creation/expiry date. In this stage there are no user records to retain. End testing before expiry, or approve compute/database changes and separately review a paid private test deployment. Do not upload data to preserve a free deployment.

## Environment / secret contract (Render dashboard)

`render.yaml` is the configuration contract: do not attach existing service environment groups or import a development .env. No API keys and no local model runtime are needed.

| Variable | Source | Purpose |
| --- | --- | --- |
| RENDER_STAGING_MODE | fixed fictional-read-only-v1 | Mandatory staging gate |
| RENDER_STAGING_ADMIN_URL | generated database connectionString | Private dedicated database owner used only for schema initialization/migration |
| RENDER_STAGING_APP_PASSWORD | Render-generated secret | Distinct restricted role password, not the owner password |
| JWT_SECRET_KEY | independent Render-generated secret | Required strong secret even though auth endpoints are blocked |
| RENDER_EXTERNAL_URL, RENDER_EXTERNAL_HOSTNAME | Render runtime | Exact HTTPS same-origin policy; no URL wildcard |
| PORT | Render runtime | Web listener |
| APP_ENV | staging | Does not enable developer/demo operations |
| ASR_MODEL, TTS_MODEL, LLM_MODEL, VLM_MODEL | mock | No provider keys or model downloads |
| ARENA_ALLOW_HEADER_OVERRIDE, STAGING_DEMO_ENABLED | false | Cannot select external provider or demo login |
| REQUIRE_COOKIE_SESSION_AUTH, REQUIRE_EXPLICIT_AUDIENCE_GATE | true | The integrated owner client supports cookie sessions; public fictional mode never starts or tests an owner session |
| EMERGENCY_STOP_WRITES, EMERGENCY_STOP_EGRESS, REVOCATION_BARRIER_REQUIRED | true | Fail-closed defaults |
| REVOCATION_BARRIER_PATH | empty | Deliberately unavailable; free preview has no durable barrier |
| DATA/finance/venture experimental server flags | absent/false | Optional live paths remain disabled |

Do not add `DATABASE_URL`, `DATABASE_ADMIN_URL`, `CORS_ORIGINS` independently, real provider credentials, legacy provider selectors, local smoke flag or feature enablement. The startup derives only the restricted asyncpg connection string from the managed URL and separate password, normalizes the PostgreSQL driver, requires TLS for Render's private connection, then executes Uvicorn with the admin URL/password absent. The bootstrap computes a salted PostgreSQL SCRAM-SHA-256 verifier locally for CREATE/ALTER ROLE, so plaintext runtime passwords never enter SQL or SQL parameter logs; do not log the verifier either. Generated credentials remain in provider environment configuration (authorized operators can see them); never display them in logs, commit them, copy them into browser bundles or reuse them for real accounts. The default Pydantic admin URL is explicitly disabled at runtime. The image does not declare secret Docker build args or copy .env.

## Database and staging design

- Dedicated database `sahayakai_staging` and migrator `sahayak_stage_admin` (managed role, not assumed superuser), runtime `sahayak_app` created before Alembic so conditional grants are applied. The initializer creates a marker only on a fresh public schema; refusals on unknown/preexisting lineage are intentional. It does not infer emptiness from an RLS-filtered founder count.
- Existing active migrations run only through `0006_written_quotes_and_barriers` under a bounded database-scoped advisory lock. Staged venture migrations are not promoted. Requires PostgreSQL 16 and vector/pgcrypto, exact migration head, forced RLS/policies, append-only triggers and restricted grants; verifies the runtime role isn't superuser, BYPASSRLS, owner, CREATEROLE, CREATEDB, inheriting a role or granted SET ROLE. Sets its default transaction read-only for this stage. No migration edits, data seed, status-proof bypass, broadened table permissions or real data import.
- All non-GET/HEAD requests are denied at the outer ASGI boundary, and all backend paths except exact `GET /health` and `GET /v1/config/bootstrap` are denied regardless of request headers or cookies. Metadata requests drop private authorization/cookies and custom override headers. Developer docs, QA, register/login and transactional routes are blocked, including encoded path aliases. `/ready` is separate and read-only. Metadata responses are no-store, root entry no-store, SW no-cache and hashed assets cacheable; browser CSP denies cross-origin fetch, and permissions policy denies microphone/camera/geolocation. No production-auth claim is made.
- Source/config copied explicitly: backend app/prompts/data assets, only Alembic environment/template and active versions (no staged migration files), policy_corpus, domain_packs, features.yaml, and compiled frontend only; no local .env, raw private fixtures, developer screenshots/notes, database dump or existing databases. The system supports mock use, not external model processing.
- With a non-BYPASSRLS managed migration owner, existing SECURITY DEFINER auth/lookups may be filtered by FORCE RLS even when invoked by the owning role. Do not attempt to make these real flows work by elevating the app user or disabling RLS. They are intentionally inaccessible in public free staging.

## Local synthetic validation

With Docker Desktop/local Chromium and repo-pinned frontend dev dependencies available:

```powershell
$rev = git rev-parse HEAD
docker build --label "org.opencontainers.image.revision=$rev" -t "sahayakai-render-stage:$rev" -f deploy/render/Dockerfile .
.\deploy\render\smoke-local.ps1 -Keep
$proof = "sahayak-render-proof-" + $rev.Substring(0,12)
# In the same checkout, with pinned Playwright dependencies installed (npm ci in frontend):
$env:NODE_PATH = (Resolve-Path frontend/node_modules).Path
# Optional: use installed Chrome if the Playwright browser is not installed.
# $env:RENDER_SMOKE_BROWSER = "chrome"
node deploy/render/smoke-browser.cjs
node deploy/render/smoke-demo.cjs
Get-Content deploy/render/test-scram.py -Raw | docker exec -i "$proof-web" python -
```

The local smoke script rejects a dirty checkout or a stale image label and runs the image by ID. The disposable containers and networks carry the commit prefix. No DB port is published; the web port (default 18430) binds only to loopback. If overriding it with -HostPort, set RENDER_SMOKE_PORT for the browser to match. Random test credentials are not printed; libpq sets the synthetic migration password without placing its plaintext in role DDL. The disposable local PostgreSQL superuser installs the extensions; the existing actual migrations then run as a non-superuser owner. This does not prove the hosted Render role can enable those extensions. Hosted provisioning, TLS, cold start and signup have not been tested.

Use -Keep only for review. After checking the printed names against the running proof, remove only those exact resources; never run a global Docker prune:

```powershell
docker rm -f "$proof-web"
docker rm -f --volumes "$proof-db"
docker network rm "$proof-net" "$proof-web-net"
```

### Acceptance matrix on the resulting preview

- `GET /`, `/sw.js`, `/manifest.webmanifest`, `/v1/config/bootstrap`, `/health`, `/ready`: expected 200. Health reports only the disabled barrier and mock status; ready explicitly says account actions false. Disconnecting required DB must make `/ready` 503, not fake readiness.
- `POST /v1/auth/register`, login, transactions, TTS, and metadata endpoints: 403; `GET /qa`, docs, OpenAPI, protected records and any encoded/aliased backend path: 403/404. No protected JSON, no auth tokens, no real registration form.
- Browser: direct protected hash first shows neutral language then audience. Fictional notice visible, child cannot enter adult view, adult guided journey usable, the separate fictional workspace is reachable before/after a paper receipt, with no carry-over of rehearsal details to real records. Real offline service worker reload works after selector caches; no account read/write or protected requests.
- Validate cold start, responsive controls, typed fallback, no provider or sensor calls. Do not label a cached practice receipt a transaction. Physical device speech, real account/DB authentication and real data are not in this gate.

## Paid / private staging upgrade and later production gates

This public preview should never become a real customer deployment simply by removing its gates. Paid web/disks and paid PostgreSQL with backups/PITR require approval and a separate reviewed private environment, not accidental configuration changes in the free Blueprint.

1. Keep current preview in fictional read-only mode. Decide the paid compute/storage plan and confirm spend, private access/identity and legal/data retention policies. Managed backup availability is plan-dependent; verify it first.
2. Create the independent durable revocation mechanism *outside* restored database snapshots, with explicit initialized/verified barrier state and fail-closed missing/corrupt behavior. The current required-path reader needs a separate review of missing configured files before using persistent storage. Prove erase, session revocation and epoch invalidation across restart and restoration; never reconstruct the barrier from an older backup.
3. Use dedicated paid database credentials, verify the extension versions and all migrations/grants and the managed non-superuser SECURITY DEFINER policies, including cross-owner/case isolation and append-only behavior. Design a reviewed scoped lookup authority rather than use BYPASSRLS. Keep admin migration separate from live runtime; use paid pre-deploy migration job with restricted credentials when appropriate.
4. The integrated owner client now contains the cookie-only and CSRF cutover. In the separately authorized private environment, verify the exact HttpOnly/Secure/SameSite cookie, CSRF checks, browser origin and session revocation end to end; this disabled-owner preview does not exercise them. Test account lifecycle, retry/reversal, owner isolation, storage deletion, voice consent and actual local evidence admission; no live real records before independently verified gates.
5. Establish backup/restore procedures and restore to an isolated destination with writes/egress halted. Reconcile exact revision, revocation tombstones and live permissions against independently durable revocation data; authorization and rollback/withdrawn media/evidence checks must pass before serving any restored records. Do not copy a free fixture DB to production. If a separate paid migration is approved, use provider-supported secure export/restore of authorized records only with an independently verified encrypted backup and restore drill.
6. Only after tests and explicit owner approval, build the distinct private/production artifact, configure actual providers separately if authorized, and remove fictional-only constraints through a deliberate code review. Deploy no real system while relying on this free preview.

### Consolidated source remains opt-in

The normal application and the public fictional preview may share one Git tree.
The fictional client starts only when the explicit **process build environment**
`VITE_RENDER_READ_ONLY_STAGING=true` is supplied by the dedicated Render
Dockerfile. A Vite `.env` file value alone does not turn it on; the same explicit
flag enables both the application fixture and its memory-only transport/storage
isolation. An ordinary frontend build remains on the real authentication and
transport path, without the fictional fixture or staging-only service worker.
The existing `docker-compose.yml` uses the separate `backend` and `frontend`
build contexts, not the root staging-context allowlist.

`render.yaml` is a dedicated fictional service configuration: it references
`deploy/render-staging`, disables automatic deployment, and does not alter the
normal backend runtime, provider configuration, database, or real-account
release gates. Do not use this free disposable preview as a production backend.
