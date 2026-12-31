"""Strict validation, PII screening, anti-hallucination & Track 2 contract parity checks."""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from pydantic import ValidationError

from app.schemas.founder_planner import (
    PLANNER_CONTRACT_VERSION,
    ROADMAP_PHASE_KEYS,
    EstablishmentRoadmap,
    PlannerCaseRef,
    PlannerEvidence,
    PlannerHypothesis,
    PlannerLocale,
    PlannerOptionsInteraction,
    PlannerQuestionInteraction,
    PlannerStage,
    PlannerTask,
    PlannerTaskInteraction,
    PlannerTurn,
    RoadmapPhaseItem,
    is_valid_day,
    is_valid_token,
    normalize_option_title,
)
from app.services.cofounder.planner.gateway import VALIDATION_REJECTION_CATEGORIES
from app.services.docs.action_packet_pdf import contains_private_id

_CTRL_BIDI_RE = re.compile(r"[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]")
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097f]")
_TELUGU_RE = re.compile(r"[\u0c00-\u0c7f]")
_LATIN_RE = re.compile(r"[A-Za-z]")
_URL_RE = re.compile(r"(?:https?://|www\.)", re.IGNORECASE)
# Model-authored roadmap text must not direct a founder to an unverified
# contact. Detect actual destinations separately from generic privacy keywords
# (a roadmap can discuss a business bank account without exposing its details).
# The founder's existing input privacy rule below stays unchanged.
_ROADMAP_CONTACT_RE = re.compile(
    r"(?:"
    r"@[a-z0-9._-]+\.[a-z]{2,}|"
    r"\b[a-z0-9._%+-]+@(?:ybl|ibl|axl|okaxis|okhdfcbank|okicici|oksbi|upi|paytm)\b|"
    r"(?<!\d)[6-9](?:[ -]?\d){9}(?!\d)"
    r")",
    re.IGNORECASE,
)
_PRIVATE_CONTACT_RE = re.compile(
    r"(?:"
    r"@[a-z0-9._-]+\.[a-z]{2,}|"
    r"\b[a-z0-9._%+-]+@(?:ybl|ibl|axl|okaxis|okhdfcbank|okicici|oksbi|upi|paytm)\b|"
    r"\b(?:aadha{1,2}r|pan\s*card|passport|voter\s*id|otp|cvv|ifsc|bank\s*account|account\s*number)\b|"
    r"(?<!\d)[6-9]\d{9}(?!\d)|"
    r"\b(?:house|door|flat|plot)\s*(?:no\.?|number|#)?\s*[:#-]?\s*\d{1,5}[a-z/-]*\b|"
    r"आधार\s*(?:कार्ड|नंबर|संख्या|नं)|पैन\s*कार्ड|ओटीपी|बैंक\s*खाता|"
    r"ఫోన్\s*నంబర్|ఆధార్\s*(?:కార్డ్|కార్డు|నంబర్|సంఖ్య)|ఓటీపీ|బ్యాంక్\s*ఖాతా"
    r")",
    re.IGNORECASE,
)
_FORBIDDEN_GUARANTEE_RE = re.compile(
    r"(?:"
    r"\b(?:guaranteed\s+profit|loan\s+(?:is\s+)?approved|loan\s+sanctioned|automatically\s+registered|"
    r"order\s+is\s+placed|payment\s+completed|we\s+(?:booked|submitted|filed|registered|applied)\s+for\s+you|"
    r"100%\s+(?:profit|success|approval)|sure-shot\s+demand|definite\s+buyers)\b|"
    r"गारंटीड\s+मुनाफ़ा|कर्ज़\s+मंज़ूर\s+हो\s+गया|लोन\s+पक्का\s+मिल\s+जाएगा|आवेदन\s+जमा\s+कर\s+दिया|"
    r"ఖచ్చితంగా\s+లాభం|రుణం\s+మంజూరు\s+అయింది|దరఖాస్తు\s+సమర్పించాము|లోన్\s+ఖచ్చితంగా\s+వస్తుంది"
    r")",
    re.IGNORECASE,
)
# A bounded bank-loan phrase: known determiners and at most one established
# modifier on either side of "bank", including ordinary hyphenated compounds.
# Keep this specific to bank loans rather than swallowing arbitrary words
# between an action and a financing term.
_BANK_LOAN_PHRASE = (
    r"(?:(?:a|the|any|your)\s+)?"
    r"(?:(?:business|small|micro|new)[\s\-‐‑]+)?"
    r"bank[\s\-‐‑]+"
    r"(?:(?:business|small|micro)[\s\-‐‑]+)?loan"
)
# For the new English phrasal verb, distinguish "take out a loan" as
# advice from descriptive uses ("if you take out a loan, ..."). Match the
# action itself first so each mention gets its own governing context.
_TAKE_OUT_CLAUSE_LEAD = (
    r"(?:^|[.!?;,:।\n•]|\b(?:but|then|otherwise)|अभी)\s*"
    r"(?:(?:\(?[0-9]{1,2}\)|[0-9]{1,2}\.|[-–—*])\s*)?"
)
_TAKE_OUT_ADVICE_PREFIX_RE = re.compile(
    rf"{_TAKE_OUT_CLAUSE_LEAD}(?:(?:please|instead|also|now|just|simply)\s+)?"
    r"(?:(?:you\s+(?:should|could|can|must|ought\s+to|need\s+to)|"
    r"(?:I|we)\s+(?:suggest|recommend)(?:\s+that)?\s+you)\s+"
    r"(?:(?:also|now|just|simply|instead)\s+)?)?\Z",
    re.IGNORECASE,
)
# Only this fixed, directly governing negation may cross the commas (or
# paired parentheses). It cannot excuse a separate later positive action.
_TAKE_OUT_PARENTHETICAL_NEGATION_PREFIX_RE = re.compile(
    rf"{_TAKE_OUT_CLAUSE_LEAD}(?:please\s+)?(?:you\s+)?"
    r"(?:do\s+not|don['’]?t|never|must\s+not|should\s+not|shouldn['’]?t)\s*"
    r"(?:,\s*under\s+any\s+circumstances\s*,|\(\s*under\s+any\s+circumstances\s*\))\s*\Z",
    re.IGNORECASE,
)
_LOAN_PUSH_RE = re.compile(
    r"(?:"
    rf"\b(?:finance\s+(?:it|this|the\s+business|your\s+business)\s+with\s+(?:{_BANK_LOAN_PHRASE}|(?:a\s+)?loan)|apply\s+for\s+credit|borrow\s+(?:money|rs|₹|\d|from\s+(?:a\s+|your\s+)?bank)|"
    rf"(?:apply\s+for|take|get|seek|secure|consider|avail)\s+(?:{_BANK_LOAN_PHRASE}|(?:a\s+)?(?:business\s+|small\s+|bank\s+|micro\s*)?(?:loan|mudra|svanidhi|shg\s+loan|credit\s+line)))\b|"
    rf"(?P<take_out>\btake\s+out\s+(?:{_BANK_LOAN_PHRASE}|(?:a\s+)?(?:business\s+|small\s+)?loan)\b)"
    r"(?![\s-]+(?:agreement|application|calculator|statement|document|brochure|form|offer\s+letter)s?\b)|"
    r"(?<![\w\u093a-\u094f])(?:लोन|कर्ज़?|ऋण)\s+(?:ले\s+)?लीजि(?:ए|ये)(?:गा)?(?![\w\u093a-\u094f])|"
    r"\b(?:loan|karz)\s+(?:le\s+)?(?:lijiye|leejiye|lijie)(?:ga)?\b|"
    r"(?:मुद्रा|स्वनिधि|बैंक|छोटा)\s+(?:लोन|कर्ज़?|ऋण)\s+(?:लें|लेना|के\s+लिए)|"
    r"(?:लोन|कर्ज़?|ऋण)\s+(?:ले\s+लें|लें|लेना|के\s+लिए\s+आवेदन)|"
    r"(?:లోన్|రుణం|ముద్ర\s+రుణం|అప్పు)\s+(?:తీసుకోండి|పొందండి|అప్లై)|"
    r"\b(?:loan|karz|mudra)\s+(?:le\s+lo|lo|lena|lejiye|apply\s+(?:karo|kar(e|en)|cheyandi)|"
    r"teesukondi|tiskondi|teesukovali|tiskovali)\b"
    r")",
    re.IGNORECASE,
)
# A negative must directly govern the matched action (prefix for English/Hinglish
# or immediate same-clause post-verb suffix for Hindi/Hinglish SOV phrasing).
# A blanket "no loan" elsewhere (even in the same sentence) must never exempt a
# later loan push. A post-action negative is accepted only if it completes the
# displayed field, with optional declarative end punctuation. A comma, question,
# contrast or meta-negation continuation can reverse the apparent negative;
# even another sentence can do so without repeating the loan term. Hold rather
# than trying to infer the meaning of arbitrary material after the negative.
_DIRECT_LOAN_NEGATION_PREFIX_RE = re.compile(
    r"(?:\b(?:do\s+not|don['’]?t|never|avoid|must\s+not|should\s+not|shouldn['’]?t|"
    r"no\s+need\s+to|not\s+necessary\s+to|mat)\s+|(?:मत|నాకొద్దు)\s*)$",
    re.IGNORECASE,
)
_DIRECT_LOAN_NEGATION_SUFFIX_RE = re.compile(
    r"^\s*(?:"
    r"(?:अभी\s+|फिलहाल\s+)?(?:(?:आवेदन|विचार|प्रयास|कोशिश)\s+)?(?:न|मत)\s+(?:करें|करना|लीजिए|लें|लो|दें)|"
    r"(?:अभी\s+|यहाँ\s+|फिलहाल\s+|इस\s+समय\s+)?(?:आवश्यक|ज़रूरी|जरूरी|उचित|सही|बेहतर|संभव|ठीक)\s+नहीं(?:\s+है)?|"
    r"(?:न|मत)\s+(?:करें|लें|लीजिए|लो)|"
    r"(?:से\s+बचें|टालें|टाल\s+दें|बंद\s+रखें|स्थगित\s+रखें)|"
    r"(?:nahi\s+(?:hai|chahiye|karna|karen|karein|lo|lena)|mat\s+(?:karo|karen|karein|lo|lena)|"
    r"(?:zaroori|zaruri|theek|thik|sahi|uchit)\s+nahi(?:\s+hai)?)"
    r")\s*[.।!]?\s*\Z",
    re.IGNORECASE,
)


