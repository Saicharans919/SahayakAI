# Track 2 Handoff: Canonical Model-Backed Founder Planner Contract

**Branch:** `track1/founder-planner-service` (branched cleanly from `main`)  
**Wire Contract Version:** `founder-planner-ui-v1` (exact 1:1 parity with `ca153be:frontend/src/features/cofounder_context/planner-ui-contract.ts`)  
**Pinned Model Candidate:** `gemini-3.5-flash-lite` (no alias substitution, no Ollama, no fabricated fallback)  
**Activation Status:** All gates **default OFF** (`false`) in `Settings` and `.env.example`. Speech migration `0009` remains paused; Render gates (`auth_test_records.py`) are untouched; Alembic head remains `0006_written_quotes_and_barriers`.

---

## 1. Endpoints & Required Headers

All endpoints live under `/v1/cofounder/planner` and return `Cache-Control: no-store` / `private, no-store`:

| Method | Path | Request Schema | Response Schema | Notes |
|---|---|---|---|---|
| `GET` | `/v1/cofounder/planner/status` | — | `FounderPlannerStatusResponse` | Flags, pinned model ID, sanitized `real_calls_observed` / `mock_calls_observed` / `failed_calls_observed`. |
| `POST` | `/v1/cofounder/planner/turn` | `PlannerRequest` | `PlannerTurn` | **Exact `admitPlannerTurn` key set** (`version`, `turn_id`, `case_ref`, `locale`, `stage`, `reply`, `evidence`, `unknowns`, `interaction`). Zero DB writes. |
| `GET` | `/v1/cofounder/planner/cases/{case_id}` | — | `FounderPlannerCaseDetail` | Owner + `permission_epoch` isolated. Returns statements, hypotheses, evidence provenance, checked calculations, 12-phase `establishment_roadmap`, `decision_receipt`, `latest_turn`, and `telemetry`. |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/edit` | `FounderPlannerEditRequest` | `FounderPlannerCaseDetail` | Optimistic lock (`expected_revision`, `expected_snapshot_id`). Scoped invalidation preserves independent skills/buyer notes and marks only dependent roadmap phases `stale` with a `blocked` re-check task. |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/review-save` | `FounderPlannerReviewSaveRequest` | `FounderPlannerReviewSaveResponse` | Requires `founder_confirmed: true`, optimistic lock, and write gate. Saves into existing `venture_cases` + `venture_case_revisions` + `audit_events` under RLS (zero new tables). Idempotent via `operation_id`. |

### Required Headers

- Auth: Existing cookie session (`sahayak_session` + `X-CSRF-Token`) or Bearer JWT when `REQUIRE_COOKIE_SESSION_AUTH=false`.
- `X-Sahayak-Audience`: `adult` (explicit `child` / `unknown` fail closed with `403 AUDIENCE_RESTRICTED`).
- `X-Sahayak-Purpose-Grant`: omit/allow; `denied`/`revoked`/`none`/`false`/`0` fail closed with `403 PURPOSE_GRANT_DENIED`.
- `X-Sahayak-Input-Classification`: **`synthetic_dev_only`** required whenever `FOUNDER_PLANNER_LIVE_MODEL_ENABLED=true` and `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA=false` (otherwise `403 REAL_FOUNDER_DATA_BLOCKED`).

---

## 2. Exact Track 2 Contract Parity (`ca153be`)

`POST /v1/cofounder/planner/turn` matches `admitPlannerTurn` in `frontend/src/features/cofounder_context/planner-ui-contract.ts`:

- `PlannerCaseRef`: exact 4 fields `{case_id, snapshot_id, revision, as_of}` (`revision >= 1`, `as_of` = `YYYY-MM-DD`, fresh `snapshot_id` every turn).
- `PlannerEvidence`: exact 5 fields `{id, status, label, source_ref, checked_on}`:
  - `reviewed_source`: ONLY admitted records from `policy_corpus/knowledge/guidance_v1.json` (real `source_ref`, `checked_on <= as_of`).
  - `founder_reported`: `source_ref: null`, `checked_on: null`.
  - `unknown`: `source_ref: null`, `checked_on: null`.
  - Unverified policy seeds (`PENDING_QA2_PDF_HASH`) and paused `PMEGP_KVIC_STATUS` are **never** promoted to `reviewed_source`; they are exposed on `/cases/{case_id}` as `unverified_lead` / `stale_or_paused`.
