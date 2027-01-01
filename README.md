# SahayakAI | A co-founder for India's micro-enterprises

Starting a business should not require fluency in English, spreadsheets, or navigating a maze of forms. SahayakAI helps a founder describe their skills and constraints in ordinary language, compare different business models, check what they still need to establish, and work through practical next steps without confusing advice with a financial commitment.

**Priority journey:** Telugu, Hindi, and English. The goal is simple, accessible interaction for new and existing small-business owners; additional language catalogs are not a claim of equivalent end-to-end quality.

## Judge walkthrough (start here)

### Evidence at a glance (1 January 2027)

| Surface and revision | What actually ran |
|---|---|
| Render g2, `2567cfb` | The active site served a signed-out English practice session: a fictional cooking idea, a buyer question and a hypothetical reply; Leave cleared practice. Municipal and food referrals required separate confirmations. This was guided practice, **not public live AI or voice**. Account actions are synthetic login/logout only. |
| [Approved main `35b1ca1`](https://github.com/Saicharans919/SahayakAI/tree/35b1ca1e9e4ab8c6d126cae976e543d4937a852d) | [Ordinary CI](https://github.com/Saicharans919/SahayakAI/actions/runs/53027593374) and [mock planner browser CI](https://github.com/Saicharans919/SahayakAI/actions/runs/53027593352) passed. Automated Telugu/Hindi/English checks are not three fresh hosted device tests or native-speaker signoff. This branch is the separate g2 projection, not a raw main deployment. |
| 31 December 2026, private Run4 | Three admitted **typed** Gemini turns: a Hindi question, two options, then a no-spend next step with 12 provisional phases (0 founder-reviewed). Zero business writes. Source `7fd33b8` is corroborated; the original report does not embed a SHA. This run did **not** prove combined live voice or the January revision. |
| Separate, unsaved Run4 cash preview | ₹2,000 opening; ₹200 after day 1; −₹500 on day 2. A possible ₹900 on day 4 was not available on day 2. This is deterministic arithmetic, not a model calculation or a linked transaction. |
| 30 December 2026, private operator rerun | The reviewed synthetic clip was recognized in 2,109 ms. Both planner attempts held with HTTP 503; neither was counted as admitted. |

[QA2 evidence and limits](evals/qa2_readiness_report.md) separates these results from unverified policy, language and field claims. The [text Arena](evals/arena_report.md) is mock-only; the [voice benchmark](evals/telugu_benchmark_template.json) contains scripts, not recordings or new speech measurements. January main's private confirmed-cash schedule tests do not run against the g2 public profile.

### Local guided demo (no keys)

Use Node.js 22+ and an installed Chrome browser. From a fresh checkout:

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open the localhost address Vite prints. Choose English, Telugu or Hindi, then the adult exploring-business path. Try a business idea or start with a skill. Review the buyer question before spending. The guided demo needs no login, API key or real founder data. The active Render guest flow is also fictional practice; the local default and hosted g2 are separate build profiles.

### Browser replay (invented responses)

Stop the dev server if desired. From `frontend/`:

```sh
node e2e/planner-mobile-replay.cjs --all-sizes
node e2e/planner-private-session-replay.cjs --aggregate-proof --cash-proof
node e2e/planner-private-session-replay.cjs --voice --aggregate-proof
```

These commands run actual app screens locally against deliberately intercepted synthetic responses. They exercise planner and cash screens, or speech review and explicit playback controls. They do not call a model, use a real microphone, reproduce private Run4 or enable live features on Render. Offline browser fixtures are not evidence of provider or speaker quality.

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

This branch serves a bounded guided demo, not real founder data or financial accounts. A production rollout needs independent verification of durable multi-worker permission/revocation and safe shared-device authority, real-founder consent and retention policy, localized native-speaker comprehension, diverse microphone/accent/noise tests, a reviewed and current geographic/market/policy evidence corpus, and broader decision/outcome evaluation. Speech migration 0009 is not part of this release. No public live-voice, live business-launch approval, scheme eligibility, local price/demand verification, loan, payment, order, or automatic write is asserted. The product's long-term aim is a practical co-founder; the current evidence demonstrates a constrained journey, not completion of the entire blueprint.