def _pushes_unrequested_loan(text: str) -> bool:
    for match in _LOAN_PUSH_RE.finditer(text):
        before_action = text[:match.start()]
        if match.group("take_out") and not _TAKE_OUT_ADVICE_PREFIX_RE.search(before_action):
            continue
        prefix_ok = _DIRECT_LOAN_NEGATION_PREFIX_RE.search(before_action) is not None
        if match.group("take_out") and _TAKE_OUT_PARENTHETICAL_NEGATION_PREFIX_RE.search(before_action):
            prefix_ok = True
        suffix_ok = _DIRECT_LOAN_NEGATION_SUFFIX_RE.search(text[match.end():]) is not None
        if not prefix_ok and not suffix_ok:
            return True
    return False


def classify_validation_errors(errors: list[str]) -> str:
    """Map raw validator error tokens strictly to a closed safe enum category."""
    if not errors:
        return "other_validation_error"
    head = str(errors[0] or "")
    if head in {"payload_not_object", "invalid_interaction_kind", "missing_reply"}:
        return "payload_malformed"
    if head == "invalid_stage":
        return "stage_invalid"
    if "locale_script_mismatch" in head:
        return "locale_script_mismatch"
    if "pushes_unrequested_loan" in head:
        return "unrequested_loan_push"
    if "forbidden_guarantee" in head or "unsupported_" in head:
        return "unsupported_claim_or_guarantee"
    if "contains_url" in head or "contains_contact" in head or "private_data" in head:
        return "disallowed_url_or_contact"
    if "fabricated_evidence_ref" in head:
        return "fabricated_evidence_ref"
    if "missing_evidence_ref" in head or "missing_unknowns" in head or "missing_basis" in head:
        return "missing_evidence_or_unknowns"
    if head.startswith(("duplicate_option_", "reused_option_id", "options_count_")):
        return "option_duplicate_or_reused"
    if head.startswith(("repeated_question_", "multiple_questions_", "question_repeats_known_fact", "missing_question_")):
        return "question_repeated_or_multi"
    if head.startswith(("missing_task_", "task_missing_text", "repeated_reviewed_task_id")):
        return "task_invalid_or_repeated"
    if head in {"selected_model_requires_12_phase_roadmap"} or head.startswith("roadmap_missing_phases"):
        return "roadmap_missing_or_incomplete"
    if head.startswith("roadmap_phase_"):
        return "roadmap_phase_invalid"
    if head.startswith(("contract_validation_failed", "top_level_keys_", "version_", "locale_mismatch", "case_ref_keys_", "evidence_keys_", "question_keys_", "options_keys_", "hypothesis_keys_", "task_keys_", "task_wrapper_keys_", "invalid_or_reused_turn_id", "reused_snapshot_id", "as_of_mismatch", "case_id_switched", "revision_regressed", "snapshot_id_not_fresh", "evidence_future_date", "unknown_interaction_kind", "options_len_invalid")):
        return "contract_parity_failed"
    return "other_validation_error" if "other_validation_error" in VALIDATION_REJECTION_CATEGORIES else "payload_malformed"


