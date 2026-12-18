# SahayakAI — Full-Stack Build & Review Charter

This repository runs on a Windows machine (`D:\Projects\SahayakAI`) using **Antigravity as the Full-Stack Builder** (`backend/` + `frontend/`) across scoped sessions defined in [`WORK_PLAN.md`](WORK_PLAN.md), followed by **Codex as the Independent Reviewer & UI/UX Auditor**.

---

## 1. Role & Directory Ownership

| Agent | Role | Scope |
|---|---|---|
| **Antigravity** | Full-Stack Builder (Backend, Engines, DB/RLS, Frontend PWA, Evals & Infra) | `backend/**`, `frontend/**`, `domain_packs/**`, `policy_corpus/**`, `evals/**`, `features.yaml`, `docker-compose.yml`, `.github/**`, root docs |
| **Codex** | Independent Reviewer & UI/UX Auditor | Read-only audit across `frontend/**` and contract boundary after milestones complete (or explicitly assigned polish tasks) |

- **Active Roadmap:** Follow [`WORK_PLAN.md`](WORK_PLAN.md) one session at a time (`Session 1` → `Session 4`, then `Session 5` Codex Review).
- **Tier-1 Language Priority:** Ship **Telugu (`te`)**, **Hindi (`hi`)**, and **English (`en`)** at 100% native quality (zero mixed-language text, crisp Anek script fonts, full voice + UI parity) first; keep `kn`, `ta`, `ml` intact and non-breaking under *"More languages (Beta)"* until post-MVP expansion.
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
