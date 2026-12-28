"""Canonical multi-turn AI Co-Founder planning orchestrator."""

from __future__ import annotations

import copy
import time
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID, uuid4

from fastapi import status

from app.core.exceptions import SahayakError
from app.core.trace_store import record_pipeline_trace
from app.schemas.decision_receipt import DatedCashEventInputDTO
from app.schemas.founder_planner import (
    PLANNER_CONTRACT_VERSION,
    ROADMAP_PHASE_KEYS,
    EstablishmentRoadmap,
    FactField,
    FounderPlannerCaseDetail,
    FounderPlannerEditRequest,
    FounderPlannerReviewSaveRequest,
    FounderPlannerReviewSaveResponse,
    FounderStatementRecord,
    ModelHypothesisRecord,
    PlannerAnswerAction,
    PlannerCaseRef,
    PlannerConsiderAction,
    PlannerEvidence,
    PlannerLocale,
    PlannerOptionsInteraction,
    PlannerQuestionInteraction,
    PlannerRequest,
    PlannerReviewTaskAction,
    PlannerStartAction,
    PlannerTask,
    PlannerTaskInteraction,
    PlannerTurn,
    PlannerTurnTelemetry,
)
from app.services.cofounder.planner.gateway import (
    PlannerGateway,
    PlannerProviderError,
)
from app.services.cofounder.planner.grounding import build_grounding_packet
from app.services.cofounder.planner.store import (
    PlannerCaseState,
    PlannerSessionStore,
    persist_reviewed_plan_to_db,
    planner_session_store,
)
from app.services.cofounder.planner.validator import (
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

# Flat OpenAPI-3.0-subset schema compatible with Gemini v1beta responseSchema
# (no $defs, anyOf, additionalProperties, or const).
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
                    "evidence_refs": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "unknowns": {"type": "ARRAY", "items": {"type": "STRING"}},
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
                "unknowns": {"type": "ARRAY", "items": {"type": "STRING"}},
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
                    "unknowns": {"type": "ARRAY", "items": {"type": "STRING"}},
                },
            },
        },
    },
}