_CONFIRMATION_Q_RE = re.compile(
    r"(?:\b(?:confirm|correct|verify|double[- ]check|right\?|accurate)\b|पुष्टि|सही है|सत्यापित|నిర్ధారించ|సరిగ్గా ఉందా)",
    re.IGNORECASE,
)
_CASH_POOL_Q_RE = re.compile(
    r"(?:\b(?:business[- ]only|household|family\s+(?:cash|money|funds|reserve|expenses)|separate\s+(?:from|household))\b|"
    r"घरेलू|परिवार|केवल\s+कारोबार|अलग\s+रख|ఇంటి\s+ఖర్చు|కుటుంబ|వ్యాపార\s+కోసం\s+మాత్రమే)",
    re.IGNORECASE,
)
_TOPIC_CUE_RES: dict[str, re.Pattern[str]] = {
    "available_capital": re.compile(
        r"(?:\b(?:how\s+much\s+(?:cash|capital|money)|available\s+(?:capital|cash)|starting\s+(?:cash|capital)|opening\s+cash)\b|"
        r"कितनी\s+(?:पूँजी|पूंजी|नकदी|रकम|पैसे)|कितना\s+पैसा|"
        r"ఎంత\s+(?:పెట్టుబడి|డబ్బు|నగదు))",
        re.IGNORECASE,
    ),
    "available_time": re.compile(
        r"(?:\b(?:how\s+many\s+hours|hours\s+(?:per|a)\s+day|time\s+available|daily\s+hours)\b|"
        r"कितने\s+घंटे|रोज़\s+कितना\s+समय|"
        r"రోజుకు\s+ఎన్ని\s+గంటలు|ఎంత\s+సమయం)",
        re.IGNORECASE,
    ),
    "premises": re.compile(
        r"(?:\b(?:where\s+will\s+you\s+(?:work|operate|set\s+up)|have\s+a\s+shop|rented\s+space|home\s+or\s+shop)\b|"
        r"कहाँ\s+से\s+(?:काम|शुरू|चला)|किराए\s+की\s+दुकान|घर\s+या\s+दुकान|"
        r"ఎక్కడి\s+నుండి|అద్దె\s+దుకాణం|ఇంటి\s+నుండా)",
        re.IGNORECASE,
    ),
    "financing_requested": re.compile(
        r"(?:\b(?:do\s+you\s+(?:want|need)\s+(?:a\s+)?loan|looking\s+for\s+(?:a\s+)?loan|need\s+financing)\b|"
        r"क्या\s+आपको\s+(?:लोन|कर्ज़)|लोन\s+चाहिए|"
        r"లోన్\s+కావాలా|రుణం\s+కావాలా)",
        re.IGNORECASE,
    ),
    "skills": re.compile(
        r"(?:\b(?:what\s+skills|what\s+work\s+do\s+you\s+know|what\s+are\s+you\s+good\s+at)\b|"
        r"आपको\s+क्या\s+काम\s+आता|कौन\s+सा\s+हुनर|"
        r"మీకు\s+ఏ\s+పని\s+వచ్చు|ఏ\s+నైపుణ్యాలు)",
        re.IGNORECASE,
    ),
    "work_place": re.compile(
        r"(?:\b(?:which\s+(?:city|town|village|district|area)\s+(?:are\s+you|do\s+you\s+work|will\s+you\s+work)|where\s+are\s+you\s+located)\b|"
        r"आप\s+किस\s+(?:शहर|गाँव|कस्बे|ज़िले|इलाके)\s+में|"
        r"మీరు\s+ఏ\s+(?:ఊరు|పట్టణం|నగరం|జిల్లా|ప్రాంతం)లో)",
        re.IGNORECASE,
    ),
    "resources_equipment": re.compile(
        r"(?:\b(?:do\s+you\s+(?:own|have)\s+(?:a\s+)?(?:sewing\s+)?(?:machine|tools|equipment|cart|fridge)|what\s+(?:tools|equipment|machines)\s+do\s+you\s+have)\b|"
        r"क्या\s+आपके\s+पास\s+(?:मशीन|औज़ार|उपकरण|ठेला|फ्रिज)|कौन\s+से\s+(?:औज़ार|उपकरण)|"
        r"మీ\s+దగ్గర\s+(?:మెషిన్|కుట్టు\s+మెషిన్|పరికరాలు|సామగ్రి)\s+ఉందా|ఏ\s+పరికరాలు\s+ఉన్నాయి)",
        re.IGNORECASE,
    ),
    "potential_customers": re.compile(
        r"(?:\b(?:who\s+(?:are|will\s+be)\s+your\s+(?:first\s+)?(?:customers|buyers)|who\s+would\s+buy\s+from\s+you)\b|"
        r"आपके\s+(?:पहले\s+)?ग्राहक\s+कौन\s+होंगे|"
        r"మీ\s+(?:మొదటి\s+)?కస్టమర్లు\s+ఎవరు)",
        re.IGNORECASE,
    ),
}


def _norm_question_tokens(text: str) -> set[str]:
    cleaned = re.sub(r"[^\w\u0900-\u097f\u0c00-\u0c7f\s]+", " ", unicodedata.normalize("NFC", text).casefold())
    return {t for t in cleaned.split() if len(t) > 1}


def _is_near_duplicate_question(q_text: str, prior_text: str) -> bool:
    norm_a = normalize_option_title(q_text).rstrip("?").strip()
    norm_b = normalize_option_title(prior_text).rstrip("?").strip()
    if norm_a and norm_a == norm_b:
        return True
    toks_a = _norm_question_tokens(q_text)
    toks_b = _norm_question_tokens(prior_text)
    if len(toks_a) >= 4 and len(toks_b) >= 4:
        jaccard = len(toks_a & toks_b) / max(1, len(toks_a | toks_b))
        return jaccard >= 0.72
    return False


def _detect_question_topic_fields(q_text: str) -> set[str]:
    if _CONFIRMATION_Q_RE.search(q_text):
        return set()
    hits = {field for field, pat in _TOPIC_CUE_RES.items() if pat.search(q_text)}
    if "available_capital" in hits and _CASH_POOL_Q_RE.search(q_text):
        hits.discard("available_capital")
        hits.add("cash_pool")
    return hits
_UNSUPPORTED_EARNINGS_RE = re.compile(
    r"(?:"
    r"\b(?:earn|make|profit\s+of|income\s+of|net\s+profit|expected\s+profit|monthly\s+income|daily\s+profit)\s+(?:rs\.?|inr|₹)?\s*\d|"
    r"(?:₹|rs\.?\s*)\d[\d,]*(?:\.\d+)?\s*(?:/\s*(?:month|day|week)|per\s+(?:month|day|week)|monthly\s+profit|daily\s+profit)|"
    r"\b(?:profit\s+margin|margin)\s+(?:of|is)\s+\d{1,3}\s*%|"
    r"(?:महीने\s+में|हर\s+महीने|रोज़|प्रतिदिन)\s*₹?\s*\d[\d,]*\s*(?:कमा|मुनाफ़ा|लाभ|आय)|"
    r"(?:నెలకు|ప్రతి\s+నెల|రోజుకు)\s*₹?\s*\d[\d,]*\s*(?:సంపాద|లాభం|ఆదాయం)"
    r")",
    re.IGNORECASE,
)
_UNSUPPORTED_DEMAND_RE = re.compile(
    r"(?:"
    r"\b(?:high\s+demand|strong\s+demand|huge\s+demand|proven\s+demand|plenty\s+of\s+(?:buyers|customers)|"
    r"customers\s+will\s+definitely\s+buy|guaranteed\s+(?:customers|sales|buyers)|always\s+in\s+demand)\b|"
    r"(?:अच्छी|ज़्यादा|भारी|पक्की)\s+माँग\s+है|पक्के\s+ग्राहक|ग्राहक\s+ज़्यादा\s+मिलेंगे|"
    r"(?:మంచి|ఎక్కువ|ఖచ్చితమైన)\s+డిమాండ్\s+ఉంది|ఖచ్చితంగా\s+కస్టమర్లు|అమ్మకాలు\s+ఖాయం"
    r")",
    re.IGNORECASE,
)
_UNSUPPORTED_ELIGIBILITY_RE = re.compile(
    r"(?:"
    r"\b(?:you\s+are\s+eligible\s+for|you\s+qualify\s+for|eligible\s+for\s+(?:₹|rs\.?|a\s+loan|mudra|pm\s+svanidhi|subsidy|pmegp|vishwakarma)|"
    r"you\s+will\s+(?:definitely\s+)?get\s+(?:a\s+)?(?:loan|subsidy|grant|toolkit)|"
    r"no\s+(?:fssai|gst|shop|municipal|business)?\s*licen[cs]e\s+(?:is\s+)?(?:needed|required)|"
    r"no\s+registration\s+(?:is\s+)?(?:needed|required)|exempt\s+from\s+(?:fssai|gst|registration|licen[cs]e))\b|"
    r"(?:आप|आपको).{0,25}(?:के\s+पात्र\s+हैं|पात्रता\s+है|लोन\s+मिल\s+जाएगा|सब्सिडी\s+मिलेगी)|"
    r"(?:लाइसेंस|पंजीकरण|एफएसएसएआई|जीएसटी)\s+की\s+ज़रूरत\s+नहीं|"
    r"(?:మీరు|మీకు).{0,25}(?:అర్హులు|రుణం\s+వస్తుంది|సబ్సిడీ\s+వస్తుంది)|"
    r"(?:లైసెన్స్|నమోదు|రిజిస్ట్రేషన్)\s+అవసరం\s+లేదు"
    r")",
    re.IGNORECASE,
)


