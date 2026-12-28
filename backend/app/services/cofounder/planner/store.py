"""Owner/session/epoch-bound planner store with atomic CAS and durable PostgreSQL save idempotency."""

from __future__ import annotations

import hashlib
import json
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone
from threading import Lock
from typing import Any
from uuid import UUID, uuid4

from fastapi import status
from sqlalchemy import select

from app.core.database import (
    ensure_founder_exists_in_tx,
    founder_rls_transaction,
)
from app.core.exceptions import SahayakError
from app.core.ledger import lock_owner_ledger
from app.models.audit import AuditEvent
from app.models.venture_case import VentureCase, VentureCaseRevision
from app.schemas.decision_receipt import (
    DatedCashEventInputDTO,
    DecisionReceiptBuildRequest,
    DecisionReceiptV1,
    ScenarioEstimateRequest,
)
from app.schemas.founder_planner import (
    CheckedCalculationSummary,
    ConfirmedDatedCashSchedule,
    DraftFactSuggestion,
    EstablishmentRoadmap,
    FounderPlannerReviewSaveRequest,
    FounderPlannerReviewSaveResponse,
    FounderStatementRecord,
    ModelHypothesisRecord,
    PlannerCaseRef,
    PlannerCaseStatus,
    PlannerDownstreamHandoff,
    PlannerEntryMode,
    PlannerLocale,
    PlannerStage,
    PlannerTurn,
    PlannerTurnTelemetry,
    SyntheticSessionTurnUsage,
    VerifiedEvidenceRecord,
)

MAX_PLANNER_SESSIONS = 512
MAX_HISTORY_TURNS = 12
REVIEW_SAVE_AUDIT_EVENT = "founder_planner_reviewed_save"
IST = timezone(timedelta(hours=5, minutes=30))


def trusted_ist_today() -> date:
    """Authoritative India-local civil day (Asia/Kolkata, UTC+05:30)."""
    return datetime.now(IST).date()


