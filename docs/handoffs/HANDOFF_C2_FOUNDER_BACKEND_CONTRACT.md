# C2 Contract Handoff — Real SahayakAI Founder Backend (on `origin/main` `9497ccab`)

> **Branch:** `track1/real-founder-planner-backend` (parent: `9497ccabf0353c8520dfa134e02c462a39fc33a9`).
> Canonical machine-readable contracts (preserving `origin/main` linked-order endpoints alongside all founder planner routes):
> - [`backend/openapi.json`](../../backend/openapi.json) (exported via `backend/scripts/export_openapi.py --check`)
> - [`frontend/src/api/schema.d.ts`](../../frontend/src/api/schema.d.ts) (regenerated via `npm run generate:api`)

---

## 0. Approved Configuration & Consent Requirements for Genuine Gemini Execution

> **Never commit `.env`, API keys, or secrets.** Configure these values strictly in your runtime environment:

| Setting | Required Value | Notes |
|---|---|---|
| `APP_ENV` | `development` / `staging` / `production` | Must match deployment environment (`test` only for automated tests). |
| `FOUNDER_PLANNER_ENABLED` | `true` | Enables `/v1/cofounder/planner/*` routes. |
| `FOUNDER_PLANNER_LIVE_MODEL_ENABLED` | `true` | Enables genuine Gemini calls (fails closed with `503` when `false`). |
| `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA` | `true` | Enables normal authenticated founder conversations (not restricted to synthetic scenarios). |
| `FOUNDER_PLANNER_PINNED_MODEL` | `gemini-3.5-flash-lite` | Exact pinned Gemini model ID matching `^gemini-[0-9]+(?:\.[0-9]+)*-[a-z0-9-]+$` (never aliases, Ollama, or mock). Live receipts recorded with `gemini-3.5-flash-lite`. |
| `GEMINI_API_KEY` | *(runtime secret, never committed)* | Provisioned privately outside git. Missing key returns `503 PLANNER_CREDENTIALS_MISSING`. |
| `EMERGENCY_STOP_EGRESS` | `false` | Kill switch for outbound model calls (`true` returns `503`). |
| `EMERGENCY_STOP_WRITES` | `false` | Kill switch for `review-save` and `transition-to-management` (`true` returns `503`). |
| `REQUIRE_COOKIE_SESSION_AUTH` | `true` | Enforces cookie session auth in production-like environments (`review-save` and `transition-to-management` always require cookie + CSRF). |
| `REQUIRE_EXPLICIT_AUDIENCE_GATE` | `true` | Enforces `X-Sahayak-Audience: adult` header gate. |
| `FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE` | `12` | Durable PostgreSQL per-case attempt cap. |
| `FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR` | `30` | Durable PostgreSQL per-owner hourly attempt cap. |
| `DATABASE_URL` | *(non-superuser `sahayak_app` DSN)* | Enforces PostgreSQL RLS at runtime. |

- **Database migrations:** Alembic head remains `0006_written_quotes_and_barriers` (no new migration required). Run `python -m alembic upgrade head` and `python scripts/apply_hardening_sql.py` on any fresh database. Persistence uses existing RLS-protected `venture_cases`, `venture_case_revisions`, `audit_events`, `auth_sessions`, and `consents` tables.
- **Consent & audience gating:**
  1. `adult_audience_attested` is **strictly server-provisioned** (caller self-grant via `POST /v1/consents` returns `422`). Required on all planner routes.
  2. `founder_planner_egress` is explicitly granted by the founder via `POST /v1/consents` (`{"purpose": "founder_planner_egress", "policy_version": "2025-11-13", "action": "grant"}`). Required for `/turn` and `/review-save`; **not** required for `/saved-cases`, `/resume`, or `/transition-to-management`.
- **Stage & language continuity:** Free-text `action.kind: "message"` is accepted at **every** stage (`discover`, `compare`, `establish`, `finance`, `first_customer`, `launch`, `operate`) and after **any** prior turn (`question`, `options`, `task`, `edit`, `resume`). Switching `locale` (`en` | `te` | `hi`) mid-conversation or on `/resume` preserves the same `case_ref.case_id` / `venture_id`, confirmed facts, withdrawals, and refusal-to-borrow state without restarting.
- **Preserved `origin/main` (`9497ccab`) endpoints:** Linked-order workspace endpoints (`/v1/venture-cases/{venture_id}/orders`, `/v1/venture-cases/{venture_id}/orders/{order_id}`) remain intact in `backend/openapi.json` and `frontend/src/api/schema.d.ts`.

