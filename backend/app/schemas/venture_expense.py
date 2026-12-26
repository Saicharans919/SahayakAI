"""Closed signed-in selected expense wire. No owner or generic ledger authority."""
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, Field, field_validator, model_validator

from app.schemas.venture_creation import utc_value
from app.schemas.venture_selection import VentureClosed, VentureConfirmation, VentureId
from app.services.blueprint import venture_expense_preview as reviewed
from app.services.blueprint.venture_attribution import ScopeRef


def _utc(value: str) -> str:
    utc_value(value)
    return value


def _amount(value: str) -> str:
    if reviewed.AMOUNT_PATTERN.fullmatch(value) is None or Decimal(value) <= 0:
        raise ValueError("canonical positive amount required")
    return value


ExpenseUTC = Annotated[str, Field(min_length=20,max_length=27,
    pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{6})?Z$",
    json_schema_extra={"format":"date-time"}),AfterValidator(_utc)]
ExpenseAmount = Annotated[str, Field(min_length=4,max_length=13,
    pattern=r"^(?:0|[1-9][0-9]{0,9})\.[0-9]{2}$"),AfterValidator(_amount)]
ExpenseOperation = Annotated[str,Field(min_length=38,max_length=38,pattern=r"^vexp1_[0-9a-f]{32}$")]
ExpenseAction = Annotated[str,Field(min_length=41,max_length=41,pattern=r"^vexpact1_[0-9a-f]{32}$")]
ExpenseTag = Annotated[str,Field(min_length=64,max_length=64,pattern=r"^[0-9a-f]{64}$")]
ExpenseOverage = Annotated[str,Field(min_length=4,max_length=21,pattern=r"^(?:0|[1-9][0-9]{0,17})\.[0-9]{2}$")]


class VentureExpenseScope(VentureClosed):
    venture_id: VentureId
    selection_id: VentureId
    version: Literal[1]

    @field_validator("version",mode="before")
    @classmethod
    def exact_version(cls,v):
        if type(v) is not int or v!=1:
            raise ValueError("active revision required")
        return v

    def domain(self) -> ScopeRef:
        return ScopeRef(UUID(self.venture_id),UUID(self.selection_id),self.version)


class VentureExpenseDraft(VentureClosed):
    scope: VentureExpenseScope
    revision: Annotated[int,Field(ge=1,le=9_007_199_254_740_991)]
    amount: ExpenseAmount
    item: Annotated[str,Field(min_length=1,max_length=120)]
    note: Annotated[str,Field(min_length=1,max_length=240)] | None
    counterparty: Annotated[str,Field(min_length=1,max_length=120)] | None

    @field_validator("revision",mode="before")
    @classmethod
    def exact_revision(cls,v):
        if type(v) is not int:
            raise ValueError("exact draft revision required")
        return v

    def domain(self) -> reviewed.ExpenseDraft:
        return reviewed.ExpenseDraft(self.scope.domain(),self.revision,self.amount,self.item,self.note,self.counterparty)

    @model_validator(mode="after")
    def valid_review_draft(self):
        if not reviewed.valid_draft(self.domain()):
            raise ValueError("invalid expense draft")
        return self


class VentureExpensePreview(VentureClosed):
    draft: VentureExpenseDraft
    operation_id: ExpenseOperation
    action_id: ExpenseAction
    expires_at: ExpenseUTC
    tag: ExpenseTag

    def domain(self) -> reviewed.SignedExpensePreview:
        return reviewed.SignedExpensePreview(self.draft.domain(),self.operation_id,self.action_id,utc_value(self.expires_at),self.tag)

    @model_validator(mode="after")
    def exact_preview_shape(self):
        if not reviewed._valid_preview(self.domain()):
            raise ValueError("invalid signed expense review")
        return self


class VentureExpenseCommitRequest(VentureConfirmation):
    preview: VentureExpensePreview


class VentureExpenseStatusRequest(VentureClosed):
    preview: VentureExpensePreview


class VentureExpenseOwnerBudget(VentureClosed):
    # This is the owner's reviewed-cap comparison, NOT available cash,
    # venture allowance, affordability or permission to spend.
    state: Literal["review_needed","within_reviewed_cap","over_reviewed_cap","not_recomputed"]
    over_limit_by: ExpenseOverage | None

    @model_validator(mode="after")
    def exact_advisory_state(self):
        if self.state in ("review_needed","not_recomputed"):
            valid=self.over_limit_by is None
        elif self.state=="within_reviewed_cap":
            valid=self.over_limit_by=="0.00"
        else:
            valid=self.over_limit_by is not None and Decimal(self.over_limit_by)>0
        if not valid:
            raise ValueError("invalid advisory budget witness")
        return self


class VentureExpensePreviewReady(VentureClosed):
    status: Literal["ready"]="ready"
    preview: VentureExpensePreview
    owner_budget: VentureExpenseOwnerBudget


class VentureExpenseReceipt(VentureClosed):
    scope: VentureExpenseScope
    operation_id: ExpenseOperation
    transaction_id: VentureId
    amount: ExpenseAmount
    deduplicated: bool
    owner_budget: VentureExpenseOwnerBudget


class VentureExpenseRecorded(VentureClosed):
    status: Literal["recorded"]="recorded"
    receipt: VentureExpenseReceipt


class VentureExpenseObserved(VentureClosed):
    status: Literal["observed"]="observed"
    receipt: VentureExpenseReceipt
