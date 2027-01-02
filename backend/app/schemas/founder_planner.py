"""Canonical Pydantic v2 schemas for the model-backed Founder Planning Service.

The `PlannerRequest` / `PlannerTurn` wire contract matches Track 2's reviewed
`frontend/src/features/cofounder_context/planner-ui-contract.ts` (commit ca153be)
field-for-field with zero extra keys.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.decision_receipt import (
    DatedCashEventInputDTO,
    DecisionReceiptBuildRequest,
    DecisionReceiptV1,
    ScenarioEstimateRequest,
)
from app.services.finance.blueprint_cash import MAX_EXACT

PLANNER_CONTRACT_VERSION: Literal["founder-planner-ui-v1"] = "founder-planner-ui-v1"

PlannerLocale = Literal["en", "te", "hi"]
PlannerStage = Literal[
    "discover",
    "compare",
    "establish",
    "finance",
    "first_customer",
    "launch",
    "operate",
]
PlannerEntryMode = Literal["discover_skill", "challenge_idea", "existing_operator"]
PlannerCaseStatus = Literal["active", "paused", "revoked"]

FactField = Literal[
    "authored_utterance",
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

RoadmapPhaseKey = Literal[
    "target_customers",
    "market_validation",
    "premises",
    "equipment",
    "sourcing",
    "startup_and_working_capital",
    "pricing",
    "financing",
    "rules_to_verify",
    "selling_strategy",
    "staged_launch",
    "next_practical_action",
]

ROADMAP_PHASE_KEYS: tuple[RoadmapPhaseKey, ...] = (
    "target_customers",
    "market_validation",
    "premises",
    "equipment",
    "sourcing",
    "startup_and_working_capital",
    "pricing",
    "financing",
    "rules_to_verify",
    "selling_strategy",
    "staged_launch",
    "next_practical_action",
)

_TOKEN_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$")
_DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DISALLOWED_CHARS_RE = re.compile(r"[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]")


def is_valid_token(value: str) -> bool:
    return isinstance(value, str) and bool(_TOKEN_RE.fullmatch(value))


def is_valid_day(value: str) -> bool:
    if not isinstance(value, str) or not _DAY_RE.fullmatch(value):
        return False
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        return False
    return parsed.isoformat() == value


def is_valid_contract_text(value: str, max_len: int) -> bool:
    return (
        isinstance(value, str)
        and value.strip() == value
        and 0 < len(value) <= max_len
        and not _DISALLOWED_CHARS_RE.search(value)
    )


def normalize_option_title(value: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", value)).strip().casefold()


class _StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------------------
# A. Exact Track 2 Wire Contract (founder-planner-ui-v1)
# ---------------------------------------------------------------------------


class PlannerCaseRef(_StrictModel):
    case_id: str
    snapshot_id: str
    revision: int = Field(ge=1)
    as_of: str

    @model_validator(mode="after")
    def _validate(self) -> PlannerCaseRef:
        if not is_valid_token(self.case_id):
            raise ValueError("case_id must be a safe token")
        if not is_valid_token(self.snapshot_id):
            raise ValueError("snapshot_id must be a safe token")
        if not is_valid_day(self.as_of):
            raise ValueError("as_of must be YYYY-MM-DD")
        return self


class PlannerEvidence(_StrictModel):
    id: str
    status: Literal["founder_reported", "reviewed_source", "unknown"]
    label: str
    source_ref: str | None
    checked_on: str | None

    @model_validator(mode="after")
    def _validate(self) -> PlannerEvidence:
        if not is_valid_token(self.id):
            raise ValueError("evidence id must be a safe token")
        if not is_valid_contract_text(self.label, 200):
            raise ValueError("evidence label invalid")
        if self.status == "reviewed_source":
            if self.source_ref is None or not is_valid_token(self.source_ref):
                raise ValueError("reviewed_source requires source_ref token")
            if self.checked_on is None or not is_valid_day(self.checked_on):
                raise ValueError("reviewed_source requires checked_on YYYY-MM-DD")
        elif self.status == "unknown":
            if self.source_ref is not None or self.checked_on is not None:
                raise ValueError("unknown evidence cannot have source_ref or checked_on")
        else:
            if self.source_ref is not None:
                raise ValueError("founder_reported evidence cannot have source_ref")
            if self.checked_on is not None and not is_valid_day(self.checked_on):
                raise ValueError("checked_on must be YYYY-MM-DD when provided")
        return self


def _check_unique_tokens(items: list[str], max_len: int, field_name: str) -> None:
    if len(items) > max_len:
        raise ValueError(f"{field_name} exceeds max length {max_len}")
    if len(set(items)) != len(items):
        raise ValueError(f"{field_name} must contain unique items")
    for item in items:
        if not is_valid_token(item):
            raise ValueError(f"{field_name} contains invalid token")


def _check_unique_texts(items: list[str], max_count: int, max_len: int, field_name: str) -> None:
    if len(items) > max_count:
        raise ValueError(f"{field_name} exceeds max length {max_count}")
    if len(set(items)) != len(items):
        raise ValueError(f"{field_name} must contain unique items")
    for item in items:
        if not is_valid_contract_text(item, max_len):
            raise ValueError(f"{field_name} contains invalid text")


class PlannerHypothesis(_StrictModel):
    id: str
    title: str
    reason: str
    evidence_refs: list[str]
    unknowns: list[str]

    @model_validator(mode="after")
    def _validate(self) -> PlannerHypothesis:
        if not is_valid_token(self.id):
            raise ValueError("hypothesis id must be a safe token")
        if not is_valid_contract_text(self.title, 100):
            raise ValueError("hypothesis title invalid")
        if not is_valid_contract_text(self.reason, 280):
            raise ValueError("hypothesis reason invalid")
        _check_unique_tokens(self.evidence_refs, 8, "evidence_refs")
        _check_unique_texts(self.unknowns, 8, 220, "unknowns")
        if not self.evidence_refs and not self.unknowns:
            raise ValueError("hypothesis requires evidence_refs or unknowns")
        return self


class PlannerTask(_StrictModel):
    id: str
    title: str
    reason: str
    status: Literal["ready_to_review", "blocked"]
    evidence_refs: list[str]
    unknowns: list[str]

    @model_validator(mode="after")
    def _validate(self) -> PlannerTask:
        if not is_valid_token(self.id):
            raise ValueError("task id must be a safe token")
        if not is_valid_contract_text(self.title, 120):
            raise ValueError("task title invalid")
        if not is_valid_contract_text(self.reason, 280):
            raise ValueError("task reason invalid")
        _check_unique_tokens(self.evidence_refs, 8, "evidence_refs")
        _check_unique_texts(self.unknowns, 8, 220, "unknowns")
        if not self.evidence_refs and not self.unknowns:
            raise ValueError("task requires evidence_refs or unknowns")
        if self.status == "blocked" and not self.unknowns:
            raise ValueError("blocked task requires at least one unknown")
        return self


class PlannerQuestionInteraction(_StrictModel):
    kind: Literal["question"]
    id: str
    text: str

    @model_validator(mode="after")
    def _validate(self) -> PlannerQuestionInteraction:
        if not is_valid_token(self.id):
            raise ValueError("question id must be a safe token")
        if not is_valid_contract_text(self.text, 240):
            raise ValueError("question text invalid")
        return self


class PlannerOptionsInteraction(_StrictModel):
    kind: Literal["options"]
    options: list[PlannerHypothesis]

    @model_validator(mode="after")
    def _validate(self) -> PlannerOptionsInteraction:
        if not 1 <= len(self.options) <= 2:
            raise ValueError("options interaction must contain 1 or 2 hypotheses")
        ids = [o.id for o in self.options]
        titles = [normalize_option_title(o.title) for o in self.options]
        if len(set(ids)) != len(ids):
            raise ValueError("option ids must be distinct")
        if len(set(titles)) != len(titles):
            raise ValueError("option titles must be distinct")
        return self


class PlannerTaskInteraction(_StrictModel):
    kind: Literal["task"]
    task: PlannerTask


PlannerInteraction = Annotated[
    PlannerQuestionInteraction | PlannerOptionsInteraction | PlannerTaskInteraction,
    Field(discriminator="kind"),
]


class PlannerTurn(_StrictModel):
    version: Literal["founder-planner-ui-v1"] = PLANNER_CONTRACT_VERSION
    turn_id: str
    case_ref: PlannerCaseRef
    locale: PlannerLocale
    stage: PlannerStage
    reply: str
    evidence: list[PlannerEvidence]
    unknowns: list[str]
    interaction: PlannerInteraction

    @model_validator(mode="after")
    def _validate_contract(self) -> PlannerTurn:
        if not is_valid_token(self.turn_id):
            raise ValueError("turn_id must be a safe token")
        if not is_valid_contract_text(self.reply, 500):
            raise ValueError("reply invalid")
        if len(self.evidence) > 12:
            raise ValueError("evidence exceeds max length 12")
        ev_by_id: dict[str, PlannerEvidence] = {}
        for ev in self.evidence:
            if ev.id in ev_by_id:
                raise ValueError("duplicate evidence id")
            if ev.checked_on is not None and ev.checked_on > self.case_ref.as_of:
                raise ValueError("evidence checked_on cannot be in the future")
            ev_by_id[ev.id] = ev
        _check_unique_texts(self.unknowns, 8, 240, "unknowns")

        def _check_basis(refs: list[str], unknowns: list[str]) -> None:
            for ref in refs:
                if ref not in ev_by_id:
                    raise ValueError(f"dangling evidence_ref: {ref}")
            has_reviewed = any(ev_by_id[ref].status == "reviewed_source" for ref in refs)
            if not has_reviewed and not unknowns:
                raise ValueError("item without reviewed_source must disclose at least one unknown")

        if isinstance(self.interaction, PlannerOptionsInteraction):
            for opt in self.interaction.options:
                _check_basis(opt.evidence_refs, opt.unknowns)
        elif isinstance(self.interaction, PlannerTaskInteraction):
            _check_basis(self.interaction.task.evidence_refs, self.interaction.task.unknowns)
        return self


class PlannerStartAction(_StrictModel):
    kind: Literal["start"]
    text: str

    @model_validator(mode="after")
    def _validate(self) -> PlannerStartAction:
        if not is_valid_contract_text(self.text, 600):
            raise ValueError("start text invalid")
        return self


class PlannerAnswerAction(_StrictModel):
    kind: Literal["answer"]
    question_id: str
    text: str

    @model_validator(mode="after")
    def _validate(self) -> PlannerAnswerAction:
        if not is_valid_token(self.question_id):
            raise ValueError("question_id must be a safe token")
        if not is_valid_contract_text(self.text, 600):
            raise ValueError("answer text invalid")
        return self


class PlannerConsiderAction(_StrictModel):
    kind: Literal["consider"]
    hypothesis_id: str

    @model_validator(mode="after")
    def _validate(self) -> PlannerConsiderAction:
        if not is_valid_token(self.hypothesis_id):
            raise ValueError("hypothesis_id must be a safe token")
        return self


class PlannerReviewTaskAction(_StrictModel):
    kind: Literal["review_task"]
    task_id: str

    @model_validator(mode="after")
    def _validate(self) -> PlannerReviewTaskAction:
        if not is_valid_token(self.task_id):
            raise ValueError("task_id must be a safe token")
        return self


class PlannerMessageAction(_StrictModel):
    kind: Literal["message"]
    text: str

    @model_validator(mode="after")
    def _validate(self) -> PlannerMessageAction:
        if not is_valid_contract_text(self.text, 600):
            raise ValueError("message text invalid")
        return self


PlannerAction = Annotated[
    PlannerStartAction
    | PlannerAnswerAction
    | PlannerConsiderAction
    | PlannerReviewTaskAction
    | PlannerMessageAction,
    Field(discriminator="kind"),
]


class PlannerRequest(_StrictModel):
    version: Literal["founder-planner-ui-v1"] = PLANNER_CONTRACT_VERSION
    locale: PlannerLocale
    case_ref: PlannerCaseRef | None = None
    action: PlannerAction


# ---------------------------------------------------------------------------
# B. Server-Owned Case Detail, Phased Roadmap, Edit/Withdrawal & Review-Save
# ---------------------------------------------------------------------------


class FounderStatementRecord(_StrictModel):
    fact_id: str
    field: FactField
    value: str
    status: Literal["current", "superseded", "withdrawn"] = "current"
    provenance: Literal["founder_verbatim", "founder_confirmed_edit"] = "founder_confirmed_edit"
    is_unknown: bool = False
    reported_at_revision: int = Field(ge=1)
    paise_value: int | None = None


class DraftFactSuggestion(_StrictModel):
    """Unconfirmed model extraction awaiting explicit founder review/confirmation."""

    draft_id: str
    field: FactField
    action: Literal["set", "withdraw", "mark_unknown"]
    value: str
    is_unknown: bool = False
    paise_value: int | None = None
    dated_cash_opening_paise: int | None = None
    dated_cash_events: list[DatedCashEventInputDTO] = Field(default_factory=list)
    status: Literal[
        "unconfirmed_model_suggestion",
        "confirmed",
        "rejected",
        "superseded",
    ] = "unconfirmed_model_suggestion"
    proposed_at_revision: int = Field(ge=1)
    source_turn_id: str


class ModelHypothesisRecord(_StrictModel):
    id: str
    title: str
    business_model_type: str
    reason: str
    target_customers: str
    evidence_refs: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)
    status: Literal["proposed", "selected", "rejected", "stale"] = "proposed"
    proposed_at_revision: int = Field(ge=1)


class VerifiedEvidenceRecord(_StrictModel):
    id: str
    source_kind: Literal[
        "reviewed_guidance",
        "policy_rule_lead",
        "location_boundary",
        "written_quote",
    ]
    provenance_status: Literal[
        "reviewed_source",
        "unverified_lead",
        "stale_or_paused",
        "withdrawn",
        "missing",
    ]
    title: str
    summary: str
    source_ref: str | None = None
    source_url: str | None = None
    checked_on: str | None = None
    scope_note: str | None = None


class PlannerDatedCashEventInput(_StrictModel):
    event_date: str
    label: str
    kind: Literal["inflow", "outflow", "reserve_hold"]
    amount_paise: int = Field(ge=1, le=MAX_EXACT)
    sequence: int = Field(default=0, ge=0, le=1000)
    inflow_authority: Literal["confirmed", "expected"] | None = None

    @model_validator(mode="after")
    def _validate(self) -> PlannerDatedCashEventInput:
        if not is_valid_day(self.event_date):
            raise ValueError("event_date must be YYYY-MM-DD")
        if not is_valid_contract_text(self.label, 120):
            raise ValueError("event label invalid")
        if self.kind == "inflow" and self.inflow_authority is None:
            raise ValueError("inflow events require explicit inflow_authority ('confirmed' or 'expected')")
        if self.kind != "inflow" and self.inflow_authority is not None:
            raise ValueError("inflow_authority is only valid for inflow events")
        return self


class PlannerDatedCashScheduleInput(_StrictModel):
    start_date: str
    opening_cash_paise: int = Field(ge=0, le=MAX_EXACT)
    outflows_before_inflows: bool = True
    events: list[PlannerDatedCashEventInput] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def _validate(self) -> PlannerDatedCashScheduleInput:
        if not is_valid_day(self.start_date):
            raise ValueError("start_date must be YYYY-MM-DD")
        start = date.fromisoformat(self.start_date)
        for ev in self.events:
            ev_d = date.fromisoformat(ev.event_date)
            delta = (ev_d - start).days
            if delta < 0 or delta > 366:
                raise ValueError("event_date must be within 0..366 days after start_date")
        return self


class ConfirmedDatedCashSchedule(_StrictModel):
    schedule_revision: int = Field(ge=1)
    confirmed_at_case_revision: int = Field(ge=1)
    confirmed_as_of: str
    start_date: str
    opening_cash_paise: int = Field(ge=0, le=MAX_EXACT)
    outflows_before_inflows: bool = True
    events: list[PlannerDatedCashEventInput] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def _validate(self) -> ConfirmedDatedCashSchedule:
        if not is_valid_day(self.confirmed_as_of):
            raise ValueError("confirmed_as_of must be YYYY-MM-DD")
        if not is_valid_day(self.start_date):
            raise ValueError("start_date must be YYYY-MM-DD")
        start = date.fromisoformat(self.start_date)
        for ev in self.events:
            ev_d = date.fromisoformat(ev.event_date)
            delta = (ev_d - start).days
            if delta < 0 or delta > 366:
                raise ValueError("event_date must be within 0..366 days after start_date")
        return self


class CheckedDatedCashStep(_StrictModel):
    day_index: int = Field(ge=0)
    event_date: str
    label: str
    kind: Literal["inflow", "outflow", "reserve_hold"]
    delta_paise: int
    balance_after_paise: int
    is_shortfall: bool
    inflow_authority: Literal["confirmed", "expected"] | None = None
    counted_in_confirmed_balance: bool = True


class CheckedDatedCashProjection(_StrictModel):
    ending_balance_paise: int
    lowest_balance_paise: int
    lowest_balance_day: int | None = None
    lowest_balance_date: str | None = None
    has_cash_shortfall: bool
    first_shortfall_day: int | None = None
    first_shortfall_date: str | None = None
    first_shortfall_event_label: str | None = None
    first_shortfall_paise: int | None = None
    peak_shortfall_paise: int | None = None
    minimum_extra_cash_needed_paise: int
    daily_steps: list[CheckedDatedCashStep] = Field(default_factory=list)


class CheckedCalculationSummary(_StrictModel):
    engine_source: Literal["blueprint_cash", "dated_cash", "moq_converter", "finance_engine"]
    schedule_revision: int | None = None
    confirmed_at_case_revision: int | None = None
    inflow_authority_policy: Literal["confirmed_only_authoritative"] | None = None
    expected_inflows_excluded_count: int = 0
    expected_inflows_excluded_paise: int = 0
    projected_with_expected_inflows: CheckedDatedCashProjection | None = None
    start_date: str | None = None
    opening_cash_paise: int | None = None
    available_business_cash_paise: int | None = None
    ending_balance_paise: int | None = None
    lowest_balance_paise: int | None = None
    lowest_balance_day: int | None = None
    lowest_balance_date: str | None = None
    zero_capital_mode: bool = False
    has_cash_shortfall: bool = False
    first_shortfall_day: int | None = None
    first_shortfall_date: str | None = None
    first_shortfall_event_label: str | None = None
    first_shortfall_paise: int | None = None
    peak_shortfall_paise: int | None = None
    minimum_extra_cash_needed_paise: int | None = None
    daily_steps: list[CheckedDatedCashStep] = Field(default_factory=list)
    missing_facts: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class RoadmapPhaseItem(_StrictModel):
    phase_key: RoadmapPhaseKey
    title: str
    guidance: str
    basis: Literal[
        "founder_reported",
        "model_hypothesis",
        "verified_evidence",
        "checked_calculation",
        "unknown",
    ]
    status: Literal["pending", "ready_to_review", "blocked", "reviewed", "stale"]
    evidence_refs: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)


class EstablishmentRoadmap(_StrictModel):
    chosen_hypothesis_id: str
    chosen_model_title: str
    generated_at_revision: int = Field(ge=1)
    stale: bool = False
    phases: list[RoadmapPhaseItem] = Field(default_factory=list)


class PlannerTurnTelemetry(_StrictModel):
    turn_id: str
    actual_model_id: str
    requested_model_id: str
    execution_mode: Literal["live_gemini", "mock_injected"]
    finish_reason: str = "STOP"
    attempts: int = Field(ge=1)
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    latency_ms: int = Field(ge=0)
    validation_passed: bool
    repair_attempted: bool = False


class FounderPlannerCaseDetail(_StrictModel):
    case_ref: PlannerCaseRef
    entry_mode: PlannerEntryMode
    business_category: str
    suggested_entry_mode: PlannerEntryMode | None = None
    suggested_category: str | None = None
    locale: PlannerLocale
    stage: PlannerStage
    status: PlannerCaseStatus
    persisted_venture_id: UUID | None = None
    founder_statements: list[FounderStatementRecord] = Field(default_factory=list)
    proposed_fact_extractions: list[DraftFactSuggestion] = Field(default_factory=list)
    model_hypotheses: list[ModelHypothesisRecord] = Field(default_factory=list)
    verified_evidence: list[VerifiedEvidenceRecord] = Field(default_factory=list)
    confirmed_dated_cash_schedule: ConfirmedDatedCashSchedule | None = None
    checked_calculations: list[CheckedCalculationSummary] = Field(default_factory=list)
    establishment_roadmap: EstablishmentRoadmap | None = None
    decision_receipt: DecisionReceiptV1 | None = None
    latest_turn: PlannerTurn
    telemetry: list[PlannerTurnTelemetry] = Field(default_factory=list)


_VALID_CASH_POOLS = frozenset({"business_only", "includes_household"})
_CASH_POOL_CONFUSION_TOKENS = frozenset(
    {"business_only", "includes_household", "business only", "includes household"}
)


class FactEditPatch(_StrictModel):
    field: FactField
    action: Literal["set", "withdraw", "mark_unknown"]
    value: str | None = Field(default=None, max_length=240)
    paise_value: int | None = Field(default=None, ge=0)
    reason: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _validate(self) -> FactEditPatch:
        if self.field == "cash_pool":
            if self.paise_value is not None:
                raise ValueError("cash_pool classification cannot include paise_value")
            if self.action == "set":
                norm = (self.value or "").strip().lower()
                if norm not in _VALID_CASH_POOLS:
                    raise ValueError("cash_pool must be exactly 'business_only' or 'includes_household'")
                self.value = norm
        elif self.field in ("available_capital", "household_reserve"):
            if self.action == "set":
                norm = (self.value or "").strip().lower()
                if norm in _CASH_POOL_CONFUSION_TOKENS:
                    raise ValueError("cash_pool classification cannot be placed in a capital/reserve amount field")
                if type(self.paise_value) is not int or not (0 <= self.paise_value <= MAX_EXACT):
                    raise ValueError("available_capital and household_reserve set edits require an exact integer paise_value")
            else:
                if self.paise_value is not None:
                    raise ValueError("withdraw/mark_unknown capital or reserve edits cannot include paise_value")
        return self


class FounderPlannerEditRequest(_StrictModel):
    expected_revision: int = Field(ge=1)
    expected_snapshot_id: str
    expected_as_of: str
    locale: PlannerLocale
    updates: list[FactEditPatch] = Field(default_factory=list, max_length=20)
    confirm_draft_ids: list[str] = Field(default_factory=list, max_length=20)
    reject_draft_ids: list[str] = Field(default_factory=list, max_length=20)
    confirm_business_category: str | None = Field(default=None, max_length=40)
    confirm_entry_mode: PlannerEntryMode | None = None
    confirm_financing_requested: bool | None = None
    dated_cash_schedule: PlannerDatedCashScheduleInput | None = None
    expected_dated_cash_schedule_revision: int | None = Field(default=None, ge=0)
    clear_dated_cash: bool = False
    withdraw_chosen_plan: bool = False
    next_status: PlannerCaseStatus | None = None

    @model_validator(mode="after")
    def _validate(self) -> FounderPlannerEditRequest:
        if not is_valid_token(self.expected_snapshot_id):
            raise ValueError("expected_snapshot_id must be a safe token")
        if not is_valid_day(self.expected_as_of):
            raise ValueError("expected_as_of must be YYYY-MM-DD")
        if self.clear_dated_cash and self.dated_cash_schedule is not None:
            raise ValueError("clear_dated_cash cannot be combined with dated_cash_schedule")
        for did in (*self.confirm_draft_ids, *self.reject_draft_ids):
            if not is_valid_token(did):
                raise ValueError("draft id must be a safe token")
        return self


class FounderPlannerReviewSaveRequest(_StrictModel):
    expected_revision: int = Field(ge=1)
    expected_snapshot_id: str
    expected_as_of: str
    founder_confirmed: Literal[True]
    plan_label: str = Field(min_length=1, max_length=80)
    operation_id: str = Field(min_length=4, max_length=80)
    link_existing_venture_id: UUID | None = None
    expected_venture_case_revision: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def _validate(self) -> FounderPlannerReviewSaveRequest:
        if not is_valid_token(self.expected_snapshot_id):
            raise ValueError("expected_snapshot_id must be a safe token")
        if not is_valid_day(self.expected_as_of):
            raise ValueError("expected_as_of must be YYYY-MM-DD")
        label = self.plan_label.strip()
        if not label or _DISALLOWED_CHARS_RE.search(label):
            raise ValueError("plan_label invalid")
        self.plan_label = label
        if not is_valid_token(self.operation_id):
            raise ValueError("operation_id must be a safe token")
        return self


class PlannerDownstreamHandoff(_StrictModel):
    venture_id: UUID
    venture_case_revision: int = Field(ge=1)
    decision_receipt_request: DecisionReceiptBuildRequest
    scenario_estimate_request: ScenarioEstimateRequest | None = None
    policy_screen_category: str
    policy_screen_facts: dict[str, Any] = Field(default_factory=dict)
    rehearsal_bridge_seed: dict[str, Any] = Field(default_factory=dict)
    next_practical_action: str | None = None
    rules_to_verify: list[str] = Field(default_factory=list)
    open_unknowns: list[str] = Field(default_factory=list)
    committed_money_or_order: Literal[False] = False
    requires_separate_approval: Literal[True] = True


class FounderPlannerReviewSaveResponse(_StrictModel):
    saved: Literal[True] = True
    already_saved: bool = False
    venture_id: UUID
    venture_case_revision: int = Field(ge=1)
    case_ref: PlannerCaseRef
    downstream_handoff: PlannerDownstreamHandoff


class FounderPlannerStatusResponse(_StrictModel):
    planner_enabled: bool
    live_model_enabled: bool
    pinned_model: str
    real_founder_data_allowed: bool
    emergency_stop_egress: bool
    emergency_stop_writes: bool
    real_calls_observed: int = Field(ge=0)
    mock_calls_observed: int = Field(ge=0)
    failed_calls_observed: int = Field(ge=0)


class SyntheticSessionTurnUsage(_StrictModel):
    turn_id: str
    requested_model_id: str
    actual_model_id: str
    execution_mode: Literal["live_gemini", "mock_injected"]
    finish_reason: str
    attempts: int = Field(ge=1)
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    thoughts_tokens: int = Field(ge=0)
    total_tokens: int = Field(ge=0)
    latency_ms: int = Field(ge=0)
    final_text_thought_signature_present: bool
    validation_passed: bool


SyntheticScenarioId = Literal[
    "tailor_te_roman",
    "kirana_hi_hinglish",
    "dairy_en_operating",
    "zero_capital_hi",
]


class SyntheticTestSessionCreateRequest(_StrictModel):
    scenario_id: SyntheticScenarioId
    ttl_seconds: int = Field(default=900, ge=60, le=3600)
    max_attempts: int = Field(default=6, ge=1, le=12)


class SyntheticTestSessionSummary(_StrictModel):
    synthetic_session_id: str
    scenario_id: SyntheticScenarioId
    locale: PlannerLocale
    status: Literal["active", "expired", "revoked", "budget_exhausted"]
    created_at: str
    expires_at: str
    remaining_seconds: int = Field(ge=0)
    max_attempts: int = Field(ge=1)
    attempts_used: int = Field(ge=0)
    attempts_remaining: int = Field(ge=0)
    bound_case_id: str | None = None
    bound_case_revision: int | None = None
    bound_snapshot_id: str | None = None
    bound_as_of: str | None = None


class SyntheticAllowedAction(_StrictModel):
    kind: Literal["start", "answer", "consider", "review_task"]
    question_id: str | None = None
    hypothesis_id: str | None = None
    task_id: str | None = None
    allowed_texts: list[str] = Field(default_factory=list)
    label: str | None = None


class SyntheticAllowedNextTurn(_StrictModel):
    can_advance: bool
    blocked_reason: Literal[
        "none",
        "live_model_disabled",
        "kill_switch_active",
        "environment_blocked",
        "egress_consent_required",
        "synthetic_session_required",
        "synthetic_session_expired",
        "synthetic_session_revoked",
        "case_not_synthetic_approved",
        "case_inactive",
        "attempt_budget_exhausted",
        "no_remaining_synthetic_utterances",
    ] = "none"
    expected_locale: PlannerLocale | None = None
    expected_case_ref: PlannerCaseRef | None = None
    allowed_actions: list[SyntheticAllowedAction] = Field(default_factory=list)
    allowed_confirmed_edits_available: bool = False
    allowed_dated_cash_schedule_available: bool = False


class FounderPlannerSyntheticSessionStatusResponse(_StrictModel):
    auth_mode: Literal["cookie", "bearer"]
    permission_epoch: int = Field(ge=1)
    pinned_model: str
    active_model_route: Literal[
        "live_gemini_synthetic_only",
        "live_gemini_real_data",
        "mock_injected",
        "live_model_disabled",
        "blocked_by_environment",
        "blocked_by_kill_switch",
    ]
    live_model_enabled: bool
    real_founder_data_allowed: bool
    synthetic_only_enforced: bool
    adult_audience_verified: Literal[True] = True
    egress_consent_granted: bool
    approved_synthetic_scenario_ids: list[str]
    synthetic_session: SyntheticTestSessionSummary | None = None
    allowed_next_turn: SyntheticAllowedNextTurn = Field(
        default_factory=lambda: SyntheticAllowedNextTurn(
            can_advance=False,
            blocked_reason="synthetic_session_required",
        )
    )
    case_bound: bool = False
    case_ref: PlannerCaseRef | None = None
    synthetic_approved: bool | None = None
    synthetic_scenario_id: str | None = None
    turns_recorded: int = Field(default=0, ge=0)
    live_gemini_turns: int = Field(default=0, ge=0)
    mock_injected_turns: int = Field(default=0, ge=0)
    actual_live_gemini_verified: bool = False
    total_input_tokens: int = Field(default=0, ge=0)
    total_output_tokens: int = Field(default=0, ge=0)
    total_thoughts_tokens: int = Field(default=0, ge=0)
    total_tokens: int = Field(default=0, ge=0)
    last_turn: SyntheticSessionTurnUsage | None = None


# ---------------------------------------------------------------------------
# C. Saved Cases, Resume & Business Management Transition (Zero Auto-Finance)
# ---------------------------------------------------------------------------


class BusinessManagementRoutes(_StrictModel):
    venture_case: str
    reviewed_plan: str
    resume_planner: str
    transition_to_management: str
    decision_receipt: str
    quotes: str
    orders: str
    scenario_estimate: str


def build_business_management_routes(venture_id: UUID) -> BusinessManagementRoutes:
    vid = str(venture_id)
    return BusinessManagementRoutes(
        venture_case=f"/v1/venture-cases/{vid}",
        reviewed_plan=f"/v1/venture-cases/{vid}/reviewed-plan",
        resume_planner=f"/v1/cofounder/planner/ventures/{vid}/resume",
        transition_to_management=f"/v1/cofounder/planner/ventures/{vid}/transition-to-management",
        decision_receipt=f"/v1/venture-cases/{vid}/decision-receipt",
        quotes=f"/v1/venture-cases/{vid}/quotes",
        orders="/v1/ops/orders",
        scenario_estimate="/v1/finance/scenario-estimate",
    )


class FounderPlannerSavedCaseSummary(_StrictModel):
    venture_id: UUID
    label: str
    status: PlannerCaseStatus
    entry_mode: PlannerEntryMode
    business_category: str
    venture_case_revision: int = Field(ge=1)
    saved_plan_revision: int = Field(ge=1)
    planner_case_ref: PlannerCaseRef
    locale: PlannerLocale
    chosen_model_title: str
    next_task_title: str | None = None
    work_place: str | None = None
    sell_place: str | None = None
    channel: str | None = None
    plan_stale: bool
    management_transitioned: bool = False
    management_transitioned_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class FounderPlannerSavedCaseListResponse(_StrictModel):
    cases: list[FounderPlannerSavedCaseSummary]


class FounderPlannerResumeRequest(_StrictModel):
    locale: PlannerLocale | None = None
    expected_venture_case_revision: int | None = Field(default=None, ge=1)


class FounderPlannerResumeResponse(_StrictModel):
    resumed: Literal[True] = True
    venture_id: UUID
    venture_case_revision: int = Field(ge=1)
    saved_plan_revision: int = Field(ge=1)
    plan_stale: bool
    case_detail: FounderPlannerCaseDetail
    management_routes: BusinessManagementRoutes
    financial_records_created: Literal[0] = 0
    committed_money_or_order: Literal[False] = False
    requires_separate_approval: Literal[True] = True


class FounderManagementTransitionRequest(_StrictModel):
    expected_venture_case_revision: int = Field(ge=1)
    founder_confirmed: Literal[True]
    operation_id: str = Field(min_length=4, max_length=80)
    locale: PlannerLocale | None = None

    @model_validator(mode="after")
    def _validate(self) -> FounderManagementTransitionRequest:
        if not is_valid_token(self.operation_id):
            raise ValueError("operation_id must be a safe token")
        return self


class FounderManagementTransitionResponse(_StrictModel):
    transitioned: Literal[True] = True
    already_transitioned: bool = False
    venture_id: UUID
    venture_case_revision: int = Field(ge=1)
    saved_plan_revision: int = Field(ge=1)
    label: str
    status: PlannerCaseStatus
    locale: PlannerLocale
    entry_mode: PlannerEntryMode
    business_category: str
    work_place: str | None = None
    sell_place: str | None = None
    channel: str | None = None
    confirmed_facts: dict[str, Any] = Field(default_factory=dict)
    chosen_model_title: str
    next_practical_action: str | None = None
    open_unknowns: list[str] = Field(default_factory=list)
    management_routes: BusinessManagementRoutes
    financial_records_created: Literal[0] = 0
    committed_money_or_order: Literal[False] = False
    requires_separate_approval: Literal[True] = True
