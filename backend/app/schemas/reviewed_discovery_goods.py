"""Reviewed prerequisites for one tangible item. This is not inventory or a market listing."""
from typing import Literal

from pydantic import field_validator

from app.schemas.reviewed_discovery import Answer, Language
from app.schemas.reviewed_discovery_offer import Reach, _ClosedOffer

GoodsBasis = Literal["counted_matching_stock","matched_supplier_offer","supplier_lead","none","unknown"]
GoodsDimension = Literal["can_make","make_materials","make_time","make_handover","make_buyer_reach",
    "resale_basis","resale_time","resale_handover","resale_buyer_reach"]
GoodsQuestion = Literal["item_shape","can_make","make_materials","make_time","make_handover","make_buyer_reach",
    "resale_basis","resale_time","resale_handover","resale_buyer_reach"]
GoodsTest = Literal["scope_one_made_item","ask_if_made_item_wanted","review_one_stock_item","ask_if_stock_item_wanted",
    "check_supplier_item_terms","ask_supplier_about_item"]
GoodsNext = Literal["outside_scope","clarify_shape","compare_goods","test_make","test_resale","clarify_constraints","neither_now"]

class DiscoveryGoodsRequest(_ClosedOffer):
    version: Literal["discovery_goods_v3"]
    purpose: Literal["compare_goods_offer_hypotheses"]
    confirmed: Literal[True]
    language: Language
    item_shape: Literal["tangible_item","outside","unknown"]
    can_make: Answer
    make_materials: Answer
    make_time: Answer
    make_handover: Answer
    make_buyer_reach: Reach
    resale_basis: GoodsBasis
    resale_time: Answer
    resale_handover: Answer
    resale_buyer_reach: Reach

    @field_validator("confirmed", mode="before")
    @classmethod
    def exact_confirmation(cls, value: object) -> object:
        if value is not True:
            raise ValueError("Current explicit confirmation is required.")
        return value

class DiscoveryGoodsOption(_ClosedOffer):
    route: Literal["make_to_order","resell_item"]
    state: Literal["scope_item","ask_interest","verify_supplier","ask_supplier","blocked","unknown"]
    blocked_by: tuple[GoodsDimension,...]
    unknowns: tuple[GoodsDimension,...]
    next_test: GoodsTest | None

class DiscoveryGoodsResponse(_ClosedOffer):
    version: Literal["discovery_goods_v3"]
    language: Language
    evidence: Literal["founder_report_only"]
    action_authorized: Literal[False]
    options: tuple[DiscoveryGoodsOption,DiscoveryGoodsOption] | tuple[()]
    next: GoodsNext
    question: GoodsQuestion | None
