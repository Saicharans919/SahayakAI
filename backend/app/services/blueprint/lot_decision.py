"""Versioned, model-neutral batch review. Candidate choices can rank only issued reversible checks."""
import asyncio
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal, Protocol
from uuid import uuid4

from app.schemas.domain import ProfileBasisReference
from app.schemas.lot_decision import (
    CashRelation,
    Caveat,
    CeilingRelation,
    Goal,
    LotCeilingBasis,
    LotDecisionOption,
    LotDecisionPreviewV2,
    LotDecisionRequestV2,
    LotEstimateConstraints,
    LotOriginalProjection,
    LotSetAsideReport,
    LotSmallerProjection,
    MarginRelation,
    Next,
    Question,
    TimeRelation,
)
from app.services.gateways.interfaces import strict_founder_json


@dataclass(frozen=True,slots=True)
class PreparedLotDecision:
    profile_basis:ProfileBasisReference
    ceiling_basis:LotCeilingBasis
    goal:Goal
    original:LotOriginalProjection
    alternative:LotSmallerProjection|None
    options:tuple[LotDecisionOption,...] # deterministic order, preferred first
    unknowns:tuple[Question,...]

@dataclass(frozen=True,slots=True)
class LotCandidateOption:
    ref:str
    next_check:Next
    counterargument_ref:str
    counterargument:Caveat
    question_ref:str
    question:Question

@dataclass(frozen=True,slots=True)
class LotCandidatePacket:
    version:int
    goal:Goal
    options:tuple[LotCandidateOption,...]

class LotDecisionCandidate(Protocol):
    async def __call__(self, packet:LotCandidatePacket, /)->bytes:...

LiteralReason=Literal["safe_deterministic","injected_candidate"]

def get_lot_decision_candidate()->LotDecisionCandidate|None:
    """No provider is configured. A caller may explicitly inject a synthetic candidate."""
    return None

def _relations(amount:int,ceiling:int,due_quote:bool,paid:bool,cash:LotSetAsideReport|None,cash_for_leg:bool,
        conditions:LotEstimateConstraints|None):
    cap:CeilingRelation="not_applicable_paid" if paid else "above_owner_ceiling" if amount>ceiling else "not_above_owner_ceiling_only"
    excess=amount-ceiling if cap=="above_owner_ceiling" else None
    available:CashRelation
    gap=None
    if paid:available="not_due_reported_paid"
    elif not due_quote:available="not_a_due_quote"
    elif cash is None or not cash_for_leg:available="unknown"
    else:
        gap=max(0,amount-cash.paise)
        available="short_by_reported_set_aside" if gap else "covered_by_reported_set_aside_only"
    time:TimeRelation="unknown"
    margin:MarginRelation="unknown"
    if conditions is not None:
        if conditions.capacity is not None:
            c=conditions.capacity
            time="fits_reported_estimate" if c.required_minutes<=c.available_minutes else "short_reported_estimate"
        if conditions.margin is not None:
            m=conditions.margin
            margin="nonnegative_reported_estimate" if m.projected_gross_paise>=m.stated_direct_cost_paise else "negative_reported_estimate"
    return dict(ceiling_relation=cap,excess_above_ceiling_paise=excess,cash_relation=available,cash_gap_paise=gap,
        time_relation=time,margin_relation=margin)

def _cost_blocked(leg:LotOriginalProjection|LotSmallerProjection)->bool:
    return leg.ceiling_relation=="above_owner_ceiling" or leg.cash_relation=="short_by_reported_set_aside"

def _constraint_blocked(leg:LotOriginalProjection|LotSmallerProjection)->bool:
    return leg.time_relation=="short_reported_estimate" or leg.margin_relation=="negative_reported_estimate"