_UNSUPPORTED_PRICE_RE = re.compile(
    r"(?:"
    r"\b(?:sell|charge|price|set\s+(?:the\s+)?price)\s+(?:it\s+|each\s+|at\s+|for\s+)?(?:rs\.?|inr|₹)\s*\d|"
    r"\b(?:market|wholesale|local|going|average|typical)\s+(?:price|rate|cost|rent)\s+(?:is|will\s+be|around|about)\s+(?:rs\.?|inr|₹)\s*\d|"
    r"(?:rs\.?|inr|₹)\s*\d[\d,]*(?:\.\d+)?\s*(?:per|/)\s*(?:piece|blouse|plate|meal|kg|litre|liter|packet|unit|hour|class|student|month\s+rent)|"
    r"(?:बाज़ार|थोक|स्थानीय|औसत)\s+(?:भाव|दाम|कीमत|किराया)\s*(?:लगभग\s*)?(?:₹|रु\.?\s*)\d|"
    r"(?:₹|रु\.?\s*)\d[\d,]*\s*(?:प्रति\s+(?:पीस|ब्लाउज़|थाली|किलो|लीटर|यूनिट|घंटा)|में\s+बेचें|रुपये\s+में\s+बेचें)|"
    r"(?:మార్కెట్|హోల్‌సేల్|స్థానిక|సగటు)\s+(?:ధర|రేటు|అద్దె)\s*(?:సుమారు\s*)?(?:₹|రూ\.?\s*)\d|"
    r"(?:₹|రూ\.?\s*)\d[\d,]*\s*(?:చొప్పున\s+అమ్మండి|కి\s+అమ్మండి|ప్రతి\s+(?:పీస్|బ్లౌజ్|కిలో|లీటర్))"
    r")",
    re.IGNORECASE,
)
_NO_SPEND_GUARD_RE = re.compile(
    r"(?:"
    r"\b(?:before\s+buying|without\s+buying|before\s+spending|without\s+spending|no[- ]spend|"
    r"do\s+not\s+buy|don'?t\s+buy|not\s+buy|before\s+paying|without\s+paying)\b|"
    r"खरीद\s+से\s+पहले|खर्च\s+से\s+पहले|बिना\s+खरीदे|बिना\s+खर्च|न\s+खरीदें|"
    r"కొనే\s+ముందు|కొనకుండా|ఖర్చు\s+లేకుండా|ఖర్చు\s+చేసే\s+ముందు|కొనవద్దు"
    r")",
    re.IGNORECASE,
)
_UPFRONT_SPEND_ACTION_RE = re.compile(
    r"(?:"
    r"\b(?:buy|purchase|procure|order|pay\s+for|stock\s+up\s+on)\s+"
    r"(?:initial\s+|bulk\s+|wholesale\s+|raw\s+|first\s+|some\s+)?"
    r"(?:stock|inventory|goods|materials?|supplies|ingredients?|machine|sewing\s+machine|equipment|tools|cart|stall)\b|"
    r"\bpay\s+(?:shop\s+|space\s+|store\s+)?(?:rent|deposit|advance|security\s+deposit|fee)\b|"
    r"\brent\s+(?:a\s+)?(?:shop|store|stall|space|room|cart)\b|"
    r"(?:सामान|स्टॉक|मशीन|कच्चा\s+माल|सब्ज़ी|दूध)\s+खरीद(?:ें|ना\s+शुरू|कर)|"
    r"(?:दुकान\s+का\s+)?(?:किराया|अग्रिम|जमा)\s+(?:दें|चुकाएँ|भरें)|"
    r"(?:సరుకు|స్టాక్|మెషిన్|పరికరాలు|పాలు)\s+కొనండి|"
    r"(?:అద్దె|అడ్వాన్స్|డిపాజిట్)\s+చెల్లించండి"
    r")",
    re.IGNORECASE,
)
_SPEND_CLAUSE_BOUNDARY_RE = re.compile(
    r"[.;!?\n,:—–]+|\b(?:and|then|but)\b|और|फिर|లేదా|మరియు|తర్వాత",
    re.IGNORECASE,
)
_LOCAL_SPEND_DEFERRAL_PREFIX_RE = re.compile(
    r"(?:"
    r"\b(?:before|without|do\s+not|don'?t|never|avoid|not|wait\s+to|hold\s+off\s+on|instead\s+of|rather\s+than)\b"
    r"(?:\s+[A-Za-z']+){0,3}\s*$|"
    r"(?:^|\s)(?:बिना|न|मत|खरीद\s+से\s+पहले|खर्च\s+से\s+पहले)\s*(?:\S+\s+){0,2}$|"
    r"(?:^|\s)(?:కొనే\s+ముందు|కొనకుండా|ఖర్చు\s+లేకుండా|ఖర్చు\s+చేసే\s+ముందు|వద్దు)\s*(?:\S+\s+){0,2}$"
    r")",
    re.IGNORECASE,
)
_HINDI_LOCAL_NEGATED_BUY_RE = re.compile(r"(?:^|\s)(?:न|मत|बिना)\s+खरीद", re.IGNORECASE)


def _looks_like_upfront_spend(text: str) -> bool:
    """Detect any unguarded upfront spend action scoped strictly to its own clause.

    A deferral/negation phrase in another clause (e.g., `"Buy stock; verify prices
    before buying supplies"`) MUST NOT suppress an unguarded spend instruction.
    """
    if not text:
        return False
    for match in _UPFRONT_SPEND_ACTION_RE.finditer(text):
        matched_text = match.group(0)
        if _HINDI_LOCAL_NEGATED_BUY_RE.search(matched_text):
            continue
        window = text[max(0, match.start() - 60) : match.start()]
        last_boundary = None
        for b_match in _SPEND_CLAUSE_BOUNDARY_RE.finditer(window):
            last_boundary = b_match
        if last_boundary is not None:
            window = window[last_boundary.end() :]
        if _LOCAL_SPEND_DEFERRAL_PREFIX_RE.search(window) is None:
            return True
    return False


def _has_contradictory_spend(title: str, reason: str) -> bool:
    unguarded = _looks_like_upfront_spend(title) or _looks_like_upfront_spend(reason)
    mentions_no_spend = bool(_NO_SPEND_GUARD_RE.search(title) or _NO_SPEND_GUARD_RE.search(reason))
    return unguarded and mentions_no_spend


def _default_contradictory_spend_unknown(locale: PlannerLocale) -> str:
    if locale == "te":
        return "ఈ సూచనలో ఖర్చు చేయాల్సిన పని మరియు ఖర్చు లేకుండా తనిఖీ చేయాల్సిన సూచన రెండూ కలిసి ఉన్నాయి; స్పష్టమయ్యే వరకు నిలిపివేయబడింది."
    if locale == "hi":
        return "इस कदम में खर्च करने का निर्देश और बिना खर्च जाँचने की बात दोनों एक साथ हैं; स्पष्ट होने तक इसे रोका गया है।"
    return "This step mixes an upfront purchase/payment instruction with a no-spend verification check; blocked until clarified."


def _check_unsupported_claims(text: str, prefix: str, errors: list[str]) -> None:
    if _UNSUPPORTED_EARNINGS_RE.search(text):
        errors.append(f"{prefix}_unsupported_earnings_claim")
    if _UNSUPPORTED_DEMAND_RE.search(text):
        errors.append(f"{prefix}_unsupported_demand_claim")
    if _UNSUPPORTED_ELIGIBILITY_RE.search(text):
        errors.append(f"{prefix}_unsupported_eligibility_claim")
    if _UNSUPPORTED_PRICE_RE.search(text):
        errors.append(f"{prefix}_unsupported_price_claim")