@dataclass
class PlannerCaseState:
    owner_id: UUID
    session_id: str
    permission_epoch: int
    case_id: str
    as_of: str
    entry_mode: PlannerEntryMode
    business_category: str
    locale: PlannerLocale
    stage: PlannerStage
    status: PlannerCaseStatus
    revision: int
    current_snapshot_id: str
    suggested_entry_mode: PlannerEntryMode | None = None
    suggested_category: str | None = None
    synthetic_approved: bool = True
    synthetic_scenario_id: str | None = None
    synthetic_session_id: str | None = None
    seen_turn_ids: set[str] = field(default_factory=set)
    seen_snapshot_ids: set[str] = field(default_factory=set)
    founder_statements: list[FounderStatementRecord] = field(default_factory=list)
    proposed_fact_extractions: list[DraftFactSuggestion] = field(default_factory=list)
    confirmed_dated_cash_schedule: ConfirmedDatedCashSchedule | None = None
    dated_cash_schedule_revision_counter: int = 0
    dated_cash_opening_paise: int | None = None
    dated_cash_events: list[DatedCashEventInputDTO] = field(default_factory=list)
    financing_requested: bool = False
    model_hypotheses: list[ModelHypothesisRecord] = field(default_factory=list)
    chosen_hypothesis_id: str | None = None
    establishment_roadmap: EstablishmentRoadmap | None = None
    verified_evidence: list[VerifiedEvidenceRecord] = field(default_factory=list)
    checked_calculations: list[CheckedCalculationSummary] = field(default_factory=list)
    decision_receipt: DecisionReceiptV1 | None = None
    last_receipt_request: DecisionReceiptBuildRequest | None = None
    last_scenario_request: ScenarioEstimateRequest | None = None
    last_policy_facts: dict[str, Any] = field(default_factory=dict)
    latest_turn: PlannerTurn | None = None
    conversation_history: list[dict[str, str]] = field(default_factory=list)
    telemetry: list[PlannerTurnTelemetry] = field(default_factory=list)
    turn_usage_records: list[SyntheticSessionTurnUsage] = field(default_factory=list)
    asked_questions: list[dict[str, str]] = field(default_factory=list)
    persisted_venture_id: UUID | None = None
    persisted_venture_revision: int | None = None
    catchment_warnings: list[str] = field(default_factory=list)

    def current_case_ref(self) -> PlannerCaseRef:
        return PlannerCaseRef(
            case_id=self.case_id,
            snapshot_id=self.current_snapshot_id,
            revision=self.revision,
            as_of=self.as_of,
        )

    def current_statement_map(self) -> dict[str, FounderStatementRecord]:
        out: dict[str, FounderStatementRecord] = {}
        for stmt in self.founder_statements:
            if stmt.status == "current":
                out[stmt.field] = stmt
        return out

    def append_history(self, role: str, text: str) -> None:
        self.conversation_history.append({"role": role, "text": text[:400]})
        if len(self.conversation_history) > MAX_HISTORY_TURNS:
            self.conversation_history = self.conversation_history[-MAX_HISTORY_TURNS:]

    def clone(self) -> PlannerCaseState:
        return PlannerCaseState(
            owner_id=self.owner_id,
            session_id=self.session_id,
            permission_epoch=self.permission_epoch,
            case_id=self.case_id,
            as_of=self.as_of,
            entry_mode=self.entry_mode,
            business_category=self.business_category,
            locale=self.locale,
            stage=self.stage,
            status=self.status,
            revision=self.revision,
            current_snapshot_id=self.current_snapshot_id,
            suggested_entry_mode=self.suggested_entry_mode,
            suggested_category=self.suggested_category,
            synthetic_approved=self.synthetic_approved,
            synthetic_scenario_id=self.synthetic_scenario_id,
            synthetic_session_id=self.synthetic_session_id,
            seen_turn_ids=set(self.seen_turn_ids),
            seen_snapshot_ids=set(self.seen_snapshot_ids),
            founder_statements=[s.model_copy(deep=True) for s in self.founder_statements],
            proposed_fact_extractions=[d.model_copy(deep=True) for d in self.proposed_fact_extractions],
            confirmed_dated_cash_schedule=(
                self.confirmed_dated_cash_schedule.model_copy(deep=True)
                if self.confirmed_dated_cash_schedule is not None
                else None
            ),
            dated_cash_schedule_revision_counter=self.dated_cash_schedule_revision_counter,
            dated_cash_opening_paise=self.dated_cash_opening_paise,
            dated_cash_events=[e.model_copy(deep=True) for e in self.dated_cash_events],
            financing_requested=self.financing_requested,
            model_hypotheses=[h.model_copy(deep=True) for h in self.model_hypotheses],
            chosen_hypothesis_id=self.chosen_hypothesis_id,
            establishment_roadmap=(
                self.establishment_roadmap.model_copy(deep=True)
                if self.establishment_roadmap is not None
                else None
            ),
            verified_evidence=[e.model_copy(deep=True) for e in self.verified_evidence],
            checked_calculations=[c.model_copy(deep=True) for c in self.checked_calculations],
            decision_receipt=(
                self.decision_receipt.model_copy(deep=True)
                if self.decision_receipt is not None
                else None
            ),
            last_receipt_request=(
                self.last_receipt_request.model_copy(deep=True)
                if self.last_receipt_request is not None
                else None
            ),
            last_scenario_request=(
                self.last_scenario_request.model_copy(deep=True)
                if self.last_scenario_request is not None
                else None
            ),
            last_policy_facts=dict(self.last_policy_facts),
            latest_turn=(
                self.latest_turn.model_copy(deep=True) if self.latest_turn is not None else None
            ),
            conversation_history=[dict(item) for item in self.conversation_history],
            telemetry=[t.model_copy(deep=True) for t in self.telemetry],
            turn_usage_records=[u.model_copy(deep=True) for u in self.turn_usage_records],
            asked_questions=[dict(q) for q in self.asked_questions],
            persisted_venture_id=self.persisted_venture_id,
            persisted_venture_revision=self.persisted_venture_revision,
            catchment_warnings=list(self.catchment_warnings),
        )


