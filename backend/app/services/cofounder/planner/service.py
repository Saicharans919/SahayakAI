"""Canonical multi-turn AI Co-Founder planning orchestrator (hardened per C2 review)."""

from __future__ import annotations

import copy
import re
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from fastapi import status
from pydantic import ValidationError

from app.core.exceptions import SahayakError
from app.core.trace_store import record_pipeline_trace
from app.schemas.decision_receipt import DatedCashEventInputDTO
from app.schemas.founder_planner import (
    PLANNER_CONTRACT_VERSION,
    ROADMAP_PHASE_KEYS,
    ConfirmedDatedCashSchedule,
    DraftFactSuggestion,
    FactEditPatch,
    FactField,
    FounderManagementTransitionRequest,
    FounderManagementTransitionResponse,
    FounderPlannerCaseDetail,
    FounderPlannerEditRequest,
    FounderPlannerResumeRequest,
    FounderPlannerResumeResponse,
    FounderPlannerReviewSaveRequest,
    FounderPlannerReviewSaveResponse,
    FounderPlannerSavedCaseListResponse,
    FounderPlannerSyntheticSessionStatusResponse,
    FounderStatementRecord,
    ModelHypothesisRecord,
    PlannerAnswerAction,
    PlannerCaseRef,
    PlannerConsiderAction,
    PlannerDatedCashEventInput,
    PlannerEvidence,
    PlannerLocale,
    PlannerMessageAction,
    PlannerOptionsInteraction,
    PlannerQuestionInteraction,
    PlannerRequest,
    PlannerReviewTaskAction,
    PlannerStartAction,
    PlannerTask,
    PlannerTaskInteraction,
    PlannerTurn,
    PlannerTurnTelemetry,
    SyntheticAllowedAction,
    SyntheticAllowedNextTurn,
    SyntheticSessionTurnUsage,
    SyntheticTestSessionCreateRequest,
    SyntheticTestSessionSummary,
    build_business_management_routes,
)
from app.services.cofounder.planner.authority import (
    PlannerAuthorityContext,
    PlannerAuthorityVerifier,
)
from app.services.cofounder.planner.budget import PlannerAttemptBudget
from app.services.cofounder.planner.financing_authority import (
    effective_financing_authority,
    explicit_refusal_value,
    record_current_refusal,
    set_financing_authority,
    standalone_refusal,
)
from app.services.cofounder.planner.gateway import (
    PlannerGateway,
    PlannerProviderError,
)
from app.services.cofounder.planner.grounding import build_grounding_packet
from app.services.cofounder.planner.store import (
    PlannerCaseState,
    PlannerSessionStore,
    SyntheticTestSessionState,
    SyntheticTestSessionStore,
    SyntheticTurnClaim,
    list_saved_planner_cases_from_db,
    persist_reviewed_plan_to_db,
    planner_session_store,
    resume_planner_case_state_from_db,
    save_ready,
    synthetic_test_session_store,
    transition_venture_to_management_in_db,
    trusted_ist_today,
)
from app.services.cofounder.planner.synthetic_corpus import (
    APPROVED_SYNTHETIC_SCENARIOS,
    APPROVED_SYNTHETIC_SCENARIOS_BY_ID,
    normalize_synthetic_text,
    resolve_approved_synthetic_scenario,
    validate_synthetic_case_context,
)
from app.services.cofounder.planner.validator import (
    classify_validation_errors,
    contains_disallowed_private_data,
    sanitize_planner_text,
    validate_and_project_model_output,
)

_FACT_FIELDS: list[str] = [
    "skills",
    "education",
    "experience",
    "work_place",
    "sell_place",
    "channel",
    "resources_equipment",
    "help_available",
    "available_time",
    "available_capital",
    "cash_pool",
    "household_reserve",
    "potential_customers",
    "buyer_observations",
    "business_idea",
    "premises",
    "sourcing_notes",
    "pricing_notes",
    "financing_requested",
    "dated_cash_event",
    "constraint",
    "other",
]
_ALLOWED_CATEGORIES = frozenset(
    {"food", "tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"}
)
_ALLOWED_ENTRY_MODES = frozenset({"discover_skill", "challenge_idea", "existing_operator"})

# Flat OpenAPI-3.0-subset schema compatible with Gemini v1beta responseSchema.
PLANNER_MODEL_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "required": [
        "entry_mode",
        "business_category",
        "stage",
        "reply",
        "interaction_kind",
        "unknowns",
        "fact_updates",
    ],
    "properties": {
        "entry_mode": {
            "type": "STRING",
            "enum": ["discover_skill", "challenge_idea", "existing_operator"],
        },
        "business_category": {
            "type": "STRING",
            "enum": [
                "food",
                "tailoring",
                "retail_vending",
                "care_repair",
                "tuition",
                "crafts",
                "custom",
            ],
        },
        "stage": {
            "type": "STRING",
            "enum": [
                "discover",
                "compare",
                "establish",
                "finance",
                "first_customer",
                "launch",
                "operate",
            ],
        },
        "reply": {"type": "STRING"},
        "interaction_kind": {
            "type": "STRING",
            "enum": ["question", "options", "task"],
        },
        "question": {
            "type": "OBJECT",
            "properties": {
                "id": {"type": "STRING"},
                "text": {"type": "STRING"},
                "target_field": {"type": "STRING", "enum": _FACT_FIELDS},
            },
        },
        "options": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "required": ["id", "title", "business_model_type", "reason", "target_customers", "evidence_refs", "unknowns"],
                "properties": {
                    "id": {"type": "STRING"},
                    "title": {"type": "STRING"},
                    "business_model_type": {"type": "STRING"},
                    "reason": {"type": "STRING"},
                    "target_customers": {"type": "STRING"},
                    "evidence_refs": {"type": "ARRAY", "minItems": 1, "items": {"type": "STRING"}},
                    "unknowns": {"type": "ARRAY", "minItems": 1, "items": {"type": "STRING"}},
                },
            },
        },
        "task": {
            "type": "OBJECT",
            "required": ["id", "title", "reason", "status", "requires_upfront_spend", "evidence_refs", "unknowns"],
            "properties": {
                "id": {"type": "STRING"},
                "title": {"type": "STRING"},
                "reason": {"type": "STRING"},
                "status": {"type": "STRING", "enum": ["ready_to_review", "blocked"]},
                "requires_upfront_spend": {"type": "BOOLEAN"},
                "evidence_refs": {"type": "ARRAY", "items": {"type": "STRING"}},
                "unknowns": {"type": "ARRAY", "minItems": 1, "items": {"type": "STRING"}},
            },
        },
        "unknowns": {"type": "ARRAY", "items": {"type": "STRING"}},
        "fact_updates": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "required": ["field", "action", "value", "is_unknown"],
                "properties": {
                    "field": {"type": "STRING", "enum": _FACT_FIELDS},
                    "action": {"type": "STRING", "enum": ["set", "withdraw", "mark_unknown"]},
                    "value": {"type": "STRING"},
                    "is_unknown": {"type": "BOOLEAN"},
                    "paise_value": {"type": "INTEGER"},
                },
            },
        },
        "dated_cash_opening_paise": {"type": "INTEGER"},
        "dated_cash_events": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "required": ["day_index", "label", "kind", "amount_paise"],
                "properties": {
                    "day_index": {"type": "INTEGER"},
                    "label": {"type": "STRING"},
                    "kind": {"type": "STRING", "enum": ["inflow", "outflow", "reserve_hold"]},
                    "amount_paise": {"type": "INTEGER"},
                },
            },
        },
        "financing_requested": {"type": "BOOLEAN"},
        "selected_hypothesis_id": {"type": "STRING"},
        "selected_model_title": {"type": "STRING"},
        "roadmap": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "required": ["phase_key", "title", "guidance", "basis", "status", "evidence_refs", "unknowns"],
                "properties": {
                    "phase_key": {"type": "STRING", "enum": list(ROADMAP_PHASE_KEYS)},
                    "title": {"type": "STRING"},
                    "guidance": {"type": "STRING"},
                    "basis": {
                        "type": "STRING",
                        "enum": [
                            "founder_reported",
                            "model_hypothesis",
                            "verified_evidence",
                            "checked_calculation",
                            "unknown",
                        ],
                    },
                    "status": {
                        "type": "STRING",
                        "enum": ["pending", "ready_to_review", "blocked", "reviewed", "stale"],
                    },
                    "evidence_refs": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "unknowns": {"type": "ARRAY", "minItems": 1, "items": {"type": "STRING"}},
                },
            },
        },
    },
}

_SYSTEM_PROMPT = """You are SahayakAI, a warm, grounded, practical AI co-founder helping first-time and low-literacy micro-entrepreneurs in India.
You support ANY open-ended business idea or skill-based discovery — never default to canned kirana/tailor/dairy examples unless the founder mentioned them.
You are NOT a calculator, rigid questionnaire, or list of practice exercises. Return strictly valid JSON matching the schema.

CORE RULES:
1. Language & seamless switching:
   - Reply in the exact requested `locale` using its native script ONLY (no cross-script mixing):
     - `en`: clear, plain, everyday English (Latin script only).
     - `te`: natural, warm, everyday spoken Telugu script (తెలుగు) only — include natural Telugu words in EVERY title, reply, question, option, task, unknown, and ALL 12 roadmap phase titles and guidances.
     - `hi`: natural, warm, everyday spoken Hindi Devanagari script (हिन्दी) only — include natural Hindi words in EVERY title, reply, question, option, task, unknown, and ALL 12 roadmap phase titles and guidances.
   - Understand Romanized/code-mixed EN/TE/HI founder inputs (e.g., Hinglish, Tenglish), including corrections and refusals.
   - If `locale` changed compared to `recent_turns`, continue the EXACT same case seamlessly without restarting or re-asking answered questions — translate your current guidance cleanly into the new `locale`'s native script.
2. Open-ended founder paths (set `entry_mode` as a suggestion for founder confirmation):
   - `discover_skill` (no idea yet): Anchor every question and option in the founder's actual skills, education/experience, available tools/resources, work/sell place, available time, help available, constraints, and local surroundings. NEVER ask what business idea they want if they said they have none. Propose 2 realistic, low-risk, distinct options tailored to their actual context.
   - `challenge_idea` (existing idea): Give a genuine, honest idea assessment in `reply` — note practical strengths, untested assumptions, and concrete risks. Stress-test premises/equipment, customer demand, suppliers, rules, and constraints. Propose 2 distinct realistic ways to shape or de-risk the idea (e.g., home-based / pre-order / repair-first vs a broader service/counter alternative).
   - `existing_operator` (already operating): Respect the live operation; NEVER ask beginner startup questions. Focus on concrete operational or cash bottlenecks (cash timing, collections, wastage, repeat buyers, supplier quotes, ward/licence verification) and offer 2 practical stabilization or improvement paths.
3. Ask for numbers ONLY when necessary:
   - Do NOT interrogate the founder for budget, capital, rent, or pricing numbers upfront in early discovery or idea assessment unless the immediate decision strictly requires a number. Focus first on skills/idea fit, real customer needs, local access, and constraints.
   - Record proposed extractions in `fact_updates` cleanly with `paise_value` (integer paise: ₹1 = 100 paise) only when explicitly stated in founder input.
   - Mark missing details explicitly as unknown (`action: "mark_unknown"`, `is_unknown: true`).
   - Do not treat unconfirmed suggestions (`proposed_fact_extractions`) as verified facts or confirmed math.
   - Distinguish `work_place` (where work is done) from `sell_place` (where goods/services are sold — e.g., `"I sell in Kurnool"` is `sell_place`, NOT `work_place`). Treat negated statements like `"I cannot do tailoring"` or `"my computer broke"` as exclusions/constraints, NOT available skills/equipment. Never treat generated option or task titles as founder facts.
4. Corrections, withdrawals, and refusals to borrow:
   - ALWAYS respect `founder_context_summary.withdrawn_or_corrected_facts` and any free-text correction in the latest founder message (e.g., returning a borrowed machine, no shop rent, broken computer). NEVER assume withdrawn/broken equipment, space, or funds are still available.
   - ALWAYS respect `founder_context_summary.cash_constraints.refusal_detected_no_loan` and any refusal to borrow. When `financing_requested` is false, NEVER recommend, suggest, or advise taking or applying for a loan, credit line, MUDRA, or SVANidhi anywhere in `reply`, `question`, `options`, `task`, `unknowns`, or `roadmap`.
5. One interaction per turn (`interaction_kind`):
   - `"question"`: Ask EXACTLY ONE short, useful missing question (only ONE `?` mark in `question.text`). Set `question.target_field`. NEVER repeat a question in `previously_asked_questions` or ask again for any fact listed in `already_known_fact_fields`. If enough core facts are already known to propose distinct models, return `"options"` instead of asking another question.
   - `"options"`: Propose 2 DISTINCT plausible business models with `business_model_type`, `reason`, `target_customers`, `evidence_refs` (ONLY IDs from `grounding_packet.evidence_catalog`), and honest `unknowns`. Always generate FRESH unique `id` values (never reuse any ID in `do_not_reuse_option_ids` or `model_hypotheses`). Explain WHY each fits this founder's actual context, its concrete trade-off vs the other option, and who to talk to first for customer research.
   - `"task"`: After the founder selects an option (`action.kind == "consider"` or `chosen_hypothesis_id` is set), return ONE practical, actionable next step at a time (prioritizing concrete customer research guidance: who to talk to, what to ask, what signal checks demand before spending) AND populate the FULL 12-phase `roadmap` covering ALL 12 `phase_key` values:
     `target_customers`, `market_validation`, `premises`, `equipment`, `sourcing`, `startup_and_working_capital`, `pricing`, `financing`, `rules_to_verify`, `selling_strategy`, `staged_launch`, `next_practical_action`.
     Keep every phase concise and practical (1–2 crisp sentences, under 220 characters) in the exact requested `locale` native script.
     On `review_task`, advance to the NEXT single practical step with a fresh `task.id` (never repeat `just_reviewed_task_id`).
6. Evidence, zero-guessing & cash invariants:
   - Use ONLY exact `id` values present in `grounding_packet.evidence_catalog` for `evidence_refs` (or `[]` when explicit `unknowns` are stated). NEVER put `pol-*` IDs from `policy_rule_leads` or `source_ref` codes into `evidence_refs`. Never invent URLs, phone numbers, source IDs, local prices/rates, or market rents.
   - In the `financing` roadmap phase when `financing_requested` is false, describe strictly self-funded, staged, zero-debt steps without recommending any loan or borrowing.
   - Every option MUST have a unique `id`, at least ONE valid `evidence_ref` from `grounding_packet.evidence_catalog`, and explicit `unknowns` whenever demand/prices/permits are not verified by a `reviewed_source`.
   - Every task and roadmap phase MUST include explicit `unknowns` or valid `evidence_refs`.
   - Never claim projected earnings/profit/income numbers (e.g., "earn ₹15,000/month"), suggested local selling prices/market rates, definite buyers/high demand, scheme eligibility, license exemptions, approved/sanctioned loans, or completed registrations/orders/payments/financial records.
   - Respect `grounding_packet.catchment_warnings` (do not assume one district/mandal/ward's rules or prices apply to another, or mix `work_place` with `sell_place`).
   - If `zero_capital_mode` is true, `has_cash_shortfall` is true, or `spendable_cash_unknown` is true, or `available_business_cash_paise` is 0, keep the next task a concrete no-spend customer research / verification step (`requires_upfront_spend: false`, `status: "ready_to_review"`, with no instruction to buy stock or pay rent/deposits). Later expected inflows NEVER cover earlier outflows.
   - Do not include URLs (`http://`, `https://`, `www.`) anywhere in your output.
"""


