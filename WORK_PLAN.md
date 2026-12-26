# SahayakAI — Multi-Session Execution Plan (`WORK_PLAN.md`)

> **STATUS: SUPERSEDED (Historical V2 Execution Log).**  
> Active development is governed strictly by the **Blueprint-v3 Bible** (`docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md` + `docs/blueprint-v3/SahayakAI_Architecture_Decision_Register.md`) and coordinated via [`docs/handoffs/README.md`](docs/handoffs/README.md). Do not execute new work against the V2 sessions below where they conflict with Blueprint v3.

Self-contained handoff plan split into **4 clean, independent build sessions** (Antigravity full-stack) + **1 independent review session** (Codex) so every session runs with a fresh, uncluttered context window.

---

## Current Verified Baseline

- **Branch / Base Code Commit:** `main` at `4ed47e8` (`feat(backend): wire live Gemini 5-slot stack with multimodal, WAV wrapping, and fallbacks`), plus this docs commit.
- **Live Gemini 5-Slot Stack (configured in gitignored `.env`, NOT `.env.example`):**
  - ASR: `gemini:gemini-3.1-flash-lite-audio` (`1.60s` live verified)
  - LLM: `gemini:gemini-3.5-flash-lite` (`3.69s` live verified)
  - TTS: `gemini:gemini-3.8-flash-lite-tts` (`2.76s`, RIFF/WAVE wrapped, live verified)
  - VLM: `gemini:gemini-3.5-flash-lite` (`1.36s`, **A08** zero-tool sandbox, live verified)
  - Embeddings: `gemini:gemini-embedding-001` (`768d`, all 9 `policy_chunks` re-seeded in Postgres)
  - *(CI / `pytest` automatically isolates to `mock` via `backend/tests/conftest.py` unless `RUN_LIVE_GEMINI_TESTS=1`.)*
- **Shared Services (check if running before starting):**
  - PostgreSQL 16 + `pgvector`: port `5432` (`docker compose up -d postgres`)
  - FastAPI Backend: `http://127.0.0.1:8000` (`Set-Location backend; .\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000`)
  - Vite Dev / Preview: `5173` (`npm run dev`) / `4173` (`npm run preview` & Playwright)
- **Seeded Demo Personas (password `DemoPass123!`, PIN `2468`):**
  - **Lakshmi** (`9000000001`, `food`, `make_to_order`, `start_new`, `te-IN`)
  - **Anitha** (`9000000002`, `tailoring`, `make_to_order`, `already_running`, `kn-IN`)
  - **Ramesh** (`9000000003`, `retail_vending`, `buy_resell`, `already_running`, `hi-IN`)
- **Language Scope Rule:** Build **Telugu (`te`)**, **Hindi (`hi`)**, and **English (`en`)** to 100% native quality first (zero mixed-language UI, crisp `Anek` script fonts, localized backend text, voice amount/command parsing). Keep `kn`, `ta`, `ml` intact under *"More languages (Beta)"* so zero existing tests break.
- **Core Usability Benchmark:** Clean English browser → preview language audio without mic prompt → pick Telugu, Hindi, or English → sign in cleanly → record a real milk expense (**₹150**) → correct to **₹120** via touch, live Gemini voice, or mixed input → confirm once → **one** verified ₹120 receipt + reversal-aware capital reserve + durable offline & lost-reply recovery.

---

## Session Progress Tracker

| Session | Focus | Scope | Status | Commit |
|---|---|---|---|---|
| **Session 1** | Backend `B1`–`B5` + OpenAPI & TS Schema Sync | `backend/**` + `frontend/src/api/schema.d.ts` | [x] Done | `9d3ddd9` |
| **Session 2** | Frontend Core: Live Gemini Client Fix, Fonts, `en`/`hi`/`te` Start, Auth, Privacy & ₹100 Practice (`M1`–`M3`) | `frontend/**` | [x] Done | `83e5ee5` |
| **Session 3** | Unified Touch + Live Gemini Voice (`₹150 → ₹120`) Expense & Offline Sync (`M4`–`M6`) | `frontend/**` | [x] Done | `e4fbf39` |
| **Session 4** | Full `F01–F05` `en`/`hi`/`te` Cleanup, Storefront, `/qa` Gate & Release Matrix (`M7`–`M12`) | `frontend/**` | [x] Done | committed |
| **Session 5** | Independent UI/UX & Safety Review (Codex) | Read-only audit + report | [ ] Pending | — |

