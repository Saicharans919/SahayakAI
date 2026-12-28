# Track 2 Handoff: Canonical Model-Backed Founder Planner Contract (Release-Hardened)

**Branch:** `track1/founder-planner-service`  
**Wire Contract Version:** `founder-planner-ui-v1` (unchanged 9-key shape matching `ca153be:frontend/src/features/cofounder_context/planner-ui-contract.ts`)  
**Pinned Model Candidate:** `gemini-3.5-flash-lite` (strict `modelVersion`, `finishReason == "STOP"`, non-empty content, no `promptFeedback.blockReason`, and consistent positive `usageMetadata`)  
**Activation Status:** All live flags **default OFF** (`false`) in `Settings` and `.env.example`. Speech migration `0009` remains paused; Render gates (`auth_test_records.py`) untouched; Alembic head remains `0006_written_quotes_and_barriers`.

---

## 1. Release-Gate Hardening Summary

1. **Scenario-bound synthetic approval & pre-dispatch revalidation:**
   - When `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA=false`, synthetic-only approval is bound to **one single approved synthetic scenario** (`synthetic_scenario_id`) — verifying exact `locale`, `business_category`, `entry_mode`, `financing_requested`, utterances (no cross-scenario mixing), confirmed edit `(field, value, paise_value, is_unknown, status)`, and exact `confirmed_dated_cash_schedule` (`start_date`, `confirmed_as_of`, `opening_cash_paise`, `outflows_before_inflows`, and every event's `event_date`, `label`, `kind`, `amount_paise`, `sequence`, and `inflow_authority`). Any deviation permanently taints `synthetic_approved=False` (even if later cleared) and fails closed with `403 REAL_FOUNDER_DATA_BLOCKED` before budget reservation.
   - `PinnedGeminiPlannerGateway` accepts sync or async `check_authorized` and revalidates current DB authority, consents, session, **live case `(owner, session, epoch, revision, snapshot_id, as_of, active)`**, and scenario-bound synthetic approval **immediately before `client.post(...)`** (`409 PLANNER_CONCURRENT_MODIFICATION` with `0` outbound HTTP hits on concurrent edit), then again after response before CAS.
   - Caller headers (`X-Sahayak-Audience`, `X-Sahayak-Purpose-Grant`) can only narrow/deny; `adult_audience_attested` cannot be self-granted via public `POST /v1/consents` (`422`).
2. **Strict single textual candidate, zero tools/thoughts & bounded verifiable usage:**
   - Rejects redirects (`follow_redirects=False`) and any non-`200` HTTP status (including `302`).
   - Parses outer provider HTTP envelope strictly from UTF-8 bytes (`<= 512 KiB`) rejecting duplicate JSON keys and non-finite constants (`NaN`, `Infinity`, `-Infinity`) in both outer envelope and inner candidate JSON; never echoes arbitrary provider `modelVersion` values (`observed_model` reports `"UNVERIFIED_OTHER_MODEL"` on mismatch).
   - Outbound `generationConfig` pins `candidateCount: 1` and `maxOutputTokens: 4096` with zero tools.
   - Admits ONLY a single complete pure-text candidate (`len(candidates) == 1`, `finishReason == "STOP"`, optional `content.role == "model"` — explicit `null` rejected, no `functionCalls`/`toolCalls`, no `thought: true` content parts, strict part keys `<= {"text", "thought", "thoughtSignature"}`, bounded part count and raw unstripped text length).
   - Per Google Gemini 3+ (`v1beta`) response format docs, opaque `thoughtSignature` metadata is permitted strictly as a bounded non-whitespace string (`1..32_768` raw chars) on the **final** non-thought text part (never stored, logged, or echoed).
   - Rejects missing/mismatched `modelVersion`, `promptFeedback.blockReason`, missing `totalTokenCount`, `totalTokenCount != promptTokenCount + candidatesTokenCount + thoughtsTokenCount`, out-of-bounds token counts (`prompt <= 65536`, `candidates <= 4096`, `thoughts <= 16384`), explicit `null` token-count metadata (`thoughtsTokenCount`, `toolUsePromptTokenCount`, `cachedContentTokenCount`), non-zero `toolUsePromptTokenCount`, and `cachedContentTokenCount > promptTokenCount`.
   - Rejects unsupported earnings/profit/income numbers, unverified local demand claims, and unverified scheme eligibility or license-exemption claims (EN/HI/TE).
   - Rejects duplicate option IDs (no silent rename), reused prior hypothesis IDs (`reused_option_id`), empty `evidence_refs`, omitted `unknowns` when no `reviewed_source` is cited, blocked tasks without `unknowns`, and roadmap phases lacking both `evidence_refs` and `unknowns`.
3. **Exact `(case_id, revision, snapshot_id, as_of)` consistency, IST day & non-cacheable headers:**
   - `as_of` uses trusted India-local civil date (`Asia/Kolkata`, `UTC+05:30`) and never regresses below the existing case `as_of`.
   - `/turn`, `/edit`, and `/review-save` require and enforce exact `expected_revision`, `expected_snapshot_id`, and `expected_as_of` (returning `409 PLANNER_STALE_STATE` on mismatch).
   - `review-save` requires `founder_confirmed: true` and `operation_id`, enforcing durable PostgreSQL transactional idempotency (`lock_owner_ledger` + `audit_events` + `save_digest` including `as_of`).
   - `_PrivateDeskReads` emits `Cache-Control: private, no-store`, `Pragma: no-cache`, and merged `Vary: Cookie, Authorization` on **2xx, 4xx, and 5xx** responses across `/v1/auth`, `/v1/cofounder/planner`, `/v1/venture-cases`, and `/v1/consents`.
4. **Structured dated-cash input, exact confirmed readback, revision & inflow authority:**
   - Loose `dated_cash_opening_paise` / `dated_cash_events` fields on `FounderPlannerEditRequest` are replaced by `dated_cash_schedule: PlannerDatedCashScheduleInput | None` (with `YYYY-MM-DD` `start_date` and event dates within `0..366` days, `amount_paise >= 1`), optional `expected_dated_cash_schedule_revision: int | None` optimistic concurrency guard (`409 PLANNER_STALE_STATE` on mismatch; `0` means no schedule currently stored), and `clear_dated_cash: bool = False` (cannot be combined with `dated_cash_schedule` — `422`).
   - Every `inflow` event MUST declare explicit `inflow_authority: "confirmed" | "expected"`; `outflow` and `reserve_hold` events MUST leave `inflow_authority: null` (`422` otherwise). Confirming model-extracted draft cash schedules (`confirm_draft_ids`) ALWAYS classifies model-extracted inflows as `"expected"` (never auto-promoted to `"confirmed"`).
   - `FounderPlannerCaseDetail` returns the exact confirmed readback `confirmed_dated_cash_schedule: ConfirmedDatedCashSchedule | None` with monotonic `schedule_revision` (never resets after `clear_dated_cash` + re-add), `confirmed_at_case_revision`, and `confirmed_as_of`. `review-save` binds `dated_cash_schedule_revision` into the durable idempotency `save_digest`.
   - `checked_calculations[]` (`engine_source: "dated_cash"`) runs with `inflow_authority_policy: "confirmed_only_authoritative"`: ONLY `outflow`, `reserve_hold`, and `inflow_authority: "confirmed"` inflows enter the authoritative balance, shortfall check, `daily_steps`, and downstream `scenario_estimate_request`. Excluded `"expected"` inflows are counted in `expected_inflows_excluded_count` / `expected_inflows_excluded_paise` and surfaced separately in the non-authoritative memo `projected_with_expected_inflows` (with `counted_in_confirmed_balance: false` on expected steps).
   - Existing `POST /v1/finance/scenario-estimate` and its `DatedCashScheduleInputDTO` / `DatedCashScheduleResultDTO` contract remain **unchanged** so C2 can run its separate unsaved preview without waiting on planner edits.
5. **Cash-source vs amount separation, exponent-overflow JSON & server-bound synthetic multi-turn test session:**
   - Outer provider envelope and inner candidate JSON reject non-finite constants (`NaN`, `Infinity`, `-Infinity`) AND exponent-overflow floats (`1e500`, `-1e500`).
   - `cash_pool` accepts ONLY `"business_only"` or `"includes_household"` with `paise_value: null` (`422` otherwise). Symmetrically, `available_capital` and `household_reserve` reject cash-pool keywords (`422`), require exact integer `paise_value` on `action="set"` (`422` otherwise), and forbid `paise_value` on `withdraw`/`mark_unknown`. Draft confirmations via `confirm_draft_ids` pass through the same `FactEditPatch` validator (`422 PLANNER_INVALID_DRAFT_CONFIRMATION`). `blueprint_cash` fails closed whenever `cash_pool` is not explicitly confirmed.
   - Follow-up questions must progress: repeating a prior `question.id`, near-duplicate `question.text`, or asking again for an already-known fact (`target_field` or EN/HI/TE topic cues, while still allowing distinct `cash_pool` clarification and confirmation checks) is rejected (`502 PLANNER_OUTPUT_REJECTED`).
   - Live synthetic-only turns (`enforce_synthetic_only=True`) require an active **server-bound synthetic test session** opened via `POST /v1/cofounder/planner/synthetic-session` (explicit `scenario_id`, bound to `(owner_id, session_id, permission_epoch)`, expiry `ttl_seconds`, durable Postgres `audit_events` attempt cap `max_attempts`, and exact `bound_case_id` / `bound_case_revision` / `bound_snapshot_id` / `bound_as_of` checks re-verified pre-dispatch and updated on every `/turn` and `/edit`).
   - `GET /v1/cofounder/planner/synthetic-session-status?case_id=...` returns owner/session/epoch-bound route, consent, `synthetic_session`, **`allowed_next_turn`** (exact `can_advance`, `blocked_reason`, `expected_locale`, `expected_case_ref`, unused `allowed_actions`), and verified token totals (including `thoughts_tokens` and `final_text_thought_signature_present`).

---

## 2. Endpoints

| Method | Path | Request | Response |
|---|---|---|---|
| `GET` | `/v1/cofounder/planner/status` | — | `FounderPlannerStatusResponse` |
| `POST` | `/v1/cofounder/planner/synthetic-session` | `SyntheticTestSessionCreateRequest` | `FounderPlannerSyntheticSessionStatusResponse` (`201`) |
| `DELETE` | `/v1/cofounder/planner/synthetic-session` | — | `FounderPlannerSyntheticSessionStatusResponse` |
| `GET` | `/v1/cofounder/planner/synthetic-session-status` | optional `?case_id=` | `FounderPlannerSyntheticSessionStatusResponse` |
| `POST` | `/v1/cofounder/planner/turn` | `PlannerRequest` | `PlannerTurn` (exact 9-key `founder-planner-ui-v1`) |
| `GET` | `/v1/cofounder/planner/cases/{case_id}` | — | `FounderPlannerCaseDetail` |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/edit` | `FounderPlannerEditRequest` (`expected_as_of` required) | `FounderPlannerCaseDetail` |
| `POST` | `/v1/cofounder/planner/cases/{case_id}/review-save` | `FounderPlannerReviewSaveRequest` (`expected_as_of` + `operation_id` required) | `FounderPlannerReviewSaveResponse` |

### Server-Bound Synthetic Test-Session Lifecycle & `allowed_next_turn` Contract (C2)

1. Open session: `POST /v1/cofounder/planner/synthetic-session` with `{"scenario_id": "dairy_en_operating", "ttl_seconds": 900, "max_attempts": 6}`.
2. Drive turns strictly from `allowed_next_turn.allowed_actions` using `expected_locale` and `expected_case_ref` while `allowed_next_turn.can_advance === true`.
3. Poll `GET /v1/cofounder/planner/synthetic-session-status` after each `/turn` or `/edit` (automatically tracks the session's `bound_case_id` when `?case_id=` is omitted).
4. Close/revoke session when finished: `DELETE /v1/cofounder/planner/synthetic-session`.

```json
{
  "auth_mode": "bearer",
  "permission_epoch": 1,
  "pinned_model": "gemini-3.5-flash-lite",
  "active_model_route": "live_gemini_synthetic_only",
  "live_model_enabled": true,
  "real_founder_data_allowed": false,
  "synthetic_only_enforced": true,
  "adult_audience_verified": true,
  "egress_consent_granted": true,
  "approved_synthetic_scenario_ids": [
    "tailor_te_roman",
    "kirana_hi_hinglish",
    "dairy_en_operating",
    "zero_capital_hi"
  ],
  "synthetic_session": {
    "synthetic_session_id": "synth-0123456789abcdef",
    "scenario_id": "dairy_en_operating",
    "locale": "en",
    "status": "active",
    "created_at": "2026-12-28T21:30:00+00:00",
    "expires_at": "2026-12-28T21:45:00+00:00",
    "remaining_seconds": 892,
    "max_attempts": 6,
    "attempts_used": 1,
    "attempts_remaining": 5,
    "bound_case_id": "plan-592e521fb7c7448f",
    "bound_case_revision": 1,
    "bound_snapshot_id": "snap-1-abc123def456",
    "bound_as_of": "2026-12-29"
  },
  "allowed_next_turn": {
    "can_advance": true,
    "blocked_reason": "none",
    "expected_locale": "en",
    "expected_case_ref": {
      "case_id": "plan-592e521fb7c7448f",
      "snapshot_id": "snap-1-abc123def456",
      "revision": 1,
      "as_of": "2026-12-29"
    },
    "allowed_actions": [
      {
        "kind": "answer",
        "question_id": "q-d1",
        "hypothesis_id": null,
        "task_id": null,
        "allowed_texts": [
          "Based on what I shared so far, please show me two distinct plausible business models and mark missing items as unknown.",
          "I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. I do not want a loan."
        ],
        "label": null
      }
    ],
    "allowed_confirmed_edits_available": true,
    "allowed_dated_cash_schedule_available": true
  },
  "case_bound": true,
  "case_ref": {
    "case_id": "plan-592e521fb7c7448f",
    "snapshot_id": "snap-1-abc123def456",
    "revision": 1,
    "as_of": "2026-12-29"
  },
  "synthetic_approved": true,
  "synthetic_scenario_id": "dairy_en_operating",
  "turns_recorded": 1,
  "live_gemini_turns": 1,
  "mock_injected_turns": 0,
  "actual_live_gemini_verified": true,
  "total_input_tokens": 40,
  "total_output_tokens": 80,
  "total_thoughts_tokens": 40,
  "total_tokens": 160,
  "last_turn": {
    "turn_id": "turn-0123456789abcdef",
    "requested_model_id": "gemini-3.5-flash-lite",
    "actual_model_id": "gemini-3.5-flash-lite",
    "execution_mode": "live_gemini",
    "finish_reason": "STOP",
    "attempts": 1,
    "input_tokens": 40,
    "output_tokens": 80,
    "thoughts_tokens": 40,
    "total_tokens": 160,
    "latency_ms": 1850,
    "final_text_thought_signature_present": true,
    "validation_passed": true
  }
}
```

---

## 3. Copy-Paste JSON Contract for Optional Dated-Cash UI (C2)

### Request (`POST /v1/cofounder/planner/cases/{case_id}/edit`)

```json
{
  "expected_revision": 3,
  "expected_snapshot_id": "snap-3-abc123def456",
  "expected_as_of": "2026-12-28",
  "expected_dated_cash_schedule_revision": 0,
  "locale": "en",
  "dated_cash_schedule": {
    "start_date": "2026-12-28",
    "opening_cash_paise": 200000,
    "outflows_before_inflows": true,
    "events": [
      {
        "event_date": "2026-12-29",
        "label": "Stock purchase",
        "kind": "outflow",
        "amount_paise": 180000,
        "sequence": 0,
        "inflow_authority": null
      },
      {
        "event_date": "2026-12-30",
        "label": "Due bill",
        "kind": "outflow",
        "amount_paise": 70000,
        "sequence": 0,
        "inflow_authority": null
      },
      {
        "event_date": "2027-01-01",
        "label": "Later receipt",
        "kind": "inflow",
        "amount_paise": 90000,
        "sequence": 0,
        "inflow_authority": "expected"
      }
    ]
  },
  "clear_dated_cash": false
}
```

### Confirmed Schedule Readback (`confirmed_dated_cash_schedule` on `FounderPlannerCaseDetail`)

```json
{
  "schedule_revision": 1,
  "confirmed_at_case_revision": 4,
  "confirmed_as_of": "2026-12-28",
  "start_date": "2026-12-28",
  "opening_cash_paise": 200000,
  "outflows_before_inflows": true,
  "events": [
    {
      "event_date": "2026-12-29",
      "label": "Stock purchase",
      "kind": "outflow",
      "amount_paise": 180000,
      "sequence": 0,
      "inflow_authority": null
    },
    {
      "event_date": "2026-12-30",
      "label": "Due bill",
      "kind": "outflow",
      "amount_paise": 70000,
      "sequence": 0,
      "inflow_authority": null
    },
    {
      "event_date": "2027-01-01",
      "label": "Later receipt",
      "kind": "inflow",
      "amount_paise": 90000,
      "sequence": 0,
      "inflow_authority": "expected"
    }
  ]
}
```

### Checked Day-by-Day Response (`checked_calculations[]` item with `engine_source: "dated_cash"`)

```json
{
  "engine_source": "dated_cash",
  "schedule_revision": 1,
  "confirmed_at_case_revision": 4,
  "inflow_authority_policy": "confirmed_only_authoritative",
  "expected_inflows_excluded_count": 1,
  "expected_inflows_excluded_paise": 90000,
  "projected_with_expected_inflows": {
    "ending_balance_paise": 40000,
    "lowest_balance_paise": -50000,
    "lowest_balance_day": 2,
    "lowest_balance_date": "2026-12-30",
    "has_cash_shortfall": true,
    "first_shortfall_day": 2,
    "first_shortfall_date": "2026-12-30",
    "first_shortfall_event_label": "Due bill",
    "first_shortfall_paise": 50000,
    "peak_shortfall_paise": 50000,
    "minimum_extra_cash_needed_paise": 50000,
    "daily_steps": [
      {
        "day_index": 1,
        "event_date": "2026-12-29",
        "label": "Stock purchase",
        "kind": "outflow",
        "delta_paise": -180000,
        "balance_after_paise": 20000,
        "is_shortfall": false,
        "inflow_authority": null,
        "counted_in_confirmed_balance": true
      },
      {
        "day_index": 2,
        "event_date": "2026-12-30",
        "label": "Due bill",
        "kind": "outflow",
        "delta_paise": -70000,
        "balance_after_paise": -50000,
        "is_shortfall": true,
        "inflow_authority": null,
        "counted_in_confirmed_balance": true
      },
      {
        "day_index": 4,
        "event_date": "2027-01-01",
        "label": "Later receipt",
        "kind": "inflow",
        "delta_paise": 90000,
        "balance_after_paise": 40000,
        "is_shortfall": false,
        "inflow_authority": "expected",
        "counted_in_confirmed_balance": false
      }
    ]
  },
  "start_date": "2026-12-28",
  "opening_cash_paise": 200000,
  "available_business_cash_paise": 200000,
  "ending_balance_paise": -50000,
  "lowest_balance_paise": -50000,
  "lowest_balance_day": 2,
  "lowest_balance_date": "2026-12-30",
  "zero_capital_mode": false,
  "has_cash_shortfall": true,
  "first_shortfall_day": 2,
  "first_shortfall_date": "2026-12-30",
  "first_shortfall_event_label": "Due bill",
  "first_shortfall_paise": 50000,
  "peak_shortfall_paise": 50000,
  "minimum_extra_cash_needed_paise": 50000,
  "daily_steps": [
    {
      "day_index": 1,
      "event_date": "2026-12-29",
      "label": "Stock purchase",
      "kind": "outflow",
      "delta_paise": -180000,
      "balance_after_paise": 20000,
      "is_shortfall": false,
      "inflow_authority": null,
      "counted_in_confirmed_balance": true
    },
    {
      "day_index": 2,
      "event_date": "2026-12-30",
      "label": "Due bill",
      "kind": "outflow",
      "delta_paise": -70000,
      "balance_after_paise": -50000,
      "is_shortfall": true,
      "inflow_authority": null,
      "counted_in_confirmed_balance": true
    }
  ],
  "missing_facts": [],
  "notes": [
    "First shortfall of ₹500.00 on 2026-12-30 (day 2, Due bill). Later receipts cannot cover earlier outflows.",
    "Excluded 1 expected/unconfirmed inflow(s) totaling ₹900.00 from the authoritative cash balance; see projected_with_expected_inflows for memo view."
  ]
}
```

### Transparent Hold Error Shape (`429` / `502` / `503` / `504`)

```json
{
  "error_code": "PLANNER_MODEL_MISMATCH",
  "status": "hold",
  "message": "<localized EN/TE/HI message>",
  "retryable": false,
  "requested_model": "gemini-3.5-flash-lite",
  "observed_model": "UNVERIFIED_OTHER_MODEL",
  "finish_reason": null,
  "rejection_reason": "model_version_mismatch",
  "diagnostics": {
    "candidate_completeness": "single_complete",
    "finish_reason_status": "stop",
    "thought_or_tool_content": "none",
    "final_text_thought_signature": "absent",
    "token_accounting": "verified"
  },
  "attempts": 1,
  "budget_remaining": null,
  "provider_status": 200,
  "state_mutated": false
}
```
