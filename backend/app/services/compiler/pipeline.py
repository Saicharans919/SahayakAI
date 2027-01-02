"""Action Compiler Step 1 & 2: Multi-domain, trilingual extraction & ambiguity resolution."""

import re
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from pydantic import BaseModel, Field

from app.prompts.loader import render_prompt
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import quantize_inr
from app.services.money_lexicon import (
    TELUGU_WHOLE_MONEY,
    exact_digit_rupees,
    has_invalid_digit_money_token,
)

_CANCEL_PATTERNS = (
    # English
    "don't save",
    "dont save",
    "do not save",
    "don't write",
    "dont write",
    "do not write",
    "don't record",
    "dont record",
    "do not record",
    "never mind",
    "cancel",
    "stop",
    "abort",
    "discard",
    # Telugu (native + romanized)
    "రాయి వద్దు",
    "సేవ్ వద్దు",
    "సేవ్ చేయొద్దు",
    "వద్దు",
    "రద్దు",
    "ఆపు",
    "ఆపండి",
    "rayi vaddu",
    "rayoddu",
    "rayakandi",
    "save vaddu",
    "save cheyyoddu",
    "cheyyoddu",
    "cancel cheyyi",
    "vaddu",
    # Hindi (native + romanized)
    "मत लिखो",
    "मत सेव",
    "नहीं लिखना",
    "नहीं चाहिए",
    "रद्द",
    "रुको",
    "बंद करो",
    "mat likho",
    "likhna mat",
    "mat save",
    "nahi likhna",
    "nahi chahiye",
)


def is_cancel_utterance(text: str) -> bool:
    """Return True if the utterance explicitly cancels or rejects saving."""
    lower = (text or "").strip().lower()
    if not lower:
        return False
    return any(tok in lower or tok in text for tok in _CANCEL_PATTERNS)


_GENERIC_UNIT_PRICE_RE = re.compile(
    r"(\d+|ten|పది|दस|padi|aidu|ఐదు|moodu|మూడు|nalugu|నాలుగు|rendu|రెండు|హತ್ತು|பத்து|പത്ത്)\s+"
    r"[^\d₹,\n]{2,28}?(?:₹\s*)?(\d+(?:,\d+)?)\s*(?:each|per)?",
    re.IGNORECASE,
)
_SALE_RE = re.compile(
    r"(?:(\d+|ten|పది|दस|padi|aidu|ఐదు|moodu|మూడు|nalugu|నాలుగు|rendu|రెండు|హತ್ತು|பத்து|പത്ത്)\s*)?"
    r"(?:₹\s*)?(\d+(?:,\d+)?)\s*"
    r"(?:tiffins?|tiffinlu|meals?|boxes?|blouses?|garments?|sarees?|packets?|units?|packs?|"
    r"jobs?|sessions?|batches?|pieces?|items?|orders?|"
    r"టిఫిన్లు|వస్త్రాలు|ప్యాకెట్లు|సర్వీసులు|సెషన్లు|पीस|टिफिन|బ్లౌజ్|ಜಾಬ್|"
    r"கடன்கள்|டியூஷன்|പാക്കറ്റ്)",
    re.IGNORECASE,
)
_EXPENSE_RE = re.compile(
    r"(?:₹\s*)?(\d+(?:,\d+)?)\s*(?:wholesale\s+)?"
    r"(?:vegetables?|grocer(?:y|ies)|rice|oil|lining|thread|fabric|wholesale|stock|"
    r"parts?|stationery|materials?|packaging|clay|kit|supplies|spares?|milk|rent|"
    r"sabji|doodh|kiraya|kharch|kharcha|paalu|kooragayalu|sarukulu|"
    r"కూరగాయలు|సరుకులు|దారం|సామాగ్రి|పాలు|सब्जी|थोक|कपड़ा|दूध|किराया|ಬಟ್ಟೆ|துணி|സാധനങ്ങൾ)",
    re.IGNORECASE,
)

_SPOKEN_AMOUNT_PHRASES: tuple[tuple[str, Decimal], ...] = (
    # Telugu compounds
    ("మూడున్నర వందలు", Decimal("350.00")),
    ("మూడున్నర వందల", Decimal("350.00")),
    ("రెండున్నర వందలు", Decimal("250.00")),
    ("రెండున్నర వందల", Decimal("250.00")),
    ("వందన్నర", Decimal("150.00")),
    ("నూట యాభై", Decimal("150.00")),
    ("నూట ఇరవై", Decimal("120.00")),
    ("ఆరు వందల", Decimal("600.00")),
    ("ఆరు వందలు", Decimal("600.00")),
    ("ఐదు వందల", Decimal("500.00")),
    ("ఐదు వందలు", Decimal("500.00")),
    ("నాలుగు వందల", Decimal("400.00")),
    ("నాలుగు వందలు", Decimal("400.00")),
    ("మూడు వందల", Decimal("300.00")),
    ("మూడు వందలు", Decimal("300.00")),
    ("రెండు వందల", Decimal("200.00")),
    ("రెండు వందలు", Decimal("200.00")),
    # Hindi compounds
    ("पौने दो सौ", Decimal("175.00")),
    ("सवा सौ", Decimal("125.00")),
    ("डेढ़ सौ", Decimal("150.00")),
    ("डेढ सौ", Decimal("150.00")),
    ("ढाई सौ", Decimal("250.00")),
    ("साढ़े तीन सौ", Decimal("350.00")),
    ("छह सौ", Decimal("600.00")),
    ("पाँच सौ", Decimal("500.00")),
    ("पांच सौ", Decimal("500.00")),
    ("चार सौ", Decimal("400.00")),
    ("तीन सौ", Decimal("300.00")),
    ("दो सौ", Decimal("200.00")),
    # Romanized Hinglish / Tenglish
    ("paanch sau", Decimal("500.00")),
    ("panch sau", Decimal("500.00")),
    ("chaar sau", Decimal("400.00")),
    ("char sau", Decimal("400.00")),
    ("teen sau", Decimal("300.00")),
    ("dedh sau", Decimal("150.00")),
    ("dhai sau", Decimal("250.00")),
    ("do sau", Decimal("200.00")),
    ("ek sau", Decimal("100.00")),
)