---

## 1. Authentication, Headers & Consent Onboarding

All founder planner and venture-case endpoints require an authenticated founder session (`Cache-Control: private, no-store` on every response):

| Requirement | Header / Cookie | Notes |
|---|---|---|
| Session cookie | `sahayak_session` (`HttpOnly`, `SameSite=Lax`) | Issued by `POST /v1/auth/register` or `POST /v1/auth/login`. **Cookie auth is required** for `review-save` and `transition-to-management`. |
| CSRF double-submit | Cookie `sahayak_csrf` + Header `X-CSRF-Token` | Required on all mutating (`POST`/`PATCH`/`DELETE`) cookie-authenticated calls. |
| Audience gate | Header `X-Sahayak-Audience: adult` | `child`, `unknown`, or invalid values fail closed with `403 AUDIENCE_RESTRICTED`. |
| Language | Header `Accept-Language: en \| te \| hi` | Planner requests also carry explicit `locale` in body; switching `locale` mid-case or on resume works without restarting. |

### Server-Verified Consent Onboarding (`POST /v1/consents`)

**Security invariant:** Callers **cannot** self-grant `"adult_audience_attested"` via `POST /v1/consents` (doing so returns `422`). It is strictly server-provisioned inside the operator/account attestation flow. Callers grant `"founder_planner_egress"` via `POST /v1/consents`:

```json
POST /v1/consents
{
  "purpose": "founder_planner_egress",
  "policy_version": "2025-11-13",
  "action": "grant"
}
```
- `GET /saved-cases`, `POST /ventures/{venture_id}/resume`, and `POST /ventures/{venture_id}/transition-to-management` require server-verified `adult_audience_attested` (they do **not** require `founder_planner_egress`, since no LLM call occurs).
- `POST /v1/cofounder/planner/turn` and `POST /v1/cofounder/planner/cases/{case_id}/review-save` require both server-verified `adult_audience_attested` and `founder_planner_egress`.

---

## 2. Complete Route Table

| Method | Path | Request Schema | Response Schema | Purpose |
|---|---|---|---|---|
| `GET` | `/v1/cofounder/planner/status` | — | `FounderPlannerStatusResponse` | Check `planner_enabled`, `live_model_enabled`, `pinned_model`, `real_founder_data_allowed`, kill switches, call counters. |
| `POST` | `/v1/cofounder/planner/turn` | `PlannerRequest` | `PlannerTurn` (`founder-planner-ui-v1`) or hold JSON (`502`/`503`/`504`/`429`) | Run one single-attempt Gemini turn. Supports `action.kind`: `"start"`, `"answer"`, `"consider"`, `"review_task"`, and **NEW `"message"`**. |
| `GET` | `/v1/cofounder/planner/cases/{case_id}` | — | `FounderPlannerCaseDetail` | Read full session-bound case state, statements, draft extractions, hypotheses, 12-phase roadmap, decision receipt, telemetry. |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/edit` | `FounderPlannerEditRequest` | `FounderPlannerCaseDetail` | Explicit founder confirmation, rejection, withdrawal, category/mode/financing edit, or dated-cash schedule with atomic CAS. |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/review-save` | `FounderPlannerReviewSaveRequest` | `FounderPlannerReviewSaveResponse` | **Cookie+CSRF+strict JSON.** Save rev 1 (`link_existing_venture_id: null`) OR save rev 2+ on a resumed venture (`link_existing_venture_id` + optional `expected_venture_case_revision`). |
| `GET` | `/v1/cofounder/planner/saved-cases` | — | `FounderPlannerSavedCaseListResponse` | **NEW.** List persisted reviewed founder cases owned by the authenticated founder under PostgreSQL RLS. |
| `POST` | `/v1/cofounder/planner/ventures/{venture_id}/resume` | `FounderPlannerResumeRequest` | `FounderPlannerResumeResponse` | **NEW.** Rehydrate a persisted reviewed case into an active session-bound planner case (survives server restart; supports `locale` switch). |
| `POST` | `/v1/cofounder/planner/ventures/{venture_id}/transition-to-management` | `FounderManagementTransitionRequest` | `FounderManagementTransitionResponse` | **NEW. Cookie+CSRF+strict JSON.** Explicitly confirm entering business management with durable idempotency and zero financial writes. |

### Unchanged Downstream Business Management Routes (returned in `management_routes`)