def _system_prompt_for_locale(locale: PlannerLocale) -> str:
    if locale == "te":
        return (
            _SYSTEM_PROMPT
            + "\n\nMANDATORY OUTPUT LANGUAGE FOR THIS TURN: TELUGU (te). "
            "Write EVERY user-facing string (reply, question.text, options, task, unknowns, and ALL 12 roadmap phase titles and guidances) "
            "strictly in Telugu script (తెలుగు) using '.' for punctuation. "
            "NEVER emit ANY Hindi/Devanagari character (including '।'), even when referring to earlier Hindi turns or option titles — translate their meaning into natural Telugu."
        )
    if locale == "hi":
        return (
            _SYSTEM_PROMPT
            + "\n\nMANDATORY OUTPUT LANGUAGE FOR THIS TURN: HINDI (hi). "
            "Write EVERY user-facing string (reply, question.text, options, task, unknowns, and ALL 12 roadmap phase titles and guidances) "
            "strictly in Hindi Devanagari script (हिन्दी). "
            "NEVER emit ANY Telugu character, even when referring to earlier Telugu turns or option titles — translate their meaning into natural Hindi."
        )
    return (
        _SYSTEM_PROMPT
        + "\n\nMANDATORY OUTPUT LANGUAGE FOR THIS TURN: ENGLISH (en). "
        "Write EVERY user-facing string (reply, question.text, options, task, unknowns, and ALL 12 roadmap phase titles and guidances) "
        "strictly in plain English (Latin script). "
        "NEVER emit ANY Telugu or Devanagari character."
    )


def _loc(locale: PlannerLocale, te: str, hi: str, en: str) -> str:
    return te if locale == "te" else (hi if locale == "hi" else en)


def _new_turn_id() -> str:
    return f"turn-{uuid4().hex[:16]}"


def _new_snapshot_id(rev: int) -> str:
    return f"snap-{rev}-{uuid4().hex[:12]}"


def _response_schema_for_turn(
    *,
    require_roadmap: bool,
    allowed_evidence_ids: list[str] | None = None,
) -> dict[str, Any]:
    schema = copy.deepcopy(PLANNER_MODEL_RESPONSE_SCHEMA)
    if allowed_evidence_ids:
        valid_ids = list(dict.fromkeys(allowed_evidence_ids))
        schema["properties"]["options"]["items"]["properties"]["evidence_refs"]["items"]["enum"] = valid_ids
        schema["properties"]["task"]["properties"]["evidence_refs"]["items"]["enum"] = valid_ids
        schema["properties"]["roadmap"]["items"]["properties"]["evidence_refs"]["items"]["enum"] = valid_ids
    if require_roadmap:
        req = list(schema["required"])
        for field_name in ("task", "roadmap"):
            if field_name not in req:
                req.append(field_name)
        schema["required"] = req
        schema["properties"]["interaction_kind"]["enum"] = ["task"]
        # Gemini v1beta rejects minItems/maxItems=12 on nested roadmap objects (HTTP 400);
        # enforce exact 12-phase completeness strictly via prompt + validator.
    return schema


def _record_unconfirmed_model_suggestions(
    state: PlannerCaseState,
    raw_payload: dict[str, Any],
    *,
    source_turn_id: str,
    proposed_at_revision: int,
) -> bool:
    """Store model-extracted facts ONLY as `unconfirmed_model_suggestion` drafts.

    NEVER auto-promotes model outputs to confirmed founder statements, verified evidence,
    business_category, entry_mode, financing_requested, or checked calculations!
    """
    added = False
    em = raw_payload.get("entry_mode")
    if isinstance(em, str) and em in _ALLOWED_ENTRY_MODES:
        state.suggested_entry_mode = em  # type: ignore[assignment]
        added = True

    cat = raw_payload.get("business_category")
    if isinstance(cat, str) and cat in _ALLOWED_CATEGORIES:
        state.suggested_category = cat
        added = True

    updates = raw_payload.get("fact_updates")
    if isinstance(updates, list):
        for item in updates[:20]:
            if not isinstance(item, dict):
                continue
            field_name = item.get("field")
            action = item.get("action")
            if field_name not in _FACT_FIELDS or action not in ("set", "withdraw", "mark_unknown"):
                continue
            raw_val = str(item.get("value") or "")
            if contains_disallowed_private_data(raw_val):
                continue
            val = sanitize_planner_text(raw_val, 240)
            is_unk = bool(item.get("is_unknown", False)) or action == "mark_unknown"
            if not val:
                if is_unk:
                    val = "unknown"
                else:
                    continue
            raw_paise = item.get("paise_value")
            paise_val = (
                int(raw_paise)
                if type(raw_paise) is int and 0 <= raw_paise <= 1_000_000_000_00
                else None
            )
            if field_name == "cash_pool":
                # Strictly separate cash-source classification from monetary amounts in drafts too.
                paise_val = None
                if action == "set":
                    norm_pool = val.strip().lower()
                    if norm_pool in ("business_only", "includes_household"):
                        val = norm_pool
                    else:
                        action = "mark_unknown"
                        is_unk = True
                        val = "unknown"
            elif field_name in ("available_capital", "household_reserve"):
                # Symmetric reverse guard: amount fields require integer paise_value and cannot hold pool tags.
                if action == "set":
                    norm_pool_like = val.strip().lower().replace(" ", "_")
                    if norm_pool_like in ("business_only", "includes_household") or paise_val is None or is_unk:
                        action = "mark_unknown"
                        is_unk = True
                        val = "unknown"
                        paise_val = None
                else:
                    paise_val = None
            for prev in state.proposed_fact_extractions:
                if prev.field == field_name and prev.status == "unconfirmed_model_suggestion":
                    prev.status = "superseded"
            state.proposed_fact_extractions.append(
                DraftFactSuggestion(
                    draft_id=f"draft-{uuid4().hex[:12]}",
                    field=field_name,  # type: ignore[arg-type]
                    action=action,  # type: ignore[arg-type]
                    value=val,
                    is_unknown=is_unk,
                    paise_value=paise_val if not is_unk else None,
                    status="unconfirmed_model_suggestion",
                    proposed_at_revision=proposed_at_revision,
                    source_turn_id=source_turn_id,
                )
            )
            added = True

    opening = raw_payload.get("dated_cash_opening_paise")
    raw_events = raw_payload.get("dated_cash_events")
    if type(opening) is int and 0 <= opening <= 1_000_000_000_00 and isinstance(raw_events, list) and raw_events:
        parsed_events: list[DatedCashEventInputDTO] = []
        for idx, ev in enumerate(raw_events[:25]):
            if not isinstance(ev, dict):
                continue
            day_i = ev.get("day_index")
            kind = ev.get("kind")
            amt = ev.get("amount_paise")
            label = sanitize_planner_text(ev.get("label") or f"Event {idx + 1}", 100)
            if (
                type(day_i) is int
                and 0 <= day_i <= 366
                and kind in ("inflow", "outflow", "reserve_hold")
                and type(amt) is int
                and 0 <= amt <= 1_000_000_000_00
                and label
            ):
                parsed_events.append(
                    DatedCashEventInputDTO(
                        day_index=day_i,
                        label=label,
                        kind=kind,
                        amount_paise=amt,
                        sequence=idx,
                    )
                )
        if parsed_events:
            for prev in state.proposed_fact_extractions:
                if prev.field == "dated_cash_event" and prev.status == "unconfirmed_model_suggestion":
                    prev.status = "superseded"
            state.proposed_fact_extractions.append(
                DraftFactSuggestion(
                    draft_id=f"draft-cash-{uuid4().hex[:10]}",
                    field="dated_cash_event",
                    action="set",
                    value=f"Opening ₹{opening / 100:.2f} with {len(parsed_events)} suggested cash events (unconfirmed)",
                    is_unknown=False,
                    paise_value=opening,
                    dated_cash_opening_paise=opening,
                    dated_cash_events=parsed_events,
                    status="unconfirmed_model_suggestion",
                    proposed_at_revision=proposed_at_revision,
                    source_turn_id=source_turn_id,
                )
            )
            added = True

    return added


_SERVER_HISTORY_PREFIXES: tuple[str, ...] = (
    "Selected business model option: ",
    "Reviewed task: ",
)
# Split without breaking digit grouping (e.g. ₹2,000); retain question marks.
_CLAUSE_SPLIT_RE = re.compile(r"(?<=[.;!?।\n])|(?<!\d),|,(?!\d)")
_EXPLICIT_AMOUNT = r"(?:₹|rs\.?|inr)\s*\d[\d,]*(?:\.\d{1,2})?"
# Only explicitly role-labelled opening cash, never a bare amount, a price, or rent.
_VERBATIM_CAPITAL_CUE_RE = re.compile(
    rf"^\s*(?:(?:my\s+)?opening\s+cash\s+(?:is\s+|of\s+)?{_EXPLICIT_AMOUNT}|"
    rf"(?:i\s+have\s+|kirana\s+shop\s+with\s+){_EXPLICIT_AMOUNT}\s+opening\s+cash|"
    rf"i\s+(?:already\s+)?run\b[^?;.]{{1,100}}\bwith\s+{_EXPLICIT_AMOUNT}\s+opening\s+cash)"
    r"\s*[.;।]?\s*$",
    re.IGNORECASE,
)
_VERBATIM_HOURS_CUE_RE = re.compile(
    r"^\s*(?:(?:i\s+(?:have|can\s+work)\s+)?\d+\s*(?:hours?|hrs?)\s*(?:daily|per\s+day|time\s+undi)|"
    r"రోజుకు\s*\d+\s*గంటలు\s*సమయం\s*ఉంది|रोज़?\s*\d+\s*घंटे\s*(?:समय\s+है|दे\s+सक(?:ता|ती)\s+हूँ))\s*[.;।]?\s*$",
    re.IGNORECASE,
)
_UNCERTAIN_OR_NEGATED_CUE_RE = re.compile(
    r"(?:\b(?:not\s+sure|don'?t\s+know|do\s+not\s+know|unknown|not\s+decided|unconfirmed|"
    r"haven'?t\s+decided|cannot|can'?t|confirm\s+nahi|pata\s+nahi|tay\s+nahi|maloom\s+nahi|"
    r"nahi\s+pata|teliyadu|raadu|fix\s+kaledu)\b|"
    r"తెలియదు|నిర్ధారించలేదు|రాదు|పతా\s*నहीं|पता\s+नहीं|तय\s+नहीं|अनिश्चित|पक्का\s+नहीं)",
    re.IGNORECASE,
)


def _is_server_history_entry(text: str) -> bool:
    return any(text.startswith(prefix) for prefix in _SERVER_HISTORY_PREFIXES)


def _retracted_or_unknown_confirmed_fields(state: PlannerCaseState) -> set[str]:
    """Return fields whose latest explicit founder-confirmed edit is withdrawn or unknown."""
    latest_confirmed: dict[str, FounderStatementRecord] = {}
    for stmt in state.founder_statements:
        if stmt.provenance == "founder_confirmed_edit":
            latest_confirmed[stmt.field] = stmt
    return {
        field
        for field, stmt in latest_confirmed.items()
        if stmt.status == "withdrawn" or stmt.is_unknown
    }


def _current_opening_cash_cue(text: str) -> bool:
    clauses = [clause for clause in _CLAUSE_SPLIT_RE.split(text) if clause.strip()]
    return any(
        _VERBATIM_CAPITAL_CUE_RE.fullmatch(clause)
        and "?" not in clause
        and not _UNCERTAIN_OR_NEGATED_CUE_RE.search(clause)
        and all(standalone_refusal(later) for later in clauses[i + 1:])
        for i, clause in enumerate(clauses)
    )


def _current_time_cue(text: str) -> bool:
    clauses = [clause for clause in _CLAUSE_SPLIT_RE.split(text) if clause.strip()]
    return any(
        _VERBATIM_HOURS_CUE_RE.fullmatch(clause)
        and not _UNCERTAIN_OR_NEGATED_CUE_RE.search(clause)
        and all(standalone_refusal(later) for later in clauses[i + 1:])
        for i, clause in enumerate(clauses)
    )


def _detect_no_loan_refusal(state: PlannerCaseState) -> bool:
    return effective_financing_authority(state)[1]