_PAYMENT_KEYWORDS = (
    "paid",
    "cash",
    "upi",
    "advance",
    "unpaid",
    "credit",
    "udhaar",
    "received",
    "becha",
    "mila",
    "ఉధార్",
    "ఇచ్చారు",
    "చెల్లించారు",
    "అడ్వాన్స్",
    "नगद",
    "उधार",
    "दिया",
    "ಬಾಕಿ",
    "ನಗದು",
    "ಉಧಾರ್",
    "கொடுத்தார்",
    "கடன்",
    "പണം",
    "കടം",
)
_PURCHASE_KEYWORDS = (
    "bought",
    "purchased",
    "spent",
    "planned",
    "to buy",
    "kharida",
    "kharch",
    "kharcha",
    "diya",
    "liya",
    "likho",
    "konna",
    "konnanu",
    "pettanu",
    "rayi",
    "కొన్నాను",
    "ఖర్చు",
    "కొనాలి",
    "खरीदा",
    "खर्च",
    "दिया",
    "ಖರೀದಿ",
    "வாங்கினேன்",
    "വാങ്ങി",
)


class CompiledDraftItem(BaseModel):
    action_id: str
    founder_id: UUID
    action_type: str
    schema_version: str = "1.0.0"
    expected_record_version: int = 1
    amount_inr: Decimal
    items: list[dict[str, Any]] = Field(default_factory=list)
    note: str
    expires_at: datetime


class DraftExtractionResult(BaseModel):
    status: str  # "needs_clarification" | "drafted"
    clarification_question_te: str | None = None
    clarification_question_en: str | None = None
    clarification_question_hi: str | None = None
    missing_clarifications: list[str] = Field(default_factory=list)
    drafts: list[CompiledDraftItem] = Field(default_factory=list)
    prompt_version: str = "action_compiler_v2.0"


def _parse_int_qty(raw: str | None) -> int:
    token = (raw or "1").strip().lower()
    if token in ("ten", "పది", "padi", "दस", "ಹತ್ತು", "பத்து", "പത്ത്"):
        return 10
    if token in ("five", "ఐదు", "aidu"):
        return 5
    if token in ("four", "నాలుగు", "nalugu"):
        return 4
    if token in ("three", "మూడు", "moodu"):
        return 3
    if token in ("two", "రెండు", "rendu"):
        return 2
    return max(1, int(token))


def _match_spoken_amount(transcript: str) -> Decimal | None:
    lower = transcript.lower()
    for phrase, amount in _SPOKEN_AMOUNT_PHRASES:
        if phrase in lower or phrase in transcript:
            return amount
    return None



# A currency value belongs to its own completed action, never to another clause.
_REPORTED_SALE = re.compile(
    r"\b(?:sold|ammanu|ammaanu|ammamu|ammaamu|ammakalu)\b|అమ్మాను|అమ్మాము|అమ్మేశాను|అమ్మకాలు|అమ్మకం\s+వచ్చింది|"
    r"అమ్మి(?=.{0,60}(?:₹|రూపాయలు|రూపాయల|రూ\.?).{0,30}(?:వచ్చాయి|వచ్చింది|సంపాదించాను))|"
    r"\bammi\b(?=.{0,60}(?:₹|rupayalu|rupees|rs).{0,30}(?:vachayi|vacchayi|vachindi|vacchindi))|बेचा|बेची|बेचे|बिक्री हुई",
    re.I,
)
_REPORTED_COST = re.compile(r"\b(?:spent|bought|purchased|kharchu|kharcu|kharchulu|konnanu|konnaanu|pettanu|pettaanu)\b|\bpaid\s+(?=(?:₹|rs\.?|inr|\d))|ఖర్చు|ఖర్చయ్య|కొన్నాను|చెల్లించాను|खर्च|ख़र्च|खरीदा|खरीदे|चुकाए", re.I)
_RECEIPT = re.compile(r"\b(?:was|were|got|they|customer|customers|client|clients)\s+paid\b|\bpaid\s+(?:me|us)\b", re.I)
_NONFACT = re.compile(
    r"\b(?:if|could|might|would|maybe|never|not|no|didn['’]?t|haven['’]?t|will|plan to|suppose|would have)\b"
    r"|అమ్మలేదు|ఖర్చు చేయలేదు|లేదు|ఒకవేళ|అమ్మితే|రేపు|అవుతాయి|అవుతుంది|అమ్మాలి|అమ్మాలంటే|పెంచాలి|పెంచుకోవాలి|ఎలా|ఎంత|"
    r"\b(?:ledu|ledhu|ammaledu|konnaledu|okavela|aithe|repu|ammali|ela|entha)\b|चाहता|चाहती|अगर|नहीं|बेचूँ तो", re.I
)
_TOTAL_MARK = r"(?:\b(?:grand total|total(?:led)?|altogether|in all)\b|మొత్తం|కలిపి|कुल(?: मिलाकर)?|टोटल)"
_EACH_MARK = r"(?:\b(?:each|apiece|per (?:piece|unit|item|tiffin|meal|box|plate))\b|@\s*|ఒక్కో(?:టి(?:కి)?)?|ఒక్కొక్క(?:టి(?:కి)?)?|చొప్పున|प्रति(?: पीस)?|हर एक|एक-एक|के हिसाब से)"
_TOTAL = re.compile(_TOTAL_MARK, re.I)
_EACH = re.compile(_EACH_MARK, re.I)
_NUMBER_WORDS = dict(_SPOKEN_AMOUNT_PHRASES)
_NUMBER_WORDS.update({
    "one hundred": 100, "a hundred": 100, "hundred": 100, "one hundred and twenty": 120,
    "one hundred twenty": 120, "hundred and twenty": 120, "fifty": 50, "ten": 10,
    "padi": 10, "rendu": 2, "aidu": 5, "twenty": 20, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "వంద": 100, "నూరు": 100, "యాభై": 50, "ఇరవై": 20, "పది": 10,
    "ఒక": 1, "రెండు": 2, "మూడు": 3, "నాలుగు": 4, "ఐదు": 5,
    "एक सौ बीस": 120, "सौ बीस": 120, "एक सौ": 100, "सौ": 100,
    "पचास": 50, "बीस": 20, "दस": 10, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पाँच": 5,
})
_NUMBER_WORDS.update(TELUGU_WHOLE_MONEY)
_DIGITS = r"\d+(?:,\d{2,3})*(?:\.\d{1,2})?"
_NUMBER = _DIGITS + "|" + "|".join(re.escape(x) for x in sorted(_NUMBER_WORDS, key=len, reverse=True))
_CUR = r"(?:₹|rs\.?(?![a-z])|inr\b|రూ\.?|रु\.?)"
_RUPEES = r"(?:rupees?\b|rupayalu\b|rupayalaki\b|rupayalaku\b|రూపాయ(?:లు|లకు|లకి|ల)?|रुपये|रुपए|रूपये|रुपया)"
# Build one match per sum (a prefix and a suffix may both be spoken).
_PRICE = re.compile(r"(?:" + _CUR + r"\s*(?P<p>" + _NUMBER + r")(?:\s*" + _RUPEES + r")?"
                    r"|(?<![\w.,])(?P<s>" + _NUMBER + r")\s*" + _RUPEES + r")", re.I)
