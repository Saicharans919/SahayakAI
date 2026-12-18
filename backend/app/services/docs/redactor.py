"""Deterministic PII and financial identifier redaction before document storage (F05)."""

import re
from dataclasses import dataclass, field

_PATTERNS: tuple[tuple[str, re.Pattern[str], str], ...] = (
    ("pan", re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b"), "[REDACTED_PAN]"),
    ("ifsc", re.compile(r"\b[A-Z]{4}0[A-Z0-9]{6}\b"), "[REDACTED_IFSC]"),
    ("aadhaar", re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b"), "[REDACTED_AADHAAR]"),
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
    """Mask PAN, IFSC, Aadhaar, and bank account numbers before persisting scanned text."""
    text = raw_text
    counts: dict[str, int] = {}
    for label, pattern, replacement in _PATTERNS:
        text, num_subs = pattern.subn(replacement, text)
        if num_subs > 0:
            counts[label] = num_subs
    return RedactionResult(redacted_text=text, counts=counts)