*(Each session updates its status & commit SHA in this table before finishing.)*

---

## Session 1 — Backend Upgrades (`B1`–`B5`) + OpenAPI & TypeScript Schema Sync

**Prerequisites:** Base repo clean on `main`, Postgres running on `5432`.  
**Owned Files:** `backend/**` + regenerated `frontend/src/api/schema.d.ts` only (NO UI component edits).

### Deliverables
1. **`B1` — Uncertain Expense Reconciliation (`GET /v1/compiler/operations/{operation_id}`):**
   - Add `OperationStatusResponse` in `backend/app/schemas/domain.py`:
     `operation_id`, `transaction_id`, `action_type`, `amount_inr`, `note`, `status: Literal["committed", "reversed"]`, `reversal_txn_id: UUID | None = None`.
   - Implement authenticated RLS route in `backend/app/api/v1/compiler.py`: validates `operation_id` (1–64 chars → `422`), looks up `Transaction` for `(founder_id, operation_id)` (`404` if missing or owned by another founder), checks linked `Transaction.reverses_txn_id == txn.id` to populate `status` and `reversal_txn_id`.
2. **`B2` — Reversal-Aware Capital Reserve:**
   - Add shared async SQL helper in `backend/app/core/ledger.py` (outside `app/services/finance/` to preserve AST pure-Python boundary in `test_architecture_boundaries.py`!) summing `Transaction.amount` for `txn_type == "expense"` rows **not** reversed by any linked `reversal` row (`reverses_txn_id`).
   - Use it in BOTH `GET /v1/context/capital-firewall` (`backend/app/api/v1/context.py`) AND `_evaluate_reserve_warning` in `backend/app/api/v1/compiler.py` (used by `/preview` and `/commit`).
3. **`B3` — Scrub Speech & Private Data from QA Traces:**
   - Expand `FORBIDDEN_PII_KEYS` in `backend/app/core/telemetry.py` to recursively scrub `transcript`, `note`, `items`, `filename`, `counterparty_label`, `customer_name`, `display_name`, `ocr_text`, `drafts` across both nested `dict` and `list` values.
   - Update `record_pipeline_trace(...)` calls in `backend/app/api/v1/compiler.py` (`transcribe`, `transcribe-audio`, `draft`) to store only safe metadata (`transcript_len`, `byte_count`, `draft_count`, `status`, `provider`, `llm_fallback`, `latency_ms`).
4. **`B4` — Reject Expired Sync Items (`POST /v1/sync/batch`):**
   - In `backend/app/api/v1/sync.py`, after deduplicating already-committed `operation_id`s, verify both preview hash AND `expires_at` via `verify_preview_binding(bound, item.preview_hash, now=datetime.now(UTC))`.
   - Return `status="rejected", reason="preview_expired"` for new expired items (preserving `batch_rolled_back=False` on non-atomic batches and `deduplicated` for already-committed IDs).
5. **`B5` — Native Hindi (`hi`) Alongside Telugu (`te`) & English (`en`):**
   - Add pure-Python `Decimal` Hindi finance explanation & teach-back builder in `backend/app/services/finance/guard.py` (zero LLM/network imports — **A16** preserved).
   - Add Hindi templates in `backend/app/prompts/action_compiler.yaml` and optional backward-compatible `*_hi` / `plain_hindi_summary` fields on finance, compiler, and document response schemas (`domain.py`, `finance.py`, `compiler.py`, `documents.py`, `providers.py` Vision prompt).