_ITEM_NOUN = (r"(?:tiffinlu|tiffins?|meals?|units?|boxes|items?|packets?|packs?|plates?|pieces?|orders?|"
              r"blouses?|shirts?|cups?|teas?|టీలు|కప్పులు|గ్లాసులు|టిఫిన్లు|టిఫిన్ల|ప్లేట్లు|ప్యాకెట్లు|టిఫిన్|టిఫిన్స్|टिफिन|टिफ़िन|प्लेट|पीस|पैकेट|थाली)(?![a-z])")
_QTY = re.compile(r"(?<![\w.,])(" + _NUMBER + r")\s+" + _ITEM_NOUN, re.I)
# In "ten ₹100 tiffins", ₹100 directly qualifies the noun, unlike "ten tiffins ₹100".
_PRICED_NOUN = re.compile(r"(?<![\w.,])(" + _NUMBER + r")\s+(₹\s*" + _DIGITS + r")\s+(" + _ITEM_NOUN + r")", re.I)
_TENDER = re.compile(r"\b(?:paid|cash|upi|udhaar|advance|credit)\b|చెల్లించారు|నగదు|नगद|नकद|उधार", re.I)
_WORD_COST = re.compile(r"(?P<n>" + "|".join(re.escape(w) for w, _ in _SPOKEN_AMOUNT_PHRASES)
                        + r")\s+(?:పాలు|కూరగాయలు|సరుకులు|दूध|सब्जी|किराया)\s+(?:కొన్నాను|చెల్లించాను|खरीदा|दिया)[.!।]?", re.I)
# Never split decimal/grouped digits. "and twenty rupees" is a number phrase, not an action.
_BREAK = re.compile(r"\s*(?:,(?!\d)|;|(?<!\d)\.(?!\d)|\.(?=\s+(?:I |we |then |मैं|నేను))|।|\band\b(?!\s+(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|one|two|three)\b)|\sऔर\s|\sమరియు\s)\s*", re.I)


def _number_value(token: str) -> Decimal | None:
    normalized = re.sub(r"\s+", " ", token.strip().casefold())
    if normalized in _NUMBER_WORDS:
        return Decimal(_NUMBER_WORDS[normalized])
    return exact_digit_rupees(token)


_TELUGU_SALE_TOTAL = re.compile(
    r"(?:రూపాయలు|రూ\.?|rupayalu|₹\s*\d+(?:,\d+)*(?:\.\d{1,2})?)\s*(?:వచ్చాయి|వచ్చింది|వచ్చినాయి|vachayi|vacchayi|vachindi|vacchindi)",
    re.I,
)
_TELUGU_SALE_VERB = re.compile(r"అమ్మాను|అమ్మాము|అమ్మేశాను|అమ్మకాలు|అమ్మకం|\b(?:ammanu|ammaanu|ammamu|ammaamu|ammakalu)\b", re.I)
_EXPENSE_LIST_FILLER = re.compile(
    r"(?:ఈరోజు|ఈ\s+రోజు|ఇవాళ|నేడు|మొత్తం\s+ఖర్చు|ఖర్చులు|ఖర్చు(?:\s+అయ్యింది|\s+అయింది|\s+చేశాను)?|"
    r"కొన్నాను|చెల్లించాను|ఖర్చయ్యింది|ఖర్చయింది|\b(?:today|expenses?|spent|bought|purchased|kharchulu|kharchu|kharcu|konnanu|"
    r"konnaanu|pettanu|pettaanu|ivala|ee roju|on)\b)", re.I
)
_BARE_COST_TOKEN = re.compile(r"(?<![\w.,])(?:" + _NUMBER + r")(?![\w.,])", re.I)
_QUANTITY_SUFFIX = re.compile(
    r"\s*(?:kg|kgs|kilograms?|litres?|liters?|grams?|cups?|pieces?|packs?|కిలోలు|కిలో|లీటర్లు|లీటర్|గ్రాములు|కప్పులు|ప్యాకెట్లు|"
    r"kilo|liter|litre|cup|pack)(?![a-z])", re.I
)


