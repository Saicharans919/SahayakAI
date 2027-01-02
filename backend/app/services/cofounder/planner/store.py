"""Owner/session/epoch-bound planner store with atomic CAS and durable PostgreSQL save idempotency."""

from __future__ import annotations

import hashlib
import json
import re
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path
from threading import Lock
from typing import Any, get_args
from uuid import UUID, uuid4

from fastapi import status
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import (
    founder_rls_transaction,
    founder_venture_rls_transaction,
)
from app.core.exceptions import SahayakError
from app.core.ledger import lock_owner_ledger
from app.core.revocation_barrier import _barrier_unavailable_error, check_barrier_allows
from app.models.audit import AuditEvent
from app.models.founder import AuthSession, Consent, Founder
from app.models.venture_case import VentureCase, VentureCaseRevision
from app.schemas.decision_receipt import (
    DatedCashEventInputDTO,
    DecisionReceiptBuildRequest,
    DecisionReceiptV1,
    ScenarioEstimateRequest,
)
from app.schemas.founder_planner import (
    ROADMAP_PHASE_KEYS,
    CheckedCalculationSummary,
    ConfirmedDatedCashSchedule,
    DraftFactSuggestion,
    EstablishmentRoadmap,
    FactField,
    FounderManagementTransitionRequest,
    FounderManagementTransitionResponse,
    FounderPlannerResumeRequest,
    FounderPlannerReviewSaveRequest,
    FounderPlannerReviewSaveResponse,
    FounderPlannerSavedCaseListResponse,
    FounderPlannerSavedCaseSummary,
    FounderStatementRecord,
    ModelHypothesisRecord,
    PlannerCaseRef,
    PlannerCaseStatus,
    PlannerDownstreamHandoff,
    PlannerEntryMode,
    PlannerLocale,
    PlannerStage,
    PlannerTask,
    PlannerTaskInteraction,
    PlannerTurn,
    PlannerTurnTelemetry,
    RoadmapPhaseItem,
    SyntheticSessionTurnUsage,
    VerifiedEvidenceRecord,
    build_business_management_routes,
    is_valid_token,
)
from app.services.cofounder.planner.authority import (
    AUDIENCE_ATTESTED_PURPOSE,
    PLANNER_EGRESS_PURPOSE,
    PlannerAuthorityContext,
)
from app.services.finance.blueprint_cash import MAX_EXACT

MAX_PLANNER_SESSIONS = 512
MAX_HISTORY_TURNS = 12
REVIEW_SAVE_AUDIT_EVENT = "founder_planner_reviewed_save"
REVIEW_UPDATE_AUDIT_EVENT = "founder_planner_reviewed_update"
MANAGEMENT_TRANSITION_AUDIT_EVENT = "founder_planner_management_transition"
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
    financing_refused: bool = False
    financing_authority_revision: int | None = None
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
            financing_refused=self.financing_refused,
            financing_authority_revision=self.financing_authority_revision,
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
        self._saving: dict[tuple[UUID, str], object] = {}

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
                oldest = next((k for k in self._items if k not in self._saving), None)
                if oldest is None or oldest == key:
                    self._items.pop(key, None)
                    return False
                self._items.pop(oldest)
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
            if current is None or key in self._saving:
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
            if current is None or key in self._saving:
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

    def claim_review_save(self, state: PlannerCaseState) -> object | None:
        """Pin an exact current case until the owner transaction has resolved."""
        key = (state.owner_id, state.case_id)
        with self._lock:
            cur = self._items.get(key)
            if key in self._saving or not self._same_save_state(cur, state):
                return None
            claim = object()
            self._saving[key] = claim
            return claim

    @staticmethod
    def _same_save_state(cur: PlannerCaseState | None, expected: PlannerCaseState) -> bool:
        return (
            cur is not None
            and cur.session_id == expected.session_id
            and cur.permission_epoch == expected.permission_epoch
            and cur.status == "active"
            and cur.current_case_ref() == expected.current_case_ref()
            and cur.persisted_venture_id == expected.persisted_venture_id
        )

    def review_save_current(self, state: PlannerCaseState, claim: object) -> bool:
        key = (state.owner_id, state.case_id)
        with self._lock:
            return self._saving.get(key) is claim and self._same_save_state(
                self._items.get(key), state
            )

    def finish_review_save(
        self,
        state: PlannerCaseState,
        claim: object,
        result: FounderPlannerReviewSaveResponse | None,
    ) -> bool:
        key = (state.owner_id, state.case_id)
        with self._lock:
            if self._saving.get(key) is not claim:
                return False
            self._saving.pop(key)
            cur = self._items.get(key)
            if not self._same_save_state(cur, state):
                return False  # durable receipt is still authoritative; never restore a retired case
            if result is not None:
                assert cur is not None
                cur.persisted_venture_id = result.venture_id
                cur.persisted_venture_revision = result.venture_case_revision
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
            self._saving.clear()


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


def _save_hold(code: str = "PLANNER_SAVE_HELD") -> SahayakError:
    return SahayakError(
        code=code,
        message_en="This reviewed plan cannot be saved now. Check the current plan and My Business before trying again.",
        message_te="ఈ ప్లాన్‌ను ఇప్పుడు సేవ్ చేయలేం. మళ్లీ ప్రయత్నించే ముందు ఇప్పటి ప్లాన్‌, నా వ్యాపారం చూడండి.",
        message_hi="यह योजना अभी सेव नहीं हो सकती। फिर कोशिश करने से पहले मौजूदा योजना और मेरा कारोबार देखें।",
        status_code=status.HTTP_409_CONFLICT,
    )


def save_ready(state: PlannerCaseState) -> bool:
    """Only an active, explicitly selected, current full plan may create a draft."""
    turn, roadmap = state.latest_turn, state.establishment_roadmap
    chosen = [
        h
        for h in state.model_hypotheses
        if h.id == state.chosen_hypothesis_id and h.status == "selected"
    ]
    return bool(
        state.status == "active"
        and state.synthetic_session_id is None
        and state.as_of == trusted_ist_today().isoformat()
        and turn is not None
        and turn.case_ref == state.current_case_ref()
        and turn.interaction.kind == "task"
        and turn.interaction.task.status == "ready_to_review"
        and roadmap is not None
        and not roadmap.stale
        and roadmap.generated_at_revision == state.revision
        and len(chosen) == 1
        and roadmap.chosen_hypothesis_id == chosen[0].id
        and roadmap.chosen_model_title == chosen[0].title
        and tuple(p.phase_key for p in roadmap.phases) == ROADMAP_PHASE_KEYS
        and all(p.status != "stale" for p in roadmap.phases)
    )