- `PlannerInteraction`: discriminated on `kind`:
  - `question`: exact `{kind, id, text}` (single semantic question, at most one `?`).
  - `options`: exact `{kind, options}` (`1..2` distinct hypotheses, each grounded in `evidence_refs` and/or `unknowns`).
  - `task`: exact `{kind, task}` (one checked or `blocked` next action; `blocked` always carries non-empty `unknowns`).
- `PlannerTurn` enforces zero control/bidi chars, exact NFC/length bounds, no dangling `evidence_refs`, and native-script output for `en`, `te`, `hi`.

---

## 3. Transparent Errors & Bounded Retry Handling

When a turn fails, the server **never** mutates stored case state and **never** substitutes a fabricated fallback. UI should keep the founder's exact retryable request:

```json
{
  "error_code": "PLANNER_PROVIDER_UNAVAILABLE",
  "message": "<localized EN/TE/HI message>",
  "retryable": true,
  "requested_model": "gemini-3.5-flash-lite",
  "attempts": 3,
  "provider_status": 503,
  "state_mutated": false
}
```

| HTTP | `error_code` | Meaning / UI Behavior |
|---|---|---|
| `403` | `AUDIENCE_RESTRICTED` / `PURPOSE_GRANT_DENIED` / `REAL_FOUNDER_DATA_BLOCKED` | Gate blocked; do not retry blindly. |
| `404` | `PLANNER_UNAVAILABLE` / `PLANNER_CASE_NOT_FOUND` | Feature flag off, or case belongs to another owner/epoch. |
| `409` | `PLANNER_STALE_STATE` / `PLANNER_CASE_INACTIVE` / `OPERATION_CONFLICT` | Reload `GET /cases/{case_id}` to sync `case_ref` before continuing. |
| `422` | `PLANNER_PRIVATE_DATA_DETECTED` | Prompt founder to remove phone/Aadhaar/PAN/OTP/bank/URL details (no model call sent). |
| `502` | `PLANNER_OUTPUT_MALFORMED` / `PLANNER_OUTPUT_REJECTED` | Output failed safety/contract checks after bounded repair; safe to retry. |
| `503` | `PLANNER_PROVIDER_UNAVAILABLE` / `PLANNER_LIVE_MODEL_DISABLED` / `EMERGENCY_STOP_ACTIVE` | Provider outage after bounded retries (max 3 attempts), live gate off, or stop switch active. |
| `504` | `PLANNER_PROVIDER_TIMEOUT` | Upstream timeout after bounded retries; safe to retry. |

---

## 4. Downstream Handoff (`225565a` Alignment)

`POST /v1/cofounder/planner/cases/{case_id}/review-save` persists ONLY founder-reviewed metadata into existing `venture_cases` (supporting optional `link_existing_venture_id`) and returns `downstream_handoff` containing:

- `decision_receipt_request` → ready for `POST /v1/decisions/receipt`
- `scenario_estimate_request` → ready for `POST /v1/finance/scenario-estimate` (when cash inputs exist)
- `policy_screen_category` + `policy_screen_facts` → ready for `POST /v1/policy/screen-all`
- `rehearsal_bridge_seed` → ready for `POST /v1/decisions/rehearsal-bridge`
- `next_practical_action`, `rules_to_verify`, `open_unknowns`
- Hard flags: `committed_money_or_order: false`, `requires_separate_approval: true`.

---

## 5. Known Open Finding (Honest Disclosure)

In live `gemini-3.5-flash-lite` testing (`backend/scripts/run_live_planner_acceptance.py`), the model reliably handled EN/TE/HI + Romanized/mixed input, adapted to equipment contradictions (tailor without a machine), respected zero-capital mode, returned 12-phase roadmaps, and respected unverified evidence. However, when founders described multi-day cash schedules purely in free text (`kirana_hi_hinglish`, `dairy_en_operating`), the model did not always emit structured `dated_cash_events` in `fact_updates`, so deterministic `dated_cash` shortfall math only fired when structured events were emitted (verified deterministically in `tests/contract/test_founder_planner.py`). Track 2 can optionally offer a structured dated-cash entry helper feeding `/edit` when exact schedule math is needed.

---

## 6. Generated Contracts & Sync Verification

- Backend OpenAPI exported to `backend/openapi.json` (`scripts/export_openapi.py --check` passed).
- Frontend TS definitions regenerated in `frontend/src/api/schema.d.ts` (`npm run generate:api` passed).
- No files in `frontend/src/features/**`, `frontend/e2e/**`, `policy_corpus/**`, `domain_packs/**`, or `evals/**` were modified.
