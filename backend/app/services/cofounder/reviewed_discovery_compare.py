"""Compare the feasibility of two *provisional* trials, never demand or permission to spend."""
from typing import Literal

from app.schemas.reviewed_discovery import (
    Dimension,
    DiscoveryCompareOption,
    DiscoveryCompareRequest,
    DiscoveryCompareResponse,
    Question,
)


def _option(report: DiscoveryCompareRequest, route: Literal["sample", "conversation"],
            prerequisites: tuple[Dimension, Dimension]) -> DiscoveryCompareOption:
    blocked = tuple(key for key in prerequisites if getattr(report, key) == "no")
    missing = tuple(key for key in prerequisites if getattr(report, key) == "unknown")
    return DiscoveryCompareOption(route=route, status="blocked" if blocked else "unknown" if missing else "ready",
                                  requirements=prerequisites, blocked_by=blocked, unknowns=missing)


def compare_discovery(report: DiscoveryCompareRequest) -> DiscoveryCompareResponse:
    sample = _option(report, "sample", ("time", "tools"))
    talk = _option(report, "conversation", ("time", "person"))
    # Ask only about a route whose feasibility can still change. "No time"
    # definitively blocks both trials; missing tools on that route are not a reason to ask.
    open_fields = {key for item in (sample, talk) if item.status == "unknown" for key in item.unknowns}
    choices: tuple[tuple[Dimension, Question], ...] = (("time","ask_time"),("tools","ask_tools"),("person","ask_person"))
    question = next((q for key,q in choices if key in open_fields), None)
    if sample.status == talk.status == "ready": move = "compare_both"
    elif sample.status == "ready": move = "plan_sample"
    elif talk.status == "ready": move = "plan_conversation"
    elif question is not None: move = "clarify"
    else: move = "wait_no_spend"
    return DiscoveryCompareResponse(version="discovery_compare_v1", language=report.language,
        evidence="founder_report_only", action_authorized=False, options=(sample,talk), next=move, question=question)
