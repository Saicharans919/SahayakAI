# SahayakAI — 3-Track Parallel Execution Plan

This directory coordinates **three zero-conflict parallel workstreams** branched from our verified green **P0 baseline** on `main` (`ruff` 0 errors, OpenAPI & TS schema synced, `26/26` live-DB adversarial gates, `2,640/2,640` pytest, `205/205` Vitest files, `53 passed / 0 failed / 1 skipped` Playwright E2E).

## Track Ownership Matrix

| Track | Owner | Branch | Strictly Owned Paths | Paid API Keys? | Focus |
|---|---|---|---|---|---|
| **Track 1** | Local Agent (same laptop) | `track1/backend-hardening-and-arena` | `backend/app/**`, `backend/alembic/**`, `backend/tests/**`, `backend/scripts/**`, `backend/openapi.json`, `frontend/src/api/schema.d.ts` *(sole contract owner)* | Local `.env` + Postgres 16 | PostgreSQL `telemetry_events` persistence, `pgvector` RAG wiring, cross-provider `429` fallback, Groq & local Ollama models, DB append-only triggers & RLS hardening, flag/domain/`forbidden_terms` enforcement, YAML prompt migration, AST boundary fix |
| **Track 2** | Contributor #1 | `track2/frontend-ux-i18n-jargon` | `frontend/src/**` *(except `src/api/schema.d.ts`)*, `frontend/e2e/**` | **None** (`mock` + Vitest/Playwright) | Indic `line-height` cascade & A11y fixes, remove all 15 founder-facing jargon leaks, complete `kn`/`ta`/`ml` translations & clean `hi`/`te` leaks, consolidate inline copy maps, strengthen `LocaleParity.test.ts`, lazy-load Vite chunks under 500 kB |
| **Track 3** | Contributor #2 | `track3/policy-corpus-evals-qa` | `policy_corpus/**`, `domain_packs/**`, `evals/**`, `frontend/public/audio/**`, `ARCHITECTURE.md`, `README.md` | **None** (optional keys for live Arena run) | Official gov PDF archive + real SHA-256 hashes for all 11 rules, enrich all 7 `domain_packs/*.json`, verify district contacts beyond Hyderabad, upgrade `run_model_arena.py` & regenerate honest `arena_report.md`, bundle offline `.wav` cues |

## Handoff Guides

- [HANDOFF_TRACK2_FRONTEND_UX_I18N.md](./HANDOFF_TRACK2_FRONTEND_UX_I18N.md) — Contributor #1 (Frontend UX, 6-Language Parity, Jargon Removal, Code Splitting)
- [HANDOFF_TRACK3_POLICY_QA_EVALS.md](./HANDOFF_TRACK3_POLICY_QA_EVALS.md) — Contributor #2 (Policy Corpus PDFs/SHA-256, Domain Packs, Field QA Contacts, Model Arena, Static Audio)

## Coordination & Merge Order

1. **Merge order into `main`:** `Track 3` → `Track 2` → `Track 1` (minimizes integration churn; Track 1 owns any final OpenAPI + `schema.d.ts` sync).
2. **Never commit `.env` or API keys.** Always copy `.env.example` → `.env` locally (zero-key `mock` defaults).
3. **Never run `git add -A` or `git add .`.** Always stage explicit paths (`git add frontend/src/...`).
4. **Never reformat or reorder imports in the 3 SHA-256 source-pinned backend files:**
   - `backend/app/services/knowledge/reviewed_market_observation.py`
   - `backend/app/services/blueprint/venture_expense_authority_stage.py`
   - `backend/app/services/blueprint/venture_definer_boundary_stage.py`
5. **Deferred until after Tracks 1–3 merge:** Promoting staged migrations `0004`–`0010` (`backend/alembic/staged_ventures/`) and Android APK release signing (`android/`).
