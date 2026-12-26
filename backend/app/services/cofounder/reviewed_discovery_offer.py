"""Compare doing work for a customer with guiding a learner, based only on this report.

No venture state is loaded; neither capability, transferable equipment nor a buyer/learner
request can be established by a skill label, address or education. These two options
are not a universal catalogue. There is deliberately no scoring of commercial viability.
"""
from dataclasses import dataclass
from typing import Literal

from app.schemas.reviewed_discovery_offer import (
    DiscoveryOfferOption,
    DiscoveryOfferRequest,
    DiscoveryOfferResponse,
    OfferDimension,
    OfferNext,
    OfferQuestion,
    OfferTest,
)
from app.services.cofounder.option_prerequisites import nearest_question, prerequisites


@dataclass(frozen=True)
class _Route:
    role: Literal["deliver_task","guide_one_step"]
    inputs: tuple[OfferDimension,OfferDimension,OfferDimension,OfferDimension]
    requested: OfferTest
    unasked: OfferTest

_ROUTES=(
    _Route("deliver_task",("can_deliver","delivery_time","delivery_assets","buyer_reach"),"scope_one_deliverable","ask_if_task_help_wanted"),
    _Route("guide_one_step",("can_guide","guidance_time","guidance_assets","learner_reach"),"scope_one_guided_step","ask_if_guidance_wanted"),
)

def _project(report:DiscoveryOfferRequest, route:_Route)->DiscoveryOfferOption:
    unavailable,unknown=prerequisites(report,route.inputs)
    asked=getattr(report,route.inputs[-1])=="requested_help"
    state=("blocked" if unavailable else "unknown" if unknown else "scope_offer" if asked else "ask_interest")
    check=None if unavailable or unknown else route.requested if asked else route.unasked
    return DiscoveryOfferOption(route=route.role,state=state,blocked_by=unavailable,unknowns=unknown,next_test=check)

def compare_offers(report:DiscoveryOfferRequest)->DiscoveryOfferResponse:
    def packet(options:tuple[DiscoveryOfferOption,DiscoveryOfferOption]|tuple[()], move:OfferNext, question:OfferQuestion|None):
        return DiscoveryOfferResponse(version="discovery_offer_v2",language=report.language,evidence="founder_report_only",
            action_authorized=False,options=options,next=move,question=question)
    if report.task_shape=="outside":
        return packet((),"outside_scope",None)
    if report.task_shape=="unknown":
        return packet((),"clarify_shape","task_shape")
    deliver,guide=(_project(report,r) for r in _ROUTES)
    rows=(deliver,guide)
    ready=[r for r in rows if r.next_test is not None]
    # Identify the nearest unresolved alternative. Never ask for facts on a
    # definitively blocked route; preserve a feasible alternative as primary.
    pending=[r for r in rows if r.state=="unknown"]
    question=nearest_question(row.unknowns for row in pending)
    if len(ready)==2:move="compare_offers"
    elif ready:move="test_delivery" if ready[0].route=="deliver_task" else "test_guidance"
    elif pending:move="clarify_constraints"
    else:move="neither_now"
    return packet(rows,move,question)
