"""Deterministic, fail-closed lookup of reviewed public sources. No network or user store."""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import UTC, date, datetime
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    field_validator,
    model_validator,
)

Code = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,47}$")]
Locale = Annotated[str, StringConstraints(pattern=r"^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$")]
Short = Annotated[str, StringConstraints(min_length=1, max_length=240, strip_whitespace=True)]
Sector = Literal["food", "nonfood", "unknown"]
Topic = Literal["registration", "finance_preparation", "food_safety", "business_support"]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)


class _Jurisdiction(_Model):
    # Canonical administrative labels from a verified location, not an utterance/PIN.
    state: str | None = None
    district: str | None = None

    @field_validator("state", "district")
    @classmethod
    def _label(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = " ".join(value.casefold().split())
        if not 1 <= len(value) <= 64 or not re.fullmatch(r"[a-z]+(?:[ -][a-z]+)*", value):
            raise ValueError("use a canonical administrative label")
        return value

    @model_validator(mode="after")
    def _has_state(self):
        if self.district and not self.state:
            raise ValueError("district must be disambiguated with state")
        return self


class EvidenceQuery(_Jurisdiction):
    topic: Topic
    sector: Sector = "unknown"
    language: Locale = "en"
    allow_english_fallback: bool = False
    limit: int = Field(default=2, ge=1, le=3)


class LocalCopy(_Model):
    title: Short
    guidance: Short


class EvidenceRecord(_Jurisdiction):
    record_id: Code
    revision: int = Field(ge=1)
    claim_key: Code
    assertion_code: Code  # Reviewed meaning; unlike raw text, comparable across locales.
    topic: Topic
    sector: Literal["food", "nonfood", "all"]
    tags: tuple[Code, ...] = Field(min_length=1, max_length=8)
    source_url: str = Field(max_length=400)
    source_label: Short
    checked_on: date
    review_by: date
    source_updated_on: date | None = None
    effective_from: date | None = None
    effective_until: date | None = None
    withdrawn: bool = False
    evidence_limit: Short
    # Private immutable snapshot: not exposed to requests and never mutated by selection.
    translations: dict[Locale, LocalCopy] = Field(min_length=1, max_length=40)

    @field_validator("source_url")
    @classmethod
    def _official_https(cls, value: str) -> str:
        parsed = urlsplit(value)
        if (parsed.scheme != "https" or not parsed.hostname or not parsed.hostname.endswith((".gov.in", ".nic.in"))
                or parsed.username or parsed.password or parsed.port is not None or parsed.query or parsed.fragment):
            raise ValueError("only approved plain HTTPS government citation URLs")
        return value

    @model_validator(mode="after")
    def _dates(self):
        if self.checked_on >= self.review_by or (self.source_updated_on and self.source_updated_on > self.checked_on):
            raise ValueError("invalid review dates")
        if self.effective_from and self.effective_until and self.effective_from > self.effective_until:
            raise ValueError("invalid effective interval")
        return self


class Corpus(_Model):
    schema_version: Literal[1]
    snapshot: str = Field(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$")
    records: tuple[EvidenceRecord, ...] = Field(min_length=1, max_length=10000)

    @model_validator(mode="after")
    def _unique_revisions(self):
        seen = set()
        identity = {}
        for rec in self.records:
            key = (rec.record_id, rec.revision)
            stable = (rec.topic, rec.claim_key, rec.sector, rec.state, rec.district)
            if key in seen or identity.setdefault(rec.record_id, stable) != stable:
                raise ValueError("duplicate revision or changed identity")
            seen.add(key)
        return self


class EvidenceItem(_Model):
    record_id: Code
    revision: int
    title: str
    guidance: str
    source_url: str
    source_label: str
    checked_on: date
    review_by: date
    locale: str
    locale_fallback: bool
    jurisdiction: str


class EvidenceResult(_Model):
    status: Literal["found", "no_match", "needs_review", "language_unavailable", "unavailable"]
    items: tuple[EvidenceItem, ...] = ()
    snapshot: str | None = None


def select_evidence(query: EvidenceQuery, corpus: Corpus, *, as_of: date) -> EvidenceResult:
    """Pure time-injected selector. More local is not automatically eligible."""
    def result(status, items=()):
        return EvidenceResult(status=status, items=items, snapshot=corpus.snapshot)
    # A later withdrawn, expired or stale revision may never revive older guidance.
    latest: dict[str, EvidenceRecord] = {}
    for rec in corpus.records:
        if rec.topic != query.topic or rec.checked_on > as_of:
            continue
        if (rec.state and rec.state != query.state) or (rec.district and rec.district != query.district):
            continue
        if rec.sector != "all" and rec.sector != query.sector:
            continue
        if rec.effective_from and as_of < rec.effective_from:
            continue
        prev = latest.get(rec.record_id)
        if prev is None or rec.revision > prev.revision:
            latest[rec.record_id] = rec

    groups: dict[str, list[EvidenceRecord]] = defaultdict(list)
    for rec in latest.values():
        groups[rec.claim_key].append(rec)
    if not groups:
        return result("no_match")

    def rank(rec: EvidenceRecord):
        return (int(bool(rec.state)) + int(bool(rec.district)), int(rec.sector != "all"))

    ranked = []
    needs_review = missing_language = False
    for candidates in groups.values():
        # A specific withdrawn/expired/conflicted fact must not be replaced by a general one.
        best = max(rank(rec) for rec in candidates)
        top = [rec for rec in candidates if rank(rec) == best]
        if (any(r.withdrawn or as_of > r.review_by or (r.effective_until and as_of > r.effective_until) for r in top)
                or len({r.assertion_code for r in top}) > 1):
            needs_review = True
            continue
        available = []
        for rec in top:
            language = query.language if query.language in rec.translations else (
                "en" if query.allow_english_fallback and "en" in rec.translations else None)
            if language is not None:
                available.append((language != query.language, -rec.checked_on.toordinal(), rec.record_id, language, rec))
        if not available:
            missing_language = True
            continue
        fallback, checked, record_id, language, rec = min(available, key=lambda x: x[:3])
        copy = rec.translations[language]
        item = EvidenceItem(record_id=record_id, revision=rec.revision, title=copy.title, guidance=copy.guidance,
                            source_url=rec.source_url, source_label=rec.source_label, checked_on=rec.checked_on,
                            review_by=rec.review_by, locale=language, locale_fallback=fallback,
                            jurisdiction="/".join(x for x in ("IN", rec.state, rec.district) if x))
        ranked.append(((-best[0], -best[1], fallback, checked, record_id), item))
    if ranked:
        return result("found", tuple(x[1] for x in sorted(ranked)[:query.limit]))
    return result("needs_review" if needs_review else "language_unavailable" if missing_language else "no_match")


@lru_cache(maxsize=1)
def _read_snapshot() -> Corpus:
    # Same read-only corpus mount as Compose. No Settings() or loading of environment secrets.
    # __file__ is /app/app/services/knowledge/retrieval.py in the existing container.
    local = Path(__file__).resolve().parents[4] / "policy_corpus" / "knowledge" / "guidance_v1.json"
    candidate = local if local.is_file() else Path("/policy_corpus/knowledge/guidance_v1.json")
    with candidate.open("rb") as source:
        blob = source.read(4_000_001)
    if len(blob) > 4_000_000:
        raise ValueError("knowledge snapshot outside size budget")
    return Corpus.model_validate_json(blob)


def retrieve_evidence(query: EvidenceQuery, *, as_of: date | None = None) -> EvidenceResult:
    """No network, no database writes, no personal input and no model calls."""
    try:
        corpus = _read_snapshot()
    except (OSError, ValidationError, ValueError):
        return EvidenceResult(status="unavailable")
    return select_evidence(query, corpus, as_of=as_of or datetime.now(UTC).date())
