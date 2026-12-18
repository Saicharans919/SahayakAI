# SahayakAI Frontend — Engineering & Review Guide (`frontend/`)

Antigravity builds the frontend PWA (`D:\Projects\SahayakAI\frontend`) according to [`../WORK_PLAN.md`](../WORK_PLAN.md); Codex acts as independent UI/UX & safety reviewer after milestone completion.

---

## 1. Contract & Git Rules

- **Never hand-edit `src/api/schema.d.ts`.** Regenerate from `../backend/openapi.json` via `npm run generate:api`.
- **Do NOT inject default `X-*-Model: mock` headers** on normal founder requests in `src/api/client.ts` — let the shared backend (`http://127.0.0.1:8000`) use its configured `.env` Gemini stack unless explicitly overridden inside `/qa`.
- **Git staging:** Never run `git add -A` or `git add .`. Stage explicit paths only.

---

## 2. Read-First Context

- `../WORK_PLAN.md` (active session breakdown & acceptance gates)
- `../README.md` and `../ARCHITECTURE.md`
- `src/App.tsx`, `src/styles/tokens.css`, `src/api/client.ts`, `src/i18n/index.ts`

---

## 3. Shared Runtime & Ports

- Shared Backend API: `http://127.0.0.1:8000` (PostgreSQL `5432` + FastAPI `8000` `--reload`). Do not launch duplicate Postgres or `uvicorn` instances.
- Frontend ports: `5173` (`npm run dev`) and `4173` (`npm run preview` / `npx playwright test`).

---

## 4. Design System, Language Scope & Safety Invariants

- **Visual System (`src/styles/tokens.css`):** *"Warm Indian Paper & Earthy Trust"* — zero purple/indigo SaaS gradients, zero glassmorphism, WCAG **4.5:1+ contrast** across **Light, Dark, and High-Contrast** themes.
- **Responsive Matrix:** Clean layout with zero horizontal overflow at `320px`, `375px`, `1024px`, and `1440px`; minimum 48×48 px touch targets (56 px keypad, 64 px main mic).
- **Tier-1 Languages (`te`, `hi`, `en`) Zero-Leakage Rule:**
  - Zero `const isTe = language === "te"` binary ternaries or hardcoded Telugu/English strings in components.
  - Every UI label, caption, summary, and error message must come from `src/i18n/{te,hi,en}.json` or localized backend fields.
  - Script fonts must switch reliably via high-specificity `html[lang="..."]` rules with `@fontsource-variable/anek-{telugu,devanagari,latin}`.
  - Keep `kn`, `ta`, `ml` valid under *"More languages (Beta)"* so existing tests stay green.
- **Money, Voice & Privacy Safety Invariants:**
  - **Zero client-fabricated financial math:** Render deterministic backend `Decimal` figures.
  - **`MoneySafetyModal`:** Spoken + visual readback; every edit increments revision and invalidates prior SHA-256 `preview_hash`; synchronous single-flight commit guard with one `operation_id`; never show a receipt without matching server `committed=true` + `transaction_id`.
  - **₹100 Practice Sandbox:** Strictly memory-only, zero DB/sync/preference writes.
  - **Shared-Phone Privacy (`PrivacyLock` + `cachePurge.ts`):** Masked amounts cover UI, accessible labels, captions, and replay; inactivity lock; verified logout purge across storage/IndexedDB/Cache Storage.
  - **Domain & Feature-Flag Isolation (`A21`/`A22`):** Honor `bootstrap.slices` and `activePack`; non-food domains never mention FSSAI/tiffins.

---

## 5. Required Verification Commands

Run inside `D:\Projects\SahayakAI\frontend`:
```powershell
npm run typecheck
npm run test
npm run build
npx playwright test --reporter=list
```
(When `../backend/openapi.json` changes, run `npm run generate:api` first and verify zero drift.)
