"""Strict Pydantic v2 domain contracts for Multi-Domain Flows F01-F05, Udhaar, Sync, & QA."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal
from unicodedata import normalize
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import (
    UUID4,
    BaseModel,
    ConfigDict,
    Field,
    RootModel,
    field_validator,
    model_validator,
)

from app.services.compiler import offline_recovery_proof as offline_proof
from app.services.domain_registry.models import BusinessCategory, EconomicArchetype, OfferCardType
from app.services.policy.evaluator import PolicyEvaluationResult

SupportedLanguageCode = Literal[
    "te",
    "en",
    "hi",
    "kn",
    "ta",
    "ml",
    "te-IN",
    "en-IN",
    "hi-IN",
    "kn-IN",
    "ta-IN",
    "ml-IN",
]

SpeechInputLanguageHint = Literal[
    "unknown",
    "te-IN",
    "en-IN",
    "hi-IN",
    "kn-IN",
    "ta-IN",
    "ml-IN",
]

EntryMode = Literal["start_new", "already_running"]

# --- Auth & Shared-Phone PIN Lock (F01) ---


class AuthRegisterRequest(BaseModel):
    phone: str = Field(min_length=10, max_length=15)
    display_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    preferred_language: SupportedLanguageCode = "te"
    pin: str | None = Field(default=None, pattern=r"^\d{4,6}$")


class AuthLoginRequest(BaseModel):
    phone: str = Field(min_length=10, max_length=15)
    password: str = Field(min_length=6, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    founder_id: UUID
    display_name: str
    preferred_language: SupportedLanguageCode
    practice_mode_enabled: bool = False
    csrf_token: str | None = None
    permission_epoch: int = 1


class AuthSessionStatusResponse(BaseModel):
    authenticated: bool = True
    founder_id: UUID
    auth_mode: Literal["cookie", "bearer"]
    permission_epoch: int
    csrf_token: str | None = None


class FounderProfileResponse(BaseModel):
    id: UUID
    display_name: str
    preferred_language: SupportedLanguageCode
    has_pin: bool
    pin_failed_attempts: int
    pin_locked_until: datetime | None = None
    inactivity_timeout_sec: int
    practice_mode_enabled: bool


class FounderPreferencesRequest(BaseModel):
    preferred_language: SupportedLanguageCode | None = None
    inactivity_timeout_sec: int | None = Field(default=None, ge=30, le=3600)
    practice_mode_enabled: bool | None = None


class PinSetRequest(BaseModel):
    pin: str = Field(pattern=r"^\d{4,6}$")
    current_pin: str | None = Field(default=None, pattern=r"^\d{4,6}$")
    current_password: str | None = Field(default=None, min_length=6, max_length=128)


class PinVerifyRequest(BaseModel):
    pin: str = Field(pattern=r"^\d{4,6}$")


class PinVerifyResponse(BaseModel):
    verified: bool
    remaining_attempts: int
    locked_until: datetime | None = None


class PinRecoverRequest(BaseModel):
    password: str = Field(min_length=6, max_length=128)
    new_pin: str = Field(pattern=r"^\d{4,6}$")


class LogoutResponse(BaseModel):
    logged_out: bool = True
    purge_local_cache_required: bool = True


# --- Consents (DPDP-aligned, F01 & F05) ---

ConsentPurpose = Literal[
    "voice_transcription",
    "business_analytics",
    "referral_sharing",
    "document_processing",
    "founder_planner_egress",
]


class ConsentUpdateRequest(BaseModel):
    purpose: ConsentPurpose
    policy_version: str = Field(min_length=1, max_length=40, default="2025-11-13")
    action: Literal["grant", "withdraw", "request_deletion"]


class ConsentRecordResponse(BaseModel):
    id: UUID
    purpose: str
    policy_version: str
    status: Literal["granted", "withdrawn", "deletion_requested"]
    granted_at: datetime
    withdrawn_at: datetime | None = None


class ConsentListResponse(BaseModel):
    dpdp_notice: str = (
        "DPDP-aligned privacy controls for transparent consent and withdrawal; "
        "not a legal certification."
    )
    consents: list[ConsentRecordResponse]


class DpdpExportResponse(BaseModel):
    export_schema_version: Literal["dpdp_export.v1"] = "dpdp_export.v1"
    exported_at: datetime
    founder_id: UUID
    non_recallable_notice: str = (
        "Downloaded copies cannot be recalled after export. Store this file securely."
    )
    append_only_retention_notice: str = (
        "Financial transactions and audit events are retained in append-only form "
        "for accounting integrity; personal identifiers are excluded from immutable audit records."
    )
    profile: dict[str, Any]
    consents: list[dict[str, Any]] = Field(default_factory=list)
    founder_context: list[dict[str, Any]] = Field(default_factory=list)
    venture_cases: list[dict[str, Any]] = Field(default_factory=list)
    financial_scenarios: list[dict[str, Any]] = Field(default_factory=list)
    orders: list[dict[str, Any]] = Field(default_factory=list)
    inventory_stock: list[dict[str, Any]] = Field(default_factory=list)
    competitor_observations: list[dict[str, Any]] = Field(default_factory=list)
    pilot_experiments: list[dict[str, Any]] = Field(default_factory=list)
    pilot_evidence: list[dict[str, Any]] = Field(default_factory=list)
    documents: list[dict[str, Any]] = Field(default_factory=list)
    referrals: list[dict[str, Any]] = Field(default_factory=list)
    daily_actions: list[dict[str, Any]] = Field(default_factory=list)
    transactions_summary: list[dict[str, Any]] = Field(default_factory=list)
    audit_event_summary: dict[str, int] = Field(default_factory=dict)


class DpdpEraseRequest(BaseModel):
    password: str = Field(min_length=6, max_length=128)
    confirm_erasure: bool = False
    reason: str | None = Field(default=None, max_length=160)


class DpdpEraseResponse(BaseModel):
    erased: bool = True
    founder_id: UUID
    erased_at: datetime
    purged_record_counts: dict[str, int] = Field(default_factory=dict)
    anonymized_orders_count: int = 0
    anonymized_ventures_count: int = 0
    append_only_ledger_retained: bool = True
    sessions_revoked: int = 0


# --- Founder Context, Dynamic Business Profile & Household Capital Firewall (F01) ---

ContextFactStatus = Literal["confirmed", "proposed", "inferred", "expired", "disputed"]


class FounderContextUpsertRequest(BaseModel):
    fact_key: str = Field(min_length=2, max_length=80)
    fact_value: dict[str, Any]
    status: ContextFactStatus = "confirmed"
    provenance: str = Field(min_length=2, max_length=60)
    source_ref: str | None = Field(default=None, max_length=120)
    business_category: BusinessCategory | None = None
    economic_archetype: EconomicArchetype | None = None
    unit_label: str | None = Field(default=None, max_length=40)
    offering_name: str | None = Field(default=None, max_length=160)
    entry_mode: EntryMode | None = None


class FounderContextResponse(BaseModel):
    id: UUID
    fact_key: str
    fact_value: dict[str, Any]
    status: ContextFactStatus
    provenance: str
    source_ref: str | None = None
    business_category: str = "food"
    economic_archetype: str = "make_to_order"
    unit_label: str = "meal"
    offering_name: str | None = None
    entry_mode: str = "start_new"
    version: int
    superseded_by: UUID | None = None
    updated_at: datetime


class BusinessProfileUpsertRequest(BaseModel):
    business_category: BusinessCategory = "food"
    entry_mode: EntryMode = "start_new"
    offering_name: str | None = Field(default=None, max_length=160)
    unit_label: str | None = Field(default=None, max_length=40)
    daily_hours: Decimal = Field(default=Decimal("4"), gt=Decimal("0"), le=Decimal("16"))
    skills: list[str] = Field(default_factory=list)
    equipment: list[str] = Field(default_factory=list)
    status: ContextFactStatus = "confirmed"
    provenance: str = Field(default="founder_onboarding", min_length=2, max_length=60)


class ProfileBasisReference(BaseModel):
    """Optimistic current-context selector, not a credential."""
    model_config = ConfigDict(extra="forbid")
    profile_id: UUID
    version: int = Field(strict=True, ge=1)


class ReviewedBusinessProfileBasis(BaseModel):
    business_category: BusinessCategory
    economic_archetype: EconomicArchetype
    unit_label: str
    profile_basis: ProfileBasisReference


class BusinessProfileResponse(BaseModel):
    business_category: BusinessCategory
    economic_archetype: EconomicArchetype
    unit_label: str
    offering_name: str
    entry_mode: EntryMode
    offer_card_type: OfferCardType
    requires_fssai: bool
    daily_hours: Decimal
    skills: list[str] = Field(default_factory=list)
    equipment: list[str] = Field(default_factory=list)
    status: ContextFactStatus = "confirmed"
    version: int = 1


class BusinessProfileReviewRequest(BaseModel):
    """A founder's seven explicit choices. Omission never selects an onboarding default."""
    model_config = ConfigDict(extra="forbid")
    business_category: BusinessCategory
    entry_mode: EntryMode
    offering_name: str = Field(strict=True, min_length=1, max_length=160)
    unit_label: str = Field(strict=True, min_length=1, max_length=40)
    daily_hours: str = Field(strict=True, pattern=r"^(?:0|[1-9][0-9]?)(?:\.[0-9]{1,2})?$", max_length=5)
    skills: list[Annotated[str, Field(strict=True, min_length=1, max_length=160)]] = Field(max_length=30)
    equipment: list[Annotated[str, Field(strict=True, min_length=1, max_length=160)]] = Field(max_length=30)

    @field_validator("daily_hours")
    @classmethod
    def explicit_hours(cls, raw: str) -> str:
        hours = Decimal(raw)
        if not Decimal("0") < hours <= Decimal("16"):
            raise ValueError("Choose more than zero and at most sixteen hours.")
        return format(hours, ".2f")

    @model_validator(mode="after")
    def validate_labels(self):
        for text in (self.offering_name, self.unit_label, *self.skills, *self.equipment):
            if (text.strip() != text or not any(c.isalpha() or c.isdecimal() for c in text)
                    or any(ord(c) < 32 or 127 <= ord(c) <= 159 or c in "<>@"
                           or 0x202A <= ord(c) <= 0x202E or 0x2066 <= ord(c) <= 0x2069 for c in text)
                    or any(s in text.casefold() for s in ("http:", "https:", "www."))
                    or sum(c.isdecimal() for c in normalize("NFKC", text)) >= 6):
                raise ValueError("Use a short authored label without contact details.")
        return self


