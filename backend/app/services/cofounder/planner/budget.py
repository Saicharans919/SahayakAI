"""Durable bounded provider-attempt budget backed by append-only audit_events."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from threading import Lock
from typing import Any, Protocol
from uuid import UUID

from sqlalchemy import func, select

from app.core.database import founder_rls_transaction
from app.core.ledger import lock_owner_ledger
from app.models.audit import AuditEvent
from app.services.cofounder.planner.gateway import PlannerProviderError

ATTEMPT_AUDIT_EVENT = "founder_planner_provider_attempt"


@dataclass(frozen=True, slots=True)
class BudgetReservation:
    case_attempts_used: int
    owner_hour_attempts_used: int
    case_remaining: int
    owner_hour_remaining: int
    synthetic_session_attempts_used: int | None = None
    synthetic_session_remaining: int | None = None


class PlannerAttemptBudget(Protocol):
    async def reserve_attempt(
        self,
        *,
        founder_id: UUID,
        case_id: str,
        pinned_model: str,
        max_per_case: int,
        max_per_owner_hour: int,
        synthetic_session_id: str | None = None,
        max_per_synthetic_session: int | None = None,
    ) -> BudgetReservation: ...

    async def get_synthetic_session_attempts_used(
        self,
        *,
        founder_id: UUID,
        synthetic_session_id: str,
    ) -> int: ...


class PostgresPlannerAttemptBudget:
    """Durable, transaction-locked per-case, per-owner-hour & per-synthetic-session budget.

    Uses existing `audit_events` under RLS + `lock_owner_ledger` so budgets survive process restarts
    and cannot be bypassed by concurrent requests or cleared in-memory caches.
    """

    async def get_synthetic_session_attempts_used(
        self,
        *,
        founder_id: UUID,
        synthetic_session_id: str,
    ) -> int:
        async with founder_rls_transaction(founder_id) as session:
            count = (
                await session.execute(
                    select(func.count(AuditEvent.id)).where(
                        AuditEvent.founder_id == founder_id,
                        AuditEvent.event_type == ATTEMPT_AUDIT_EVENT,
                        AuditEvent.payload_json["synthetic_session_id"].astext == synthetic_session_id,
                    )
                )
            ).scalar_one()
            return int(count or 0)

    async def reserve_attempt(
        self,
        *,
        founder_id: UUID,
        case_id: str,
        pinned_model: str,
        max_per_case: int,
        max_per_owner_hour: int,
        synthetic_session_id: str | None = None,
        max_per_synthetic_session: int | None = None,
    ) -> BudgetReservation:
        if max_per_case < 1 or max_per_owner_hour < 1:
            raise PlannerProviderError(
                code="PLANNER_ATTEMPT_BUDGET_EXHAUSTED",
                status_code=429,
                retryable=False,
                requested_model=pinned_model,
                attempts=0,
                budget_remaining=0,
                rejection_reason="attempt_budget_exhausted",
            )
        if synthetic_session_id is not None and (
            max_per_synthetic_session is None or max_per_synthetic_session < 1
        ):
            raise PlannerProviderError(
                code="PLANNER_ATTEMPT_BUDGET_EXHAUSTED",
                status_code=429,
                retryable=False,
                requested_model=pinned_model,
                attempts=0,
                budget_remaining=0,
                rejection_reason="attempt_budget_exhausted",
            )

        window_start = datetime.now(UTC) - timedelta(hours=1)
        async with founder_rls_transaction(founder_id) as session:
            await lock_owner_ledger(session, founder_id)
            case_used = int(
                (
                    await session.execute(
                        select(func.count(AuditEvent.id)).where(
                            AuditEvent.founder_id == founder_id,
                            AuditEvent.event_type == ATTEMPT_AUDIT_EVENT,
                            AuditEvent.entity_id == case_id,
                        )
                    )
                ).scalar_one()
                or 0
            )
            hour_used = int(
                (
                    await session.execute(
                        select(func.count(AuditEvent.id)).where(
                            AuditEvent.founder_id == founder_id,
                            AuditEvent.event_type == ATTEMPT_AUDIT_EVENT,
                            AuditEvent.created_at >= window_start,
                        )
                    )
                ).scalar_one()
                or 0
            )
            synth_used = 0
            if synthetic_session_id is not None:
                synth_used = int(
                    (
                        await session.execute(
                            select(func.count(AuditEvent.id)).where(
                                AuditEvent.founder_id == founder_id,
                                AuditEvent.event_type == ATTEMPT_AUDIT_EVENT,
                                AuditEvent.payload_json["synthetic_session_id"].astext == synthetic_session_id,
                            )
                        )
                    ).scalar_one()
                    or 0
                )

            synth_exhausted = (
                synthetic_session_id is not None
                and max_per_synthetic_session is not None
                and synth_used >= max_per_synthetic_session
            )
            if case_used >= max_per_case or hour_used >= max_per_owner_hour or synth_exhausted:
                raise PlannerProviderError(
                    code="PLANNER_ATTEMPT_BUDGET_EXHAUSTED",
                    status_code=429,
                    retryable=False,
                    requested_model=pinned_model,
                    attempts=0,
                    budget_remaining=0,
                    rejection_reason="attempt_budget_exhausted",
                    message_en=(
                        "The planning attempt budget for this case, session, or hour is exhausted. "
                        "Nothing was sent or saved."
                    ),
                    message_te="ఈ కేసు లేదా ఈ గంటకు అనుమతించిన ప్లానింగ్ ప్రయత్నాలు పూర్తయ్యాయి.",
                    message_hi="इस केस या इस घंटे के लिए प्लानिंग प्रयास की सीमा पूरी हो गई है।",
                )

            next_case = case_used + 1
            next_hour = hour_used + 1
            next_synth: int | None = None
            payload_json: dict[str, Any] = {
                "case_attempt": next_case,
                "hour_attempt": next_hour,
                "max_per_case": max_per_case,
                "max_per_owner_hour": max_per_owner_hour,
            }
            if synthetic_session_id is not None and max_per_synthetic_session is not None:
                next_synth = synth_used + 1
                payload_json["synthetic_session_id"] = synthetic_session_id
                payload_json["synthetic_session_attempt"] = next_synth
                payload_json["max_per_synthetic_session"] = max_per_synthetic_session

            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type=ATTEMPT_AUDIT_EVENT,
                    entity_type="planner_cases",
                    entity_id=case_id,
                    model_version=pinned_model,
                    payload_json=payload_json,
                )
            )
            await session.flush()

        return BudgetReservation(
            case_attempts_used=next_case,
            owner_hour_attempts_used=next_hour,
            case_remaining=max(0, max_per_case - next_case),
            owner_hour_remaining=max(0, max_per_owner_hour - next_hour),
            synthetic_session_attempts_used=next_synth,
            synthetic_session_remaining=(
                max(0, max_per_synthetic_session - next_synth)
                if next_synth is not None and max_per_synthetic_session is not None
                else None
            ),
        )


class InMemoryPlannerAttemptBudget:
    """Test-only attempt budget for pure non-DB unit tests (via dependency override)."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._case_counts: dict[tuple[UUID, str], int] = {}
        self._owner_times: dict[UUID, list[datetime]] = {}
        self._synth_counts: dict[tuple[UUID, str], int] = {}

    def reset(self) -> None:
        with self._lock:
            self._case_counts.clear()
            self._owner_times.clear()
            self._synth_counts.clear()

    async def get_synthetic_session_attempts_used(
        self,
        *,
        founder_id: UUID,
        synthetic_session_id: str,
    ) -> int:
        with self._lock:
            return self._synth_counts.get((founder_id, synthetic_session_id), 0)

    async def reserve_attempt(
        self,
        *,
        founder_id: UUID,
        case_id: str,
        pinned_model: str,
        max_per_case: int,
        max_per_owner_hour: int,
        synthetic_session_id: str | None = None,
        max_per_synthetic_session: int | None = None,
    ) -> BudgetReservation:
        now = datetime.now(UTC)
        cutoff = now - timedelta(hours=1)
        with self._lock:
            case_used = self._case_counts.get((founder_id, case_id), 0)
            recent = [t for t in self._owner_times.get(founder_id, []) if t >= cutoff]
            hour_used = len(recent)
            synth_used = (
                self._synth_counts.get((founder_id, synthetic_session_id), 0)
                if synthetic_session_id is not None
                else 0
            )
            synth_exhausted = (
                synthetic_session_id is not None
                and (max_per_synthetic_session is None or synth_used >= max_per_synthetic_session)
            )
            if case_used >= max_per_case or hour_used >= max_per_owner_hour or synth_exhausted:
                raise PlannerProviderError(
                    code="PLANNER_ATTEMPT_BUDGET_EXHAUSTED",
                    status_code=429,
                    retryable=False,
                    requested_model=pinned_model,
                    attempts=0,
                    budget_remaining=0,
                    rejection_reason="attempt_budget_exhausted",
                    message_en="The planning attempt budget is exhausted. Nothing was sent or saved.",
                )
            self._case_counts[(founder_id, case_id)] = case_used + 1
            recent.append(now)
            self._owner_times[founder_id] = recent
            next_synth: int | None = None
            if synthetic_session_id is not None:
                next_synth = synth_used + 1
                self._synth_counts[(founder_id, synthetic_session_id)] = next_synth
            return BudgetReservation(
                case_attempts_used=case_used + 1,
                owner_hour_attempts_used=hour_used + 1,
                case_remaining=max(0, max_per_case - (case_used + 1)),
                owner_hour_remaining=max(0, max_per_owner_hour - (hour_used + 1)),
                synthetic_session_attempts_used=next_synth,
                synthetic_session_remaining=(
                    max(0, max_per_synthetic_session - next_synth)
                    if next_synth is not None and max_per_synthetic_session is not None
                    else None
                ),
            )