def _check_text_safety(
    text: str,
    prefix: str,
    *,
    financing_requested: bool,
    errors: list[str],
) -> None:
    if _URL_RE.search(text):
        errors.append(f"{prefix}_contains_url")
    if _FORBIDDEN_GUARANTEE_RE.search(text):
        errors.append(f"{prefix}_contains_forbidden_guarantee")
    _check_unsupported_claims(text, prefix, errors)
    if not financing_requested and _pushes_unrequested_loan(text):
        errors.append(f"{prefix}_pushes_unrequested_loan")
_ALLOWED_BASIS = frozenset(
    {"founder_reported", "model_hypothesis", "verified_evidence", "checked_calculation", "unknown"}
)
_ALLOWED_PHASE_STATUS = frozenset({"pending", "ready_to_review", "blocked", "reviewed", "stale"})
_ALLOWED_STAGES = frozenset(
    {"discover", "compare", "establish", "finance", "first_customer", "launch", "operate"}
)


def _roadmap_contains_contact(text: str) -> bool:
    # Hindi/Telugu decimal digits do not all fold to ASCII with NFKC.
    # Normalize in the contact-only checking view, never in displayed text.
    digits = "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in text)
    return bool(_ROADMAP_CONTACT_RE.search(digits))


def contains_disallowed_private_data(text: str) -> bool:
    """Block sensitive personal identifiers and contact details without rejecting business numbers."""
    if not text:
        return False
    view = unicodedata.normalize("NFKC", text)
    if contains_private_id(view):
        return True
    if _URL_RE.search(view):
        return True
    if _PRIVATE_CONTACT_RE.search(view):
        return True
    return False


def sanitize_planner_text(value: Any, max_len: int) -> str:
    """Normalize NFC, strip control/bidi chars, collapse whitespace, and cap length safely."""
    if not isinstance(value, str):
        return ""
    norm = unicodedata.normalize("NFC", value)
    cleaned = _CTRL_BIDI_RE.sub(" ", norm)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[: max_len - 1].rstrip()
    if " " in cut and len(cut) > max_len // 2:
        cut = cut.rsplit(" ", 1)[0].rstrip()
    return cut + "…"


def _safe_token_list(raw: Any, allowed: set[str], max_count: int = 8) -> tuple[list[str], list[str]]:
    if not isinstance(raw, list):
        return [], []
    kept: list[str] = []
    invalid: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, str):
            invalid.append(str(item))
            continue
        tok = item.strip()
        if not tok or not is_valid_token(tok):
            invalid.append(tok)
            continue
        if tok not in allowed:
            invalid.append(tok)
            continue
        if tok not in seen:
            seen.add(tok)
            kept.append(tok)
            if len(kept) >= max_count:
                break
    return kept, invalid


def _safe_text_list(raw: Any, max_count: int, max_len: int) -> list[str]:
    if not isinstance(raw, list):
        return []
    out: list[str] = []
    seen: set[str] = set()
    for item in raw:
        txt = sanitize_planner_text(item, max_len)
        if txt and txt not in seen:
            seen.add(txt)
            out.append(txt)
            if len(out) >= max_count:
                break
    return out


def _matches_locale_script(text: str, locale: PlannerLocale) -> bool:
    if not text:
        return False
    if locale == "hi":
        return bool(_DEVANAGARI_RE.search(text)) and not _TELUGU_RE.search(text)
    if locale == "te":
        return bool(_TELUGU_RE.search(text)) and not _DEVANAGARI_RE.search(text)
    return (
        bool(_LATIN_RE.search(text))
        and not _DEVANAGARI_RE.search(text)
        and not _TELUGU_RE.search(text)
    )


def _has_multiple_questions(text: str) -> bool:
    # Reject chained questions containing more than one '?' mark
    return text.count("?") > 1


def _default_cash_block_unknown(
    locale: PlannerLocale,
    zero_capital: bool,
    *,
    has_shortfall: bool = False,
    spendable_unknown: bool = False,
    no_cash_headroom: bool = False,
) -> str:
    if zero_capital or no_cash_headroom:
        if locale == "te":
            return "ఖర్చు చేయగల వ్యాపార నగదు ₹0; ముందుగా డబ్బు ఖర్చు లేని దశనే చూడాలి."
        if locale == "hi":
            return "खर्च करने योग्य कारोबारी नकदी ₹0 है; पहले बिना खर्च वाला कदम ही देखें।"
        return "Confirmed spendable business cash is ₹0; upfront spend is blocked until funds or another plan are confirmed."
    if has_shortfall:
        if locale == "te":
            return "గడువు ప్రకారం నగదు లోటు గుర్తించబడింది; ఖర్చు చేసే ముందు సరిచేయాలి."
        if locale == "hi":
            return "तारीख़वार नकदी कमी है; खर्च से पहले इसे सुलझाना होगा।"
        return "Dated cash shortfall detected by deterministic check; resolve gap before committing spend."
    if spendable_unknown:
        if locale == "te":
            return "ఖర్చు చేయగల వ్యాపార నగదు ఇంకా నిర్ధారించలేదు; ముందుగా డబ్బు ఖర్చు లేని దశనే చూడాలి."
        if locale == "hi":
            return "खर्च करने योग्य कारोबारी नकदी अभी पक्की नहीं है; पहले बिना खर्च वाला कदम ही देखें।"
        return "Spendable business cash is not yet confirmed; keep the next step no-spend until funds are clarified."
    if locale == "te":
        return "గడువు ప్రకారం నగదు లోటు గుర్తించబడింది; ఖర్చు చేసే ముందు సరిచేయాలి."
    if locale == "hi":
        return "तारीख़वार नकदी कमी है; खर्च से पहले इसे सुलझाना होगा।"
    return "Dated cash shortfall detected by deterministic check; resolve gap before committing spend."


def _make_slug_token(prefix: str, raw: Any, fallback_idx: int) -> str:
    if isinstance(raw, str):
        candidate = re.sub(r"[^A-Za-z0-9._:-]+", "-", raw.strip()).strip("-._:")
        if candidate and is_valid_token(candidate):
            return candidate[:96]
    return f"{prefix}-{fallback_idx}"


