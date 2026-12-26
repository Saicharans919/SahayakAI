"""Closed founder-confirmed venture creation review and immutable receipt types.

A preview binds exact owner, two independently generated UUIDs, original
private label and expiry. It does not create an identity or grant selection,
financial, profile, ledger or provider authority. No default signer is created.
"""
import hashlib
import hmac
import json
import re
import unicodedata as ud
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import RFC_4122, UUID, uuid4

PREVIEW_LIFETIME = timedelta(minutes=5)
MAX_LABEL_UTF16 = 80
MAX_CATALOGUE = 100
_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
_TOKEN = re.compile(r"venture-create-v1\.([1-9][0-9]{0,17})\.([0-9a-f]{64})")
_CREATION_CHECKS = frozenset({
    "creation_schema", "creation_pair_integrity", "creation_role_separation",
    "creation_owner_rls", "creation_exact_replay", "creation_atomic_completion",
    "creation_server_clock", "creation_reader_projection",
})


@dataclass(frozen=True, slots=True)
class CreationCheckpoint:
    identity: UUID
    observations: tuple[tuple[str, str], ...]

    def digest(self) -> str:
        raw = json.dumps([str(self.identity), sorted(self.observations)],
                         separators=(",", ":"), ensure_ascii=True).encode("ascii")
        return hashlib.sha256(raw).hexdigest()


def valid_owner(value: object) -> bool:
    return type(value) is UUID and value.int != 0


def valid_generated_id(value: object) -> bool:
    return valid_owner(value) and value.variant == RFC_4122 and value.version == 4


def checkpoint_matches(checkpoint: object, approved_pin: object) -> bool:
    try:
        return (type(checkpoint) is CreationCheckpoint and valid_owner(checkpoint.identity)
                and type(checkpoint.observations) is tuple
                and len(checkpoint.observations) == len(_CREATION_CHECKS)
                and {k for k, _ in checkpoint.observations} == _CREATION_CHECKS
                and all(type(k) is str and type(v) is str and re.fullmatch("[0-9a-f]{64}", v)
                        for k, v in checkpoint.observations)
                and type(approved_pin) is str
                and hmac.compare_digest(checkpoint.digest(), approved_pin))
    except (TypeError, ValueError, AttributeError):
        return False


def valid_label(value: object) -> bool:
    """Private founder-authored label. Detection-only normalization; no repair.

    Contact and likely government-ID patterns are conservatively held; this
    is not a general personal-data detector. Native/roman/mixed labels,
    combining marks, and in-word Indic joining marks remain exact.
    """
    if type(value) is not str or not value or value != value.strip():
        return False
    try:
        if len(value.encode("utf-16-le", "strict")) // 2 > MAX_LABEL_UTF16:
            return False
        value.encode("utf-8", "strict")
    except UnicodeError:
        return False
    if not any(ud.category(ch).startswith("L") for ch in value):
        return False
    for i, ch in enumerate(value):
        cat = ud.category(ch)
        if ch in "\u200c\u200d":
            if i == 0 or i == len(value)-1 or not all(
                ud.category(x)[0] in "LM" for x in (value[i-1], value[i+1])
            ):
                return False
        elif cat.startswith("C") or cat in ("Zl", "Zp"):
            return False
    check = ud.normalize("NFKC", value).replace("\u200c", "").replace("\u200d", "")
    check = "".join(str(ud.decimal(c)) if ud.category(c) == "Nd" else c for c in check)
    if re.search(r"[@<>]|https?\s*:|www\s*\.|mailto\s*:|tel\s*:", check, re.I):
        return False
    if sum(c.isascii() and c.isdigit() for c in check) >= 6:
        return False
    if re.search(r"(?<![A-Z0-9])(?:[A-Z]{5}[0-9]{4}[A-Z]|[A-Z]{4}0[A-Z0-9]{6})(?![A-Z0-9])",
                 check, re.I | re.ASCII):
        return False
    return True