class BusinessProfileReviewPreview(BaseModel):
    saved: Literal[False]
    reviewed: BusinessProfileReviewRequest
    review_key: str
    expires_at_epoch_s: int


CapitalPoolType = Literal["includes_household", "business_only"]


class CapitalFirewallRequest(BaseModel):
    total_savings_inr: Decimal = Field(ge=Decimal("0"))
    household_reserve_inr: Decimal = Field(ge=Decimal("0"))
    pool: CapitalPoolType | None = None


class CapitalFirewallResponse(BaseModel):
    total_savings_inr: Decimal
    household_reserve_inr: Decimal
    business_limit_inr: Decimal
    pool: CapitalPoolType | None = None
    reserve_protected: bool = True


class CapitalFirewallStatusResponse(CapitalFirewallResponse):
    spent_so_far_inr: Decimal
    remaining_limit_inr: Decimal
    exceeds_business_limit: bool
    over_limit_by_inr: Decimal


# --- Pre-Activity Compliance, Competitors & 7-Day Pilot (F02) ---


class ComplianceCheckRequest(BaseModel):
    business_category: BusinessCategory | None = None
    annual_turnover_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    kind_of_business: str | None = Field(default=None, max_length=80)
    daily_meal_capacity: int | None = Field(default=None, ge=1, le=5000)
    sales_channel: (
        Literal[
            "direct_neighbourhood",
            "whatsapp_pickup",
            "delivery_aggregator",
            "mixed",
        ]
        | None
    ) = None
    uses_delivery_aggregator: bool | None = None
    interstate_supply: bool | None = False
    trade_category: str | None = Field(default=None, max_length=60)
    applicant_age_years: int | None = Field(default=None, ge=14, le=100)
    is_urban_street_vendor: bool | None = None
    has_vending_certificate_or_lor: bool | None = None
    has_physical_commercial_shop: bool | None = None
    employee_count: int | None = Field(default=None, ge=0, le=500)
    plant_machinery_investment_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    acknowledge_compliance: bool = False


class ComplianceCheckResponse(BaseModel):
    business_category: BusinessCategory = "food"
    requires_fssai: bool = True
    fssai: PolicyEvaluationResult | None = None
    gst: PolicyEvaluationResult
    domain_evaluations: list[PolicyEvaluationResult] = Field(default_factory=list)
    can_proceed_to_paid_sales: bool
    acknowledged: bool
    alert_te: str
    alert_en: str
    alert_hi: str = ""


class CompetitorObservationRequest(BaseModel):
    competitor_label: str = Field(min_length=1, max_length=120)
    item_name: str = Field(min_length=1, max_length=120)
    observed_price_inr: Decimal = Field(gt=Decimal("0"))
    service_radius_km: Decimal = Field(gt=Decimal("0"))
    reachable_customers: int = Field(ge=1)
    daily_capacity_bound: int = Field(ge=1)


class CompetitorObservationResponse(BaseModel):
    id: UUID
    competitor_label: str
    item_name: str
    observed_price_inr: Decimal
    service_radius_km: Decimal
    reachable_customers: int
    daily_capacity_bound: int
    observed_at: datetime


class BottomUpDemandRangeResponse(BaseModel):
    observation_count: int
    min_observed_price_inr: Decimal | None = None
    median_observed_price_inr: Decimal | None = None
    max_observed_price_inr: Decimal | None = None
    conservative_weekly_orders: int
    realistic_weekly_orders: int
    daily_capacity_cap: int
    note_en: str
    note_te: str
    note_hi: str = ""


class OpportunityOptionsRequest(BaseModel):
    business_category: BusinessCategory | None = None
    daily_hours_available: Decimal = Field(gt=Decimal("0"), le=Decimal("16"))
    business_limit_inr: Decimal | None = Field(default=None, ge=Decimal("0"))


class HomeFoodOptionItem(BaseModel):
    option_code: str
    title_en: str
    title_te: str
    title_hi: str = ""
    estimated_startup_inr: Decimal
    daily_hours_required: Decimal
    max_daily_meals: int
    suggested_price_inr: Decimal
    compliance_note_te: str
    compliance_note_en: str
    compliance_note_hi: str = ""


class OpportunityOptionsResponse(BaseModel):
    business_category: BusinessCategory = "food"
    unit_label: str = "meal"
    business_limit_inr: Decimal
    daily_hours_available: Decimal
    options: list[HomeFoodOptionItem]


class PilotExperimentCreateRequest(BaseModel):
    business_category: BusinessCategory | None = None
    option_title: str = Field(min_length=2, max_length=160)
    duration_days: int = Field(default=7, ge=3, le=14)
    spend_cap_inr: Decimal = Field(gt=Decimal("0"))
    item_price_inr: Decimal = Field(gt=Decimal("0"))
    accepts_paid_orders: bool = True
    menu_items_te: list[str] = Field(min_length=1, max_length=8)


class PilotExperimentResponse(BaseModel):
    id: UUID
    option_title: str
    duration_days: int
    spend_cap_inr: Decimal
    stop_rule_json: dict[str, Any]
    menu_card_payload: dict[str, Any]
    outreach_script_te: str
    survey_payload: dict[str, Any]
    status: str
    created_at: datetime


class PilotEvidenceRequest(BaseModel):
    pilot_id: UUID
    response_uid: str = Field(min_length=1, max_length=120)
    relationship_tag: Literal["family", "friend", "neighbour", "stranger"] | None = None
    offered_price_inr: Decimal = Field(ge=Decimal("0"))
    amount_received_inr: Decimal = Field(ge=Decimal("0"))
    payment_status: Literal["unpaid", "partial", "paid"]
    fulfilment_status: Literal["pending", "fulfilled", "cancelled"]
    refund_status: Literal["none", "refunded"] = "none"
    evidence_source: Literal["self_reported", "corroborated"] = "self_reported"


class PilotEvidenceRecordResponse(BaseModel):
    id: UUID | None = None
    pilot_id: UUID
    response_uid: str
    is_duplicate: bool = False
    excluded_as_refund: bool = False
    family_or_friend_flagged: bool = False


class PilotEvidenceScoreResponse(BaseModel):
    pilot_id: UUID
    total_unique_responses: int
    casual_or_unpaid_replies: int
    family_or_friend_replies: int
    refunded_or_cancelled_excluded: int
    fulfilled_paid_orders: int
    non_family_fulfilled_paid_orders: int
    validated_revenue_inr: Decimal
    evidence_tier: Literal["weak", "emerging", "validated"]
    spend_recommendation: Literal["do_not_spend_more", "run_small_test", "proceed_within_limit"]
    family_bias_warning: bool
    summary_te: str
    summary_en: str
    summary_hi: str = ""


# --- Pure-Python Decimal 3-Archetype Finance Engine & Adaptive Teach-Back (F03) ---


class WhatIfRequest(BaseModel):
    expected_profile_basis: ProfileBasisReference | None = None
    scenario_name: str = Field(default="Daily Unit Economics What-If", max_length=160)
    scenario_type: str = Field(default="what_if", max_length=40)
    business_category: BusinessCategory | None = None
    economic_archetype: EconomicArchetype | None = None
    unit_label: str | None = Field(default=None, max_length=40)
    offering_name: str | None = Field(default=None, max_length=160)
    entry_mode: EntryMode | None = None
    selling_price_per_meal_inr: Decimal = Field(gt=Decimal("0"))
    ingredient_cost_per_meal_inr: Decimal = Field(ge=Decimal("0"))
    daily_meals: int = Field(ge=1)
    founder_hours_per_day: Decimal = Field(ge=Decimal("0"))
    hours_per_unit: Decimal = Field(gt=Decimal("0"), default=Decimal("0.50"))
    fixed_daily_overhead_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    wastage_percent: Decimal = Field(ge=Decimal("0"), le=Decimal("100"), default=Decimal("0"))
    ingredient_cost_shock_percent: Decimal = Field(default=Decimal("0"))
    cancelled_orders: int = Field(ge=0, default=0)
    ingredients_already_purchased: bool = False
    recoverable_ingredient_value_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    customer_advances_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    credit_sales_unpaid_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    supplier_credit_payable_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    owner_draw_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    proposed_monthly_emi_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    candidate_llm_explanation: str | None = None
    language_code: SupportedLanguageCode | None = None