class PlannerSessionStore:
    """Thread-safe bounded LRU store enforcing owner/session/epoch isolation and atomic CAS."""

    def __init__(self, max_sessions: int = MAX_PLANNER_SESSIONS) -> None:
        self._max = max(16, max_sessions)
        self._lock = Lock()
        self._items: OrderedDict[tuple[UUID, str], PlannerCaseState] = OrderedDict()

    def get(
        self,
        owner_id: UUID,
        case_id: str,
        *,
        session_id: str,
        permission_epoch: int,
    ) -> PlannerCaseState | None:
        key = (owner_id, case_id)
        with self._lock:
            state = self._items.get(key)
            if state is None:
                return None
            if (
                state.owner_id != owner_id
                or state.session_id != session_id
                or state.permission_epoch != permission_epoch
            ):
                return None
            self._items.move_to_end(key)
            return state.clone()

    def insert_if_absent(self, state: PlannerCaseState) -> bool:
        key = (state.owner_id, state.case_id)
        with self._lock:
            if key in self._items:
                return False
            self._items[key] = state.clone()
            self._items.move_to_end(key)
            while len(self._items) > self._max:
                self._items.popitem(last=False)
            return True

    def matches_expected_state(
        self,
        *,
        expected_owner_id: UUID,
        expected_session_id: str,
        expected_permission_epoch: int,
        case_id: str,
        expected_revision: int,
        expected_snapshot_id: str,
        expected_as_of: str | None = None,
        require_active: bool = True,
    ) -> bool:
        key = (expected_owner_id, case_id)
        with self._lock:
            current = self._items.get(key)
            if current is None:
                return False
            if (
                current.owner_id != expected_owner_id
                or current.session_id != expected_session_id
                or current.permission_epoch != expected_permission_epoch
                or current.revision != expected_revision
                or current.current_snapshot_id != expected_snapshot_id
            ):
                return False
            if expected_as_of is not None and current.as_of != expected_as_of:
                return False
            if require_active and current.status != "active":
                return False
            return True

    def compare_and_set(
        self,
        *,
        expected_owner_id: UUID,
        expected_session_id: str,
        expected_permission_epoch: int,
        case_id: str,
        expected_revision: int,
        expected_snapshot_id: str,
        expected_as_of: str | None = None,
        new_state: PlannerCaseState,
        require_active: bool = True,
    ) -> bool:
        key = (expected_owner_id, case_id)
        with self._lock:
            current = self._items.get(key)
            if current is None:
                return False
            if (
                current.owner_id != expected_owner_id
                or current.session_id != expected_session_id
                or current.permission_epoch != expected_permission_epoch
                or current.revision != expected_revision
                or current.current_snapshot_id != expected_snapshot_id
            ):
                return False
            if expected_as_of is not None and current.as_of != expected_as_of:
                return False
            if require_active and current.status != "active":
                return False
            self._items[key] = new_state.clone()
            self._items.move_to_end(key)
            return True

    def put(self, state: PlannerCaseState) -> None:
        """Direct put retained for test setup only; service code uses insert_if_absent/compare_and_set."""
        key = (state.owner_id, state.case_id)
        with self._lock:
            self._items[key] = state.clone()
            self._items.move_to_end(key)
            while len(self._items) > self._max:
                self._items.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()


planner_session_store = PlannerSessionStore()


@dataclass(frozen=True, slots=True)
class SyntheticTurnClaim:
    """One process-local, one-use lease on an exact action and expected case reference."""

    claim_id: str
    case_id: str
    expected_ref: tuple[str, int, str, str] | None
    action_key: str