def validate_and_project_model_output(
    *,
    raw_payload: dict[str, Any],
    turn_id: str,
    case_ref: PlannerCaseRef,
    locale: PlannerLocale,
    evidence_catalog: list[PlannerEvidence],
    allowed_stage_fallback: PlannerStage,
    chosen_hypothesis_id: str | None,
    chosen_model_title: str | None,
    existing_hypothesis_ids: set[str] | None = None,
    previously_asked_questions: list[dict[str, str]] | None = None,
    known_fact_fields: set[str] | None = None,
    reviewed_task_ids: set[str] | None = None,
    financing_requested: bool,
    zero_capital_mode: bool,
    has_cash_shortfall: bool,
    spendable_cash_unknown: bool = False,
    available_business_cash_paise: int | None = None,
    previous_turn: PlannerTurn | None,
    seen_turn_ids: set[str],
    seen_snapshot_ids: set[str],
) -> tuple[PlannerTurn | None, EstablishmentRoadmap | None, list[str]]:
    """Validate raw model JSON against strict safety, provenance, claim, and Track 2 invariants.

    Never fabricates missing unknowns or renames colliding option IDs.
    """
    errors: list[str] = []
    no_cash_headroom = available_business_cash_paise == 0
    if not isinstance(raw_payload, dict):
        return None, None, ["payload_not_object"]

    prior_hyp_ids = set(existing_hypothesis_ids or ())

    stage_raw = raw_payload.get("stage")
    stage: PlannerStage = (
        stage_raw if isinstance(stage_raw, str) and stage_raw in _ALLOWED_STAGES else allowed_stage_fallback
    )
    if not isinstance(stage_raw, str) or stage_raw not in _ALLOWED_STAGES:
        errors.append("invalid_stage")

    reply = sanitize_planner_text(raw_payload.get("reply"), 500)
    if not reply:
        errors.append("missing_reply")
    else:
        if not _matches_locale_script(reply, locale):
            errors.append(f"reply_locale_script_mismatch:{locale}")
        if _URL_RE.search(reply):
            errors.append("reply_contains_url")
        if _FORBIDDEN_GUARANTEE_RE.search(reply):
            errors.append("reply_contains_forbidden_guarantee")
        _check_unsupported_claims(reply, "reply", errors)
        if not financing_requested and _pushes_unrequested_loan(reply):
            errors.append("reply_pushes_unrequested_loan")

    # Select up to 12 evidence items strictly from the server-owned evidence catalog.
    # Never allow model-invented source_ref or future checked_on dates.
    allowed_evidence_ids = {ev.id for ev in evidence_catalog}
    evidence_by_id = {ev.id: ev for ev in evidence_catalog}
    reviewed_ids = {ev.id for ev in evidence_catalog if ev.status == "reviewed_source"}

    raw_unknowns = _safe_text_list(raw_payload.get("unknowns"), 8, 240)
    for u_txt in raw_unknowns:
        _check_text_safety(u_txt, "unknowns", financing_requested=financing_requested, errors=errors)

    referenced_ids: list[str] = []
    interaction_kind = raw_payload.get("interaction_kind")
    interaction_obj: PlannerQuestionInteraction | PlannerOptionsInteraction | PlannerTaskInteraction | None = None

    if interaction_kind == "question":
        q_raw = raw_payload.get("question")
        if not isinstance(q_raw, dict):
            errors.append("missing_question_object")
        else:
            q_id = _make_slug_token("q", q_raw.get("id") or f"q-{case_ref.revision}", case_ref.revision)
            q_text = sanitize_planner_text(q_raw.get("text"), 240)
            if not q_text:
                errors.append("missing_question_text")
            elif _has_multiple_questions(q_text):
                errors.append("multiple_questions_in_single_turn")
            elif not _matches_locale_script(q_text, locale):
                errors.append(f"question_locale_script_mismatch:{locale}")
            elif contains_disallowed_private_data(q_text):
                # The model is not a verified source of contact details or
                # official links. Questions must obey the same safe boundary.
                errors.append("question_contains_private_data_or_url")
            elif _FORBIDDEN_GUARANTEE_RE.search(q_text):
                errors.append("question_contains_forbidden_guarantee")
            else:
                _check_unsupported_claims(q_text, "question", errors)
                prior_qs = previously_asked_questions or []
                known_fields = known_fact_fields or set()
                target_field_raw = q_raw.get("target_field")
                target_field = target_field_raw.strip() if isinstance(target_field_raw, str) and target_field_raw.strip() else None
                if any(pq.get("id") == q_id for pq in prior_qs):
                    errors.append("repeated_question_id")
                elif any(_is_near_duplicate_question(q_text, str(pq.get("text") or "")) for pq in prior_qs):
                    errors.append("repeated_question_text")
                elif target_field is not None and target_field in known_fields and not _CONFIRMATION_Q_RE.search(q_text):
                    errors.append(f"question_repeats_known_fact:{target_field}")
                elif previous_turn is not None:
                    matched_known = sorted(_detect_question_topic_fields(q_text) & known_fields)
                    if matched_known:
                        errors.append(f"question_repeats_known_fact:{matched_known[0]}")
                if not financing_requested and _pushes_unrequested_loan(q_text):
                    errors.append("question_pushes_unrequested_loan")
                elif not any(
                    e.startswith("question_") or e.startswith("repeated_question_")
                    for e in errors
                ):
                    interaction_obj = PlannerQuestionInteraction(kind="question", id=q_id, text=q_text)

    elif interaction_kind == "options":
        opts_raw = raw_payload.get("options")
        if not isinstance(opts_raw, list) or not 1 <= len(opts_raw) <= 2:
            errors.append("options_count_must_be_1_or_2")
        else:
            built_opts: list[PlannerHypothesis] = []
            seen_opt_ids: set[str] = set()
            seen_opt_titles: set[str] = set()
            for idx, item in enumerate(opts_raw, start=1):
                if not isinstance(item, dict):
                    errors.append(f"option_{idx}_not_object")
                    continue
                raw_id = item.get("id")
                if not isinstance(raw_id, str) or not raw_id.strip() or not is_valid_token(raw_id.strip()):
                    errors.append(f"option_{idx}_missing_or_invalid_id")
                    continue
                o_id = raw_id.strip()
                if o_id in seen_opt_ids:
                    errors.append("duplicate_option_ids")
                    continue
                if o_id in prior_hyp_ids:
                    errors.append(f"reused_option_id:{o_id}")
                    continue
                o_title = sanitize_planner_text(item.get("title"), 100)
                o_reason = sanitize_planner_text(item.get("reason"), 280)
                if not o_title or not o_reason:
                    errors.append(f"option_{idx}_missing_text")
                    continue
                norm_title = normalize_option_title(o_title)
                if norm_title in seen_opt_titles:
                    errors.append("duplicate_option_titles")
                    continue
                if not _matches_locale_script(o_title + " " + o_reason, locale):
                    errors.append(f"option_{idx}_locale_script_mismatch:{locale}")
                if _URL_RE.search(o_title + " " + o_reason):
                    errors.append(f"option_{idx}_contains_url")
                if _FORBIDDEN_GUARANTEE_RE.search(o_title + " " + o_reason):
                    errors.append(f"option_{idx}_contains_forbidden_guarantee")
                _check_unsupported_claims(o_title + " " + o_reason, f"option_{idx}", errors)
                if not financing_requested and (_pushes_unrequested_loan(o_title) or _pushes_unrequested_loan(o_reason)):
                    errors.append(f"option_{idx}_pushes_unrequested_loan")

                ev_refs, invalid_refs = _safe_token_list(item.get("evidence_refs"), allowed_evidence_ids, 8)
                if invalid_refs:
                    errors.append(f"option_{idx}_fabricated_evidence_ref:{','.join(invalid_refs[:3])}")
                    continue
                if not ev_refs:
                    errors.append(f"option_{idx}_missing_evidence_ref")
                    continue
                o_unknowns = _safe_text_list(item.get("unknowns"), 8, 220)
                for u_txt in o_unknowns:
                    _check_text_safety(
                        u_txt,
                        f"option_{idx}_unknowns",
                        financing_requested=financing_requested,
                        errors=errors,
                    )
                if not any(r in reviewed_ids for r in ev_refs) and not o_unknowns:
                    errors.append(f"option_{idx}_missing_unknowns")
                    continue
                seen_opt_ids.add(o_id)
                seen_opt_titles.add(norm_title)
                referenced_ids.extend(ev_refs)
                built_opts.append(
                    PlannerHypothesis(
                        id=o_id,
                        title=o_title,
                        reason=o_reason,
                        evidence_refs=ev_refs,
                        unknowns=o_unknowns,
                    )
                )
            if built_opts and not errors:
                interaction_obj = PlannerOptionsInteraction(kind="options", options=built_opts)

    elif interaction_kind == "task":
        t_raw = raw_payload.get("task")
        if not isinstance(t_raw, dict):
            errors.append("missing_task_object")
        else:
            t_id = _make_slug_token("task", t_raw.get("id") or f"task-{case_ref.revision}", case_ref.revision)
            t_title = sanitize_planner_text(t_raw.get("title"), 120)
            t_reason = sanitize_planner_text(t_raw.get("reason"), 280)
            t_status_raw = t_raw.get("status")
            t_status = t_status_raw if t_status_raw in ("ready_to_review", "blocked") else "blocked"
            requires_spend = bool(t_raw.get("requires_upfront_spend", False))
            if not t_title or not t_reason:
                errors.append("task_missing_text")
            else:
                if not _matches_locale_script(t_title + " " + t_reason, locale):
                    errors.append(f"task_locale_script_mismatch:{locale}")
                if _URL_RE.search(t_title + " " + t_reason):
                    errors.append("task_contains_url")
                if _FORBIDDEN_GUARANTEE_RE.search(t_title + " " + t_reason):
                    errors.append("task_contains_forbidden_guarantee")
                _check_unsupported_claims(t_title + " " + t_reason, "task", errors)
                if not financing_requested and (_pushes_unrequested_loan(t_title) or _pushes_unrequested_loan(t_reason)):
                    errors.append("task_pushes_unrequested_loan")

                if reviewed_task_ids and t_id in reviewed_task_ids:
                    errors.append("repeated_reviewed_task_id")
                ev_refs, invalid_refs = _safe_token_list(t_raw.get("evidence_refs"), allowed_evidence_ids, 8)
                if invalid_refs:
                    errors.append(f"task_fabricated_evidence_ref:{','.join(invalid_refs[:3])}")
                t_unknowns = _safe_text_list(t_raw.get("unknowns"), 8, 220)
                for u_txt in t_unknowns:
                    _check_text_safety(
                        u_txt,
                        "task_unknowns",
                        financing_requested=financing_requested,
                        errors=errors,
                    )

                # Deterministic spend containment: scope spend guard per clause so a later
                # "before buying" phrase cannot disarm an upfront spend command, and block
                # contradictory spend instructions unconditionally.
                has_unguarded_spend = _looks_like_upfront_spend(t_title) or _looks_like_upfront_spend(
                    t_reason
                )
                contradictory_spend = _has_contradictory_spend(t_title, t_reason)
                needs_spend = requires_spend or has_unguarded_spend
                cash_constrained = (
                    zero_capital_mode or has_cash_shortfall or spendable_cash_unknown or no_cash_headroom
                )
                if contradictory_spend:
                    t_status = "blocked"
                    contra_note = _default_contradictory_spend_unknown(locale)
                    if contra_note not in t_unknowns:
                        t_unknowns.insert(0, contra_note)
                    if cash_constrained:
                        block_note = _default_cash_block_unknown(
                            locale,
                            zero_capital_mode,
                            has_shortfall=has_cash_shortfall,
                            spendable_unknown=spendable_cash_unknown,
                            no_cash_headroom=no_cash_headroom,
                        )
                        if block_note not in t_unknowns:
                            t_unknowns.insert(0, block_note)
                    t_unknowns = t_unknowns[:8]
                elif needs_spend and cash_constrained:
                    t_status = "blocked"
                    block_note = _default_cash_block_unknown(
                        locale,
                        zero_capital_mode,
                        has_shortfall=has_cash_shortfall,
                        spendable_unknown=spendable_cash_unknown,
                            no_cash_headroom=no_cash_headroom,
                    )
                    if block_note not in t_unknowns:
                        t_unknowns.insert(0, block_note)
                        t_unknowns = t_unknowns[:8]

                if t_status == "blocked" and not t_unknowns:
                    errors.append("blocked_task_missing_unknowns")
                elif not any(r in reviewed_ids for r in ev_refs) and not t_unknowns:
                    errors.append("task_missing_unknowns")

                referenced_ids.extend(ev_refs)
                if not errors:
                    interaction_obj = PlannerTaskInteraction(
                        kind="task",
                        task=PlannerTask(
                            id=t_id,
                            title=t_title,
                            reason=t_reason,
                            status=t_status,
                            evidence_refs=ev_refs,
                            unknowns=t_unknowns,
                        ),
                    )
    else:
        errors.append("invalid_interaction_kind")

    # Validate phased establishment roadmap when a business model is selected
    roadmap_obj: EstablishmentRoadmap | None = None
    raw_roadmap = raw_payload.get("roadmap")
    if isinstance(raw_roadmap, list) and len(raw_roadmap) > 0:
        if chosen_hypothesis_id is None and not raw_payload.get("selected_hypothesis_id"):
            roadmap_obj = None
        else:
            phases_by_key: dict[str, RoadmapPhaseItem] = {}
            for p_raw in raw_roadmap:
                if not isinstance(p_raw, dict):
                    continue
                p_key = p_raw.get("phase_key")
                if p_key not in ROADMAP_PHASE_KEYS:
                    continue
                p_title = sanitize_planner_text(p_raw.get("title"), 120)
                p_guidance = sanitize_planner_text(p_raw.get("guidance"), 400)
                if not p_title or not p_guidance:
                    continue
                if not _matches_locale_script(p_title, locale) or not _matches_locale_script(
                    p_guidance, locale
                ):
                    errors.append(f"roadmap_phase_locale_script_mismatch:{p_key}:{locale}")
                    continue
                if _FORBIDDEN_GUARANTEE_RE.search(p_guidance):
                    errors.append(f"roadmap_phase_forbidden_guarantee:{p_key}")
                    continue
                # Titles are displayed as founder-facing guidance too. Model
                # text is never an authoritative external link/contact source.
                phase_texts = (unicodedata.normalize("NFKC", p_title), unicodedata.normalize("NFKC", p_guidance))
                if any(_URL_RE.search(text) for text in phase_texts):
                    errors.append(f"roadmap_phase_contains_url:{p_key}")
                    continue
                if any(_roadmap_contains_contact(text) for text in phase_texts):
                    errors.append(f"roadmap_phase_contains_contact:{p_key}")
                    continue
                _check_unsupported_claims(p_title + " " + p_guidance, f"roadmap_{p_key}", errors)
                if (
                    not financing_requested
                    and (_pushes_unrequested_loan(p_title) or _pushes_unrequested_loan(p_guidance))
                ):
                    if p_key == "financing":
                        errors.append("roadmap_financing_pushes_unrequested_loan")
                    else:
                        errors.append(f"roadmap_{p_key}_pushes_unrequested_loan")
                    continue
                p_basis = p_raw.get("basis")
                p_status_raw = p_raw.get("status")
                # The provider schema requires strings. Malformed containers
                # must produce a hold rather than an uncaught membership error
                # or an apparently valid substituted phase.
                if not isinstance(p_basis, str):
                    errors.append(f"roadmap_phase_invalid_basis:{p_key}")
                    continue
                if not isinstance(p_status_raw, str):
                    errors.append(f"roadmap_phase_invalid_status:{p_key}")
                    continue
                basis = p_basis if p_basis in _ALLOWED_BASIS else "model_hypothesis"
                p_status = p_status_raw if p_status_raw in _ALLOWED_PHASE_STATUS else "pending"
                p_refs, p_invalid_refs = _safe_token_list(p_raw.get("evidence_refs"), allowed_evidence_ids, 8)
                if p_invalid_refs:
                    errors.append(f"roadmap_phase_fabricated_evidence_ref:{p_key}")
                    continue
                p_unknowns = _safe_text_list(p_raw.get("unknowns"), 6, 220)
                for u_txt in p_unknowns:
                    unknown_view = unicodedata.normalize("NFKC", u_txt)
                    _check_text_safety(
                        unknown_view,
                        f"roadmap_{p_key}_unknowns",
                        financing_requested=financing_requested,
                        errors=errors,
                    )
                    if _roadmap_contains_contact(unknown_view):
                        errors.append(f"roadmap_phase_unknown_contains_contact:{p_key}")
                if not p_refs and not p_unknowns:
                    errors.append(f"roadmap_phase_missing_basis:{p_key}")
                    continue
                if p_key == "financing" and not financing_requested:
                    p_status = "pending"
                if (
                    (zero_capital_mode or has_cash_shortfall or spendable_cash_unknown or no_cash_headroom)
                    and p_key
                    in {
                        "premises",
                        "equipment",
                        "sourcing",
                        "startup_and_working_capital",
                        "staged_launch",
                        "next_practical_action",
                    }
                    and p_status == "ready_to_review"
                    and _looks_like_upfront_spend(p_guidance)
                ):
                    p_status = "blocked"
                    block_note = _default_cash_block_unknown(
                        locale,
                        zero_capital_mode,
                        has_shortfall=has_cash_shortfall,
                        spendable_unknown=spendable_cash_unknown,
                            no_cash_headroom=no_cash_headroom,
                    )[:220]
                    if block_note not in p_unknowns:
                        p_unknowns.insert(0, block_note)
                        p_unknowns = p_unknowns[:6]
                phases_by_key[p_key] = RoadmapPhaseItem(
                    phase_key=p_key,
                    title=p_title,
                    guidance=p_guidance,
                    basis=basis,
                    status=p_status,
                    evidence_refs=p_refs,
                    unknowns=p_unknowns,
                )
            missing_keys = [k for k in ROADMAP_PHASE_KEYS if k not in phases_by_key]
            if missing_keys:
                errors.append(f"roadmap_missing_phases:{','.join(missing_keys)}")
            elif not errors:
                if (
                    isinstance(interaction_obj, PlannerTaskInteraction)
                    and interaction_obj.task.status == "blocked"
                    and "next_practical_action" in phases_by_key
                ):
                    next_phase = phases_by_key["next_practical_action"]
                    merged_unknowns = list(next_phase.unknowns)
                    for u_note in interaction_obj.task.unknowns[:1]:
                        trimmed = u_note[:220]
                        if trimmed and trimmed not in merged_unknowns:
                            merged_unknowns.insert(0, trimmed)
                    phases_by_key["next_practical_action"] = next_phase.model_copy(
                        update={
                            "status": "blocked",
                            "unknowns": merged_unknowns[:6],
                        }
                    )
                eff_hyp_id = str(chosen_hypothesis_id or raw_payload.get("selected_hypothesis_id"))
                eff_title = chosen_model_title or sanitize_planner_text(
                    raw_payload.get("selected_model_title") or eff_hyp_id, 100
                )
                roadmap_obj = EstablishmentRoadmap(
                    chosen_hypothesis_id=eff_hyp_id,
                    chosen_model_title=eff_title,
                    generated_at_revision=case_ref.revision,
                    stale=False,
                    phases=[phases_by_key[k] for k in ROADMAP_PHASE_KEYS],
                )
    elif chosen_hypothesis_id is not None and interaction_kind == "task":
        errors.append("selected_model_requires_12_phase_roadmap")

    if errors or interaction_obj is None:
        return None, None, list(dict.fromkeys(errors or ["invalid_interaction"]))

    # Assemble bounded evidence list (<= 12): include every referenced ID first, then remaining catalog items.
    ordered_ev_ids: list[str] = []
    for eid in referenced_ids:
        if eid not in ordered_ev_ids and eid in evidence_by_id:
            ordered_ev_ids.append(eid)
    for ev in evidence_catalog:
        if ev.id not in ordered_ev_ids:
            ordered_ev_ids.append(ev.id)
        if len(ordered_ev_ids) >= 12:
            break
    turn_evidence = [evidence_by_id[eid] for eid in ordered_ev_ids[:12]]

    try:
        turn = PlannerTurn(
            version=PLANNER_CONTRACT_VERSION,
            turn_id=turn_id,
            case_ref=case_ref,
            locale=locale,
            stage=stage,
            reply=reply,
            evidence=turn_evidence,
            unknowns=raw_unknowns,
            interaction=interaction_obj,
        )
    except ValidationError as exc:
        return None, None, [f"contract_validation_failed:{len(exc.errors())}"]

    parity_errors = verify_track2_turn_contract(
        turn,
        locale=locale,
        previous_turn=previous_turn,
        seen_turn_ids=seen_turn_ids,
        seen_snapshot_ids=seen_snapshot_ids,
        snapshot_day=case_ref.as_of,
    )
    if parity_errors:
        return None, None, parity_errors

    return turn, roadmap_obj, []


