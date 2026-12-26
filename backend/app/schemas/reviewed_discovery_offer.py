"""Self-reported prerequisites for two service-shaped earning hypotheses, not a market assessment."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator

from app.schemas.reviewed_discovery import Answer, Language

Reach = Literal["requested_help","reachable_not_asked","no_one_reachable","unknown"]
OfferDimension = Literal["can_deliver","delivery_time","delivery_assets","buyer_reach","can_guide","guidance_time","guidance_assets","learner_reach"]
OfferTest = Literal["scope_one_deliverable","ask_if_task_help_wanted","scope_one_guided_step","ask_if_guidance_wanted"]
OfferQuestion = Literal["task_shape","can_deliver","delivery_time","delivery_assets","buyer_reach","can_guide","guidance_time","guidance_assets","learner_reach"]
OfferNext = Literal["outside_scope","clarify_shape","compare_offers","test_delivery","test_guidance","clarify_constraints","neither_now"]

class _ClosedOffer(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)

class DiscoveryOfferRequest(_ClosedOffer):
    version: Literal["discovery_offer_v2"]
    purpose: Literal["compare_service_offer_hypotheses"]
    confirmed: Literal[True]
    language: Language
    task_shape: Literal["service_task","outside","unknown"]
    can_deliver: Answer
    delivery_time: Answer
    delivery_assets: Answer
    buyer_reach: Reach
    can_guide: Answer
    guidance_time: Answer
    guidance_assets: Answer
    learner_reach: Reach

    @field_validator("confirmed", mode="before")
    @classmethod
    def exact_confirmation(cls, value: object) -> object:
        if value is not True:
            raise ValueError("Current explicit confirmation is required.")
        return value

class DiscoveryOfferOption(_ClosedOffer):
    route: Literal["deliver_task","guide_one_step"]
    state: Literal["scope_offer","ask_interest","blocked","unknown"]
    blocked_by: tuple[OfferDimension,...]
    unknowns: tuple[OfferDimension,...]
    next_test: OfferTest | None

class DiscoveryOfferResponse(_ClosedOffer):
    version: Literal["discovery_offer_v2"]
    language: Language
    evidence: Literal["founder_report_only"]
    action_authorized: Literal[False]
    options: tuple[DiscoveryOfferOption,DiscoveryOfferOption] | tuple[()]
    next: OfferNext
    question: OfferQuestion | None