def _expense_item_list(text: str) -> list[dict[str, Any]] | None:
    """Bind each named list item to its own exact amount under explicit cost context.

    A bare number can be accepted only in a strict item/amount pair under an
    explicit expense statement. Do not invent a cost from a quantity or drop a
    sibling clause: any unresolved list returns a hold.
    """
    pieces = [p.strip(" :") for p in _BREAK.split(text.strip().rstrip(".!?।")) if p.strip(" :")]
    if len(pieces) < 2 or not _REPORTED_COST.search(text) or _REPORTED_SALE.search(text) or _RECEIPT.search(text):
        return None
    # Only actual comma-separated expense-like clauses enter this grammar.
    if "," not in text:
        return None
    # A count × unit price and completed tender is the existing explicit
    # sale grammar even without the literal verb "sold". Never consume that
    # clause as one expense or hold its valid sibling cost; defer to the
    # canonical mixed transaction parser.
    if any(
        _TENDER.search(piece)
        and (_PRICED_NOUN.search(piece) or (_QTY.search(piece) and _EACH.search(piece)))
        for piece in pieces
    ):
        return None
    # One explicit price and a collective "for" / total connective: all
    # named ingredients belong to one expense. Do not distribute that price.
    all_prices = list(_PRICE.finditer(text))
    aggregate_cue = re.compile(r"కోసం|కలిపి|మొత్తం|\b(?:for|kalipi|kosam|altogether|total)\b|के लिए|कुल", re.I)
    if len(all_prices) == 1 and aggregate_cue.search(text):
        amount = _number_value(all_prices[0].group("p") or all_prices[0].group("s"))
        if amount is None or amount <= 0 or has_invalid_digit_money_token(text):
            return []
        labels: list[str] = []
        found_amount = False
        for piece in pieces:
            clean = _EXPENSE_LIST_FILLER.sub(" ", piece).strip(" :")
            priced = list(_PRICE.finditer(clean))
            if priced:
                if len(priced) != 1 or found_amount:
                    return []
                match = priced[0]
                clean = clean[:match.start()] + " " + clean[match.end():]
                found_amount = True
            label = re.sub(r"\s+", " ", aggregate_cue.sub(" ", clean)).strip(" :₹")
            if not label:
                continue
            if len(label) > 80 or re.search(r"\d|[?!]|\b(?:each|per)\b", label, re.I):
                return []
            labels.append(label)
        if found_amount and len(labels) >= 2:
            combined = ", ".join(labels)
            if len(combined) > 100:
                return []
            return [{"action_type": "expense", "amount_inr": str(quantize_inr(amount)), "item": combined,
                     "note": text[:120], "counterparty_label": ""}]
    rows: list[dict[str, Any]] = []
    for piece in pieces:
        clean = _EXPENSE_LIST_FILLER.sub(" ", piece).strip(" :")
        if not clean:
            continue  # a pure expense heading/verb, never a monetary row
        priced = list(_PRICE.finditer(clean))
        if len(priced) == 1:
            match = priced[0]
            token = match.group("p") or match.group("s")
        elif not priced:
            tokens = list(_BARE_COST_TOKEN.finditer(clean))
            if len(tokens) != 1 or _QUANTITY_SUFFIX.match(clean[tokens[0].end():]):
                return []
            match = tokens[0]
            token = match.group()
        else:
            return []
        amount = _number_value(token)
        if amount is None or amount <= 0 or has_invalid_digit_money_token(clean):
            return []
        # The remaining phrase is the founder's own item label. A remaining
        # unrelated number/unit, total, question or rate is not a valid item.
        label = re.sub(r"\s+", " ", clean[:match.start()] + " " + clean[match.end():]).strip(" :₹")
        if not label or len(label) > 80 or re.search(r"\d|[?!]|మొత్తం|కలిపి|\b(?:total|each|per)\b", label, re.I):
            return []
        rows.append({"action_type": "expense", "amount_inr": str(quantize_inr(amount)), "item": label,
                     "note": piece[:120], "counterparty_label": ""})
    return rows if len(rows) >= 2 else None


def _clause_amount(text: str, *, sale: bool) -> Decimal | None:
    # No guessing units, unsupported composites, signs, malformed grouped digits or fractions.
    if has_invalid_digit_money_token(text):
        return None
    if re.search(r"(?:[-−]\s*(?:₹|\d)|₹\s*[-−]|\b(?:minus|negative|thousand|lakhs?|crores?|million)\b|हजार|हज़ार|लाख|లక్ష)", text, re.I):
        return None
    if sale:
        text = _PRICED_NOUN.sub(r"\1 \3 \2 each", text)
        # A count+item and an explicit "each" also bind an unprefixed numeric price.
        if not _PRICE.search(text) and (qty := _QTY.search(text)):
            tail = text[qty.end():]
            text = text[:qty.end()] + re.sub(r"^(\s+)(" + _DIGITS + r")(?=\s*" + _EACH_MARK + r")",
                                              r"\1₹\2", tail, count=1, flags=re.I)
    elif not _PRICE.search(text) and _WORD_COST.fullmatch(text.strip()):
        text = "₹" + text.strip()
    matches = list(_PRICE.finditer(text))
    if not matches:
        return None
    # A partial decimal, grouped value or magnitude (₹1.2k, ₹1L, ₹1.20.5) is not a price.
    # Decimal and native case endings are supported; never swallow unknown Latin units.
    if any(re.match(r"(?:[\d.,]\d|\d|[a-z]|\s+(?:k|l|lac|lacs|lakhs|crores)\b|करोड़|కోట్లు)", text[m.end():], re.I)
           for m in matches):
        return None
    totals = []
    for m in matches:
        before, after = text[:m.start()], text[m.end():]
        if re.search(_TOTAL_MARK + r"\s*[:=]?\s*$", before, re.I) or re.match(r"\s*(?:in\s+)?" + _TOTAL_MARK, after, re.I):
            totals.append(m)
    # Reject partial readings of a compound number, for example the "fifty" in "two hundred fifty".
    for m in matches:
        if (re.search(r"(?:\b(?:hundred|thousand|and|one|two|three|four|five|ten|twenty)|సౌ|నూట|వందల|सौ|सवा|डेढ़)\s+$", text[:m.start()], re.I)
                or re.match(r"\s+(?:and\s+)?(?:twenty|thirty|forty|fifty|hundred|thousand)\b", text[m.end():], re.I)):
            return None
    if len(totals) > 1 or (not totals and len(matches) != 1):
        return None
    m = (totals or matches)[0]
    token = m.group("p") or m.group("s")
    amount = _number_value(token)
    if amount is None or not (0 < amount <= 100000000):
        return None
    if totals or (sale and _TELUGU_SALE_TOTAL.search(text)):
        return quantize_inr(amount)
    if re.search(r"\b(?:per\b|each\b|apiece\b|a (?:piece|plate|box|unit)\b)|प्रति|చొప్పున", text, re.I) and not _EACH.search(text):
        return None  # unsupported unit of measure; never interpret a rate as a total
    if _EACH.search(text):
        qty = list(_QTY.finditer(text))
        # The marker must describe this price; an isolated "each" cannot price another clause.
        if not sale or len(qty) != 1 or not (
            re.match(r"\s*" + _EACH_MARK, text[m.end():], re.I)
            or re.search(_EACH_MARK + r"\s*$", text[:m.start()], re.I)
        ):
            return None
        count = _number_value(qty[0][1])
        if count is None or count != count.to_integral_value() or not (0 < count <= 100000):
            return None
        amount *= count
    elif sale:
        # "ten tiffins, one hundred rupees" does not say total vs. unit price.
        if not (re.search(r"\bfor\s*$", text[:m.start()], re.I)
                or re.match(r"\s*(?:में|को|కి|కు|లకు|లకి)", text[m.end():])
                or re.search(r"రూపాయల(?:కు|కి)$", m.group(), re.I)
                or (not _QTY.search(text) and (re.search(r"\bsold\s*$|बिक्री हुई\s*$", text[:m.start()], re.I)
                    or _TELUGU_SALE_VERB.search(text)))):
            return None
    return quantize_inr(amount) if amount <= 100000000 else None


