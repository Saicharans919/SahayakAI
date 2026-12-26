"""One optional, consent-bound interpretation. Never persist raw words, call legacy or act."""
import asyncio
import inspect
import re
import unicodedata
from decimal import Decimal

from app.schemas.founder_turn_interpretation import (
    FTCandidate,
    FTDescriptor,
    FTInput,
    FTManual,
    FTMinutes,
    FTPaise,
    FTProposal,
    FTRawCandidate,
    FTReady,
)
from app.services.docs.action_packet_pdf import contains_private_id
from app.services.gateways.interfaces import StrictFounderTurnGateway, strict_founder_json

MAX_RAW_BYTES = 4096
TIMEOUT_SECONDS = 4.0
_ROLES = {
    "money": {"budget_cap","available_cash","cost_quote","receivable","expected_revenue"},
    "place": {"work","source","sell","delivery"}, "skill": {"skill","education","experience"},
    "time": {"available_time","required_time","deadline"}, "asset": {"tool","material","help"},
    "customer": {"current_customer","potential_customer","buyer_observation"},
    "idea": {"business_idea"},
}
# This is a conservative exclusion gate, not a de-identification guarantee.
_CONTACT = re.compile(r"(?:@|https?[:/]|www\.|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b|(?:\d[\s().+/-]*){7}|"
    r"\b(?:aadha{1,2}r|adhar|pan(?:\s+card)?|passport|pincode|pin\s*code|otp|ssn|phone|mobile|whatsapp|e-?mail|password|upi|"
    r"my\s+(?:name|number|address)|mera\s+(?:naam|pata)|naa\s+(?:peru|number)|house\s+(?:no|number)|bank\s*account)\b|"
    r"आधार|पैन कार्ड|मेरा नाम|मेरा पता|फ़ोन|मोबाइल|ఫోన్|ఆధార్|నా పేరు|నా చిరునామా)", re.I)
_MONEY = re.compile(r"(₹\s*|rs\.?\s*|inr\s*)?((?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)(?:\.\d{1,2})?)(\s*(?:rupees?|రూపాయలు|रुपये))?", re.I)
_QUOTES = re.compile(r'["“”„«»‹›‘]|(?<!\w)[\'’]|[\'’](?!\w)')
_SIGNS = r"[-−‐‑‒–—+]"
_MINUTES = {"min","mins","minute","minutes","నిమిషం","నిమిషాలు","నిమిషాల","నిముషాలు","nimisham","nimishalu","nimisha","मिनट"}
_HOURS = {"hr","hrs","hour","hours","గంట","గంటలు","గంటల","ganta","gantalu","gantala","घंटा","घंटे","ghanta","ghante","ghantey"}


def get_founder_turn_supplier() -> StrictFounderTurnGateway | None:
    """Shipped gateways do not provide independently verified strict raw output.
    Explicit fake capability injection is for a synthetic pilot only.
    """
    return None


def readiness(cfg, supplier):
    if not cfg.cofounder_founder_turn_interpretation_enabled:
        return FTManual()
    slot = cfg.llm_model
    if not isinstance(slot, str) or not slot.startswith("gemini:"):
        return FTManual()
    try:
        descriptor = FTDescriptor(provider="gemini", model=slot[7:],
            purpose="founder_turn_interpretation_v1", revision=1)
    except ValueError:
        return FTManual()
    if (not isinstance(supplier, StrictFounderTurnGateway) or
            not inspect.iscoroutinefunction(supplier.generate_founder_turn_raw) or
            (supplier.provider_name, supplier.model_name) != (descriptor.provider, descriptor.model)):
        return FTManual()
    return FTReady(descriptor=descriptor)


def safe_clause(s: str) -> bool:
    if not s or s.strip() != s:
        return False
    if not any(c.isalpha() for c in s) and not (s.startswith("₹") and _MONEY.fullmatch(s)):
        return False
    if any(unicodedata.category(c)[0] in "CZ" and c != " " for c in s):
        return False
    if len(s.encode("utf-16-le")) > 160:
        return False
    view = unicodedata.normalize("NFKC", s)
    # Quoted words may be someone else's, so do not hand this clause to a
    # supplier. Internal apostrophes (e.g. "don't") are not quote delimiters.
    if _QUOTES.search(view):
        return False
    if (contains_private_id(view) or _CONTACT.search(view) or
            re.search(r"\b(?:flat|apartment|door|house|plot)\s*(?:no\.?\s*)?[-#]?\s*\d", view, re.I) or
            re.search(r"\b(?:passcode|credit\s*card|account\s*(?:no|number)|voter\s*id|"
                      r"father'?s?\s*name|date\s*of\s*birth|my\s*(?:dob|email))\b", view, re.I) or
            re.search(r"(?<![\d₹])(?<!₹ )\b\d{6}\b", view)):
        return False
    # Disallow URLs, markup, symbols commonly used in contact data, and
    # multi-sentence selection. A decimal point is permitted inside a number.
    if re.search(r"[;:!?|/\\<>{}\[\]=_#*&+]|(?<!\d)\.|\.(?!\d)", view):
        return False
    return True


def _word(c):
    return c and (c.isalnum() or unicodedata.category(c)[0] == "M" or c == "_")


