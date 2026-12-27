"""Canonical Blueprint v3 Decision Receipt v1 & Scenario Estimate wire schemas (REASON-04 / MATH-01..03)."""

from datetime import date
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

DecisionVerdict = Literal[
    "go",
    "caution",
    "hold",
    "do_not_spend",
    "needs_more_facts",
]

ReceiptLanguage = Literal["te", "hi", "en"]


class DecisionFactItem(BaseModel):
    key: str = Field(min_length=1, max_length=80)
    label: str = Field(min_length=1, max_length=200)
    value: str = Field(min_length=1, max_length=240)
    source: Literal["founder_stated", "ledger_recorded", "reviewed_evidence"] = "founder_stated"


class DecisionMissingFact(BaseModel):
    key: str = Field(min_length=1, max_length=80)
    question: str = Field(min_length=1, max_length=240)
    why_it_matters: str = Field(min_length=1, max_length=240)


class DecisionCalculationLine(BaseModel):
    label: str = Field(min_length=1, max_length=160)
    amount_paise: int | None = None
    display_value: str = Field(min_length=1, max_length=120)
    engine_source: Literal[
        "blueprint_cash",
        "dated_cash",
        "finance_engine",
        "moq_converter",
    ] = "blueprint_cash"


class DecisionEvidenceCitation(BaseModel):
    rule_or_source_code: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=200)
    source_url: str = Field(min_length=1, max_length=400)
    effective_from: date | None = None
    provenance_verified: bool = False
    status: Literal["verified", "unverified_lead", "stale_or_paused", "missing_facts"] = (
        "unverified_lead"
    )


class DecisionReceiptV1(BaseModel):
    schema_version: Literal["decision_receipt.v1"] = "decision_receipt.v1"
    verdict: DecisionVerdict
    summary: str = Field(min_length=1, max_length=600)
    confirmed_facts: list[DecisionFactItem] = Field(default_factory=list)
    missing_facts: list[DecisionMissingFact] = Field(default_factory=list)
    assumptions_labeled_as_examples: list[str] = Field(default_factory=list)
    calculations: list[DecisionCalculationLine] = Field(default_factory=list)
    risks_and_constraints: list[str] = Field(default_factory=list)
    evidence_citations: list[DecisionEvidenceCitation] = Field(default_factory=list)
    cheapest_safe_next_step: str = Field(min_length=1, max_length=300)
    approval_required: bool = True
    language_code: ReceiptLanguage = "te"


def enforce_decision_receipt_invariants(receipt: DecisionReceiptV1) -> DecisionReceiptV1:
    """Fail-closed guard on Decision Receipt v1 (REASON-04 / EVID-03).

    - Never allow `verdict="go"` when `missing_facts` is non-empty (downgrade to `needs_more_facts`).
    - Surface explicit risk notice whenever any evidence citation has `provenance_verified=False`.
    """
    verdict = receipt.verdict
    risks = list(receipt.risks_and_constraints)
    if receipt.missing_facts and verdict == "go":
        verdict = "needs_more_facts"
        note = "Missing required facts block a 'go' recommendation until confirmed."
        if note not in risks:
            risks.append(note)

    has_unverified = any(not c.provenance_verified for c in receipt.evidence_citations)
    if has_unverified:
        unverified_note = (
            "One or more policy/market citations are unverified leads and must be confirmed "
            "at the official portal or desk before spending."
        )
        if unverified_note not in risks:
            risks.append(unverified_note)
        if verdict == "go":
            verdict = "caution"

    return receipt.model_copy(
        update={
            "verdict": verdict,
            "risks_and_constraints": risks,
        }
    )


# --- Deterministic Scenario Estimate Wire Models (Blueprint v3 MATH-01/02/03) ---


class CashCeilingInputDTO(BaseModel):
    pool: Literal["includes_household", "business_only"] | None = None
    total_paise: int | None = Field(default=None, ge=0)
    reserve_paise: int | None = Field(default=None, ge=0)
    commitments_paise: int | None = Field(default=None, ge=0)
    already_deducted_paise: int = Field(default=0, ge=0)
    cap_paise: int | None = Field(default=None, ge=0)
    commitments_complete: bool = False


class BillPreviewInputDTO(BaseModel):
    bill_paise: int = Field(gt=0)
    kind: Literal["quote", "reported_paid", "unknown"] = "quote"
    balance_is_before_paid_bill: bool = False


