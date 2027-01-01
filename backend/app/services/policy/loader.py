"""Schema validation and loader for policy_corpus/rules_seed.json."""

import json
from datetime import UTC, date, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator

from app.core.config import get_settings


class AuditableRuleSeed(BaseModel):
    rule_code: str = Field(min_length=3, max_length=64)
    scheme_name: str = Field(min_length=3, max_length=200)
    authority: str = Field(min_length=3, max_length=200)
    document_id: str = Field(min_length=2, max_length=120)
    clause: str = Field(min_length=3)
    source_url: HttpUrl
    jurisdiction: str = Field(min_length=2, max_length=64)
    effective_from: date
    effective_to: date | None = None
    retrieved_at: datetime
    reviewed_at: datetime | None = None
    reviewer: str | None = None
    source_sha256: str = Field(min_length=8, max_length=128)
    status: Literal["active", "paused", "superseded"]
    applicable_categories: list[str] = Field(
        default_factory=lambda: [
            "food",
            "tailoring",
            "retail_vending",
            "care_repair",
            "tuition",
            "crafts",
            "custom",
        ]
    )
    required_facts: list[str] = Field(default_factory=list)
    conditions: dict[str, Any] = Field(default_factory=dict)
    guardrail: str = Field(min_length=5)
    guardrail_te: str = ""
    guardrail_hi: str = ""
    fallback_rule_codes: list[str] = Field(default_factory=list)


class PolicyCorpusSeed(BaseModel):
    schema_version: str
    vertical: str
    rules: list[AuditableRuleSeed] = Field(min_length=1)


class DistrictContactSeed(BaseModel):
    category: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=3, max_length=200)
    district: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=120)
    contact_channel: str = Field(min_length=2, max_length=200)
    address_or_portal: str = Field(min_length=2, max_length=300)
    runtime_admission: Literal[True]
    verification_status: Literal["official_portal_verified"]
    # This curated seed has one recorded provenance tag. Adding another is a
    # reviewed schema change, not a heuristic judgment about a witness's name.
    verified_by: Literal["QA2_OFFICIAL_PORTAL_SEED"]
    verified_at: datetime

    @field_validator("runtime_admission", mode="before")
    @classmethod
    def _require_explicit_admission(cls, value: object) -> bool:
        if value is not True:
            raise ValueError("An active contact seed requires explicit boolean admission")
        return True

    @field_validator("verified_at", mode="before")
    @classmethod
    def _require_dated_provenance(cls, value: object) -> datetime:
        if isinstance(value, str) and "T" in value:
            value = datetime.fromisoformat(value)
        if not isinstance(value, datetime) or value.utcoffset() is None or value > datetime.now(UTC):
            raise ValueError("A portal check requires a recorded, nonfuture timestamp with a timezone")
        return value


class DistrictContactsTemplate(BaseModel):
    schema_version: str
    contacts: list[DistrictContactSeed] = Field(min_length=1)


def _resolve_corpus_file(filename: str, corpus_dir: Path | None = None) -> Path:
    target_dir = corpus_dir if corpus_dir is not None else get_settings().policy_corpus_dir
    if not (target_dir / filename).exists():
        docker_fallback = Path("/policy_corpus")
        if (docker_fallback / filename).exists():
            target_dir = docker_fallback
    return target_dir / filename


@lru_cache(maxsize=8)
def _load_policy_corpus_cached(resolved_path: str) -> PolicyCorpusSeed:
    raw = json.loads(Path(resolved_path).read_text(encoding="utf-8"))
    return PolicyCorpusSeed.model_validate(raw)


def load_policy_corpus(corpus_dir: Path | None = None) -> PolicyCorpusSeed:
    """Load, strictly validate, and cache policy_corpus/rules_seed.json."""
    seed_path = _resolve_corpus_file("rules_seed.json", corpus_dir)
    return _load_policy_corpus_cached(str(seed_path.resolve()))


def clear_policy_corpus_cache() -> None:
    _load_policy_corpus_cached.cache_clear()


def load_district_contacts(corpus_dir: Path | None = None) -> DistrictContactsTemplate:
    """Load and validate policy_corpus/district_contacts_template.json (single source of truth)."""
    contacts_path = _resolve_corpus_file("district_contacts_template.json", corpus_dir)
    raw = json.loads(contacts_path.read_text(encoding="utf-8"))
    return DistrictContactsTemplate.model_validate(raw)
