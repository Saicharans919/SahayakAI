"""Schema validation and loader for policy_corpus/rules_seed.json."""

import json
from datetime import date, datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, HttpUrl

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
    fallback_rule_codes: list[str] = Field(default_factory=list)


class PolicyCorpusSeed(BaseModel):
    schema_version: str
    vertical: str
    rules: list[AuditableRuleSeed] = Field(min_length=1)


def load_policy_corpus(corpus_dir: Path | None = None) -> PolicyCorpusSeed:
    """Load and strictly validate policy_corpus/rules_seed.json."""
    target_dir = corpus_dir if corpus_dir is not None else get_settings().policy_corpus_dir
    if not (target_dir / "rules_seed.json").exists():
        docker_fallback = Path("/policy_corpus")
        if (docker_fallback / "rules_seed.json").exists():
            target_dir = docker_fallback
    seed_path = target_dir / "rules_seed.json"
    raw = json.loads(seed_path.read_text(encoding="utf-8"))
    return PolicyCorpusSeed.model_validate(raw)