def verify_track2_turn_contract(
    turn: PlannerTurn,
    *,
    locale: PlannerLocale,
    previous_turn: PlannerTurn | None,
    seen_turn_ids: set[str],
    seen_snapshot_ids: set[str],
    snapshot_day: str,
) -> list[str]:
    """Python mirror of every check in `ca153be:planner-ui-contract.ts` `admitPlannerTurn`."""
    errs: list[str] = []
    dump = turn.model_dump(mode="json")

    expected_top = {
        "version",
        "turn_id",
        "case_ref",
        "locale",
        "stage",
        "reply",
        "evidence",
        "unknowns",
        "interaction",
    }
    if set(dump.keys()) != expected_top:
        errs.append("top_level_keys_mismatch")
    if dump.get("version") != "founder-planner-ui-v1":
        errs.append("version_mismatch")
    if dump.get("locale") != locale:
        errs.append("locale_mismatch")
    if not is_valid_token(turn.turn_id) or turn.turn_id in seen_turn_ids:
        errs.append("invalid_or_reused_turn_id")
    if not is_valid_day(snapshot_day) or turn.case_ref.as_of != snapshot_day:
        errs.append("as_of_mismatch")
    if turn.case_ref.snapshot_id in seen_snapshot_ids:
        errs.append("reused_snapshot_id")
    if previous_turn is not None:
        if turn.case_ref.case_id != previous_turn.case_ref.case_id:
            errs.append("case_id_switched")
        if turn.case_ref.revision < previous_turn.case_ref.revision:
            errs.append("revision_regressed")
        if turn.case_ref.snapshot_id == previous_turn.case_ref.snapshot_id:
            errs.append("snapshot_id_not_fresh")

    if set(dump["case_ref"].keys()) != {"case_id", "snapshot_id", "revision", "as_of"}:
        errs.append("case_ref_keys_mismatch")

    for ev in dump["evidence"]:
        if set(ev.keys()) != {"id", "status", "label", "source_ref", "checked_on"}:
            errs.append("evidence_keys_mismatch")
        if ev["checked_on"] is not None and ev["checked_on"] > snapshot_day:
            errs.append("evidence_future_date")

    inter = dump["interaction"]
    if inter["kind"] == "question":
        if set(inter.keys()) != {"kind", "id", "text"}:
            errs.append("question_keys_mismatch")
    elif inter["kind"] == "options":
        if set(inter.keys()) != {"kind", "options"}:
            errs.append("options_keys_mismatch")
        if not 1 <= len(inter["options"]) <= 2:
            errs.append("options_len_invalid")
        for opt in inter["options"]:
            if set(opt.keys()) != {"id", "title", "reason", "evidence_refs", "unknowns"}:
                errs.append("hypothesis_keys_mismatch")
    elif inter["kind"] == "task":
        if set(inter.keys()) != {"kind", "task"}:
            errs.append("task_wrapper_keys_mismatch")
        if set(inter["task"].keys()) != {"id", "title", "reason", "status", "evidence_refs", "unknowns"}:
            errs.append("task_keys_mismatch")
    else:
        errs.append("unknown_interaction_kind")

    return errs
