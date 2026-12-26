"""Two explicitly selected, tangible-item earning hypotheses; never a sales or purchase authority."""
from typing import Literal

from app.schemas.reviewed_discovery_goods import (
    DiscoveryGoodsOption,
    DiscoveryGoodsRequest,
    DiscoveryGoodsResponse,
    GoodsDimension,
    GoodsNext,
    GoodsQuestion,
    GoodsTest,
)
from app.services.cofounder.option_prerequisites import nearest_question, prerequisites

_MAKE: tuple[GoodsDimension,...] = ("can_make","make_materials","make_time","make_handover","make_buyer_reach")
_RESALE: tuple[GoodsDimension,...] = ("resale_basis","resale_time","resale_handover","resale_buyer_reach")

def _project(report: DiscoveryGoodsRequest, route: Literal["make_to_order","resell_item"]) -> DiscoveryGoodsOption:
    is_make=route=="make_to_order"
    fields=_MAKE if is_make else _RESALE
    blocked,unknown=prerequisites(report,fields)
    state: Literal["scope_item","ask_interest","verify_supplier","ask_supplier","blocked","unknown"]
    test: GoodsTest|None=None
    if blocked: state="blocked"
    elif unknown: state="unknown"
    elif not is_make and report.resale_basis=="matched_supplier_offer":
        # Matching offer terms still are not a counted, usable item.
        state="verify_supplier";test="check_supplier_item_terms"
    elif not is_make and report.resale_basis=="supplier_lead":
        state="ask_supplier";test="ask_supplier_about_item"
    else:
        asked=(report.make_buyer_reach if is_make else report.resale_buyer_reach)=="requested_help"
        state="scope_item" if asked else "ask_interest"
        test=("scope_one_made_item" if asked else "ask_if_made_item_wanted") if is_make else (
            "review_one_stock_item" if asked else "ask_if_stock_item_wanted")
    return DiscoveryGoodsOption(route=route,state=state,blocked_by=blocked,unknowns=unknown,next_test=test)

def compare_goods(report: DiscoveryGoodsRequest) -> DiscoveryGoodsResponse:
    def packet(options:tuple[DiscoveryGoodsOption,DiscoveryGoodsOption]|tuple[()], move:GoodsNext, question:GoodsQuestion|None):
        return DiscoveryGoodsResponse(version="discovery_goods_v3",language=report.language,evidence="founder_report_only",
            action_authorized=False,options=options,next=move,question=question)
    if report.item_shape=="outside":
        return packet((),"outside_scope",None)
    if report.item_shape=="unknown":
        return packet((),"clarify_shape","item_shape")
    make,resale=_project(report,"make_to_order"),_project(report,"resell_item")
    rows=(make,resale)
    ready=[row for row in rows if row.next_test is not None]
    question=nearest_question(row.unknowns for row in rows if row.state=="unknown")
    if len(ready)==2:move="compare_goods"
    elif ready:move="test_make" if ready[0].route=="make_to_order" else "test_resale"
    elif question is not None:move="clarify_constraints"
    else:move="neither_now"
    return packet(rows,move,question)