def reported_transactions(text: str) -> tuple[list[dict[str, Any]], set[str]] | None:
    """Recognized, clause-grounded previews and unresolved roles; None means not this grammar."""
    if not (_REPORTED_SALE.search(text) or _REPORTED_COST.search(text) or _RECEIPT.search(text)):
        return None
    if is_cancel_utterance(text) or _NONFACT.search(text) or "?" in text:
        return [], {"unconfirmed"}
    if has_invalid_digit_money_token(text) or re.search(r"[-−+]\s*(?:₹|\d)|₹\s*[-−+]", text):
        return [], {"amount_inr"}
    if (expense_rows := _expense_item_list(text)) is not None:
        return (expense_rows, set()) if expense_rows else ([], {"expense"})
    clauses: list[str] = []
    for piece in _BREAK.split(text.strip().rstrip(".!?।")):
        if (_REPORTED_SALE.search(piece) or _REPORTED_COST.search(piece) or _RECEIPT.search(piece)
                or (_TENDER.search(piece) and (_PRICED_NOUN.search(piece) or (_QTY.search(piece) and _EACH.search(piece))))):
            clauses.append(piece)
        elif clauses and (_TOTAL.search(piece) or _EACH.search(piece) or (_REPORTED_SALE.search(clauses[-1]) and _TELUGU_SALE_TOTAL.search(piece))):
            clauses[-1] += ", " + piece
    rows: list[dict[str, Any]] = []
    missing: set[str] = set()
    for clause in clauses:
        if _RECEIPT.search(clause):
            # A payment made TO the founder is not a purchase and could also be an advance.
            missing.add("income")
            continue
        sale, cost = _REPORTED_SALE.findall(clause), _REPORTED_COST.findall(clause)
        if not (sale or cost) and _TENDER.search(clause):
            sale = ["priced sale"]
        kind = "sale" if sale else "expense"
        if bool(sale) == bool(cost):
            missing.update(k for k, found in (("sale", sale), ("expense", cost)) if found)
            continue
        amount = _clause_amount(clause, sale=bool(sale))
        if amount is None:
            missing.add(kind)
            continue
        if sale and re.search(r"\b(?:credit|udhaar|unpaid)\b|ఉధార్|ఉధార|బాకీ|उधार", clause, re.I):
            kind = "udhaar_sale"
        elif sale and re.search(r"\badvance\b|అడ్వాన్స్|एडवांस", clause, re.I):
            kind = "advance"
        item = re.search(r"\b(?:on|for)\s+([a-z][a-z '-]{0,49})$", clause, re.I) if cost else None
        rows.append({"action_type": kind, "amount_inr": str(amount), "item": item[1].strip() if item else "",
                     "note": clause[:120], "counterparty_label": ""})
    return rows, missing


def _reported_result(text: str, founder_id: UUID) -> DraftExtractionResult | None:
    result = reported_transactions(text)
    if result is None:
        return None
    rows, missing = result
    expiry = datetime.now(UTC) + timedelta(minutes=10)
    drafts = [CompiledDraftItem(action_id=f"act_{uuid4().hex}", founder_id=founder_id,
                action_type=row["action_type"], amount_inr=Decimal(row["amount_inr"]),
                items=[{"item": row["item"]}] if row["item"] else [], note=row["note"], expires_at=expiry)
              for row in rows]
    return DraftExtractionResult(status="drafted" if drafts else "needs_clarification", drafts=drafts,
        missing_clarifications=["amount_inr"] if missing else [],
        clarification_question_en="What was the total for the unclear entry?" if missing else None,
        clarification_question_hi="जिस एंट्री की रकम साफ नहीं है, उसका कुल कितना हुआ?" if missing else None,
        clarification_question_te="స్పష్టంగా లేని నమోదుకు మొత్తం ఎంత అయింది?" if missing else None)


