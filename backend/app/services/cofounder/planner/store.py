"""Owner/session/epoch-bound planner store with atomic CAS and durable PostgreSQL save idempotency."""

from __future__ import annotations

import hashlib
import json
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path
from threading import Lock
from typing import Any
from uuid import UUID, uuid4

from fastapi import status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import (
    founder_rls_transaction,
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
from app.services.cofounder.planner.authority import (
    AUDIENCE_ATTESTED_PURPOSE,
    PLANNER_EGRESS_PURPOSE,
    PlannerAuthorityContext,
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


async def persist_reviewed_plan_to_db(
    *,
    state: PlannerCaseState | None,
    case_id: str,
    payload: FounderPlannerReviewSaveRequest,
    authority: PlannerAuthorityContext,
    csrf_hash: str,
    is_current: Callable[[], bool],
) -> FounderPlannerReviewSaveResponse:
    """One new owner draft; durable request replay under owner advisory lock.

    No RAM is needed for an exact replay. Old audit formats cannot establish
    identity, and a different operation for the same planner case cannot mint
    another venture. The current case claim remains pinned until commit.
    """
    if (
        payload.founder_confirmed is not True
        or payload.link_existing_venture_id is not None
        or payload.expected_as_of != trusted_ist_today().isoformat()
    ):
        raise _save_hold()
    founder_id = authority.founder_id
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
                        AuditEvent.event_type == REVIEW_SAVE_AUDIT_EVENT,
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
                existing = (
                    await session.execute(
                        select(VentureCase).where(
                            VentureCase.founder_id == founder_id,
                            VentureCase.venture_id == venture_id,
                        )
                    )
                ).scalar_one_or_none()
                if existing is None or existing.case_revision < revision or revision != 1:
                    raise ValueError("missing saved revision")
                witness = (await session.execute(select(VentureCaseRevision).where(
                    VentureCaseRevision.founder_id == founder_id,
                    VentureCaseRevision.venture_id == venture_id,
                    VentureCaseRevision.case_revision == revision,
                    VentureCaseRevision.event_kind == "created",
                ))).scalar_one_or_none()
                if (witness is None or (witness.snapshot_json or {}).get("planner_review", {}).get("case_ref") != ref.model_dump(mode="json")
                        or trusted_ist_today().isoformat() != ref.as_of
                        or (auth is not None and auth.expires_at <= datetime.now(UTC))):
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
        cur = {
            k: v
            for k, v in state.current_statement_map().items()
            if v.provenance == "founder_confirmed_edit" and not v.is_unknown
        }
        facts = {
            k: cur[k].value[:240]
            for k in (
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
            )
            if k in cur
        }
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
        assert state.establishment_roadmap is not None
        snapshot = _snapshot(row)
        # Keep the selected suggestion as explicit provisional provenance in
        # the immutable revision, not a founder-confirmed fact or authored text.
        snapshot["planner_review"] = {
            "case_ref": ref.model_dump(mode="json"),
            "status": "provisional",
            "chosen_hypothesis_id": state.chosen_hypothesis_id,
            "chosen_model_title": state.establishment_roadmap.chosen_model_title,
            "roadmap_phase_count": len(state.establishment_roadmap.phases),
            "phases": [
                {"phase_key": phase.phase_key, "title": phase.title, "guidance": phase.guidance,
                 "unknowns": phase.unknowns, "status": "ready_to_review" if phase.status == "reviewed" else phase.status}
                for phase in state.establishment_roadmap.phases
            ],
        }
        # Preserve the selected task without converting its wording into an
        # operation or checked financial record.
        if state.latest_turn is not None and state.latest_turn.interaction.kind == "task":
            task = state.latest_turn.interaction.task
            snapshot["planner_review"]["next_task"] = {"id": task.id, "title": task.title,
                "reason": task.reason, "unknowns": task.unknowns, "status": "ready_to_review"}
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
        # Last synchronous in-memory check before commit, while owner/session
        # locks and current case claim are held; rollback on revocation/stale day.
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
