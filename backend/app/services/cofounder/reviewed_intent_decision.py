"""Closed no-spend critique. Reported feasibility is neither public evidence nor authorization."""
from dataclasses import dataclass
from typing import Literal, Protocol

from app.schemas.domain import ReviewedCritiqueBasisV2, ReviewedCritiquePayloadV2


@dataclass(frozen=True, eq=False, slots=True)
class Fact:
    role: Literal["friction", "conversation", "observation"]
    value: str
    provenance: Literal["founder_reported"] = "founder_reported"


@dataclass(frozen=True, eq=False, slots=True)
class Report:
    friction: Fact
    conversation: Fact
    observation: Fact


@dataclass(frozen=True, slots=True)
class ProposedCheck:
    route: str
    friction: Fact
    feasible: Fact


@dataclass(frozen=True, slots=True)
class Proposal:
    checks: tuple[ProposedCheck, ...]


class Candidate(Protocol):
    """Receives only this call's three reported fact handles, not the request/identity."""
    def __call__(self, report: Report, /) -> Proposal: ...


BUYER = "ask_buyer_current_alternative"
PROCESS = "observe_current_process_without_contact"


def reference(report: Report) -> Proposal:
    options = []
    if report.conversation.value == "yes":
        options.append(ProposedCheck(BUYER, report.friction, report.conversation))
    if report.observation.value == "yes":
        options.append(ProposedCheck(PROCESS, report.friction, report.observation))
    return Proposal(tuple(options))


def _admit(report: Report, candidate: object) -> tuple[str, ...] | None:
    # Membership requires the actual handle objects minted on this call, not equal strings.
    if type(candidate) is not Proposal or type(candidate.checks) is not tuple or len(candidate.checks) not in (1, 2):
        return None
    seen = []
    for row in candidate.checks:
        if type(row) is not ProposedCheck or type(row.route) is not str or row.friction is not report.friction:
            return None
        if row.route == BUYER:
            expected = report.conversation
        elif row.route == PROCESS:
            expected = report.observation
        else:
            return None
        if row.feasible is not expected or expected.value != "yes" or row.route in seen:
            return None
        seen.append(row.route)
    # A proposer cannot hide the other feasible route, even if the first check is valid.
    if (BUYER in seen) != (report.conversation.value == "yes") or (PROCESS in seen) != (report.observation.value == "yes"):
        return None
    return tuple(seen)


def _option(route: str) -> dict[str, str]:
    if route == BUYER:
        return dict(route=BUYER, support="conversation_reported_feasible", learns="what_buyer_says_they_do_now",
                    limitation="answer_is_not_observed_behavior")
    assert route == PROCESS
    return dict(route=PROCESS, support="observation_reported_feasible", learns="where_the_current_process_has_friction",
                limitation="observation_does_not_explain_buyer_preference")


class AsyncCandidate(Protocol):
    async def __call__(self, report: Report, /) -> Proposal | None: ...


@dataclass(frozen=True, slots=True)
class _Prepared:
    report: Report
    issued: tuple[Fact, Fact, Fact]
    expected: tuple[tuple[str,str], tuple[str,str], tuple[str,str]]


def _result(**branch: object) -> ReviewedCritiquePayloadV2:
    return ReviewedCritiquePayloadV2.model_validate({"reviewed_intent_result": {
        "version": 2, "intent": "critique", "evidence": "noneAdmitted", "action_authorized": False, **branch,
    }})


def _ask(question: str) -> ReviewedCritiquePayloadV2:
    return _result(status="needs_clarification", question=question)


def _prepare(review: ReviewedCritiqueBasisV2) -> _Prepared | ReviewedCritiquePayloadV2:
    # Hold before invoking any candidate, async or synchronous.
    if review.friction == "unknown":
        return _ask("is_friction_reported_or_assumed")
    if review.friction == "hypothesis":
        return _ask("has_friction_been_observed")
    if review.buyer_conversation != "yes" and review.observe_current_process != "yes":
        if review.buyer_conversation == "unknown":
            return _ask("is_buyer_conversation_feasible")
        if review.observe_current_process == "unknown":
            return _ask("is_process_observation_feasible")
        return _ask("is_either_no_spend_check_possible_later")
    report = Report(Fact("friction", review.friction), Fact("conversation", review.buyer_conversation),
                    Fact("observation", review.observe_current_process))
    return _Prepared(report, (report.friction,report.conversation,report.observation),
                     (("friction",review.friction),("conversation",review.buyer_conversation),
                      ("observation",review.observe_current_process)))


def _finish(prepared: _Prepared, proposal: object) -> ReviewedCritiquePayloadV2:
    report=prepared.report
    try:
        current=(report.friction, report.conversation, report.observation)
        intact=all(f is original and (f.role,f.value)==pair and f.provenance=="founder_reported"
                   for f,original,pair in zip(current,prepared.issued,prepared.expected,strict=True))
        accepted=_admit(report,proposal) if intact else None
    except Exception:
        accepted=None
    if not accepted:
        return _ask("recheck_reviewed_basis")
    if len(accepted)==2:
        return _result(status="compare_two", options=tuple(_option(x) for x in accepted),
                       question="which_uncertainty_matters_alternative_or_process")
    if accepted[0]==BUYER:
        held=("observation_reported_unavailable" if prepared.expected[2][1]=="no"
              else "observation_feasibility_unknown")
        return _result(status="conversation_only",option=_option(BUYER),held_prerequisite=held,
                       question="what_does_buyer_do_instead")
    held=("conversation_reported_unavailable" if prepared.expected[1][1]=="no"
          else "conversation_feasibility_unknown")
    return _result(status="observation_only",option=_option(PROCESS),held_prerequisite=held,
                   question="where_does_current_process_become_difficult")


def decide(review: ReviewedCritiqueBasisV2, candidate: Candidate = reference) -> ReviewedCritiquePayloadV2:
    prepared=_prepare(review)
    if not isinstance(prepared,_Prepared):
        return prepared
    try:
        proposal=candidate(prepared.report)
    except Exception:
        proposal=None
    return _finish(prepared,proposal)


async def decide_async(review: ReviewedCritiqueBasisV2, candidate: AsyncCandidate | None) -> ReviewedCritiquePayloadV2:
    """Use the same issued-report and canonical admission/output, with at most one await.

    Cancellation (BaseException) propagates; no deterministic fallback after an
    opted-in candidate fails or the injected adapter is unavailable.
    """
    prepared=_prepare(review)
    if not isinstance(prepared,_Prepared):
        return prepared
    try:
        proposal=await candidate(prepared.report) if candidate is not None else None
    except Exception:
        proposal=None
    return _finish(prepared,proposal)