6. **Tests & Contract Sync:**
   - Add pytest tests for `B1`, `B2`, `B3`, `B4`, and `B5` (including cross-account RLS isolation on `B1` and AST boundary check on `B5`).
   - Export `backend/openapi.json` (`.\.venv\Scripts\python.exe scripts/export_openapi.py`), verify `--check`, run `ruff` + `RUN_LIVE_DB_TESTS=1 pytest -q`.
   - Run `npm run generate:api` and `npm run typecheck` inside `frontend/`.
   - Path-scoped commit: `git add backend/ frontend/src/api/schema.d.ts WORK_PLAN.md`.

### Verification Gate
```powershell
Set-Location D:\Projects\SahayakAI\backend
.\.venv\Scripts\ruff.exe check app tests scripts
.\.venv\Scripts\python.exe scripts/export_openapi.py --check
$env:RUN_LIVE_DB_TESTS="1"; .\.venv\Scripts\pytest.exe -q
Set-Location D:\Projects\SahayakAI\frontend
npm run generate:api; git diff --exit-code src/api/schema.d.ts; npm run typecheck
```

---

## Session 2 — Frontend Core: Live Gemini Client Fix, Fonts, `en`/`hi`/`te` Start, Auth, Privacy & ₹100 Practice (`M1`–`M3`)

**Prerequisites:** Session 1 committed (`schema.d.ts` synced).  
**Owned Files:** `frontend/**` (core providers, API client, typography, i18n, language start, auth/privacy/practice).

### Deliverables
1. **Fix `client.ts` Live Gemini Override Bug & Missing Bindings (`M1`):**
   - Remove default `X-*-Model: mock` headers from `requestJson()` in `frontend/src/api/client.ts`! Only attach `X-*-Model` headers when explicitly saved in `/qa` (`ARENA_STORAGE_KEY`), so normal app requests hit our live Gemini backend.
   - Add typed bindings for `getOperationStatus(operationId, token)` (**B1**), `setPin`, `verifyPin`, `recoverPin`, `logout`, `confirmDocument`, and `AbortSignal` support.
   - Add `src/api/requestPolicy.ts` classifying requests (blocking real writes in Practice mode or when locked) and exposing clean localized error messages instead of silent `catch {}`.
2. **Shared State Architecture (`src/app/`):**
   - `SessionProvider.tsx`: owns `phase` (`guest` | `authenticated` | `locked`), `founderId`, monotonic `generation` counter (discarding stale async responses on logout/switch), explicit `language` (nullable on first visit), `practiceMode`, `hideAmounts`, `silentMode`, `consents`, and `useInactivityLock.ts`.
   - `TaskProvider.tsx` + `taskReducer.ts`: owns current view, back stack, `Draft` (`draftId`, `revision`, `kind`, `fields`), `Review` (`boundPreview` tied to `draftId`/`revision`/`generation`), and verified `Receipt`.
   - `actions.ts`: typed Action Registry for all 6 Simple Mode tasks + secondary actions (stable IDs, labels, `te`/`hi`/`en` aliases, flag & domain guards).
   - Shared accessible UI primitives (`src/components/{ActionButton,TaskTile,StatusNotice,ScreenHeader}.tsx`, 48px+ targets, 3px focus ring, WCAG 4.5:1+ in Light/Dark/High-Contrast).
3. **Script Fonts & `en`/`hi`/`te` First Visit (`M2`):**
   - Fix `frontend/src/styles/tokens.css` specificity using `html[lang="en"], html[lang="en"] body` (for all 6 scripts) matching exact `@fontsource-variable/anek-*` names in `node_modules/`. Load `anek-devanagari` cleanly alongside `anek-telugu` and `anek-latin` in `fontLoader.ts`.
   - Build `src/screens/LanguageStart.tsx` (fresh visit when no saved `sahayak_lang`): show **తెలుగు**, **हिन्दी**, and **English** prominently with independent **Listen Example** (zero mic prompt!) + **Select** buttons, plus a compact *"More languages (Beta)"* group for `kn`, `ta`, `ml`. Stop saving implicit Telugu on mount.
   - Re-derive/clear the top spoken caption immediately on language switch.
   - Add `src/__tests__/LocaleParity.test.ts` enforcing recursive key + interpolation parity across `te.json`, `hi.json`, `en.json` (while preserving `kn`, `ta`, `ml` schema compatibility).
   - Wire Home screen (`src/screens/HomeScreen.tsx` + `MoneySummary`, `DailyActions`, `BottomNav`) showing `remaining_limit_inr` when authenticated and hiding seed/personal numbers before hydration.