def _literal(clause, span):
    raw = clause.encode("utf-16-le")
    a, b = span.start * 2, span.end * 2
    if not 0 <= a < b <= len(raw):
        raise ValueError("span")
    # Strict decode prevents offsets from slicing a surrogate pair.
    left, value, right = (part.decode("utf-16-le") for part in (raw[:a], raw[a:b], raw[b:]))
    if value != value.strip() or not value or (_word(left[-1:]) and _word(value[:1])) or (_word(value[-1:]) and _word(right[:1])):
        raise ValueError("span")
    return value


def _checked_value(claim, literal):
    if claim.value is None:
        return claim.kind not in ("time", "money") or claim.role in ("deadline", "unknown") or claim.status != "current"
    if claim.kind == "money" and isinstance(claim.value, FTPaise):
        m = _MONEY.fullmatch(literal)
        if not m or not (m[1] or m[3]):
            return False  # an unmarked stock count is not a monetary literal
        return int(Decimal(m[2].replace(",", "")) * 100) == int(claim.value.paise)
    if claim.kind == "time" and isinstance(claim.value, FTMinutes):
        m = re.fullmatch(r"(\d+) +(.+)", literal)
        if not m:
            return False
        unit = m[2].lower()
        return (unit in _MINUTES | _HOURS and
                int(m[1]) * (60 if unit in _HOURS else 1) == int(claim.value.minutes) <= 10080)
    return False


def project(raw: bytes, clause: str):
    candidate = FTRawCandidate.model_validate(strict_founder_json(raw, MAX_RAW_BYTES))
    if candidate.resolution == "clarify":
        if candidate.clarification is None or candidate.claims:
            raise ValueError("clarify")
    elif candidate.clarification is not None or not candidate.claims or candidate.intent == "clarify":
        raise ValueError("proposal")
    spans = {}
    for claim in candidate.claims:
        literal = _literal(clause, claim.span)
        if (literal != claim.literal or claim.role not in _ROLES[claim.kind] | {"unknown"}
                or not _checked_value(claim, literal)):
            raise ValueError("claim")
        a, b = claim.span.start, claim.span.end
        if claim.kind in ("money", "time") and claim.value is not None:
            source = clause.encode("utf-16-le")
            left, right = source[:2*a].decode("utf-16-le"), source[2*b:].decode("utf-16-le")
            if (re.search(r"(?:\d\s*[,.:]|\d\s*[-–—+*/]|[₹$€£])\s*$", left) or
                    re.match(r"^\s*(?:[,.:]\s*\d|[-–—+*/]\s*\d|[%₹$€£])", right)):
                raise ValueError("partial number")
            if claim.kind == "money":
                left_view = unicodedata.normalize("NFKC", left)
                right_view = unicodedata.normalize("NFKC", right)
                # A positive-looking subspan inside a signed/parenthesized
                # amount does not support a nonnegative scalar.
                if (re.search(_SIGNS + r"\s*$", left_view)
                        or re.match(r"^\s*" + _SIGNS, right_view)
                        or (left_view.rstrip().endswith("(") and right_view.lstrip().startswith(")"))):
                    raise ValueError("signed amount")
        if any(a < end and start < b for start, end in spans):
            raise ValueError("overlap")
        spans[a, b] = claim
    used = set()
    for claim in candidate.claims:
        if claim.replaces is not None:
            key = (claim.replaces.start, claim.replaces.end)
            old = spans.get(key)
            if (claim.status != "current" or not old or key in used or old.replaces is not None
                    or old.status != "superseded" or old.kind != claim.kind or old.role != claim.role
                    or old.span.end > claim.span.start):
                raise ValueError("reference")
            used.add(key)
        elif claim.status == "current" and any(c.kind == claim.kind and c.role == claim.role and
                c.status == "superseded" for c in candidate.claims):
            raise ValueError("missing reference")
    # Drop model literals. The caller reconstructs text only from its current
    # reviewed selection; never echo the raw provider completion or clause.
    public = candidate.model_dump(exclude={"claims": {"__all__": {"literal"}}})
    return FTProposal(candidate=FTCandidate.model_validate(public))


async def interpret(cfg, body: FTInput, supplier):
    ready = readiness(cfg, supplier)
    if not isinstance(ready, FTReady) or body.expected != ready.descriptor or not safe_clause(body.clause):
        return FTManual()
    task = asyncio.current_task()
    if task is not None and task.cancelling():
        raise asyncio.CancelledError()
    try:
        gateway = supplier  # exact prebound strict capability; no legacy factory, credential or network path
        if (not isinstance(gateway, StrictFounderTurnGateway) or
                (gateway.provider_name, gateway.model_name) != (body.expected.provider, body.expected.model)):
            return FTManual()
        async with asyncio.timeout(TIMEOUT_SECONDS) as deadline:
            raw = await gateway.generate_founder_turn_raw(clause=body.clause)
        if task is not None and task.cancelling():
            raise asyncio.CancelledError()
        if deadline.expired() or readiness(cfg, supplier) != ready:
            return FTManual()
        return project(raw, body.clause)
    except Exception as exc:
        if task is not None and task.cancelling():
            raise asyncio.CancelledError() from exc
        return FTManual()