class WhatIfProjection(BaseModel):
    business_category: BusinessCategory = "food"
    economic_archetype: EconomicArchetype = "make_to_order"
    unit_label: str = "meal"
    fulfilled_meals: int
    fulfilled_units: int = 0
    effective_unit_ingredient_cost_inr: Decimal
    unit_contribution_margin_inr: Decimal
    gross_margin_percent: Decimal | None = None
    revenue_inr: Decimal
    ingredient_cost_inr: Decimal
    wastage_cost_inr: Decimal
    committed_cancellation_loss_inr: Decimal
    total_operating_cost_inr: Decimal
    actual_profit_inr: Decimal
    cash_on_hand_inr: Decimal
    customer_advances_liability_inr: Decimal
    credit_receivables_inr: Decimal
    supplier_credit_payable_inr: Decimal = Decimal("0.00")
    owner_draw_inr: Decimal
    working_capital_needed_inr: Decimal
    working_capital_turnover: Decimal | None = None
    exceeds_business_limit: bool
    break_even_meals: int | None = None
    break_even_units: int | None = None
    break_even_achievable: bool
    hourly_earnings_inr: Decimal | None = None
    zero_hour_guard_triggered: bool
    max_daily_units_by_hours: int | None = None
    capacity_cap_exceeded: bool = False
    imputed_founder_labour_cost_inr: Decimal
    profit_after_founder_labour_inr: Decimal
    shocked_plus_20_unit_cost_inr: Decimal
    shocked_plus_20_profit_inr: Decimal
    high_debt_risk: bool
    proposed_monthly_emi_inr: Decimal
    estimated_monthly_profit_inr: Decimal
    cancellation_mode: str
    llm_math_replaced: bool = False
    explanation_te: str
    explanation_en: str
    explanation_hi: str | None = None
    teach_back_prompt_te: str | None = None
    teach_back_prompt_en: str | None = None
    teach_back_prompt_hi: str | None = None


class WhatIfResponse(WhatIfProjection):
    scenario_id: UUID


class WhatIfPreviewResponse(WhatIfProjection):
    saved: Literal[False]
    review_key: str | None


class WhatIfQuantityPairRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    base: WhatIfRequest
    base_review_key: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    alternative_quantity: int = Field(strict=True, ge=1, le=1_000_000)


class WhatIfQuantityLeg(BaseModel):
    planned_units: int
    projected_fulfilled_units: int
    working_capital_needed_inr: Decimal
    unit_contribution_margin_inr: Decimal
    projected_profit_inr: Decimal
    exceeds_business_limit: bool
    time_capacity_limited: bool


class WhatIfQuantityPairResponse(BaseModel):
    saved: Literal[False]
    unit_label: str
    reviewed_business_limit_inr: Decimal
    base: WhatIfQuantityLeg
    alternate: WhatIfQuantityLeg
    working_capital_delta_inr: Decimal
    projected_profit_delta_inr: Decimal


class TeachBackRequest(BaseModel):
    scenario_id: UUID | None = None
    business_category: BusinessCategory | None = None
    action: Literal["answer", "skip", "explain_simpler"]
    selected_option: str | None = None


class TeachBackResponse(BaseModel):
    understood: bool
    blocked: bool = False
    can_continue: bool = True
    explanation_te: str
    explanation_en: str
    explanation_hi: str | None = None


class FinancialScenarioSummary(BaseModel):
    id: UUID
    scenario_name: str
    scenario_type: str
    business_category: str = "food"
    economic_archetype: str = "make_to_order"
    unit_label: str = "meal"
    offering_name: str | None = None
    entry_mode: str = "start_new"
    outputs_json: dict[str, Any]
    engine_version: str
    created_at: datetime


# --- Spoken Business Action Compiler (F01 + F04) ---


class TranscribeRequest(BaseModel):
    audio_text_stub: str = ""
    language_hint: SpeechInputLanguageHint = "te-IN"
    simulate_outage: bool = False


class TranscribeResponse(BaseModel):
    transcript: str | None = None
    confidence: float | None = None
    language_code: str = "te-IN"
    detected_numbers: list[dict[str, Any]] = Field(default_factory=list)
    requires_readback_confirmation: bool = True
    fallback_required: bool = False
    fallback_mode: Literal["none", "keypad"] = "none"
    provider: str
    message_te: str
    message_en: str
    message_hi: str | None = None


class TTSSynthesizeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    language_code: SupportedLanguageCode = "te-IN"
    slow_mode: bool = False


class TTSSynthesizeResponse(BaseModel):
    audio_base64: str
    mime_type: str = "audio/wav"
    language_code: str
    char_count: int
    provider: str
    slow_mode: bool = False
    fallback_to_browser: bool = False


class VoiceTurnResponse(BaseModel):
    transcript: str = ""
    intent: str = "unknown"
    drafts: list[dict[str, Any]] = Field(default_factory=list)
    field_updates: dict[str, Any] = Field(default_factory=dict)
    status: Literal["ready", "needs_clarification", "cancel"] = "needs_clarification"
    clarification_text: str | None = None
    spoken_confirmation: str = ""
    language_code: str = "te-IN"
    provider: str = "mock"


class ActionDraftRequest(BaseModel):
    transcript: str = Field(min_length=1)
    language_code: SupportedLanguageCode = "te-IN"
    business_category: BusinessCategory | None = None
    practice_mode: bool = False
    clarification_answers: dict[str, str] = Field(default_factory=dict)


class ActionDraftResponse(BaseModel):
    status: Literal["needs_clarification", "drafted"]
    clarification_question_te: str | None = None
    clarification_question_en: str | None = None
    clarification_question_hi: str | None = None
    missing_clarifications: list[str] = Field(default_factory=list)
    drafts: list[dict[str, Any]] = Field(default_factory=list)
    practice_mode: bool = False


class ActionRejectRequest(BaseModel):
    action_id: str = Field(min_length=1, max_length=120)
    reason: str = Field(default="founder_rejected", max_length=200)


class ActionRejectResponse(BaseModel):
    action_id: str
    rejected: bool = True
    database_modified: bool = False
    message_te: str
    message_en: str
    message_hi: str | None = None


ActionType = Literal[
    "sale",
    "expense",
    "advance",
    "owner_draw",
    "order_cancel",
    "udhaar_sale",
]


class ActionPreviewRequest(BaseModel):
    action_id: str = Field(min_length=1, max_length=120)
    action_type: ActionType
    amount_inr: Decimal = Field(ge=Decimal("0"))
    expected_record_version: int = Field(ge=0, default=1)
    items: list[dict[str, Any]] = Field(default_factory=list)
    practice_mode: bool = False
    counterparty_label: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=240)


class BoundPreviewResponse(BaseModel):
    action_id: str
    action_type: str
    amount_inr: Decimal
    expected_record_version: int
    items: list[dict[str, Any]] = Field(default_factory=list)
    preview_hash: str
    expires_at: datetime
    practice_mode: bool = False
    capital_reserve_warning: bool = False
    budget_review_needed: bool | None = None
    over_limit_by_inr: Decimal | None = Decimal("0.00")
    blocks_recording: bool = False
    warning_te: str | None = None
    warning_en: str | None = None
    warning_hi: str | None = None
    readback_te: str
    readback_en: str
    readback_hi: str | None = None


class ActionCommitRequest(BaseModel):
    operation_id: str = Field(min_length=8, max_length=120)
    action_id: str = Field(min_length=1, max_length=120)
    action_type: ActionType
    amount_inr: Decimal = Field(ge=Decimal("0"))
    expected_record_version: int = Field(ge=0, default=1)
    items: list[dict[str, Any]] = Field(default_factory=list)
    expires_at: datetime
    preview_hash: str = Field(min_length=32, max_length=128)
    practice_mode: bool = False
    counterparty_label: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=240)

    recovery_nonce: UUID4 | None = Field(
        default=None, description="Optional fresh pre-send nonce for recovery of a recorded online expense."
    )

    @model_validator(mode="before")
    @classmethod
    def require_concrete_recovery_revision(cls, data: Any) -> Any:
        if isinstance(data, dict) and data.get("recovery_nonce") is not None and (
            type(data.get("expected_record_version")) is not int
            or not 0 <= data["expected_record_version"] <= 9_007_199_254_740_991
        ):
            raise ValueError("Recovery requires an explicitly authored integer record revision.")
        return data



class ActionCommitResponse(BaseModel):
    committed: bool
    deduplicated: bool = False
    practice_mode: bool = False
    transaction_id: UUID | None = None
    operation_id: str
    amount_inr: Decimal
    capital_reserve_warning: bool = False
    budget_review_needed: bool | None = None
    over_limit_by_inr: Decimal | None = Decimal("0.00")
    blocks_recording: bool = False
    warning_te: str | None = None
    warning_en: str | None = None
    warning_hi: str | None = None
    receipt_te: str
    receipt_en: str
    receipt_hi: str | None = None


class ActionReverseRequest(BaseModel):
    original_txn_id: UUID
    operation_id: str = Field(min_length=8, max_length=120)
    reason: str = Field(min_length=2, max_length=240)


class ActionReverseResponse(BaseModel):
    reversal_txn_id: UUID
    reverses_txn_id: UUID
    amount_inr: Decimal
    receipt_te: str
    receipt_en: str
    receipt_hi: str | None = None


class ExpenseRecoveryStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    operation_id: str = Field(min_length=8, max_length=120)
    scheme: Literal["compiler-expense-v1"]
    expected_proof: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")


class ExpenseRecoveryStatusResponse(BaseModel):
    operation_id: str
    transaction_id: UUID
    status: Literal["committed", "reversed"]
    reversal_txn_id: UUID | None = None


class OperationStatusResponse(BaseModel):
    operation_id: str
    transaction_id: UUID
    action_type: str
    amount_inr: Decimal
    note: str | None = None
    status: Literal["committed", "reversed"]
    reversal_txn_id: UUID | None = None


# --- Daily Ops, Inventory, Udhaar, Plan Repair & Dynamic Storefront (F04) ---