def prepare_lot_decision(request:LotDecisionRequestV2,profile:ProfileBasisReference,ceiling_version:int,
        witnessed_ceiling_inr:Decimal)->PreparedLotDecision:
    """Synchronous calculation while a canonical owner witness is current.
    Nothing passed to a candidate later contains an owner/profile/ceiling ID, amounts, dates or raw text.
    """
    ceiling=int(witnessed_ceiling_inr.scaleb(2))
    b=request.original;cash=request.set_aside
    original=LotOriginalProjection(source=b.source,paise=b.paise,due=b.due,**_relations(
        b.paise,ceiling,b.source=="quote_not_paid",b.source=="already_paid",cash,
        bool(cash and cash.for_original),request.constraints.original))
    a=request.alternative
    alternative=LotSmallerProjection(source="new_smaller_quote",units=a.units,original_units=a.original_units,paise=a.paise,due=a.due,
        **_relations(a.paise,ceiling,True,False,cash,bool(cash and cash.for_smaller),request.constraints.alternative)) if a is not None else None
    unknowns:list[Question]=[]
    def unknown(code:Question):
        if code not in unknowns:unknowns.append(code)
    if b.source=="already_paid":
        unknown("paid_record_review")
    else:
        if b.source!="quote_not_paid":unknown("original_quote_due")
        elif b.due is None:unknown("original_due_date")
        elif original.cash_relation=="unknown":unknown("original_set_aside")
        if original.time_relation=="unknown":unknown("original_capacity")
        if original.margin_relation=="unknown":unknown("original_margin")
        if alternative is None:unknown("smaller_quote")
        else:
            if alternative.due is None:unknown("smaller_due_date")
            elif alternative.cash_relation=="unknown":unknown("smaller_set_aside")
            if alternative.time_relation=="unknown":unknown("smaller_capacity")
            if alternative.margin_relation=="unknown":unknown("smaller_margin")
        if alternative is not None and (_cost_blocked(original) or _cost_blocked(alternative)):
            unknown("next_reduced_terms")
        if _constraint_blocked(original) or (alternative is not None and _constraint_blocked(alternative)):unknown("rework_constraints")
    unknown("market_evidence")
    options:list[LotDecisionOption]=[]
    def option(next_check:Next,caveat:Caveat,question:Question):
        # Trusted closed catalog only. Each question corresponds to a distinct unresolved fact.
        assert question in unknowns
        if all(o.next_check!=next_check for o in options):
            options.append(LotDecisionOption(next_check=next_check,counterargument=caveat,question=question))
    def first(*questions:Question)->Question:
        return next(q for q in questions if q in unknowns)
    def cost_hold():
        option("seek_terms_or_pause","excess_or_gap_not_loan_request","smaller_quote" if alternative is None else "next_reduced_terms")
    def constraint_hold():
        option("check_capacity_or_margin","cash_not_viability","rework_constraints")
    if b.source=="already_paid":
        option("review_paid_record","paid_report_not_receipt","paid_record_review")
        default:Next="review_paid_record"
    else:
        # Each unsafe or incomplete leg gets its own deterministic reversible check.
        if b.source!="quote_not_paid":
            option("seek_current_terms","estimate_not_due_quote","original_quote_due")
            original_next:Next="seek_current_terms"
            if _cost_blocked(original):cost_hold()
            if _constraint_blocked(original):constraint_hold()
        elif _constraint_blocked(original):
            constraint_hold();original_next="check_capacity_or_margin"
            if _cost_blocked(original):cost_hold()
        elif _cost_blocked(original):
            cost_hold();original_next="seek_terms_or_pause"
        elif original.cash_relation=="unknown":
            option("verify_original_cash","ceiling_not_cash",first("original_due_date","original_set_aside"))
            original_next="verify_original_cash"
        else:
            option("review_original_quote","reported_cash_not_approval",first("original_capacity","original_margin","market_evidence"))
            original_next="review_original_quote"
        smaller_next:Next|None=None
        if alternative is None:
            option("check_smaller_quote","lower_cost_not_affordability","smaller_quote")
            if b.source=="quote_not_paid" and _cost_blocked(original):original_next="check_smaller_quote"
        elif _constraint_blocked(alternative):
            constraint_hold()
            if _cost_blocked(alternative):cost_hold()
        elif _cost_blocked(alternative):
            cost_hold()
        else:
            # Reviewing a newly quoted lower lot is not acceptance. Unknown funds
            # stay explicit; a separate verify-funds priority is also permissible.
            option("review_smaller_quote","lower_cost_not_affordability",first(
                "smaller_due_date","smaller_set_aside","smaller_capacity","smaller_margin","market_evidence"))
            smaller_next="review_smaller_quote"
            if alternative.cash_relation=="unknown":
                option("verify_smaller_cash","ceiling_not_cash",first("smaller_due_date","smaller_set_aside"))
        default=original_next
        if smaller_next is not None and (request.goal=="reduce_upfront" or _constraint_blocked(original) or _cost_blocked(original)
            or (request.goal=="compare" and b.source!="quote_not_paid")):
            default=smaller_next
        elif request.goal=="reduce_upfront" and alternative is None and b.source=="quote_not_paid":
            default="check_smaller_quote"
    option("pause_no_spend","no_verified_demand","market_evidence")
    if request.goal=="avoid_spend":default="pause_no_spend"
    chosen=next(o for o in options if o.next_check==default)
    ordered=(chosen,*(o for o in options if o.next_check!=chosen.next_check))
    assert len(ordered)<=7
    # A fresh review marker, not a cap row ID or an enduring permission.
    basis=LotCeilingBasis(review_ref="ceiling_"+uuid4().hex,version=ceiling_version)
    return PreparedLotDecision(profile,basis,request.goal,original,alternative,ordered,tuple(unknowns))

