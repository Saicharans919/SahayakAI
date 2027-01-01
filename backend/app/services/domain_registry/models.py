"""Validated Pydantic models for declarative Ring 2 Domain Packs (`domain_packs/*.json`)."""

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator

EconomicArchetype = Literal["make_to_order", "buy_resell", "service_time"]
OfferCardType = Literal["menu", "rate_card", "catalogue", "batch_card"]
BusinessCategory = Literal[
    "food",
    "tailoring",
    "retail_vending",
    "care_repair",
    "tuition",
    "crafts",
    "custom",
]


class LocalizedChip(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    en: str
    te: str
    hi: str
    kn: str
    ta: str
    ml: str


class StarterOptionTemplate(BaseModel):
    option_code: str = Field(min_length=2, max_length=64)
    title_en: str
    title_te: str
    title_hi: str = ""
    title_kn: str = ""
    title_ta: str = ""
    title_ml: str = ""
    preferred_startup_inr: Decimal
    preferred_hours: Decimal
    units_per_hour: int = Field(ge=1)
    price_multiplier: Decimal
    min_price_inr: Decimal
    compliance_note_en: str
    compliance_note_te: str
    compliance_note_hi: str = Field(min_length=1)

    @field_validator("compliance_note_hi")
    @classmethod
    def hindi_note_contains_native_text(cls, value: str) -> str:
        if not any("अ" <= char <= "ह" for char in value):
            raise ValueError("starter compliance_note_hi needs Hindi text")
        return value


class DefaultEconomics(BaseModel):
    selling_price_per_unit_inr: Decimal
    direct_cost_per_unit_inr: Decimal
    daily_units: int = Field(ge=1)
    founder_hours_per_day: Decimal
    fixed_daily_overhead_inr: Decimal = Decimal("0.00")
    wastage_percent: Decimal = Decimal("0.00")


class DomainPack(BaseModel):
    schema_version: str
    business_category: BusinessCategory
    economic_archetype: EconomicArchetype
    unit_label: str = Field(min_length=1, max_length=40)
    offer_card_type: OfferCardType
    requires_fssai: bool = False
    compliance_rule_ids: list[str] = Field(min_length=1)
    display_names: dict[str, str]
    unit_labels: dict[str, str]
    default_offering_name: dict[str, str]
    input_cost_labels: dict[str, str]
    skill_chips: list[LocalizedChip] = Field(min_length=1)
    equipment_chips: list[LocalizedChip] = Field(min_length=1)
    starter_options: list[StarterOptionTemplate] = Field(min_length=1, max_length=5)
    default_economics: DefaultEconomics
    sample_voice_utterance: str
    prompt_hints: str
    forbidden_terms: list[str] = Field(default_factory=list)

    def localized_name(self, lang_code: str) -> str:
        short = lang_code.split("-")[0].lower()
        return self.display_names.get(short) or self.display_names["en"]

    def localized_unit(self, lang_code: str) -> str:
        short = lang_code.split("-")[0].lower()
        return self.unit_labels.get(short) or self.unit_label

    def localized_offering(self, lang_code: str) -> str:
        short = lang_code.split("-")[0].lower()
        return self.default_offering_name.get(short) or self.default_offering_name["en"]