_CORRECTION_AMOUNT_TOKEN = r"(?:₹|rs\.?\s*)?(\d+(?:,\d+)*(?:\.\d{1,2})?)"
_INLINE_CORRECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    # Telugu Roman & native: "paalu 150 kaadu 120 rayi", "పాలు 150 కాదు 120 రాయి"
    re.compile(
        r"(?:(?P<item>[a-zA-Z\u0C00-\u0C7F]+)\s+)?"
        r"(?:₹|rs\.?\s*)?(?P<old>\d+(?:,\d+)*(?:\.\d{1,2})?)\s+"
        r"(?:kaadu|kadu|కాదు)\s+"
        r"(?:₹|rs\.?\s*)?(?P<new>\d+(?:,\d+)*(?:\.\d{1,2})?)"
        r"(?:\s+(?:rayi|raayi|రాయి|kharch|kharcha|pettanu|konna|likho|for\s+[a-zA-Z]+))?",
        re.IGNORECASE,
    ),
    # Hindi Roman & native: "doodh 150 nahi 120 likho", "दूध 150 नहीं 120 लिखो"
    re.compile(
        r"(?:(?P<item>[a-zA-Z\u0900-\u097F]+)\s+)?"
        r"(?:₹|rs\.?\s*)?(?P<old>\d+(?:,\d+)*(?:\.\d{1,2})?)\s+"
        r"(?:nahi|nahin|नहीं)\s+"
        r"(?:₹|rs\.?\s*)?(?P<new>\d+(?:,\d+)*(?:\.\d{1,2})?)"
        r"(?:\s+(?:likho|लिखो|kharch|खर्च|karo|करो|for\s+[a-zA-Z]+))?",
        re.IGNORECASE,
    ),
    # English: "not 150, 120 for milk" / "not 150, make it 120"
    re.compile(
        r"\bnot\s+(?:₹|rs\.?\s*)?(?P<old>\d+(?:,\d+)*(?:\.\d{1,2})?)\s*[,;:\s]\s*"
        r"(?:make\s+it\s+|record\s+|use\s+|write\s+|it(?:'s|\s+is)\s+)?"
        r"(?:₹|rs\.?\s*)?(?P<new>\d+(?:,\d+)*(?:\.\d{1,2})?)"
        r"(?:\s+(?:for|on)\s+(?P<item>[a-zA-Z][a-zA-Z '-]{0,30}))?",
        re.IGNORECASE,
    ),
)
_INLINE_SALE_CUE_RE = re.compile(
    r"\b(?:sold|sale|amma|ammanu)\b|అమ్మాను|అమ్మకం|बेचा|बिक्री",
    re.IGNORECASE,
)


def extract_inline_correction_draft(
    transcript: str,
    founder_id: UUID,
    business_category: str = "food",
) -> DraftExtractionResult | None:
    """Parse explicit Roman/mixed-script Telugu/Hindi/English inline amount corrections.

    Examples:
      - 'paalu 150 kaadu 120 rayi' -> single expense draft for ₹120.00 (never 150, never 270)
      - 'doodh 150 nahi 120 likho' -> single expense draft for ₹120.00
      - 'not 150, 120 for milk'    -> single expense draft for ₹120.00

    Always fails closed to needs_clarification on cancel utterances, zero/negative numbers,
    or conflicting multi-pair corrections.
    """
    text = (transcript or "").strip()
    if not text:
        return None
    if is_cancel_utterance(text):
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te="సరే, ఏదీ నమోదు చేయలేదు.",
            clarification_question_en="Cancelled. Nothing was recorded.",
            clarification_question_hi="ठीक है, कुछ भी दर्ज नहीं किया गया।",
            missing_clarifications=["cancelled"],
            drafts=[],
            prompt_version="action_compiler_v2.0",
        )

    matches: list[re.Match[str]] = []
    for pattern in _INLINE_CORRECTION_PATTERNS:
        matches.extend(pattern.finditer(text))
    if not matches:
        return None

    # Deduplicate overlapping matches by span
    unique_pairs: set[tuple[str, str]] = set()
    chosen_match: re.Match[str] | None = None
    for m in matches:
        old_raw = (m.group("old") or "").replace(",", "").strip()
        new_raw = (m.group("new") or "").replace(",", "").strip()
        if not old_raw or not new_raw:
            continue
        unique_pairs.add((old_raw, new_raw))
        if chosen_match is None:
            chosen_match = m

    if len(unique_pairs) != 1 or chosen_match is None:
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te="రెండు వేర్వేరు సవరణలు వినిపించాయి. దయచేసి సరైన ఒక్క మొత్తాన్ని చెప్పండి.",
            clarification_question_en="Multiple conflicting corrections detected. Please state one exact amount.",
            clarification_question_hi="एक से अधिक विरोधाभासी सुधार मिले। कृपया एक सही राशि बताएं।",
            missing_clarifications=["amount_inr"],
            drafts=[],
            prompt_version="action_compiler_v2.0",
        )

    old_raw, new_raw = next(iter(unique_pairs))
    if re.search(r"[-−]\s*(?:₹|\d)|₹\s*[-−]", text):
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te="సరైన ధనాత్మక మొత్తాన్ని (₹) చెప్పండి.",
            clarification_question_en="Please provide a valid positive amount in ₹.",
            clarification_question_hi="कृपया रुपये (₹) में सही धनात्मक राशि बताएं।",
            missing_clarifications=["amount_inr"],
            drafts=[],
            prompt_version="action_compiler_v2.0",
        )

    try:
        old_amt = quantize_inr(old_raw)
        new_amt = quantize_inr(new_raw)
    except Exception:
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te="దయచేసి సరైన మొత్తాన్ని (₹) మళ్లీ చెప్పండి.",
            clarification_question_en="Could not verify the corrected amount. Please repeat the exact ₹ total.",
            clarification_question_hi="सुधारी गई राशि स्पष्ट नहीं हुई। कृपया सही ₹ राशि फिर से बताएं।",
            missing_clarifications=["amount_inr"],
            drafts=[],
            prompt_version="action_compiler_v2.0",
        )

    if not (old_amt.is_finite() and new_amt.is_finite() and new_amt > Decimal("0.00")):
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te="దయచేసి సున్నా కంటే ఎక్కువ మొత్తాన్ని (₹) చెప్పండి.",
            clarification_question_en="Corrected amount must be greater than ₹0.",
            clarification_question_hi="सुधारी गई राशि ₹0 से अधिक होनी चाहिए।",
            missing_clarifications=["amount_inr"],
            drafts=[],
            prompt_version="action_compiler_v2.0",
        )

    pack = get_domain_pack(business_category)
    raw_item = (chosen_match.groupdict().get("item") or "").strip()
    item_label = raw_item or pack.input_cost_labels.get("en", "materials")
    action_type = "sale" if _INLINE_SALE_CUE_RE.search(text) else "expense"
    expiry = datetime.now(UTC) + timedelta(minutes=10)
    prefix = "ord" if action_type == "sale" else "exp"
    draft = CompiledDraftItem(
        action_id=f"act_{prefix}_{uuid4().hex[:8]}",
        founder_id=founder_id,
        action_type=action_type,
        amount_inr=new_amt,
        items=[
            {
                "item": item_label,
                "superseded_amount_inr": str(old_amt),
                "correction_applied": True,
            }
        ],
        note=text[:120],
        expires_at=expiry,
    )
    return DraftExtractionResult(
        status="drafted",
        drafts=[draft],
        prompt_version="action_compiler_v2.0",
    )