async def choose_lot_decision(prepared:PreparedLotDecision,candidate:LotDecisionCandidate|None=None)->LotDecisionPreviewV2:
    """After the owner transaction exits. A candidate may choose only an already issued option.
    Invalid, forged, stale, overlong or unparseable outputs have no effect on the safe default.
    """
    chosen=prepared.options[0];reasoning:LiteralReason="safe_deterministic"
    if candidate is not None and prepared.goal!="avoid_spend" and sum(o.next_check!="pause_no_spend" for o in prepared.options)>1:
        issued:dict[tuple[str,str,str],LotDecisionOption]={}
        handles=[]
        for o in prepared.options:
            refs=tuple("ref_"+uuid4().hex for _ in range(3))
            issued[refs]=o
            handles.append(LotCandidateOption(refs[0],o.next_check,refs[1],o.counterargument,refs[2],o.question))
        if len(issued)==len(handles):
            try:
                # Inline await only, bounded duration, no detached task, retry or provider factory.
                body=strict_founder_json(await asyncio.wait_for(candidate(LotCandidatePacket(1,prepared.goal,tuple(handles))),timeout=1.0),1024)
                if set(body)=={"priority_ref","counterargument_ref","unknown_ref"}:
                    key=(body["priority_ref"],body["counterargument_ref"],body["unknown_ref"])
                    if all(type(x) is str for x in key) and key in issued:
                        chosen=issued[key];reasoning="injected_candidate"
            except Exception:
                pass # cancellation propagates; untrusted data never becomes a response or a log
    return LotDecisionPreviewV2(version="lot_decision_v2",profile_basis=prepared.profile_basis,
        ceiling_basis=prepared.ceiling_basis,goal=prepared.goal,
        comparison_basis="owner_business_spending_ceiling_before_expenses_or_allocation",venture_headroom="unknown_no_venture_attribution",
        verified_market_evidence="none_admitted",evidence="founder_report_only",action_authorized=False,
        original=prepared.original,alternative=prepared.alternative,recommendation=chosen,
        alternatives=tuple(o for o in prepared.options if o.next_check!=chosen.next_check),unknowns=prepared.unknowns,reasoning=reasoning)