4. **Real Auth, 1-Tap Demo Bar, Shared-Phone Privacy & ₹100 Practice (`M3`):**
   - Build `src/screens/AuthScreen.tsx` + `src/screens/PreferencesScreen.tsx`: real phone/password login & registration (`POST /v1/auth/login`, `/v1/auth/register`) + **1-tap Demo Sign-In bar** in non-production (**Lakshmi** `te-IN` / **Ramesh** `hi-IN` / **Anitha**) directly on `/` so every backend feature works without visiting `/qa`.
   - Real PIN set/verify/recover (`/v1/auth/pin/*`), inactivity lock covering UI + accessible labels + captions + replay, granular `/v1/consents` toggles, memory-only zero-write ₹100 Practice Sandbox, and verified logout cleanup (`cachePurge.ts` across `localStorage`, IndexedDB, Cache Storage, and cross-tab signal).
5. **Tests:** Add `TaskReducer.test.ts`, `RequestPolicy.test.ts`, `LocaleParity.test.ts`, `SessionPrivacy.test.tsx`, `e2e/first_visit.spec.ts`, `e2e/privacy_practice.spec.ts`. Path-scoped commit (`git add frontend/ WORK_PLAN.md`).

### Verification Gate
```powershell
Set-Location D:\Projects\SahayakAI\frontend
npm run typecheck; npm run test; npm run build
npx playwright test e2e/first_visit.spec.ts e2e/privacy_practice.spec.ts e2e/responsive_themes.spec.ts --reporter=list
```

---

## Session 3 — Unified Touch + Live Gemini Voice (`₹150 → ₹120`) Expense & Offline Sync (`M4`–`M6`)

**Prerequisites:** Sessions 1 & 2 committed.  
**Owned Files:** `frontend/src/features/entries/**`, `frontend/src/voice/**`, `frontend/src/offline/**`, `MoneySafetyModal.tsx`, `SyncStatus.tsx`, `f04_operate/index.tsx` (compiler hookup).

### Deliverables
1. **Touch Expense Lifecycle & Hardened Money Safety (`M4`):**
   - Build `src/features/entries/{EntryEditor,EntryReceipt}.tsx` + `{draft,preview,submit}.ts`.
   - Home and F04 open the exact same editor (`item`, `amount_inr`, `action_type`, `status`).
   - Every edit increments `revision`, disables confirmation immediately, invalidates prior `preview_hash`, and requests a fresh `POST /v1/compiler/preview`.
   - Confirmation acquires a synchronous single-flight guard, generates one `operation_id`, commits via `POST /v1/compiler/commit`, and shows `EntryReceipt` **only** when `committed === true` with matching `operation_id`, `amount_inr`, and `transaction_id` — enabling explicit linked reversal (`POST /v1/compiler/reverse`) + refreshing capital firewall (**B2**).
   - Zero fake receipts on error; clean handling for `401`, `409`, `422`, reserve warning, expired preview, offline, and timeout/unknown.
