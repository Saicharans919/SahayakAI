"""Deterministic PII and financial identifier redaction before document storage (F05)."""

import re
from dataclasses import dataclass, field
from typing import Any

_PATTERNS: tuple[tuple[str, re.Pattern[str], str], ...] = (
    ("pan", re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b"), "[REDACTED_PAN]"),
    ("ifsc", re.compile(r"\b[A-Z]{4}0[A-Z0-9]{6}\b"), "[REDACTED_IFSC]"),
    ("aadhaar", re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b"), "[REDACTED_AADHAAR]"),
    (
        "phone",
        re.compile(r"(?:\+91[\s-]?|\b0)?[6-9]\d{4}[\s-]?\d{5}\b"),
        "[REDACTED_PHONE]",
    ),
    ("bank_account", re.compile(r"\b\d{9,18}\b"), "[REDACTED_ACCOUNT]"),
)


@dataclass(frozen=True, slots=True)
class RedactionResult:
    redacted_text: str
    counts: dict[str, int] = field(default_factory=dict)

    @property
    def total_redactions(self) -> int:
        return sum(self.counts.values())


def redact_sensitive_identifiers(raw_text: str) -> RedactionResult:
    """Mask PAN, IFSC, Aadhaar, Indian phone numbers, and bank accounts before persistence."""
    text = raw_text
    counts: dict[str, int] = {}
    for label, pattern, replacement in _PATTERNS:
        text, num_subs = pattern.subn(replacement, text)
        if num_subs > 0:
            counts[label] = num_subs
    return RedactionResult(redacted_text=text, counts=counts)


def redact_nested_value(value: Any) -> tuple[Any, dict[str, int]]:
    """Recursively redact sensitive identifiers across nested dicts, lists, and strings."""
    totals: dict[str, int] = {}

    def _merge(counts: dict[str, int]) -> None:
        for k, v in counts.items():
            totals[k] = totals.get(k, 0) + v

    def _walk(node: Any) -> Any:
        if isinstance(node, str):
            res = redact_sensitive_identifiers(node)
            _merge(res.counts)
            return res.redacted_text
        if isinstance(node, list):
            return [_walk(item) for item in node]
        if isinstance(node, dict):
            return {k: _walk(v) for k, v in node.items()}
        return node

    return _walk(value), totals