def _collect_known_fact_fields(state: PlannerCaseState) -> set[str]:
    """Current confirmed facts and a narrow explicit opening/time conversational cue.

    These cues avoid needless repeated questions; they never establish a spendable
    amount, consent, skills, or a verified location. Never mine older prose for
    current facts, or promote generated option/task titles.
    """
    known: set[str] = set()
    blocked_fields = _retracted_or_unknown_confirmed_fields(state)
    for stmt in state.current_statement_map().values():
        if (
            stmt.provenance == "founder_confirmed_edit" and not stmt.is_unknown
            and stmt.field != "financing_requested"
            and (stmt.field != "available_capital" or stmt.paise_value is not None)
        ):
            known.add(stmt.field)
    current = state.current_statement_map().get("authored_utterance")
    if current and current.provenance == "founder_verbatim" and not current.is_unknown and not _is_server_history_entry(current.value):
        text = current.value
        if "available_time" not in blocked_fields and _current_time_cue(text):
            known.add("available_time")
        if "available_capital" not in blocked_fields:
            if _current_opening_cash_cue(text):
                known.add("available_capital")
            elif _VERBATIM_HOURS_CUE_RE.fullmatch(text):
                # Retain only an immediately preceding explicit opening-cash
                # statement across a standalone time answer. Other newer prose
                # requires a fresh cash confirmation (including changed spending).
                earlier = [
                    stmt for stmt in state.founder_statements
                    if stmt.field == "authored_utterance"
                    and stmt.provenance == "founder_verbatim"
                    and stmt.status == "superseded"
                    and stmt.reported_at_revision < current.reported_at_revision
                ]
                if earlier and _current_opening_cash_cue(earlier[-1].value):
                    known.add("available_capital")
    permitted, refused = effective_financing_authority(state)
    if permitted or refused:
        known.add("financing_requested")
    if state.confirmed_dated_cash_schedule is not None:
        known.add("dated_cash_event")
    return known


def _build_user_payload(
    *,
    state: PlannerCaseState,
    action: (
        PlannerStartAction
        | PlannerAnswerAction
        | PlannerConsiderAction
        | PlannerReviewTaskAction
        | PlannerMessageAction
    ),
    grounding_dict: dict[str, Any],
) -> dict[str, Any]:
    cur_map = state.current_statement_map()
    confirmed_facts = {
        s.field: s.value
        for s in cur_map.values()
        if s.provenance == "founder_confirmed_edit" and not s.is_unknown
        and s.field != "financing_requested"
    }
    withdrawn_or_corrected = [
        {"field": s.field, "value": s.value}
        for s in state.founder_statements
        if s.status == "withdrawn"
    ][-10:]
    explicit_unknowns = sorted(
        {s.field for s in cur_map.values() if s.is_unknown}
    )
    reviewed_tasks = [
        str(turn.get("text") or "")
        for turn in state.conversation_history
        if turn.get("role") == "founder" and str(turn.get("text") or "").startswith("Reviewed task: ")
    ][-8:]
    financing_permitted, no_loan_refusal = effective_financing_authority(state)
    founder_context_summary: dict[str, Any] = {
        "confirmed_facts": confirmed_facts,
        "withdrawn_or_corrected_facts": withdrawn_or_corrected,
        "explicit_unknowns": explicit_unknowns,
        "cash_constraints": {
            "available_business_cash_paise": grounding_dict.get("available_business_cash_paise"),
            "zero_capital_mode": bool(grounding_dict.get("zero_capital_mode", False)),
            "has_cash_shortfall": bool(grounding_dict.get("has_cash_shortfall", False)),
            "spendable_cash_unknown": bool(grounding_dict.get("spendable_cash_unknown", False)),
            "financing_requested": financing_permitted,
            "refusal_detected_no_loan": no_loan_refusal,
        },
        "reviewed_tasks": reviewed_tasks,
    }
    payload: dict[str, Any] = {
        "locale": state.locale,
        "locale_script_requirement": (
            "Write EVERY user-facing string (reply, question.text, options, task, unknowns, and ALL 12 roadmap phase titles and guidances) in Telugu script (తెలుగు) ONLY. Translate any Hindi/Devanagari or English terms from recent_turns or model_hypotheses into Telugu — ZERO Devanagari characters allowed."
            if state.locale == "te"
            else (
                "Write EVERY user-facing string (reply, question.text, options, task, unknowns, and ALL 12 roadmap phase titles and guidances) in Hindi Devanagari script (हिन्दी) ONLY. Translate any Telugu or English terms from recent_turns or model_hypotheses into Hindi — ZERO Telugu characters allowed."
                if state.locale == "hi"
                else "Write EVERY user-facing string (reply, question.text, options, task, unknowns, and ALL 12 roadmap phase titles and guidances) in plain English (Latin script) ONLY. Translate any Telugu or Hindi terms from recent_turns or model_hypotheses into English — ZERO Telugu or Devanagari characters allowed."
            )
        ),
        "as_of": state.as_of,
        "confirmed_entry_mode": state.entry_mode,
        "confirmed_business_category": state.business_category,
        "current_stage": state.stage,
        "case_revision": state.revision,
        "financing_requested": financing_permitted,
        "action": action.model_dump(mode="json"),
        "already_known_fact_fields": sorted(_collect_known_fact_fields(state)),
        "previously_asked_questions": list(state.asked_questions[-12:]),
        "founder_context_summary": founder_context_summary,
        "confirmed_founder_statements": [
            {
                "field": s.field,
                "value": s.value,
                "status": s.status,
                "provenance": s.provenance,
                "is_unknown": s.is_unknown,
                "paise_value": s.paise_value,
            }
            for s in state.founder_statements[-30:]
            if s.field != "financing_requested"
        ],
        "unconfirmed_model_suggestions": [
            {
                "draft_id": d.draft_id,
                "field": d.field,
                "value": d.value,
                "paise_value": d.paise_value,
                "status": d.status,
            }
            for d in state.proposed_fact_extractions[-15:]
            if d.status == "unconfirmed_model_suggestion" and d.field != "financing_requested"
        ],
        "model_hypotheses": [
            {
                "id": h.id,
                "title": h.title,
                "business_model_type": h.business_model_type,
                "status": h.status,
            }
            for h in state.model_hypotheses[-10:]
        ],
        "chosen_hypothesis_id": state.chosen_hypothesis_id,
        "has_existing_roadmap": state.establishment_roadmap is not None,
        "roadmap_stale": bool(state.establishment_roadmap and state.establishment_roadmap.stale),
        "recent_turns": state.conversation_history[-8:],
        "grounding_packet": grounding_dict,
    }
    if isinstance(action, PlannerReviewTaskAction):
        payload["just_reviewed_task_id"] = action.task_id
    if state.model_hypotheses:
        payload["do_not_reuse_option_ids"] = [h.id for h in state.model_hypotheses[-20:]]
    if state.chosen_hypothesis_id is not None:
        if isinstance(action, PlannerReviewTaskAction):
            note = (
                "The founder just reviewed the previous task. Advance to the NEXT single practical "
                "action with a fresh task.id (do NOT repeat just_reviewed_task_id) and update `roadmap` "
                "with EXACTLY all 12 required phase_key items in the requested locale script. "
                "Use only evidence_refs from grounding_packet.evidence_catalog."
            )
            script_purity_note = (
                "Write EVERY string strictly in Telugu script (తెలుగు) using '.' for sentence endings. "
                "Never copy Devanagari words or '।' from recent_turns or model_hypotheses; translate the chosen option into pure Telugu."
                if state.locale == "te"
                else (
                    "Write EVERY string strictly in Hindi Devanagari script (हिन्दी). "
                    "Never copy Telugu characters from recent_turns or model_hypotheses; translate the chosen option into pure Hindi."
                    if state.locale == "hi"
                    else "Write EVERY string strictly in plain English (Latin script). "
                    "Never copy Telugu or Devanagari characters from recent_turns or model_hypotheses."
                )
            )
            payload["required_turn_output"] = {
                "interaction_kind": "task",
                "must_include_all_roadmap_phases": list(ROADMAP_PHASE_KEYS),
                "allowed_evidence_ids": [
                    str(e["id"])
                    for e in grounding_dict.get("evidence_catalog", [])
                    if isinstance(e, dict) and e.get("id")
                ],
                "note": note
                + " Never cite pol-* IDs from policy_rule_leads inside evidence_refs. "
                + script_purity_note,
            }
        elif isinstance(action, PlannerMessageAction):
            note = (
                "The founder sent a free-text update, correction, or language switch while a plan is selected. "
                "Return interaction_kind='task' with ONE practical next step "
                "AND populate `roadmap` with EXACTLY all 12 required phase_key items in the requested locale script. "
                "Use only evidence_refs from grounding_packet.evidence_catalog."
            )
            script_purity_note = (
                "Write EVERY string strictly in Telugu script (తెలుగు) using '.' for sentence endings. "
                "Never copy Devanagari words or '।' from recent_turns or model_hypotheses; translate the chosen option into pure Telugu."
                if state.locale == "te"
                else (
                    "Write EVERY string strictly in Hindi Devanagari script (हिन्दी). "
                    "Never copy Telugu characters from recent_turns or model_hypotheses; translate the chosen option into pure Hindi."
                    if state.locale == "hi"
                    else "Write EVERY string strictly in plain English (Latin script). "
                    "Never copy Telugu or Devanagari characters from recent_turns or model_hypotheses."
                )
            )
            payload["required_turn_output"] = {
                "interaction_kind": "task",
                "must_include_all_roadmap_phases": list(ROADMAP_PHASE_KEYS),
                "allowed_evidence_ids": [
                    str(e["id"])
                    for e in grounding_dict.get("evidence_catalog", [])
                    if isinstance(e, dict) and e.get("id")
                ],
                "note": note
                + " Never cite pol-* IDs from policy_rule_leads inside evidence_refs. "
                + script_purity_note,
            }
        else:
            note = (
                "The founder has selected a business model. Return interaction_kind='task' with ONE "
                "practical next action AND populate `roadmap` with EXACTLY all 12 required phase_key items "
                "in the requested locale script. Use only evidence_refs from grounding_packet.evidence_catalog."
            )
            script_purity_note = (
                "Write EVERY string strictly in Telugu script (తెలుగు) using '.' for sentence endings. "
                "Never copy Devanagari words or '।' from recent_turns or model_hypotheses; translate the chosen option into pure Telugu."
                if state.locale == "te"
                else (
                    "Write EVERY string strictly in Hindi Devanagari script (हिन्दी). "
                    "Never copy Telugu characters from recent_turns or model_hypotheses; translate the chosen option into pure Hindi."
                    if state.locale == "hi"
                    else "Write EVERY string strictly in plain English (Latin script). "
                    "Never copy Telugu or Devanagari characters from recent_turns or model_hypotheses."
                )
            )
            payload["required_turn_output"] = {
                "interaction_kind": "task",
                "must_include_all_roadmap_phases": list(ROADMAP_PHASE_KEYS),
                "allowed_evidence_ids": [
                    str(e["id"])
                    for e in grounding_dict.get("evidence_catalog", [])
                    if isinstance(e, dict) and e.get("id")
                ],
                "note": note
                + " Never cite pol-* IDs from policy_rule_leads inside evidence_refs. "
                + script_purity_note,
            }
    return payload


def _case_not_found_error() -> SahayakError:
    return SahayakError(
        code="PLANNER_CASE_NOT_FOUND",
        message_en="Planner case not found for this account or session.",
        message_te="ఈ ఖాతాకు సంబంధిత ప్లానర్ కేసు కనుగొనబడలేదు.",
        message_hi="इस खाते के लिए यह प्लानर केस नहीं मिला।",
        status_code=status.HTTP_404_NOT_FOUND,
    )


def _stale_state_error(detail: str, current_ref: PlannerCaseRef) -> SahayakError:
    return SahayakError(
        code="PLANNER_STALE_STATE",
        message_en=f"Case state changed ({detail}). Reload the latest turn before continuing.",
        message_te="కేసు వివరాలు మారాయి. కొనసాగే ముందు తాజా సమాచారాన్ని చూడండి.",
        message_hi="केस की स्थिति बदल गई है। आगे बढ़ने से पहले ताज़ा चरण देखें।",
        status_code=status.HTTP_409_CONFLICT,
        details={"current_case_ref": current_ref.model_dump(mode="json")},
    )


def _concurrent_modification_error() -> SahayakError:
    return SahayakError(
        code="PLANNER_CONCURRENT_MODIFICATION",
        message_en="This case was updated or revoked while the planning turn was running. Reload before retrying.",
        message_te="ప్లానింగ్ నడుస్తున్నప్పుడే కేసు వివరాలు మారాయి. మళ్లీ లోడ్ చేసి ప్రయత్నించండి.",
        message_hi="प्लानिंग चलते समय केस बदल गया था। कृपया ताज़ा स्थिति देखकर फिर कोशिश करें।",
        status_code=status.HTTP_409_CONFLICT,
    )


def _state_to_detail(state: PlannerCaseState) -> FounderPlannerCaseDetail:
    assert state.latest_turn is not None
    return FounderPlannerCaseDetail(
        case_ref=state.current_case_ref(),
        entry_mode=state.entry_mode,
        business_category=state.business_category,
        suggested_entry_mode=state.suggested_entry_mode,
        suggested_category=state.suggested_category,
        locale=state.locale,
        stage=state.stage,
        status=state.status,
        persisted_venture_id=state.persisted_venture_id,
        founder_statements=list(state.founder_statements),
        proposed_fact_extractions=list(state.proposed_fact_extractions),
        model_hypotheses=list(state.model_hypotheses),
        verified_evidence=list(state.verified_evidence),
        confirmed_dated_cash_schedule=state.confirmed_dated_cash_schedule,
        checked_calculations=list(state.checked_calculations),
        establishment_roadmap=state.establishment_roadmap,
        decision_receipt=state.decision_receipt,
        latest_turn=state.latest_turn,
        telemetry=list(state.telemetry[-20:]),
    )


