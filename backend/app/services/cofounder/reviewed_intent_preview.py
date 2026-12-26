"""One non-operational check from an explicitly reviewed, closed self-report.

Caller authentication and feature availability belong to the route. No founder
identifier, free text, language content, public evidence or balance enters this
projection. A basis is a reported question, not proof of a sale or payment.
"""

from collections.abc import AsyncIterator
from uuid import uuid4

from app.schemas.domain import (
    CoFounderReviewedFinalEvent,
    CoFounderReviewedIntentRequest,
    ReviewedCritiqueFinalEventV2,
    ReviewedCritiqueRequestV2,
)
from app.services.cofounder.reviewed_intent_decision import decide, decide_async
from app.services.cofounder.reviewed_intent_gateway import GatewayCandidate
from app.services.gateways.interfaces import ModelGateway

_KNOWN = {
    ("critique", "buyer_signal_reported"): "ask_buyer_alternative",
    ("discover", "available_tools_time_reported"): "compare_no_spend_tasks",
    ("operate", "handover_question"): "rehearse_handover",
    ("operate", "payment_status_question"): "check_payment_record",
}
_CLARIFY = {
    "critique": "clarify_buyer_signal",
    "discover": "clarify_available_tools_time",
    "operate": "clarify_operating_question",
}


async def reviewed_intent_frames(request: CoFounderReviewedIntentRequest | ReviewedCritiqueRequestV2, *,
                                 use_gateway: bool = False, gateway: ModelGateway | None = None) -> AsyncIterator[str]:
    if isinstance(request, ReviewedCritiqueRequestV2):
        turn_id = "turn_" + uuid4().hex
        if use_gateway:
            payload=await decide_async(request.reviewed_intent,GatewayCandidate(gateway) if gateway is not None else None)
        else:
            payload=decide(request.reviewed_intent)
        terminal = ReviewedCritiqueFinalEventV2(version=1, turn_id=turn_id, seq=1, type="final_turn",payload=payload)
        yield f"id: {turn_id}:1\nevent: final_turn\ndata: {terminal.model_dump_json()}\n\n"
        return
    reviewed = request.reviewed_intent
    choice = _KNOWN.get((reviewed.intent, reviewed.basis))
    turn_id = "turn_" + uuid4().hex
    frame = CoFounderReviewedFinalEvent.model_validate({
        "version": 1, "turn_id": turn_id, "seq": 1, "type": "final_turn",
        "payload": {"reviewed_intent_result": {
            "version": 1, "intent": reviewed.intent,
            "status": "one_check" if choice is not None else "needs_clarification",
            "next_check": choice if choice is not None else _CLARIFY[reviewed.intent],
            "evidence": "noneAdmitted", "action_authorized": False,
        }},
    })
    yield f"id: {turn_id}:1\nevent: final_turn\ndata: {frame.model_dump_json()}\n\n"