class SalesSummaryInputDTO(BaseModel):
    units_sold: int = Field(ge=0)
    price_each_paise: int = Field(ge=0)
    cost_each_paise: int = Field(ge=0)
    fixed_paise: int | None = Field(default=None, ge=0)
    unpaid_paise: int | None = Field(default=None, ge=0)
    labour_accounted: bool = False
    delivery_accounted: bool = False


class DatedCashEventInputDTO(BaseModel):
    day_index: int = Field(ge=0, le=366)
    label: str = Field(min_length=1, max_length=120)
    kind: Literal["inflow", "outflow", "reserve_hold"]
    amount_paise: int = Field(ge=0)
    sequence: int = Field(default=0, ge=0)


class DatedCashScheduleInputDTO(BaseModel):
    opening_cash_paise: int
    events: list[DatedCashEventInputDTO] = Field(default_factory=list, max_length=100)
    outflows_before_inflows: bool = True


class MoqPurchaseInputDTO(BaseModel):
    required_quantity: Decimal = Field(gt=Decimal("0"))
    required_unit: str = Field(min_length=1, max_length=32)
    coverage_per_pack: Decimal = Field(gt=Decimal("0"))
    pack_unit: str = Field(min_length=1, max_length=32)
    price_per_pack_paise: int = Field(ge=0)
    moq_packs: int = Field(default=1, ge=1)
    pack_increment: int = Field(default=1, ge=1)
    available_cash_paise: int | None = Field(default=None, ge=0)


class ScenarioEstimateRequest(BaseModel):
    cash_ceiling: CashCeilingInputDTO | None = None
    bill_preview: BillPreviewInputDTO | None = None
    sales_summary: SalesSummaryInputDTO | None = None
    dated_cash: DatedCashScheduleInputDTO | None = None
    moq_purchase: MoqPurchaseInputDTO | None = None


class CashCeilingResultDTO(BaseModel):
    available_paise: int | None
    obligations_shortfall_paise: int | None
    reserve_deducted_paise: int | None
    new_commitments_deducted_paise: int | None
    missing_facts: list[str]
    provisional: bool


class BillPreviewResultDTO(BaseModel):
    bill_paise: int
    available_before_bill_paise: int | None
    gap_paise: int | None
    status: str
    next_step: str
    provisional: bool


class SalesSummaryResultDTO(BaseModel):
    revenue_paise: int
    unpaid_paise: int | None
    receipts_paise: int | None
    variable_cost_paise: int
    unit_contribution_paise: int
    contribution_paise: int
    surplus_after_stated_costs_paise: int | None
    break_even_units: int | None
    missing_facts: list[str]


class DatedCashStepDTO(BaseModel):
    day_index: int
    label: str
    kind: Literal["inflow", "outflow", "reserve_hold"]
    delta_paise: int
    balance_after_paise: int
    is_shortfall: bool


class DatedCashScheduleResultDTO(BaseModel):
    opening_cash_paise: int
    ending_balance_paise: int
    lowest_balance_paise: int
    lowest_balance_day: int | None
    has_shortfall: bool
    first_shortfall_day: int | None
    first_shortfall_event_label: str | None
    first_shortfall_paise: int
    peak_shortfall_paise: int
    minimum_extra_cash_needed_paise: int
    steps: list[DatedCashStepDTO]


class MoqPurchaseResultDTO(BaseModel):
    required_quantity_in_pack_unit: Decimal
    pack_unit: str
    packs_needed_before_moq: int
    packs_to_order: int
    moq_binding: bool
    excess_packs: int
    total_delivered_quantity: Decimal
    price_per_pack_paise: int
    total_cost_paise: int
    available_cash_paise: int | None
    cash_gap_paise: int | None
    within_budget: bool | None


class ScenarioEstimateResponse(BaseModel):
    saved: Literal[False] = False
    cash_ceiling: CashCeilingResultDTO | None = None
    bill_preview: BillPreviewResultDTO | None = None
    sales_summary: SalesSummaryResultDTO | None = None
    dated_cash: DatedCashScheduleResultDTO | None = None
    moq_purchase: MoqPurchaseResultDTO | None = None
    missing_facts: list[str] = Field(default_factory=list)


# --- End-to-End Deterministic Decision Receipt Build & Withdrawal Check (REASON-01..04, EVID-04/05) ---


class WrittenQuoteLineInput(BaseModel):
    quote_id: str = Field(min_length=1, max_length=80)
    label: str = Field(min_length=1, max_length=160)
    amount_paise: int = Field(ge=0)
    scope_district: str | None = Field(default=None, max_length=80)
    expires_on: date | None = None
    status: Literal["active", "expired", "withdrawn"] = "active"
    required: bool = True


