"""Owner-private historical planner guidance. Not evidence or action authority."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.founder_planner import (
    ROADMAP_PHASE_KEYS,
    PlannerCaseRef,
    PlannerLocale,
    RoadmapPhaseKey,
    is_valid_contract_text,
    is_valid_token,
)
from app.services.cofounder.planner.validator import contains_disallowed_private_data


def safe_text(value: str, limit: int) -> bool:
    return is_valid_contract_text(value, limit) and not contains_disallowed_private_data(value)


def safe_unknowns(values: list[str]) -> bool:
    return len(values) <= 12 and len(set(values)) == len(values) and all(safe_text(v, 240) for v in values)


class ReviewedPlanPhase(BaseModel):
    model_config = ConfigDict(extra="forbid")
    phase_key: RoadmapPhaseKey
    title: str
    guidance: str
    status: Literal["pending", "ready_to_review", "blocked"]
    unknowns: list[str]

    @model_validator(mode="after")
    def validate_text(self):
        if not safe_text(self.title, 120) or not safe_text(self.guidance, 500) or not safe_unknowns(self.unknowns):
            raise ValueError("invalid provisional phase")
        return self


class ReviewedPlanNextTask(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    title: str
    reason: str
    status: Literal["ready_to_review"]
    unknowns: list[str]

    @model_validator(mode="after")
    def validate_text(self):
        if (not is_valid_token(self.id) or not safe_text(self.title, 120)
                or not safe_text(self.reason, 280) or not safe_unknowns(self.unknowns)):
            raise ValueError("invalid provisional task")
        return self


class VentureReviewedPlanResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    venture_id: UUID
    saved_venture_revision: Literal[1]
    current_venture_revision: int = Field(ge=1)
    planner_ref: PlannerCaseRef
    locale: PlannerLocale
    status: Literal["provisional"]
    stale: bool
    chosen_model_title: str
    phases: list[ReviewedPlanPhase] = Field(min_length=12, max_length=12)
    next_task: ReviewedPlanNextTask
    action_authorized: Literal[False] = False

    @model_validator(mode="after")
    def validate_plan(self):
        if not safe_text(self.chosen_model_title, 100) or tuple(p.phase_key for p in self.phases) != ROADMAP_PHASE_KEYS:
            raise ValueError("invalid provisional roadmap")
        if self.current_venture_revision != self.saved_venture_revision and not self.stale:
            raise ValueError("stale snapshot must be labelled")
        return self
