# SahayakAI — Blueprint-v3 Bible Charter

This repository runs on a Windows machine (`D:\Projects\SahayakAI`) with **Blueprint v3** as the single authoritative product and architecture specification:
1. [`docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md`](docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md)
2. [`docs/blueprint-v3/SahayakAI_Architecture_Decision_Register.md`](docs/blueprint-v3/SahayakAI_Architecture_Decision_Register.md)
3. [`docs/blueprint-v3/reference/SahayakAI_Blueprint.md`](docs/blueprint-v3/reference/SahayakAI_Blueprint.md) *(preserved safety, child-protection, equality, and verification commitments)*

> **Historical Note:** Prior V2 planning files (`WORK_PLAN.md`, `sahayakai_core_architecture_pivot_spec.md`) are superseded whenever they conflict with Blueprint v3. Follow [`docs/handoffs/README.md`](docs/handoffs/README.md) for active 3-track parallel ownership.

---

## 1. Role & Directory Ownership

| Track / Agent | Role | Strictly Owned Paths |
|---|---|---|
| **Track 1 — Antigravity (Local)** | Backend Core, Security Containment, Exact Economics/Dated Cash, Decision Receipt Contract, OpenAPI/TS Sync | `backend/**`, `frontend/src/api/schema.d.ts`, `features.yaml`, `.github/**`, `docs/handoffs/**`, `AGENTS.md`, `WORK_PLAN.md` |
| **Track 2 — Contributor 2** | Frontend No-Write Bridge (`OPS-01`), Audience Gate (`CASE-05`), Shared-Phone Privacy (`DATA-03/05`), Gate 2 E2E | `frontend/src/**` *(except `src/api/schema.d.ts`)*, `frontend/e2e/**` |
| **Track 3 — Contributor 3** | Policy Provenance (`EVID-07/10`), 5-Catchment Evidence, Domain Pack Hindi/SVANidhi Parity, Kurnool/Roman Oracles, Honest Evals/Docs | `policy_corpus/**`, `domain_packs/**`, `evals/**`, `contracts/blueprint-v3/**`, `tools/**`, `docs/blueprint-v3/regional-evidence-register.v1.json`, `README.md`, `ARCHITECTURE.md` |

- **Equal-Quality Language Sequencing (`LANG-01`):** Ship **Telugu (`te`)**, **Hindi (`hi`)**, and **English (`en`)** first to full end-to-end quality (never menu-only localization); keep `ENABLE_BETA_LANGUAGES: false` strictly enforced server- and client-side until each additional language passes the same bar.
- **Never hand-edit generated contracts:** `backend/openapi.json` is exported from FastAPI (`scripts/export_openapi.py`), and `frontend/src/api/schema.d.ts` is generated from `backend/openapi.json` (`npm run generate:api`).

---

## 2. Git Hygiene Rules

- **NEVER run `git add -A` or `git add .`.** Always use explicit path-scoped staging (`git add backend/...`, `git add frontend/...`, etc.).
- **NEVER commit `.env`** or any provider API keys (`.env.example` must always keep blank keys and `mock` defaults).
- Keep commits small and scoped to one session/milestone so diffs and reviews stay crisp.

---

## 3. Shared Local Services & Port Map

One shared database and backend instance serves local development and testing:

| Port | Service | Command / Notes |
|---|---|---|
| `5432` | PostgreSQL 16 + `pgvector` (`sahayakai-postgres`) | `docker compose up -d postgres`. Do not spin up a second Postgres container. |
| `8000` | FastAPI Backend (`http://127.0.0.1:8000`, `--reload`) | `Set-Location backend; .\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000`. Reads repo-root `.env` (live Gemini 5-slot stack active locally; `pytest` isolated to `mock`). |
| `5173` | Vite Dev Server (`http://127.0.0.1:5173`) | `Set-Location frontend; npm run dev` |
| `4173` | Vite Preview / Playwright E2E (`http://127.0.0.1:4173`) | Used by `npm run preview` and `npx playwright test`. |

---

## 4. OpenAPI Contract Sync Protocol

1. **Backend change:** Update FastAPI routes/schemas, export `backend/openapi.json` (`.\.venv\Scripts\python.exe scripts/export_openapi.py`), verify with `--check`.
2. **Frontend sync:** Run `npm run generate:api` inside `frontend/` to regenerate `src/api/schema.d.ts`, then update `src/api/client.ts` and UI components.
3. **Zero drift:** Both `export_openapi.py --check` and `git diff --exit-code src/api/schema.d.ts` after `npm run generate:api` must pass before committing.