class DecisionReceiptBuildRequest(BaseModel):
    language_code: ReceiptLanguage = "te"
    entry_mode: Literal["challenge_idea", "discover_skill", "existing_operator"] = "challenge_idea"
    business_category: str = Field(default="custom", min_length=1, max_length=40)
    case_revision: int = Field(default=1, ge=1)
    authored_text: str | None = Field(default=None, max_length=2000)
    confirmed_facts: list[DecisionFactItem] = Field(default_factory=list, max_length=50)
    policy_facts: dict[str, Any] = Field(default_factory=dict)
    policy_rule_codes: list[str] = Field(default_factory=list, max_length=25)
    include_category_rules: bool = False
    as_of: date | None = None
    written_quotes: list[WrittenQuoteLineInput] = Field(default_factory=list, max_length=40)
    scenario: ScenarioEstimateRequest | None = None


class DecisionDependencyPin(BaseModel):
    case_revision: int = 1
    active_quote_ids: list[str] = Field(default_factory=list)
    withdrawn_or_expired_quote_ids: list[str] = Field(default_factory=list)
    evaluated_rule_codes: list[str] = Field(default_factory=list)
    as_of: date


class DecisionReceiptBuildResponse(BaseModel):
    saved: Literal[False] = False
    receipt: DecisionReceiptV1
    dependency_pin: DecisionDependencyPin
    quote_line_keys: dict[str, list[str]] = Field(default_factory=dict)
    scenario_result: ScenarioEstimateResponse | None = None


class DecisionWithdrawalCheckRequest(BaseModel):
    build_request: DecisionReceiptBuildRequest
    withdrawn_quote_ids: list[str] = Field(default_factory=list, max_length=40)
    withdrawn_rule_codes: list[str] = Field(default_factory=list, max_length=25)
    scope_changed_fields: list[str] = Field(default_factory=list, max_length=40)
    as_of: date | None = None


class DecisionWithdrawalCheckResponse(BaseModel):
    saved: Literal[False] = False
    receipt: DecisionReceiptV1
    invalidated_quote_ids: list[str] = Field(default_factory=list)
    invalidated_rule_codes: list[str] = Field(default_factory=list)
    invalidated_calculation_labels: list[str] = Field(default_factory=list)
    preserved_fact_keys: list[str] = Field(default_factory=list)
    dependency_pin: DecisionDependencyPin


# --- Typed No-Write Rehearsal Bridge (OPS-01, ENTRY-03) ---

RehearsalAudienceMode = Literal["adult", "unknown", "child"]
RehearsalHandoverStatus = Literal["not_handed_over", "handed_over", "postponed", "declined"]
RehearsalPaymentStatus = Literal["paid", "partial", "unpaid", "unknown"]
RehearsalOutcome = Literal["try", "revise", "not_yet", "pause", "keep_running"]


class RehearsalBridgeRequest(BaseModel):
    language_code: ReceiptLanguage = "te"
    entry_mode: Literal["challenge_idea", "discover_skill", "existing_operator"] = "challenge_idea"
    audience_mode: RehearsalAudienceMode = "adult"
    offer_label: str | None = Field(default=None, max_length=160)
    offered_price_paise: int | None = Field(default=None, ge=0)
    units: int | None = Field(default=None, ge=1, le=100000)
    capacity_units: int | None = Field(default=None, ge=0, le=100000)
    scenario_spend_paise: int | None = Field(default=None, ge=0)
    available_business_cash_paise: int | None = Field(default=None, ge=0)
    handover_status: RehearsalHandoverStatus = "not_handed_over"
    payment_status: RehearsalPaymentStatus = "unknown"
    amount_received_paise: int | None = Field(default=None, ge=0)
    founder_choice: RehearsalOutcome | None = None
    confirmed_facts: list[DecisionFactItem] = Field(default_factory=list, max_length=30)


class RehearsalPracticeSummary(BaseModel):
    gross_offer_paise: int | None = None
    scenario_spend_paise: int | None = None
    cash_gap_paise: int | None = None
    cash_received_paise: int | None = None
    unpaid_receivable_paise: int | None = None
    capacity_exceeded: bool = False
    handover_status: RehearsalHandoverStatus
    payment_status: RehearsalPaymentStatus


class RehearsalBridgeResponse(BaseModel):
    saved: Literal[False] = False
    is_journal_record: Literal[False] = False
    fictional_learning_only: bool = False
    adult_bridge_blocked: bool = False
    outcome: RehearsalOutcome
    binding_constraint_code: str | None = None
    decline_banner: str | None = None
    practice_summary: RehearsalPracticeSummary
    receipt: DecisionReceiptV1
