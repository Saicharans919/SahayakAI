"""Shared language resolution, native-script locking, and TTS sanitization helpers."""

from __future__ import annotations

import re

_SUPPORTED_SHORT = frozenset({"te", "hi", "en", "kn", "ta", "ml"})
_SHORT_TO_BCP47 = {
    "te": "te-IN",
    "hi": "hi-IN",
    "en": "en-IN",
    "kn": "kn-IN",
    "ta": "ta-IN",
    "ml": "ml-IN",
}

_ACTION_TYPE_LABELS: dict[str, dict[str, str]] = {
    "expense": {"te": "ఖర్చు", "hi": "खर्च", "en": "expense"},
    "sale": {"te": "అమ్మకం", "hi": "बिक्री", "en": "sale"},
    "udhaar_sale": {"te": "ఉధార్ అమ్మకం", "hi": "उधार बिक्री", "en": "credit sale"},
    "advance": {"te": "అడ్వాన్స్", "hi": "एडवांस", "en": "advance"},
    "owner_draw": {"te": "ఇంటి ఖర్చు", "hi": "घरेलू निकासी", "en": "household draw"},
    "order_cancel": {"te": "ఆర్డర్ రద్దు", "hi": "ऑर्डर रद्द", "en": "order cancellation"},
}

_TTS_REPLACEMENTS: dict[str, list[tuple[re.Pattern[str], str]]] = {
    "te": [
        (re.compile(r"\bSahayak\s*AI\b", re.IGNORECASE), "సహాయక్ ఏఐ"),
        (re.compile(r"సహాయక్\s*AI\b", re.IGNORECASE), "సహాయక్ ఏఐ"),
        (re.compile(r"\budhaar_sale\b", re.IGNORECASE), "ఉధార్ అమ్మకం"),
        (re.compile(r"\bowner_draw\b", re.IGNORECASE), "ఇంటి ఖర్చు"),
        (re.compile(r"\border_cancel\b", re.IGNORECASE), "ఆర్డర్ రద్దు"),
        (re.compile(r"\bexpense\b", re.IGNORECASE), "ఖర్చు"),
        (re.compile(r"\bsale\b", re.IGNORECASE), "అమ్మకం"),
        (re.compile(r"\badvance\b", re.IGNORECASE), "అడ్వాన్స్"),
        (re.compile(r"\bnot_applicable\b", re.IGNORECASE), "వర్తించదు"),
        (re.compile(r"\bapplicable\b", re.IGNORECASE), "వర్తిస్తుంది"),
        (re.compile(r"\bstale_or_paused\b", re.IGNORECASE), "ప్రస్తుతం నిలిపివేయబడింది"),
        (re.compile(r"\bmissing_facts\b", re.IGNORECASE), "అదనపు వివరాలు అవసరం"),
        (re.compile(r"\bRs\.?\s*", re.IGNORECASE), "₹"),
        (re.compile(r"\bINR\b", re.IGNORECASE), "రూపాయలు"),
        (re.compile(r"₹\s*(\d[\d,]*(?:\.\d+)?)"), r"\1 రూపాయలు"),
    ],
    "hi": [
        (re.compile(r"\bSahayak\s*AI\b", re.IGNORECASE), "सहायक एआई"),
        (re.compile(r"सहायक\s*AI\b", re.IGNORECASE), "सहायक एआई"),
        (re.compile(r"\budhaar_sale\b", re.IGNORECASE), "उधार बिक्री"),
        (re.compile(r"\bowner_draw\b", re.IGNORECASE), "घरेलू निकासी"),
        (re.compile(r"\border_cancel\b", re.IGNORECASE), "ऑर्डर रद्द"),
        (re.compile(r"\bexpense\b", re.IGNORECASE), "खर्च"),
        (re.compile(r"\bsale\b", re.IGNORECASE), "बिक्री"),
        (re.compile(r"\badvance\b", re.IGNORECASE), "एडवांस"),
        (re.compile(r"\bnot_applicable\b", re.IGNORECASE), "लागू नहीं"),
        (re.compile(r"\bapplicable\b", re.IGNORECASE), "लागू"),
        (re.compile(r"\bstale_or_paused\b", re.IGNORECASE), "फिलहाल रुकी हुई"),
        (re.compile(r"\bmissing_facts\b", re.IGNORECASE), "अतिरिक्त जानकारी चाहिए"),
        (re.compile(r"\bRs\.?\s*", re.IGNORECASE), "₹"),
        (re.compile(r"\bINR\b", re.IGNORECASE), "रुपये"),
        (re.compile(r"₹\s*(\d[\d,]*(?:\.\d+)?)"), r"\1 रुपये"),
    ],
}


