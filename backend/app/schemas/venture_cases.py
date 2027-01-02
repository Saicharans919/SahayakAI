"""Strict Pydantic v2 schemas for multi-venture isolated cases (DATA-02, CASE-01..04)."""

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool

from app.schemas.decision_receipt import ReceiptLanguage, ScenarioEstimateRequest
from app.schemas.domain import OrderLedgerProjectionResponse, OrderResponse

VentureEntryMode = Literal["challenge_idea", "discover_skill", "existing_operator"]
VentureCaseStatus = Literal["active", "paused", "revoked"]


class VentureCaseCreateRequest(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    entry_mode: VentureEntryMode = "challenge_idea"
    business_category: str = Field(default="custom", min_length=1, max_length=40)
    work_place: str | None = Field(default=None, max_length=120)
    sell_place: str | None = Field(default=None, max_length=120)
    channel: str | None = Field(default=None, max_length=80)
    authored_text: str | None = Field(default=None, max_length=2000)
    confirmed_facts: dict[str, Any] = Field(default_factory=dict)


class VentureCaseUpdateRequest(BaseModel):
    expected_case_revision: int = Field(ge=1)
    label: str | None = Field(default=None, min_length=1, max_length=80)
    entry_mode: VentureEntryMode | None = None
    business_category: str | None = Field(default=None, min_length=1, max_length=40)
    status: VentureCaseStatus | None = None
    work_place: str | None = Field(default=None, max_length=120)
    sell_place: str | None = Field(default=None, max_length=120)
    channel: str | None = Field(default=None, max_length=80)
    authored_text: str | None = Field(default=None, max_length=2000)
    # Merged into existing confirmed_facts_json so unrelated facts/skills/buyer notes survive
    confirmed_facts_patch: dict[str, Any] | None = None


class VentureCaseRevokeScopeRequest(BaseModel):
    expected_case_revision: int = Field(ge=1)
    withdrawn_dependency_ids: list[str] = Field(default_factory=list, max_length=50)
    reason: str = Field(default="founder_revoked_scope", min_length=1, max_length=240)
    next_status: Literal["paused", "revoked"] | None = None


class VentureCaseResponse(BaseModel):
    id: UUID
    venture_id: UUID
    label: str
    entry_mode: VentureEntryMode
    business_category: str
    status: VentureCaseStatus
    case_revision: int
    work_place: str | None = None
    sell_place: str | None = None
    channel: str | None = None
    authored_text: str | None = None
    confirmed_facts: dict[str, Any] = Field(default_factory=dict)
    withdrawn_dependencies: list[dict[str, Any]] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class VentureCaseListResponse(BaseModel):
    cases: list[VentureCaseResponse]


class VentureQuoteCreateRequest(BaseModel):
    quote_code: str = Field(min_length=1, max_length=80)
    label: str = Field(min_length=1, max_length=160)
    amount_paise: int = Field(ge=0)
    unit_label: str | None = Field(default=None, max_length=40)
    moq_packs: int | None = Field(default=None, ge=1)
    scope_district: str | None = Field(default=None, max_length=80)
    issued_on: date | None = None
    expires_on: date | None = None
    required: bool = True


class VentureQuoteWithdrawRequest(BaseModel):
    reason: str = Field(default="quote_withdrawn", min_length=1, max_length=240)


class VentureQuoteResponse(BaseModel):
    id: UUID
    venture_id: UUID
    quote_code: str
    label: str
    amount_paise: int
    unit_label: str | None = None
    moq_packs: int | None = None
    scope_district: str | None = None
    issued_on: date
    expires_on: date | None = None
    required: bool
    status: Literal["active", "withdrawn", "expired"]
    effective_status: Literal["active", "withdrawn", "expired"]
    withdrawn_at: datetime | None = None
    withdrawn_reason: str | None = None
    created_at: datetime


class VentureQuoteListResponse(BaseModel):
    quotes: list[VentureQuoteResponse]


class VentureDecisionReceiptRequest(BaseModel):
    language_code: ReceiptLanguage = "te"
    as_of: date | None = None
    policy_facts: dict[str, Any] = Field(default_factory=dict)
    policy_rule_codes: list[str] = Field(default_factory=list, max_length=25)
    include_category_rules: bool = False
    scenario: ScenarioEstimateRequest | None = None


class VentureOrderLinkRequest(BaseModel):
    """Explicitly attribute one existing order; never create or modify it."""

    model_config = ConfigDict(extra="forbid")
    order_id: UUID
    expected_case_revision: int = Field(ge=1, strict=True)
    expected_order_version: int = Field(ge=1, strict=True)
    founder_confirmed: StrictBool


class VentureOrderCreateRequest(BaseModel):
    """One founder-reviewed confirmed customer order, with no payment or stock mutation."""

    model_config = ConfigDict(extra="forbid")
    expected_case_revision: int = Field(ge=1, strict=True)
    founder_confirmed: StrictBool
    operation_id: UUID
    customer_label: str = Field(min_length=1, max_length=120)
    item: str = Field(min_length=1, max_length=160)
    quantity: int = Field(ge=1, le=500, strict=True)
    unit: str = Field(min_length=1, max_length=30)
    total_paise: int = Field(ge=1, le=99_999_999, strict=True)
    scheduled_for: date


class VentureOrderCreateResponse(BaseModel):
    venture_id: UUID
    linked_case_revision: int
    order: OrderResponse
    already_linked: bool


class VentureOrderChoice(BaseModel):
    order_id: UUID
    customer_label: str
    scheduled_for: date | None
    order_status: str
    order_version: int
    linked_case_revision: int | None


class VentureOrderWorkspaceResponse(BaseModel):
    venture_id: UUID
    case_revision: int
    linked_orders: list[VentureOrderChoice]
    available_orders: list[VentureOrderChoice]
    limited: bool


class VentureOrderLinkResponse(BaseModel):
    venture_id: UUID
    order_id: UUID
    linked_case_revision: int
    already_linked: bool


class VentureLinkedMaterialLine(BaseModel):
    """Admitted recorded output line; never a stock reservation or recipe."""

    line_index: int
    item: str
    unit: str
    quantity: str


class VentureLinkedOrderDetail(BaseModel):
    """One owner-scoped linked order and its actual append-only ledger projection."""

    venture_id: UUID
    case_revision: int
    order: VentureOrderChoice
    ledger_basis: Literal["event_ledger", "legacy_payment_fields_held", "projection_held"]
    projection: OrderLedgerProjectionResponse | None
    material_lines: list[VentureLinkedMaterialLine]
