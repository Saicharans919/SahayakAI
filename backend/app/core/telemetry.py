"""PII-safe structured JSON telemetry and cost/latency metering."""

import json
import logging
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, Literal

logger = logging.getLogger("sahayakai.telemetry")

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_AADHAAR_RE = re.compile(r"\b\d{4}[-\s]\d{4}[-\s]\d{4}\b")
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
_IFSC_RE = re.compile(r"\b[A-Z]{4}0[A-Z0-9]{6}\b")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[-\s]?)?[6-9]\d{9}(?!\d)")
_LONG_DIGITS_RE = re.compile(r"(?<!\d)\d{11,18}(?!\d)")

# Keys that must NEVER appear in telemetry logs or telemetry_events payloads
FORBIDDEN_PII_KEYS = frozenset(
    {
        "raw_audio",
        "audio_bytes",
        "audio_base64",
        "pin",
        "pin_hash",
        "password",
        "phone",
        "aadhaar",
        "pan",
        "bank_account",
        "ifsc",
        "transcript",
        "note",
        "items",
        "filename",
        "counterparty_label",
        "customer_name",
        "display_name",
        "ocr_text",
        "drafts",
    }
)

TelemetryLayer = Literal["asr", "tts", "llm", "vlm", "rag", "api"]


def _scrub_string(value: str) -> str:
    """Redact PII patterns (email, Aadhaar, PAN, IFSC, phone, bank account) from string values."""
    out = _EMAIL_RE.sub("[EMAIL_REDACTED]", value)
    out = _AADHAAR_RE.sub("[AADHAAR_REDACTED]", out)
    out = _PAN_RE.sub("[PAN_REDACTED]", out)
    out = _IFSC_RE.sub("[IFSC_REDACTED]", out)
    out = _LONG_DIGITS_RE.sub("[NUM_REDACTED]", out)
    out = _PHONE_RE.sub("[PHONE_REDACTED]", out)
    return out


def _scrub_value(value: Any) -> Any:
    if isinstance(value, dict):
        return scrub_telemetry_payload(value)
    if isinstance(value, list):
        return [_scrub_value(item) for item in value]
    if isinstance(value, str):
        return _scrub_string(value)
    return value


def scrub_telemetry_payload(data: dict[str, Any]) -> dict[str, Any]:
    """Recursively strip any raw audio or sensitive PII keys from telemetry payloads."""
    cleaned: dict[str, Any] = {}
    for key, value in data.items():
        if key.lower() in FORBIDDEN_PII_KEYS:
            continue
        cleaned[key] = _scrub_value(value)
    return cleaned


@dataclass(slots=True)
class TelemetryRecord:
    layer: TelemetryLayer
    provider: str
    latency_ms: int
    session_id: str | None = None
    founder_id: str | None = None
    units_consumed: dict[str, Any] = field(default_factory=dict)
    estimated_cost_inr: Decimal = Decimal("0.0000")
    retry_count: int = 0
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def to_safe_dict(self) -> dict[str, Any]:
        return {
            "event": "sahayakai_telemetry",
            "layer": self.layer,
            "provider": self.provider,
            "latency_ms": self.latency_ms,
            "session_id": self.session_id,
            "founder_id": self.founder_id,
            "units_consumed": scrub_telemetry_payload(self.units_consumed),
            "estimated_cost_inr": str(self.estimated_cost_inr),
            "retry_count": self.retry_count,
            "created_at": self.created_at.isoformat(),
        }


def emit_telemetry(record: TelemetryRecord) -> dict[str, Any]:
    """Emit a PII-scrubbed structured JSON log line for latency and unit-cost auditing."""
    safe_dict = record.to_safe_dict()
    logger.info(json.dumps(safe_dict, sort_keys=True))
    return safe_dict