2. **Unified Live Gemini Voice Dock (`M5`):**
   - Build `src/voice/{VoiceProvider,VoiceDock}.tsx` + `{capture,wav,playback,interpret,amounts,turnReducer}.ts` wired to live Gemini `POST /v1/compiler/transcribe-audio` and `POST /v1/compiler/tts` (removing duplicate F04 recorder).
   - Clear permission explanation before mic capture; encode clean audio / pause capture during playback / release tracks on stop, lock, or backgrounding.
   - `amounts.ts`: deterministic Telugu, Hindi, and English spoken amount parser (`₹120`, `౧౨౦`, `१२०`, `నూట యాభై` → `150`, `నూట ఇరవై` → `120`, `ఆరు వందలు` → `600`, `डेढ़ सौ` / `एक सौ पचास` → `150`, `एक सौ बीस` → `120`, etc.).
   - `interpret.ts`: resolves stop/cancel, correction (`"కాదు, నూట ఇరవై"`, `"नहीं, एक सौ बीस"`, `"no, 120"`), confirm (`"అవును, రాయి"`, `"हाँ, लिखो"`), language switch, help, repeat, and task aliases — editing the **exact same `TaskProvider` draft** as touch!
   - For complex multi-part utterances, call live Gemini `POST /v1/compiler/draft` and validate returned fields against intent (never silently accepting an unexpected ₹100 fallback).
   - Audio playback (`audioHelper.ts`): play verified Gemini TTS WAV or approved static cues; never speak masked/locked figures; clean object URL revocation.
3. **Durable Offline IndexedDB v2 & B1 Lost-Reply Reconciliation (`M6`):**
   - Upgrade `sahayakai_offline_v1` in `src/offline/db.ts` to schema v2 with owner-scoped `drafts`, `pending_operations`, and `receipts` stores (migrating cleanly from v1, isolating unowned legacy entries, deleting the hardcoded ₹600 example!).
   - Persist confirmed operation before dispatch; atomic claim prevents two tabs sending duplicates; enforce `expires_at` before calling `POST /v1/sync/batch` (`atomic_batch=false`); match results by `operation_id` and surface `preview_expired` (**B4**) as *"Needs Review"*.
   - On network timeout / lost reply after dispatch, mark status as `unknown` (never blind auto-retry) and reconcile via **`B1` `GET /v1/compiler/operations/{operation_id}`** (`committed` → receipt, `reversed` → reversed receipt, `404` → explicit user review).
   - Add `src/components/SyncStatus.tsx` showing Pending Sync, Unknown, Needs Review, and Last Confirmed Receipt.
4. **Tests:** Add `EntryLifecycle.test.tsx`, `VoiceTurns.test.ts`, `SpokenAmounts.test.ts`, extend `offline.test.ts` + `AudioHelper.test.ts`, and add `e2e/expense_touch.spec.ts`, `e2e/voice_expense.spec.ts`, `e2e/offline_recovery.spec.ts`. Path-scoped commit (`git add frontend/ WORK_PLAN.md`).

### Verification Gate
```powershell
Set-Location D:\Projects\SahayakAI\frontend
npm run typecheck; npm run test; npm run build
npx playwright test e2e/expense_touch.spec.ts e2e/voice_expense.spec.ts e2e/offline_recovery.spec.ts --reporter=list
```

---

## Session 4 — Full `F01–F05` `en`/`hi`/`te` Cleanup, Storefront, `/qa` Gate & Release Verification (`M7`–`M12`)

**Prerequisites:** Sessions 1–3 committed.  
**Owned Files:** `frontend/src/features/{f01_understand,f02_start,f03_money,f04_operate,f05_support,storefront,qa_inspector}/**`, `frontend/e2e/**`.

### Deliverables
1. **Zero Mixed-Language Audit Across All Flows:**
   - Remove **every** `const isTe = language === "te"` ternary and hardcoded Telugu/English UI string across `F01`–`F05`, `Storefront`, and `App.tsx`. Render all labels, summaries, warnings, and empty/error states in native **`te` / `hi` / `en`** from `src/i18n/{te,hi,en}.json` and backend `_te`/`_hi`/`_en` responses (**B5**).
2. **`F01` Business Setup & Household Savings (`M7`):**
   - Clean stage (`start_new` | `already_running`), 7 enabled domain packs (no food/FSSAI terms in non-food domains, **A21**), `POST /v1/context/capital-firewall/preview` before saving, separate profile + reserve saves with accurate partial-failure recovery and **A20** confirmed-fact protection.