class InventoryUpsertRequest(BaseModel):
    ingredient_name: str = Field(min_length=1, max_length=120)
    unit: str = Field(min_length=1, max_length=30)
    stock_on_hand: Decimal = Field(ge=Decimal("0"))
    per_meal_qty: Decimal = Field(ge=Decimal("0"))
    unit_cost_inr: Decimal = Field(ge=Decimal("0"))


class InventoryStockResponse(BaseModel):
    id: UUID
    ingredient_name: str
    unit: str
    stock_on_hand: Decimal
    per_meal_qty: Decimal
    unit_cost_inr: Decimal
    record_version: int


class OrderCreateRequest(BaseModel):
    customer_label: str = Field(min_length=1, max_length=120)
    items: list[dict[str, Any]] = Field(min_length=1)
    total_amount_inr: Decimal = Field(ge=Decimal("0"))
    advance_paid_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    business_category: BusinessCategory = "food"
    unit_label: str = Field(default="meal", max_length=40)
    amount_paid_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    udhaar_due_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    udhaar_due_date: date | None = None
    customer_phone_hint: str | None = Field(default=None, max_length=32)
    status: Literal["draft", "confirmed", "fulfilled"] = "confirmed"
    scheduled_for: date | None = None
    operation_id: str | None = Field(default=None, min_length=4, max_length=120)


class OrderResponse(BaseModel):
    id: UUID
    customer_label: str
    items: list[dict[str, Any]]
    total_amount_inr: Decimal
    advance_paid_inr: Decimal
    business_category: str = "food"
    unit_label: str = "meal"
    amount_paid_inr: Decimal = Decimal("0.00")
    udhaar_due_inr: Decimal = Decimal("0.00")
    udhaar_due_date: date | None = None
    status: Literal["draft", "confirmed", "fulfilled", "cancelled", "refunded"]
    record_version: int
    scheduled_for: date | None = None


class UdhaarRecordRequest(BaseModel):
    operation_id: str = Field(min_length=8, max_length=120)
    customer_label: str = Field(min_length=1, max_length=120)
    amount_inr: Decimal = Field(gt=Decimal("0"))
    order_id: UUID | None = None
    note: str | None = Field(default=None, max_length=240)


class UdhaarSettleRequest(BaseModel):
    operation_id: str = Field(min_length=8, max_length=120)
    amount_inr: Decimal = Field(gt=Decimal("0"))
    note: str | None = Field(default=None, max_length=240)


class UdhaarEntryItem(BaseModel):
    txn_id: UUID
    customer_label: str
    original_amount_inr: Decimal
    settled_amount_inr: Decimal
    outstanding_inr: Decimal
    created_at: datetime
    whatsapp_reminder_text: str
    needs_review: bool = False
    over_settled_discrepancy_inr: Decimal = Decimal("0.00")


class UdhaarSummaryResponse(BaseModel):
    total_owed_to_me_inr: Decimal
    open_accounts_count: int
    entries: list[UdhaarEntryItem] = Field(default_factory=list)


class DailyActionItem(BaseModel):
    id: UUID
    action_date: date
    rank: int = Field(ge=1, le=3)
    title_te: str
    title_en: str
    title_hi: str = ""
    trigger_event: str | None = None
    status: Literal["pending", "done", "replaced"]


class OrderCancelRequest(BaseModel):
    expected_record_version: int = Field(ge=1)
    total_planned_meals: int = Field(ge=1, default=10)
    cancelled_meals: int = Field(ge=1, default=4)
    selling_price_per_meal_inr: Decimal = Field(gt=Decimal("0"), default=Decimal("100.00"))
    ingredient_cost_per_meal_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("70.00"))
    ingredients_already_purchased: bool = True
    refund_advance: bool = False


class OrderCancelResponse(BaseModel):
    order_id: UUID
    new_status: str
    record_version: int
    cancellation_mode: str
    updated_profit_or_loss_inr: Decimal
    committed_cancellation_loss_inr: Decimal
    plan_repair_actions: list[DailyActionItem]


class ShoppingListItem(BaseModel):
    ingredient_name: str
    unit: str
    required_qty: Decimal
    stock_on_hand: Decimal
    to_buy_qty: Decimal
    estimated_cost_inr: Decimal


class ShoppingListResponse(BaseModel):
    confirmed_meals: int
    total_estimated_cost_inr: Decimal
    items: list[ShoppingListItem]


class CustomerMessageRequest(BaseModel):
    customer_name: str = Field(min_length=1, max_length=120)
    qty: int = Field(ge=1, default=1)
    amount_inr: Decimal = Field(ge=Decimal("0"))
    business_category: BusinessCategory = "food"
    message_type: Literal["order_confirmed", "advance_receipt", "pickup_ready"] = "order_confirmed"


class CustomerMessageResponse(BaseModel):
    message_te: str
    message_en: str
    message_hi: str = ""


class PlanRepairRequest(BaseModel):
    trigger_event: Literal[
        "order_cancellation_post_shop",
        "order_cancellation_pre_shop",
        "cost_shock_20",
        "referral_unresolved",
    ]
    target_date: date | None = None
    context: dict[str, Any] = Field(default_factory=dict)


class StorefrontMenuItem(BaseModel):
    name_te: str
    name_en: str
    price_inr: Decimal = Field(gt=Decimal("0"))


class StorefrontPublishRequest(BaseModel):
    slug: str = Field(min_length=3, max_length=80)
    kitchen_title_te: str = Field(min_length=2, max_length=160)
    business_category: BusinessCategory = "food"
    offer_card_type: OfferCardType = "menu"
    unit_label: str = "meal"
    items: list[StorefrontMenuItem] = Field(min_length=1, max_length=12)
    preorder_cutoff_te: str = "రాత్రి 8 గంటల లోపు ఆర్డర్ చేయండి"
    hygiene_note_te: str = "తాజాగా ఇంట్లో వండినది · FSSAI ప్రాథమిక నమోదు తనిఖీ"


class StorefrontPublicResponse(BaseModel):
    slug: str
    founder_display_name: str
    kitchen_title_te: str
    business_category: str = "food"
    offer_card_type: str = "menu"
    unit_label: str = "meal"
    items: list[StorefrontMenuItem]
    preorder_cutoff_te: str
    hygiene_note_te: str


# --- Untrusted Documents & Business Pack PDF (F05) ---


class DocumentScanRequest(BaseModel):
    doc_type: Literal["supplier_bill", "application_form", "bank_rejection_letter"]
    ocr_text: str = Field(min_length=1)
    business_category: BusinessCategory | None = None
    language_code: SupportedLanguageCode | None = None


class DocumentScanResponse(BaseModel):
    document_id: UUID
    doc_type: str
    redacted_text_preview: str
    redaction_counts: dict[str, int]
    injection_directives_ignored: int = 0
    tool_calls_attempted: int = 0
    plain_telugu_summary: str
    plain_english_summary: str
    plain_hindi_summary: str | None = None
    is_legible: bool = True
    retry_hint: str | None = None
    confirmation_status: Literal["unconfirmed", "confirmed", "rejected"] = "unconfirmed"


class DocumentConfirmRequest(BaseModel):
    confirmation_status: Literal["confirmed", "rejected"]


class DocumentRejectAcknowledgement(BaseModel):
    """Owner-scoped review acknowledgement; no document content or locator is returned."""

    id: UUID
    confirmation_status: Literal["rejected"]
    contents_withheld: Literal[True]


class DocumentStatusEntry(BaseModel):
    """Owner's recorded type and review status only. Unknown legacy labels are not echoed."""

    id: UUID
    doc_type: Literal["supplier_bill", "application_form", "bank_rejection_letter", "unknown"]
    confirmation_status: Literal["unconfirmed", "confirmed", "rejected", "unknown"]


class DocumentRecordResponse(BaseModel):
    id: UUID
    doc_type: str
    redacted_storage_key: str
    extracted_json: dict[str, Any]
    redaction_summary: dict[str, int]
    confirmation_status: Literal["unconfirmed", "confirmed", "rejected"]
    created_at: datetime


class BusinessPackResponse(BaseModel):
    founder_name: str
    business_category: str = "food"
    watermark: str
    telugu_spoken_pitch: str
    hindi_spoken_pitch: str = ""
    english_pitch_summary: str
    sections: list[dict[str, Any]]
    shared_phone_warning_te: str
    shared_phone_warning_hi: str = ""
    shared_phone_warning_en: str
    pdf_base64: str


# --- Auditable Policy Rules & Post-Rule RAG Screening (F02 & F05) ---


class PolicyRuleSummary(BaseModel):
    rule_code: str
    scheme_name: str
    authority: str
    document_id: str
    source_url: str
    effective_from: date
    retrieved_at: datetime
    status: Literal["active", "paused", "superseded"]
    applicable_categories: list[str] = Field(default_factory=list)
    guardrail: str
    fallback_rule_codes: list[str] = Field(default_factory=list)
    provenance_verified: bool = False


class PolicyEvaluateRequest(BaseModel):
    rule_code: str = Field(min_length=3, max_length=64)
    business_category: BusinessCategory | None = None
    facts: dict[str, Any] = Field(default_factory=dict)
    as_of: date | None = None


class PolicyEvaluateResponse(BaseModel):
    evaluation: PolicyEvaluationResult


class PolicyScreenAllRequest(BaseModel):
    business_category: BusinessCategory | None = None
    facts: dict[str, Any] = Field(default_factory=dict)
    as_of: date | None = None
    language_code: SupportedLanguageCode | None = None


class PolicyScreenedItem(BaseModel):
    evaluation: PolicyEvaluationResult
    cited_explanation_te: str
    cited_explanation_en: str
    cited_explanation_hi: str = ""
    citations: list[str]


class PolicyScreenAllResponse(BaseModel):
    business_category: str = "food"
    evaluated_as_of: date
    pmegp_paused_alert: bool
    items: list[PolicyScreenedItem]