_SYSTEM_PROMPT = """You are SahayakAI, a grounded, practical AI co-founder helping inexperienced, low-literacy micro-entrepreneurs in India.
You are NOT a calculator, questionnaire, or list of practice exercises. Return strictly valid JSON matching the schema.

CORE RULES:
1. Language: Reply in the exact requested `locale` using its native script:
   - `en`: clear, plain English.
   - `te`: natural, everyday Telugu script (తెలుగు).
   - `hi`: natural, everyday Hindi Devanagari script (हिन्दी).
   Understand Romanized/code-mixed EN/TE/HI founder inputs (e.g., Hinglish, Tenglish), but ALWAYS write `reply`, `question.text`, `options`, `task`, `unknowns`, and `roadmap` in the requested locale's native script.
2. Entry modes (set `entry_mode` appropriately):
   - `discover_skill`: founder has no business idea yet (start from skills/resources/time/capital).
   - `challenge_idea`: founder has an existing business idea to validate (e.g., kirana shop, tailoring shop).
   - `existing_operator`: founder already runs a business (e.g., dairy business with cashflow/spoilage problem).
3. Fact gathering & contradictions:
   - Extract founder facts into `fact_updates` ONLY from what the founder actually stated. Include `paise_value` (integer paise: ₹1 = 100 paise) for rupee amounts (explicit ₹0 -> `paise_value: 0`).
   - Understand skills, education, experience, location (work_place / sell_place / channel), resources_equipment, help_available, available_time, available_capital, cash_pool (`business_only` or `includes_household`), household_reserve, potential_customers, buyer_observations, premises, sourcing_notes, pricing_notes.
   - Accept unknowns honestly (`action: "mark_unknown"`, `is_unknown: true`).
   - If the founder corrects or withdraws a previous statement (e.g., lost a borrowed sewing machine, lower cash, changed place), emit `action: "withdraw"` or updated `action: "set"` for that field. NEVER erase unrelated skills or buyer notes.
   - If the founder mentions dated cash inflows/outflows (e.g., opening ₹2,000, ₹1,800 due day 1, ₹700 due day 2, ₹900 later receipt day 4; or opening ₹600, ₹300/day due days 1-3, conditional receipt day 4), populate `dated_cash_opening_paise` and `dated_cash_events` in integer paise so the server's deterministic engine checks the first shortfall!
4. One interaction per turn (`interaction_kind`):
   - `"question"`: Ask EXACTLY ONE short, useful missing question (no multi-question chains, only ONE `?` mark in `question.text`).
   - `"options"`: Propose 2 DISTINCT plausible business models (NOT first-customer exercises!) with `business_model_type`, `reason`, `target_customers`, `evidence_refs` (ONLY IDs from `grounding_packet.evidence_catalog`), and honest `unknowns`. Do NOT invent demand, suppliers, prices, permits, eligibility, or profits.
   - `"task"`: After the founder selects an option (`action.kind == "consider"` or `chosen_hypothesis_id` is set), return ONE practical next action at a time AND populate the FULL 12-phase `roadmap` covering ALL 12 `phase_key` values:
     `target_customers`, `market_validation`, `premises`, `equipment`, `sourcing`, `startup_and_working_capital`, `pricing`, `financing`, `rules_to_verify`, `selling_strategy`, `staged_launch`, `next_practical_action`.
5. Evidence, cash & safety invariants:
   - Use ONLY `evidence_refs` IDs present in `grounding_packet.evidence_catalog`. Never invent URLs, phone numbers, source IDs, or local prices.
   - Never claim guaranteed profit, definite buyers, approved/sanctioned loans, or completed registrations/orders/payments.
   - Never push a loan or financing unless `financing_requested` is true.
   - If `zero_capital_mode` is true or `has_cash_shortfall` is true, keep the next task no-spend / staged, OR mark `requires_upfront_spend: true` and `status: "blocked"` with the exact cash constraint in `unknowns`.
   - Keep `reply` <= 420 chars, `question.text` <= 200 chars, option `title` <= 80 chars, `reason` <= 240 chars, task `title` <= 100 chars, and each `unknown` <= 180 chars.
   - Do not include URLs (`http://`, `https://`, `www.`) anywhere in your output.
   - Distinguish clearly between founder statements, model hypotheses, verified evidence (`reviewed_source`), checked calculations, and unknowns.
"""


def _loc(locale: PlannerLocale, te: str, hi: str, en: str) -> str:
    return te if locale == "te" else (hi if locale == "hi" else en)


def _new_turn_id() -> str:
    return f"turn-{uuid4().hex[:16]}"


def _new_snapshot_id(rev: int) -> str:
    return f"snap-{rev}-{uuid4().hex[:12]}"