@dataclass
class SyntheticTestSessionState:
    synthetic_session_id: str
    owner_id: UUID
    session_id: str
    permission_epoch: int
    scenario_id: str
    locale: PlannerLocale
    created_at: datetime
    expires_at: datetime
    max_attempts: int
    bound_case_id: str | None = None
    bound_case_revision: int | None = None
    bound_snapshot_id: str | None = None
    bound_as_of: str | None = None
    revoked: bool = False
    used_utterances: set[str] = field(default_factory=set)
    in_flight: SyntheticTurnClaim | None = None

    def clone(self) -> SyntheticTestSessionState:
        return SyntheticTestSessionState(
            synthetic_session_id=self.synthetic_session_id,
            owner_id=self.owner_id,
            session_id=self.session_id,
            permission_epoch=self.permission_epoch,
            scenario_id=self.scenario_id,
            locale=self.locale,
            created_at=self.created_at,
            expires_at=self.expires_at,
            max_attempts=self.max_attempts,
            bound_case_id=self.bound_case_id,
            bound_case_revision=self.bound_case_revision,
            bound_snapshot_id=self.bound_snapshot_id,
            bound_as_of=self.bound_as_of,
            revoked=self.revoked,
            used_utterances=set(self.used_utterances),
            in_flight=self.in_flight,
        )


