# SahayakAI | A co-founder for India's micro-enterprises

Starting a business should not require fluency in English, spreadsheets, or navigating a maze of forms. SahayakAI helps a founder describe their skills and constraints in ordinary language, compare different business models, check what they still need to establish, and work through practical next steps without confusing advice with a financial commitment.

**Priority journey:** Telugu, Hindi, and English. The goal is simple, accessible interaction for new and existing small-business owners; additional language catalogs are not a claim of equivalent end-to-end quality.

## Judge walkthrough (start here)

**Run the local guided demo without paid API keys or real founder data.** Use Node.js 22+ and an installed Chrome browser. From a fresh checkout:

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open the localhost address Vite prints. Choose English, Telugu or Hindi, then the adult exploring-business path. Try a business idea or discover an option from your skills; review the customer check before committing money. This ordinary route is deliberately guided and safe — it is **not the private live-model test**, and does not need a real account.

To see the current connected planner journey end-to-end with reproducible **invented HTTP fixtures**, stop the dev server if desired and run from `frontend/`:

```sh
node e2e/planner-mobile-replay.cjs --all-sizes
node e2e/planner-private-session-replay.cjs --aggregate-proof --cash-proof
node e2e/planner-private-session-replay.cjs --voice --aggregate-proof
```

These launch real Chrome against a local build and controlled intercepted synthetic responses. They exercise the actual app screens, not separate slideware. The first covers normal planner entry / conversation / reviewed record across the three priority languages and viewport sizes. The second covers a private synthetic question, option comparison, current task, provisional 12-step establishment map and a reviewed no-write cash preview; it also exercises stale, owner mismatch and cancellation holds. The third exercises speech review and explicit playback with a synthetic fixture. **Fixture outputs are not new live model or speech results.** No provider key, real founder account, real microphone or external inference is needed. The temporary private test modes are excluded from ordinary and both Render builds.

The existing hosted demo is an **older, separately controlled guided/fictional demonstration**, not this source candidate or a live model service. This release does not deploy or update it. Use the local walkthrough for reproducibility rather than depending on hosted availability.

## What we actually demonstrated with GenAI

Separate authorized private local engineering runs used fixed invented Hindi/Hinglish shop scenarios and disposable synthetic PostgreSQL accounts. No unrestricted user input, real founder data or business transaction was sent or saved.

| Private observed run | Demonstrated outcome |
|---|---|
| Conversational planner | Three real pinned **Gemini 3.5 Flash-Lite** turns were admitted in the browser: a contextual question, two distinct options, then a current task after deliberate choice. Unknown demand/costs stayed unknown; a model suggestion was not automatically accepted, saved, or a permission to spend. |
| Integrated speech + planner (separate run) | A fixed synthetic opening clip was recognized by **Gemini Transcribe**, reviewed and corrected for script/meaning, then separately sent. Three genuine planner turns completed. One explicitly selected admitted reply rendered via **Gemini 3.8 Flash-Lite TTS**, with native browser playback, stopping and revocation. This proves the bounded synthetic speech journey; it is not a real microphone test or an unrestricted live voice feature. |
| Roadmap + deterministic cash (separate run) | Three genuine planner turns and the actual task's 12 provisional establishment phases were visible; **0/12 independently founder-reviewed**. On the same task surface a separate explicit read-only cash review used the existing deterministic finance API: ₹2,000 opening cash, ₹1,800 due day 1 and ₹700 due day 2, with a possible ₹900 day 4 **excluded**. First and peak shortfall ₹500 on day 2; ending balance −₹500. Neither the model nor the preview saved, paid, ordered, borrowed or changed a business record. |

Each live run was bounded by an explicit per-run cap, server-bound synthetic permission, exact case/revision readback, and explicit close. An earlier provider/validation hold was not presented as a successful result. Actual proofs were isolated developer diagnostics; the public application remains deny-by-default for live planner/voice and real founder data. The local fixture commands above intentionally do not recreate external calls.

## Architecture

One **feature-flagged modular monolith**, with React/TypeScript/Vite PWA, FastAPI, PostgreSQL 16 + pgvector and RLS, deterministic integer-paise/Decimal economic services, and swappable provider gateways. Core responsibilities remain separate:

- **Founder context + planner:** explicit founder intent, versioned case/snapshot and one next question/choice; provider proposes hypotheses, the app validates and admits typed replies and evidence references.
- **Evidence and policy:** provenance and freshness, separate unknowns, dated supporting material; unreviewed regional research is not treated as verified local demand, supplier price, regulatory permission or scheme eligibility.
- **Finance:** deterministic dated-cash, stock/credit/ledger and estimate services. Future expected money does not finance an earlier confirmed obligation; previews are separate from persistence/approval.
- **Identity and operations:** owner/session/CSRF and RLS boundaries, shared-phone privacy, explicit review for business records, no automatic transaction.
- **Speech review:** provider-neutral review and playback controller with explicit confirmation before using recognized text, separate Send, and Stop/revoke. The Google speech wire adapter and fixture-only integration are not public voice transport; no automatic audio fallback.

The canonical planner turn remains the exact nine-key `founder-planner-ui-v1` contract. Its server-owned synthetic lifecycle is open -> read current allowed actions -> deliberately send one admitted action -> read exact current case and telemetry -> explicit close. Known private operations require the exact run lease; current owner, cookie session, CSRF, consent/permission epoch, case, snapshot, revision, civil day, budget, and allowed action must match. A mismatch/hold is not retried automatically. Case readback exposes unconfirmed suggestions separately from founder facts; model-proposed roadmap statuses do not certify completion. Forecasting checks and reviewed persistence remain separate capabilities. The generated [OpenAPI](backend/openapi.json) and [TypeScript API contract](frontend/src/api/schema.d.ts) are the authoritative wire definitions.

The established [Blueprint revision](docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md) and [architecture decision register](docs/blueprint-v3/SahayakAI_Architecture_Decision_Register.md) describe the wider product scope. The Model Arena remains an operator/development tool, not a founder-facing model picker or proof that all providers/languages perform equally well.

## Full local development (optional, isolated only)

Use Python 3.12, uv, Node.js and a **fresh disposable development PostgreSQL 16 with pgvector**, never a real or shared founder database. Keep API keys blank and all provider models on mock. Copy the example environment only for a new development checkout; don't overwrite an existing configuration.

```sh
# From the repository root, only against a fresh isolated dev compose project:
docker compose up -d postgres
cd backend
uv sync --all-extras
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a separate terminal run the frontend from `frontend/` as above. Do not point these commands at a production database. The guided frontend and intercepted tests require no seed reset; follow the isolated development setup before creating synthetic accounts. Do not use the outdated live acceptance helper: the previous direct-bearer driver switched live flags and cleaned database rows, and is deliberately excluded from this release candidate. Maintained canonical contract, disposable private fixtures and browser replays replace it for offline verification. Contributor operational handoff notes and private diagnostic credentials/logs/artifacts are not included.

### Verification commands

```sh
cd backend
uv run ruff check app tests scripts
uv run python scripts/export_openapi.py --check
uv run pytest -q
cd ../frontend
npm run generate:api
git diff --exit-code src/api/schema.d.ts
npm run typecheck
npm run test
npm run build
npx playwright test e2e/responsive_themes.spec.ts
```

The standard backend suite skips tests requiring a live disposable DB unless explicitly enabled. The repository CI config includes PostgreSQL migrations, RLS, release drills and browser verification. Real-provider tests are not ordinary verification. Keep the three Planner environment switches off (`FOUNDER_PLANNER_ENABLED`, `FOUNDER_PLANNER_LIVE_MODEL_ENABLED`, `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA`), and use the default public frontend build modes; don't enable private build flags for a deployment.

## Honest limits and next work

This is a hackathon source candidate, not an invitation to connect real data or financial accounts. A production rollout needs independent verification of durable multi-worker permission/revocation and safe shared-device authority, real-founder consent and retention policy, localized native-speaker comprehension, diverse microphone/accent/noise tests, a reviewed and current geographic/market/policy evidence corpus, and broader decision/outcome evaluation. Speech migration 0009 is not part of this release. No public live-voice, live business-launch approval, scheme eligibility, local price/demand verification, loan, payment, order, or automatic write is asserted. The product's long-term aim is a practical co-founder; the current evidence demonstrates a constrained journey, not completion of the entire blueprint.