- `GET /v1/venture-cases` / `GET /v1/venture-cases/{venture_id}` — owner + venture RLS case view.
- `GET /v1/venture-cases/{venture_id}/reviewed-plan` — unchanged `VentureReviewedPlanResponse` (`saved_venture_revision: 1`, `stale: true` automatically when `current_venture_revision > 1` or date changed).
- `POST /v1/venture-cases/{venture_id}/decision-receipt` — deterministic receipt bound to persisted facts & quotes.
- `GET/POST /v1/venture-cases/{venture_id}/quotes` — explicit written quotes only.
- `GET/POST /v1/ops/orders` — explicit orders only (never auto-created).
- `POST /v1/finance/scenario-estimate` — read-only deterministic estimate (`saved: false`).

---

## 3. Non-Negotiable Financial & Compatibility Invariants

- **Zero automatic financial records:** Discovery, planning, edits, `review-save` (rev 1 and rev 2+), `saved-cases`, `resume`, and `transition-to-management` **never** insert rows into `transactions`, `orders`, `order_ledger_events`, `financial_scenarios`, `venture_written_quotes`, `inventory_stock`, or `daily_actions`.
- **`PlannerTurn` (`founder-planner-ui-v1`) response shape is unchanged.** Existing C2 `admitPlannerTurn(...)` and `admitReviewedPlan(...)` validators remain 100% compatible.
- **Rev-1 vs Rev-2+ `review-save`:**
  - Rev 1 (`link_existing_venture_id: null`) writes `AuditEvent(event_type="founder_planner_reviewed_save")`, preserving `len(audits) == 1` for `GET /v1/venture-cases/{venture_id}/reviewed-plan`.
  - Rev 2+ (`link_existing_venture_id: <resumed_venture_id>`) requires the venture to match the resumed session's `persisted_venture_id`, enforces optimistic locking via `expected_venture_case_revision`, increments `venture_cases.case_revision`, appends an immutable `VentureCaseRevision` (`event_kind="planner_reviewed_update"`), and writes `AuditEvent(event_type="founder_planner_reviewed_update")`.
  - Passing any arbitrary/unresumed `link_existing_venture_id` still fails closed with `409`.
- **Single-attempt, hold-on-failure:** Provider errors return `state_mutated: false` and never auto-retry or fabricate turns.

---

## 4. Exact Request / Response Examples

### A. Free-Text Correction / Language Switch / Refusal (`POST /v1/cofounder/planner/turn`)

```json
{
  "version": "founder-planner-ui-v1",
  "locale": "en",
  "case_ref": {
    "case_id": "plan-0123456789abcdef",
    "snapshot_id": "snap-2-abcdef012345",
    "revision": 2,
    "as_of": "2027-01-02"
  },
  "action": {
    "kind": "message",
    "text": "Correction: I will not rent a shop and I refuse to borrow any loan. Show two practical home-based options."
  }
}
```
Response: exact `PlannerTurn` (`version: "founder-planner-ui-v1"`, `interaction.kind: "question" | "options" | "task"`).

### B. Provider Outage / Hold Response (`502` / `503` / `504` / `429`)

```json
{
  "error_code": "PLANNER_PROVIDER_UNAVAILABLE",
  "status": "hold",
  "message": "The planning model could not confirm a valid response right now. Placed on hold; nothing was saved.",
  "retryable": true,
  "requested_model": "gemini-2.5-flash",
  "observed_model": null,
  "finish_reason": null,
  "rejection_reason": "provider_unavailable",
  "diagnostics": { ... },
  "attempts": 1,
  "budget_remaining": 19,
  "provider_status": 503,
  "state_mutated": false
}
```

### C. List Saved Cases (`GET /v1/cofounder/planner/saved-cases`)

```json
{
  "cases": [
    {
      "venture_id": "11111111-2222-4333-8444-555555555555",
      "label": "Vijayawada Home Electrical Repair",
      "status": "active",
      "entry_mode": "challenge_idea",
      "business_category": "care_repair",
      "venture_case_revision": 1,
      "saved_plan_revision": 1,
      "planner_case_ref": {
        "case_id": "plan-0123456789abcdef",
        "snapshot_id": "snap-4-abcdef012345",
        "revision": 4,
        "as_of": "2027-01-02"
      },
      "locale": "en",
      "chosen_model_title": "Home appliance repair drop-off",
      "next_task_title": "Speak with 5 nearby households before spending",
      "work_place": "Vijayawada",
      "sell_place": "Vijayawada",
      "channel": null,
      "plan_stale": false,
      "management_transitioned": false,
      "management_transitioned_at": null,
      "created_at": "2027-01-02T05:10:00Z",
      "updated_at": "2027-01-02T05:10:00Z"
    }
  ]
}
```