class SyntheticTestSessionStore:
    """Thread-safe LRU store binding one synthetic test session to (owner, session_id, epoch)."""

    def __init__(self, max_sessions: int = MAX_PLANNER_SESSIONS) -> None:
        self._max = max(16, max_sessions)
        self._lock = Lock()
        self._items: OrderedDict[tuple[UUID, str, int], SyntheticTestSessionState] = OrderedDict()

    def create_if_inactive(self, state: SyntheticTestSessionState, *, now: datetime, observed: SyntheticTestSessionState | None) -> bool:
        """Do not reset or evict a live run, even when its attempt budget is exhausted."""
        key = (state.owner_id, state.session_id, state.permission_epoch)
        with self._lock:
            current = self._items.get(key)
            if (
                (observed is None) != (current is None)
                or (
                    observed is not None and current is not None
                    and observed.synthetic_session_id != current.synthetic_session_id
                )
                or (observed is not None and not observed.revoked and now < observed.expires_at)
                or (current is not None and not current.revoked and now < current.expires_at)
            ):
                return False
            if key not in self._items and len(self._items) >= self._max:
                retired = next(
                    (k for k, v in self._items.items() if v.revoked or now >= v.expires_at),
                    None,
                )
                if retired is None:
                    return False
                self._items.pop(retired)
            self._items[key] = state.clone()
            self._items.move_to_end(key)
            return True

    def get(
        self,
        owner_id: UUID,
        session_id: str,
        permission_epoch: int,
    ) -> SyntheticTestSessionState | None:
        key = (owner_id, session_id, permission_epoch)
        with self._lock:
            state = self._items.get(key)
            if state is None:
                return None
            self._items.move_to_end(key)
            return state.clone()

    @staticmethod
    def _bound_ref(state: SyntheticTestSessionState) -> tuple[str, int, str, str] | None:
        if state.bound_case_id is None:
            return None
        assert state.bound_case_revision is not None
        assert state.bound_snapshot_id is not None
        assert state.bound_as_of is not None
        return (
            state.bound_case_id,
            state.bound_case_revision,
            state.bound_snapshot_id,
            state.bound_as_of,
        )

    @staticmethod
    def _case_ref(ref: PlannerCaseRef) -> tuple[str, int, str, str]:
        return (ref.case_id, ref.revision, ref.snapshot_id, ref.as_of)

    def _active(
        self, observed: SyntheticTestSessionState, now: datetime
    ) -> SyntheticTestSessionState | None:
        current = self._items.get((observed.owner_id, observed.session_id, observed.permission_epoch))
        if (
            current is None
            or current.synthetic_session_id != observed.synthetic_session_id
            or current.revoked
            or now >= current.expires_at
        ):
            return None
        return current

    def claim_turn(
        self,
        *,
        observed: SyntheticTestSessionState,
        case_id: str,
        expected_ref: PlannerCaseRef | None,
        action_key: str,
        normalized_utterance: str | None,
        now: datetime,
    ) -> SyntheticTurnClaim | None:
        """Reserve START's new case identity before any await; never reuse attempted text."""
        expected = self._case_ref(expected_ref) if expected_ref is not None else None
        with self._lock:
            current = self._active(observed, now)
            if (
                current is None
                or current.in_flight is not None
                or self._bound_ref(current) != expected
                or (expected is not None and expected[0] != case_id)
                or (
                    normalized_utterance is not None
                    and normalized_utterance in current.used_utterances
                )
            ):
                return None
            claim = SyntheticTurnClaim(uuid4().hex, case_id, expected, action_key)
            current.in_flight = claim
            if normalized_utterance is not None:
                current.used_utterances.add(normalized_utterance)
            return claim

    def claim_is_current(
        self, observed: SyntheticTestSessionState, claim: SyntheticTurnClaim, *, now: datetime
    ) -> bool:
        with self._lock:
            current = self._active(observed, now)
            return (
                current is not None
                and current.in_flight == claim
                and self._bound_ref(current) == claim.expected_ref
            )

    def release_turn(self, observed: SyntheticTestSessionState, claim: SyntheticTurnClaim) -> None:
        """Release exactly this claim, never refund reservations or retire a newer run."""
        key = (observed.owner_id, observed.session_id, observed.permission_epoch)
        with self._lock:
            current = self._items.get(key)
            if (
                current is not None
                and current.synthetic_session_id == observed.synthetic_session_id
                and current.in_flight == claim
            ):
                current.in_flight = None

    @staticmethod
    def _bind(state: SyntheticTestSessionState, ref: PlannerCaseRef) -> None:
        state.bound_case_id = ref.case_id
        state.bound_case_revision = ref.revision
        state.bound_snapshot_id = ref.snapshot_id
        state.bound_as_of = ref.as_of

    def commit_turn(
        self,
        *,
        observed: SyntheticTestSessionState,
        claim: SyntheticTurnClaim,
        new_ref: PlannerCaseRef,
        commit_case: Callable[[], bool],
        now: datetime,
    ) -> bool:
        """Case CAS and run bind are one synchronous critical section (run lock then case lock)."""
        with self._lock:
            current = self._active(observed, now)
            expected_rev = 1 if claim.expected_ref is None else claim.expected_ref[1] + 1
            if (
                current is None
                or current.in_flight != claim
                or self._bound_ref(current) != claim.expected_ref
                or new_ref.case_id != claim.case_id
                or new_ref.revision != expected_rev
            ):
                return False
            if not commit_case():
                return False
            self._bind(current, new_ref)
            current.in_flight = None
            return True

    def commit_edit(
        self,
        *,
        observed: SyntheticTestSessionState,
        expected_ref: PlannerCaseRef,
        new_ref: PlannerCaseRef,
        commit_case: Callable[[], bool],
        now: datetime,
    ) -> bool:
        with self._lock:
            current = self._active(observed, now)
            if (
                current is None
                or current.in_flight is not None
                or self._bound_ref(current) != self._case_ref(expected_ref)
                or new_ref.case_id != expected_ref.case_id
                or new_ref.revision != expected_ref.revision + 1
            ):
                return False
            if not commit_case():
                return False
            self._bind(current, new_ref)
            return True

    def revoke(
        self,
        owner_id: UUID,
        session_id: str,
        permission_epoch: int,
        *,
        expected_synthetic_session_id: str,
    ) -> SyntheticTestSessionState | None:
        key = (owner_id, session_id, permission_epoch)
        with self._lock:
            current = self._items.get(key)
            if current is None or current.synthetic_session_id != expected_synthetic_session_id:
                return None
            current.revoked = True
            current.in_flight = None
            self._items.move_to_end(key)
            return current.clone()

    def clear(self) -> None:
        with self._lock:
            self._items.clear()


synthetic_test_session_store = SyntheticTestSessionStore()


