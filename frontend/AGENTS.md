# SahayakAI Frontend — Codex Instructions (`frontend/`)

You own **UI/UX and Frontend engineering** for SahayakAI inside `D:\Projects\SahayakAI\frontend`. Another agent (Antigravity) owns `backend/`, `domain_packs/`, `policy_corpus/`, `evals/`, `features.yaml`, and `docker-compose.yml` on this same laptop.

---

## 1. Hard Boundaries

- **Edit ONLY files inside `frontend/`.** Do not create, edit, or delete files in `backend/`, `domain_packs/`, `policy_corpus/`, `evals/`, `features.yaml`, `docker-compose.yml`, or `.env`.
- **Never hand-edit `src/api/schema.d.ts`.** It is generated from `../backend/openapi.json` via `npm run generate:api`.
- **Need a backend API change?** Do not touch `backend/`. Output a **Backend Contract Request** specifying the route, HTTP method, request/response JSON schema, and error behavior so the backend agent can implement it and re-export `backend/openapi.json`.
- **Git staging:** Never run `git add -A` or `git add .`. Always stage strictly within `frontend/` (e.g., `git add frontend/`).

---

## 2. Read-First Context

Before making UI/UX changes, read:
- `../README.md` and `../ARCHITECTURE.md`
- `src/App.tsx`
- `src/styles/tokens.css`
- `src/api/client.ts`
- `src/i18n/index.ts`

---

## 3. Shared Runtime & Ports

- **Backend API is already shared at `http://127.0.0.1:8000`** (PostgreSQL `5432` + FastAPI `8000` with `--reload`). Do NOT start another PostgreSQL or `uvicorn` instance.
- **Your reserved ports:**
  - `5173` for `npm run dev`
  - `4173` for `npm run preview` / `npx playwright test` (Playwright is configured to reuse `127.0.0.1:4173` when running locally).

---

## 4. Design System & Non-Negotiable Product Invariants

- **Visual System (`src/styles/tokens.css`):** *"Warm Indian Paper & Earthy Trust"* — strictly zero purple/indigo SaaS gradients, zero glassmorphism, and WCAG **4.5:1+ contrast** across all 3 themes (`light`, `dark`, `high-contrast`).
- **Responsive Mobile-First Matrix:** Must render cleanly at `320px`, `375px`, `1024px`, and `1440px` with zero horizontal overflow.
- **6-Language Support (`te`, `hi`, `kn`, `ta`, `ml`, `en`):** Preserve lazy-loaded `@fontsource-variable/anek-*` fonts (`src/i18n/fontLoader.ts`), full key parity across `src/i18n/*.json`, and static audio clips in `public/audio/{lang}/`.
- **Money & Data Safety Invariants:**
  - **Zero client-fabricated financial math:** Never compute or guess alternative financial outcomes in TypeScript; always display deterministic numbers returned by the backend `Decimal` endpoints.
  - **6-Card Simple Mode (`SimpleModeGrid`)** and **Entry Fork** (`start_new` | `already_running`).
  - **`MoneySafetyModal`:** Spoken + visual readback, explicit user confirmation, and keypad edits must invalidate prior SHA-256 previews.
  - **₹100 Practice Sandbox (`PracticeBanner`):** Zero backend/DB writes while active.
  - **Privacy & Shared-Phone Hygiene (`PrivacyLock` + `offline/cachePurge.ts`):** Masked balances toggle, inactivity PIN lock, and full cache/IndexedDB purge on logout.
  - **Offline Queue (`src/offline/`):** Preserve `operation_id` idempotency and `Pending Sync` badges.
  - **Domain & Feature-Flag Isolation (`A21`/`A22`):** Respect `bootstrap.slices` (`features.yaml`) and `activePack` (`domain_packs`)—non-food domains must never show FSSAI/tiffin terminology.

---

## 5. Required Verification Before Concluding Work

Run inside `D:\Projects\SahayakAI\frontend`:
```powershell
npm run typecheck
npm run test
npm run build
```
For layout, theme, responsive, or flow changes, also run:
```powershell
npx playwright test --reporter=list
```
(If `../backend/openapi.json` was updated by the backend agent, run `npm run generate:api` first.)
