"""Closed opt-in review of founder-authored first-lot alternatives, not a payment or sales forecast."""
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.domain import ProfileBasisReference
from app.services.blueprint.decision_context import Paise

Units=Annotated[int,Field(strict=True,ge=1,le=500)]
Version=Annotated[int,Field(strict=True,ge=1,le=9_007_199_254_740_991)]
Day=Annotated[str,Field(min_length=10,max_length=10,pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")]
RequiredMinutes=Annotated[int,Field(strict=True,ge=1,le=720000)]
AvailableMinutes=Annotated[int,Field(strict=True,ge=0,le=720000)]
Goal=Literal["compare","reduce_upfront","keep_original_if_possible","avoid_spend"]
Source=Literal["quote_not_paid","already_paid","estimate_only","unsure"]
CashBasis=Literal["not_confirmed","different_or_unknown_day","matched"]
Next=Literal["review_paid_record","seek_current_terms","check_smaller_quote","verify_original_cash","verify_smaller_cash",
    "review_original_quote","review_smaller_quote","seek_terms_or_pause","check_capacity_or_margin","pause_no_spend"]
Caveat=Literal["paid_report_not_receipt","estimate_not_due_quote","lower_cost_not_affordability","ceiling_not_cash",
    "reported_cash_not_approval","excess_or_gap_not_loan_request","cash_not_viability","no_verified_demand"]
Question=Literal["paid_record_review","original_quote_due","original_due_date","original_set_aside","smaller_quote","smaller_due_date",
    "smaller_set_aside","original_capacity","original_margin","smaller_capacity","smaller_margin","next_reduced_terms","rework_constraints","market_evidence"]
CeilingRelation=Literal["above_owner_ceiling","not_above_owner_ceiling_only","not_applicable_paid"]
CashRelation=Literal["covered_by_reported_set_aside_only","short_by_reported_set_aside","unknown","not_due_reported_paid","not_a_due_quote"]
TimeRelation=Literal["fits_reported_estimate","short_reported_estimate","unknown"]
MarginRelation=Literal["nonnegative_reported_estimate","negative_reported_estimate","unknown"]

class Closed(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True,frozen=True)

def exact_true(value:object)->object:
    if value is not True:raise ValueError("explicit confirmation required")
    return value

def valid_day(value:str|None)->str|None:
    if value is not None:date.fromisoformat(value)
    return value

class LotOriginalReport(Closed):
    mode:Literal["actual","hypothetical"]
    source:Source
    paise:Paise
    due:Day|None
    _day=field_validator("due")(valid_day)

    @model_validator(mode="after")
    def scoped_source(self):
        if self.mode=="hypothetical" and self.source!="estimate_only":raise ValueError("hypothetical is not a payable quote")
        if self.source!="quote_not_paid" and self.due is not None:raise ValueError("only reported due quote has a payment date")
        return self

class LotSmallerReport(Closed):
    units:Units
    original_units:Units
    paise:Paise
    due:Day|None
    same_scope:Literal[True]
    fresh_quote:Literal[True]
    _confirm=field_validator("same_scope","fresh_quote",mode="before")(exact_true)
    _day=field_validator("due")(valid_day)

class LotSetAsideReport(Closed):
    paise:Paise
    on:Day
    for_original:bool
    for_smaller:bool
    affirmed:Literal[True]
    mutually_exclusive:Literal[True]
    _confirm=field_validator("affirmed","mutually_exclusive",mode="before")(exact_true)
    _day=field_validator("on")(valid_day)

class LotCapacityReport(Closed):
    required_minutes:RequiredMinutes
    available_minutes:AvailableMinutes

class LotMarginReport(Closed):
    projected_gross_paise:Paise
    stated_direct_cost_paise:Paise

class LotEstimateConstraints(Closed):
    capacity:LotCapacityReport|None
    margin:LotMarginReport|None

class LotPairConstraints(Closed):
    original:LotEstimateConstraints
    alternative:LotEstimateConstraints|None

class LotDecisionRequestV2(Closed):
    version:Literal["lot_decision_v2"]
    purpose:Literal["compare_reviewed_batch"]
    confirmed:Literal[True]
    expected_profile_basis:ProfileBasisReference
    goal:Goal
    original:LotOriginalReport
    alternative:LotSmallerReport|None
    set_aside:LotSetAsideReport|None
    cash_basis:CashBasis
    constraints:LotPairConstraints
    _confirm=field_validator("confirmed",mode="before")(exact_true)

    @model_validator(mode="after")
    def decision_scope(self):
        original,alt,cash=self.original,self.alternative,self.set_aside
        if alt is not None and (original.source=="already_paid" or alt.units>=alt.original_units or alt.paise>=original.paise):
            raise ValueError("not an independently smaller reported quote")
        if alt is None and self.constraints.alternative is not None:
            raise ValueError("no separate alternative reviewed")
        if (self.cash_basis=="matched")!=(cash is not None):
            raise ValueError("only matched held cash may be supplied")
        if cash is not None:
            if not (cash.for_original or cash.for_smaller):raise ValueError("held cash must be scoped")
            if cash.for_original and (original.source!="quote_not_paid" or original.due!=cash.on):
                raise ValueError("cash not scoped to original due date")
            if cash.for_smaller and (alt is None or alt.due!=cash.on):
                raise ValueError("cash not scoped to smaller due date")
        return self

class LotCeilingBasis(Closed):
    review_ref:Annotated[str,Field(pattern=r"^ceiling_[a-f0-9]{32}$")]
    version:Version

class LotProjection(Closed):
    paise:Paise
    due:Day|None
    ceiling_relation:CeilingRelation
    excess_above_ceiling_paise:Paise|None
    cash_relation:CashRelation
    cash_gap_paise:Paise|None
    time_relation:TimeRelation
    margin_relation:MarginRelation

class LotOriginalProjection(LotProjection):
    source:Source

class LotSmallerProjection(LotProjection):
    source:Literal["new_smaller_quote"]
    units:Units
    original_units:Units

class LotDecisionOption(Closed):
    next_check:Next
    counterargument:Caveat
    question:Question

class LotDecisionPreviewV2(Closed):
    version:Literal["lot_decision_v2"]
    profile_basis:ProfileBasisReference
    ceiling_basis:LotCeilingBasis
    goal:Goal
    comparison_basis:Literal["owner_business_spending_ceiling_before_expenses_or_allocation"]
    venture_headroom:Literal["unknown_no_venture_attribution"]
    verified_market_evidence:Literal["none_admitted"]
    evidence:Literal["founder_report_only"]
    action_authorized:Literal[False]
    original:LotOriginalProjection
    alternative:LotSmallerProjection|None
    recommendation:LotDecisionOption
    alternatives:Annotated[tuple[LotDecisionOption,...],Field(max_length=6)]
    unknowns:Annotated[tuple[Question,...],Field(max_length=14)]
    reasoning:Literal["safe_deterministic","injected_candidate"]