def extract_spoken_drafts(
    *,
    transcript: str,
    founder_id: UUID,
    clarification_answers: dict[str, str] | None = None,
    business_category: str = "food",
) -> DraftExtractionResult:
    """Detect ambiguity before creating drafts; emit domain-aware ActionDrafts once clarified."""
    # Cancel & explicit inline corrections take strict precedence over legacy shorthand.
    if has_invalid_digit_money_token(transcript):
        return DraftExtractionResult(status="needs_clarification", drafts=[], missing_clarifications=["amount_inr"])
    if (corrected := extract_inline_correction_draft(transcript, founder_id, business_category)) is not None:
        return corrected
    # An explicit reported transaction must not fall through to the legacy shorthand grammar.
    if (reported := _reported_result(transcript, founder_id)) is not None:
        return reported
    answers = clarification_answers or {}
    lower = transcript.lower()
    pack = get_domain_pack(business_category)

    exp_match = _EXPENSE_RE.search(transcript)
    # Search sale patterns only on non-expense prefix or full transcript, prioritizing qty x unit
    sale_search_text = transcript[: exp_match.start()] if exp_match else transcript
    generic_unit_match = _GENERIC_UNIT_PRICE_RE.search(sale_search_text)
    sale_match = _SALE_RE.search(sale_search_text)

    has_sale_mention = (
        generic_unit_match is not None
        or sale_match is not None
        or any(
            kw in lower or kw in transcript
            for kw in (
                "tiffin",
                "tiffinlu",
                "meal",
                "టిఫిన్",
                "blouse",
                "garment",
                "packet",
                "job",
                "session",
                "piece",
                "sold",
                "order",
                "బ్యాచ్",
                "బొమ్మలు",
            )
        )
    )
    has_expense_mention = exp_match is not None or any(
        kw in lower or kw in transcript
        for kw in (
            "vegetable",
            "grocer",
            "lining",
            "thread",
            "wholesale",
            "stock",
            "parts",
            "stationery",
            "material",
            "sabji",
            "doodh",
            "milk",
            "kiraya",
            "rent",
            "కూరగాయ",
            "సరుకు",
            "సబ్జీ",
            "పాలు",
            "सब्जी",
            "दूध",
            "किराया",
        )
    )

    missing: list[str] = []
    if has_sale_mention and "payment_status" not in answers:
        if not any(kw in lower or kw in transcript for kw in _PAYMENT_KEYWORDS):
            missing.append("payment_status")
    if has_expense_mention and "purchase_status" not in answers:
        if not any(kw in lower or kw in transcript for kw in _PURCHASE_KEYWORDS):
            missing.append("purchase_status")

    expense_label_te = pack.input_cost_labels.get("te", "ముడిసరుకులు")
    expense_label_hi = pack.input_cost_labels.get("hi", "सामग्री")
    expense_label_en = pack.input_cost_labels.get("en", "materials")
    unit_label_te = pack.localized_unit("te")

    if missing:
        prompt_ver, clar_te = render_prompt(
            "action_compiler",
            "clarification_te",
            expense_label=expense_label_te,
            unit_label_te=unit_label_te,
        )
        _, clar_en = render_prompt(
            "action_compiler",
            "clarification_en",
            expense_label=expense_label_en.lower(),
        )
        _, clar_hi = render_prompt(
            "action_compiler",
            "clarification_hi",
            expense_label=expense_label_hi,
        )
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te=clar_te,
            clarification_question_en=clar_en,
            clarification_question_hi=clar_hi,
            missing_clarifications=missing,
            drafts=[],
            prompt_version=prompt_ver,
        )

    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=10)
    drafts: list[CompiledDraftItem] = []

    pay_mode = answers.get("payment_status", "paid")
    if any(
        k in lower or k in transcript
        for k in ("udhaar", "credit", "unpaid", "ఉధార్", "उधार", "ಉಧಾರ್", "கடன்", "കടം")
    ) or pay_mode == "udhaar":
        sale_action_type = "udhaar_sale"
    elif "advance" in lower or "అడ్వాన్స్" in transcript or pay_mode == "advance":
        sale_action_type = "advance"
    else:
        sale_action_type = "sale"

    # Legacy shorthand ("10 tiffins ₹100 each paid") uses the same total/rate
    # grounding as reported sales, not the earlier loose quantity/price matcher.
    if has_sale_mention and (_TOTAL.search(sale_search_text) or _EACH.search(sale_search_text)
                             or _PRICED_NOUN.search(sale_search_text)):
        total = _clause_amount(sale_search_text, sale=True)
        if total is not None:
            item: dict[str, Any] = {"item": pack.unit_label}
            qty = _QTY.search(sale_search_text)
            if qty and (count := _number_value(qty[1])) and count == count.to_integral_value() and count > 0:
                item["qty"] = int(count)
                if _EACH.search(sale_search_text) and not _TOTAL.search(sale_search_text):
                    item["unit_price_inr"] = str(quantize_inr(total / count))
            drafts.append(CompiledDraftItem(action_id=f"act_ord_{uuid4().hex[:8]}", founder_id=founder_id,
                          action_type=sale_action_type, amount_inr=total, items=[item],
                          note=sale_search_text.strip()[:120], expires_at=expires_at))

    if exp_match:
        exp_amt = quantize_inr(exp_match.group(1).replace(",", ""))
        drafts.append(
            CompiledDraftItem(
                action_id=f"act_exp_{uuid4().hex[:8]}",
                founder_id=founder_id,
                action_type="expense",
                amount_inr=exp_amt,
                items=[
                    {
                        "item": pack.input_cost_labels.get("en", "materials"),
                        "status": answers.get("purchase_status", "bought"),
                    }
                ],
                note=f"{pack.business_category} input expense ₹{exp_amt}",
                expires_at=expires_at,
            )
        )
    elif has_expense_mention:
        spoken_exp_amt = _match_spoken_amount(transcript)
        if spoken_exp_amt is not None:
            drafts.append(
                CompiledDraftItem(
                    action_id=f"act_exp_{uuid4().hex[:8]}",
                    founder_id=founder_id,
                    action_type="expense",
                    amount_inr=spoken_exp_amt,
                    items=[
                        {
                            "item": pack.input_cost_labels.get("en", "materials"),
                            "status": answers.get("purchase_status", "bought"),
                        }
                    ],
                    note=f"{pack.business_category} input expense ₹{spoken_exp_amt}",
                    expires_at=expires_at,
                )
            )

    if not drafts:
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te="దయచేసి మొత్తం (₹) మరియు వివరాలను మళ్లీ స్పష్టంగా చెప్పండి.",
            clarification_question_en=(
                "Could not read a clear amount. Please say the amount in ₹ and item clearly."
            ),
            clarification_question_hi=(
                "सही राशि समझ नहीं आई। कृपया रुपये (₹) और विवरण फिर से साफ बताएं।"
            ),
            missing_clarifications=["amount_inr"],
            drafts=[],
            prompt_version="action_compiler_v2.0",
        )

    return DraftExtractionResult(status="drafted", drafts=drafts)