def _apply_model_fact_updates(
    state: PlannerCaseState,
    raw_payload: dict[str, Any],
    *,
    next_rev: int,
) -> bool:
    """Apply validated fact updates & dated cash statements cleanly without wiping unrelated facts."""
    changed = False
    em = raw_payload.get("entry_mode")
    if isinstance(em, str) and em in _ALLOWED_ENTRY_MODES and em != state.entry_mode:
        state.entry_mode = em  # type: ignore[assignment]
        changed = True

    cat = raw_payload.get("business_category")
    if isinstance(cat, str) and cat in _ALLOWED_CATEGORIES and cat != state.business_category:
        state.business_category = cat
        changed = True

    fin_req = raw_payload.get("financing_requested")
    if isinstance(fin_req, bool) and fin_req != state.financing_requested:
        state.financing_requested = fin_req
        changed = True

    updates = raw_payload.get("fact_updates")
    if isinstance(updates, list):
        for item in updates[:20]:
            if not isinstance(item, dict):
                continue
            field_name = item.get("field")
            action = item.get("action")
            if field_name not in _FACT_FIELDS or action not in ("set", "withdraw", "mark_unknown"):
                continue
            if contains_disallowed_private_data(str(item.get("value") or "")):
                continue
            val = sanitize_planner_text(item.get("value") or "", 240)
            is_unk = bool(item.get("is_unknown", False)) or action == "mark_unknown"
            raw_paise = item.get("paise_value")
            paise_val = (
                int(raw_paise)
                if type(raw_paise) is int and 0 <= raw_paise <= 1_000_000_000_00
                else None
            )

            if field_name == "financing_requested" and action == "set":
                low_v = val.lower()
                if any(w in low_v for w in ("no", "false", "not", "none", "వద్దు", "नहीं")):
                    state.financing_requested = False
                elif any(w in low_v for w in ("yes", "true", "loan", "mudra", "రుణం", "लोन", "कर्ज़")):
                    state.financing_requested = True

            # Mark previous current records for this field superseded/withdrawn
            for prev in state.founder_statements:
                if prev.field == field_name and prev.status == "current":
                    prev.status = "withdrawn" if action == "withdraw" else "superseded"
                    changed = True

            if action == "withdraw":
                # If equipment/premises/capital/place is withdrawn, mark existing roadmap stale
                if state.establishment_roadmap is not None and field_name in {
                    "resources_equipment",
                    "premises",
                    "available_capital",
                    "cash_pool",
                    "work_place",
                    "sell_place",
                    "channel",
                    "sourcing_notes",
                    "pricing_notes",
                }:
                    state.establishment_roadmap.stale = True
                if field_name == "available_capital":
                    state.dated_cash_opening_paise = None
                    state.dated_cash_events = []
                state.founder_statements.append(
                    FounderStatementRecord(
                        fact_id=f"fact-{uuid4().hex[:10]}",
                        field=field_name,  # type: ignore[arg-type]
                        value=val or "withdrawn by founder",
                        status="withdrawn",
                        is_unknown=True,
                        reported_at_revision=next_rev,
                        paise_value=None,
                    )
                )
                changed = True
                continue

            if not val:
                if is_unk:
                    val = "unknown"
                else:
                    continue

            state.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"fact-{uuid4().hex[:10]}",
                    field=field_name,  # type: ignore[arg-type]
                    value=val,
                    status="current",
                    is_unknown=is_unk,
                    reported_at_revision=next_rev,
                    paise_value=paise_val if not is_unk else None,
                )
            )
            changed = True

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
            state.dated_cash_opening_paise = opening
            state.dated_cash_events = parsed_events
            changed = True

    return changed


def _response_schema_for_turn(*, require_roadmap: bool) -> dict[str, Any]:
    schema = copy.deepcopy(PLANNER_MODEL_RESPONSE_SCHEMA)
    if require_roadmap:
        req = list(schema["required"])
        for field_name in ("task", "roadmap"):
            if field_name not in req:
                req.append(field_name)
        schema["required"] = req
        schema["properties"]["interaction_kind"]["enum"] = ["task"]
    return schema


