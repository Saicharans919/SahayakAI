# Track 2 Handoff: Canonical Model-Backed Founder Planner Contract (C2-Hardened)

**Branch:** `track1/founder-planner-service`  
**Wire Contract Version:** `founder-planner-ui-v1` (exact 1:1 parity with `ca153be:frontend/src/features/cofounder_context/planner-ui-contract.ts`)  
**Pinned Model Candidate:** `gemini-3.5-flash-lite` (strict `modelVersion`, `finishReason == "STOP"`, and positive `usageMetadata` verification; zero alias substitution, zero automatic retry/repair multiplication)  
**Activation Status:** All live flags **default OFF** (`false`) in `Settings` and `.env.example`. Speech migration `0009` remains paused; Render gates (`auth_test_records.py`) untouched; Alembic head remains `0006_written_quotes_and_barriers`.

---

## 1. Security & Authority Semantics (Hardened per C2 Review)

1. **Server-verified grants only (Finding 1):**
   - Caller headers (`X-Sahayak-Audience`, `X-Sahayak-Purpose-Grant`) may **only narrow or deny** access; they can never grant access.
   - Server verifies in PostgreSQL on every request:
     - live `Founder` (`erased_at IS NULL`, exact `permission_epoch`),
     - live `AuthSession` when cookie-authenticated (`revoked_at IS NULL`, `expires_at > now`, matching epoch),
     - latest `Consent(purpose="adult_audience_attested") == "granted"` (`403 AUDIENCE_NOT_ATTESTED`; **cannot** be self-granted via public `POST /v1/consents` — returns `422`),
     - latest `Consent(purpose="founder_planner_egress") == "granted"` on `/turn` (`403 PURPOSE_GRANT_REQUIRED`; grantable/revocable via `POST /v1/consents`).
   - Caller-supplied `X-Sahayak-Input-Classification` header is **removed** as authorization. When `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA=false`, live calls require `APP_ENV in ("development", "test")` and exact membership in the server-owned `PERMITTED_SYNTHETIC_DEV_INPUTS` allowlist (`403 REAL_FOUNDER_DATA_BLOCKED`).
2. **No auto-promotion of model extractions (Finding 2):**
   - `/turn` stores only the founder's exact verbatim utterance (`provenance: "founder_verbatim"`).
   - Model-extracted `fact_updates`, `dated_cash_*`, `business_category`, and `entry_mode` stay strictly in `proposed_fact_extractions` (`status: "unconfirmed_model_suggestion"`), `suggested_category`, and `suggested_entry_mode`.
   - Deterministic `blueprint_cash`, `dated_cash`, `policy/evaluator`, and `DecisionReceiptV1` run **only** on founder-confirmed edits (`provenance: "founder_confirmed_edit"`).
   - Explicit confirmation happens via `POST /v1/cofounder/planner/cases/{case_id}/edit` (`confirm_draft_ids`, `reject_draft_ids`, `confirm_business_category`, `confirm_entry_mode`, `confirm_financing_requested`, `dated_cash_opening_paise`, `dated_cash_events`, `updates`).
3. **Atomic CAS, in-flight revocation & durable idempotency (Finding 3):**
   - Case sessions are bound strictly to `(owner_id, session_id, permission_epoch)`.
   - `/turn` re-checks headers + PostgreSQL authority **after** the model returns and before committing; in-flight revocation discards the output (`401`/`403`/`503`).
   - Both `/turn` and `/edit` commit via atomic compare-and-set on `(owner_id, session_id, epoch, revision, snapshot_id)`. Concurrent races return `409 PLANNER_CONCURRENT_MODIFICATION`.
   - `POST /review-save` requires `operation_id` and enforces durable transactional idempotency in PostgreSQL (`lock_owner_ledger` + `audit_events` `founder_planner_reviewed_save` + `save_digest`), surviving process restarts and cleared memory.
4. **Strict provider verification & single-attempt hold (Finding 4):**
   - **Zero automatic retries or repair calls** — 1 user turn triggers at most 1 outbound HTTP call.
   - Missing `modelVersion`, mismatched `modelVersion != pinned_model`, `finishReason != "STOP"`, or missing/non-positive `usageMetadata` all fail closed with a clear `502` hold (`state_mutated: false`).
   - Durable per-case (`FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE=12`) and per-owner-hour (`FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR=30`) attempt budgets are reserved transactionally in `audit_events` **before** dispatching any outbound request (`429 PLANNER_ATTEMPT_BUDGET_EXHAUSTED`).

---

## 2. Endpoints

| Method | Path | Request | Response |
|---|---|---|---|
| `GET` | `/v1/cofounder/planner/status` | — | `FounderPlannerStatusResponse` |
| `POST` | `/v1/cofounder/planner/turn` | `PlannerRequest` | `PlannerTurn` (exact `founder-planner-ui-v1` 9-key wire shape) |
| `GET` | `/v1/cofounder/planner/cases/{case_id}` | — | `FounderPlannerCaseDetail` (includes `proposed_fact_extractions` + `suggested_*`) |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/edit` | `FounderPlannerEditRequest` | `FounderPlannerCaseDetail` |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/review-save` | `FounderPlannerReviewSaveRequest` (`operation_id` required) | `FounderPlannerReviewSaveResponse` |

### Transparent Hold Error Shape (`429` / `502` / `503` / `504`)

```json
{
  "error_code": "PLANNER_MODEL_MISMATCH",
  "status": "hold",
  "message": "<localized EN/TE/HI message>",
  "retryable": false,
  "requested_model": "gemini-3.5-flash-lite",
  "observed_model": "gemini-2.5-flash-lite",
  "finish_reason": null,
  "attempts": 1,
  "budget_remaining": null,
  "provider_status": 200,
  "state_mutated": false
}
```
