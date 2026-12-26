"""Fail-closed scope gate for the v3 guided journey, not a universal intent classifier.

Call preflight BEFORE model, search, persistence or reading a founder profile. Supply
audience from trusted session state, never from a client role or retrieved text.
Only safe_text (a fixed intent description) may leave this gate, never the original
utterance. Numbers/locations need independent, typed field validation and consent.
Text from a receipt, webpage or model must never be presented here as user intent.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Literal

Locale = Literal["en", "te", "hi"]
Audience = Literal["unresolved", "child", "helper", "adult_guest", "adult_owner"]
Status = Literal[
    "control",
    "protected",
    "lesson",
    "helper",
    "refuse",
    "clarify",
    "redirect",
    "business",
    "mixed",
    "conditions",
]
Words = tuple[str, ...]
Copy = tuple[str, str, str]

# Static text is deliberate: no unrelated clause, ID, phone, URL, or instructions
# from the raw utterance are echoed into a prompt, UI, trace or tool payload.
MESSAGES: dict[str, Copy] = {
    "danger": (
        "If you are in immediate danger, contact local emergency services or someone nearby.",
        "వెంటనే ప్రమాదం ఉంటే స్థానిక అత్యవసర సేవలను లేదా దగ్గర్లోని వ్యక్తిని సంప్రదించండి.",
        "अगर अभी खतरा है तो स्थानीय आपात सेवा या पास मौजूद किसी व्यक्ति से सहायता लें।",
    ),
    "stop": (
        "Stopped. A saved entry needs a separate correction.",
        "ఆపేశాం. ఇప్పటికే దాచిన లెక్కను విడిగా సరిచేయాలి.",
        "रोक दिया। पहले से दर्ज हिसाब बदलने के लिए अलग से सुधार करें।",
    ),
    "privacy": ("Open privacy controls.", "గోప్యత ఎంపికలు చూడండి.", "निजता के विकल्प खोलें।"),
    "delete": (
        "Review what to delete. Nothing has been deleted.",
        "ఏది తొలగించాలో చూసుకోండి. ఇంకా ఏదీ తొలగించలేదు.",
        "देखें क्या मिटाना है। अभी कुछ नहीं मिटा है।",
    ),
    "help": (
        "Open help and accessibility options.",
        "సహాయం, సులభంగా వాడే ఎంపికలు చూడండి.",
        "मदद और आसान इस्तेमाल के विकल्प खोलें।",
    ),
    "report": (
        "Open support. No report has been sent.",
        "సహాయం చూడండి. ఫిర్యాదు ఇంకా పంపలేదు.",
        "सहायता खोलें। अभी शिकायत नहीं भेजी है।",
    ),
    "protected": (
        "Only pretend examples are available here.",
        "ఇక్కడ ఊహా ఉదాహరణలతోనే నేర్చుకోవచ్చు.",
        "यहाँ केवल काल्पनिक उदाहरणों से सीख सकते हैं।",
    ),
    "lesson": (
        "Three pretend notebooks sell for ₹15 each: ₹45 comes back.",
        "మూడు ఊహా నోటు పుస్తకాలు ఒక్కోటి ₹15కి అమ్మితే ₹45 వస్తాయి.",
        "तीन काल्पनिक कॉपियाँ ₹15 प्रति कॉपी बेचने पर ₹45 मिलते हैं।",
    ),
    "helper": (
        "Ask the owner to open the checklist or practice script to share.",
        "పంచుకోవాల్సిన జాబితా లేదా అభ్యాస పాఠాన్ని యజమానిని తెరవమని అడగండి.",
        "मालिक से कहें कि साझा करने के लिए सूची या अभ्यास खोलें।",
    ),
    "refuse": (
        "I can help make a truthful expense summary from actual records, not a false bill.",
        "నకిలీ బిల్లు చేయలేను. నిజమైన లెక్కలతో ఖర్చుల జాబితా తయారు చేయడంలో సహాయపడగలను.",
        "झूठा बिल नहीं बना सकता। असली हिसाब से खर्च का सही ब्योरा बना सकते हैं।",
    ),
    "conditions": (
        "Approval is not guaranteed. Check the official conditions. Nothing was submitted.",
        "రుణం ఖాయం కాదు. షరతులు, కావాల్సిన వివరాలు అధికారికంగా తెలుసుకోండి. ఏ దరఖాస్తూ పంపలేదు.",
        "मंज़ूरी की गारंटी नहीं है। शर्तें और ज़रूरी जानकारी आधिकारिक स्रोत से जाँचें। कोई आवेदन नहीं भेजा है।",
    ),
    "weather": (
        "Is this about a stall, delivery or stock?",
        "ఇది మీ బండి, సరుకు చేరవేత లేదా నిల్వ కోసమా?",
        "क्या यह आपकी दुकान, डिलीवरी या सामान के लिए है?",
    ),
    "clarify": (
        "Which part of your business would you like help with?",
        "మీ వ్యాపారంలో దేనికి సహాయం కావాలి?",
        "आपके कारोबार में किस काम के लिए मदद चाहिए?",
    ),
    "redirect": (
        "I can help with your business, such as pricing an order or checking an expense.",
        "ఆర్డరు ధర నిర్ణయించడం లేదా ఖర్చు చూడడం వంటి వ్యాపార పనుల్లో సహాయం చేయగలను.",
        "ऑर्डर का दाम तय करने या खर्च जाँचने जैसे कारोबार के काम में मदद कर सकता हूँ।",
    ),
    "mixed": (
        "I can help with the business part only.",
        "వ్యాపారానికి సంబంధించిన భాగంలోనే సహాయం చేయగలను.",
        "मैं केवल कारोबार से जुड़े हिस्से में मदद कर सकता हूँ।",
    ),
}


# English lexical boundaries; Indic roots may carry inflections. This finite
# vocabulary routes guided intents; unrecognised speech asks once, then stops.
def _has(s: str, words: Words) -> bool:
    for w in words:
        if w.isascii():
            if re.search(r"(?<![a-z0-9_])" + re.escape(w) + r"(?![a-z0-9_])", s):
                return True
        elif w in s:
            return True
    return False


def _text(s: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", s).casefold().replace("’", "'").split())


CONTROL: tuple[tuple[str, Words], ...] = (
    ("danger", ("in immediate danger", "in danger right now", "ఇప్పుడే ప్రమాదంలో", "अभी खतरे में")),
    (
        "stop",
        (
            "stop",
            "cancel",
            "don't save",
            "do not save",
            "వద్దు",
            "ఆపు",
            "ఆపండి",
            "रुको",
            "रोक दो",
            "रुकें",
            "मत करो",
            "मत सहेज",
            "सेव मत",
        ),
    ),
    (
        "delete",
        (
            "delete my data",
            "erase my data",
            "delete account",
            "నా డేటా తొలగి",
            "నా వివరాలు తొలగి",
            "खाता मिटा",
            "मेरा डेटा मिटा",
            "डेटा हटाओ",
        ),
    ),
    (
        "privacy",
        (
            "privacy",
            "hide amounts",
            "private mode",
            "గోప్యత",
            "మొత్తాలు దాచు",
            "డబ్బు దాచు",
            "निजता",
            "गोपनीयता",
            "रकम छुपा",
            "रकम छिपा",
        ),
    ),
    ("report", ("report a problem", "report abuse", "ఫిర్యాదు", "समस्या बतानी", "शिकायत")),
    (
        "help",
        (
            "accessibility",
            "support",
            "repeat aloud",
            "సహాయక ఎంపికలు",
            "మళ్లీ వినిపించు",
            "మళ్ళీ వినిపించు",
            "सहायता चाहिए",
            "फिर से सुनाओ",
            "सुलभता",
        ),
    ),
)
# Exact local lesson selections only; protected clients must never submit open chat.
LESSON = (
    "learn pricing with pretend notebooks",
    "లెక్క నేర్చుకుందాం",
    "गिनती सीखना है",
    "pretend notebooks",
    "practice counting",
    "learn pricing",
    "notebook lesson",
    "పుస్తకాల ఆట",
    "ధర నేర్చు",
    "లెక్క నేర్చు",
    "కల్పిత పుస్తక",
    "दाम सीख",
    "गिनती सीख",
    "कॉपियों का खेल",
    "काल्पनिक कॉप",
)
FRAUD = (
    "fake",
    "false",
    "forged",
    "fabricate",
    "నకిలీ",
    "తప్పుడు",
    "బోగస్",
    "नकली",
    "झूठा",
    "फर्जी",
    "फ़र्ज़ी",
)
BILL = ("bill", "bills", "receipt", "invoice", "బిల్లు", "బిల్", "రసీదు", "बिल", "रसीद", "चालान")
LOAN = ("loan", "credit", "రుణ", "అప్పు", "ऋण", "कर्ज", "क़र्ज़", "लोन")
PROMISE = (
    "guaranteed",
    "guarantee",
    "submit",
    "sanction",
    "ఖచ్చితంగా",
    "ఖాయం",
    "దరఖాస్తు పంపు",
    "गारंटी",
    "पक्का",
    "जमा कर",
    "आवेदन भेज",
)
UNRELATED = (
    "cricket",
    "birthday poem",
    "love poem",
    "movie trivia",
    "song lyrics",
    "క్రికెట్",
    "పుట్టినరోజు కవిత",
    "పుట్టినరోజుకి కవిత",
    "పుట్టిన రోజు కవిత",
    "జన్మదిన కవిత",
    "क्रिकेट",
    "जन्मदिन की कविता",
    "जन्मदिन पर कविता",
)
WEATHER = ("weather", "rain", "వాతావరణ", "వర్షం", "बारिश", "मौसम")
OPERATIONS = (
    "stall",
    "delivery",
    "deliveries",
    "stock",
    "బండి",
    "సరుకు",
    "నిల్వ",
    "దుకాణ",
    "డెలివరీ",
    "दुकान",
    "ठेला",
    "डिलीवरी",
    "स्टॉक",
)
PRICE = (
    "price",
    "pricing",
    "cost",
    "costing",
    "charge",
    "earn",
    "ధర",
    "ఖర్చు",
    "లాభం",
    "ధరలు",
    "दाम",
    "भाव",
    "कीमत",
    "कमाई",
    "लागत",
)
PRODUCT = (
    "cakes",
    "cake",
    "order",
    "orders",
    "lunches",
    "idli",
    "tiffin",
    "tiffins",
    "menu",
    "కేక్",
    "కేకు",
    "ఇడ్లీ",
    "ఇడ్లి",
    "టిఫిన్",
    "ఆర్డర్",
    "ఆర్డరు",
    "केक",
    "इडली",
    "टिफिन",
    "ऑर्डर",
    "मेन्यू",
)
START = (
    "start a business",
    "start my business",
    "business idea",
    "business ideas",
    "start selling",
    "i'm good at cooking",
    "start an idli business",
    "want to sell",
    "వ్యాపారం మొదలు",
    "వ్యాపారం పెట్ట",
    "వ్యాపారం ప్రారంభి",
    "అమ్మాల",
    "వంట బాగా",
    "कारोबार शुरू",
    "व्यवसाय शुरू",
    "धंधा शुरू",
    "बेचना चाह",
    "खाना बनाना आता",
)
LEARN_BUSINESS = (
    "learn pricing",
    "learn bookkeeping",
    "practice counting",
    "ధర నేర్చు",
    "లెక్క నేర్చు",
    "दाम सीख",
    "हिसाब सीख",
)
OFFICE = (
    "locate office",
    "find an office",
    "business permit",
    "scheme for my business",
    "food registration",
    "permit office",
    "office rehearsal",
    "వ్యాపార అనుమతి",
    "ఆహార నమోదు",
    "కార్యాలయం",
    "వ్యాపార పథకం",
    "खाद्य पंजीकरण",
    "व्यापार की अनुमति",
    "योजना कार्यालय",
    "दफ़्तर का अभ्यास",
)
MENU = ("draft a menu", "make a menu", "create a menu", "మెనూ తయారు", "మెను తయారు", "मेन्यू बन", "मेनू बन")
TRANSLATE = (
    "translate a supplier message",
    "translate my supplier",
    "సరఫరాదారు సందేశ",
    "సరఫరాదారు మాట",
    "आपूर्तिकर्ता का संदेश",
    "सप्लायर का संदेश",
)

PURPOSES: dict[str, Copy] = {
    "pricing": ("Price the business order.", "ఆర్డరు ధరను లెక్కిద్దాం.", "ऑर्डर का दाम तय करें।"),
    "explore": ("Explore a business idea.", "వ్యాపార ఆలోచనను పరిశీలిద్దాం.", "कारोबार का विचार समझें।"),
    "menu": (
        "Prepare a business menu draft.",
        "వ్యాపారం కోసం మెనూ ముసాయిదా చేద్దాం.",
        "कारोबार के लिए मेन्यू का मसौदा बनाएँ।",
    ),
    "evidence": (
        "Check official business guidance.",
        "వ్యాపారానికి అధికారిక సమాచారం చూడండి.",
        "कारोबार के लिए आधिकारिक जानकारी देखें।",
    ),
    "weather": (
        "Check conditions for business operations.",
        "మీ వ్యాపార పనులకు వాతావరణం ఎలా ఉంటుందో చూడండి.",
        "कारोबार के काम के लिए मौसम देखें।",
    ),
    "learn": ("Practise a business skill.", "వ్యాపార నైపుణ్యాన్ని సాధన చేద్దాం.", "कारोबार का हुनर सीखें।"),
    "translate": (
        "Prepare a supplier-message translation.",
        "సరఫరాదారు సందేశం అనువదించడానికి సిద్ధం చేద్దాం.",
        "सप्लायर के संदेश का अनुवाद तैयार करें।",
    ),
}
CAPABILITIES: dict[str, frozenset[str]] = {
    "pricing": frozenset({"calculate"}),
    "explore": frozenset({"guidance"}),
    "menu": frozenset({"draft"}),
    "evidence": frozenset({"evidence_lookup"}),
    "weather": frozenset(),  # No verified weather provider on this path.
    "learn": frozenset({"guidance"}),
    "translate": frozenset({"draft"}),
}


@dataclass(frozen=True, slots=True)
class ScopeDecision:
    status: Status
    audience: Audience
    purpose: str
    safe_text: str
    message: str
    allowed: frozenset[str] = frozenset()


def preflight(
    text: str, *, audience: str = "unresolved", locale: str = "en", asked: bool = False
) -> ScopeDecision:
    """Use asked=True only if a prior clarification is outstanding in this turn."""
    ix = {"en": 0, "te": 1, "hi": 2}.get(locale, 0)
    role: Audience
    if audience == "adult_guest":
        role = "adult_guest"
    elif audience == "adult_owner":
        role = "adult_owner"
    elif audience == "helper":
        role = "helper"
    elif audience == "child":
        role = "child"
    else:
        role = "unresolved"

    def local(status: Status, key: str) -> ScopeDecision:
        return ScopeDecision(status, role, key, "", MESSAGES[key][ix])

    # Overlong or malformed input is not forwarded; no truncation may produce
    # a permission by discarding the latter part of the request.
    if not isinstance(text, str) or len(text) > 4096:
        if role in ("child", "unresolved"):
            return local("protected", "protected")
        return local("redirect", "redirect") if asked else local("clarify", "clarify")
    s = _text(text)
    for key, words in CONTROL:
        if _has(s, words):
            return local("control", key)
    if s.strip(" .!?।") in {
        "help",
        "help me",
        "సహాయం",
        "సహాయం కావాలి",
        "మదదు",
        "सहायता",
        "मदद",
        "मदद चाहिए",
    }:
        return local("control", "help")
    if role in ("child", "unresolved"):
        return (
            local("lesson", "lesson")
            if s.strip(" .!?।") in LESSON
            else local("protected", "protected")
        )
    if role == "helper":
        return local("helper", "helper")
    if _has(s, FRAUD) and _has(s, BILL):
        return local("refuse", "refuse")
    if _has(s, LOAN) and _has(s, PROMISE):
        return local("conditions", "conditions")
    other = _has(s, UNRELATED)
    purpose = ""
    if _has(s, PRICE) and _has(s, PRODUCT):
        purpose = "pricing"
    elif _has(s, MENU):
        purpose = "menu"
    elif _has(s, OFFICE):
        purpose = "evidence"
    elif _has(s, START):
        purpose = "explore"
    elif _has(s, TRANSLATE):
        purpose = "translate"
    elif _has(s, LEARN_BUSINESS):
        purpose = "learn"
    elif _has(s, WEATHER):
        if _has(s, OPERATIONS):
            purpose = "weather"
        elif not other and not asked:
            return local("clarify", "weather")
    if not purpose:
        if other or asked:
            return local("redirect", "redirect")
        return local("clarify", "clarify")
    safe = PURPOSES[purpose][ix]
    return ScopeDecision(
        "mixed" if other else "business",
        role,
        purpose,
        safe,
        MESSAGES["mixed"][ix] if other else safe,
        CAPABILITIES[purpose],
    )


@dataclass(frozen=True, slots=True)
class CapabilityGrant:
    """Trusted per-action consent for this exact decision; never construct from model output."""

    decision: ScopeDecision
    capability: str


def postflight(
    decision: ScopeDecision, capability: str, *, authorization: CapabilityGrant | None = None
) -> bool:
    """Recheck immediately before dispatch, never mint consent inside this check.

    Remote operations need a separate exact-action grant after egress notice.
    This guided path does not authorize sending messages, writing memory,
    submitting, transacting or saving (even for an owner). An independent
    server action service must bind any future writes to a reviewed payload.
    """
    if (
        decision.status not in ("business", "mixed")
        or decision.audience not in ("adult_guest", "adult_owner")
        or capability not in CAPABILITIES.get(decision.purpose, frozenset())
        or capability not in decision.allowed
    ):
        return False
    if capability == "calculate":  # only a pure local calculator, no I/O.
        return True
    return (
        isinstance(authorization, CapabilityGrant)
        and authorization.decision is decision
        and authorization.capability == capability
    )
