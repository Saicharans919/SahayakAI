"""Exact, bounded monetary numeral leaves; never infer a missing monetary role."""
from __future__ import annotations

import re
from decimal import Decimal
from typing import Final

_DIGIT_ZEROS: Final = (0x30, 0x0C66, 0x0966, 0x0CE6, 0x0BE6, 0x0D66)
_EXACT_DIGITS = re.compile(
    r"(?:[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]?(?:,[0-9]{2})+,[0-9]{3})(?:\.[0-9]{1,2})?"
)
TELUGU_UNITS = (
    ("ఒక", "oka", "okati"), ("రెండు", "rendu"), ("మూడు", "moodu", "mudu"),
    ("నాలుగు", "nalugu"), ("ఐదు", "aidu", "ayidu"), ("ఆరు", "aaru", "aru"),
    ("ఏడు", "eedu", "edu"), ("ఎనిమిది", "enimidi"), ("తొమ్మిది", "tommidi"), ("పది", "padi"),
)
# Closed whole hundreds and thousands only, including common inflected forms.
# The caller must bind a matched phrase to a currency/transaction cue.
TELUGU_WHOLE_MONEY: dict[str, int] = {}
for count, forms in enumerate(TELUGU_UNITS, 1):
    for form in forms:
        for scale in ("వందలు", "వందల", "వంద", "vandalu", "vandala", "vanda"):
            TELUGU_WHOLE_MONEY[f"{form} {scale}"] = count * 100
        for scale in ("వేలు", "వేల", "velu", "vela", "veelu", "veela"):
            TELUGU_WHOLE_MONEY[f"{form} {scale}"] = count * 1000
TELUGU_WHOLE_MONEY.update({
    "వెయ్యి": 1000, "వేయి": 1000, "veyyi": 1000, "veyi": 1000,
    "వంద": 100, "నూరు": 100,
    "రెండొందలు": 200, "రెండొందల": 200, "మూడొందలు": 300, "మూడొందల": 300,
    "నాలుగొందలు": 400, "నాలుగొందల": 400, "ఐదొందలు": 500, "ఐదొందల": 500,
    "ఆరొందలు": 600, "ఆరొందల": 600, "ఏడొందలు": 700, "ఏడొందల": 700,
    "ఎనిమిదొందలు": 800, "ఎనిమిదొందల": 800, "తొమ్మిదొందలు": 900, "తొమ్మిదొందల": 900,
})

TELUGU_WHOLE_PATTERN = "|".join(re.escape(x) for x in sorted(TELUGU_WHOLE_MONEY, key=len, reverse=True))


def exact_digit_rupees(token: str) -> Decimal | None:
    """Validate original per-token digit script and grouping before conversion."""
    if len(token) > 32:
        return None
    seen: int | None = None
    normalized: list[str] = []
    for ch in token:
        if ch in ",.":
            normalized.append(ch)
            continue
        zero = next((z for z in _DIGIT_ZEROS if z <= ord(ch) < z + 10), None)
        if zero is None or (seen is not None and seen != zero):
            return None
        seen = zero
        normalized.append(str(ord(ch) - zero))
    raw = "".join(normalized)
    if not _EXACT_DIGITS.fullmatch(raw):
        return None
    value = Decimal(raw.replace(",", ""))
    return value if 0 <= value <= Decimal("100000000") else None


def exact_telugu_whole_rupees(token: str) -> Decimal | None:
    amount = TELUGU_WHOLE_MONEY.get(re.sub(r"\s+", " ", token.strip().casefold()))
    return Decimal(amount) if amount is not None else None


def has_invalid_digit_money_token(text: str) -> bool:
    """Fail closed on malformed/mixed numeric tokens, never normalize a partial."""
    return any(exact_digit_rupees(token) is None for token in re.findall(r"\d+(?:[.,]\d+)*", text))