def normalize_short_lang(raw: str | None, default: str = "te") -> str:
    """Parse short code, BCP-47 tag, or Accept-Language header into a supported short code."""
    if not raw:
        return default
    for token in raw.split(","):
        tag = token.split(";", 1)[0].strip().lower()
        if not tag or tag in ("*", "unknown"):
            continue
        short = tag.split("-", 1)[0].split("_", 1)[0]
        if short in _SUPPORTED_SHORT:
            return short
    return default


def normalize_bcp47_lang(raw: str | None, default: str = "te-IN") -> str:
    """Normalize a language tag or Accept-Language header to BCP-47 (e.g. 'hi-IN')."""
    fallback_short = default.split("-", 1)[0].lower()
    short = normalize_short_lang(raw, default=fallback_short)
    return _SHORT_TO_BCP47.get(short, default)


def resolve_request_language(
    explicit: str | None,
    accept_language: str | None,
    default: str = "te",
) -> str:
    """Prefer explicit language (if valid and not 'unknown'), then Accept-Language, then default."""
    if explicit and explicit.strip().lower() != "unknown":
        short = normalize_short_lang(explicit, default="")
        if short in _SUPPORTED_SHORT:
            return short
    if accept_language:
        short = normalize_short_lang(accept_language, default="")
        if short in _SUPPORTED_SHORT:
            return short
    return default


def native_script_lock_instruction(lang_short: str) -> str:
    """Return strict native-script output instruction for LLM/ASR/VLM prompts."""
    short = normalize_short_lang(lang_short, default="te")
    if short == "te":
        return (
            "Write ALL user-facing text strictly in pure Telugu script (తెలుగు). "
            "Do NOT mix English words, enum keys (expense/sale/udhaar_sale), or Latin "
            "transliteration into Telugu sentences. Use standard digits 0-9 and ₹ for currency."
        )
    if short == "hi":
        return (
            "Write ALL user-facing text strictly in pure Devanagari Hindi script (हिन्दी). "
            "Do NOT mix English words, enum keys (expense/sale/udhaar_sale), or Latin "
            "transliteration into Hindi sentences. Use standard digits 0-9 and ₹ for currency."
        )
    if short == "en":
        return (
            "Write ALL user-facing text strictly in plain, simple Indian English. "
            "Do NOT include Telugu or Devanagari script. Use standard digits 0-9 and ₹."
        )
    return (
        f"Write ALL user-facing text strictly in native script for language '{short}'. "
        "Use standard digits 0-9 and ₹ for currency."
    )


def localize_action_type(action_type: str, lang_short: str) -> str:
    """Map raw action_type enums to pure localized labels (never leak English enums in te/hi)."""
    short = normalize_short_lang(lang_short, default="en")
    entry = _ACTION_TYPE_LABELS.get(action_type.strip().lower())
    if not entry:
        return action_type.replace("_", " ")
    return entry.get(short) or entry["en"]


def sanitize_tts_text(text: str, language_code: str) -> str:
    """Replace leaked English keywords/enums with native equivalents before TTS synthesis."""
    short = normalize_short_lang(language_code, default="en")
    patterns = _TTS_REPLACEMENTS.get(short)
    if not patterns:
        return text.strip()
    cleaned = text.strip()
    for pat, repl in patterns:
        cleaned = pat.sub(repl, cleaned)
    return cleaned
