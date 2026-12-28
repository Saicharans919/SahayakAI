"""Durable bounded provider-attempt budget backed by append-only audit_events."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from threading import Lock
from typing import Protocol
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


class PlannerAttemptBudget(Protocol):
    async def reserve_attempt(
        self,
        *,
        founder_id: UUID,
        case_id: str,
        pinned_model: str,
        max_per_case: int,
        max_per_owner_hour: int,
    ) -> BudgetReservation: ...


class PostgresPlannerAttemptBudget:
    """Durable, transaction-locked per-case & per-owner-hour outbound provider attempt budget.

    Uses existing `audit_events` under RLS + `lock_owner_ledger` so budgets survive process restarts
    and cannot be bypassed by concurrent requests or cleared in-memory caches.
    """

    async def reserve_attempt(
        self,
        *,
        founder_id: UUID,
        case_id: str,
        pinned_model: str,
        max_per_case: int,
        max_per_owner_hour: int,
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

            if case_used >= max_per_case or hour_used >= max_per_owner_hour:
                raise PlannerProviderError(
                    code="PLANNER_ATTEMPT_BUDGET_EXHAUSTED",
                    status_code=429,
                    retryable=False,
                    requested_model=pinned_model,
                    attempts=0,
                    budget_remaining=0,
                    rejection_reason="attempt_budget_exhausted",
                    message_en=(
                        "The planning attempt budget for this case or hour is exhausted. "
                        "Nothing was sent or saved."
                    ),
                    message_te="ఈ కేసు లేదా ఈ గంటకు అనుమతించిన ప్లానింగ్ ప్రయత్నాలు పూర్తయ్యాయి.",
                    message_hi="इस केस या इस घंटे के लिए प्लानिंग प्रयास की सीमा पूरी हो गई है।",
                )

            next_case = case_used + 1
            next_hour = hour_used + 1
            session.add(
                AuditEvent(
                    founder_id=founder_id,
                    event_type=ATTEMPT_AUDIT_EVENT,
                    entity_type="planner_cases",
                    entity_id=case_id,
                    model_version=pinned_model,
                    payload_json={
                        "case_attempt": next_case,
                        "hour_attempt": next_hour,
                        "max_per_case": max_per_case,
                        "max_per_owner_hour": max_per_owner_hour,
                    },
                )
            )
            await session.flush()

        return BudgetReservation(
            case_attempts_used=next_case,
            owner_hour_attempts_used=next_hour,
            case_remaining=max(0, max_per_case - next_case),
            owner_hour_remaining=max(0, max_per_owner_hour - next_hour),
        )


class InMemoryPlannerAttemptBudget:
    """Test-only attempt budget for pure non-DB unit tests (via dependency override)."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._case_counts: dict[tuple[UUID, str], int] = {}
        self._owner_times: dict[UUID, list[datetime]] = {}

    def reset(self) -> None:
        with self._lock:
            self._case_counts.clear()
            self._owner_times.clear()

    async def reserve_attempt(
        self,
        *,
        founder_id: UUID,
        case_id: str,
        pinned_model: str,
        max_per_case: int,
        max_per_owner_hour: int,
    ) -> BudgetReservation:
        now = datetime.now(UTC)
        cutoff = now - timedelta(hours=1)
        with self._lock:
            case_used = self._case_counts.get((founder_id, case_id), 0)
            recent = [t for t in self._owner_times.get(founder_id, []) if t >= cutoff]
            hour_used = len(recent)
            if case_used >= max_per_case or hour_used >= max_per_owner_hour:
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
            return BudgetReservation(
                case_attempts_used=case_used + 1,
                owner_hour_attempts_used=hour_used + 1,
                case_remaining=max(0, max_per_case - (case_used + 1)),
                owner_hour_remaining=max(0, max_per_owner_hour - (hour_used + 1)),
            )
