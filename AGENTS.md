# SahayakAI — Dual-Agent Collaboration Charter

This repository runs a two-agent workflow on the same Windows machine (`D:\Projects\SahayakAI`). Respect strict directory ownership, shared port allocation, and contract sync rules at all times.

---

## 1. Directory Ownership Matrix

| Agent | Role | Owned Paths (Read/Write) | Forbidden Edits |
|---|---|---|---|
| **Codex** | UI/UX & Frontend PWA | `frontend/**` (except manual edits to `frontend/src/api/schema.d.ts`) | `backend/**`, `domain_packs/**`, `policy_corpus/**`, `evals/**`, `features.yaml`, `docker-compose.yml`, `.github/**`, `.env` |
| **Antigravity** | Backend, Engines, DB/RLS, Evals & Infra | `backend/**`, `domain_packs/**`, `policy_corpus/**`, `evals/**`, `features.yaml`, `docker-compose.yml`, `.github/**`, root docs | `frontend/**` (except running read-only verification checks or `npm run generate:api` if requested) |

- **No cross-boundary edits.** If Codex needs a new endpoint, field, domain pack property, or feature flag, Codex must write a concise **Backend Contract Request** (endpoint path, method, request/response JSON shape, and status codes) instead of editing `backend/`.
- **Never hand-edit generated contracts:** `backend/openapi.json` is exported from FastAPI, and `frontend/src/api/schema.d.ts` is generated from `backend/openapi.json`.

---

## 2. Git Rules on the Shared Checkout

- **NEVER run `git add -A` or `git add .`.** Always use path-scoped staging:
  - Codex: `git add frontend/` (or explicit file paths under `frontend/`)
  - Antigravity: `git add backend/ domain_packs/ policy_corpus/ evals/ features.yaml ...`
- **NEVER commit `.env`** or any provider API keys.
- Keep commits small and scoped to one agent's boundary so diffs and reverts remain clean.

---

## 3. Shared Local Services & Port Map

One shared database and backend instance serves both agents and the browser:

| Port | Service | Owner | Notes |
|---|---|---|---|
| `5432` | PostgreSQL 16 + `pgvector` (`sahayakai-postgres`) | **Antigravity** | Managed via `docker compose up -d postgres`. Do not spin up a second Postgres container. |
| `8000` | FastAPI Backend (`http://127.0.0.1:8000`, `--reload`) | **Antigravity** | Serves `/v1/*`, `/health`, and `/docs`. Do not launch duplicate `uvicorn` servers from `frontend/`. |
| `5173` | Vite Dev Server (`http://127.0.0.1:5173`) | **Codex** | Run `npm run dev` inside `frontend/`. |
| `4173` | Vite Preview / Playwright E2E (`http://127.0.0.1:4173`) | **Codex** | Used by `npm run preview` and `npx playwright test`. |

---

## 4. OpenAPI Contract Sync Protocol

1. **Backend change:** Antigravity updates FastAPI routes/schemas, exports `backend/openapi.json` (`.\.venv\Scripts\python.exe scripts/export_openapi.py`), verifies with `--check`, and commits it.
2. **Frontend sync:** Codex runs `npm run generate:api` inside `frontend/` to regenerate `src/api/schema.d.ts`, then updates `src/api/client.ts` and UI components.
3. **CI parity:** Both `backend/openapi.json` (`export_openapi.py --check`) and `frontend/src/api/schema.d.ts` (`git diff --exit-code src/api/schema.d.ts` after `generate:api`) must have zero drift.