3. **`F02` 7-Day Trial, Compliance Gate & Evidence (`M8`):**
   - Gate paid trial launch strictly on current `POST /v1/pilot/compliance-check` (`acknowledged && can_proceed_to_paid_sales`); real competitor observations; `response_uid`-deduped trial evidence scoring with zero fabricated defaults.
4. **`F03` Profit, What-If & Teach-Back (`M9` part 1):**
   - Render live server `Decimal` numbers from `POST /v1/finance/what-if` and `/v1/finance/scenarios` (**zero client-fabricated arithmetic when authenticated**); display actual profit, cash on hand, hourly pay, +20% shock, pre/post cancellation, and `ENABLE_TEACH_BACK` optional check in clean `te`/`hi`/`en`.
5. **`F04` Daily Work, Orders, Stock & Udhaar (`M9` part 2):**
   - Keep Session 3's `EntryEditor` as the single compiler submission path; wire `/v1/ops/orders` + cancel, `/v1/ops/inventory`, `/v1/ops/shopping-list`, dated `/v1/ops/daily-actions`, and `ENABLE_UDHAAR` credit ledger + partial settlement + copy-only polite reminder preview.
6. **`F05` Documents, Schemes, Business Pack & Connect (`M10`):**
   - Real camera/file image upload to live Gemini Vision sandbox (`POST /v1/documents/upload` + explicit accept/reject via `POST /v1/documents/{doc_id}/confirm`, gated by `ENABLE_DOC_OCR` & consent, displaying redacted summary in `te`/`hi`/`en`).
   - Real `POST /v1/policy/screen-all` removing hardcoded demo assumptions; Business Pack PDF download with shared-phone warning; Connect local directory + consent-gated referral transitions + verified fallback on unresolved outcomes.
7. **Storefront & `/qa` Isolation (`M11`):**
   - `ENABLE_STOREFRONT` owner-confirmed public preview + publish + verified `GET /v1/ops/storefront/{slug}` link (zero private/household data).
   - Gate `/qa` strictly on `bootstrap.qa_enabled === true`; hide private payload fields; gate mutating persona-reset E2E behind explicit opt-in env flag.
8. **Full Release Verification (`M12`):**
   - Run full backend + frontend automated suites (`ruff`, `export_openapi.py --check`, live-DB `pytest`, `generate:api` zero drift, `typecheck`, `vitest`, `build`, full Playwright `320/375/1024/1440 × 3 themes` + `en`/`hi`/`te` + `e2e/full_journey.spec.ts`).
   - Save clean screenshots under `frontend/test-results/` for before/after visual inspection.
   - Path-scoped commit (`git add frontend/ WORK_PLAN.md`).

### Verification Gate
```powershell
Set-Location D:\Projects\SahayakAI\backend
.\.venv\Scripts\ruff.exe check app tests scripts
.\.venv\Scripts\python.exe scripts/export_openapi.py --check
$env:RUN_LIVE_DB_TESTS="1"; .\.venv\Scripts\pytest.exe -q
Set-Location D:\Projects\SahayakAI\frontend
npm run generate:api; git diff --exit-code src/api/schema.d.ts
npm run typecheck; npm run test; npm run build
npx playwright test --reporter=list
```

---

## Copy-Paste Prompts for Fresh Sessions

### Prompt for Fresh Session 1 (Backend `B1–B5` + Contract Sync)
> Read `AGENTS.md` and `WORK_PLAN.md` in `D:\Projects\SahayakAI`, then execute **Session 1 (Backend Upgrades `B1`–`B5` + OpenAPI & TypeScript Schema Sync)** only. Verify `B1` (`GET /v1/compiler/operations/{operation_id}`), `B2` (reversal-aware capital reserve), `B3` (scrubbed QA traces), `B4` (expired sync rejection), and `B5` (pure-Python `Decimal` Hindi + Telugu + English responses), run all Session 1 verification gates (`ruff`, `export_openapi.py --check`, live-DB `pytest`, frontend `generate:api` + `typecheck`), update the progress table in `WORK_PLAN.md`, and make a path-scoped commit.