### D. Resume Saved Case (`POST /v1/cofounder/planner/ventures/{venture_id}/resume`)

Request (`FounderPlannerResumeRequest`, optional fields):
```json
{
  "locale": "hi",
  "expected_venture_case_revision": 1
}
```
Response (`FounderPlannerResumeResponse`):
```json
{
  "resumed": true,
  "venture_id": "11111111-2222-4333-8444-555555555555",
  "venture_case_revision": 1,
  "saved_plan_revision": 1,
  "plan_stale": false,
  "case_detail": { "...": "FounderPlannerCaseDetail with fresh session-bound case_ref & latest_turn in requested locale" },
  "management_routes": {
    "venture_case": "/v1/venture-cases/11111111-2222-4333-8444-555555555555",
    "reviewed_plan": "/v1/venture-cases/11111111-2222-4333-8444-555555555555/reviewed-plan",
    "resume_planner": "/v1/cofounder/planner/ventures/11111111-2222-4333-8444-555555555555/resume",
    "transition_to_management": "/v1/cofounder/planner/ventures/11111111-2222-4333-8444-555555555555/transition-to-management",
    "decision_receipt": "/v1/venture-cases/11111111-2222-4333-8444-555555555555/decision-receipt",
    "quotes": "/v1/venture-cases/11111111-2222-4333-8444-555555555555/quotes",
    "orders": "/v1/ops/orders",
    "scenario_estimate": "/v1/finance/scenario-estimate"
  },
  "financial_records_created": 0,
  "committed_money_or_order": false,
  "requires_separate_approval": true
}
```
Error codes: `404 VENTURE_CASE_NOT_FOUND`, `404 PLANNER_CASE_NOT_FOUND`, `409 VENTURE_CASE_REVOKED`, `409 CASE_REVISION_CONFLICT`.

### E. Save Updated Revision (`POST /v1/cofounder/planner/cases/{resumed_case_id}/review-save`)

```json
{
  "expected_revision": 6,
  "expected_snapshot_id": "snap-6-fedcba987654",
  "expected_as_of": "2027-01-02",
  "founder_confirmed": true,
  "plan_label": "Vijayawada Home Electrical Repair",
  "operation_id": "save-rev2-001",
  "link_existing_venture_id": "11111111-2222-4333-8444-555555555555",
  "expected_venture_case_revision": 1
}
```
Response: `FounderPlannerReviewSaveResponse` with `venture_case_revision: 2`, `already_saved: false` (exact replay returns `already_saved: true`).

### F. Transition to Business Management (`POST /v1/cofounder/planner/ventures/{venture_id}/transition-to-management`)

Request (`FounderManagementTransitionRequest`):
```json
{
  "expected_venture_case_revision": 2,
  "founder_confirmed": true,
  "operation_id": "mgmt-transition-001",
  "locale": "en"
}
```
Response (`FounderManagementTransitionResponse`):
```json
{
  "transitioned": true,
  "already_transitioned": false,
  "venture_id": "11111111-2222-4333-8444-555555555555",
  "venture_case_revision": 2,
  "saved_plan_revision": 2,
  "label": "Vijayawada Home Electrical Repair",
  "status": "active",
  "locale": "en",
  "entry_mode": "challenge_idea",
  "business_category": "care_repair",
  "work_place": "Vijayawada",
  "sell_place": "Vijayawada",
  "channel": null,
  "confirmed_facts": { "skills": "Mixer, fan, and iron repair" },
  "chosen_model_title": "Home appliance repair drop-off",
  "next_practical_action": "Speak with 5 nearby households before spending",
  "open_unknowns": ["Local buyer demand not yet checked"],
  "management_routes": { "...": "BusinessManagementRoutes" },
  "financial_records_created": 0,
  "committed_money_or_order": false,
  "requires_separate_approval": true
}
```
Error codes: `403 PLANNER_SAVE_COOKIE_REQUIRED`, `422 CONFIRMATION_REQUIRED`, `404 VENTURE_CASE_NOT_FOUND`, `409 VENTURE_CASE_NOT_ACTIVE`, `409 CASE_REVISION_CONFLICT`, `409 PLANNER_REVIEW_REQUIRED`, `409 OPERATION_CONFLICT`.