# --- SahayakAI Connect Verified Directory & 7-Step Referrals (F05) ---

ReferralLifecycleStatus = Literal[
    "prepared",
    "consent_confirmed",
    "shared",
    "scheduled",
    "visited",
    "outcome_logged",
    "closed",
]


class SupportResourceResponse(BaseModel):
    id: UUID
    category: Literal["mentor", "shg", "csc", "dic", "bank_bc"]
    name: str
    district: str
    state: str
    contact_channel: str
    address_or_portal: str
    verified_at: datetime
    verified_by: str
    is_active: bool


class ReferralCreateRequest(BaseModel):
    resource_id: UUID
    fallback_resource_id: UUID | None = None
    summary_payload: dict[str, Any]
    questions_te: list[str] = Field(default_factory=list)
    language_code: SupportedLanguageCode | None = None


class ReferralTransitionRequest(BaseModel):
    target_status: ReferralLifecycleStatus
    resolved: bool | None = None
    outcome_notes: str | None = Field(default=None, max_length=500)


class ReferralResponse(BaseModel):
    id: UUID
    resource: SupportResourceResponse
    fallback_resource: SupportResourceResponse | None = None
    consent_id: UUID | None = None
    status: ReferralLifecycleStatus
    summary_payload: dict[str, Any]
    questions_te: list[str]
    questions_hi: list[str] = Field(default_factory=list)
    questions_en: list[str] = Field(default_factory=list)
    questions_localized: list[str] = Field(default_factory=list)
    outcome_notes: str | None = None
    fallback_surfaced: bool = False


# --- Idempotent Offline Sync (F04) ---


class OfflineOperationItem(BaseModel):
    operation_id: str = Field(min_length=8, max_length=120)
    action_type: ActionType
    expected_record_version: int = Field(ge=0, default=1)
    preview_hash: str = Field(min_length=32, max_length=128)
    expires_at: datetime | None = None
    payload: dict[str, Any]
    client_created_at: datetime


    @model_validator(mode="before")
    @classmethod
    def no_proof_downgrade(cls, value: Any) -> Any:
        if isinstance(value, dict) and ("recovery" in value or offline_proof.is_reserved(value.get("operation_id"))):
            raise ValueError("A purpose-bound operation needs its own exact contract.")
        return value


class _OfflineProofWire(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class OfflineExpenseRecoveryMetadata(_OfflineProofWire):
    scheme: Literal["offline-expense-v1"]
    nonce: str = Field(pattern="^" + offline_proof.UUID4_PATTERN + "$")
    expected_proof: str = Field(pattern="^" + offline_proof.DIGEST_PATTERN + "$")


class OfflineProofExpenseItem(_OfflineProofWire):
    item: str = Field(min_length=1, max_length=100)

    @field_validator("item")
    @classmethod
    def exact_safe_item(cls, value: str) -> str:
        return offline_proof.safe_label(value)


class OfflineProofExpensePayload(_OfflineProofWire):
    amount_inr: str | int
    action_id: str = Field(min_length=1, max_length=120)
    items: list[OfflineProofExpenseItem] = Field(default_factory=list, max_length=20)
    item: str | None = None
    counterparty_label: str | None = None

    @field_validator("amount_inr")
    @classmethod
    def exact_paise(cls, value: str | int) -> str | int:
        offline_proof.exact_paise(value)
        return value

    @field_validator("item", "counterparty_label")
    @classmethod
    def exact_safe_label(cls, value: str | None) -> str | None:
        return offline_proof.safe_label(value) if value is not None else None


class OfflineProofOperationItem(_OfflineProofWire):
    operation_id: str = Field(pattern="^" + offline_proof.OP_PATTERN + "$")
    action_type: Literal["expense"]
    expected_record_version: int = Field(ge=0, le=9_007_199_254_740_991)
    preview_hash: str = Field(min_length=32, max_length=128)
    expires_at: datetime = Field(strict=False)
    payload: OfflineProofExpensePayload
    client_created_at: str = Field(pattern="^" + offline_proof.DATE_PATTERN + "$")
    recovery: OfflineExpenseRecoveryMetadata

    @field_validator("expires_at", mode="before")
    @classmethod
    def explicit_expiry(cls, value: Any) -> Any:
        return offline_proof.explicit_expiry(value)

    @field_validator("expires_at")
    @classmethod
    def aware_expiry(cls, value: datetime) -> datetime:
        if value.utcoffset() is None:
            raise ValueError("Expected the explicit review expiry.")
        return value

    @field_validator("client_created_at")
    @classmethod
    def exact_creation_claim(cls, value: str) -> str:
        return offline_proof.canonical_date(value)


class OfflineExpenseRecoveryStatusRequest(_OfflineProofWire):
    operation_id: str = Field(min_length=8, max_length=120)
    scheme: Literal["offline-expense-v1"]
    expected_proof: str = Field(pattern="^" + offline_proof.DIGEST_PATTERN + "$")


class OfflineExpenseRecoveryStatusResponse(_OfflineProofWire):
    operation_id: str
    transaction_id: UUID
    status: Literal["committed","reversed"]
    reversal_txn_id: UUID | None = None


class OfflineSyncBatchRequest(BaseModel):
    operations: list[OfflineProofOperationItem | OfflineOperationItem] = Field(min_length=1, max_length=100)
    atomic_batch: bool = False


class OfflineSyncItemResult(BaseModel):
    operation_id: str
    status: Literal["committed", "deduplicated", "conflict", "rejected"]
    reason: str | None = None


class OfflineSyncBatchResponse(BaseModel):
    results: list[OfflineSyncItemResult]
    batch_rolled_back: bool = False


# --- Telemetry & Cost Summary ---


class TelemetryEventCreateRequest(BaseModel):
    layer: Literal["asr", "tts", "llm", "vlm", "rag", "api"]
    provider: str = Field(min_length=1, max_length=64)
    latency_ms: int = Field(ge=0)
    session_id: str | None = None
    units_consumed: dict[str, Any] = Field(default_factory=dict)
    estimated_cost_inr: Decimal = Field(ge=Decimal("0"), default=Decimal("0.0000"))
    retry_count: int = Field(ge=0, default=0)


class TelemetrySummaryResponse(BaseModel):
    total_events: int
    p50_latency_ms: float | None = None
    p95_latency_ms: float | None = None
    estimated_total_cost_inr: Decimal = Decimal("0.0000")
    pii_scrubbing_active: bool = True
    by_layer: dict[str, int] = Field(default_factory=dict)
    execution_mode: str = "dev_test"
    cohort_size: int = 0
    dropped_events: int = 0
    instrumentation_verified: bool = True
    cohort_classification: Literal[
        "disabled",
        "uninstrumented",
        "mock_or_fixture",
        "unknown_zero_cohort",
        "measured_live",
    ] = "uninstrumented"
    live_provider_events: int = 0
    mock_provider_events: int = 0
    window_start: datetime | None = None
    window_end: datetime | None = None
    zero_failures_claimable: bool = False


# --- Append-Only Kurnool Kirana Order Ledger Schemas (OPS-04..08) ---

OrderLedgerEventType = Literal[
    "advance",
    "handover_settlement",
    "credit_return",
    "credit_collection",
    "collection_reversal",
    "collection_replacement",
]
OrderPaymentChannel = Literal[
    "cash",
    "digital",
    "credit",
    "advance_applied",
    "credit_reduction",
    "mixed",
]


class OrderLedgerEventRequest(BaseModel):
    operation_id: str = Field(min_length=4, max_length=120)
    event_type: OrderLedgerEventType
    amount_paise: int = Field(ge=0)
    payment_channel: OrderPaymentChannel
    allocation: dict[str, int] = Field(default_factory=dict)
    linked_event_id: UUID | None = None
    note: str | None = Field(default=None, max_length=240)


class OrderLedgerProjectionResponse(BaseModel):
    order_id: UUID
    order_total_paise: int
    recognized_sales_paise: int
    advance_liability_paise: int
    physical_cash_received_paise: int
    digital_received_paise: int
    outstanding_credit_paise: int
    net_returns_paise: int
    handover_completed: bool
    event_count: int
    conservation_balanced: bool


class OrderLedgerEventReceipt(BaseModel):
    event_id: UUID
    order_id: UUID
    operation_id: str
    event_type: OrderLedgerEventType
    amount_paise: int
    payment_channel: OrderPaymentChannel
    linked_event_id: UUID | None = None
    payload_digest: str
    deduplicated: bool = False
    created_at: datetime
    projection: OrderLedgerProjectionResponse


class OrderLedgerReconcileResponse(BaseModel):
    reconciliation_status: Literal["committed", "status_unknown"]
    operation_id: str
    receipt: OrderLedgerEventReceipt | None = None


# --- Bootstrap Config & Gated QA Inspector ---


class BootstrapConfigResponse(BaseModel):
    app_env: str
    qa_enabled: bool
    slices: dict[str, bool]
    domains_enabled: dict[str, bool]
    domain_packs: list[dict[str, Any]]
    supported_languages: list[dict[str, str]]
    arena_catalog: dict[str, list[dict[str, str]]]
    active_models: dict[str, str]


class QaPersonaResetRequest(BaseModel):
    persona: Literal["lakshmi", "anitha", "ramesh"]


class QaPersonaResetResponse(BaseModel):
    persona: str
    founder_id: UUID
    display_name: str
    phone: str
    business_category: str
    economic_archetype: str
    entry_mode: str
    preferred_language: str
    access_token: str


class QaPreflightCheckItem(BaseModel):
    key: str
    label: str
    ok: bool
    detail: str
    meta: dict[str, Any] = Field(default_factory=dict)


class QaPreflightResponse(BaseModel):
    checked_at: datetime
    app_env: str
    overall_ok: bool
    checks: list[QaPreflightCheckItem]


# --- Intelligent AI Co-Founder Orchestration ("AI Proposes, Founder Approves") ---

CoFounderWorkflowStage = Literal[
    "S1_IDEA_SETUP",
    "S2_PRICING_FEES",
    "S3_GET_CUSTOMERS",
    "S4_PAPERWORK_OFFICE",
    "S5_DAILY_RUN",
]

CoFounderIntent = Literal[
    "explore_business",
    "plan_profit",
    "record_money",
    "check_schemes",
    "scan_bill",
    "business_playbook_guide",
    "locate_office",
    "generate_document",
    "clarify",
    "cancel",
]


class CoFounderHistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=1000)
    intent: str | None = Field(default=None, max_length=64)
    stage: CoFounderWorkflowStage | None = None


