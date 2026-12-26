"""A one-shot discovery comparison. No identifiers, text, spend, or business record."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator

Answer = Literal["yes", "no", "unknown"]
Language = Literal["en", "te", "hi"]
Dimension = Literal["time", "tools", "person"]
Question = Literal["ask_time", "ask_tools", "ask_person"]
Next = Literal["compare_both", "plan_sample", "plan_conversation", "clarify", "wait_no_spend"]

class _Closed(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)

class DiscoveryCompareRequest(_Closed):
    version: Literal["discovery_compare_v1"]
    purpose: Literal["compare_no_spend_trials"]
    confirmed: Literal[True]
    language: Language
    time: Answer
    tools: Answer
    person: Answer

    @field_validator("confirmed", mode="before")
    @classmethod
    def exact_confirmation(cls, value: object) -> object:
        if value is not True:
            raise ValueError("Current explicit confirmation is required.")
        return value


class DiscoveryCompareOption(_Closed):
    route: Literal["sample", "conversation"]
    status: Literal["ready", "blocked", "unknown"]
    requirements: tuple[Dimension, Dimension]
    blocked_by: tuple[Dimension, ...]
    unknowns: tuple[Dimension, ...]


class DiscoveryCompareResponse(_Closed):
    version: Literal["discovery_compare_v1"]
    language: Language
    evidence: Literal["founder_report_only"]
    action_authorized: Literal[False]
    options: tuple[DiscoveryCompareOption, DiscoveryCompareOption]
    next: Next
    question: Question | None