def _save_request_digest(
    case_id: str, payload: FounderPlannerReviewSaveRequest, authority: PlannerAuthorityContext
) -> str:
    # Store only a digest, never raw session identifiers or founder wording in audit metadata.
    canonical = {
        "v": 2,
        "case_id": case_id,
        "request": payload.model_dump(mode="json"),
        "owner": str(authority.founder_id),
        "session": authority.session_id,
        "epoch": authority.permission_epoch,
        "auth_mode": authority.auth_mode,
    }
    return hashlib.sha256(
        json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def _check_save_barrier(authority: PlannerAuthorityContext) -> None:
    settings = get_settings()
    # A configured required barrier must be present, not silently treated as
    # an empty file if it disappears between authentication and final commit.
    if settings.revocation_barrier_required and (
        not settings.revocation_barrier_path or not Path(settings.revocation_barrier_path).is_file()
    ):
        raise _barrier_unavailable_error()
    allowed, _ = check_barrier_allows(authority.founder_id, epoch=authority.permission_epoch,
        session_token_hash=authority.session_token_hash, require_existing_file=settings.revocation_barrier_required)
    if not allowed:
        raise _save_hold("SESSION_REVOKED")


async def _lock_save_authority(
    session: AsyncSession, authority: PlannerAuthorityContext, csrf_hash: str
) -> AuthSession:
    """Recheck in the write transaction. Founder FK/row and cookie row locks
    serialize consent append, logout and epoch changes with the commit fence."""
    founder_id = authority.founder_id
    founder = (
        await session.execute(select(Founder).where(Founder.id == founder_id).with_for_update())
    ).scalar_one_or_none()
    if (
        founder is None
        or founder.erased_at is not None
        or founder.practice_mode_enabled
        or founder.permission_epoch != authority.permission_epoch
    ):
        raise _save_hold()
    if authority.auth_mode != "cookie" or not authority.session_token_hash or not csrf_hash:
        raise _save_hold()
    auth = (
        await session.execute(
            select(AuthSession)
            .where(
                AuthSession.founder_id == founder_id,
                AuthSession.session_token_hash == authority.session_token_hash,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if (
        auth is None
        or authority.session_id != f"cookie:{auth.id}"
        or auth.revoked_at is not None
        or auth.expires_at <= datetime.now(UTC)
        or auth.permission_epoch != authority.permission_epoch
        or auth.csrf_token_hash != csrf_hash
    ):
        raise _save_hold()
    for purpose in (AUDIENCE_ATTESTED_PURPOSE, PLANNER_EGRESS_PURPOSE):
        consent = (
            await session.execute(
                select(Consent.status)
                .where(
                    Consent.founder_id == founder_id,
                    Consent.purpose == purpose,
                )
                .order_by(Consent.created_at.desc(), Consent.id.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if consent != "granted":
            raise _save_hold()
    _check_save_barrier(authority)
    return auth


def _receipt(
    *,
    ref: PlannerCaseRef,
    venture_id: UUID,
    revision: int,
    locale: PlannerLocale,
    entry_mode: PlannerEntryMode,
    category: str,
    replay: bool,
) -> FounderPlannerReviewSaveResponse:
    # A saved draft is not a checked financing/operations instruction. No
    # model fact, cash schedule, order or permission is promoted downstream.
    return FounderPlannerReviewSaveResponse(
        saved=True,
        already_saved=replay,
        venture_id=venture_id,
        venture_case_revision=revision,
        case_ref=ref,
        downstream_handoff=PlannerDownstreamHandoff(
            venture_id=venture_id,
            venture_case_revision=revision,
            decision_receipt_request=DecisionReceiptBuildRequest(
                language_code=locale,
                entry_mode=entry_mode,
                business_category=category,
                case_revision=revision,
                as_of=date.fromisoformat(ref.as_of),
            ),
            policy_screen_category=category,
            committed_money_or_order=False,
            requires_separate_approval=True,
        ),
    )


def _explicitly_cleared_founder_fields(state: PlannerCaseState) -> set[str]:
    """Latest explicit founder withdrawal or unknown, never a model assertion."""
    latest = {
        statement.field: statement for statement in state.founder_statements
        if statement.provenance == "founder_confirmed_edit"
    }
    return {
        field_name for field_name, statement in latest.items()
        if statement.status == "withdrawn" or statement.is_unknown
    }


def _build_planner_resume_blob(state: PlannerCaseState) -> dict[str, Any]:
    """Bounded, non-sensitive resume context stored in VentureCaseRevision.snapshot_json."""
    cur_map = state.current_statement_map()
    confirmed_statements = [
        {
            "field": s.field,
            "value": s.value[:240],
            "is_unknown": s.is_unknown,
            "paise_value": s.paise_value,
        }
        for s in cur_map.values()
        if s.provenance == "founder_confirmed_edit" and s.field != "financing_requested"
    ][:30]
    withdrawn_fields = [
        {"field": s.field, "value": s.value[:200]}
        for s in state.founder_statements
        if s.status == "withdrawn"
    ][-15:]
    selected_hyp = next(
        (h for h in state.model_hypotheses if h.id == state.chosen_hypothesis_id),
        None,
    )
    from app.services.cofounder.planner.financing_authority import effective_financing_authority

    fin_req, fin_ref = effective_financing_authority(state)
    return {
        "version": 1,
        "locale": state.locale,
        "stage": state.stage,
        "entry_mode": state.entry_mode,
        "business_category": state.business_category,
        "suggested_entry_mode": state.suggested_entry_mode,
        "suggested_category": state.suggested_category,
        "financing_requested": fin_req,
        "financing_refused": fin_ref,
        "latest_reply": (state.latest_turn.reply[:500] if state.latest_turn is not None else ""),
        "latest_unknowns": (
            list(state.latest_turn.unknowns[:8]) if state.latest_turn is not None else []
        ),
        "selected_hypothesis": (
            {
                "id": selected_hyp.id,
                "title": selected_hyp.title[:100],
                "business_model_type": selected_hyp.business_model_type[:80],
                "reason": selected_hyp.reason[:280],
                "target_customers": selected_hyp.target_customers[:180],
                "unknowns": list(selected_hyp.unknowns[:8]),
            }
            if selected_hyp is not None
            else None
        ),
        "asked_questions": [
            {
                "id": str(q.get("id") or "")[:96],
                "text": str(q.get("text") or "")[:240],
                "target_field": str(q.get("target_field") or "")[:40],
            }
            for q in state.asked_questions[-12:]
        ],
        "conversation_summary": [
            {"role": str(item.get("role") or "founder"), "text": str(item.get("text") or "")[:400]}
            for item in state.conversation_history[-12:]
        ],
        "confirmed_statements": confirmed_statements,
        "withdrawn_fields": withdrawn_fields,
        "cleared_fields": sorted(_explicitly_cleared_founder_fields(state)),
        "confirmed_dated_cash_schedule": (
            state.confirmed_dated_cash_schedule.model_dump(mode="json")
            if state.confirmed_dated_cash_schedule is not None
            else None
        ),
    }


def _build_planner_review_blob(state: PlannerCaseState, ref: PlannerCaseRef) -> dict[str, Any]:
    assert state.establishment_roadmap is not None
    blob: dict[str, Any] = {
        "case_ref": ref.model_dump(mode="json"),
        "status": "provisional",
        "chosen_hypothesis_id": state.chosen_hypothesis_id,
        "chosen_model_title": state.establishment_roadmap.chosen_model_title,
        "roadmap_phase_count": len(state.establishment_roadmap.phases),
        "phases": [
            {
                "phase_key": phase.phase_key,
                "title": phase.title,
                "guidance": phase.guidance,
                "unknowns": phase.unknowns,
                "status": "ready_to_review" if phase.status == "reviewed" else phase.status,
            }
            for phase in state.establishment_roadmap.phases
        ],
    }
    if state.latest_turn is not None and state.latest_turn.interaction.kind == "task":
        task = state.latest_turn.interaction.task
        blob["next_task"] = {
            "id": task.id,
            "title": task.title,
            "reason": task.reason,
            "unknowns": task.unknowns,
            "status": "ready_to_review",
        }
    return blob


_PERSISTED_VENTURE_FACT_FIELDS = (
    "skills", "experience", "education", "resources_equipment", "help_available",
    "available_time", "potential_customers", "buyer_observations", "business_idea", "premises",
)


def _confirmed_facts_for_venture(state: PlannerCaseState) -> tuple[dict[str, FounderStatementRecord], dict[str, str]]:
    cur = {
        k: v
        for k, v in state.current_statement_map().items()
        if v.provenance == "founder_confirmed_edit" and not v.is_unknown
    }
    facts = {
        k: cur[k].value[:240]
        for k in _PERSISTED_VENTURE_FACT_FIELDS
        if k in cur
    }
    return cur, facts


async def persist_reviewed_plan_to_db(
    *,
    state: PlannerCaseState | None,
    case_id: str,
    payload: FounderPlannerReviewSaveRequest,
    authority: PlannerAuthorityContext,
    csrf_hash: str,
    is_current: Callable[[], bool],
) -> FounderPlannerReviewSaveResponse:
    """Persist a new reviewed draft (rev 1) or update an explicitly resumed venture (rev 2+).

    Uses `REVIEW_SAVE_AUDIT_EVENT` strictly for rev 1 so `GET /v1/venture-cases/{id}/reviewed-plan`
    always retains `len(audits) == 1`. Uses `REVIEW_UPDATE_AUDIT_EVENT` for rev 2+ updates.
    NEVER creates any financial records.
    """
    if (
        payload.founder_confirmed is not True
        or payload.expected_as_of != trusted_ist_today().isoformat()
    ):
        raise _save_hold()
    founder_id = authority.founder_id
    is_update_save = payload.link_existing_venture_id is not None
    digest = _save_request_digest(case_id, payload, authority)
    ref = PlannerCaseRef(
        case_id=case_id,
        revision=payload.expected_revision,
        snapshot_id=payload.expected_snapshot_id,
        as_of=payload.expected_as_of,
    )
    async with founder_rls_transaction(founder_id) as session:
        await lock_owner_ledger(session, founder_id)
        auth = await _lock_save_authority(session, authority, csrf_hash)
        rows = (
            (
                await session.execute(
                    select(AuditEvent)
                    .where(
                        AuditEvent.founder_id == founder_id,
                        AuditEvent.event_type.in_(
                            (REVIEW_SAVE_AUDIT_EVENT, REVIEW_UPDATE_AUDIT_EVENT)
                        ),
                        AuditEvent.operation_id == payload.operation_id,
                    )
                    .limit(2)
                )
            )
            .scalars()
            .all()
        )
        if rows:
            meta = rows[0].payload_json or {}
            if len(rows) != 1 or meta.get("version") != 2 or meta.get("save_digest") != digest:
                raise _save_hold("OPERATION_CONFLICT")
            try:
                venture_id = UUID(str(rows[0].entity_id))
                revision = int(meta["venture_case_revision"])
                if meta["planner_ref"] != ref.model_dump(mode="json"):
                    raise ValueError("different ref")
                if is_update_save and (
                    venture_id != payload.link_existing_venture_id or revision < 2
                ):
                    raise ValueError("update replay mismatch")
                if not is_update_save and revision != 1:
                    raise ValueError("initial replay mismatch")
                existing = (
                    await session.execute(
                        select(VentureCase).where(
                            VentureCase.founder_id == founder_id,
                            VentureCase.venture_id == venture_id,
                        )
                    )
                ).scalar_one_or_none()
                if existing is None or existing.case_revision < revision:
                    raise ValueError("missing saved revision")
                expected_kind = "planner_reviewed_update" if is_update_save else "created"
                witness = (
                    await session.execute(
                        select(VentureCaseRevision).where(
                            VentureCaseRevision.founder_id == founder_id,
                            VentureCaseRevision.venture_id == venture_id,
                            VentureCaseRevision.case_revision == revision,
                            VentureCaseRevision.event_kind == expected_kind,
                        )
                    )
                ).scalar_one_or_none()
                if (
                    witness is None
                    or (witness.snapshot_json or {}).get("planner_review", {}).get("case_ref")
                    != ref.model_dump(mode="json")
                    or trusted_ist_today().isoformat() != ref.as_of
                    or (auth is not None and auth.expires_at <= datetime.now(UTC))
                ):
                    raise ValueError("missing current receipt witness")
                _check_save_barrier(authority)
                return _receipt(
                    ref=ref,
                    venture_id=venture_id,
                    revision=revision,
                    locale=meta["locale"],
                    entry_mode=meta["entry_mode"],
                    category=meta["category"],
                    replay=True,
                )
            except (KeyError, ValueError, TypeError):
                raise _save_hold("OPERATION_CONFLICT") from None

        if not is_update_save:
            duplicate = (
                await session.execute(
                    select(AuditEvent.id)
                    .where(
                        AuditEvent.founder_id == founder_id,
                        AuditEvent.event_type == REVIEW_SAVE_AUDIT_EVENT,
                        AuditEvent.payload_json["planner_case_id"].astext == case_id,
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            if duplicate is not None:
                raise _save_hold("OPERATION_CONFLICT")
            if (
                state is None
                or state.owner_id != founder_id
                or state.session_id != authority.session_id
                or state.permission_epoch != authority.permission_epoch
                or state.current_case_ref() != ref
                or state.persisted_venture_id is not None
                or not is_current()
                or not save_ready(state)
            ):
                raise _save_hold()
            cur, facts = _confirmed_facts_for_venture(state)
            now = datetime.now(UTC)
            venture_id = uuid4()
            row = VentureCase(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=venture_id,
                label=payload.plan_label,
                entry_mode=state.entry_mode,
                business_category=state.business_category,
                status="active",
                case_revision=1,
                work_place=cur["work_place"].value[:120] if "work_place" in cur else None,
                sell_place=cur["sell_place"].value[:120] if "sell_place" in cur else None,
                channel=cur["channel"].value[:80] if "channel" in cur else None,
                authored_text=cur["business_idea"].value[:2000] if "business_idea" in cur else None,
                confirmed_facts_json=facts,
                withdrawn_dependencies_json=[],
                created_at=now,
                updated_at=now,
            )
            session.add(row)
            await session.flush()
            snapshot = _snapshot(row)
            snapshot["planner_review"] = _build_planner_review_blob(state, ref)
            snapshot["planner_resume"] = _build_planner_resume_blob(state)
            session.add(
                VentureCaseRevision(
                    id=uuid4(),
                    founder_id=founder_id,
                    venture_id=venture_id,
                    case_revision=1,
                    event_kind="created",
                    changed_fields_json=sorted(snapshot.keys()),
                    snapshot_json=snapshot,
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
                        "version": 2,
                        "save_digest": digest,
                        "planner_case_id": case_id,
                        "planner_ref": ref.model_dump(mode="json"),
                        "venture_case_revision": 1,
                        "locale": state.locale,
                        "entry_mode": state.entry_mode,
                        "category": state.business_category,
                    },
                )
            )
            await session.flush()
            if (
                not is_current()
                or not save_ready(state)
                or (auth is not None and auth.expires_at <= datetime.now(UTC))
            ):
                raise _save_hold()
            _check_save_barrier(authority)
            return _receipt(
                ref=ref,
                venture_id=venture_id,
                revision=1,
                locale=state.locale,
                entry_mode=state.entry_mode,
                category=state.business_category,
                replay=False,
            )

        # Revision 2+ update save strictly for an explicitly resumed owned venture
        target_venture_id = payload.link_existing_venture_id
        assert target_venture_id is not None
        if (
            state is None
            or state.owner_id != founder_id
            or state.session_id != authority.session_id
            or state.permission_epoch != authority.permission_epoch
            or state.current_case_ref() != ref
            or state.persisted_venture_id != target_venture_id
            or not is_current()
            or not save_ready(state)
        ):
            raise _save_hold()

        dup_update = (
            await session.execute(
                select(AuditEvent.id)
                .where(
                    AuditEvent.founder_id == founder_id,
                    AuditEvent.event_type == REVIEW_UPDATE_AUDIT_EVENT,
                    AuditEvent.payload_json["planner_case_id"].astext == case_id,
                    AuditEvent.payload_json["planner_ref"]["revision"].as_integer()
                    == ref.revision,
                )
                .limit(1)
            )
        ).scalar_one_or_none()
        if dup_update is not None:
            raise _save_hold("OPERATION_CONFLICT")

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
        if row is None or row.status == "revoked":
            raise _save_hold("VENTURE_CASE_NOT_FOUND" if row is None else "VENTURE_CASE_REVOKED")

        expected_v_rev = (
            payload.expected_venture_case_revision
            if payload.expected_venture_case_revision is not None
            else state.persisted_venture_revision
        )
        if (
            expected_v_rev is None or state.persisted_venture_revision != expected_v_rev
            or row.case_revision != expected_v_rev
        ):
            raise SahayakError(
                code="CASE_REVISION_CONFLICT",
                message_en=f"Stale venture revision. Current revision is {row.case_revision}.",
                message_te=f"పాత వ్యాపార వెర్షన్. ప్రస్తుత వెర్షన్ {row.case_revision}.",
                message_hi=f"पुराना कारोबार संस्करण। वर्तमान संस्करण {row.case_revision} है।",
                status_code=status.HTTP_409_CONFLICT,
                details={"current_case_revision": row.case_revision},
            )

        cur, facts = _confirmed_facts_for_venture(state)
        now = datetime.now(UTC)
        merged_facts = dict(row.confirmed_facts_json or {})
        cleared_fields = _explicitly_cleared_founder_fields(state)
        for field_name in cleared_fields:
            if field_name in _PERSISTED_VENTURE_FACT_FIELDS:
                merged_facts.pop(field_name, None)
        merged_facts.update(facts)
        row.label = payload.plan_label
        row.entry_mode = state.entry_mode
        row.business_category = state.business_category
        if "work_place" in cleared_fields:
            row.work_place = None
        elif "work_place" in cur:
            row.work_place = cur["work_place"].value[:120]
        if "sell_place" in cleared_fields:
            row.sell_place = None
        elif "sell_place" in cur:
            row.sell_place = cur["sell_place"].value[:120]
        if "channel" in cleared_fields:
            row.channel = None
        elif "channel" in cur:
            row.channel = cur["channel"].value[:80]
        if "business_idea" in cleared_fields:
            row.authored_text = None
        elif "business_idea" in cur:
            row.authored_text = cur["business_idea"].value[:2000]
        row.confirmed_facts_json = merged_facts
        row.case_revision += 1
        row.updated_at = now
        await session.flush()

        snapshot = _snapshot(row)
        snapshot["planner_review"] = _build_planner_review_blob(state, ref)
        snapshot["planner_resume"] = _build_planner_resume_blob(state)
        session.add(
            VentureCaseRevision(
                id=uuid4(),
                founder_id=founder_id,
                venture_id=target_venture_id,
                case_revision=row.case_revision,
                event_kind="planner_reviewed_update",
                changed_fields_json=sorted(snapshot.keys()),
                snapshot_json=snapshot,
                created_at=now,
            )
        )
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type=REVIEW_UPDATE_AUDIT_EVENT,
                entity_type="venture_cases",
                entity_id=str(target_venture_id),
                operation_id=payload.operation_id,
                payload_json={
                    "version": 2,
                    "save_digest": digest,
                    "planner_case_id": case_id,
                    "planner_ref": ref.model_dump(mode="json"),
                    "venture_case_revision": row.case_revision,
                    "locale": state.locale,
                    "entry_mode": state.entry_mode,
                    "category": state.business_category,
                },
            )
        )
        await session.flush()
        if (
            not is_current()
            or not save_ready(state)
            or (auth is not None and auth.expires_at <= datetime.now(UTC))
        ):
            raise _save_hold()
        _check_save_barrier(authority)
        return _receipt(
            ref=ref,
            venture_id=target_venture_id,
            revision=row.case_revision,
            locale=state.locale,
            entry_mode=state.entry_mode,
            category=state.business_category,
            replay=False,
        )


async def _load_latest_planner_revision(
    session: AsyncSession, founder_id: UUID, venture_id: UUID
) -> tuple[VentureCaseRevision, dict[str, Any], dict[str, Any] | None, AuditEvent | None] | None:
    revs = (
        await session.execute(
            select(VentureCaseRevision)
            .where(
                VentureCaseRevision.founder_id == founder_id,
                VentureCaseRevision.venture_id == venture_id,
                VentureCaseRevision.event_kind.in_(("created", "planner_reviewed_update")),
            )
            .order_by(VentureCaseRevision.case_revision.desc())
        )
    ).scalars().all()
    chosen_rev: VentureCaseRevision | None = None
    review_blob: dict[str, Any] | None = None
    resume_blob: dict[str, Any] | None = None
    for rev in revs:
        snap = rev.snapshot_json
        if isinstance(snap, dict) and isinstance(snap.get("planner_review"), dict):
            chosen_rev = rev
            review_blob = snap["planner_review"]
            raw_resume = snap.get("planner_resume")
            resume_blob = raw_resume if isinstance(raw_resume, dict) else None
            break
    if chosen_rev is None or review_blob is None:
        return None
    audit = (
        await session.execute(
            select(AuditEvent)
            .where(
                AuditEvent.founder_id == founder_id,
                AuditEvent.event_type.in_((REVIEW_SAVE_AUDIT_EVENT, REVIEW_UPDATE_AUDIT_EVENT)),
                AuditEvent.entity_type == "venture_cases",
                AuditEvent.entity_id == str(venture_id),
                AuditEvent.payload_json["venture_case_revision"].as_integer()
                == chosen_rev.case_revision,
            )
            .order_by(AuditEvent.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    return chosen_rev, review_blob, resume_blob, audit


def _safe_locale(value: Any) -> PlannerLocale:
    return value if value in ("en", "te", "hi") else "en"


def _resume_loc(locale: PlannerLocale, te: str, hi: str, en: str) -> str:
    return te if locale == "te" else (hi if locale == "hi" else en)


async def list_saved_planner_cases_from_db(
    *, authority: PlannerAuthorityContext
) -> FounderPlannerSavedCaseListResponse:
    """List saved planner-backed venture cases for the authenticated founder under RLS."""
    founder_id = authority.founder_id
    today = trusted_ist_today().isoformat()
    summaries: list[FounderPlannerSavedCaseSummary] = []
    async with founder_rls_transaction(founder_id) as session:
        founder = (
            await session.execute(select(Founder).where(Founder.id == founder_id))
        ).scalar_one_or_none()
        if founder is None or founder.erased_at is not None or founder.practice_mode_enabled:
            raise _save_hold("PLANNER_ACCESS_DENIED")
        rows = (
            await session.execute(
                select(VentureCase)
                .where(VentureCase.founder_id == founder_id)
                .order_by(VentureCase.updated_at.desc())
            )
        ).scalars().all()
        for row in rows:
            loaded = await _load_latest_planner_revision(session, founder_id, row.venture_id)
            if loaded is None:
                continue
            saved_rev_row, review_blob, resume_blob, audit = loaded
            raw_ref = review_blob.get("case_ref")
            if not isinstance(raw_ref, dict):
                continue
            try:
                planner_ref = PlannerCaseRef.model_validate(raw_ref)
            except Exception:
                continue
            locale = _safe_locale(
                (audit.payload_json or {}).get("locale")
                if audit is not None
                else (resume_blob.get("locale") if resume_blob else "en")
            )
            transition = (
                await session.execute(
                    select(AuditEvent)
                    .where(
                        AuditEvent.founder_id == founder_id,
                        AuditEvent.event_type == MANAGEMENT_TRANSITION_AUDIT_EVENT,
                        AuditEvent.entity_type == "venture_cases",
                        AuditEvent.entity_id == str(row.venture_id),
                    )
                    .order_by(AuditEvent.created_at.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            next_task_raw = review_blob.get("next_task")
            next_task_title = (
                str(next_task_raw.get("title") or "")[:120] or None
                if isinstance(next_task_raw, dict)
                else None
            )
            plan_stale = (
                row.case_revision != saved_rev_row.case_revision
                or row.status != "active"
                or planner_ref.as_of != today
            )
            summaries.append(
                FounderPlannerSavedCaseSummary(
                    venture_id=row.venture_id,
                    label=row.label,
                    status=row.status,  # type: ignore[arg-type]
                    entry_mode=row.entry_mode,  # type: ignore[arg-type]
                    business_category=row.business_category,
                    venture_case_revision=row.case_revision,
                    saved_plan_revision=saved_rev_row.case_revision,
                    planner_case_ref=planner_ref,
                    locale=locale,
                    chosen_model_title=str(review_blob.get("chosen_model_title") or row.label)[
                        :100
                    ],
                    next_task_title=next_task_title,
                    work_place=row.work_place,
                    sell_place=row.sell_place,
                    channel=row.channel,
                    plan_stale=plan_stale,
                    management_transitioned=transition is not None,
                    management_transitioned_at=(
                        transition.created_at if transition is not None else None
                    ),
                    created_at=row.created_at,
                    updated_at=row.updated_at,
                )
            )
    return FounderPlannerSavedCaseListResponse(cases=summaries)


async def resume_planner_case_state_from_db(
    *,
    venture_id: UUID,
    payload: FounderPlannerResumeRequest,
    authority: PlannerAuthorityContext,
    store: PlannerSessionStore = planner_session_store,
) -> tuple[PlannerCaseState, int, bool]:
    """Rehydrate a session-bound PlannerCaseState from PostgreSQL without creating financial records."""
    founder_id = authority.founder_id
    eval_date = trusted_ist_today()
    today = eval_date.isoformat()

    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        founder = (
            await session.execute(select(Founder).where(Founder.id == founder_id))
        ).scalar_one_or_none()
        if founder is None or founder.erased_at is not None or founder.practice_mode_enabled:
            raise _save_hold("PLANNER_ACCESS_DENIED")
        row = (
            await session.execute(
                select(VentureCase).where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise SahayakError(
                code="VENTURE_CASE_NOT_FOUND",
                message_en="Saved venture case not found.",
                message_te="సేవ్ చేసిన వ్యాపార కేసు కనుగొనబడలేదు.",
                message_hi="सेव किया गया कारोबार केस नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if row.status == "revoked":
            raise SahayakError(
                code="VENTURE_CASE_REVOKED",
                message_en="This venture case is revoked and cannot be resumed.",
                message_te="ఈ వ్యాపార కేసు రద్దు చేయబడింది; తిరిగి ప్రారంభించలేము.",
                message_hi="यह कारोबार केस रद्द हो चुका है; इसे फिर से शुरू नहीं किया जा सकता।",
                status_code=status.HTTP_409_CONFLICT,
            )
        if (
            payload.expected_venture_case_revision is not None
            and row.case_revision != payload.expected_venture_case_revision
        ):
            raise SahayakError(
                code="CASE_REVISION_CONFLICT",
                message_en=f"Stale venture revision. Current revision is {row.case_revision}.",
                message_te=f"పాత వ్యాపార వెర్షన్. ప్రస్తుత వెర్షన్ {row.case_revision}.",
                message_hi=f"पुराना कारोबार संस्करण। वर्तमान संस्करण {row.case_revision} है।",
                status_code=status.HTTP_409_CONFLICT,
                details={"current_case_revision": row.case_revision},
            )
        loaded = await _load_latest_planner_revision(session, founder_id, venture_id)
        if loaded is None:
            raise SahayakError(
                code="PLANNER_CASE_NOT_FOUND",
                message_en="No saved founder planner snapshot exists for this venture.",
                message_te="ఈ వ్యాపారానికి సేవ్ చేసిన ప్లానర్ స్నాప్‌షాట్ లేదు.",
                message_hi="इस कारोबार के लिए कोई सेव किया गया प्लानर स्नैपशॉट नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        saved_rev_row, review_blob, resume_blob, audit = loaded
        raw_ref = review_blob.get("case_ref")
        if not isinstance(raw_ref, dict):
            raise _save_hold("PLANNER_RESUME_INVALID")
        planner_ref = PlannerCaseRef.model_validate(raw_ref)
        saved_locale = _safe_locale(
            (audit.payload_json or {}).get("locale")
            if audit is not None
            else (resume_blob.get("locale") if resume_blob else "en")
        )
        effective_locale = payload.locale or saved_locale
        plan_stale = (
            row.case_revision != saved_rev_row.case_revision
            or row.status != "active"
            or planner_ref.as_of != today
        )
        # Only an exact active, same-date saved revision may restore its
        # private planner context. Ordinary edits or withdrawal can invalidate
        # blob-only cash, old messages, selected-model assumptions and grants.
        # The current venture row remains authoritative for lawful saved facts.
        resume_context = (resume_blob or {}) if not plan_stale else {}
        scope_changed = any(
            not isinstance(w, dict)
            or type(w.get("at_revision")) is not int
            or w["at_revision"] > saved_rev_row.case_revision
            for w in (row.withdrawn_dependencies_json or [])
        )
        from app.services.cofounder.planner.validator import (
            contains_disallowed_private_data,
            sanitize_planner_text,
        )

        def safe_saved_text(value: Any, limit: int = 240) -> str:
            if not isinstance(value, str) or contains_disallowed_private_data(value):
                return ""
            return sanitize_planner_text(value, limit)

        safe_label = safe_saved_text(row.label, 100) or _resume_loc(
            effective_locale, "సేవ్ చేసిన వ్యాపారం", "सेव किया कारोबार", "Saved business"
        )
        new_case_id = f"plan-resumed-{uuid4().hex[:12]}"
        new_rev = max(planner_ref.revision + 1, 2)
        new_snap = f"snap-{new_rev}-{uuid4().hex[:12]}"
        new_turn_id = f"turn-{uuid4().hex[:16]}"
        from app.services.cofounder.planner.financing_authority import set_financing_authority
        from app.services.cofounder.planner.grounding import build_grounding_packet

        state = PlannerCaseState(
            owner_id=founder_id,
            session_id=authority.session_id,
            permission_epoch=authority.permission_epoch,
            case_id=new_case_id,
            as_of=today,
            entry_mode=row.entry_mode,  # type: ignore[arg-type]
            business_category=row.business_category,
            locale=effective_locale,
            stage=str(resume_context.get("stage") or "establish"),  # type: ignore[arg-type]
            status="active" if row.status == "active" else "paused",
            revision=new_rev,
            current_snapshot_id=new_snap,
            suggested_entry_mode=resume_context.get("suggested_entry_mode"),
            suggested_category=resume_context.get("suggested_category"),
            synthetic_approved=False,
            synthetic_session_id=None,
            persisted_venture_id=venture_id,
            persisted_venture_revision=row.case_revision,
        )
        # A refusal remains a conservative safety boundary. An obsolete
        # affirmative financing request can never authorize a new turn.
        fin_req = resume_context.get("financing_requested") is True
        fin_ref = (resume_blob or {}).get("financing_refused") is True
        set_financing_authority(
            state,
            revision=new_rev,
            requested=fin_req and not fin_ref,
            refused=fin_ref,
        )

        # Restore confirmed statements from VentureCase columns + planner_resume blob
        # Columns win even when cleared: do not resurrect their old duplicate
        # fact from confirmed_facts_json or a historical resume blob.
        restored_fields: set[str] = {"work_place", "sell_place", "channel", "business_idea"}
        saved_known_fields = {
            item.get("field") for item in resume_context.get("confirmed_statements", [])
            if isinstance(item, dict) and isinstance(item.get("field"), str) and not item.get("is_unknown")
        }
        # Older exact snapshots lacked tombstones: reconstruct conservatively
        # from explicit withdrawals/unknowns unless explicitly reconfirmed.
        cleared_fields = {
            item.get("field") for item in resume_context.get("withdrawn_fields", [])
            if isinstance(item, dict) and isinstance(item.get("field"), str)
            and item.get("field") not in saved_known_fields
        } | {
            item.get("field") for item in resume_context.get("confirmed_statements", [])
            if isinstance(item, dict) and isinstance(item.get("field"), str) and item.get("is_unknown")
        } | {
            field_name for field_name in resume_context.get("cleared_fields", [])
            if isinstance(field_name, str) and field_name in get_args(FactField)
        }
        # Historical withdrawals precede current authoritative facts: a later
        # explicit reconfirmation remains the latest founder decision.
        for w_raw in resume_context.get("withdrawn_fields", []):
            if not isinstance(w_raw, dict):
                continue
            f_name = str(w_raw.get("field") or "")
            val = safe_saved_text(w_raw.get("value"), 200) or "Withdrawn by founder"
            if f_name in get_args(FactField):
                state.founder_statements.append(
                    FounderStatementRecord(
                        fact_id=f"fact-{uuid4().hex[:10]}",
                        field=f_name,  # type: ignore[arg-type]
                        value=val[:200],
                        status="withdrawn",
                        provenance="founder_confirmed_edit",
                        is_unknown=True,
                        reported_at_revision=new_rev,
                    )
                )

        for field_name, val in (
            ("work_place", row.work_place),
            ("sell_place", row.sell_place),
            ("channel", row.channel),
            ("business_idea", row.authored_text),
        ):
            clean = safe_saved_text(val) if not scope_changed and field_name not in cleared_fields else ""
            if clean:
                state.founder_statements.append(
                    FounderStatementRecord(
                        fact_id=f"fact-{uuid4().hex[:10]}",
                        field=field_name,  # type: ignore[arg-type]
                        value=clean,
                        status="current",
                        provenance="founder_confirmed_edit",
                        is_unknown=False,
                        reported_at_revision=new_rev,
                    )
                )
                restored_fields.add(field_name)
        for k, v in (row.confirmed_facts_json or {}).items():
            if scope_changed or k in cleared_fields or k in restored_fields or k not in _PERSISTED_VENTURE_FACT_FIELDS:
                continue
            if isinstance(v, list) and all(isinstance(x, str) for x in v):
                v = ", ".join(v)
            txt = safe_saved_text(v)
            if txt:
                state.founder_statements.append(
                    FounderStatementRecord(
                        fact_id=f"fact-{uuid4().hex[:10]}",
                        field=k,  # type: ignore[arg-type]
                        value=txt[:240],
                        status="current",
                        provenance="founder_confirmed_edit",
                        is_unknown=False,
                        reported_at_revision=new_rev,
                    )
                )
                restored_fields.add(k)
        for stmt_raw in resume_context.get("confirmed_statements", []):
            if not isinstance(stmt_raw, dict):
                continue
            f_name = str(stmt_raw.get("field") or "")
            if (
                f_name not in get_args(FactField) or f_name == "financing_requested"
                or (
                    f_name in restored_fields
                    and not (
                        f_name in cleared_fields and stmt_raw.get("is_unknown")
                        and f_name not in state.current_statement_map()
                    )
                )
                or (f_name in cleared_fields and not stmt_raw.get("is_unknown"))
            ):
                continue
            val = safe_saved_text(stmt_raw.get("value"))
            if not val:
                continue
            raw_paise = stmt_raw.get("paise_value")
            state.founder_statements.append(
                FounderStatementRecord(
                    fact_id=f"fact-{uuid4().hex[:10]}",
                    field=f_name,  # type: ignore[arg-type]
                    value=val[:240],
                    status="current",
                    provenance="founder_confirmed_edit",
                    is_unknown=bool(stmt_raw.get("is_unknown", False)),
                    reported_at_revision=new_rev,
                    paise_value=raw_paise if (
                        not stmt_raw.get("is_unknown", False)
                        and type(raw_paise) is int and 0 <= raw_paise <= MAX_EXACT
                    ) else None,
                )
            )
            restored_fields.add(f_name)

        if resume_context:
            # Only same active revision and same civil date can restore the
            # explicitly reviewed cash schedule. Preserve original confirmation
            # provenance; never re-date it or treat expected receipts as cash.
            raw_schedule = resume_context.get("confirmed_dated_cash_schedule")
            if raw_schedule is not None and not scope_changed and not (
                {"available_capital", "dated_cash_event"} & cleared_fields
            ):
                try:
                    schedule = ConfirmedDatedCashSchedule.model_validate(raw_schedule, strict=True)
                except ValidationError:
                    schedule = None
                if (
                    schedule is not None and schedule.confirmed_as_of == today
                    and schedule.confirmed_at_case_revision <= planner_ref.revision
                    and all(
                        not contains_disallowed_private_data(event.label) for event in schedule.events
                    )
                ):
                    state.confirmed_dated_cash_schedule = schedule
                    state.dated_cash_schedule_revision_counter = schedule.schedule_revision
            for q in resume_context.get("asked_questions", []):
                if isinstance(q, dict) and q.get("id") and q.get("text"):
                    state.asked_questions.append(
                        {
                            "id": str(q["id"])[:96],
                            "text": str(q["text"])[:240],
                            "target_field": str(q.get("target_field") or "")[:40],
                        }
                    )
            for h_turn in resume_context.get("conversation_summary", []):
                if isinstance(h_turn, dict) and h_turn.get("text"):
                    state.append_history(
                        str(h_turn.get("role") or "founder"),
                        str(h_turn["text"])[:400],
                    )

        chosen_id = str(review_blob.get("chosen_hypothesis_id") or f"opt-resumed-{uuid4().hex[:8]}")
        chosen_title = safe_label if plan_stale else (
            safe_saved_text(review_blob.get("chosen_model_title"), 100) or safe_label
        )
        sel_raw = resume_context.get("selected_hypothesis")
        state.chosen_hypothesis_id = chosen_id
        state.model_hypotheses.append(
            ModelHypothesisRecord(
                id=chosen_id,
                title=chosen_title,
                business_model_type=str(
                    (sel_raw or {}).get("business_model_type") or row.business_category
                )[:80],
                reason=str(
                    (sel_raw or {}).get("reason")
                    or _resume_loc(
                        effective_locale,
                        "మీరు సేవ్ చేసిన వ్యాపార ఎంపిక.",
                        "आपका सेव किया गया कारोबार विकल्प।",
                        "Your saved business model selection.",
                    )
                )[:280],
                target_customers=str(
                    (sel_raw or {}).get("target_customers") or "Local buyers (unverified)"
                )[:180],
                evidence_refs=[],
                unknowns=list((sel_raw or {}).get("unknowns") or [])[:8],
                status="selected",
                proposed_at_revision=new_rev,
            )
        )

        raw_phases = review_blob.get("phases")
        phases: list[RoadmapPhaseItem] = []
        if isinstance(raw_phases, list) and len(raw_phases) == len(ROADMAP_PHASE_KEYS):
            for p_raw in raw_phases:
                if not isinstance(p_raw, dict):
                    continue
                p_status = str(p_raw.get("status") or "ready_to_review")
                if plan_stale:
                    p_status = "stale"
                elif p_status not in ("pending", "ready_to_review", "blocked", "reviewed", "stale"):
                    p_status = "ready_to_review"
                phases.append(
                    RoadmapPhaseItem(
                        phase_key=p_raw["phase_key"],
                        title=(_resume_loc(
                            effective_locale, "దశ మళ్లీ తనిఖీ", "चरण फिर जाँचें", "Re-check this phase"
                        ) if plan_stale else str(p_raw.get("title") or p_raw["phase_key"])[:120]),
                        guidance=(_resume_loc(
                            effective_locale,
                            "ఈ పాత సూచనను ఉపయోగించే ముందు ప్రస్తుత వివరాలు నిర్ధారించండి.",
                            "पुरानी सलाह उपयोग करने से पहले मौजूदा जानकारी की पुष्टि करें।",
                            "Confirm the current details before relying on this previous phase.",
                        ) if plan_stale else str(p_raw.get("guidance") or "")[:400]),
                        basis="model_hypothesis",
                        status=p_status,  # type: ignore[arg-type]
                        evidence_refs=[],
                        unknowns=[] if plan_stale else [str(u)[:220] for u in (p_raw.get("unknowns") or [])][:6],
                    )
                )
        if len(phases) == len(ROADMAP_PHASE_KEYS):
            state.establishment_roadmap = EstablishmentRoadmap(
                chosen_hypothesis_id=chosen_id,
                chosen_model_title=chosen_title,
                generated_at_revision=new_rev if not plan_stale else planner_ref.revision,
                stale=plan_stale,
                phases=phases,
            )

        grounding = build_grounding_packet(state, as_of=eval_date)
        state.verified_evidence = grounding.verified_evidence
        state.checked_calculations = grounding.checked_calculations
        state.decision_receipt = grounding.decision_receipt
        state.last_receipt_request = grounding.receipt_request
        state.last_scenario_request = grounding.scenario_request
        state.last_policy_facts = grounding.policy_facts
        state.catchment_warnings = grounding.catchment_warnings

        ev_list = grounding.evidence_catalog[:12]
        ev_refs = [e.id for e in ev_list[:2]]
        default_unknown = _resume_loc(
            effective_locale,
            "మార్కెట్ డిమాండ్, ధరలు మరియు స్థానిక నియమాలు ఇంకా తనిఖీ చేయలేదు.",
            "बाज़ार की माँग, भाव और स्थानीय नियम अभी जाँचे नहीं गए हैं।",
            "Local demand, prices, and applicable rules still need checking.",
        )
        saved_task_raw = review_blob.get("next_task")
        if not plan_stale and effective_locale == saved_locale and isinstance(saved_task_raw, dict):
            task_id = str(saved_task_raw.get("id") or f"resumed-task-{new_rev}")
            if not is_valid_token(task_id):
                task_id = f"resumed-task-{new_rev}"
            task_unknowns = [
                str(u)[:220] for u in (saved_task_raw.get("unknowns") or []) if str(u).strip()
            ][:8] or [default_unknown]
            task_obj = PlannerTask(
                id=task_id,
                title=str(saved_task_raw.get("title") or row.label)[:120],
                reason=str(saved_task_raw.get("reason") or default_unknown)[:280],
                status="blocked" if plan_stale else "ready_to_review",
                evidence_refs=ev_refs,
                unknowns=task_unknowns,
            )
            turn_unknowns = task_unknowns[:8]
        else:
            task_obj = PlannerTask(
                id=f"resumed-task-{new_rev}",
                title=_resume_loc(
                    effective_locale,
                    "మీ సేవ్ చేసిన వివరాలను మళ్లీ నిర్ధారించండి" if plan_stale else "మీ సేవ్ చేసిన ప్లాన్‌ను చూసి తదుపరి దశను కొనసాగించండి",
                    "मौजूदा सेव जानकारी की फिर पुष्टि करें" if plan_stale else "अपनी सेव की गई योजना देखकर अगला कदम तय करें",
                    "Reconfirm your current business details" if plan_stale else "Review your saved plan and continue your next step",
                ),
                reason=_resume_loc(
                    effective_locale,
                    "పాత సూచనను ఉపయోగించవద్దు. ప్రస్తుత బడ్జెట్ మరియు పరిమితులు మళ్లీ నిర్ధారించండి." if plan_stale else "భాష లేదా తేదీ మారినందున మార్పులు ఉంటే తెలియజేయండి. ఆర్థిక రికార్డులు ఏవీ సృష్టించబడలేదు.",
                    "पुरानी सलाह पर काम न करें। मौजूदा बजट और सीमाएँ फिर से जाँचें।" if plan_stale else "भाषा या तारीख़ बदली है; कोई बदलाव हो तो बताएँ। कोई वित्तीय रिकॉर्ड नहीं बनाया गया है।",
                    "Do not rely on the previous guidance. Reconfirm your budget and current constraints first." if plan_stale else "Continue from your saved plan in this language. No financial records were created.",
                ),
                status="blocked" if plan_stale else "ready_to_review",
                evidence_refs=ev_refs,
                unknowns=[default_unknown],
            )
            turn_unknowns = [default_unknown]

        new_ref = state.current_case_ref()
        reply_text = _resume_loc(
            effective_locale,
            f"మీరు సేవ్ చేసిన ప్లాన్ ({safe_label}) మళ్లీ తెరవబడింది. మార్పులు లేదా ప్రశ్నలు ఉంటే చెప్పండి. ఆర్థిక రికార్డులు ఏవీ సృష్టించబడలేదు.",
            f"आपकी सेव की गई योजना ({safe_label}) फिर से खुल गई है। कोई बदलाव या सवाल हो तो बताएँ। कोई वित्तीय रिकॉर्ड नहीं बनाया गया है।",
            f"Resumed your saved plan ({safe_label}). Share any update, correction, or question to continue. No financial records were created.",
        )[:500]
        state.latest_turn = PlannerTurn(
            turn_id=new_turn_id,
            case_ref=new_ref,
            locale=effective_locale,
            stage=state.stage,
            reply=reply_text,
            evidence=ev_list,
            unknowns=turn_unknowns,
            interaction=PlannerTaskInteraction(kind="task", task=task_obj),
        )
        state.seen_turn_ids.add(new_turn_id)
        state.seen_snapshot_ids.add(new_snap)

        if not store.insert_if_absent(state):
            raise _save_hold("PLANNER_CONCURRENT_MODIFICATION")
        return state, saved_rev_row.case_revision, plan_stale


async def transition_venture_to_management_in_db(
    *,
    venture_id: UUID,
    payload: FounderManagementTransitionRequest,
    authority: PlannerAuthorityContext,
    csrf_hash: str,
) -> FounderManagementTransitionResponse:
    """Record explicit founder confirmation to enter business management. Zero financial records."""
    if payload.founder_confirmed is not True:
        raise _save_hold("CONFIRMATION_REQUIRED")
    founder_id = authority.founder_id
    digest = hashlib.sha256(
        json.dumps(
            {
                "v": 1,
                "venture_id": str(venture_id),
                "request": payload.model_dump(mode="json"),
                "owner": str(founder_id),
                "session": authority.session_id,
                "epoch": authority.permission_epoch,
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
    ).hexdigest()

    async with founder_venture_rls_transaction(founder_id, venture_id) as session:
        await lock_owner_ledger(session, founder_id)
        founder = (
            await session.execute(select(Founder).where(Founder.id == founder_id).with_for_update())
        ).scalar_one_or_none()
        if (
            founder is None
            or founder.erased_at is not None
            or founder.practice_mode_enabled
            or founder.permission_epoch != authority.permission_epoch
        ):
            raise _save_hold("PLANNER_ACCESS_DENIED")
        if authority.auth_mode != "cookie" or not authority.session_token_hash or not csrf_hash:
            raise _save_hold("PLANNER_SAVE_COOKIE_REQUIRED")
        auth = (
            await session.execute(
                select(AuthSession)
                .where(
                    AuthSession.founder_id == founder_id,
                    AuthSession.session_token_hash == authority.session_token_hash,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if (
            auth is None
            or authority.session_id != f"cookie:{auth.id}"
            or auth.revoked_at is not None
            or auth.expires_at <= datetime.now(UTC)
            or auth.permission_epoch != authority.permission_epoch
            or auth.csrf_token_hash != csrf_hash
        ):
            raise _save_hold("SESSION_REVOKED")
        audience_consent = (
            await session.execute(
                select(Consent.status)
                .where(
                    Consent.founder_id == founder_id,
                    Consent.purpose == AUDIENCE_ATTESTED_PURPOSE,
                )
                .order_by(Consent.created_at.desc(), Consent.id.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if audience_consent != "granted":
            raise _save_hold("AUDIENCE_NOT_ATTESTED")
        _check_save_barrier(authority)

        existing_ops = (
            await session.execute(
                select(AuditEvent)
                .where(
                    AuditEvent.founder_id == founder_id,
                    AuditEvent.event_type == MANAGEMENT_TRANSITION_AUDIT_EVENT,
                    AuditEvent.operation_id == payload.operation_id,
                )
                .limit(2)
            )
        ).scalars().all()
        already_transitioned = False
        if existing_ops:
            meta = existing_ops[0].payload_json or {}
            if (
                len(existing_ops) != 1
                or existing_ops[0].entity_id != str(venture_id)
                or meta.get("transition_digest") != digest
            ):
                raise _save_hold("OPERATION_CONFLICT")
            already_transitioned = True

        row = (
            await session.execute(
                select(VentureCase)
                .where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id == venture_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if row is None:
            raise SahayakError(
                code="VENTURE_CASE_NOT_FOUND",
                message_en="Saved venture case not found.",
                message_te="సేవ్ చేసిన వ్యాపార కేసు కనుగొనబడలేదు.",
                message_hi="सेव किया गया कारोबार केस नहीं मिला।",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if row.status != "active":
            raise SahayakError(
                code="VENTURE_CASE_NOT_ACTIVE",
                message_en="Only an active venture case can transition into business management.",
                message_te="సక్రియంగా ఉన్న వ్యాపార కేసు మాత్రమే నిర్వహణకు మార్చగలరు.",
                message_hi="केवल सक्रिय कारोबार केस को ही प्रबंधन में ले जाया जा सकता है।",
                status_code=status.HTTP_409_CONFLICT,
            )
        if row.case_revision != payload.expected_venture_case_revision:
            raise SahayakError(
                code="CASE_REVISION_CONFLICT",
                message_en=f"Stale venture revision. Current revision is {row.case_revision}.",
                message_te=f"పాత వ్యాపార వెర్షన్. ప్రస్తుత వెర్షన్ {row.case_revision}.",
                message_hi=f"पुराना कारोबार संस्करण। वर्तमान संस्करण {row.case_revision} है।",
                status_code=status.HTTP_409_CONFLICT,
                details={"current_case_revision": row.case_revision},
            )
        loaded = await _load_latest_planner_revision(session, founder_id, venture_id)
        if loaded is None:
            raise SahayakError(
                code="PLANNER_REVIEW_REQUIRED",
                message_en="Save a reviewed founder plan before transitioning into business management.",
                message_te="వ్యాపార నిర్వహణకు వెళ్లే ముందు సమీక్షించిన ప్లాన్‌ను సేవ్ చేయండి.",
                message_hi="कारोबार प्रबंधन में जाने से पहले जाँची हुई योजना सेव करें।",
                status_code=status.HTTP_409_CONFLICT,
            )
        saved_rev_row, review_blob, resume_blob, audit = loaded
        # Management entry is an explicit, current reviewed transition,
        # not an automatic action inferred from the historical roadmap.
        raw_ref = review_blob.get("case_ref")
        if (
            saved_rev_row.case_revision != row.case_revision
            or not isinstance(raw_ref, dict)
            or raw_ref.get("as_of") != trusted_ist_today().isoformat()
        ):
            raise _save_hold("PLANNER_REVIEW_REQUIRED")
        # Same durable case + revision may transition only once regardless
        # of which tab/session generated the operation ID. The owner lock
        # above serializes fresh contenders; exact op replays still undergo
        # their original digest and session/epoch checks.
        witnesses = (
            await session.execute(select(AuditEvent).where(
                AuditEvent.founder_id == founder_id,
                AuditEvent.event_type == MANAGEMENT_TRANSITION_AUDIT_EVENT,
                AuditEvent.entity_type == "venture_cases",
                AuditEvent.entity_id == str(venture_id),
                AuditEvent.payload_json["venture_case_revision"].as_integer() == row.case_revision,
            ).limit(2))
        ).scalars().all()
        if witnesses:
            witness = witnesses[0].payload_json or {}
            if (
                len(witnesses) != 1 or witness.get("version") != 1
                or witness.get("saved_plan_revision") != saved_rev_row.case_revision
                or witness.get("financial_records_created") != 0
                or not isinstance(witness.get("transition_digest"), str)
                or not re.fullmatch(r"[0-9a-f]{64}", witness["transition_digest"])
            ):
                raise _save_hold("OPERATION_CONFLICT")
            already_transitioned = True
        elif already_transitioned:
            raise _save_hold("OPERATION_CONFLICT")
        saved_locale = _safe_locale(
            (audit.payload_json or {}).get("locale")
            if audit is not None
            else (resume_blob.get("locale") if resume_blob else "en")
        )
        effective_locale = payload.locale or saved_locale
        if not already_transitioned:
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type=MANAGEMENT_TRANSITION_AUDIT_EVENT,
                    entity_type="venture_cases",
                    entity_id=str(venture_id),
                    operation_id=payload.operation_id,
                    payload_json={
                        "version": 1,
                        "transition_digest": digest,
                        "venture_case_revision": row.case_revision,
                        "saved_plan_revision": saved_rev_row.case_revision,
                        "locale": effective_locale,
                        "financial_records_created": 0,
                    },
                )
            )
            await session.flush()

        next_task_raw = review_blob.get("next_task")
        next_action = (
            str(next_task_raw.get("title") or "")[:120] or None
            if isinstance(next_task_raw, dict)
            else None
        )
        open_unknowns = (
            [str(u)[:220] for u in (next_task_raw.get("unknowns") or []) if str(u).strip()][:8]
            if isinstance(next_task_raw, dict)
            else []
        )
        return FounderManagementTransitionResponse(
            transitioned=True,
            already_transitioned=already_transitioned,
            venture_id=row.venture_id,
            venture_case_revision=row.case_revision,
            saved_plan_revision=saved_rev_row.case_revision,
            label=row.label,
            status=row.status,  # type: ignore[arg-type]
            locale=effective_locale,
            entry_mode=row.entry_mode,  # type: ignore[arg-type]
            business_category=row.business_category,
            work_place=row.work_place,
            sell_place=row.sell_place,
            channel=row.channel,
            confirmed_facts=dict(row.confirmed_facts_json or {}),
            chosen_model_title=str(review_blob.get("chosen_model_title") or row.label)[:100],
            next_practical_action=next_action,
            open_unknowns=open_unknowns,
            management_routes=build_business_management_routes(row.venture_id),
            financial_records_created=0,
            committed_money_or_order=False,
            requires_separate_approval=True,
        )