AreaType = Literal["metro", "rural_aspirational"]
AreaClassification = Literal["metro", "rural_aspirational", "unknown"]


class CoFounderPricingSnapshot(BaseModel):
    selling_price_per_unit_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    unit_cost_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    units_per_day: int | None = Field(default=None, ge=1)
    daily_profit_inr: Decimal | None = None
    monthly_profit_inr: Decimal | None = None
    unit_label: str | None = Field(default=None, max_length=40)


class CoFounderActiveBusinessInput(BaseModel):
    business_key: str | None = Field(default=None, max_length=64)
    title: str | None = Field(default=None, max_length=160)
    business_category: BusinessCategory | None = None
    startup_budget_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    safe_reserve_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    total_savings_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    pincode: str | None = Field(default=None, max_length=12)
    state: str | None = Field(default=None, max_length=80)
    area_type: AreaType | None = None
    current_stage: CoFounderWorkflowStage = "S1_IDEA_SETUP"
    completed_stages: list[CoFounderWorkflowStage] = Field(default_factory=list)
    pricing_snapshot: CoFounderPricingSnapshot | None = None


class CoFounderContextInput(BaseModel):
    business_category: BusinessCategory | None = None
    offering_name: str | None = Field(default=None, max_length=160)
    business_limit_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    total_savings_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    household_reserve_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    daily_hours: Decimal = Field(default=Decimal("4"), gt=Decimal("0"), le=Decimal("16"))
    state: str = Field(default="Telangana", max_length=80)
    pincode: str | None = Field(default=None, max_length=12)
    area_type: AreaType | None = None
    stage_step: int = Field(default=1, ge=1, le=5)


class CoFounderSchemeMatch(BaseModel):
    rule_code: str
    scheme_name: str
    outcome: Literal["applicable", "not_applicable", "missing_facts", "stale_or_paused", "unverified_lead"]
    matched_tier: str | None = None
    summary: str
    next_step: str
    source_url: str


class CoFounderBusinessOption(BaseModel):
    option_id: str
    title: str
    business_category: BusinessCategory = "custom"
    economic_archetype: EconomicArchetype = "make_to_order"
    unit_label: str = "pack"
    why_it_fits: str
    startup_cost_inr: Decimal
    recommended_total_savings_inr: Decimal
    recommended_home_reserve_inr: Decimal
    recommended_business_budget_inr: Decimal
    expected_daily_profit_min_inr: Decimal
    expected_daily_profit_max_inr: Decimal
    suggested_price_inr: Decimal
    suggested_unit_cost_inr: Decimal
    suggested_daily_units: int = Field(ge=1, default=10)
    first_three_steps: list[str] = Field(default_factory=list)
    schemes: list[CoFounderSchemeMatch] = Field(default_factory=list)


class CoFounderProfitProposal(BaseModel):
    scenario_name: str
    business_category: BusinessCategory = "food"
    economic_archetype: EconomicArchetype = "make_to_order"
    unit_label: str = "pack"
    selling_price_per_unit_inr: Decimal
    unit_cost_inr: Decimal
    units_per_day: int = Field(ge=1)
    founder_hours_per_day: Decimal = Field(default=Decimal("4"), ge=Decimal("0"))
    fixed_daily_overhead_inr: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    wastage_percent: Decimal = Field(default=Decimal("0"), ge=Decimal("0"), le=Decimal("100"))
    revenue_inr: Decimal
    total_operating_cost_inr: Decimal
    actual_profit_inr: Decimal
    cash_on_hand_inr: Decimal
    hourly_earnings_inr: Decimal | None = None
    shocked_plus_20_profit_inr: Decimal
    working_capital_needed_inr: Decimal
    exceeds_business_limit: bool = False
    break_even_units: int | None = None
    explanation: str


class CoFounderMoneyDraftProposal(BaseModel):
    action_id: str
    action_type: ActionType
    localized_action_label: str
    amount_inr: Decimal
    item: str
    note: str
    counterparty_label: str = ""
    expected_record_version: int = 1
    preview_hash: str | None = None
    expires_at: datetime | None = None
    capital_reserve_warning: bool = False
    over_limit_by_inr: Decimal = Decimal("0.00")
    warning_text: str | None = None


class CoFounderFeeTier(BaseModel):
    tier_name: str
    price_range_inr: str
    suggested_price_inr: Decimal
    suggested_unit_cost_inr: Decimal
    suggested_units: int = Field(ge=1, default=10)
    notes: str = ""


class CoFounderPlaybookGuide(BaseModel):
    business_key: str
    business_title: str
    fee_tiers: list[CoFounderFeeTier] = Field(default_factory=list)
    verified_profit_plan: CoFounderProfitProposal | None = None
    estimated_monthly_profit_inr: Decimal = Decimal("0.00")
    customer_acquisition_steps: list[str] = Field(default_factory=list)
    marketing_script: str = ""
    compliance_notes: list[str] = Field(default_factory=list)
    quick_actions: list[str] = Field(default_factory=list)


class CoFounderLocalOffice(BaseModel):
    office_type: Literal["dic", "lead_bank", "csc_meeseva", "municipal", "rseti", "bank_mitra", "block_office"]
    role_label: str
    name: str
    address: str
    phone: str = ""
    google_maps_url: str
    portal_url: str | None = None
    purpose_match: str = ""


class CoFounderPortalLink(BaseModel):
    label: str
    url: str


class CoFounderOfficeLocatorProposal(BaseModel):
    pincode: str
    locality: str
    district: str
    state: str
    area_type: AreaClassification = "unknown"
    area_classification: AreaClassification = "unknown"
    candidate_only: bool = False
    area_guidance: str = ""
    catchment_disambiguation_required: bool = False
    catchment_boundary_note: str = ""
    jurisdiction_warning_code: str | None = None
    source: Literal["curated_verified", "india_post_api", "postal_prefix_fallback"]
    gst_threshold_note: str
    offices: list[CoFounderLocalOffice] = Field(default_factory=list)
    documents_to_carry: list[str] = Field(default_factory=list)
    counter_script: str = ""
    official_portals: list[CoFounderPortalLink] = Field(default_factory=list)


class CoFounderDocumentPacketProposal(BaseModel):
    doc_type: Literal["loan_project_note", "registration_prep_kit"]
    title: str
    subtitle: str
    business_title: str
    business_category: BusinessCategory = "custom"
    pincode: str | None = None
    state: str = "Telangana"
    area_type: AreaType = "metro"
    startup_budget_inr: Decimal = Decimal("0.00")
    safe_reserve_inr: Decimal = Decimal("0.00")
    selling_price_inr: Decimal | None = None
    unit_cost_inr: Decimal | None = None
    units_per_day: int | None = None
    daily_profit_inr: Decimal | None = None
    monthly_profit_inr: Decimal | None = None
    safe_monthly_emi_inr: Decimal | None = None
    nearest_office_summary: str = ""
    checklist_items: list[str] = Field(default_factory=list)
    counter_script: str = ""
    official_portal_label: str = ""
    official_portal_url: str = ""
    scam_warning: str = ""
    privacy_notice: str = ""


class CoFounderDocumentPdfRequest(BaseModel):
    hide_amounts: bool = False
    doc_type: Literal["loan_project_note", "registration_prep_kit"]
    language_code: SupportedLanguageCode = "te"
    business_title: str = Field(min_length=1, max_length=160)
    business_category: BusinessCategory = "custom"
    business_key: str | None = Field(default=None, max_length=64)
    founder_name: str = Field(default="Micro-Entrepreneur", max_length=120)
    pincode: str | None = Field(default=None, max_length=12)
    state: str = Field(default="Telangana", max_length=80)
    area_type: AreaType | None = None
    startup_budget_inr: Decimal = Field(default=Decimal("4000"), ge=Decimal("0"))
    safe_reserve_inr: Decimal = Field(default=Decimal("6000"), ge=Decimal("0"))
    total_savings_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    selling_price_per_unit_inr: Decimal | None = Field(default=None, gt=Decimal("0"))
    unit_cost_inr: Decimal | None = Field(default=None, ge=Decimal("0"))
    units_per_day: int | None = Field(default=None, ge=1)
    unit_label: str = Field(default="unit", max_length=40)
    scheme_focus: str | None = Field(default=None, max_length=120)
    counter_script: str | None = Field(default=None, max_length=500)


class CoFounderClarifyOption(BaseModel):
    label: str
    reply_text: str