def utc_time(value: object) -> bool:
    return type(value) is datetime and value.utcoffset() == timedelta(0)


def _epoch_us(value: datetime) -> int:
    if not utc_time(value):
        raise ValueError("UTC required")
    delta = value - _EPOCH
    return (delta.days * 86400 + delta.seconds) * 1_000_000 + delta.microseconds


def _token_expiry(review_key: object) -> datetime | None:
    if type(review_key) is not str:
        return None
    m = _TOKEN.fullmatch(review_key)
    if m is None:
        return None
    try:
        return _EPOCH + timedelta(microseconds=int(m.group(1)))
    except (OverflowError, ValueError):
        return None


def review_binding(review_key: object) -> str | None:
    """Stored proof identifies exact preview, not a trusted raw user string."""
    if _token_expiry(review_key) is None:
        return None
    return hashlib.sha256(review_key.encode("ascii")).hexdigest()


def signing_key_ready(key: object) -> bool:
    return type(key) is bytes and len(key) >= 32


@dataclass(frozen=True, slots=True)
class CreationPreview:
    creation_id: UUID
    venture_id: UUID
    label: str
    expires_at: datetime
    review_key: str


@dataclass(frozen=True, slots=True)
class CreationReceipt:
    creation_id: UUID
    venture_id: UUID
    label: str
    created_at: datetime


@dataclass(frozen=True, slots=True)
class CreationOutcome:
    status: Literal["recorded", "already_recorded", "observed", "held", "unknown_completion"]
    receipt: CreationReceipt | None = None


@dataclass(frozen=True, slots=True)
class CatalogueEntry:
    venture_id: UUID
    label: str | None
    created_at: datetime | None


@dataclass(frozen=True, slots=True)
class NamedCatalogue:
    status: Literal["ready", "held"]
    entries: tuple[CatalogueEntry, ...] = ()


HELD = CreationOutcome("held")
UNKNOWN = CreationOutcome("unknown_completion")
CATALOGUE_HELD = NamedCatalogue("held")


def valid_preview_shape(preview: object) -> bool:
    if type(preview) is not CreationPreview:
        return False
    return (valid_generated_id(preview.creation_id) and valid_generated_id(preview.venture_id)
            and preview.creation_id != preview.venture_id and valid_label(preview.label)
            and utc_time(preview.expires_at) and _token_expiry(preview.review_key) == preview.expires_at)


def _tag(owner: UUID, creation: UUID, venture: UUID, label: str, expiry: datetime, key: bytes) -> str:
    message = json.dumps(["venture-create-v1", str(owner), str(creation), str(venture), label,
                          _epoch_us(expiry)], separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hmac.digest(key, message, "sha256").hex()


def new_preview(owner: UUID, label: str, now: datetime, key: bytes) -> CreationPreview | None:
    if not valid_owner(owner) or not valid_label(label) or not utc_time(now) or not signing_key_ready(key):
        return None
    try:
        creation, venture = uuid4(), uuid4()
        expiry = now + PREVIEW_LIFETIME
        if creation == venture or _epoch_us(expiry) <= 0:
            return None
        tag = _tag(owner, creation, venture, label, expiry, key)
        return CreationPreview(creation, venture, label, expiry, f"venture-create-v1.{_epoch_us(expiry)}.{tag}")
    except (OverflowError, ValueError, UnicodeError):
        return None


def preview_authorizes_new(owner: UUID, preview: CreationPreview, now: datetime, key: bytes) -> bool:
    """Only a current server-bound signature authorizes a *new* row."""
    if (not valid_owner(owner) or not valid_preview_shape(preview) or not utc_time(now)
            or not signing_key_ready(key) or not now < preview.expires_at
            or preview.expires_at-now > PREVIEW_LIFETIME):
        return False
    expected = _tag(owner, preview.creation_id, preview.venture_id, preview.label, preview.expires_at, key)
    return hmac.compare_digest(expected, preview.review_key.rsplit(".", 1)[-1])