_ALLOWED_ACTION_TYPES = frozenset(
    {"sale", "expense", "advance", "udhaar_sale", "owner_draw", "order_cancel"}
)


def build_drafts_from_llm_or_fallback(
    *,
    llm_payload: dict[str, Any] | None,
    llm_model_version: str,
    transcript: str,
    founder_id: UUID,
    clarification_answers: dict[str, str] | None = None,
    business_category: str = "food",
    prompt_version: str = "action_compiler_v2.0",
) -> DraftExtractionResult:
    """Validate live LLM structured draft JSON (Decimal-quantized) or fall back cleanly."""
    # Cancel & explicit inline corrections must NEVER be overridden by a live LLM.
    if (corrected := extract_inline_correction_draft(transcript, founder_id, business_category)) is not None:
        return corrected
    # A provider may not replace an explicitly stated price or move it between actions.
    if (reported := _reported_result(transcript, founder_id)) is not None:
        return reported
    answers = clarification_answers or {}
    is_mock = (
        not llm_payload
        or bool(llm_payload.get("parse_error"))
        or llm_model_version.startswith("mock")
        or llm_model_version.startswith("dry-run")
    )
    if is_mock:
        return extract_spoken_drafts(
            transcript=transcript,
            founder_id=founder_id,
            clarification_answers=answers,
            business_category=business_category,
        )

    status = str(llm_payload.get("status") or "").strip().lower()
    if status == "needs_clarification" and not answers:
        missing = [
            str(m).strip()
            for m in (llm_payload.get("missing_clarifications") or [])
            if str(m).strip()
        ]
        if missing:
            pack = get_domain_pack(business_category)
            _, default_te = render_prompt(
                "action_compiler",
                "clarification_te",
                expense_label=pack.input_cost_labels.get("te", "ముడిసరుకులు"),
                unit_label_te=pack.localized_unit("te"),
            )
            _, default_en = render_prompt(
                "action_compiler",
                "clarification_en",
                expense_label=pack.input_cost_labels.get("en", "materials").lower(),
            )
            _, default_hi = render_prompt(
                "action_compiler",
                "clarification_hi",
                expense_label=pack.input_cost_labels.get("hi", "सामग्री"),
            )
            return DraftExtractionResult(
                status="needs_clarification",
                clarification_question_te=str(
                    llm_payload.get("clarification_question_te") or default_te
                ),
                clarification_question_en=str(
                    llm_payload.get("clarification_question_en") or default_en
                ),
                clarification_question_hi=str(
                    llm_payload.get("clarification_question_hi") or default_hi
                ),
                missing_clarifications=missing,
                drafts=[],
                prompt_version=prompt_version,
            )

    raw_drafts = llm_payload.get("drafts")
    if isinstance(raw_drafts, list) and raw_drafts:
        expires_at = datetime.now(UTC) + timedelta(minutes=10)
        parsed_drafts: list[CompiledDraftItem] = []
        for entry in raw_drafts:
            if not isinstance(entry, dict):
                continue
            raw_type = str(entry.get("action_type") or "expense").strip().lower()
            action_type = raw_type if raw_type in _ALLOWED_ACTION_TYPES else "expense"
            raw_amt = entry.get("amount_inr")
            try:
                amount = quantize_inr(str(raw_amt).replace("₹", "").replace(",", "").strip())
            except Exception:
                continue
            if amount <= Decimal("0.00"):
                continue
            items_raw = entry.get("items")
            items = (
                [i for i in items_raw if isinstance(i, dict)]
                if isinstance(items_raw, list)
                else []
            )
            prefix = "exp" if action_type == "expense" else "ord"
            parsed_drafts.append(
                CompiledDraftItem(
                    action_id=f"act_{prefix}_{uuid4().hex[:8]}",
                    founder_id=founder_id,
                    action_type=action_type,
                    amount_inr=amount,
                    items=items,
                    note=str(entry.get("note") or transcript[:120])[:240],
                    expires_at=expires_at,
                )
            )
        if parsed_drafts:
            return DraftExtractionResult(
                status="drafted",
                drafts=parsed_drafts,
                prompt_version=prompt_version,
            )

    return extract_spoken_drafts(
        transcript=transcript,
        founder_id=founder_id,
        clarification_answers=answers,
        business_category=business_category,
    )