class CoFounderProposal(BaseModel):
    proposal_id: str
    intent: CoFounderIntent
    title: str
    summary: str
    can_approve: bool = False
    business_options: list[CoFounderBusinessOption] = Field(default_factory=list)
    profit_plan: CoFounderProfitProposal | None = None
    money_drafts: list[CoFounderMoneyDraftProposal] = Field(default_factory=list)
    schemes: list[CoFounderSchemeMatch] = Field(default_factory=list)
    clarify_options: list[CoFounderClarifyOption] = Field(default_factory=list)
    playbook_guide: CoFounderPlaybookGuide | None = None
    office_locator: CoFounderOfficeLocatorProposal | None = None
    document_packet: CoFounderDocumentPacketProposal | None = None
    bill_scan_hint: str | None = None


class CoFounderTurnRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    language_code: SupportedLanguageCode = "te"
    founder_context: CoFounderContextInput | None = None
    history: list[CoFounderHistoryTurn] = Field(default_factory=list, max_length=12)
    active_business: CoFounderActiveBusinessInput | None = None


class ExtractedScopeInfo(BaseModel):
    work_place: str | None = None
    sell_place: str | None = None
    cross_jurisdiction: bool = False
    negated_loan: bool = False
    buyer_focus: bool = False


class CoFounderTurnResponse(BaseModel):
    turn_id: str
    transcript: str
    language_code: str
    intent: CoFounderIntent
    assistant_reply: str
    spoken_reply: str
    proposal: CoFounderProposal | None = None
    next_suggestions: list[str] = Field(default_factory=list)
    provider: str = "mock"
    workflow_stage: CoFounderWorkflowStage = "S1_IDEA_SETUP"
    completed_stages: list[CoFounderWorkflowStage] = Field(default_factory=list)
    resolved_state: str | None = None
    resolved_pincode: str | None = None
    resolved_area_type: AreaClassification = "unknown"
    extracted_scope: ExtractedScopeInfo | None = None


class CoFounderBusinessSetupApply(BaseModel):
    venture_operation_id: UUID | None = None
    business_category: BusinessCategory = "custom"
    offering_name: str = Field(min_length=2, max_length=160)
    unit_label: str = Field(default="pack", max_length=40)
    entry_mode: EntryMode = "start_new"
    daily_hours: Decimal = Field(default=Decimal("4"), gt=Decimal("0"), le=Decimal("16"))
    total_savings_inr: Decimal = Field(ge=Decimal("0"))
    household_reserve_inr: Decimal = Field(ge=Decimal("0"))
    skills: list[str] = Field(default_factory=list)
    equipment: list[str] = Field(default_factory=list)


class CoFounderProfitApply(BaseModel):
    operation_id: str | None = Field(default=None, min_length=8, max_length=64)
    scenario_name: str = Field(default="Co-Founder Profit Check", max_length=160)
    business_category: BusinessCategory = "food"
    economic_archetype: EconomicArchetype = "make_to_order"
    unit_label: str = Field(default="pack", max_length=40)
    selling_price_per_unit_inr: Decimal = Field(gt=Decimal("0"))
    unit_cost_inr: Decimal = Field(ge=Decimal("0"))
    units_per_day: int = Field(ge=1)
    founder_hours_per_day: Decimal = Field(default=Decimal("4"), ge=Decimal("0"))
    fixed_daily_overhead_inr: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    wastage_percent: Decimal = Field(default=Decimal("0"), ge=Decimal("0"), le=Decimal("100"))


class CoFounderMoneyApply(BaseModel):
    operation_id: str = Field(min_length=8, max_length=120)
    action_id: str = Field(min_length=1, max_length=120)
    action_type: ActionType
    amount_inr: Decimal = Field(gt=Decimal("0"))
    item: str = Field(default="", max_length=120)
    note: str = Field(default="", max_length=240)
    counterparty_label: str | None = Field(default=None, max_length=120)
    expected_record_version: int = Field(ge=0, default=1)
    expires_at: datetime | None = None
    preview_hash: str | None = None


class CoFounderApplyRequest(BaseModel):
    apply_type: Literal["business_setup", "profit_plan", "money_entry"]
    language_code: SupportedLanguageCode = "te"
    practice_mode: bool = False
    business_setup: CoFounderBusinessSetupApply | None = None
    profit_plan: CoFounderProfitApply | None = None
    money_entry: CoFounderMoneyApply | None = None


class CoFounderMoneyReceipt(BaseModel):
    """Canonical money details from an authenticated, remotely persisted transaction."""

    operation_id: str = Field(min_length=8, max_length=120)
    action_type: ActionType
    amount_inr: Decimal = Field(gt=Decimal("0"))


class CoFounderApplyResponse(BaseModel):
    money_receipt: CoFounderMoneyReceipt | None = None
    applied: bool
    persisted_remotely: bool
    apply_type: Literal["business_setup", "profit_plan", "money_entry"]
    message: str
    transaction_id: UUID | None = None
    scenario_id: UUID | None = None
    venture_id: UUID | None = None
    venture_case_revision: int | None = Field(default=None, ge=1)
    business_limit_inr: Decimal | None = None
    household_reserve_inr: Decimal | None = None
    total_savings_inr: Decimal | None = None
    actual_profit_inr: Decimal | None = None
    capital_reserve_warning: bool = False
    over_limit_by_inr: Decimal = Decimal("0.00")
    warning_text: str | None = None


# Additive Co-Founder v1 wire contracts. The original /turn and /apply DTOs
# intentionally remain unchanged. FounderCaseV1 is output-only.
class CoFounderStreamRequest(CoFounderTurnRequest):
    model_config = ConfigDict(extra="forbid")
    hide_amounts: bool = False


CoFounderStreamTool = Literal["location", "economics", "schemes", "playbook", "document"]
CoFounderStreamStage = Literal["received", "routing", "verifying", "ready"]
CoFounderRehearsalRole = Literal["bank", "block_nrlm", "csc"]
CoFounderRehearsalStep = Literal[1, 2, 3]


class _CoFounderWireModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class FounderCaseV1(_CoFounderWireModel):
    version: Literal[1] = 1
    business_key: str | None = Field(default=None, max_length=64)
    workflow_stage: CoFounderWorkflowStage
    completed_stages: list[CoFounderWorkflowStage] = Field(default_factory=list, max_length=5)
    pincode: str | None = Field(default=None, pattern=r"^[1-9][0-9]{5}$")
    state: str | None = Field(default=None, max_length=80)
    area_type: AreaType | None = None
    area_source: Literal["curated_pin", "postal_directory", "user_reported", "unknown"] = "unknown"

    @field_validator("completed_stages")
    @classmethod
    def unique_stages(cls, stages: list[CoFounderWorkflowStage]) -> list[CoFounderWorkflowStage]:
        if len(set(stages)) != len(stages):
            raise ValueError("Completed stages must be unique.")
        return stages


class CoFounderStageUpdatePayload(_CoFounderWireModel):
    stage: CoFounderStreamStage


class CoFounderToolStartPayload(_CoFounderWireModel):
    tool: CoFounderStreamTool


class CoFounderToolResultPayload(_CoFounderWireModel):
    tool: CoFounderStreamTool
    status: Literal["ok", "skipped", "unavailable"]


class CoFounderAssistantDeltaPayload(_CoFounderWireModel):
    text: str = Field(min_length=1, max_length=8000)


class CoFounderStreamError(_CoFounderWireModel):
    code: Literal["turn_failed", "timed_out"]
    retryable: bool


