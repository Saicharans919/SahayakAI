"""Trusted, versioned local playbook definitions; adding a venture requires only data.
No user input controls the resource path. Monetary inputs in the catalog are decimal strings.
"""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping
from decimal import Decimal
from functools import lru_cache
from importlib.resources import files
from types import MappingProxyType
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.services.domain_registry.models import BusinessCategory, EconomicArchetype

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]
Key = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,63}$")]


def _decimal_string(v: object) -> object:
    if not isinstance(v, str) or not re.fullmatch(r"(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,2})?", v):
        raise ValueError("Catalog money and time constants must be unsigned decimal strings")
    return v


Amount = Annotated[Decimal, BeforeValidator(_decimal_string), Field(ge=0, allow_inf_nan=False)]
Count = Annotated[int, Field(strict=True, ge=1, le=100000)]


class Row(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Localized(Row):
    te: Label
    hi: Label
    en: Label

    def in_lang(self, lang: str) -> str:
        return self.te if lang == "te" else self.hi if lang == "hi" else self.en


class FirstStep(Row):
    unknown: Localized
    metro: Localized
    rural_aspirational: Localized

    def for_area(self, area: str | None) -> Localized:
        if area == "rural_aspirational":
            return self.rural_aspirational
        return self.metro if area == "metro" else self.unknown


class FeeExample(Row):
    tier_name: Localized
    price_range_inr: Localized
    notes: Localized
    suggested_price_inr: Amount
    suggested_unit_cost_inr: Amount
    suggested_units: Count


class Scenario(Row):
    scenario_name: Localized
    business_category: BusinessCategory
    economic_archetype: EconomicArchetype
    unit_label: Key
    selling_price: Amount
    unit_cost: Amount
    units_per_day: Count
    founder_hours: Amount
    fixed_daily_overhead: Amount
    hours_per_unit: Amount


class Playbook(Row):
    key: Key
    title: Localized
    category_default: BusinessCategory | None
    aliases: tuple[Label, ...] = Field(min_length=1)
    tiers: tuple[FeeExample, ...] = Field(min_length=1, max_length=8)
    scenario: Scenario
    first_step: FirstStep
    steps: tuple[Localized, ...] = Field(min_length=1, max_length=4)
    pitch: Localized
    compliance: tuple[Localized, ...]
    prompt_note: Label
    sample_note: Localized

    @model_validator(mode="after")
    def consistent_category(self) -> Playbook:
        if self.key == "custom" or (self.category_default and self.scenario.business_category != self.category_default):
            raise ValueError("Reserved key or inconsistent default category")
        return self


class Catalog(Row):
    version: Literal[1]
    playbooks: tuple[Playbook, ...] = Field(min_length=1, max_length=512)

    @model_validator(mode="after")
    def unique_selectors(self) -> Catalog:
        keys = [p.key for p in self.playbooks]
        defaults = [p.category_default for p in self.playbooks if p.category_default]
        aliases = [normalise(a) for p in self.playbooks for a in p.aliases]
        if any(len(v) != len(set(v)) for v in (keys, defaults, aliases)):
            raise ValueError("Duplicate playbook key, normalized alias or category default")
        return self


def normalise(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


@lru_cache(maxsize=1)
def registry() -> Mapping[str, Playbook]:
    resource = files(__package__).joinpath("playbook_catalog.json")
    catalog = Catalog.model_validate_json(resource.read_bytes())
    return MappingProxyType({p.key: p for p in catalog.playbooks})


def _contains(text: str, alias: str) -> bool:
    # Allow inflected stems (cooking/teaching, Telugu and Hindi inflections), but
    # don't treat a word embedded inside an unrelated English word as a match.
    token = normalise(alias)
    if token.isascii():
        return re.search(r"(?<![a-z])" + re.escape(token), text) is not None
    return token in text


def resolve_playbook(title: str, category: str, message: str) -> str:
    rows = tuple(registry().values())
    for text in (normalise(message), normalise(title)):
        if not text:
            continue
        matches = [row.key for row in rows if any(_contains(text, term) for term in row.aliases)]
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1:
            return "custom"  # Ask for more detail rather than guessing the venture.
    return next((p.key for p in rows if p.category_default == normalise(category)), "custom")