async def run_planner_turn(
    *,
    payload: PlannerRequest,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
    budget: PlannerAttemptBudget,
    pinned_model: str,
    max_attempts_per_case: int,
    max_attempts_per_owner_hour: int,
    gateway: PlannerGateway,
    check_authorized: Callable[[], Awaitable[None] | None],
    enforce_synthetic_only: bool = False,
    expected_synthetic_session_id: str | None = None,
    store: PlannerSessionStore = planner_session_store,
    synthetic_store: SyntheticTestSessionStore = synthetic_test_session_store,
    as_of_date: date | None = None,
    now_utc: datetime | None = None,
) -> PlannerTurn:
    """Execute exactly ONE single-attempt model call with full-context checks, pre/post auth & atomic CAS."""
    now = now_utc or datetime.now(UTC)
    action = payload.action
    action_text: str | None = (
        action.text
        if isinstance(action, (PlannerStartAction, PlannerAnswerAction, PlannerMessageAction))
        else None
    )
    if action_text is not None and contains_disallowed_private_data(action_text):
        raise SahayakError(
            code="PLANNER_PRIVATE_DATA_DETECTED",
            message_en="Remove phone numbers, ID numbers, OTPs, bank details, or URLs before sending.",
            message_te="పంపే ముందు ఫోన్ నంబర్లు, గుర్తింపు సంఖ్యలు, OTP, బ్యాంకు వివరాలు లేదా లింక్‌లను తీసివేయండి.",
            message_hi="भेजने से पहले फ़ोन नंबर, पहचान संख्या, OTP, बैंक विवरण या लिंक हटा दें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    # Capture the run generation before the first await. A delayed request must not
    # acquire a replacement run created while authorization is in progress.
    observed_synth = synthetic_store.get(
        authority.founder_id, authority.session_id, authority.permission_epoch
    )
    if enforce_synthetic_only and (
        expected_synthetic_session_id is not None
        and (observed_synth is None or
             observed_synth.synthetic_session_id != expected_synthetic_session_id)
    ):
        raise _concurrent_modification_error()

    # Pre-flight server-verified authority check (never relies on caller headers alone)
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=True,
    )

    eval_date = as_of_date or trusted_ist_today()
    today_iso = eval_date.isoformat()
    is_start = isinstance(action, PlannerStartAction)

    if is_start:
        if payload.case_ref is not None:
            raise SahayakError(
                code="PLANNER_INVALID_START",
                message_en="Start action must not include an existing case_ref.",
                message_te="కొత్త సంభాషణ ప్రారంభించడానికి పాత case_ref పంపకూడదు.",
                message_hi="नई बातचीत शुरू करते समय पुराना case_ref नहीं भेजना चाहिए।",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        matched_scenario = resolve_approved_synthetic_scenario(
            locale=payload.locale,
            start_text=action.text,
        )
        base_state = PlannerCaseState(
            owner_id=authority.founder_id,
            session_id=authority.session_id,
            permission_epoch=authority.permission_epoch,
            case_id=f"plan-{uuid4().hex[:16]}",
            as_of=today_iso,
            entry_mode="discover_skill",
            business_category="custom",
            locale=payload.locale,
            stage="discover",
            status="active",
            revision=1,
            current_snapshot_id=_new_snapshot_id(1),
            synthetic_approved=(matched_scenario is not None),
            synthetic_scenario_id=(matched_scenario.scenario_id if matched_scenario else None),
        )
        expected_rev = 1
        expected_snap = base_state.current_snapshot_id
        expected_as_of = today_iso
        working = base_state.clone()
        working.founder_statements.append(
            FounderStatementRecord(
                fact_id=f"utt-{uuid4().hex[:10]}",
                field="authored_utterance",
                value=sanitize_planner_text(action.text, 240),
                status="current",
                provenance="founder_verbatim",
                is_unknown=False,
                reported_at_revision=1,
            )
        )
        working.append_history("founder", action.text)
        record_current_refusal(working, text=action.text, revision=1)
    else:
        if payload.case_ref is None:
            raise SahayakError(
                code="PLANNER_CASE_REF_REQUIRED",
                message_en="case_ref is required to continue an existing planner conversation.",
                message_te="కొనసాగించడానికి case_ref అవసరం.",
                message_hi="आगे बढ़ने के लिए case_ref ज़रूरी है।",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        existing = store.get(
            authority.founder_id,
            payload.case_ref.case_id,
            session_id=authority.session_id,
            permission_epoch=authority.permission_epoch,
        )
        if existing is None:
            raise _case_not_found_error()
        if existing.status != "active":
            raise SahayakError(
                code="PLANNER_CASE_INACTIVE",
                message_en=f"This planner case is '{existing.status}'. Re-open or start a new case.",
                message_te="ఈ ప్లానర్ కేసు ప్రస్తుతం నిలిపివేయబడింది.",
                message_hi="यह प्लानर केस अभी सक्रिय नहीं है।",
                status_code=status.HTTP_409_CONFLICT,
            )
        cur_ref = existing.current_case_ref()
        if (
            payload.case_ref.case_id != cur_ref.case_id
            or payload.case_ref.revision != cur_ref.revision
            or payload.case_ref.snapshot_id != cur_ref.snapshot_id
            or payload.case_ref.as_of != cur_ref.as_of
        ):
            raise _stale_state_error("case_ref revision, snapshot, or as_of mismatch", cur_ref)
        if existing.latest_turn is None:
            raise _stale_state_error("missing latest turn", cur_ref)

        # Ensure IST civil date never regresses backward
        if eval_date < date.fromisoformat(existing.as_of):
            eval_date = date.fromisoformat(existing.as_of)
            today_iso = eval_date.isoformat()

        base_state = existing
        expected_rev = cur_ref.revision
        expected_snap = cur_ref.snapshot_id
        expected_as_of = cur_ref.as_of
        working = existing.clone()
        last_inter = existing.latest_turn.interaction

        if isinstance(action, PlannerAnswerAction):
            if not isinstance(last_inter, PlannerQuestionInteraction) or last_inter.id != action.question_id:
                raise _stale_state_error("stale question_id", cur_ref)
            for prev in working.founder_statements:
                if prev.field == "authored_utterance" and prev.status == "current":
                    prev.status = "superseded"
            working.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"utt-{uuid4().hex[:10]}",
                    field="authored_utterance",
                    value=sanitize_planner_text(action.text, 240),
                    status="current",
                    provenance="founder_verbatim",
                    is_unknown=False,
                    reported_at_revision=expected_rev + 1,
                )
            )
            working.append_history("founder", action.text)
            record_current_refusal(working, text=action.text, revision=expected_rev + 1)
        elif isinstance(action, PlannerConsiderAction):
            if not isinstance(last_inter, PlannerOptionsInteraction) or not any(
                o.id == action.hypothesis_id for o in last_inter.options
            ):
                raise _stale_state_error("stale hypothesis_id", cur_ref)
            working.chosen_hypothesis_id = action.hypothesis_id
            for hyp in working.model_hypotheses:
                if hyp.id == action.hypothesis_id:
                    hyp.status = "selected"
                elif hyp.status == "proposed":
                    hyp.status = "rejected"
            chosen_title = next(
                (o.title for o in last_inter.options if o.id == action.hypothesis_id),
                action.hypothesis_id,
            )
            working.append_history("founder", f"Selected business model option: {chosen_title}")
            working.stage = "establish"
        elif isinstance(action, PlannerReviewTaskAction):
            if not isinstance(last_inter, PlannerTaskInteraction) or last_inter.task.id != action.task_id:
                raise _stale_state_error("stale task_id", cur_ref)
            working.append_history("founder", f"Reviewed task: {last_inter.task.title}")
            if working.establishment_roadmap is not None:
                for p in working.establishment_roadmap.phases:
                    if p.phase_key == "next_practical_action" and p.status != "blocked":
                        p.status = "reviewed"
        elif isinstance(action, PlannerMessageAction):
            # Free-text correction, follow-up, refusal, or language switch valid after any turn/edit/resume
            for prev in working.founder_statements:
                if prev.field == "authored_utterance" and prev.status == "current":
                    prev.status = "superseded"
            working.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"utt-{uuid4().hex[:10]}",
                    field="authored_utterance",
                    value=sanitize_planner_text(action.text, 240),
                    status="current",
                    provenance="founder_verbatim",
                    is_unknown=False,
                    reported_at_revision=expected_rev + 1,
                )
            )
            working.append_history("founder", action.text)
            record_current_refusal(working, text=action.text, revision=expected_rev + 1)

        working.locale = payload.locale
        working.as_of = today_iso

    # Server-bound synthetic multi-turn test session + scenario-bound context gate
    synth_sess: SyntheticTestSessionState | None = None
    claim: SyntheticTurnClaim | None = None
    if enforce_synthetic_only or working.synthetic_session_id is not None:
        enforce_synthetic_only = True
        synth_sess = observed_synth
        live_synth = synthetic_store.get(
            authority.founder_id, authority.session_id, authority.permission_epoch
        )
        if synth_sess is not None and (
            live_synth is None
            or live_synth.synthetic_session_id != synth_sess.synthetic_session_id
        ):
            raise _concurrent_modification_error()
        # Use current state, not the pre-await clone, for expiry/revocation and claims.
        synth_sess = live_synth if synth_sess is not None else None
        if synth_sess is None:
            raise SahayakError(
                code="SYNTHETIC_SESSION_REQUIRED",
                message_en="Open a server-bound synthetic test session before calling live planner turns.",
                message_te="లైవ్ పరీక్షా టర్న్‌కు ముందు సింథటిక్ టెస్ట్ సెషన్ ప్రారంభించండి.",
                message_hi="लाइव टेस्ट टर्न से पहले सिंथेटिक टेस्ट सत्र शुरू करें।",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if synth_sess.revoked:
            raise SahayakError(
                code="SYNTHETIC_SESSION_REVOKED",
                message_en="This synthetic test session has been revoked.",
                message_te="ఈ సింథటిక్ టెస్ట్ సెషన్ రద్దు చేయబడింది.",
                message_hi="यह सिंथेटिक टेस्ट सत्र रद्द कर दिया गया है।",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if now >= synth_sess.expires_at:
            raise SahayakError(
                code="SYNTHETIC_SESSION_EXPIRED",
                message_en="This synthetic test session has expired. Open a new one to continue.",
                message_te="ఈ సింథటిక్ టెస్ట్ సెషన్ గడువు ముగిసింది.",
                message_hi="इस सिंथेटिक टेस्ट सत्र की समय सीमा समाप्त हो गई है।",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if (
            working.synthetic_scenario_id != synth_sess.scenario_id
            or payload.locale != synth_sess.locale
        ):
            raise SahayakError(
                code="SYNTHETIC_SESSION_SCENARIO_MISMATCH",
                message_en="This turn does not match the scenario or locale bound to the synthetic test session.",
                message_te="ఈ టర్న్ సింథటిక్ టెస్ట్ సెషన్‌కు సరిపోలడం లేదు.",
                message_hi="यह टर्न सिंथेटिक टेस्ट सत्र के परिदृश्य या भाषा से मेल नहीं खाता।",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if is_start:
            if synth_sess.bound_case_id is not None:
                raise SahayakError(
                    code="SYNTHETIC_SESSION_CASE_ALREADY_BOUND",
                    message_en="This synthetic test session is already bound to a case. Revoke and start a new session to switch cases.",
                    message_te="ఈ సింథటిక్ టెస్ట్ సెషన్ ఇప్పటికే మరో కేసుకు జోడించబడింది.",
                    message_hi="यह सिंथेटिक टेस्ट सत्र पहले से किसी केस से जुड़ा हुआ है।",
                    status_code=status.HTTP_409_CONFLICT,
                )
        else:
            if (
                working.synthetic_session_id != synth_sess.synthetic_session_id
                or synth_sess.bound_case_id != working.case_id
                or synth_sess.bound_case_revision != expected_rev
                or synth_sess.bound_snapshot_id != expected_snap
                or synth_sess.bound_as_of != expected_as_of
            ):
                raise _stale_state_error("synthetic session bound case/revision mismatch", cur_ref)
        if not validate_synthetic_case_context(
            state=working, action_text=action_text, is_start=is_start
        ):
            raise SahayakError(
                code="REAL_FOUNDER_DATA_BLOCKED",
                message_en=(
                    "Real founder data egress is gated off. The complete current case context "
                    "must match server-allowlisted synthetic developer-only inputs."
                ),
                message_te="నిజమైన వ్యక్తిగత డేటా పంపడం ప్రస్తుతం నిలిపివేయబడింది.",
                message_hi="असली संस्थापक डेटा भेजना अभी बंद है।",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        normalized_utterance = (
            normalize_synthetic_text(action_text) if action_text is not None else None
        )
        if normalized_utterance is not None and normalized_utterance in synth_sess.used_utterances:
            raise SahayakError(
                code="SYNTHETIC_UTTERANCE_ALREADY_USED",
                message_en="This synthetic utterance has already been attempted in this run.",
                message_te="ఈ పరీక్షలో ఈ వాక్యాన్ని ఇప్పటికే ఉపయోగించారు.",
                message_hi="इस परीक्षण में यह वाक्य पहले ही इस्तेमाल हो चुका है।",
                status_code=status.HTTP_409_CONFLICT,
            )
        claim = synthetic_store.claim_turn(
            observed=synth_sess,
            case_id=working.case_id,
            expected_ref=None if is_start else cur_ref,
            action_key=action.model_dump_json(),
            normalized_utterance=normalized_utterance,
            now=now_utc or datetime.now(UTC),
        )
        if claim is None:
            raise _concurrent_modification_error()
        working.synthetic_session_id = synth_sess.synthetic_session_id

    try:
        # Durable bounded attempt reservation BEFORE any outbound provider call
        reservation = await budget.reserve_attempt(
            founder_id=authority.founder_id,
            case_id=working.case_id,
            pinned_model=pinned_model,
            max_per_case=max_attempts_per_case,
            max_per_owner_hour=max_attempts_per_owner_hour,
            synthetic_session_id=(synth_sess.synthetic_session_id if synth_sess is not None else None),
            max_per_synthetic_session=(synth_sess.max_attempts if synth_sess is not None else None),
        )

        grounding = build_grounding_packet(working, as_of=eval_date)
        user_payload = _build_user_payload(
            state=working,
            action=action,
            grounding_dict=grounding.to_prompt_dict(),
        )
        turn_schema = _response_schema_for_turn(
            require_roadmap=(working.chosen_hypothesis_id is not None),
            allowed_evidence_ids=[e.id for e in grounding.evidence_catalog],
        )

        async def _revalidate_before_dispatch() -> None:
            res = check_authorized()
            if res is not None:
                await res
            await authority_verifier.verify_planner_access(
                founder_id=authority.founder_id,
                permission_epoch=authority.permission_epoch,
                session_id=authority.session_id,
                session_token_hash=authority.session_token_hash,
                require_egress_grant=True,
            )
            # The HTTP route's final guard is synchronous; recheck the emergency
            # stop/audience after the authority await as well as before it.
            if claim is not None:
                res = check_authorized()
                if res is not None:
                    await res
                    await authority_verifier.verify_planner_access(
                        founder_id=authority.founder_id,
                        permission_epoch=authority.permission_epoch,
                        session_id=authority.session_id,
                        session_token_hash=authority.session_token_hash,
                        require_egress_grant=True,
                    )
            if not is_start and not store.matches_expected_state(
                expected_owner_id=authority.founder_id,
                expected_session_id=authority.session_id,
                expected_permission_epoch=authority.permission_epoch,
                case_id=working.case_id,
                expected_revision=expected_rev,
                expected_snapshot_id=expected_snap,
                expected_as_of=expected_as_of,
                require_active=True,
            ):
                raise _concurrent_modification_error()
            if enforce_synthetic_only and synth_sess is not None:
                live_synth = synthetic_store.get(
                    authority.founder_id,
                    authority.session_id,
                    authority.permission_epoch,
                )
                if live_synth is None or live_synth.synthetic_session_id != synth_sess.synthetic_session_id:
                    raise SahayakError(
                        code="SYNTHETIC_SESSION_REQUIRED",
                        message_en="Synthetic test session is no longer active.",
                        message_te="సింథటిక్ టెస్ట్ సెషన్ అందుబాటులో లేదు.",
                        message_hi="सिंथेटिक टेस्ट सत्र अब सक्रिय नहीं है।",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                if live_synth.revoked:
                    raise SahayakError(
                        code="SYNTHETIC_SESSION_REVOKED",
                        message_en="This synthetic test session has been revoked.",
                        message_te="ఈ సింథటిక్ టెస్ట్ సెషన్ రద్దు చేయబడింది.",
                        message_hi="यह सिंथेटिक टेस्ट सत्र रद्द कर दिया गया है।",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                check_now = now_utc or datetime.now(UTC)
                if check_now >= live_synth.expires_at:
                    raise SahayakError(
                        code="SYNTHETIC_SESSION_EXPIRED",
                        message_en="This synthetic test session has expired.",
                        message_te="ఈ సింథటిక్ టెస్ట్ సెషన్ గడువు ముగిసింది.",
                        message_hi="इस सिंथेटिक टेस्ट सत्र की समय सीमा समाप्त हो गई है।",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                if (
                    claim is None
                    or claim.action_key != action.model_dump_json()
                    or not synthetic_store.claim_is_current(
                        synth_sess, claim, now=now_utc or datetime.now(UTC)
                    )
                ):
                    raise _concurrent_modification_error()
                if not is_start and (
                    live_synth.bound_case_id != working.case_id
                    or live_synth.bound_case_revision != expected_rev
                    or live_synth.bound_snapshot_id != expected_snap
                    or live_synth.bound_as_of != expected_as_of
                ):
                    raise _concurrent_modification_error()
                if not validate_synthetic_case_context(
                    state=working, action_text=action_text, is_start=is_start
                ):
                    raise SahayakError(
                        code="REAL_FOUNDER_DATA_BLOCKED",
                        message_en=(
                            "Real founder data egress is gated off. The complete current case context "
                            "must match server-allowlisted synthetic developer-only inputs."
                        ),
                        message_te="నిజమైన వ్యక్తిగత డేటా పంపడం ప్రస్తుతం నిలిపివేయబడింది.",
                        message_hi="असली संस्थापक डेटा भेजना अभी बंद है।",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )

        if claim is not None:
            await _revalidate_before_dispatch()
        t_start = time.perf_counter()
        # Single gateway call strictly — NO hidden automatic retry or repair multiplication!
        # Report the conservative remaining budget at this reservation, including
        # the private synthetic-session cap. It is not authorization to retry;
        # current session status and all guards still apply to any next request.
        remaining_at_reservation = min(reservation.case_remaining, reservation.owner_hour_remaining)
        if reservation.synthetic_session_remaining is not None:
            remaining_at_reservation = min(remaining_at_reservation, reservation.synthetic_session_remaining)
        try:
            gw_res = await gateway.generate_plan_turn(
                system_prompt=_system_prompt_for_locale(working.locale),
                user_payload=user_payload,
                response_schema=turn_schema,
                check_authorized=_revalidate_before_dispatch,
            )
        except PlannerProviderError as exc:
            exc.budget_remaining = remaining_at_reservation
            raise

        # Post-model / pre-commit re-authorization: catch in-flight logout, consent revocation, epoch bump, or stop switch!
        await _revalidate_before_dispatch()

        candidate = working.clone()
        turn_id = _new_turn_id()
        next_rev = 1 if is_start else expected_rev + 1
        candidate.revision = next_rev

        # Record model extractions STRICTLY as unconfirmed draft suggestions (never confirmed facts!)
        _record_unconfirmed_model_suggestions(
            candidate,
            gw_res.raw_payload,
            source_turn_id=turn_id,
            proposed_at_revision=next_rev,
        )

        # Grounding stays strictly bound to confirmed founder statements & confirmed cash/category
        cand_grounding = build_grounding_packet(candidate, as_of=eval_date)
        snapshot_id = _new_snapshot_id(next_rev)
        next_case_ref = PlannerCaseRef(
            case_id=candidate.case_id,
            snapshot_id=snapshot_id,
            revision=next_rev,
            as_of=candidate.as_of,
        )

        chosen_title = (
            next(
                (h.title for h in candidate.model_hypotheses if h.id == candidate.chosen_hypothesis_id),
                None,
            )
            if candidate.chosen_hypothesis_id
            else None
        )

        final_turn, final_roadmap, errs = validate_and_project_model_output(
            raw_payload=gw_res.raw_payload,
            turn_id=turn_id,
            case_ref=next_case_ref,
            locale=candidate.locale,
            evidence_catalog=cand_grounding.evidence_catalog,
            allowed_stage_fallback=candidate.stage,
            chosen_hypothesis_id=candidate.chosen_hypothesis_id,
            chosen_model_title=chosen_title,
            existing_hypothesis_ids={h.id for h in candidate.model_hypotheses},
            previously_asked_questions=candidate.asked_questions,
            known_fact_fields=_collect_known_fact_fields(working),
            reviewed_task_ids=(
                {action.task_id} if isinstance(action, PlannerReviewTaskAction) else None
            ),
            financing_requested=effective_financing_authority(candidate)[0],
            available_business_cash_paise=cand_grounding.available_business_cash_paise,
            zero_capital_mode=cand_grounding.zero_capital_mode,
            has_cash_shortfall=cand_grounding.has_cash_shortfall,
            spendable_cash_unknown=cand_grounding.spendable_cash_unknown,
            previous_turn=None if is_start else base_state.latest_turn,
            seen_turn_ids=candidate.seen_turn_ids,
            seen_snapshot_ids=candidate.seen_snapshot_ids,
        )

        if errs or final_turn is None:
            raise PlannerProviderError(
                code="PLANNER_OUTPUT_REJECTED",
                status_code=502,
                retryable=True,
                requested_model=gw_res.requested_model,
                observed_model=gw_res.actual_model_id,
                finish_reason=gw_res.finish_reason,
                rejection_reason="planner_output_validation_failed",
                diagnostics={
                    "candidate_completeness": "single_complete",
                    "finish_reason_status": "stop" if gw_res.finish_reason == "STOP" else "not_evaluated",
                    "thought_or_tool_content": "none",
                    "final_text_thought_signature": (
                        "valid_final_text" if gw_res.final_text_thought_signature_present else "absent"
                    ),
                    "token_accounting": (
                        "verified_with_thoughts" if gw_res.thoughts_tokens > 0 else "verified"
                    ),
                    "validation_category": classify_validation_errors(errs),
                },
                attempts=1,
                budget_remaining=remaining_at_reservation,
                # Validator errors may contain untrusted model-supplied identifiers.
                # Return only the fixed, localized hold messages and closed enum category.
            )

        candidate.stage = final_turn.stage
        candidate.current_snapshot_id = final_turn.case_ref.snapshot_id
        candidate.seen_turn_ids.add(final_turn.turn_id)
        candidate.seen_snapshot_ids.add(final_turn.case_ref.snapshot_id)
        candidate.verified_evidence = cand_grounding.verified_evidence
        candidate.checked_calculations = cand_grounding.checked_calculations
        candidate.decision_receipt = cand_grounding.decision_receipt
        candidate.last_receipt_request = cand_grounding.receipt_request
        candidate.last_scenario_request = cand_grounding.scenario_request
        candidate.last_policy_facts = cand_grounding.policy_facts
        candidate.catchment_warnings = cand_grounding.catchment_warnings

        if isinstance(final_turn.interaction, PlannerOptionsInteraction):
            raw_opts = gw_res.raw_payload.get("options")
            raw_by_id = {
                str(item.get("id")): item
                for item in (raw_opts if isinstance(raw_opts, list) else [])
                if isinstance(item, dict)
            }
            new_hyps: list[ModelHypothesisRecord] = []
            for opt in final_turn.interaction.options:
                meta = raw_by_id.get(opt.id, {})
                new_hyps.append(
                    ModelHypothesisRecord(
                        id=opt.id,
                        title=opt.title,
                        business_model_type=sanitize_planner_text(
                            meta.get("business_model_type") or candidate.suggested_category or candidate.business_category,
                            80,
                        ),
                        reason=opt.reason,
                        target_customers=sanitize_planner_text(
                            meta.get("target_customers") or "Local buyers (unverified)", 180
                        ),
                        evidence_refs=list(opt.evidence_refs),
                        unknowns=list(opt.unknowns),
                        status="proposed",
                        proposed_at_revision=candidate.revision,
                    )
                )
            for old_h in candidate.model_hypotheses:
                if old_h.status == "proposed":
                    old_h.status = "stale"
            candidate.model_hypotheses.extend(new_hyps)

        if final_roadmap is not None:
            candidate.establishment_roadmap = final_roadmap
        elif (
            final_turn.interaction.kind in ("question", "options")
            and candidate.establishment_roadmap is not None
        ):
            candidate.establishment_roadmap.stale = True

        if isinstance(final_turn.interaction, PlannerQuestionInteraction):
            raw_q = gw_res.raw_payload.get("question")
            target_field = (
                str(raw_q.get("target_field") or "")
                if isinstance(raw_q, dict)
                else ""
            )
            candidate.asked_questions.append(
                {
                    "id": final_turn.interaction.id,
                    "text": final_turn.interaction.text,
                    "target_field": target_field,
                }
            )

        candidate.latest_turn = final_turn
        candidate.append_history("assistant", final_turn.reply)

        total_latency_ms = max(0, int((time.perf_counter() - t_start) * 1000))
        candidate.telemetry.append(
            PlannerTurnTelemetry(
                turn_id=final_turn.turn_id,
                actual_model_id=gw_res.actual_model_id,
                requested_model_id=gw_res.requested_model,
                execution_mode=gw_res.execution_mode,
                finish_reason=gw_res.finish_reason,
                attempts=1,
                input_tokens=gw_res.input_tokens,
                output_tokens=gw_res.output_tokens,
                latency_ms=total_latency_ms,
                validation_passed=True,
                repair_attempted=False,
            )
        )
        thoughts_tok = int(getattr(gw_res, "thoughts_tokens", 0) or 0)
        final_sig_present = bool(getattr(gw_res, "final_text_thought_signature_present", False))
        candidate.turn_usage_records.append(
            SyntheticSessionTurnUsage(
                turn_id=final_turn.turn_id,
                requested_model_id=gw_res.requested_model,
                actual_model_id=gw_res.actual_model_id,
                execution_mode=gw_res.execution_mode,
                finish_reason=gw_res.finish_reason,
                attempts=1,
                input_tokens=gw_res.input_tokens,
                output_tokens=gw_res.output_tokens,
                thoughts_tokens=thoughts_tok,
                total_tokens=gw_res.input_tokens + gw_res.output_tokens + thoughts_tok,
                latency_ms=total_latency_ms,
                final_text_thought_signature_present=final_sig_present,
                validation_passed=True,
            )
        )

        # For a scoped run, never commit a case without simultaneously consuming its
        # exact claim and binding its new revision. Lock order is run -> case.
        def _commit_case() -> bool:
            if is_start:
                return store.insert_if_absent(candidate)
            return store.compare_and_set(
                expected_owner_id=authority.founder_id,
                expected_session_id=authority.session_id,
                expected_permission_epoch=authority.permission_epoch,
                case_id=candidate.case_id,
                expected_revision=expected_rev,
                expected_snapshot_id=expected_snap,
                expected_as_of=expected_as_of,
                new_state=candidate,
                require_active=True,
            )

        if synth_sess is not None and claim is not None:
            committed = synthetic_store.commit_turn(
                observed=synth_sess,
                claim=claim,
                new_ref=candidate.current_case_ref(),
                commit_case=_commit_case,
                now=now_utc or datetime.now(UTC),
            )
        else:
            committed = _commit_case()
        if not committed:
            raise _concurrent_modification_error()

        record_pipeline_trace(
            stage="cofounder.planner.turn",
            business_category=candidate.business_category,
            asr_model="none",
            llm_model=gw_res.actual_model_id,
            tts_model="none",
            vlm_model="none",
            latency_ms=total_latency_ms,
            payload={
                "execution_mode": gw_res.execution_mode,
                "finish_reason": gw_res.finish_reason,
                "locale": candidate.locale,
                "stage": candidate.stage,
                "interaction_kind": final_turn.interaction.kind,
                "revision": candidate.revision,
                "attempts": 1,
                "repair_attempted": False,
                "input_tokens": gw_res.input_tokens,
                "output_tokens": gw_res.output_tokens,
                "has_roadmap": candidate.establishment_roadmap is not None,
            },
        )

        return final_turn

    finally:
        if synth_sess is not None and claim is not None:
            synthetic_store.release_turn(synth_sess, claim)


async def get_planner_case_detail(
    *,
    case_id: str,
    authority: PlannerAuthorityContext,
    expected_synthetic_session_id: str | None = None,
    authority_verifier: PlannerAuthorityVerifier,
    store: PlannerSessionStore = planner_session_store,
    synthetic_store: SyntheticTestSessionStore = synthetic_test_session_store,
) -> FounderPlannerCaseDetail:
    observed_synth = (
        synthetic_store.get(authority.founder_id, authority.session_id, authority.permission_epoch)
        if expected_synthetic_session_id is not None
        else None
    )
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=False,
    )
    state = store.get(
        authority.founder_id,
        case_id,
        session_id=authority.session_id,
        permission_epoch=authority.permission_epoch,
    )
    if state is None or state.latest_turn is None:
        raise _case_not_found_error()
    if expected_synthetic_session_id is not None:
        current = synthetic_store.get(
            authority.founder_id, authority.session_id, authority.permission_epoch
        )
        if (
            observed_synth is None
            or observed_synth.synthetic_session_id != expected_synthetic_session_id
            or current is None
            or current.synthetic_session_id != expected_synthetic_session_id
            or current.revoked
            or datetime.now(UTC) >= current.expires_at
            or current.in_flight is not None
            or state.synthetic_session_id != current.synthetic_session_id
            or current.bound_case_id != state.case_id
            or current.bound_case_revision != state.revision
            or current.bound_snapshot_id != state.current_snapshot_id
            or current.bound_as_of != state.as_of
        ):
            raise _case_not_found_error()
    return _state_to_detail(state)


def _build_allowed_next_turn(
    *,
    active_route: str,
    egress_consent_granted: bool,
    synth_sess: SyntheticTestSessionState | None,
    synth_status: str | None,
    attempts_remaining: int | None,
    state: PlannerCaseState | None,
) -> SyntheticAllowedNextTurn:
    if active_route == "blocked_by_kill_switch":
        return SyntheticAllowedNextTurn(can_advance=False, blocked_reason="kill_switch_active")
    if active_route == "live_model_disabled":
        return SyntheticAllowedNextTurn(can_advance=False, blocked_reason="live_model_disabled")
    if active_route == "blocked_by_environment":
        return SyntheticAllowedNextTurn(can_advance=False, blocked_reason="environment_blocked")
    if not egress_consent_granted:
        return SyntheticAllowedNextTurn(can_advance=False, blocked_reason="egress_consent_required")
    if synth_sess is None:
        return SyntheticAllowedNextTurn(can_advance=False, blocked_reason="synthetic_session_required")
    if synth_status == "revoked":
        return SyntheticAllowedNextTurn(
            can_advance=False,
            blocked_reason="synthetic_session_revoked",
            expected_locale=synth_sess.locale,
        )
    if synth_status == "expired":
        return SyntheticAllowedNextTurn(
            can_advance=False,
            blocked_reason="synthetic_session_expired",
            expected_locale=synth_sess.locale,
        )
    if attempts_remaining is not None and attempts_remaining <= 0:
        return SyntheticAllowedNextTurn(
            can_advance=False,
            blocked_reason="attempt_budget_exhausted",
            expected_locale=synth_sess.locale,
            expected_case_ref=(state.current_case_ref() if state is not None else None),
        )
    if synth_sess.in_flight is not None:
        return SyntheticAllowedNextTurn(
            can_advance=False,
            blocked_reason="case_inactive",
            expected_locale=synth_sess.locale,
            expected_case_ref=(state.current_case_ref() if state is not None else None),
        )
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID.get(synth_sess.scenario_id)
    if scenario is None:
        return SyntheticAllowedNextTurn(can_advance=False, blocked_reason="synthetic_session_required")

    edits_avail = bool(scenario.allowed_confirmed_edits)
    sched_avail = bool(scenario.allowed_dated_cash_schedules)
    if state is None:
        if scenario.start_utterance in synth_sess.used_utterances:
            return SyntheticAllowedNextTurn(
                can_advance=False,
                blocked_reason="no_remaining_synthetic_utterances",
                expected_locale=synth_sess.locale,
            )
        return SyntheticAllowedNextTurn(
            can_advance=True,
            blocked_reason="none",
            expected_locale=synth_sess.locale,
            expected_case_ref=None,
            allowed_actions=[
                SyntheticAllowedAction(kind="start", allowed_texts=[scenario.start_utterance])
            ],
            allowed_confirmed_edits_available=False,
            allowed_dated_cash_schedule_available=False,
        )
    if not validate_synthetic_case_context(state=state):
        return SyntheticAllowedNextTurn(
            can_advance=False,
            blocked_reason="case_not_synthetic_approved",
            expected_locale=state.locale,
            expected_case_ref=state.current_case_ref(),
        )
    if state.status != "active":
        return SyntheticAllowedNextTurn(
            can_advance=False,
            blocked_reason="case_inactive",
            expected_locale=state.locale,
            expected_case_ref=state.current_case_ref(),
        )
    assert state.latest_turn is not None
    inter = state.latest_turn.interaction
    actions: list[SyntheticAllowedAction] = []
    if isinstance(inter, PlannerQuestionInteraction):
        unused = sorted(u for u in scenario.allowed_followups if u not in synth_sess.used_utterances)
        if not unused:
            return SyntheticAllowedNextTurn(
                can_advance=False,
                blocked_reason="no_remaining_synthetic_utterances",
                expected_locale=state.locale,
                expected_case_ref=state.current_case_ref(),
                allowed_confirmed_edits_available=edits_avail,
                allowed_dated_cash_schedule_available=sched_avail,
            )
        actions.append(
            SyntheticAllowedAction(kind="answer", question_id=inter.id, allowed_texts=unused)
        )
    elif isinstance(inter, PlannerOptionsInteraction):
        for opt in inter.options:
            actions.append(
                SyntheticAllowedAction(kind="consider", hypothesis_id=opt.id, label=opt.title)
            )
    elif isinstance(inter, PlannerTaskInteraction):
        actions.append(
            SyntheticAllowedAction(kind="review_task", task_id=inter.task.id, label=inter.task.title)
        )
    return SyntheticAllowedNextTurn(
        can_advance=True,
        blocked_reason="none",
        expected_locale=state.locale,
        expected_case_ref=state.current_case_ref(),
        allowed_actions=actions,
        allowed_confirmed_edits_available=edits_avail,
        allowed_dated_cash_schedule_available=sched_avail,
    )


async def create_synthetic_test_session(
    *,
    payload: SyntheticTestSessionCreateRequest,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
    budget: PlannerAttemptBudget,
    pinned_model: str,
    live_model_enabled: bool,
    real_founder_data_allowed: bool,
    emergency_stop_egress: bool,
    app_env: str,
    has_injected_gateway: bool,
    max_attempts_per_case: int,
    store: PlannerSessionStore = planner_session_store,
    synthetic_store: SyntheticTestSessionStore = synthetic_test_session_store,
    now_utc: datetime | None = None,
) -> FounderPlannerSyntheticSessionStatusResponse:
    """Create a server-bound synthetic multi-turn test session for (owner, session_id, epoch)."""
    observed_synth = synthetic_store.get(
        authority.founder_id, authority.session_id, authority.permission_epoch
    )
    observed_at = now_utc or datetime.now(UTC)
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=True,
    )
    if app_env not in ("development", "test"):
        raise SahayakError(
            code="REAL_FOUNDER_DATA_BLOCKED",
            message_en="Synthetic developer-only planner sessions are restricted to development/test.",
            message_te="డెవలపర్ పరీక్షా సెషన్‌లు అభివృద్ధి వాతావరణంలో మాత్రమే అనుమతించబడతాయి.",
            message_hi="सिंथेटिक टेस्ट सत्र केवल विकास वातावरण में अनुमत हैं।",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID[payload.scenario_id]
    now = now_utc or datetime.now(UTC)
    max_att = min(payload.max_attempts, max(1, max_attempts_per_case))
    sess = SyntheticTestSessionState(
        synthetic_session_id=f"synth-{uuid4().hex[:16]}",
        owner_id=authority.founder_id,
        session_id=authority.session_id,
        permission_epoch=authority.permission_epoch,
        scenario_id=scenario.scenario_id,
        locale=scenario.locale,
        created_at=now,
        expires_at=now + timedelta(seconds=payload.ttl_seconds),
        max_attempts=max_att,
    )
    if (
        (observed_synth is not None and not observed_synth.revoked
         and observed_at < observed_synth.expires_at)
        or not synthetic_store.create_if_inactive(sess, now=now, observed=observed_synth)
    ):
        raise SahayakError(
            code="SYNTHETIC_SESSION_ALREADY_ACTIVE",
            message_en="Close the existing synthetic session before opening another.",
            message_te="మరో పరీక్ష సెషన్ తెరవడానికి ముందు ప్రస్తుత సెషన్ ముగించండి.",
            message_hi="नया परीक्षण सत्र खोलने से पहले मौजूदा सत्र बंद करें।",
            status_code=status.HTTP_409_CONFLICT,
        )
    return await get_synthetic_session_status(
        case_id=None,
        expected_synthetic_session_id=sess.synthetic_session_id,
        authority=authority,
        authority_verifier=authority_verifier,
        budget=budget,
        pinned_model=pinned_model,
        live_model_enabled=live_model_enabled,
        real_founder_data_allowed=real_founder_data_allowed,
        emergency_stop_egress=emergency_stop_egress,
        app_env=app_env,
        has_injected_gateway=has_injected_gateway,
        store=store,
        synthetic_store=synthetic_store,
        now_utc=now_utc,
    )


async def revoke_synthetic_test_session(
    *,
    authority: PlannerAuthorityContext,
    expected_synthetic_session_id: str | None = None,
    authority_verifier: PlannerAuthorityVerifier,
    budget: PlannerAttemptBudget,
    pinned_model: str,
    live_model_enabled: bool,
    real_founder_data_allowed: bool,
    emergency_stop_egress: bool,
    app_env: str,
    has_injected_gateway: bool,
    store: PlannerSessionStore = planner_session_store,
    synthetic_store: SyntheticTestSessionStore = synthetic_test_session_store,
    now_utc: datetime | None = None,
) -> FounderPlannerSyntheticSessionStatusResponse:
    observed = synthetic_store.get(
        authority.founder_id, authority.session_id, authority.permission_epoch
    )
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=False,
    )
    if observed is None or (
        expected_synthetic_session_id is not None
        and observed.synthetic_session_id != expected_synthetic_session_id
    ):
        raise _case_not_found_error()
    revoked = synthetic_store.revoke(
        authority.founder_id,
        authority.session_id,
        authority.permission_epoch,
        expected_synthetic_session_id=observed.synthetic_session_id,
    )
    if revoked is None:
        raise SahayakError(
            code="SYNTHETIC_SESSION_NOT_FOUND",
            message_en="No active synthetic test session found for this account or session.",
            message_te="ఈ సెషన్ కోసం సింథటిక్ టెస్ట్ సెషన్ లేదు.",
            message_hi="इस सत्र के लिए कोई सिंथेटिक टेस्ट सत्र नहीं मिला।",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return await get_synthetic_session_status(
        case_id=None,
        expected_synthetic_session_id=revoked.synthetic_session_id,
        authority=authority,
        authority_verifier=authority_verifier,
        budget=budget,
        pinned_model=pinned_model,
        live_model_enabled=live_model_enabled,
        real_founder_data_allowed=real_founder_data_allowed,
        emergency_stop_egress=emergency_stop_egress,
        app_env=app_env,
        has_injected_gateway=has_injected_gateway,
        store=store,
        synthetic_store=synthetic_store,
        now_utc=now_utc,
    )


async def get_synthetic_session_status(
    *,
    case_id: str | None,
    expected_synthetic_session_id: str | None = None,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
    budget: PlannerAttemptBudget,
    pinned_model: str,
    live_model_enabled: bool,
    real_founder_data_allowed: bool,
    emergency_stop_egress: bool,
    app_env: str,
    has_injected_gateway: bool,
    store: PlannerSessionStore = planner_session_store,
    synthetic_store: SyntheticTestSessionStore = synthetic_test_session_store,
    now_utc: datetime | None = None,
) -> FounderPlannerSyntheticSessionStatusResponse:
    """Return server-bound synthetic test-session route, authority, cap, allowed next turn & usage."""
    observed = synthetic_store.get(
        authority.founder_id, authority.session_id, authority.permission_epoch
    )
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=False,
    )
    egress_consent_granted = True
    try:
        await authority_verifier.verify_planner_access(
            founder_id=authority.founder_id,
            permission_epoch=authority.permission_epoch,
            session_id=authority.session_id,
            session_token_hash=authority.session_token_hash,
            require_egress_grant=True,
        )
    except SahayakError as exc:
        if exc.code == "PURPOSE_GRANT_REQUIRED":
            egress_consent_granted = False
        else:
            raise

    synthetic_only_enforced = not has_injected_gateway and not real_founder_data_allowed
    if emergency_stop_egress:
        active_route = "blocked_by_kill_switch"
    elif app_env not in ("development", "test"):
        active_route = "blocked_by_environment"
    elif has_injected_gateway:
        active_route = "mock_injected"
    elif not live_model_enabled:
        active_route = "live_model_disabled"
    elif not real_founder_data_allowed:
        active_route = "live_gemini_synthetic_only"
    else:
        active_route = "live_gemini_real_data"

    now = now_utc or datetime.now(UTC)
    synth_sess = synthetic_store.get(
        authority.founder_id,
        authority.session_id,
        authority.permission_epoch,
    )
    if (
        (observed is None) != (synth_sess is None)
        or (
            observed is not None and synth_sess is not None
            and observed.synthetic_session_id != synth_sess.synthetic_session_id
        )
        or (
            expected_synthetic_session_id is not None
            and (synth_sess is None or synth_sess.synthetic_session_id != expected_synthetic_session_id)
        )
    ):
        raise _concurrent_modification_error()
    if case_id is not None and (
        synth_sess is None or synth_sess.bound_case_id != case_id
    ):
        raise _case_not_found_error()
    synth_summary: SyntheticTestSessionSummary | None = None
    synth_status: str | None = None
    attempts_remaining: int | None = None
    if synth_sess is not None:
        used = await budget.get_synthetic_session_attempts_used(
            founder_id=authority.founder_id,
            synthetic_session_id=synth_sess.synthetic_session_id,
        )
        # Consent and exact revision/claim may have changed while reading the budget.
        # Do not present a historical run's usage as current.
        await authority_verifier.verify_planner_access(
            founder_id=authority.founder_id,
            permission_epoch=authority.permission_epoch,
            session_id=authority.session_id,
            session_token_hash=authority.session_token_hash,
            require_egress_grant=False,
        )
        try:
            await authority_verifier.verify_planner_access(
                founder_id=authority.founder_id,
                permission_epoch=authority.permission_epoch,
                session_id=authority.session_id,
                session_token_hash=authority.session_token_hash,
                require_egress_grant=True,
            )
            egress_consent_granted = True
        except SahayakError as exc:
            if exc.code != "PURPOSE_GRANT_REQUIRED":
                raise
            egress_consent_granted = False
        if synthetic_store.get(
            authority.founder_id, authority.session_id, authority.permission_epoch
        ) != synth_sess:
            raise _concurrent_modification_error()
        now = now_utc or datetime.now(UTC)
        attempts_remaining = max(0, synth_sess.max_attempts - used)
        rem_sec = max(0, int((synth_sess.expires_at - now).total_seconds()))
        if synth_sess.revoked:
            synth_status = "revoked"
        elif now >= synth_sess.expires_at:
            synth_status = "expired"
        elif attempts_remaining <= 0:
            synth_status = "budget_exhausted"
        else:
            synth_status = "active"
        synth_summary = SyntheticTestSessionSummary(
            synthetic_session_id=synth_sess.synthetic_session_id,
            scenario_id=synth_sess.scenario_id,  # type: ignore[arg-type]
            locale=synth_sess.locale,
            status=synth_status,  # type: ignore[arg-type]
            created_at=synth_sess.created_at.isoformat(),
            expires_at=synth_sess.expires_at.isoformat(),
            remaining_seconds=rem_sec,
            max_attempts=synth_sess.max_attempts,
            attempts_used=used,
            attempts_remaining=attempts_remaining,
            bound_case_id=synth_sess.bound_case_id,
            bound_case_revision=synth_sess.bound_case_revision,
            bound_snapshot_id=synth_sess.bound_snapshot_id,
            bound_as_of=synth_sess.bound_as_of,
        )

    effective_case_id = case_id
    if effective_case_id is None and synth_sess is not None and synth_sess.bound_case_id is not None:
        effective_case_id = synth_sess.bound_case_id
    elif (
        case_id is not None
        and synth_sess is not None
        and synth_sess.bound_case_id is not None
        and case_id != synth_sess.bound_case_id
    ):
        raise _case_not_found_error()

    auth_mode = "cookie" if authority.auth_mode == "cookie" else "bearer"
    base_kwargs: dict[str, Any] = {
        "auth_mode": auth_mode,
        "permission_epoch": authority.permission_epoch,
        "pinned_model": pinned_model,
        "active_model_route": active_route,
        "live_model_enabled": live_model_enabled,
        "real_founder_data_allowed": real_founder_data_allowed,
        "synthetic_only_enforced": synthetic_only_enforced or synth_sess is not None,
        "adult_audience_verified": True,
        "egress_consent_granted": egress_consent_granted,
        "approved_synthetic_scenario_ids": [s.scenario_id for s in APPROVED_SYNTHETIC_SCENARIOS],
        "synthetic_session": synth_summary,
    }

    if effective_case_id is None:
        return FounderPlannerSyntheticSessionStatusResponse(
            **base_kwargs,
            allowed_next_turn=_build_allowed_next_turn(
                active_route=active_route,
                egress_consent_granted=egress_consent_granted,
                synth_sess=synth_sess,
                synth_status=synth_status,
                attempts_remaining=attempts_remaining,
                state=None,
            ),
        )

    state = store.get(
        authority.founder_id,
        effective_case_id,
        session_id=authority.session_id,
        permission_epoch=authority.permission_epoch,
    )
    if (
        state is None
        or state.latest_turn is None
        or synth_sess is None
        or state.synthetic_session_id != synth_sess.synthetic_session_id
        or state.current_case_ref().revision != synth_sess.bound_case_revision
        or state.current_snapshot_id != synth_sess.bound_snapshot_id
        or state.as_of != synth_sess.bound_as_of
    ):
        raise _case_not_found_error()

    records = list(state.turn_usage_records)
    live_turns = sum(1 for r in records if r.execution_mode == "live_gemini")
    mock_turns = sum(1 for r in records if r.execution_mode == "mock_injected")
    actual_live_verified = (
        live_turns >= 1
        and mock_turns == 0
        and all(
            r.actual_model_id == pinned_model and r.finish_reason == "STOP" and r.validation_passed
            for r in records
        )
    )
    return FounderPlannerSyntheticSessionStatusResponse(
        **base_kwargs,
        allowed_next_turn=_build_allowed_next_turn(
            active_route=active_route,
            egress_consent_granted=egress_consent_granted,
            synth_sess=synth_sess,
            synth_status=synth_status,
            attempts_remaining=attempts_remaining,
            state=state,
        ),
        case_bound=True,
        case_ref=state.current_case_ref(),
        synthetic_approved=state.synthetic_approved,
        synthetic_scenario_id=state.synthetic_scenario_id,
        turns_recorded=len(records),
        live_gemini_turns=live_turns,
        mock_injected_turns=mock_turns,
        actual_live_gemini_verified=actual_live_verified,
        total_input_tokens=sum(r.input_tokens for r in records),
        total_output_tokens=sum(r.output_tokens for r in records),
        total_thoughts_tokens=sum(r.thoughts_tokens for r in records),
        total_tokens=sum(r.total_tokens for r in records),
        last_turn=(records[-1] if records else None),
    )


async def edit_planner_case(
    *,
    case_id: str,
    payload: FounderPlannerEditRequest,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
    store: PlannerSessionStore = planner_session_store,
    synthetic_store: SyntheticTestSessionStore = synthetic_test_session_store,
    as_of_date: date | None = None,
) -> FounderPlannerCaseDetail:
    """Explicit founder edit/confirmation/withdrawal with atomic CAS & scoped invalidation."""
    observed_synth = synthetic_store.get(
        authority.founder_id, authority.session_id, authority.permission_epoch
    )
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=False,
    )
    state = store.get(
        authority.founder_id,
        case_id,
        session_id=authority.session_id,
        permission_epoch=authority.permission_epoch,
    )
    if state is None or state.latest_turn is None:
        raise _case_not_found_error()
    cur_ref = state.current_case_ref()
    if (
        payload.expected_revision != cur_ref.revision
        or payload.expected_snapshot_id != cur_ref.snapshot_id
        or payload.expected_as_of != cur_ref.as_of
    ):
        raise _stale_state_error("revision, snapshot, or as_of mismatch", cur_ref)
    if payload.expected_dated_cash_schedule_revision is not None:
        cur_sched_rev = (
            state.confirmed_dated_cash_schedule.schedule_revision
            if state.confirmed_dated_cash_schedule is not None
            else 0
        )
        if payload.expected_dated_cash_schedule_revision != cur_sched_rev:
            raise _stale_state_error("dated_cash_schedule_revision mismatch", cur_ref)

    def _revokes_dated_cash(field_name: FactField, action_kind: str) -> bool:
        return field_name in ("available_capital", "dated_cash_event") and action_kind in (
            "withdraw", "mark_unknown",
        )

    # A single edit cannot both revoke the dated-cash basis and supply a new
    # confirmed schedule. Check before mutating the candidate; the founder can
    # revoke first, then separately review and confirm the replacement.
    selected_drafts = [
        d for d in state.proposed_fact_extractions
        if d.draft_id in payload.confirm_draft_ids and d.status == "unconfirmed_model_suggestion"
    ]
    revokes_dated_cash = (
        payload.clear_dated_cash
        or any(_revokes_dated_cash(p.field, p.action) for p in payload.updates)
        or any(_revokes_dated_cash(d.field, d.action) for d in selected_drafts)
    )
    attaches_dated_cash = payload.dated_cash_schedule is not None or any(
        d.field == "dated_cash_event"
        and d.dated_cash_opening_paise is not None
        and d.dated_cash_events
        for d in selected_drafts
    )
    if revokes_dated_cash and attaches_dated_cash:
        raise SahayakError(
            code="PLANNER_DATED_CASH_EDIT_CONFLICT",
            message_en="Remove the old cash schedule first. Review and confirm a replacement separately.",
            message_te="ముందుగా పాత నగదు షెడ్యూల్‌ను తొలగించండి. కొత్తదాన్ని విడిగా చూసి నిర్ధారించండి.",
            message_hi="पहले पुराना नकदी विवरण हटाएँ। नया विवरण अलग से जाँचकर पुष्टि करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    for patch in payload.updates:
        if patch.value and contains_disallowed_private_data(patch.value):
            raise SahayakError(
                code="PLANNER_PRIVATE_DATA_DETECTED",
                message_en="Remove personal identifiers, OTPs, bank details, or URLs.",
                message_te="వ్యక్తిగత గుర్తింపు సంఖ్యలు, OTP లేదా లింక్‌లను తీసివేయండి.",
                message_hi="व्यक्तिगत पहचान संख्या, OTP या लिंक हटा दें।",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
    if payload.dated_cash_schedule is not None:
        for ev in payload.dated_cash_schedule.events:
            if contains_disallowed_private_data(ev.label):
                raise SahayakError(
                    code="PLANNER_PRIVATE_DATA_DETECTED",
                    message_en="Remove personal identifiers, OTPs, bank details, or URLs from cash labels.",
                    message_te="నగదు లేబుల్స్ నుండి వ్యక్తిగత వివరాలు లేదా లింక్‌లను తీసివేయండి.",
                    message_hi="नकदी विवरण से व्यक्तिगत जानकारी या लिंक हटा दें।",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )

    eval_date = as_of_date or trusted_ist_today()
    if eval_date < date.fromisoformat(state.as_of):
        eval_date = date.fromisoformat(state.as_of)
    next_rev = state.revision + 1
    state.revision = next_rev
    state.as_of = eval_date.isoformat()
    state.locale = payload.locale
    invalidated_fields: list[str] = []

    def _clear_dated_cash_authority() -> None:
        # Clear structured and legacy projection inputs together. Preserve the
        # schedule revision counter so a stale attachment cannot become current.
        state.confirmed_dated_cash_schedule = None
        state.dated_cash_opening_paise = None
        state.dated_cash_events = []
        invalidated_fields.append("dated_cash_event")

    def _apply_confirmed_statement(
        field_name: FactField,
        action_kind: str,
        val: str,
        paise_val: int | None,
        is_unk: bool,
    ) -> None:
        invalidated_fields.append(field_name)
        for prev in state.founder_statements:
            if prev.field == field_name and prev.status == "current":
                prev.status = "withdrawn" if action_kind == "withdraw" else "superseded"
        if field_name == "financing_requested":
            # A generic edit or confirmed draft can revoke financing permission,
            # never grant it. Only the dedicated explicit boolean can restore it.
            set_financing_authority(
                state, revision=next_rev, requested=False,
                refused=action_kind == "set" and not is_unk and explicit_refusal_value(val),
            )
        if _revokes_dated_cash(field_name, action_kind):
            _clear_dated_cash_authority()
        if action_kind == "withdraw":
            text_val = sanitize_planner_text(val or "Withdrawn by founder", 200)
            state.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"fact-{uuid4().hex[:10]}",
                    field=field_name,
                    value=text_val,
                    status="withdrawn",
                    provenance="founder_confirmed_edit",
                    is_unknown=True,
                    reported_at_revision=next_rev,
                )
            )
        elif action_kind == "mark_unknown":
            text_val = sanitize_planner_text(val or "Unknown", 200)
            state.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"fact-{uuid4().hex[:10]}",
                    field=field_name,
                    value=text_val,
                    status="current",
                    provenance="founder_confirmed_edit",
                    is_unknown=True,
                    reported_at_revision=next_rev,
                )
            )
        else:
            clean_v = sanitize_planner_text(val, 240)
            if clean_v:
                state.founder_statements.append(
                    FounderStatementRecord(
                        fact_id=f"fact-{uuid4().hex[:10]}",
                        field=field_name,
                        value=clean_v,
                        status="current",
                        provenance="founder_confirmed_edit",
                        is_unknown=is_unk,
                        reported_at_revision=next_rev,
                        paise_value=paise_val if not is_unk else None,
                    )
                )

    # 1. Explicit founder confirmations/rejections of draft model extractions
    drafts_by_id = {d.draft_id: d for d in state.proposed_fact_extractions}
    for did in payload.reject_draft_ids:
        draft = drafts_by_id.get(did)
        if draft is not None and draft.status == "unconfirmed_model_suggestion":
            draft.status = "rejected"
    for did in payload.confirm_draft_ids:
        draft = drafts_by_id.get(did)
        if draft is None or draft.status != "unconfirmed_model_suggestion":
            raise _stale_state_error("draft suggestion missing or stale", cur_ref)
        draft.status = "confirmed"
        if draft.field == "dated_cash_event" and draft.dated_cash_opening_paise is not None and draft.dated_cash_events:
            base_d = date.fromisoformat(state.as_of)
            converted_events = [
                PlannerDatedCashEventInput(
                    event_date=(base_d + timedelta(days=ev.day_index)).isoformat(),
                    label=ev.label,
                    kind=ev.kind,
                    amount_paise=max(1, ev.amount_paise),
                    sequence=ev.sequence,
                    inflow_authority=("expected" if ev.kind == "inflow" else None),
                )
                for ev in draft.dated_cash_events
                if ev.amount_paise >= 1
            ]
            if converted_events:
                state.dated_cash_schedule_revision_counter += 1
                state.confirmed_dated_cash_schedule = ConfirmedDatedCashSchedule(
                    schedule_revision=state.dated_cash_schedule_revision_counter,
                    confirmed_at_case_revision=next_rev,
                    confirmed_as_of=state.as_of,
                    start_date=state.as_of,
                    opening_cash_paise=draft.dated_cash_opening_paise,
                    outflows_before_inflows=True,
                    events=converted_events,
                )
                state.dated_cash_opening_paise = draft.dated_cash_opening_paise
                state.dated_cash_events = list(draft.dated_cash_events)
                invalidated_fields.append("dated_cash_event")
        else:
            try:
                checked_patch = FactEditPatch(
                    field=draft.field,
                    action=draft.action,
                    value=draft.value,
                    paise_value=draft.paise_value,
                )
            except ValidationError as exc:
                raise SahayakError(
                    code="PLANNER_INVALID_DRAFT_CONFIRMATION",
                    message_en="This draft suggestion mixes cash-source classification and monetary amount and cannot be confirmed.",
                    message_te="ఈ డ్రాఫ్ట్ సూచనను నిర్ధారించలేము.",
                    message_hi="इस ड्राफ्ट सुझाव की पुष्टि नहीं की जा सकती।",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                ) from exc
            _apply_confirmed_statement(
                checked_patch.field,
                checked_patch.action,
                checked_patch.value or "",
                checked_patch.paise_value,
                draft.is_unknown,
            )

    # 2. Explicit founder metadata confirmations & structured dated-cash schedule
    if payload.confirm_business_category is not None:
        cat = payload.confirm_business_category.strip().lower()
        if cat in _ALLOWED_CATEGORIES:
            state.business_category = cat
            invalidated_fields.append("business_category")
    if payload.confirm_entry_mode is not None:
        state.entry_mode = payload.confirm_entry_mode
        invalidated_fields.append("entry_mode")
    if payload.confirm_financing_requested is not None:
        # The new explicit consent supersedes older prose/edits. Marking unknown
        # or withdrawing in the same request runs later and revokes it.
        set_financing_authority(
            state, revision=next_rev, requested=payload.confirm_financing_requested,
            refused=not payload.confirm_financing_requested,
        )
        for stmt in state.founder_statements:
            if stmt.field == "financing_requested" and stmt.status == "current":
                stmt.status = "superseded"
        invalidated_fields.append("financing_requested")
    if payload.clear_dated_cash:
        _clear_dated_cash_authority()
    if payload.dated_cash_schedule is not None:
        state.dated_cash_schedule_revision_counter += 1
        state.confirmed_dated_cash_schedule = ConfirmedDatedCashSchedule(
            schedule_revision=state.dated_cash_schedule_revision_counter,
            confirmed_at_case_revision=next_rev,
            confirmed_as_of=state.as_of,
            start_date=payload.dated_cash_schedule.start_date,
            opening_cash_paise=payload.dated_cash_schedule.opening_cash_paise,
            outflows_before_inflows=payload.dated_cash_schedule.outflows_before_inflows,
            events=[e.model_copy(deep=True) for e in payload.dated_cash_schedule.events],
        )
        state.dated_cash_opening_paise = None
        state.dated_cash_events = []
        invalidated_fields.append("dated_cash_event")

    # 3. Direct founder edits/withdrawals
    for patch in payload.updates:
        _apply_confirmed_statement(
            patch.field,
            patch.action,
            patch.reason if patch.action == "withdraw" else (patch.value or ""),
            patch.paise_value,
            patch.action == "mark_unknown",
        )

    if payload.withdraw_chosen_plan:
        for h in state.model_hypotheses:
            if h.id == state.chosen_hypothesis_id:
                h.status = "stale"
        state.chosen_hypothesis_id = None
        if state.establishment_roadmap is not None:
            state.establishment_roadmap.stale = True
        state.stage = "compare"
    elif state.establishment_roadmap is not None and invalidated_fields:
        state.establishment_roadmap.stale = True
        affected_map: dict[str, set[str]] = {
            "resources_equipment": {"equipment", "startup_and_working_capital", "next_practical_action"},
            "premises": {"premises", "rules_to_verify", "startup_and_working_capital", "next_practical_action"},
            "available_capital": {"startup_and_working_capital", "financing", "staged_launch", "next_practical_action"},
            "cash_pool": {"startup_and_working_capital", "financing", "next_practical_action"},
            "household_reserve": {"startup_and_working_capital", "financing", "staged_launch", "next_practical_action"},
            "dated_cash_event": {"startup_and_working_capital", "financing", "staged_launch", "next_practical_action"},
            "financing_requested": {"financing", "startup_and_working_capital", "next_practical_action"},
            "work_place": {"premises", "rules_to_verify", "sourcing"},
            "sell_place": {"target_customers", "market_validation", "selling_strategy", "rules_to_verify"},
            "channel": {"selling_strategy", "rules_to_verify"},
            "skills": {"equipment", "selling_strategy", "staged_launch", "next_practical_action"},
            "experience": {"staged_launch", "next_practical_action"},
            "available_time": {"staged_launch", "selling_strategy", "next_practical_action"},
            "help_available": {"staged_launch", "next_practical_action"},
            "constraint": {"staged_launch", "premises", "equipment", "next_practical_action"},
            "business_idea": {"target_customers", "market_validation", "staged_launch", "next_practical_action"},
            "potential_customers": {"target_customers", "market_validation", "selling_strategy", "next_practical_action"},
            "buyer_observations": {"target_customers", "market_validation", "pricing", "selling_strategy", "next_practical_action"},
            "sourcing_notes": {"sourcing", "pricing", "startup_and_working_capital", "next_practical_action"},
            "pricing_notes": {"pricing", "startup_and_working_capital", "next_practical_action"},
            "business_category": {"rules_to_verify", "target_customers", "market_validation", "staged_launch", "next_practical_action"},
            "entry_mode": {"target_customers", "market_validation", "staged_launch", "next_practical_action"},
        }
        stale_keys: set[str] = set()
        for f_name in invalidated_fields:
            stale_keys |= affected_map.get(f_name, set())
        for phase in state.establishment_roadmap.phases:
            if phase.phase_key in stale_keys:
                phase.status = "stale"

    if payload.next_status is not None:
        state.status = payload.next_status

    # Sticky scenario-bound taint: ANY edit deviating from the bound synthetic scenario
    # (dates, amounts, paise_value, inflow_authority, category, entry_mode, financing, locale)
    # permanently disqualifies this case from synthetic-only provider egress.
    if state.synthetic_approved and not validate_synthetic_case_context(
        state=state, action_text=None
    ):
        state.synthetic_approved = False

    grounding = build_grounding_packet(state, as_of=eval_date)
    state.verified_evidence = grounding.verified_evidence
    state.checked_calculations = grounding.checked_calculations
    state.decision_receipt = grounding.decision_receipt
    state.last_receipt_request = grounding.receipt_request
    state.last_scenario_request = grounding.scenario_request
    state.last_policy_facts = grounding.policy_facts
    state.catchment_warnings = grounding.catchment_warnings

    new_turn_id = _new_turn_id()
    new_snap = _new_snapshot_id(next_rev)
    new_ref = PlannerCaseRef(
        case_id=state.case_id,
        snapshot_id=new_snap,
        revision=next_rev,
        as_of=state.as_of,
    )
    summary_fields = ", ".join(dict.fromkeys(invalidated_fields)) or "plan selection"
    unknown_msg = _loc(
        state.locale,
        f"మార్చిన వివరాలు ({summary_fields}) మళ్లీ తనిఖీ చేయాలి. ఇతర నైపుణ్యాలు సురక్షితంగా ఉన్నాయి.",
        f"बदली गई जानकारी ({summary_fields}) की फिर से जाँच बाकी है। बाकी कौशल सुरक्षित हैं।",
        f"Changed details ({summary_fields}) need re-verification. Independent skills and buyer notes are preserved.",
    )[:220]
    ev_list: list[PlannerEvidence] = grounding.evidence_catalog[:12]
    ev_refs = [e.id for e in ev_list[:2]]
    turn = PlannerTurn(
        version=PLANNER_CONTRACT_VERSION,
        turn_id=new_turn_id,
        case_ref=new_ref,
        locale=state.locale,
        stage=state.stage,
        reply=_loc(
            state.locale,
            "మీ మార్పు నమోదు చేయబడింది. ఆధారపడిన భాగాలు మాత్రమే మళ్లీ తనిఖీకి మార్చబడ్డాయి; మీ స్వతంత్ర నైపుణ్యాలు మరియు కస్టమర్ వివరాలు అలాగే ఉన్నాయి.",
            "आपका बदलाव दर्ज कर लिया गया है। केवल प्रभावित हिस्से दोबारा जाँच के लिए रोके गए हैं; आपके स्वतंत्र कौशल और ग्राहक जानकारी सुरक्षित हैं।",
            "Your update is recorded. Only dependent sections were marked for re-check; your independent skills and buyer notes are preserved.",
        ),
        evidence=ev_list,
        unknowns=[unknown_msg],
        interaction=PlannerTaskInteraction(
            kind="task",
            task=PlannerTask(
                id=f"recheck-{next_rev}",
                title=_loc(
                    state.locale,
                    "మార్చిన వివరాలను మళ్లీ నిర్ధారించండి",
                    "बदली गई जानकारी की दोबारा पुष्टि करें",
                    "Re-check updated plan assumptions",
                ),
                reason=_loc(
                    state.locale,
                    "ఖర్చు పెట్టే ముందు మారిన వనరులు లేదా స్థలం ఆధారంగా ప్రణాళికను మళ్లీ చూడాలి.",
                    "खर्च से पहले बदले हुए संसाधन या जगह के हिसाब से योजना दोबारा देखें।",
                    "Re-verify dependent steps before spending based on the updated facts.",
                ),
                status="blocked",
                evidence_refs=ev_refs,
                unknowns=[unknown_msg],
            ),
        ),
    )

    state.current_snapshot_id = new_snap
    state.seen_turn_ids.add(new_turn_id)
    state.seen_snapshot_ids.add(new_snap)
    state.latest_turn = turn

    # An edit of a run-owned case must update the binding in the same CAS.
    def _commit_case() -> bool:
        return store.compare_and_set(
            expected_owner_id=authority.founder_id,
            expected_session_id=authority.session_id,
            expected_permission_epoch=authority.permission_epoch,
            case_id=state.case_id,
            expected_revision=cur_ref.revision,
            expected_snapshot_id=cur_ref.snapshot_id,
            expected_as_of=cur_ref.as_of,
            new_state=state,
            require_active=False,
        )

    if state.synthetic_session_id is not None:
        if observed_synth is None or observed_synth.synthetic_session_id != state.synthetic_session_id:
            raise _concurrent_modification_error()
        committed = synthetic_store.commit_edit(
            observed=observed_synth,
            expected_ref=cur_ref,
            new_ref=state.current_case_ref(),
            commit_case=_commit_case,
            now=datetime.now(UTC),
        )
    else:
        committed = _commit_case()
    if not committed:
        raise _concurrent_modification_error()
    return _state_to_detail(state)


async def review_and_save_planner_case(
    *,
    case_id: str,
    payload: FounderPlannerReviewSaveRequest,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
    csrf_hash: str,
    store: PlannerSessionStore = planner_session_store,
) -> FounderPlannerReviewSaveResponse:
    """Save one current reviewed draft, or replay its durable exact receipt."""
    if authority.auth_mode != "cookie" or not authority.session_token_hash or not csrf_hash or contains_disallowed_private_data(payload.plan_label):
        raise SahayakError(
            code="PLANNER_SAVE_HELD", message_en="Check the plan name and sign in before saving.",
            message_te="ప్లాన్ పేరు చూసి లాగిన్ అయి సేవ్ చేయండి.", message_hi="प्लान का नाम जाँचें और साइन इन करके सेव करें।",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=True,
    )
    state = store.get(
        authority.founder_id,
        case_id,
        session_id=authority.session_id,
        permission_epoch=authority.permission_epoch,
    )
    claim = None
    if state is not None:
        ref = state.current_case_ref()
        valid_link = (
            payload.link_existing_venture_id is None
            or (
                state.persisted_venture_id is not None
                and payload.link_existing_venture_id == state.persisted_venture_id
            )
        )
        if (
            payload.expected_revision != ref.revision
            or payload.expected_snapshot_id != ref.snapshot_id
            or payload.expected_as_of != ref.as_of
            or not save_ready(state)
            or not valid_link
        ):
            raise _stale_state_error("review a current selected plan before saving", ref)
        claim = store.claim_review_save(state)
        if claim is None:
            raise _stale_state_error("review save already in progress or case changed", ref)
    elif payload.link_existing_venture_id is not None:
        # Allow idempotent replay from DB without RAM; new update saves require resumed session state.
        pass
    result = None
    try:
        result = await persist_reviewed_plan_to_db(
            state=state,
            case_id=case_id,
            payload=payload,
            authority=authority,
            csrf_hash=csrf_hash,
            is_current=lambda: (
                state is not None and claim is not None and store.review_save_current(state, claim)
            ),
        )
        return result
    finally:
        if state is not None and claim is not None:
            store.finish_review_save(state, claim, result)


async def list_saved_planner_cases(
    *,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
) -> FounderPlannerSavedCaseListResponse:
    """List persisted reviewed founder cases owned by the authenticated founder."""
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=False,
    )
    return await list_saved_planner_cases_from_db(authority=authority)


async def resume_planner_case_from_venture(
    *,
    venture_id: UUID,
    payload: FounderPlannerResumeRequest,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
    store: PlannerSessionStore = planner_session_store,
) -> FounderPlannerResumeResponse:
    """Resume a persisted reviewed venture into a session-bound planner case (zero auto-finance)."""
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=False,
    )
    state, saved_plan_rev, plan_stale = await resume_planner_case_state_from_db(
        venture_id=venture_id,
        payload=payload,
        authority=authority,
        store=store,
    )
    return FounderPlannerResumeResponse(
        resumed=True,
        venture_id=venture_id,
        venture_case_revision=state.persisted_venture_revision or 1,
        saved_plan_revision=saved_plan_rev,
        plan_stale=plan_stale,
        case_detail=_state_to_detail(state),
        management_routes=build_business_management_routes(venture_id),
        financial_records_created=0,
        committed_money_or_order=False,
        requires_separate_approval=True,
    )


async def transition_venture_to_management(
    *,
    venture_id: UUID,
    payload: FounderManagementTransitionRequest,
    authority: PlannerAuthorityContext,
    authority_verifier: PlannerAuthorityVerifier,
    csrf_hash: str,
) -> FounderManagementTransitionResponse:
    """Explicitly confirm transition into business management with zero financial writes."""
    if authority.auth_mode != "cookie" or not authority.session_token_hash or not csrf_hash:
        raise SahayakError(
            code="PLANNER_SAVE_COOKIE_REQUIRED",
            message_en="Sign in normally and explicitly confirm before entering business management.",
            message_te="సాధారణంగా లాగిన్ అయి స్పష్టంగా నిర్ధారించండి.",
            message_hi="सामान्य तौर पर साइन इन करके स्पष्ट पुष्टि करें।",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    await authority_verifier.verify_planner_access(
        founder_id=authority.founder_id,
        permission_epoch=authority.permission_epoch,
        session_id=authority.session_id,
        session_token_hash=authority.session_token_hash,
        require_egress_grant=False,
    )
    return await transition_venture_to_management_in_db(
        venture_id=venture_id,
        payload=payload,
        authority=authority,
        csrf_hash=csrf_hash,
    )