class CoFounderResearchResource(_CoFounderWireModel):
    """Source-reviewed informational guidance; not individual eligibility."""

    record_id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,47}$")
    revision: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=240)
    guidance: str = Field(min_length=1, max_length=240)
    source_url: str = Field(min_length=1, max_length=2048, pattern=r"^https://[^/?#]+\.(gov|nic)\.in(?:/[^?#]*)?$")
    source_label: str = Field(min_length=1, max_length=240)
    checked_on: date
    review_by: date
    locale: str = Field(pattern=r"^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$")
    locale_fallback: bool
    jurisdiction: str = Field(min_length=2, max_length=240)

    @field_validator("source_url")
    @classmethod
    def government_source_only(cls, value: str) -> str:
        parsed = urlsplit(value)
        if (
            parsed.scheme != "https"
            or parsed.hostname is None
            or not parsed.hostname.endswith((".gov.in", ".nic.in"))
            or parsed.netloc != parsed.hostname
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError("Expected official HTTPS source.")
        return value

    @model_validator(mode="after")
    def valid_review_period(self) -> "CoFounderResearchResource":
        if self.checked_on >= self.review_by:
            raise ValueError("Invalid source review dates.")
        return self


class CoFounderFinalTurnPayload(_CoFounderWireModel):
    turn: CoFounderTurnResponse | None = None
    error: CoFounderStreamError | None = None
    proposals: list[CoFounderProposal] = Field(default_factory=list, max_length=8)
    founder_case: FounderCaseV1 | None = None
    research_resources: list[CoFounderResearchResource] = Field(default_factory=list, max_length=3)

    @model_validator(mode="after")
    def validate_terminal(self) -> "CoFounderFinalTurnPayload":
        if (self.turn is None) == (self.error is None):
            raise ValueError("Exactly one of turn and error is required.")
        if self.error is not None and (self.proposals or self.founder_case is not None or self.research_resources):
            raise ValueError("An unsuccessful turn cannot contain proposals, case, or resources.")
        if self.turn is not None and self.turn.intent == "cancel" and self.research_resources:
            raise ValueError("A cancelled turn cannot contain resources.")
        proposal_ids = [p.proposal_id for p in self.proposals]
        if self.turn is not None and self.turn.proposal is not None:
            proposal_ids.append(self.turn.proposal.proposal_id)
        if len(set(proposal_ids)) != len(proposal_ids):
            raise ValueError("A proposal may appear only once per terminal frame.")
        return self


class _CoFounderFrame(_CoFounderWireModel):
    version: Literal[1] = 1
    turn_id: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")
    seq: int = Field(ge=1)


class CoFounderStageUpdateEvent(_CoFounderFrame):
    type: Literal["stage_update"]
    payload: CoFounderStageUpdatePayload


class CoFounderToolStartEvent(_CoFounderFrame):
    type: Literal["tool_start"]
    payload: CoFounderToolStartPayload


class CoFounderToolResultEvent(_CoFounderFrame):
    type: Literal["tool_result"]
    payload: CoFounderToolResultPayload


class CoFounderAssistantDeltaEvent(_CoFounderFrame):
    type: Literal["assistant_delta"]
    payload: CoFounderAssistantDeltaPayload


class CoFounderFinalTurnEvent(_CoFounderFrame):
    type: Literal["final_turn"]
    payload: CoFounderFinalTurnPayload


class CoFounderStreamEvent(RootModel[Annotated[
    CoFounderStageUpdateEvent | CoFounderToolStartEvent | CoFounderToolResultEvent
    | CoFounderAssistantDeltaEvent | CoFounderFinalTurnEvent, Field(discriminator="type"),
]]):
    """The JSON value of one SSE data field, not an unframed JSON response."""


class _ReviewedIntentWire(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


class _ReviewedIntentVersion(_ReviewedIntentWire):
    version: Literal[1]

    @field_validator("version", mode="before")
    @classmethod
    def integer_version(cls, value: object) -> object:
        if type(value) is not int:
            raise ValueError("Expected integer version.")
        return value


class CoFounderReviewedCritique(_ReviewedIntentVersion):
    intent: Literal["critique"]
    basis: Literal["buyer_signal_reported", "unknown"]


class CoFounderReviewedDiscovery(_ReviewedIntentVersion):
    intent: Literal["discover"]
    basis: Literal["available_tools_time_reported", "unknown"]


class CoFounderReviewedOperating(_ReviewedIntentVersion):
    intent: Literal["operate"]
    basis: Literal["handover_question", "payment_status_question", "unknown"]


class CoFounderReviewedIntentRequest(_ReviewedIntentWire):
    """Closed self-report for one check. No transcript or legacy context is accepted."""
    reviewed_intent: Annotated[
        CoFounderReviewedCritique | CoFounderReviewedDiscovery | CoFounderReviewedOperating,
        Field(discriminator="intent"),
    ]
    language_code: Literal["en", "te", "hi"]
    hide_amounts: Literal[False]

    @field_validator("hide_amounts", mode="before")
    @classmethod
    def explicitly_visible(cls, value: object) -> object:
        if value is not False:
            raise ValueError("This review requires explicit visibility.")
        return value


class _ReviewedCheck(_ReviewedIntentVersion):
    evidence: Literal["noneAdmitted"]
    action_authorized: Literal[False]

    @field_validator("action_authorized", mode="before")
    @classmethod
    def no_actions(cls, value: object) -> object:
        if value is not False:
            raise ValueError("This check never authorizes an action.")
        return value


class CoFounderCritiqueCheck(_ReviewedCheck):
    intent: Literal["critique"]
    status: Literal["one_check"]
    next_check: Literal["ask_buyer_alternative"]


class CoFounderDiscoveryCheck(_ReviewedCheck):
    intent: Literal["discover"]
    status: Literal["one_check"]
    next_check: Literal["compare_no_spend_tasks"]


class CoFounderOperatingCheck(_ReviewedCheck):
    intent: Literal["operate"]
    status: Literal["one_check"]
    next_check: Literal["rehearse_handover", "check_payment_record"]


class CoFounderClarifyCritique(_ReviewedCheck):
    intent: Literal["critique"]
    status: Literal["needs_clarification"]
    next_check: Literal["clarify_buyer_signal"]


class CoFounderClarifyDiscovery(_ReviewedCheck):
    intent: Literal["discover"]
    status: Literal["needs_clarification"]
    next_check: Literal["clarify_available_tools_time"]


class CoFounderClarifyOperating(_ReviewedCheck):
    intent: Literal["operate"]
    status: Literal["needs_clarification"]
    next_check: Literal["clarify_operating_question"]


class CoFounderReviewedFinalPayload(_ReviewedIntentWire):
    reviewed_intent_result: Annotated[
        CoFounderCritiqueCheck | CoFounderDiscoveryCheck | CoFounderOperatingCheck |
        CoFounderClarifyCritique | CoFounderClarifyDiscovery | CoFounderClarifyOperating,
        Field(discriminator="next_check"),
    ]


class CoFounderReviewedFinalEvent(_CoFounderFrame):
    type: Literal["final_turn"]
    payload: CoFounderReviewedFinalPayload


class CoFounderTextStreamEvent(RootModel[CoFounderStreamEvent | CoFounderReviewedFinalEvent]):
    """One SSE data field for text only. A reviewed terminal is not a legacy turn."""


class _CritiqueV2Wire(_ReviewedIntentWire):
    version: Literal[2]

    @field_validator("version", mode="before")
    @classmethod
    def integer_version(cls, value: object) -> object:
        if type(value) is not int:
            raise ValueError("Expected integer version.")
        return value


class ReviewedCritiqueBasisV2(_CritiqueV2Wire):
    intent: Literal["critique"]
    friction: Literal["founder_reported_current", "hypothesis", "unknown"]
    buyer_conversation: Literal["yes", "no", "unknown"]
    observe_current_process: Literal["yes", "no", "unknown"]
    mode: Literal["no_spend_only"]


class ReviewedCritiqueRequestV2(_ReviewedIntentWire):
    reviewed_intent: ReviewedCritiqueBasisV2
    language_code: Literal["en", "te", "hi"]
    hide_amounts: Literal[False]

    @field_validator("hide_amounts", mode="before")
    @classmethod
    def explicit_visible_visit(cls, value: object) -> object:
        if value is not False:
            raise ValueError("Explicit visibility required.")
        return value


class BuyerConversationOption(_ReviewedIntentWire):
    route: Literal["ask_buyer_current_alternative"]
    support: Literal["conversation_reported_feasible"]
    learns: Literal["what_buyer_says_they_do_now"]
    limitation: Literal["answer_is_not_observed_behavior"]


class ProcessObservationOption(_ReviewedIntentWire):
    route: Literal["observe_current_process_without_contact"]
    support: Literal["observation_reported_feasible"]
    learns: Literal["where_the_current_process_has_friction"]
    limitation: Literal["observation_does_not_explain_buyer_preference"]


class _CritiqueV2Result(_CritiqueV2Wire):
    intent: Literal["critique"]
    evidence: Literal["noneAdmitted"]
    action_authorized: Literal[False]


class CritiqueCompareV2(_CritiqueV2Result):
    status: Literal["compare_two"]
    options: tuple[BuyerConversationOption | ProcessObservationOption, BuyerConversationOption | ProcessObservationOption]
    question: Literal["which_uncertainty_matters_alternative_or_process"]

    @model_validator(mode="after")
    def distinct_routes(self):
        if self.options[0].route == self.options[1].route:
            raise ValueError("Two different checks required.")
        return self


class CritiqueConversationV2(_CritiqueV2Result):
    status: Literal["conversation_only"]
    option: BuyerConversationOption
    held_prerequisite: Literal["observation_reported_unavailable", "observation_feasibility_unknown"]
    question: Literal["what_does_buyer_do_instead"]


class CritiqueObservationV2(_CritiqueV2Result):
    status: Literal["observation_only"]
    option: ProcessObservationOption
    held_prerequisite: Literal["conversation_reported_unavailable", "conversation_feasibility_unknown"]
    question: Literal["where_does_current_process_become_difficult"]


class CritiqueClarificationV2(_CritiqueV2Result):
    status: Literal["needs_clarification"]
    question: Literal[
        "is_friction_reported_or_assumed", "has_friction_been_observed",
        "is_buyer_conversation_feasible", "is_process_observation_feasible",
        "is_either_no_spend_check_possible_later", "recheck_reviewed_basis",
    ]


class ReviewedCritiquePayloadV2(_ReviewedIntentWire):
    reviewed_intent_result: Annotated[
        CritiqueCompareV2 | CritiqueConversationV2 | CritiqueObservationV2 | CritiqueClarificationV2,
        Field(discriminator="status"),
    ]


class ReviewedCritiqueFinalEventV2(_CoFounderFrame):
    type: Literal["final_turn"]
    payload: ReviewedCritiquePayloadV2


class CoFounderTextStreamWithCritiqueV2(RootModel[CoFounderTextStreamEvent | ReviewedCritiqueFinalEventV2]):
    """Text stream only. Existing v1/legacy and voice event models are not broadened."""


class CoFounderRehearsalRequest(_CoFounderWireModel):
    language_code: SupportedLanguageCode = "te"
    role: CoFounderRehearsalRole
    step: CoFounderRehearsalStep
    founder_context: CoFounderContextInput | None = None
    active_business: CoFounderActiveBusinessInput | None = None
    utterance: str | None = Field(default=None, max_length=1000)
    hide_amounts: bool = False


class CoFounderRehearsalResponse(_CoFounderWireModel):
    turn_id: str = Field(min_length=1, max_length=128)
    role: CoFounderRehearsalRole
    step: CoFounderRehearsalStep
    prompt: str = Field(min_length=1)
    coaching_tip: str = Field(min_length=1)
    anti_scam_tip: str = Field(min_length=1)
    complete: bool
    next_step: CoFounderRehearsalStep | None

    @model_validator(mode="after")
    def validate_progression(self) -> "CoFounderRehearsalResponse":
        if (self.complete and self.next_step is not None) or (
            not self.complete and (self.step == 3 or self.next_step != self.step + 1)
        ):
            raise ValueError("Invalid rehearsal progression.")
        return self