def _snapshot(row: VentureCase) -> dict[str, Any]:
    return {
        "label": row.label,
        "entry_mode": row.entry_mode,
        "business_category": row.business_category,
        "status": row.status,
        "case_revision": row.case_revision,
        "work_place": row.work_place,
        "sell_place": row.sell_place,
        "channel": row.channel,
        "confirmed_fact_keys": sorted((row.confirmed_facts_json or {}).keys()),
        "withdrawn_count": len(row.withdrawn_dependencies_json or []),
    }


def _save_digest(
    state: PlannerCaseState,
    payload: FounderPlannerReviewSaveRequest,
) -> str:
    canonical = {
        "case_id": state.case_id,
        "revision": payload.expected_revision,
        "snapshot_id": payload.expected_snapshot_id,
        "as_of": payload.expected_as_of,
        "dated_cash_schedule_revision": (
            state.confirmed_dated_cash_schedule.schedule_revision
            if state.confirmed_dated_cash_schedule is not None
            else None
        ),
        "plan_label": payload.plan_label,
        "link_existing_venture_id": (
            str(payload.link_existing_venture_id) if payload.link_existing_venture_id else None
        ),
        "chosen_hypothesis_id": state.chosen_hypothesis_id,
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def build_downstream_handoff(
    state: PlannerCaseState,
    *,
    venture_id: UUID,
    venture_case_revision: int,
) -> PlannerDownstreamHandoff:
    receipt_req = state.last_receipt_request or DecisionReceiptBuildRequest(
        language_code=state.locale,
        entry_mode=state.entry_mode,
        business_category=state.business_category,
        case_revision=venture_case_revision,
        as_of=date.fromisoformat(state.as_of),
    )
    receipt_req = receipt_req.model_copy(update={"case_revision": venture_case_revision})

    chosen = next(
        (h for h in state.model_hypotheses if h.id == state.chosen_hypothesis_id),
        None,
    )
    next_action: str | None = None
    rules_to_verify: list[str] = []
    open_unknowns: list[str] = []
    if state.establishment_roadmap is not None:
        for phase in state.establishment_roadmap.phases:
            if phase.phase_key == "next_practical_action":
                next_action = phase.guidance
            if phase.phase_key == "rules_to_verify":
                rules_to_verify.append(phase.guidance)
            for unk in phase.unknowns:
                if unk not in open_unknowns:
                    open_unknowns.append(unk)
    for ev in state.verified_evidence:
        if ev.source_kind == "policy_rule_lead" and ev.provenance_status in (
            "unverified_lead",
            "stale_or_paused",
            "missing",
        ):
            if ev.source_ref and ev.source_ref not in rules_to_verify:
                rules_to_verify.append(ev.source_ref)

    if state.latest_turn is not None:
        for unk in state.latest_turn.unknowns:
            if unk not in open_unknowns:
                open_unknowns.append(unk)

    cur = {
        k: s
        for k, s in state.current_statement_map().items()
        if s.provenance == "founder_confirmed_edit"
    }
    rehearsal_seed: dict[str, Any] = {
        "language_code": state.locale,
        "entry_mode": state.entry_mode,
        "audience_mode": "adult",
        "offer_label": chosen.title if chosen else None,
        "work_place": cur["work_place"].value if "work_place" in cur else None,
        "sell_place": cur["sell_place"].value if "sell_place" in cur else None,
        "channel": cur["channel"].value if "channel" in cur else None,
        "available_business_cash_paise": (
            state.checked_calculations[0].available_business_cash_paise
            if state.checked_calculations
            else None
        ),
    }

    return PlannerDownstreamHandoff(
        venture_id=venture_id,
        venture_case_revision=venture_case_revision,
        decision_receipt_request=receipt_req,
        scenario_estimate_request=state.last_scenario_request,
        policy_screen_category=state.business_category,
        policy_screen_facts=dict(state.last_policy_facts),
        rehearsal_bridge_seed=rehearsal_seed,
        next_practical_action=next_action,
        rules_to_verify=rules_to_verify[:12],
        open_unknowns=open_unknowns[:16],
        committed_money_or_order=False,
        requires_separate_approval=True,
    )


async def persist_reviewed_plan_to_db(
    *,
    state: PlannerCaseState,
    payload: FounderPlannerReviewSaveRequest,
    founder_id: UUID,
) -> FounderPlannerReviewSaveResponse:
    """Save a founder-reviewed plan with DURABLE PostgreSQL transactional idempotency.

    Uses `lock_owner_ledger` + `audit_events` (`founder_planner_reviewed_save` + `operation_id`
    + `save_digest`) inside a single transaction so idempotency survives restarts and cleared RAM.
    """
    op_digest = _save_digest(state, payload)
    cur = {
        k: s
        for k, s in state.current_statement_map().items()
        if s.provenance == "founder_confirmed_edit"
    }
    confirmed_facts: dict[str, Any] = {
        "planner_case_id": state.case_id,
        "planner_case_revision": state.revision,
        "planner_snapshot_id": state.current_snapshot_id,
        "planner_stage": state.stage,
    }
    for key in (
        "skills",
        "experience",
        "education",
        "resources_equipment",
        "help_available",
        "available_time",
        "potential_customers",
        "buyer_observations",
        "business_idea",
        "premises",
    ):
        stmt = cur.get(key)
        if stmt is not None and not stmt.is_unknown:
            confirmed_facts[key] = stmt.value[:240]
    if state.chosen_hypothesis_id:
        confirmed_facts["chosen_hypothesis_id"] = state.chosen_hypothesis_id
        chosen = next((h for h in state.model_hypotheses if h.id == state.chosen_hypothesis_id), None)
        if chosen:
            confirmed_facts["chosen_model_title"] = chosen.title[:100]
    if state.establishment_roadmap is not None:
        confirmed_facts["roadmap_phase_count"] = len(state.establishment_roadmap.phases)
        next_phase = next(
            (p for p in state.establishment_roadmap.phases if p.phase_key == "next_practical_action"),
            None,
        )
        if next_phase:
            confirmed_facts["next_practical_action"] = next_phase.guidance[:240]

    authored_text = (
        cur["business_idea"].value[:2000]
        if "business_idea" in cur
        else (
            next(
                (h.title for h in state.model_hypotheses if h.id == state.chosen_hypothesis_id),
                payload.plan_label,
            )[:2000]
        )
    )
    work_place = cur["work_place"].value[:120] if "work_place" in cur else None
    sell_place = cur["sell_place"].value[:120] if "sell_place" in cur else None
    channel = cur["channel"].value[:80] if "channel" in cur else None
    now = datetime.now(UTC)
    target_venture_id = payload.link_existing_venture_id

    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        await lock_owner_ledger(session, founder_id)

        # Durable transactional idempotency check (survives process restarts & RAM clears)
        prior_audit = (
            await session.execute(
                select(AuditEvent)
                .where(
                    AuditEvent.founder_id == founder_id,
                    AuditEvent.event_type == REVIEW_SAVE_AUDIT_EVENT,
                    AuditEvent.operation_id == payload.operation_id,
                )
                .order_by(AuditEvent.created_at.asc(), AuditEvent.id.asc())
                .limit(1)
            )
        ).scalar_one_or_none()

        if prior_audit is not None:
            prior_meta = prior_audit.payload_json or {}
            if prior_meta.get("save_digest") != op_digest:
                raise SahayakError(
                    code="OPERATION_CONFLICT",
                    message_en="This operation_id was already used for a different reviewed plan.",
                    message_te="ఈ ఆపరేషన్ ఐడీ వేరే ప్లాన్ కోసం ఇప్పటికే ఉపయోగించబడింది.",
                    message_hi="यह ऑपरेशन आईडी पहले ही किसी दूसरी योजना के लिए उपयोग हो चुकी है।",
                    status_code=status.HTTP_409_CONFLICT,
                )
            prev_vid = UUID(str(prior_audit.entity_id))
            prev_rev = int(prior_meta.get("venture_case_revision") or 1)
            existing_case = (
                await session.execute(
                    select(VentureCase).where(
                        VentureCase.founder_id == founder_id,
                        VentureCase.venture_id == prev_vid,
                    )
                )
            ).scalar_one_or_none()
            if existing_case is None:
                raise SahayakError(
                    code="OPERATION_CONFLICT",
                    message_en="Previously saved plan record is no longer available.",
                    message_te="ముందు సేవ్ చేసిన ప్లాన్ అందుబాటులో లేదు.",
                    message_hi="पहले सेव की गई योजना अब उपलब्ध नहीं है।",
                    status_code=status.HTTP_409_CONFLICT,
                )
            state.persisted_venture_id = prev_vid
            state.persisted_venture_revision = prev_rev
            return FounderPlannerReviewSaveResponse(
                saved=True,
                already_saved=True,
                venture_id=prev_vid,
                venture_case_revision=prev_rev,
                case_ref=state.current_case_ref(),
                downstream_handoff=build_downstream_handoff(
                    state,
                    venture_id=prev_vid,
                    venture_case_revision=prev_rev,
                ),
            )

        if target_venture_id is not None:
            row = (
                await session.execute(
                    select(VentureCase)
                    .where(
                        VentureCase.founder_id == founder_id,
                        VentureCase.venture_id == target_venture_id,
                    )
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if row is None:
                raise SahayakError(
                    code="VENTURE_CASE_NOT_FOUND",
                    message_en="Target venture case not found for this account.",
                    message_te="ఈ ఖాతాలో సంబంధిత వ్యాపార కేసు కనుగొనబడలేదు.",
                    message_hi="इस खाते में यह कारोबार केस नहीं मिला।",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            row.label = payload.plan_label
            row.entry_mode = state.entry_mode
            row.business_category = state.business_category
            row.work_place = work_place
            row.sell_place = sell_place
            row.channel = channel
            row.authored_text = authored_text
            merged = dict(row.confirmed_facts_json or {})
            merged.update(confirmed_facts)
            row.confirmed_facts_json = merged
            row.case_revision += 1
            row.updated_at = now
            saved_rev = row.case_revision
            venture_id = target_venture_id
            event_kind = "updated"
            changed_fields = sorted(confirmed_facts.keys())
            snap = _snapshot(row)
        else:
            venture_id = uuid4()
            case = VentureCase(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=venture_id,
                label=payload.plan_label,
                entry_mode=state.entry_mode,
                business_category=state.business_category,
                status="active",
                case_revision=1,
                work_place=work_place,
                sell_place=sell_place,
                channel=channel,
                authored_text=authored_text,
                confirmed_facts_json=confirmed_facts,
                withdrawn_dependencies_json=[],
                created_at=now,
                updated_at=now,
            )
            session.add(case)
            await session.flush()
            saved_rev = 1
            event_kind = "created"
            snap = _snapshot(case)
            changed_fields = sorted(snap.keys())

        session.add(
            VentureCaseRevision(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=venture_id,
                case_revision=saved_rev,
                event_kind=event_kind,
                changed_fields_json=changed_fields,
                snapshot_json=snap,
                created_at=now,
            )
        )
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type=REVIEW_SAVE_AUDIT_EVENT,
                entity_type="venture_cases",
                entity_id=str(venture_id),
                operation_id=payload.operation_id,
                payload_json={
                    "save_digest": op_digest,
                    "planner_case_id": state.case_id,
                    "planner_case_revision": state.revision,
                    "venture_case_revision": saved_rev,
                    "has_roadmap": state.establishment_roadmap is not None,
                },
            )
        )

    state.persisted_venture_id = venture_id
    state.persisted_venture_revision = saved_rev
    return FounderPlannerReviewSaveResponse(
        saved=True,
        already_saved=False,
        venture_id=venture_id,
        venture_case_revision=saved_rev,
        case_ref=state.current_case_ref(),
        downstream_handoff=build_downstream_handoff(
            state,
            venture_id=venture_id,
            venture_case_revision=saved_rev,
        ),
    )