### Prompt for Fresh Session 2 (Frontend Core `M1–M3`: Live Gemini Fix, Fonts, `en`/`hi`/`te`, Auth & Privacy)
> Read `AGENTS.md`, `frontend/AGENTS.md`, and `WORK_PLAN.md` in `D:\Projects\SahayakAI`. Confirm Session 1 is committed, then execute **Session 2 (`M1`–`M3`)** only: remove default `X-*-Model: mock` headers in `client.ts`, add missing typed client methods, build `SessionProvider`/`TaskProvider`/`actions.ts`, fix `html[lang="..."]` Anek font switching, build `LanguageStart` (`te`/`hi`/`en` primary + `kn`/`ta`/`ml` Beta) with zero mixed-language leaks and `LocaleParity.test.ts`, and build `AuthScreen` (with 1-tap dev demo sign-in) + PIN/inactivity privacy lock + zero-write ₹100 Practice + logout purge. Run all Session 2 tests and Playwright specs, update `WORK_PLAN.md`, and commit cleanly.

### Prompt for Fresh Session 3 (Unified Touch + Live Gemini Voice `₹150→₹120` Expense & Offline Sync `M4–M6`)
> Read `AGENTS.md`, `frontend/AGENTS.md`, and `WORK_PLAN.md` in `D:\Projects\SahayakAI`. Confirm Sessions 1–2 are committed, then execute **Session 3 (`M4`–`M6`)** only: build unified `EntryEditor` + hardened `MoneySafetyModal` + `EntryReceipt` + linked reversal (`M4`), single `VoiceProvider`/`VoiceDock` wired to live Gemini ASR/TTS with `te`/`hi`/`en` spoken amount & correction parsing (`₹150 → ₹120` across voice, touch, and mixed input, `M5`), and IndexedDB v2 owner-scoped offline sync + `B1` lost-reply reconciliation + `SyncStatus` (`M6`). Run all Session 3 unit + Playwright suites, update `WORK_PLAN.md`, and commit cleanly.

### Prompt for Fresh Session 4 (Full `F01–F05` `en`/`hi`/`te` Cleanup, Storefront, `/qa` & Release Gate `M7–M12`)
> Read `AGENTS.md`, `frontend/AGENTS.md`, and `WORK_PLAN.md` in `D:\Projects\SahayakAI`. Confirm Sessions 1–3 are committed, then execute **Session 4 (`M7`–`M12`)** only: eliminate every remaining `isTe` ternary and hardcoded Telugu/English string across `F01`–`F05` and Storefront, wire server-only `Decimal` math in `F03`, real live Gemini Vision image upload + confirm in `F05`, strict compliance/consent/public-storefront/`/qa` gates, and run the complete backend + frontend + Playwright release matrix (`320/375/1024/1440 × 3 themes` across `te`/`hi`/`en`). Update `WORK_PLAN.md` and commit cleanly.

### Prompt for Session 5 (Codex Independent Review)
> Perform an independent, read-only code, UX, accessibility, and money-safety review of `D:\Projects\SahayakAI` against `AGENTS.md`, `frontend/AGENTS.md`, and `WORK_PLAN.md`. Verify: (1) zero `X-*-Model: mock` override leakage on normal founder requests, (2) zero mixed-language UI or broken Anek script fonts across `te`, `hi`, and `en`, (3) `₹150 → ₹120` expense correction, single-flight commit, linked reversal, reserve recalculation (`B2`), offline expiry (`B4`), and lost-reply reconciliation (`B1`), (4) privacy lock, masked audio/captions, ₹100 practice isolation, and logout purge, and (5) `320px/375px/1024px/1440px` × Light/Dark/High-Contrast contrast & overflow. Report exact file/line findings ranked by severity without making unrequested edits.