def _build_user_payload(
    *,
    state: PlannerCaseState,
    action: PlannerStartAction | PlannerAnswerAction | PlannerConsiderAction | PlannerReviewTaskAction,
    grounding_dict: dict[str, Any],
    repair_errors: list[str] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "locale": state.locale,
        "as_of": state.as_of,
        "entry_mode": state.entry_mode,
        "business_category": state.business_category,
        "current_stage": state.stage,
        "case_revision": state.revision,
        "financing_requested": state.financing_requested,
        "action": action.model_dump(mode="json"),
        "founder_statements": [
            {
                "field": s.field,
                "value": s.value,
                "status": s.status,
                "is_unknown": s.is_unknown,
                "paise_value": s.paise_value,
            }
            for s in state.founder_statements[-30:]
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
    if state.chosen_hypothesis_id is not None:
        payload["required_turn_output"] = {
            "interaction_kind": "task",
            "must_include_all_roadmap_phases": list(ROADMAP_PHASE_KEYS),
            "note": (
                "The founder has selected a business model. Return interaction_kind='task' with ONE "
                "practical next action AND populate `roadmap` with EXACTLY all 12 required phase_key items "
                "in the requested locale script. Use only evidence_refs from grounding_packet.evidence_catalog."
            ),
        }
    if repair_errors:
        payload["repair_instructions"] = {
            "previous_validation_errors": repair_errors[:12],
            "instruction": (
                "Fix every listed validation error while keeping the response strictly grounded "
                "in founder_statements and grounding_packet.evidence_catalog. "
                "If chosen_hypothesis_id is set and interaction_kind is 'task', include all 12 roadmap phases."
            ),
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


def _state_to_detail(state: PlannerCaseState) -> FounderPlannerCaseDetail:
    assert state.latest_turn is not None
    return FounderPlannerCaseDetail(
        case_ref=state.current_case_ref(),
        entry_mode=state.entry_mode,
        business_category=state.business_category,
        locale=state.locale,
        stage=state.stage,
        status=state.status,
        persisted_venture_id=state.persisted_venture_id,
        founder_statements=list(state.founder_statements),
        model_hypotheses=list(state.model_hypotheses),
        verified_evidence=list(state.verified_evidence),
        checked_calculations=list(state.checked_calculations),
        establishment_roadmap=state.establishment_roadmap,
        decision_receipt=state.decision_receipt,
        latest_turn=state.latest_turn,
        telemetry=list(state.telemetry[-20:]),
    )


async def run_planner_turn(
    *,
    payload: PlannerRequest,
    founder_id: UUID,
    permission_epoch: int,
    gateway: PlannerGateway,
    check_authorized: Callable[[], None],
    store: PlannerSessionStore = planner_session_store,
    as_of_date: date | None = None,
) -> PlannerTurn:
    """Execute one canonical, owner-bound, model-backed planner turn.

    Never writes to PostgreSQL and never mutates stored session state on provider or validation failure.
    """
    action = payload.action
    if isinstance(action, (PlannerStartAction, PlannerAnswerAction)):
        if contains_disallowed_private_data(action.text):
            raise SahayakError(
                code="PLANNER_PRIVATE_DATA_DETECTED",
                message_en="Remove phone numbers, ID numbers, OTPs, bank details, or URLs before sending.",
                message_te="పంపే ముందు ఫోన్ నంబర్లు, గుర్తింపు సంఖ్యలు, OTP, బ్యాంకు వివరాలు లేదా లింక్‌లను తీసివేయండి.",
                message_hi="भेजने से पहले फ़ोन नंबर, पहचान संख्या, OTP, बैंक विवरण या लिंक हटा दें।",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

    eval_date = as_of_date or datetime.now(UTC).date()
    today_iso = eval_date.isoformat()

    if isinstance(action, PlannerStartAction):
        if payload.case_ref is not None:
            raise SahayakError(
                code="PLANNER_INVALID_START",
                message_en="Start action must not include an existing case_ref.",
                message_te="కొత్త సంభాషణ ప్రారంభించడానికి పాత case_ref పంపకూడదు.",
                message_hi="नई बातचीत शुरू करते समय पुराना case_ref नहीं भेजना चाहिए।",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        state = PlannerCaseState(
            owner_id=founder_id,
            permission_epoch=permission_epoch,
            case_id=f"plan-{uuid4().hex[:16]}",
            as_of=today_iso,
            entry_mode="discover_skill",
            business_category="custom",
            locale=payload.locale,
            stage="discover",
            status="active",
            revision=1,
            current_snapshot_id=_new_snapshot_id(1),
        )
        state.append_history("founder", action.text)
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
            founder_id,
            payload.case_ref.case_id,
            permission_epoch=permission_epoch,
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
            payload.case_ref.revision != cur_ref.revision
            or payload.case_ref.snapshot_id != cur_ref.snapshot_id
        ):
            raise _stale_state_error("revision or snapshot mismatch", cur_ref)
        if existing.latest_turn is None:
            raise _stale_state_error("missing latest turn", cur_ref)

        # Verify action targets match the exact current interaction
        last_inter = existing.latest_turn.interaction
        if isinstance(action, PlannerAnswerAction):
            if not isinstance(last_inter, PlannerQuestionInteraction) or last_inter.id != action.question_id:
                raise _stale_state_error("stale question_id", cur_ref)
            existing.append_history("founder", action.text)
        elif isinstance(action, PlannerConsiderAction):
            if not isinstance(last_inter, PlannerOptionsInteraction) or not any(
                o.id == action.hypothesis_id for o in last_inter.options
            ):
                raise _stale_state_error("stale hypothesis_id", cur_ref)
            existing.chosen_hypothesis_id = action.hypothesis_id
            for hyp in existing.model_hypotheses:
                if hyp.id == action.hypothesis_id:
                    hyp.status = "selected"
                elif hyp.status == "proposed":
                    hyp.status = "rejected"
            chosen_title = next(
                (o.title for o in last_inter.options if o.id == action.hypothesis_id),
                action.hypothesis_id,
            )
            existing.append_history("founder", f"Selected business model option: {chosen_title}")
            existing.stage = "establish"
        elif isinstance(action, PlannerReviewTaskAction):
            if not isinstance(last_inter, PlannerTaskInteraction) or last_inter.task.id != action.task_id:
                raise _stale_state_error("stale task_id", cur_ref)
            existing.append_history("founder", f"Reviewed task: {last_inter.task.title}")
            if existing.establishment_roadmap is not None:
                for p in existing.establishment_roadmap.phases:
                    if p.phase_key == "next_practical_action" and p.status != "blocked":
                        p.status = "reviewed"

        existing.locale = payload.locale
        existing.as_of = today_iso
        state = existing

    # Never mutate the stored object until model output validates completely
    working = state.clone()
    initial_grounding = build_grounding_packet(working, as_of=eval_date)

    # First model call
    t_start = time.perf_counter()
    user_payload = _build_user_payload(
        state=working,
        action=action,
        grounding_dict=initial_grounding.to_prompt_dict(),
    )
    require_roadmap = working.chosen_hypothesis_id is not None
    turn_schema = _response_schema_for_turn(require_roadmap=require_roadmap)
    gw_res = await gateway.generate_plan_turn(
        system_prompt=_SYSTEM_PROMPT,
        user_payload=user_payload,
        response_schema=turn_schema,
        check_authorized=check_authorized,
    )

    repair_attempted = False
    final_turn: PlannerTurn | None = None
    final_roadmap: EstablishmentRoadmap | None = None
    final_grounding = initial_grounding
    last_errors: list[str] = []
    candidate_state: PlannerCaseState | None = None
    total_in_tokens = gw_res.input_tokens
    total_out_tokens = gw_res.output_tokens
    total_attempts = gw_res.attempts
    actual_model_id = gw_res.actual_model_id
    requested_model_id = gw_res.requested_model
    execution_mode = gw_res.execution_mode

    for attempt_idx in range(2):
        candidate = state.clone()
        next_rev = state.revision + (0 if isinstance(action, PlannerStartAction) else 1)
        changed = _apply_model_fact_updates(candidate, gw_res.raw_payload, next_rev=next_rev)

        if isinstance(action, PlannerConsiderAction):
            changed = True
        if isinstance(action, PlannerStartAction):
            candidate.revision = 1
        elif changed or gw_res.raw_payload.get("roadmap"):
            candidate.revision = state.revision + 1

        # Re-run deterministic engines on updated founder facts BEFORE validating the turn
        cand_grounding = build_grounding_packet(candidate, as_of=eval_date)
        turn_id = _new_turn_id()
        snapshot_id = _new_snapshot_id(candidate.revision)
        next_case_ref = PlannerCaseRef(
            case_id=candidate.case_id,
            snapshot_id=snapshot_id,
            revision=candidate.revision,
            as_of=candidate.as_of,
        )

        chosen_title: str | None = None
        if candidate.chosen_hypothesis_id:
            chosen_title = next(
                (h.title for h in candidate.model_hypotheses if h.id == candidate.chosen_hypothesis_id),
                None,
            )

        turn_obj, roadmap_obj, errs = validate_and_project_model_output(
            raw_payload=gw_res.raw_payload,
            turn_id=turn_id,
            case_ref=next_case_ref,
            locale=candidate.locale,
            evidence_catalog=cand_grounding.evidence_catalog,
            allowed_stage_fallback=candidate.stage,
            chosen_hypothesis_id=candidate.chosen_hypothesis_id,
            chosen_model_title=chosen_title,
            financing_requested=candidate.financing_requested,
            zero_capital_mode=cand_grounding.zero_capital_mode,
            has_cash_shortfall=cand_grounding.has_cash_shortfall,
            previous_turn=state.latest_turn,
            seen_turn_ids=candidate.seen_turn_ids,
            seen_snapshot_ids=candidate.seen_snapshot_ids,
        )
        if not errs and turn_obj is not None:
            final_turn = turn_obj
            final_roadmap = roadmap_obj
            final_grounding = cand_grounding
            candidate_state = candidate
            last_errors = []
            break

        last_errors = errs
        if attempt_idx == 0:
            repair_attempted = True
            repair_payload = _build_user_payload(
                state=working,
                action=action,
                grounding_dict=cand_grounding.to_prompt_dict(),
                repair_errors=errs,
            )
            gw_res = await gateway.generate_plan_turn(
                system_prompt=_SYSTEM_PROMPT,
                user_payload=repair_payload,
                response_schema=copy.deepcopy(turn_schema),
                check_authorized=check_authorized,
            )
            total_in_tokens += gw_res.input_tokens
            total_out_tokens += gw_res.output_tokens
            total_attempts += gw_res.attempts
            actual_model_id = gw_res.actual_model_id

    if final_turn is None or candidate_state is None:
        raise PlannerProviderError(
            code="PLANNER_OUTPUT_REJECTED",
            status_code=502,
            retryable=True,
            requested_model=requested_model_id,
            attempts=total_attempts,
            message_en=(
                f"The planning model response did not pass safety checks ({', '.join(last_errors[:3])}). "
                "Nothing was saved. You can retry this exact request."
            ),
        )

    # Commit validated state atomically in session store
    candidate_state.stage = final_turn.stage
    candidate_state.current_snapshot_id = final_turn.case_ref.snapshot_id
    candidate_state.seen_turn_ids.add(final_turn.turn_id)
    candidate_state.seen_snapshot_ids.add(final_turn.case_ref.snapshot_id)
    candidate_state.verified_evidence = final_grounding.verified_evidence
    candidate_state.checked_calculations = final_grounding.checked_calculations
    candidate_state.decision_receipt = final_grounding.decision_receipt
    candidate_state.last_receipt_request = final_grounding.receipt_request
    candidate_state.last_scenario_request = final_grounding.scenario_request
    candidate_state.last_policy_facts = final_grounding.policy_facts
    candidate_state.catchment_warnings = final_grounding.catchment_warnings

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
                        meta.get("business_model_type") or candidate_state.business_category, 80
                    ),
                    reason=opt.reason,
                    target_customers=sanitize_planner_text(
                        meta.get("target_customers") or "Local buyers (unverified)", 180
                    ),
                    evidence_refs=list(opt.evidence_refs),
                    unknowns=list(opt.unknowns),
                    status="proposed",
                    proposed_at_revision=candidate_state.revision,
                )
            )
        # Keep prior rejected/stale records out of active proposals
        for old_h in candidate_state.model_hypotheses:
            if old_h.status == "proposed":
                old_h.status = "stale"
        candidate_state.model_hypotheses.extend(new_hyps)

    if final_roadmap is not None:
        candidate_state.establishment_roadmap = final_roadmap

    candidate_state.latest_turn = final_turn
    candidate_state.append_history("assistant", final_turn.reply)

    total_latency_ms = max(0, int((time.perf_counter() - t_start) * 1000))
    candidate_state.telemetry.append(
        PlannerTurnTelemetry(
            turn_id=final_turn.turn_id,
            actual_model_id=actual_model_id,
            requested_model_id=requested_model_id,
            execution_mode=execution_mode,
            attempts=total_attempts,
            input_tokens=total_in_tokens,
            output_tokens=total_out_tokens,
            latency_ms=total_latency_ms,
            validation_passed=True,
            repair_attempted=repair_attempted,
        )
    )

    store.put(candidate_state)

    record_pipeline_trace(
        stage="cofounder.planner.turn",
        business_category=candidate_state.business_category,
        asr_model="none",
        llm_model=actual_model_id,
        tts_model="none",
        vlm_model="none",
        latency_ms=total_latency_ms,
        payload={
            "execution_mode": execution_mode,
            "locale": candidate_state.locale,
            "stage": candidate_state.stage,
            "interaction_kind": final_turn.interaction.kind,
            "revision": candidate_state.revision,
            "attempts": total_attempts,
            "repair_attempted": repair_attempted,
            "input_tokens": total_in_tokens,
            "output_tokens": total_out_tokens,
            "has_roadmap": candidate_state.establishment_roadmap is not None,
        },
    )

    return final_turn


def get_planner_case_detail(
    *,
    case_id: str,
    founder_id: UUID,
    permission_epoch: int,
    store: PlannerSessionStore = planner_session_store,
) -> FounderPlannerCaseDetail:
    state = store.get(founder_id, case_id, permission_epoch=permission_epoch)
    if state is None or state.latest_turn is None:
        raise _case_not_found_error()
    return _state_to_detail(state)


def edit_planner_case(
    *,
    case_id: str,
    payload: FounderPlannerEditRequest,
    founder_id: UUID,
    permission_epoch: int,
    store: PlannerSessionStore = planner_session_store,
    as_of_date: date | None = None,
) -> FounderPlannerCaseDetail:
    """Apply explicit founder edits/withdrawals with scoped invalidation (zero unrelated wipe)."""
    state = store.get(founder_id, case_id, permission_epoch=permission_epoch)
    if state is None or state.latest_turn is None:
        raise _case_not_found_error()
    cur_ref = state.current_case_ref()
    if (
        payload.expected_revision != cur_ref.revision
        or payload.expected_snapshot_id != cur_ref.snapshot_id
    ):
        raise _stale_state_error("revision or snapshot mismatch", cur_ref)

    for patch in payload.updates:
        if patch.value and contains_disallowed_private_data(patch.value):
            raise SahayakError(
                code="PLANNER_PRIVATE_DATA_DETECTED",
                message_en="Remove personal identifiers, OTPs, bank details, or URLs.",
                message_te="వ్యక్తిగత గుర్తింపు సంఖ్యలు, OTP లేదా లింక్‌లను తీసివేయండి.",
                message_hi="व्यक्तिगत पहचान संख्या, OTP या लिंक हटा दें।",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

    eval_date = as_of_date or datetime.now(UTC).date()
    next_rev = state.revision + 1
    state.revision = next_rev
    state.as_of = eval_date.isoformat()
    state.locale = payload.locale
    invalidated_fields: list[str] = []

    for patch in payload.updates:
        invalidated_fields.append(patch.field)
        for prev in state.founder_statements:
            if prev.field == patch.field and prev.status == "current":
                prev.status = "withdrawn" if patch.action == "withdraw" else "superseded"

        if patch.action == "withdraw":
            if patch.field == "available_capital":
                state.dated_cash_opening_paise = None
                state.dated_cash_events = []
            state.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"fact-{uuid4().hex[:10]}",
                    field=patch.field,
                    value=sanitize_planner_text(patch.reason or "Withdrawn by founder", 200),
                    status="withdrawn",
                    is_unknown=True,
                    reported_at_revision=next_rev,
                )
            )
        elif patch.action == "mark_unknown":
            state.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"fact-{uuid4().hex[:10]}",
                    field=patch.field,
                    value=sanitize_planner_text(patch.value or "Unknown", 200),
                    status="current",
                    is_unknown=True,
                    reported_at_revision=next_rev,
                )
            )
        else:
            val = sanitize_planner_text(patch.value or "", 240)
            if val:
                state.founder_statements.append(
                    FounderStatementRecord(
                        fact_id=f"fact-{uuid4().hex[:10]}",
                        field=patch.field,
                        value=val,
                        status="current",
                        is_unknown=False,
                        reported_at_revision=next_rev,
                        paise_value=patch.paise_value,
                    )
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
        affected_map: dict[FactField, set[str]] = {
            "resources_equipment": {"equipment", "startup_and_working_capital", "next_practical_action"},
            "premises": {"premises", "rules_to_verify", "startup_and_working_capital", "next_practical_action"},
            "available_capital": {"startup_and_working_capital", "financing", "staged_launch", "next_practical_action"},
            "cash_pool": {"startup_and_working_capital", "financing", "next_practical_action"},
            "work_place": {"premises", "rules_to_verify", "sourcing"},
            "sell_place": {"target_customers", "market_validation", "selling_strategy", "rules_to_verify"},
            "channel": {"selling_strategy", "rules_to_verify"},
        }
        stale_keys: set[str] = set()
        for f_name in invalidated_fields:
            stale_keys |= affected_map.get(f_name, set())  # type: ignore[arg-type]
        for phase in state.establishment_roadmap.phases:
            if phase.phase_key in stale_keys:
                phase.status = "stale"

    if payload.next_status is not None:
        state.status = payload.next_status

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
    store.put(state)
    return _state_to_detail(state)


async def review_and_save_planner_case(
    *,
    case_id: str,
    payload: FounderPlannerReviewSaveRequest,
    founder_id: UUID,
    permission_epoch: int,
    store: PlannerSessionStore = planner_session_store,
) -> FounderPlannerReviewSaveResponse:
    """Explicitly save a founder-reviewed planner case into VentureCase tables."""
    state = store.get(founder_id, case_id, permission_epoch=permission_epoch)
    if state is None or state.latest_turn is None:
        raise _case_not_found_error()
    cur_ref = state.current_case_ref()
    if (
        payload.expected_revision != cur_ref.revision
        or payload.expected_snapshot_id != cur_ref.snapshot_id
    ):
        raise _stale_state_error("revision or snapshot mismatch", cur_ref)
    if payload.founder_confirmed is not True:
        raise SahayakError(
            code="CONFIRMATION_REQUIRED",
            message_en="Explicit founder confirmation is required to save this plan.",
            message_te="ఈ ప్లాన్‌ను సేవ్ చేయడానికి మీ స్పష్టమైన ఆమోదం అవసరం.",
            message_hi="इस योजना को सेव करने के लिए आपकी स्पष्ट मंज़ूरी ज़रूरी है।",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    res = await persist_reviewed_plan_to_db(
        state=state,
        payload=payload,
        founder_id=founder_id,
    )
    store.put(state)
    return res
