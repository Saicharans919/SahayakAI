"""Single-call AI Co-Founder orchestrator backed by pure-Python Decimal & Policy engines.

Guarantees:
1. Negation utterances ('मत लिखो', 'రాయి వద్దు', "don't save") immediately cancel with zero drafts.
2. Zero LLM hallucinations on math: ALL profit/cost/cash numbers run through `services/finance/engine.py`.
3. Zero LLM hallucinations on law: ALL scheme/license guidance runs through `services/policy/evaluator.py`.
4. Zero silent ₹100.00 fabrication on ambiguous money entries.
5. Telugu/Hindi script validation with approved Latin terms, and no raw English enum leaks.
"""

from __future__ import annotations

import re
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import httpx

from app.core.language import (
    localize_action_type,
    native_script_lock_instruction,
    normalize_bcp47_lang,
    normalize_short_lang,
    sanitize_tts_text,
)
from app.schemas.domain import (
    AreaClassification,
    AreaType,
    CoFounderActiveBusinessInput,
    CoFounderBusinessOption,
    CoFounderClarifyOption,
    CoFounderContextInput,
    CoFounderDocumentPacketProposal,
    CoFounderHistoryTurn,
    CoFounderIntent,
    CoFounderMoneyDraftProposal,
    CoFounderProfitProposal,
    CoFounderProposal,
    CoFounderSchemeMatch,
    CoFounderTurnResponse,
    CoFounderWorkflowStage,
    ExtractedScopeInfo,
)
from app.services.cofounder.playbooks import (
    build_playbook_guide,
    build_playbook_prompt_context,
    match_playbook_key,
)
from app.services.compiler.binding import BoundPreviewPayload, compute_preview_hash
from app.services.compiler.pipeline import (
    extract_spoken_drafts,
    is_cancel_utterance,
    reported_transactions,
)
from app.services.docs.action_packet_pdf import (
    PMMY_INFO_URL,
    contains_private_id,
    note_figures,
    safe_pincode,
)
from app.services.domain_registry import contains_forbidden_terms, get_domain_pack
from app.services.finance.decimal_utils import (
    ZERO,
    check_capital_reserve_impact,
    compute_business_limit,
    quantize_inr,
)
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.finance.guard import (
    build_bilingual_finance_explanation,
    build_hindi_finance_explanation,
    guard_narrative_against_llm_math,
)
from app.services.gateways.factory import get_llm_gateway
from app.services.location.pincode_router import (
    CURATED_PINCODES,
    extract_pincode,
    get_confirmed_pincode_state,
    get_pincode_metadata,
    resolve_pincode_offices,
)
from app.services.money_lexicon import (
    TELUGU_WHOLE_PATTERN,
    exact_digit_rupees,
    exact_telugu_whole_rupees,
    has_invalid_digit_money_token,
)
from app.services.policy.evaluator import evaluate_policy_rule, get_rules_for_category
from app.services.policy.loader import load_policy_corpus

_ALLOWED_INTENTS = frozenset(
    {
        "explore_business",
        "plan_profit",
        "record_money",
        "check_schemes",
        "scan_bill",
        "business_playbook_guide",
        "locate_office",
        "generate_document",
        "clarify",
    }
)
_ALLOWED_STAGES = frozenset(
    {
        "S1_IDEA_SETUP",
        "S2_PRICING_FEES",
        "S3_GET_CUSTOMERS",
        "S4_PAPERWORK_OFFICE",
        "S5_DAILY_RUN",
    }
)
_ALLOWED_CATEGORIES = frozenset(
    {"food", "tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"}
)
_ALLOWED_ACTION_TYPES = frozenset(
    {"sale", "expense", "advance", "udhaar_sale", "owner_draw", "order_cancel"}
)

_NUMBER_TOKEN_RE = re.compile(r"(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)", re.IGNORECASE)
_UNITS_RE = re.compile(
    r"(\d+)\s*(?:packs?|packets?|tiffins?|meals?|boxes?|pieces?|units?|bags?|jars?|bottles?|blouses?|items?|orders?|cups?|teas?|"
    r"టీలు|కప్పులు|కప్పుల|కప్పు|గ్లాసులు|ప్యాకెట్లు|ప్యాక్|టిఫిన్లు|భోజనాలు|బ్యాగులు|పీసులు|"
    r"पैकेट|पैक|टिफिन|थाली|बैग|पीस)",
    re.IGNORECASE,
)
_SELLING_PRICE_RE = re.compile(
    r"(?:\bat\b|@|\bprice\b|\brate\b|selling\s+price|ధర|అమ్మకం\s*ధర|कीमत|दाम|बिक्री\s*कीमत)\s*(?:of|is|:)?\s*(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)",
    re.IGNORECASE,
)
_SELLING_PRICE_BACKWARD_RE = re.compile(
    r"(?:₹|రూ\.?|rs\.?\s*|inr\s*)(\d+(?:,\d+)*(?:\.\d{1,2})?)(?![\d.,])\s*(?:కి|కు)\s*(?:అమ్మితే|అమ్ముతే|అమ్ముతాను|అమ్మే)",
    re.I,
)
_COST_PRICE_RE = re.compile(
    r"(?:cost(?:s)?|buy(?:ing)?|expense|spend|kharch|laagat|ఖర్చు|ఖర్చే|లాగత్|लागत|खर्च)\s*(?:of|is|:)?\s*(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)",
    re.IGNORECASE,
)
_MONEY_VERB_RE = re.compile(
    r"\b(spent|paid|bought|sold|received|earned|advance|udhaar|credit|took\s+home|owner\s+draw)\b|"
    r"(ఖర్చు|కొన్నాను|అమ్మాను|వచ్చింది|అడ్వాన్స్|ఉధార్|బాకీ|రాసుకు|రాయండి|చెల్లించాను)|"
    r"(खर्च|खरीदा|बेचा|मिला|मिली|एडवांस|उधार|लिखो|दिया|लिये|लिए)",
    re.IGNORECASE,
)
_SPENT_ITEM_RE = re.compile(
    r"(?:spent|paid|bought)\s+(?:₹|rs\.?\s*)?(\d+(?:,\d+)*(?:\.\d+)?)\s*(?:on|for)\s+([a-zA-Z][a-zA-Z\s]{1,30})",
    re.IGNORECASE,
)
_ON_ITEM_SPENT_RE = re.compile(
    r"(?:on|for)\s+([a-zA-Z][a-zA-Z\s]{1,28}?)\s+(?:₹|rs\.?\s*)?(\d+(?:,\d+)*(?:\.\d+)?)",
    re.IGNORECASE,
)
_TE_HI_EXPENSE_ITEM_RE = re.compile(
    r"([\u0C00-\u0C7F\u0900-\u097F]+)\s+(?:పై|కు|కోసం|पर|के\s*लिए)?\s*(?:₹|రూ\.?|रु\.?)?\s*(\d+(?:,\d+)*(?:\.\d+)?)"
)

_COFOUNDER_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "intent": {
            "type": "STRING",
            "enum": [
                "explore_business",
                "plan_profit",
                "record_money",
                "check_schemes",
                "scan_bill",
                "business_playbook_guide",
                "locate_office",
                "generate_document",
                "clarify",
            ],
        },
        "workflow_stage": {
            "type": "STRING",
            "enum": [
                "S1_IDEA_SETUP",
                "S2_PRICING_FEES",
                "S3_GET_CUSTOMERS",
                "S4_PAPERWORK_OFFICE",
                "S5_DAILY_RUN",
            ],
        },
        "doc_type": {
            "type": "STRING",
            "nullable": True,
            "enum": ["loan_project_note", "registration_prep_kit"],
        },
        "pincode": {"type": "STRING", "nullable": True},
        "marketing_script": {"type": "STRING", "nullable": True},
        "customer_acquisition_steps": {"type": "ARRAY", "items": {"type": "STRING"}},
        "assistant_reply": {"type": "STRING"},
        "proposal_title": {"type": "STRING"},
        "proposal_summary": {"type": "STRING"},
        "business_options": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "business_category": {
                        "type": "STRING",
                        "enum": [
                            "food",
                            "tailoring",
                            "retail_vending",
                            "care_repair",
                            "tuition",
                            "crafts",
                            "custom",
                        ],
                    },
                    "unit_label": {"type": "STRING"},
                    "why_it_fits": {"type": "STRING"},
                    "startup_cost_inr": {"type": "STRING"},
                    "suggested_price_inr": {"type": "STRING"},
                    "suggested_unit_cost_inr": {"type": "STRING"},
                    "suggested_daily_units": {"type": "INTEGER"},
                    "first_three_steps": {"type": "ARRAY", "items": {"type": "STRING"}},
                },
                "required": [
                    "title",
                    "business_category",
                    "why_it_fits",
                    "startup_cost_inr",
                    "suggested_price_inr",
                    "suggested_unit_cost_inr",
                    "suggested_daily_units",
                    "first_three_steps",
                ],
            },
        },
        "profit_inputs": {
            "type": "OBJECT",
            "nullable": True,
            "properties": {
                "scenario_name": {"type": "STRING"},
                "business_category": {"type": "STRING"},
                "unit_label": {"type": "STRING"},
                "selling_price_per_unit_inr": {"type": "STRING"},
                "unit_cost_inr": {"type": "STRING"},
                "units_per_day": {"type": "INTEGER"},
                "founder_hours_per_day": {"type": "STRING"},
                "fixed_daily_overhead_inr": {"type": "STRING"},
            },
        },
        "money_drafts": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "action_type": {
                        "type": "STRING",
                        "enum": [
                            "sale",
                            "expense",
                            "advance",
                            "udhaar_sale",
                            "owner_draw",
                            "order_cancel",
                        ],
                    },
                    "amount_inr": {"type": "STRING"},
                    "item": {"type": "STRING"},
                    "note": {"type": "STRING"},
                    "counterparty_label": {"type": "STRING"},
                },
                "required": ["action_type", "amount_inr"],
            },
        },
        "scheme_category": {"type": "STRING", "nullable": True},
        "clarify_options": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "label": {"type": "STRING"},
                    "reply_text": {"type": "STRING"},
                },
                "required": ["label", "reply_text"],
            },
        },
        "next_suggestions": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": ["intent", "assistant_reply", "proposal_title", "proposal_summary"],
}


def _pick(lang: str, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else (hi if lang == "hi" else en)


def _safe_decimal(raw: Any, default: Decimal | None = None) -> Decimal | None:
    if raw is None:
        return default
    cleaned = str(raw).replace("₹", "").replace(",", "").strip()
    if not cleaned:
        return default
    try:
        amount = quantize_inr(cleaned)
        return amount if amount.is_finite() else default
    except Exception:
        return default


def _office_suggestion(lang: str, pincode: str | None) -> str:
    if pin := safe_pincode(pincode):
        return _pick(lang, f"{pin} పిన్ కోడ్‌కు సంబంధించిన ఆఫీస్ చూపండి", f"पिन कोड {pin} के लिए कार्यालय दिखाएँ", f"Find an office for PIN {pin}")
    return _pick(lang, "నా ప్రాంతానికి సంబంధించిన ఆఫీస్ చూపండి", "मेरे इलाके का कार्यालय दिखाएँ", "Find an office near me")


def _default_suggestions(intent: CoFounderIntent, lang: str, pincode: str | None = None) -> list[str]:
    if intent == "explore_business":
        return [
            _pick(
                lang,
                "రోజుకు 15 ప్యాకెట్లు అమ్మితే లాభం ఎంత?",
                "रोज़ 15 पैकेट बेचें तो असली मुनाफा कितना?",
                "What's my profit if I sell 15 packs/day?",
            ),
            _pick(
                lang,
                "నాకు ఏ ప్రభుత్వ పథకాలు వర్తిస్తాయి?",
                "मेरे काम के लिए कौन सी सरकारी योजनाएं हैं?",
                "Which government schemes apply to me?",
            ),
            _pick(lang, "ఈ రోజు నిజంగా అయిన ఖర్చు రాయాలి", "आज का असली खर्च दर्ज करना है", "Record an actual expense"),
        ]
    if intent == "plan_profit":
        return [
            _pick(
                lang,
                "నాకు ఏ ప్రభుత్వ పథకాలు వర్తిస్తాయి?",
                "मेरे काम के लिए कौन सी सरकारी योजनाएं हैं?",
                "Which government schemes & licenses do I need?",
            ),
            _pick(lang, "ఈ రోజు నిజంగా అయిన ఖర్చు రాయాలి", "आज का असली खर्च दर्ज करना है", "Record an actual expense"),
            _pick(
                lang,
                "బిల్లు ఫోటో చదవాలి",
                "मुझे बिल की फोटो पढ़नी है",
                "Read a supplier bill",
            ),
        ]
    if intent == "record_money":
        return [
            _pick(
                lang,
                "15 ప్యాకెట్లు ₹100, ఖర్చు ₹60 — లాభం ఎంత?",
                "15 पैकेट ₹100, लागत ₹60 — मुनाफा कितना?",
                "15 packs at ₹100, cost ₹60 — profit?",
            ),
            _pick(
                lang,
                "బిల్లు ఫోటో చదవాలి",
                "मुझे बिल की फोटो पढ़नी है",
                "Read a supplier bill",
            ),
            _pick(
                lang,
                "నాకు ఏ ప్రభుత్వ పథకాలు వర్తిస్తాయి?",
                "मेरे काम के लिए कौन सी सरकारी योजनाएं हैं?",
                "Check my schemes & licenses",
            ),
        ]
    if intent == "business_playbook_guide":
        return [
            _pick(
                lang,
                "నా ఖచ్చితమైన ధర & లాభం సెట్ చేయండి",
                "मेरी सही कीमत और मुनाफा तय करें",
                "Set my exact fee & profit",
            ),
            _pick(
                lang,
                "నమోదు / లోన్ PDF ప్యాకెట్ తయారు చేయండి",
                "पंजीकरण / लोन PDF तैयार करें",
                "Prepare registration / loan PDF",
            ),
            _office_suggestion(lang, pincode),
        ]
    if intent == "locate_office":
        return [
            _pick(
                lang,
                "వెళ్లే ముందు కార్యాలయంలో ఏం అడగాలి?",
                "जाने से पहले कार्यालय से क्या पूछूँ?",
                "What should I ask the office before visiting?",
            ),
            _pick(
                lang,
                "ధరలు మరియు కస్టమర్లను పెంచే ప్లాన్ చెప్పండి",
                "फीस/कीमत और ग्राहक बढ़ाने का तरीका बताएं",
                "How should I set prices and attract customers?",
            ),
            _pick(lang, "ఈ రోజు నిజంగా అయిన ఖర్చు రాయాలి", "आज का असली खर्च दर्ज करना है", "Record an actual expense"),
        ]
    if intent == "generate_document":
        return [
            _office_suggestion(lang, pincode),
            _pick(
                lang,
                "లోన్ ప్రాజెక్ట్ నోట్ PDF తయారు చేయండి",
                "लोन प्रोजेक्ट नोट PDF बनाएं",
                "Prepare Loan Project Note PDF",
            ),
            _pick(
                lang,
                "ధరలు మరియు కస్టమర్లను పెంచే ప్లాన్ చెప్పండి",
                "ग्राहक बढ़ाने का तरीका बताएं",
                "Give me customer attraction tips",
            ),
        ]
    if intent == "check_schemes":
        return [
            _office_suggestion(lang, pincode),
            _pick(
                lang,
                "నమోదు / లోన్ PDF ప్యాకెట్ తయారు చేయండి",
                "पंजीकरण / लोन PDF तैयार करें",
                "Prepare registration / loan PDF",
            ),
            _pick(
                lang,
                "ధరలు మరియు కస్టమర్లను పెంచే ప్లాన్ చెప్పండి",
                "फीस/कीमत और ग्राहक बढ़ाने का तरीका बताएं",
                "How should I set prices & attract customers?",
            ),
        ]
    return [
        _pick(
            lang,
            "మష్రూమ్ వ్యాపారం మొదలుపెట్టాలి",
            "मशरूम का काम शुरू करना है",
            "I want to start a mushroom business",
        ),
        _pick(
            lang,
            "15 ప్యాకెట్లు ₹100, ఖర్చు ₹60 — లాభం ఎంత?",
            "15 पैकेट ₹100, लागत ₹60 — मुनाफा कितना?",
            "If I sell 15 packs at ₹100, cost ₹60?",
        ),
        _pick(
            lang,
            "నాకు ఏ ప్రభుత్వ పథకాలు వర్తిస్తాయి?",
            "कौन सी सरकारी योजनाएं व लाइसेंस चाहिए?",
            "Which government schemes do I need?",
        ),
    ]


def _default_scheme_facts(
    category: str,
    state: str | None,
    annual_turnover_inr: Decimal | None = None,
) -> dict[str, Any]:
    # Location/category are routing facts. Do not invent age, turnover, debt,
    # consent, or a certificate merely to force a positive eligibility outcome.
    facts: dict[str, Any] = {"business_category": category}
    if state:
        facts["state"] = state
    if annual_turnover_inr is not None:
        facts["annual_turnover_inr"] = str(annual_turnover_inr)
    return facts


def _scheme_next_step(rule_code: str, outcome: str, lang: str) -> str:
    if rule_code == "FSSAI_REG_2026" and outcome != "not_applicable":
        # A held licensing check is not a reason to suggest a loan.
        return _pick(
            lang,
            "ఏ నమోదు లేదా లైసెన్స్, ఎంత ఫీజో ఇంకా నిర్ధారించలేదు. డబ్బు చెల్లించే ముందు అధికారిక FoSCoS పోర్టల్‌లో తెలుసుకోండి.",
            "सही पंजीकरण या लाइसेंस और शुल्क की पुष्टि बाकी है। पैसे देने से पहले आधिकारिक FoSCoS पोर्टल पर जाँच करें।",
            "The registration or licence type and fee are unverified. Check the official FoSCoS portal before paying.",
        )
    if rule_code == "GST_TRIAGE_CGST" and outcome != "not_applicable":
        # Unverified scope calls for verification, not an unrelated loan.
        return _pick(
            lang,
            "మీరు పని చేసే రాష్ట్రం, అమ్మే వస్తువులు లేదా సేవలు, ఎక్కడ ఎలా అమ్ముతున్నారో పన్ను నిపుణుడితో నిర్ధారించుకోండి.",
            "काम करने का राज्य, असल सामान या सेवाएँ और बिक्री कहाँ व कैसे होती है, कर सलाहकार से जाँच लें।",
            "Confirm your actual work state, goods or services and selling channels with a tax adviser before deciding on GST.",
        )
    if rule_code == "UDYAM_MICRO_2025" and outcome != "applicable":
        return _pick(lang,
            "ఈ పనికి ఉద్యమ్ నమోదు నిబంధనలు ఇంకా నిర్ధారించలేదు. అధికారిక ఉద్యమ్ పోర్టల్‌లో తెలుసుకోండి.",
            "इस काम की उद्यम पंजीकरण शर्तें अभी जाँची नहीं गई हैं। आधिकारिक उद्यम पोर्टल देखें।",
            "Confirm current registration requirements for this activity on the official Udyam portal.")
    if outcome == "unverified_lead":
        return _pick(
            lang,
            "అధికారిక పత్రం ఇంకా నిర్ధారించలేదు — ముందు అధికారిక పోర్టల్‌లో తనిఖీ చేయండి.",
            "आधिकारिक दस्तावेज़ की पुष्टि बाकी है — पहले सरकारी पोर्टल पर जाँच लें।",
            "Unverified lead — confirm eligibility on the official portal before acting.",
        )
    if outcome == "stale_or_paused":
        return _pick(
            lang,
            "మా సమాచారాన్ని మళ్లీ తనిఖీ చేయాలి. ప్రస్తుత వివరాలు అధికారిక వనరులో చూడండి.",
            "हमारी जानकारी दोबारा जाँची जानी है। ताज़ा स्थिति आधिकारिक स्रोत से पता करें।",
            "Our information needs review. Check the official source for the current position.",
        )
    if outcome == "not_applicable":
        return _pick(lang, "ఈ మార్గం బదులు ఇతర అవకాశాలను తనిఖీ చేయండి.", "दूसरे विकल्पों की शर्तें जाँचें।", "Check other options, not an application for this scheme.")
    if rule_code == "DAY_NRLM_SHG_CREDIT":
        return _pick(lang, "స్వయం సహాయక సంఘం లేదా మండల కార్యాలయంలో నిబంధనలు అడగండి.", "स्वयं सहायता समूह या ब्लॉक कार्यालय में शर्तें पूछें।", "Ask the local self-help group or block office about the terms; location alone does not establish eligibility.")
    if rule_code == "RSETI_FREE_TRAINING":
        return _pick(lang, "శిక్షణ కేంద్రంలో అర్హత, కోర్సు తేదీలు అడగండి.", "प्रशिक्षण केंद्र से पात्रता और तारीखें पूछें।", "Ask the district training institute about admission, current courses and dates.")
    if rule_code == "UDYAM_MICRO_2025":
        return _pick(
            lang,
            "udyamregistration.gov.in లో ఉచితంగా నమోదు చేసుకోండి.",
            "udyamregistration.gov.in पर मुफ्त पंजीकरण करें।",
            "Complete free online registration at udyamregistration.gov.in.",
        )
    if rule_code == "PM_SVANIDHI_2020":
        return _pick(
            lang,
            "మునిసిపల్ వెండింగ్ కార్డు లేదా LoR కోసం సమీప CSC ను సంప్రదించండి.",
            "नगर निकाय वेंडिंग कार्ड या LoR के लिए नज़दीकी CSC जाएँ।",
            "Get ULB Certificate of Vending or LoR via local municipality / CSC.",
        )
    if rule_code == "PM_VISHWAKARMA_2023":
        return _pick(
            lang,
            "సమీప CSC ద్వారా ఆధార్‌తో నమోదు చేసుకోండి.",
            "नज़दीकी CSC पर आधार के साथ आवेदन करें।",
            "Register via your nearest Common Service Centre (CSC).",
        )
    return _pick(
        lang,
        "దగ్గరలోని బ్యాంక్ లేదా CSC కేంద్రంలో వివరాలను ధృవీకరించండి.",
        "नज़दीकी बैंक या CSC केंद्र पर विवरण की पुष्टि करें।",
        "Verify final eligibility and documents at your local bank or CSC.",
    )


def _evaluate_verified_schemes(
    *,
    category: str,
    lang: str,
    state: str | None = None,
    annual_turnover_inr: Decimal | None = None,
    area_type: AreaType | None = None,
    limit: int = 4,
) -> list[CoFounderSchemeMatch]:
    corpus = load_policy_corpus()
    eval_date = max(date.today(), date(2026, 4, 1))
    facts = _default_scheme_facts(category, state=state, annual_turnover_inr=annual_turnover_inr)
    if area_type is not None:
        facts["area_type"] = area_type
    rules = get_rules_for_category(corpus.rules, category)
    if area_type != "rural_aspirational":
        rules = [r for r in rules if r.rule_code not in {"DAY_NRLM_SHG_CREDIT", "RSETI_FREE_TRAINING"}]
    matches: list[CoFounderSchemeMatch] = []
    # Prioritize applicable rules and important guardrails (FSSAI, GST, Udyam, SVANidhi, Vishwakarma)
    priority_order = {
        "FSSAI_REG_2026": 0,
        "PM_SVANIDHI_2020": 1,
        "PM_VISHWAKARMA_2023": 2,
        "UDYAM_MICRO_2025": 3,
        "GST_TRIAGE_CGST": 4,
        "PMMY_MUDRA": 5,
        "PMEGP_KVIC_STATUS": 6,
    }
    if area_type == "rural_aspirational":
        # Referral options first. Do not suggest the urban vendor scheme as the next step.
        priority_order = {"DAY_NRLM_SHG_CREDIT": 0, "RSETI_FREE_TRAINING": 1, "PMMY_MUDRA": 2,
                          "FSSAI_REG_2026": 3, "PM_SVANIDHI_2020": 4, "GST_TRIAGE_CGST": 5}
    ordered_rules = sorted(rules, key=lambda r: priority_order.get(r.rule_code, 99))
    for rule in ordered_rules:
        if rule.rule_code == "DPDP_ACT_RULES_2025":
            continue
        ev = evaluate_policy_rule(rule, facts, as_of=eval_date, business_category=category)
        summary = ev.reason_te if lang == "te" else (ev.reason_hi if lang == "hi" else ev.reason_en)
        matches.append(
            CoFounderSchemeMatch(
                rule_code=ev.rule_code,
                scheme_name=ev.scheme_name,
                outcome=ev.outcome,
                matched_tier=ev.matched_tier,
                summary=sanitize_tts_text(summary, lang) if lang != "en" else summary,
                next_step=(ev.reason_te if lang == "te" else ev.reason_hi if lang == "hi" else ev.reason_en)
                if not ev.provenance_verified and rule.rule_code not in {"FSSAI_REG_2026", "GST_TRIAGE_CGST", "UDYAM_MICRO_2025"}
                else _scheme_next_step(ev.rule_code, ev.outcome, lang),
                source_url=ev.source_url,
            )
        )
        if len(matches) >= limit:
            break
    return matches


def _build_profit_proposal(
    *,
    scenario_name: str,
    business_category: str,
    unit_label: str,
    selling_price: Decimal,
    unit_cost: Decimal,
    units_per_day: int,
    founder_hours: Decimal,
    fixed_overhead: Decimal,
    business_limit: Decimal,
    lang: str,
    candidate_llm_text: str | None = None,
) -> CoFounderProfitProposal:
    cat = business_category if business_category in _ALLOWED_CATEGORIES else "food"
    pack = get_domain_pack(cat)
    fin_in = FinanceScenarioInput(
        selling_price_per_meal_inr=quantize_inr(selling_price),
        ingredient_cost_per_meal_inr=quantize_inr(unit_cost),
        daily_meals=max(1, int(units_per_day)),
        founder_hours_per_day=max(ZERO, quantize_inr(founder_hours)),
        fixed_daily_overhead_inr=max(ZERO, quantize_inr(fixed_overhead)),
        business_limit_inr=max(ZERO, quantize_inr(business_limit)),
        economic_archetype=pack.economic_archetype,
        business_category=pack.business_category,
        unit_label=unit_label or pack.unit_label,
    )
    out = calculate_financial_scenario(fin_in)
    det_te, det_en, _, _ = build_bilingual_finance_explanation(out)
    det_hi, _ = build_hindi_finance_explanation(out)

    if lang == "te":
        explanation = det_te
    elif lang == "hi":
        explanation = det_hi
    else:
        explanation = (
            guard_narrative_against_llm_math(
                candidate_llm_text,
                out.to_decimal_map(),
                deterministic_fallback=det_en,
            )[0]
            if candidate_llm_text
            else det_en
        )

    return CoFounderProfitProposal(
        scenario_name=scenario_name,
        business_category=pack.business_category,
        economic_archetype=out.economic_archetype,
        unit_label=out.unit_label,
        selling_price_per_unit_inr=quantize_inr(selling_price),
        unit_cost_inr=quantize_inr(unit_cost),
        units_per_day=max(1, int(units_per_day)),
        founder_hours_per_day=out.founder_hours_per_day,
        fixed_daily_overhead_inr=out.fixed_overhead_inr,
        wastage_percent=ZERO,
        revenue_inr=out.revenue_inr,
        total_operating_cost_inr=out.total_operating_cost_inr,
        actual_profit_inr=out.actual_profit_inr,
        cash_on_hand_inr=out.cash_on_hand_inr,
        hourly_earnings_inr=out.hourly_earnings_inr,
        shocked_plus_20_profit_inr=out.shocked_plus_20_profit_inr,
        working_capital_needed_inr=out.working_capital_needed_inr,
        exceeds_business_limit=out.exceeds_business_limit,
        break_even_units=out.break_even_units,
        explanation=explanation,
    )


def _safe_split_for_budget(
    total_savings: Decimal, *, minimum_reserve: Decimal | None = None,
    spending_cap: Decimal | None = None,
) -> tuple[Decimal, Decimal, Decimal]:
    """Protect a 60% reserve without assuming additional savings or spending power."""
    savings = quantize_inr(total_savings)
    proposed_reserve = quantize_inr(savings * Decimal("0.60"))
    reserve = min(savings, quantize_inr(minimum_reserve) if minimum_reserve is not None else proposed_reserve)
    biz_limit = compute_business_limit(total_savings=savings, household_reserve=reserve)
    if spending_cap is not None:
        biz_limit = min(biz_limit, quantize_inr(spending_cap))
    return savings, reserve, biz_limit


def _verify_business_option(
    *,
    raw: dict[str, Any],
    total_savings_hint: Decimal,
    lang: str,
    state: str | None,
    idx: int,
    area_type: AreaType | None = None,
    minimum_reserve: Decimal | None = None,
    spending_cap: Decimal | None = None,
    untrusted_text: bool = False,
) -> CoFounderBusinessOption | None:
    raw_cat = str(raw.get("business_category") or "custom").strip().lower()
    cat = raw_cat if raw_cat in _ALLOWED_CATEGORIES else "custom"
    pack = get_domain_pack(cat)
    def option_text(key: str, fallback: str, cap: int) -> str:
        value = raw.get(key)
        if not isinstance(value, str) or not value.strip():
            return fallback
        if untrusted_text and (not _script_clean(value, lang) or _UNCHECKED_OUTCOME.search(value)):
            return fallback
        clean = value.strip()
        return clean if len(clean) <= cap else fallback

    raw_title = raw.get("title")
    if untrusted_text and (
        not isinstance(raw_title, str) or not raw_title.strip() or len(raw_title.strip()) > 120
        or not _script_clean(raw_title, lang) or _UNCHECKED_OUTCOME.search(raw_title)
    ):
        return None
    unit_label = option_text("unit_label", pack.unit_label, 40)
    startup_cost = _safe_decimal(raw.get("startup_cost_inr"))
    # Do not approve a generative option with no cost or a negative cost.
    if startup_cost is None or startup_cost < ZERO:
        return None
    # The model may omit a field. Unknown cost/price/quantity is not a
    # ₹55/₹100/10-unit estimate; reject incomplete options. The separately
    # labeled deterministic sample catalog supplies its own explicit inputs.
    price = _safe_decimal(raw.get("suggested_price_inr"))
    unit_cost = _safe_decimal(raw.get("suggested_unit_cost_inr"))
    try:
        raw_units = raw.get("suggested_daily_units")
        if isinstance(raw_units, bool):
            return None
        units_decimal = Decimal(str(raw_units))
        if not units_decimal.is_finite() or units_decimal != units_decimal.to_integral_value():
            return None
        daily_units = int(units_decimal)
    except (ArithmeticError, ValueError, TypeError):
        return None
    if (
        price is None or price <= ZERO or unit_cost is None or unit_cost < ZERO
        or (untrusted_text and unit_cost == ZERO) or not (1 <= daily_units <= 100000)
    ):
        return None

    savings, reserve, biz_limit = _safe_split_for_budget(
        total_savings_hint, minimum_reserve=minimum_reserve, spending_cap=spending_cap)
    if startup_cost > biz_limit:
        return None

    # Verify realistic daily profit range strictly via pure-Python Decimal finance engine
    low_units = max(1, int((Decimal(daily_units) * Decimal("0.7")).to_integral_value()))
    low_out = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=price,
            ingredient_cost_per_meal_inr=unit_cost,
            daily_meals=low_units,
            founder_hours_per_day=Decimal("4"),
            business_limit_inr=biz_limit,
            economic_archetype=pack.economic_archetype,
            business_category=pack.business_category,
            unit_label=unit_label,
        )
    )
    high_out = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=price,
            ingredient_cost_per_meal_inr=unit_cost,
            daily_meals=daily_units,
            founder_hours_per_day=Decimal("4"),
            business_limit_inr=biz_limit,
            economic_archetype=pack.economic_archetype,
            business_category=pack.business_category,
            unit_label=unit_label,
        )
    )
    steps_raw = raw.get("first_three_steps")
    steps = [
        item.strip() for item in (steps_raw if isinstance(steps_raw, list) else [])
        if isinstance(item, str) and item.strip() and (not untrusted_text or (_script_clean(item, lang) and not _UNCHECKED_OUTCOME.search(item)))
    ][:3]
    if len(steps) < 3:
        steps = [
            _pick(lang, "మొదటి 5–10 ఆర్డర్లు పక్కింటివారితో పరీక్షించండి.", "पहले 5–10 ऑर्डर पास के ग्राहकों से जाँचें।", "Test first 5–10 orders with neighbours."),
            _pick(lang, "అవసరమైన లైసెన్స్/నమోదును పూర్తి చేయండి.", "ज़रूरी पंजीकरण या लाइसेंस पूरा करें।", "Complete basic registration before scaling."),
            _pick(lang, "రోజువారీ ఖర్చు, అమ్మకం ఇక్కడే రాయండి.", "रोज़ की बिक्री और खर्च यहीं लिखें।", "Log daily sales and expenses right here."),
        ]

    schemes = _evaluate_verified_schemes(category=pack.business_category, lang=lang, state=state, area_type=area_type, limit=3)
    return CoFounderBusinessOption(
        option_id=f"opt_{idx + 1}_{uuid4().hex[:6]}",
        title=option_text("title", pack.localized_offering(lang), 120),
        business_category=pack.business_category,
        economic_archetype=pack.economic_archetype,
        unit_label=unit_label,
        why_it_fits=option_text("why_it_fits", "", 300),
        startup_cost_inr=startup_cost,
        recommended_total_savings_inr=savings,
        recommended_home_reserve_inr=reserve,
        recommended_business_budget_inr=biz_limit,
        expected_daily_profit_min_inr=min(low_out.actual_profit_inr, high_out.actual_profit_inr),
        expected_daily_profit_max_inr=max(low_out.actual_profit_inr, high_out.actual_profit_inr),
        suggested_price_inr=price,
        suggested_unit_cost_inr=unit_cost,
        suggested_daily_units=daily_units,
        first_three_steps=steps,
        schemes=schemes,
    )


# Accept only amounts explicitly associated with savings/reserve, not every
# large number in the utterance (which may be a postal PIN, price or turnover).
# Amounts must be associated with a known money role; a postal PIN, price,
# daily sales or an unscoped numeric mention cannot become savings.
_SAVINGS_CUE = (
    r"(?:\b(?:total\s+)?savings\b|\bsaved\b|పొదుపు|మొత్తం\s+పొదుపు|बचत|जमा\s+पूंजी)"
)
_POSSESSION_CUE = r"(?:నా\s+(?:దగ్గర|వద్ద|చేతిలో)|\b(?:naa?|nenu)\s+(?:daggara|vadda)\b|\bi have\b)(?:\s+(?:మొత్తం|మొత్తంగా|mottam|motham|total))?"
_CURRENCY_MARK = r"(?:₹|\brs\.?|\binr|రూ\.?)\s*"
_RUPEE_WORD = r"(?:rupees?\b|rupayalu\b|rupayi\b|రూపాయలు|రూపాయల|రూపాయలు\s+ఉన్నాయి|रुपये|रुपए)"
_NUMERAL = r"(?:\d+(?:,\d+)*(?:\.\d{1,2})?|" + TELUGU_WHOLE_PATTERN + r")"
_EXPLICIT_MONEY = r"(?P<amount>" + _NUMERAL + r")(?![\d.,])"
_SAVINGS_FORWARD = re.compile(
    _SAVINGS_CUE + r"\s*(?:is|of|are|:|=|ఉన్నది|है)?\s*(?:" + _CURRENCY_MARK + r")?" + _EXPLICIT_MONEY,
    re.I,
)
_SAVINGS_BACKWARD = re.compile(
    r"(?<![-\w.,])(?:" + _CURRENCY_MARK + r")?" + _EXPLICIT_MONEY + r"\s*(?:in\s+)?" + _SAVINGS_CUE, re.I,
)
# Possession requires a currency marker/unit and a statement of funds. Do
# not interpret "I have 5 buyers/5000 PIN" as a monetary fact.
_POSSESSION_MONEY = (
    re.compile(_POSSESSION_CUE + r"\s*" + _CURRENCY_MARK + _EXPLICIT_MONEY, re.I),
    re.compile(_POSSESSION_CUE + r"\s*" + _EXPLICIT_MONEY + r"\s*" + _RUPEE_WORD, re.I),
)


def _exact_authored_money(token: str) -> Decimal | None:
    value = exact_digit_rupees(token)
    return value if value is not None else exact_telugu_whole_rupees(token)


def _read_entered_savings(text: str) -> Decimal | None:
    if has_invalid_digit_money_token(text):
        return None
    amounts = {
        value
        for pattern in (_SAVINGS_FORWARD, _SAVINGS_BACKWARD, *_POSSESSION_MONEY)
        for hit in pattern.finditer(text)
        if not re.match(r"\s*(?:రూపాయలు\s*)?(?:లేవు|లేదు|\b(?:ledu|levu|not available)\b)", text[hit.end():], re.I)
        if (value := _exact_authored_money(hit.group("amount"))) is not None
    }
    # Distinct reported savings amounts need a new explicit confirmation.
    return next(iter(amounts)) if len(amounts) == 1 else None


_BUDGET_CUE = (
    r"(?:\b(?:business|startup|latest|revised|new|updated)?\s*budget\b|\bup\s+to\b"
    r"|బడ్జెట్|పెట్టుబడి(?:\s+పరిమితి)?|बजट|खर्च\s+की\s+सीमा)"
)
_BUDGET_MONEY = (
    r"(?P<amount>" + _NUMERAL + r")"
    r"(?:\s*(?P<thousands>k|thousand|हज़ार|हजार|వేలు|వేల))?(?![\w.,])"
)
_BUDGET_PATTERNS = (
    re.compile(_BUDGET_CUE + r"\s*(?:is|of|to|:|=|है)?\s*(?:" + _CURRENCY_MARK + r")?" + _BUDGET_MONEY, re.I),
    re.compile(r"(?:\bwith\s+|\b(?:now|latest|revised|updated)\s*[:=]?\s*|^\s*)" + _CURRENCY_MARK + _BUDGET_MONEY, re.I),
    re.compile(_CURRENCY_MARK + _BUDGET_MONEY + r"\s*" + _BUDGET_CUE, re.I),
    re.compile(r"^\s*" + _BUDGET_MONEY + r"\s*[.!]?\s*$", re.I),
)
_ILLUSTRATIVE_SAVINGS = Decimal("10000")
_LEGACY_ONBOARDING_AMOUNTS = (Decimal("10000"), Decimal("6000"), Decimal("4000"))


def _read_entered_budget(text: str) -> Decimal | None:
    if has_invalid_digit_money_token(text):
        return None
    candidates: list[tuple[int, Decimal]] = []
    for pattern in _BUDGET_PATTERNS:
        for hit in pattern.finditer(text):
            value = _exact_authored_money(hit.group("amount"))
            if value is None:
                continue
            if hit.group("thousands"):
                if exact_digit_rupees(hit.group("amount")) is None:
                    continue  # do not multiply a spelled scale twice
                value = quantize_inr(value * Decimal(1000))
                if value > Decimal("100000000"):
                    continue
            if pattern is _BUDGET_PATTERNS[-1] and not hit.group("thousands") and safe_pincode(hit.group("amount")):
                continue
            candidates.append((hit.start("amount"), value))
    # Existing explicitly revised cap behavior is retained. Without a
    # revision cue contradictory amounts hold rather than picking a number.
    values = {value for _, value in candidates}
    if len(values) > 1 and not re.search(r"\b(?:now|latest|revised|updated|new)\b|మార్చు|ఇప్పుడు|अब|बदला", text, re.I):
        return None
    return max(candidates, key=lambda x: x[0])[1] if candidates else None


def _exploration_budget(
    *, savings: Decimal | None, reserve: Decimal | None, prior_cap: Decimal | None, entered_cap: Decimal | None,
) -> tuple[Decimal, Decimal, Decimal, bool]:
    """Compute an approval-safe plan or a clearly labelled, read-only example."""
    if savings is None:
        base_total = entered_cap if entered_cap is not None else _ILLUSTRATIVE_SAVINGS
        total, household, limit = _safe_split_for_budget(base_total)
        return total, household, limit, True
    # A fresh requested cap displaces the last session's target. It still cannot
    # exceed confirmed savings after the actual protected reserve.
    cap = entered_cap if entered_cap is not None else prior_cap
    total, household, limit = _safe_split_for_budget(savings, minimum_reserve=reserve, spending_cap=cap)
    return total, household, limit, False


def _deterministic_business_options(
    message: str, lang: str, total_savings: Decimal, state: str | None,
    area_type: AreaType | None = None, *, minimum_reserve: Decimal | None = None,
    spending_cap: Decimal | None = None,
) -> tuple[str, str, list[CoFounderBusinessOption]]:
    lower = message.lower()

    if re.search(r"టీ\s*(?:స్టాల్|దుకాణం)|చాయ్|\b(?:tea|chai)\s+(?:stall|shop)\b|चाय\s*(?:की\s*)?(?:दुकान|स्टॉल)", message, re.I):
        title = _pick(lang, "చిన్న టీ వ్యాపారం కోసం రెండు మార్గాలు", "छोटे चाय कारोबार के दो तरीके", "Two ways to test a small tea business")
        reply = _pick(lang, "ముందుగా ఖర్చు చేయకుండా ఉదయం టీ కొనేవాళ్ల అవసరం అడగండి. ఈ ధరలు ఊహా ఉదాహరణలు మాత్రమే.", "पहले सुबह चाय खरीदने वालों से उनकी ज़रूरत पूछें, खर्च न करें। ये दाम सिर्फ़ उदाहरण हैं।", "Ask morning tea buyers what they need before spending. Any prices are hypothetical examples only.")
        raw_opts = [
            {
                "title": _pick(lang, "ఉదయం దుకాణాల వారితో టీ అవసరం తెలుసుకోవడం", "सुबह दुकानदारों से चाय की ज़रूरत पूछना", "Morning tea demand check with nearby shop workers"),
                "business_category": "food", "unit_label": _pick(lang, "కప్పు", "कप", "cup"),
                "why_it_fits": _pick(lang,"ముందుగా కొనేవాళ్లు ఉన్నారో అడగండి. కొత్త అద్దె లేదా సరుకు కొనడం అవసరం లేదు.","पहले संभावित खरीदारों से पूछें। नया किराया या सामान खरीदना ज़रूरी नहीं।","A no-spend customer check before any new rent or material purchase."),
                "startup_cost_inr": "0", "suggested_price_inr": "10", "suggested_unit_cost_inr": "6", "suggested_daily_units": 10,
                "first_three_steps": [
                    _pick(lang,"ఉదయం వచ్చే దుకాణాల వారిని వారు టీ ఎప్పుడు కొనుగోలు చేస్తారో అడగండి.","सुबह दुकानदारों से पूछें कि वे चाय कब खरीदते हैं।","Ask nearby shop workers when they usually buy tea."),
                    _pick(lang,"పాలు, టీ పొడి, చక్కెర, గ్యాస్, కప్పుల అసలు ధరలు రాసుకోండి.","दूध, चायपत्ती, चीनी, ईंधन और कप के असली दाम लिखें।","Write down actual milk, tea powder, sugar, fuel and cup prices."),
                    _pick(lang,"డిమాండ్, స్థలం, స్థానిక అనుమతులు నిర్ధారించే వరకు సరుకు కొనవద్దు.","माँग, जगह और स्थानीय अनुमति जाँचने तक सामान न खरीदें।","Do not buy stock until demand, selling place and local permissions are checked."),
                ],
            },
            {
                "title": _pick(lang, "ముందస్తు ఆర్డర్లతో చిన్న టీ ప్రయోగం", "पहले ऑर्डर पूछकर छोटा चाय परीक्षण", "Small tea trial after confirmed orders"),
                "business_category": "food", "unit_label": _pick(lang, "కప్పు", "कप", "cup"),
                "why_it_fits": _pick(lang,"టీ ఎవరు, ఎంత కావాలంటారో తెలుసుకున్న తర్వాతే ఖర్చు నిర్ణయించండి.","पहले जानें किसे कितनी चाय चाहिए, फिर खर्च तय करें।","Confirm the actual buyer and quantity before deciding any spending."),
                "startup_cost_inr": "0", "suggested_price_inr": "12", "suggested_unit_cost_inr": "7", "suggested_daily_units": 8,
                "first_three_steps": [
                    _pick(lang,"ఆసక్తి తెలిపిన వారిని టీ సమయం, పరిమాణం అడగండి.","रुचि दिखाने वालों से समय और मात्रा पूछें।","Ask interested buyers about time and quantity."),
                    _pick(lang,"ఖచ్చితమైన ధర, ఖర్చు మీరే చూసి రాయండి.","सही दाम और खर्च खुद जाँचकर लिखें।","Check and record your actual price and unit cost."),
                    _pick(lang,"అనుమతులు, అమ్మే స్థలం, చేతిలోని డబ్బు చూసిన తర్వాతే నిర్ణయం తీసుకోండి.","अनुमति, बेचने की जगह और उपलब्ध पैसे जाँचकर ही निर्णय लें।","Check permissions, selling place and available money before deciding."),
                ],
            },
        ]
    elif any(k in lower or k in message for k in ("mushroom", "మష్రూమ్", "పుట్టగొడుగు", "मशरूम")):
        title = _pick(lang, "మష్రూమ్ వ్యాపార మార్గాలు", "मशरूम बिज़नेस के विकल्प", "Mushroom Business Options")
        reply = _pick(
            lang,
            "తక్కువ స్థలంలో, తక్కువ పెట్టుబడితో ఆయిస్టర్ మష్రూమ్ సాగు మంచి అవకాశం. మీకు సురక్షితమైన బడ్జెట్‌తో 2 ఆచరణీయ మార్గాలు సిద్ధం చేశాను — నచ్చినదాన్ని ఎంచుకుని సేవ్ చేయండి.",
            "कम जगह और कम बजट में ऑयस्टर मशरूम की खेती अच्छा विकल्प है। मैंने आपके लिए सुरक्षित बजट के साथ 2 आसान रास्ते तैयार किए हैं — पसंदीदा चुनकर सेव करें।",
            "Oyster mushroom cultivation works well in small home spaces with modest capital. I've prepared 2 realistic local options with a safe home-reserve split — pick one and approve to save.",
        )
        raw_opts = [
            {
                "title": _pick(lang, "ఇంటి ఆయిస్టర్ మష్రూమ్ బ్యాగులు", "घर पर ऑयस्टर मशरूम बैग", "Home Oyster Mushroom Grow Bags"),
                "business_category": "food",
                "unit_label": "pack",
                "why_it_fits": _pick(
                    lang,
                    "25–30 బ్యాగులతో చిన్న గదిలో మొదలుపెట్టవచ్చు; నీరు, వరి గడ్డి చాలు.",
                    "25–30 बैग से छोटे कमरे में शुरू कर सकते हैं; कम खर्च में ताज़ी फसल।",
                    "Start with 25–30 grow bags in a cool room or shaded balcony; steady repeat local demand.",
                ),
                "startup_cost_inr": "3500",
                "suggested_price_inr": "90",
                "suggested_unit_cost_inr": "45",
                "suggested_daily_units": 8,
                "first_three_steps": [
                    _pick(lang, "స్థానిక KVK లేదా నమ్మదగిన విత్తన కేంద్రం నుండి స్పాన్ కొనండి.", "स्थानीय KVK या भरोसेमंद केंद्र से स्पॉन (बीज) लें।", "Buy quality spawn from your local KVK or verified supplier."),
                    _pick(lang, "ముందుగా 20 బ్యాగులతో 7–10 రోజుల పరీక్ష బ్యాచ్ వేయండి.", "पहले 20 बैग का छोटा ट्रायल बैच शुरू करें।", "Start a small 20-bag trial batch in a clean, humid corner."),
                    _pick(lang, "దగ్గరలోని కూరగాయల షాపులు, కుటుంబాలకు ముందుగా బుకింగ్ తీసుకోండి.", "पास की सब्ज़ी दुकानों और परिवारों से प्री-बुकिंग लें।", "Pre-book fresh 200g packs with nearby shops and apartments."),
                ],
            },
            {
                "title": _pick(lang, "మష్రూమ్ డ్రై ప్యాకెట్లు & పౌడర్", "सूखे मशरूम पैक और पाउडर", "Dried Mushroom Packs & Powder"),
                "business_category": "food",
                "unit_label": "pack",
                "why_it_fits": _pick(
                    lang,
                    "త్వరగా పాడుకావు, వారాంతపు మార్కెట్‌లకు మరియు ఆన్‌లైన్ ఆర్డర్లకు బాగుంటుంది.",
                    "जल्दी खराब नहीं होते, साप्ताहिक बाज़ार और लोकल स्टोर के लिए बढ़िया।",
                    "Longer shelf life reduces wastage compared to fresh packs and fits direct retail orders.",
                ),
                "startup_cost_inr": "3800",
                "suggested_price_inr": "150",
                "suggested_unit_cost_inr": "80",
                "suggested_daily_units": 6,
                "first_three_steps": [
                    _pick(lang, "తాజా మష్రూమ్‌లను శుభ్రంగా ఎండబెట్టి సీల్ ప్యాక్ చేయండి.", "ताज़े मशरूम को साफ़ सुखाकर सील पैक करें।", "Dry surplus harvest cleanly and pack in moisture-proof pouches."),
                    _pick(lang, "అమ్మకానికి ముందు మీ ఆహార వ్యాపారానికి ఏ నమోదు లేదా లైసెన్సు సరిపోతుందో అధికారికంగా చూసుకోండి.", "बिक्री से पहले आधिकारिक पोर्टल पर जाँचें कि आपके काम को कौन सा पंजीकरण या लाइसेंस चाहिए।", "Before selling, check which food registration or licence applies on the official FoSCoS portal."),
                    _pick(lang, "5 స్థానిక కిరాణా షాపుల్లో నమూనా ప్యాకెట్లు ఉంచండి.", "5 नज़दीकी किराना दुकानों पर सैंपल पैक दें।", "Place trial packs at 5 nearby kirana or organic stores."),
                ],
            },
        ]
    elif any(k in lower or k in message for k in ("cook", "food", "tiffin", "meal", "snack", "pickle", "వంట", "టిఫిన్", "ఆహార", "खाना", "टिफिन", "नाश्ता")):
        title = _pick(lang, "ఇంటి ఆహార వ్యాపార మార్గాలు", "घरेलू खाने के बिज़नेस विकल्प", "Home Food Business Options")
        reply = _pick(
            lang,
            "మీ వంట నైపుణ్యంతో ఇంటి పొదుపును సురక్షితంగా ఉంచుతూ మొదలుపెట్టే 3 ఉత్తమ మార్గాలను సిద్ధం చేశాను. నచ్చినదాన్ని ఎంచుకుని ఒక్క ట్యాప్‌తో సేవ్ చేయండి.",
            "आपके खाने के हुनर और घर की बचत को सुरक्षित रखते हुए मैंने 3 व्यावहारिक विकल्प तैयार किए हैं। एक चुनकर एक टैप में सेव करें।",
            "With your cooking skill and a safe reserve split protecting home savings, here are 3 realistic local food options. Pick one and approve to save.",
        )
        raw_opts = [
            {
                "title": _pick(lang, "రోజువారీ హోమ్ టిఫిన్ బాక్స్", "रोज़ाना होम टिफिन बॉक्स", "Daily Home Tiffin Box"),
                "business_category": "food",
                "unit_label": "meal",
                "why_it_fits": _pick(lang, "రోజూ వండే వంటలతోనే ఆఫీసులు, బ్యాచిలర్లకు స్థిరమైన ఆర్డర్లు.", "ऑफिस और छात्रों के लिए रोज़ाना पक्के ऑर्डर मिलते हैं।", "Uses your existing stove & vessels; predictable weekday pre-orders from nearby offices/students."),
                "startup_cost_inr": "3000",
                "suggested_price_inr": "100",
                "suggested_unit_cost_inr": "60",
                "suggested_daily_units": 12,
                "first_three_steps": [
                    _pick(lang, "పక్కింటి 5 మందికి 2 రకాల టిఫిన్ మెనూ పంపండి.", "पास के 5 परिवारों या दफ़्तरों को 2 आइटम मेन्यू भेजें।", "Share a simple 2-item weekday menu with 5 nearby contacts."),
                    _pick(lang, "అమ్మకానికి ముందు మీ ఆహార వ్యాపారానికి ఏ నమోదు లేదా లైసెన్సు సరిపోతుందో అధికారికంగా చూసుకోండి.", "बिक्री से पहले आधिकारिक पोर्टल पर जाँचें कि आपके काम को कौन सा पंजीकरण या लाइसेंस चाहिए।", "Before selling, check which food registration or licence applies on the official FoSCoS portal."),
                    _pick(lang, "ముందస్తు బుకింగ్ తీసుకోవడం వల్ల వృథా తగ్గుతుంది.", "पहले दिन ऑर्डर कन्फर्म करें ताकि खाना खराब न हो।", "Take evening pre-orders so food wastage stays near zero."),
                ],
            },
            {
                "title": _pick(lang, "సాయంత్రం స్నాక్స్ & ఇడ్లీ పిండి", "शाम के स्नैक्स और इडली बैटर", "Evening Snacks & Batter Packs"),
                "business_category": "food",
                "unit_label": "pack",
                "why_it_fits": _pick(lang, "రోజూ 2–3 గంటల సమయంతోనే ఎక్కువ ఆర్డర్లు, తక్కువ వృథా.", "रोज़ 2–3 घंटे काम करके अच्छी कमाई और कम बर्बादी।", "Needs just 2–3 hours a day and sells directly to neighbourhood families."),
                "startup_cost_inr": "2500",
                "suggested_price_inr": "60",
                "suggested_unit_cost_inr": "32",
                "suggested_daily_units": 15,
                "first_three_steps": [
                    _pick(lang, "తాజా ఇడ్లీ/దోస పిండి లేదా ఒక స్నాక్‌తో ప్రారంభించండి.", "एक ताज़ा बैटर या स्नैक पैक से शुरुआत करें।", "Start with one fast-moving fresh batter or evening snack."),
                    _pick(lang, "ప్యాకింగ్, తేదీ లేబుల్ స్పష్టంగా రాయండి.", "साफ़ पैकिंग और बनाने की तारीख़ ज़रूर लिखें।", "Use clean food-grade packs with date labels."),
                    _pick(lang, "మొదటి 7 రోజుల ఆర్డర్లను ఇక్కడే లెక్కించండి.", "पहले 7 दिन के ऑर्डर और खर्च यहीं लिखें।", "Track a 7-day trial before buying extra equipment."),
                ],
            },
            {
                "title": _pick(lang, "ఇంటి ఊరగాయలు & పొడులు", "घर के अचार और मसाले", "Homemade Pickles & Spice Powders"),
                "business_category": "food",
                "unit_label": "jar",
                "why_it_fits": _pick(lang, "ఎక్కువ రోజులు నిల్వ ఉంటాయి; వీకెండ్‌లో తయారుచేయవచ్చు.", "ज़्यादा दिन चलते हैं; छुट्टी के दिन बना सकते हैं।", "High shelf life lets you cook in batches on weekends with less daily rush."),
                "startup_cost_inr": "4000",
                "suggested_price_inr": "180",
                "suggested_unit_cost_inr": "95",
                "suggested_daily_units": 5,
                "first_three_steps": [
                    _pick(lang, "2 రకాల జార్లతో 10 బాటిల్స్ ట్రయల్ బ్యాచ్ చేయండి.", "2 फ्लेवर के 10 जार का छोटा ट्रायल बैच बनाएं।", "Make a 10-jar trial batch of your 2 best recipes."),
                    _pick(lang, "అమ్మకానికి ముందు మీ ఆహార వ్యాపారానికి ఏ నమోదు లేదా లైసెన్సు సరిపోతుందో అధికారికంగా చూసుకోండి.", "बिक्री से पहले आधिकारिक पोर्टल पर जाँचें कि आपके काम को कौन सा पंजीकरण या लाइसेंस चाहिए।", "Before selling, check which food registration or licence applies on the official FoSCoS portal."),
                    _pick(lang, "స్నేహితులు మరియు స్థానిక స్టోర్లలో ధరను పరీక్షించండి.", "दोस्तों और पास की दुकानों पर सही कीमत जाँचें।", "Test pricing with repeat customers and local shops."),
                ],
            },
        ]
    elif spoken_category(message) == "tuition" or _TEACH_SKILL.search(message) or any(k in lower or k in message for k in ("tuition", "tutor", "teach", "student", "coaching", "ట్యూషన్", "విద్యార్థు", "ट्यूशन", "छात्र")):
        title = _pick(lang, "గృహ ట్యూషన్ కేంద్రం ఎంపికలు", "होम ट्यूशन सेंटर के विकल्प", "Home Tuition Centre Options")
        reply = _pick(
            lang,
            "ఇంటి నుండే తక్కువ పెట్టుబడితో గృహ ట్యూషన్ కేంద్రం చాలా సురక్షితమైన ఎంపిక. FSSAI అవసరం లేదు; 8–12 విద్యార్థుల చిన్న బ్యాచ్‌లతో మొదలుపెట్టి ఒక్క ట్యాప్‌తో సేవ్ చేయండి.",
            "घर से कम खर्च में होम ट्यूशन सेंटर बहुत सुरक्षित विकल्प है। इसमें FSSAI की ज़रूरत नहीं है; 8–12 छात्रों के छोटे बैच से शुरुआत करें।",
            "A Home Tuition Centre is a low-risk, zero-FSSAI home business with strong neighbourhood demand. Pick your starter batch plan and approve to save.",
        )
        raw_opts = [
            {
                "title": _pick(lang, "గృహ ట్యూషన్ కేంద్రం (తరగతి 1–10)", "होम ट्यूशन सेंटर (कक्षा 1–10)", "Home Tuition Centre"),
                "business_category": "tuition",
                "unit_label": "student",
                "why_it_fits": _pick(
                    lang,
                    "వెంటనే ఇంట్లోనే ప్రారంభించవచ్చు; నెలకు ₹500–₹1,800 ఫీజులతో స్థిర ఆదాయం.",
                    "तुरंत घर से शुरू कर सकते हैं; ₹500–₹1,800/माह फीस से पक्की कमाई।",
                    "Start right from home with ₹500–₹1,800/month fee tiers and predictable monthly income.",
                ),
                "startup_cost_inr": "1500",
                "suggested_price_inr": "1000",
                "suggested_unit_cost_inr": "50",
                "suggested_daily_units": 10,
                "first_three_steps": [
                    _pick(lang, "తరగతి వారీ ఫీజులను (₹500–₹1,800/నెల) నిర్ణయించండి.", "कक्षा अनुसार फीस (₹500–₹1,800/माह) तय करें।", "Set clear monthly fee tiers (₹500–₹1,800/month)."),
                    _pick(lang, "3 రోజుల ఉచిత డెమో క్లాస్‌ను కాలనీ WhatsApp గ్రూపుల్లో ప్రకటించండి.", "3 दिन की मुफ़्त डेमो क्लास कॉलोनी WhatsApp ग्रुप में भेजें।", "Announce a 3-day FREE demo batch on colony WhatsApp groups."),
                    _pick(lang, "స్నేహితుడిని చేర్పిస్తే ₹100 రెఫరల్ తగ్గింపు ఇవ్వండి.", "दोस्त जोड़ने पर ₹100 रेफ़रल छूट दें।", "Offer a ₹100 referral discount for parents who bring a friend."),
                ],
            },
            {
                "title": _pick(lang, "గణితం & సైన్స్ స్పెషల్ బ్యాచ్ (తరగతి 6–10)", "गणित और विज्ञान स्पेशल बैच (कक्षा 6–10)", "Maths & Science Special Batch"),
                "business_category": "tuition",
                "unit_label": "student",
                "why_it_fits": _pick(
                    lang,
                    "ఎక్కువ ఫీజు (₹1,200–₹1,800/నెల) మరియు పరీక్షల సమయంలో ఎక్కువ డిమాండ్.",
                    "बेहतर फीस (₹1,200–₹1,800/माह) और परीक्षा में लगातार मांग।",
                    "Higher fee tier (₹1,200–₹1,800/month) focused on high-demand board subjects.",
                ),
                "startup_cost_inr": "2000",
                "suggested_price_inr": "1400",
                "suggested_unit_cost_inr": "60",
                "suggested_daily_units": 8,
                "first_three_steps": [
                    _pick(lang, "వారంకోసారి చిన్న టెస్ట్ మరియు తల్లిదండ్రులకు రిపోర్ట్ ప్లాన్ చేయండి.", "हर हफ्ते छोटा टेस्ट और अभिभावक रिपोर्ट दें।", "Run weekly practice tests with simple parent WhatsApp updates."),
                    _pick(lang, "సమీప పాఠశాలల దగ్గర 50 చిన్న పాంప్లెట్లు ఉంచండి.", "पास के स्कूलों के बाहर 50 छोटे पर्चे रखें।", "Distribute 50 simple A5 flyers near nearby schools and kiranas."),
                    _pick(lang, "నమ్మకం కోసం ఉచిత ఉద్యమ్ నమోదు (udyamregistration.gov.in) చేసుకోండి.", "भरोसे के लिए मुफ़्त उद्यम पंजीकरण करें।", "Optional: register free on udyamregistration.gov.in for bank credibility."),
                ],
            },
        ]
    elif any(k in lower or k in message for k in ("tailor", "stitch", "blouse", "saree", "కుట్టు", "బ్లౌజ్", "సైలై", "सिलाई", "ब्लाउज", "टेलर")):
        title = _pick(lang, "ఇంటి టైలరింగ్ మార్గాలు", "घरेलू सिलाई बिज़नेस के विकल्प", "Home Tailoring Options")
        reply = _pick(
            lang,
            "మీ కుట్టు నైపుణ్యం కోసం తక్కువ ఖర్చుతో మొదలయ్యే 2 మంచి మార్గాలు సిద్ధం చేశాను. నచ్చినదాన్ని ఎంచుకుని సేవ్ చేయండి.",
            "आपके सिलाई के हुनर के लिए कम खर्च वाले 2 अच्छे रास्ते तैयार हैं। पसंद का विकल्प चुनकर सेव करें।",
            "Here are 2 practical home-tailoring setups that keep your savings protected. Choose one and approve to save.",
        )
        raw_opts = [
            {
                "title": _pick(lang, "బ్లౌజ్ స్టిచింగ్ & ఆల్టరేషన్", "ब्लाउज सिलाई और अल्टरेशन", "Blouse Stitching & Alterations"),
                "business_category": "tailoring",
                "unit_label": "garment",
                "why_it_fits": _pick(lang, "దగ్గరి పరిసరాల్లో ఎప్పుడూ స్థిరమైన డిమాండ్ ఉంటుంది.", "आस-पड़ोस में साल भर लगातार काम मिलता है।", "Year-round repeat demand from neighbours with very low material risk."),
                "startup_cost_inr": "2500",
                "suggested_price_inr": "350",
                "suggested_unit_cost_inr": "90",
                "suggested_daily_units": 3,
                "first_three_steps": [
                    _pick(lang, "స్పష్టమైన రేట్ కార్డ్ తయారు చేసి WhatsApp లో పంచండి.", "साफ़ रेट कार्ड बनाकर WhatsApp पर भेजें।", "Create a clear rate card and share on neighbourhood WhatsApp."),
                    _pick(lang, "దారం, లైనింగ్ కోసం ముందుగానే 50% అడ్వాన్స్ తీసుకోండి.", "अस्तर और सामान के लिए 50% एडवांस लें।", "Collect a small advance for lining/fabric before cutting."),
                    _pick(lang, "PM విశ్వకర్మ అర్హతను తనిఖీ చేసుకోండి.", "पीएम विश्वकर्मा टूलकिट योजना की पात्रता जाँचें।", "Check PM Vishwakarma eligibility via your local CSC."),
                ],
            },
            {
                "title": _pick(lang, "స్కూల్ యూనిఫాం & చిన్న రిపేర్లు", "स्कूल यूनिफॉर्म और मरम्मत", "Uniform Alterations & Repairs"),
                "business_category": "tailoring",
                "unit_label": "job",
                "why_it_fits": _pick(lang, "వేగంగా పూర్తి చేసి రోజూ నగదు పొందవచ్చు.", "जल्दी पूरा होकर रोज़ाना नकद आमदनी मिलती है।", "Fast turnaround brings daily cash flow with minimal inventory."),
                "startup_cost_inr": "1500",
                "suggested_price_inr": "120",
                "suggested_unit_cost_inr": "25",
                "suggested_daily_units": 6,
                "first_three_steps": [
                    _pick(lang, "సమీప పాఠశాలలు, దుస్తుల షాపులతో మాట్లాడండి.", "पास की कपड़ा दुकानों और स्कूलों से बात करें।", "Partner with 2 nearby clothing shops for quick alterations."),
                    _pick(lang, "రెండింటికీ ఒకే రోజు డెలివరీ సమయం నిర్ణయించండి.", "एक ही दिन डिलीवरी का समय तय करें।", "Promise reliable same-day pickup for urgent hems/zips."),
                    _pick(lang, "రోజువారీ ఆదాయాన్ని ఇక్కడే నమోదు చేయండి.", "रोज़ की कमाई यहीं लिखें।", "Log every job here to see your true hourly earnings."),
                ],
            },
        ]
    else:
        # Universal option builder for ANY micro-business (dairy, kirana, crafts, repairs, etc.)
        clean_topic = message.strip()[:48]
        title = _pick(lang, "మీ వ్యాపార ఎంపికలు", "आपके बिज़नेस के विकल्प", "Tailored Business Options")
        reply = _pick(
            lang,
            "మీ ఆలోచనకు సరిపోయే విధంగా ఇంటి పొదుపును సురక్షితంగా ఉంచే 2 ఆచరణీయ మార్గాలను సిద్ధం చేశాను. నచ్చినదాన్ని ఎంచుకుని ఒక్క ట్యాప్‌తో సేవ్ చేయండి.",
            "आपके विचार के अनुसार और घर की बचत को सुरक्षित रखते हुए मैंने 2 व्यावहारिक रास्ते तैयार किए हैं। पसंद का विकल्प चुनकर सेव करें।",
            "I've shaped 2 practical starter options around your idea with a safe 60/40 home-reserve split. Pick one and approve to save it to My Business.",
        )
        inferred_cat = (
            "retail_vending"
            if any(k in lower or k in message for k in ("shop", "kirana", "store", "cart", "sell", "కిరాణా", "షాప్", "किराना", "दुकान"))
            else (
                "crafts"
                if any(k in lower or k in message for k in ("craft", "candle", "soap", "handmade", "art", "క్రాఫ్ట్", "शिल्प"))
                else (
                    "tuition"
                    if any(k in lower or k in message for k in ("tutor", "teach", "tuition", "class", "ట్యూషన్", "ट्यूशन"))
                    else (
                        "care_repair"
                        if any(k in lower or k in message for k in ("repair", "electric", "plumb", "salon", "beauty", "రిపేర్", "मरम्मत"))
                        else "custom"
                    )
                )
            )
        )
        raw_opts = [
            {
                "title": _pick(
                    lang,
                    f"చిన్న స్థాయి స్థానిక ప్రారంభం ({clean_topic})",
                    f"छोटा स्थानीय ट्रायल ({clean_topic})",
                    f"Small Local Starter: {clean_topic}",
                ),
                "business_category": inferred_cat,
                "unit_label": get_domain_pack(inferred_cat).unit_label,
                "why_it_fits": _pick(
                    lang,
                    "తక్కువ పెట్టుబడితో మొదలుపెట్టి 7 రోజుల్లో కస్టమర్ డిమాండ్ పరీక్షించవచ్చు.",
                    "कम निवेश में शुरू करके 7 दिन में असली ग्राहक मांग जाँच सकते हैं।",
                    "Low upfront risk — validate paying local demand in 7 days before buying big stock.",
                ),
                "startup_cost_inr": str(int(min(Decimal("4000"), max(Decimal("1500"), total_savings * Decimal("0.35"))))),
                "suggested_price_inr": "120",
                "suggested_unit_cost_inr": "65",
                "suggested_daily_units": 8,
                "first_three_steps": [
                    _pick(lang, "దగ్గరలోని 5–10 కస్టమర్లతో ధర, డిమాండ్ పరీక్షించండి.", "पास के 5–10 ग्राहकों से दाम और मांग जाँचें।", "Test price and real demand with 5–10 nearby buyers."),
                    _pick(lang, "ఇంటి పొదుపును తాకకుండా వ్యాపార బడ్జెట్‌లోనే కొనండి.", "घर की बचत अलग रखकर सिर्फ़ तय बजट में खरीदें।", "Buy initial supplies strictly inside your safe business budget."),
                    _pick(lang, "మొదటి 7 రోజుల లాభం మరియు ఖర్చు ఇక్కడే నమోదు చేయండి.", "पहले 7 दिन की बिक्री और खर्च यहीं लिखें।", "Track every sale and expense here for your first 7 days."),
                ],
            },
            {
                "title": _pick(
                    lang,
                    "ముందస్తు ఆర్డర్ల (ప్రీ-బుకింగ్) మోడల్",
                    "प्री-ऑर्डर (कम जोखिम) मॉडल",
                    "Pre-Order Low-Risk Model",
                ),
                "business_category": inferred_cat,
                "unit_label": get_domain_pack(inferred_cat).unit_label,
                "why_it_fits": _pick(
                    lang,
                    "ఆర్డర్ వచ్చిన తర్వాతే కొనుగోలు చేస్తాం కాబట్టి నష్టం, వృథా తక్కువ.",
                    "ऑर्डर पक्का होने पर ही सामान खरीदते हैं, इसलिए नुकसान का जोखिम कम।",
                    "Buy stock only after customer confirmation so cash stays safe and wastage drops.",
                ),
                "startup_cost_inr": str(int(min(Decimal("2500"), max(Decimal("1000"), total_savings * Decimal("0.25"))))),
                "suggested_price_inr": "150",
                "suggested_unit_cost_inr": "80",
                "suggested_daily_units": 6,
                "first_three_steps": [
                    _pick(lang, "WhatsApp లో చిన్న రేట్ కార్డ్ / జాబితా పంచండి.", "WhatsApp पर छोटा रेट कार्ड या सूची साझा करें।", "Share a simple offer list with price on local WhatsApp."),
                    _pick(lang, "పెద్ద ఆర్డర్లకు కొంత అడ్వాన్స్ తీసుకోండి.", "बड़े ऑर्डर के लिए थोड़ा एडवांस लें।", "Take a modest advance before buying custom materials."),
                    _pick(lang, "అవసరమైన ఉచిత ఉద్యమ్ నమోదు పూర్తి చేయండి.", "ज़रूरी मुफ्त उद्यम पंजीकरण पूरा करें।", "Complete free Udyam registration once orders repeat."),
                ],
            },
        ]

    options = []
    for i, opt in enumerate(raw_opts):
        verified = _verify_business_option(
            raw=opt, total_savings_hint=total_savings, lang=lang,
            state=state, area_type=area_type, idx=i,
            minimum_reserve=minimum_reserve, spending_cap=spending_cap,
        )
        if verified is not None:
            options.append(verified)
    return title, reply, options


def _parse_deterministic_profit_inputs(message: str) -> tuple[Decimal, Decimal, int] | None:
    if has_invalid_digit_money_token(message):
        return None
    quantities = list(_UNITS_RE.finditer(message))
    prices = list(_SELLING_PRICE_RE.finditer(message)) + list(_SELLING_PRICE_BACKWARD_RE.finditer(message))
    costs = list(_COST_PRICE_RE.finditer(message))
    if len(quantities) != 1 or len(costs) != 1 or len(prices) > 1:
        return None
    qty = quantities[0]
    units = exact_digit_rupees(qty.group(1))
    cost = exact_digit_rupees(costs[0].group(1))
    if prices:
        price = exact_digit_rupees(prices[0].group(1))
    else:
        # "15 packs ₹100, cost ₹60" binds an explicit currency price
        # immediately after the quantity and item; no arbitrary numeric roles.
        direct = re.match(r"\s*₹\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)(?![\d.,])", message[qty.end():])
        price = exact_digit_rupees(direct.group(1)) if direct else None
    if (units is None or not 1 <= units <= 100000 or units != units.to_integral_value()
            or price is None or price <= ZERO or cost is None or cost < ZERO):
        return None
    return price, cost, int(units)


_TEACH_SKILL = re.compile(r"\b(?:teach|tutor|teaching)\b|పాఠాలు|చదువు చెప్ప|లెక్కలు చెప్ప|బోధి|पढ़ा सक|पढ़ाती|पढ़ाता|गणित सिखा", re.I)
def _extract_flexible_money_drafts(
    *,
    message: str,
    founder_id: UUID | None,
    category: str,
    lang: str,
) -> list[dict[str, Any]]:
    if has_invalid_digit_money_token(message):
        return []
    if (reported := reported_transactions(message)) is not None:
        return reported[0]
    # 1. Reuse existing compiler extractor for mixed/compound transactions
    dummy_fid = founder_id or UUID("00000000-0000-0000-0000-000000000000")
    extracted = extract_spoken_drafts(
        transcript=message,
        founder_id=dummy_fid,
        business_category=category,
        clarification_answers={"purchase_status": "bought", "payment_status": "paid"}
        if _MONEY_VERB_RE.search(message)
        else {},
    )
    if extracted.status == "drafted" and extracted.drafts:
        return [
            {
                "action_type": d.action_type,
                "amount_inr": str(d.amount_inr),
                "item": str(d.items[0].get("item") if d.items else ""),
                "note": d.note,
                "counterparty_label": "",
            }
            for d in extracted.drafts
        ]

    # 2. Handle natural phrases like "spent ₹120 on milk" / "పాలు ₹120 ఖర్చు" / "दूध पर ₹120 खर्च"
    m_en = _SPENT_ITEM_RE.search(message)
    if m_en:
        amt = _safe_decimal(m_en.group(1))
        if amt is not None and amt > ZERO:
            return [
                {
                    "action_type": "expense",
                    "amount_inr": str(amt),
                    "item": m_en.group(2).strip()[:60],
                    "note": message.strip()[:120],
                    "counterparty_label": "",
                }
            ]
    m_on = _ON_ITEM_SPENT_RE.search(message)
    if m_on and _MONEY_VERB_RE.search(message) and not extract_pincode(message):
        amt = _safe_decimal(m_on.group(2))
        if amt is not None and amt > ZERO:
            return [
                {
                    "action_type": "expense",
                    "amount_inr": str(amt),
                    "item": m_on.group(1).strip()[:60],
                    "note": message.strip()[:120],
                    "counterparty_label": "",
                }
            ]
    m_ind = _TE_HI_EXPENSE_ITEM_RE.search(message)
    if m_ind and _MONEY_VERB_RE.search(message) and not extract_pincode(message):
        amt = _safe_decimal(m_ind.group(2))
        if amt is not None and amt > ZERO:
            act = (
                "udhaar_sale"
                if any(k in message for k in ("ఉధార్", "బాకీ", "उधार"))
                else (
                    "sale"
                    if any(k in message for k in ("అమ్మ", "వచ్చి", "बेच", "मिला", "मिली"))
                    else "expense"
                )
            )
            return [
                {
                    "action_type": act,
                    "amount_inr": str(amt),
                    "item": m_ind.group(1).strip()[:60],
                    "note": message.strip()[:120],
                    "counterparty_label": "",
                }
            ]
    return []


def _build_money_draft_proposals(
    *,
    raw_drafts: list[dict[str, Any]],
    founder_id: UUID | None,
    business_limit: Decimal,
    spent_so_far: Decimal,
    lang: str,
    budget_verified: bool = True,
) -> list[CoFounderMoneyDraftProposal]:
    expires_at = datetime.now(UTC) + timedelta(minutes=10)
    out: list[CoFounderMoneyDraftProposal] = []
    for entry in raw_drafts:
        if not isinstance(entry, dict):
            continue
        raw_type = str(entry.get("action_type") or "expense").strip().lower()
        act = raw_type if raw_type in _ALLOWED_ACTION_TYPES else "expense"
        amt = _safe_decimal(entry.get("amount_inr"))
        if amt is None or amt <= ZERO:
            continue
        action_id = f"cf_{'exp' if act == 'expense' else 'ord'}_{uuid4().hex[:8]}"
        item = str(entry.get("item") or "").strip()[:100]
        note = str(entry.get("note") or item or localize_action_type(act, lang)).strip()[:240]
        cp = str(entry.get("counterparty_label") or "").strip()[:100]
        preview_hash: str | None = None
        if founder_id is not None:
            bound = BoundPreviewPayload(
                founder_id=founder_id,
                action_id=action_id,
                action_type=act,
                expected_record_version=1,
                amount_inr=amt,
                items=[{"item": item}] if item else [],
                expires_at=expires_at,
            )
            preview_hash = compute_preview_hash(bound)
        warn = False
        over_by = ZERO
        warn_text: str | None = None
        if act == "expense" and not budget_verified:
            warn = True
            warn_text = _pick(lang,
                "మీ వ్యాపారానికి ఎంత డబ్బు అందుబాటులో ఉందో నిర్ధారించలేదు. ఖర్చు నమోదు చేసే ముందు చూసుకోండి.",
                "कारोबार के लिए उपलब्ध रकम की पुष्टि नहीं है। खर्च दर्ज करने से पहले जाँचें।",
                "The available business budget is not confirmed. Check it before recording this expense.")
        elif act == "expense":
            impact = check_capital_reserve_impact(
                business_limit=business_limit,
                spent_so_far=spent_so_far,
                proposed_expense=amt,
            )
            if impact.exceeds_business_limit:
                warn = True
                over_by = impact.over_limit_by_inr
                warn_text = _pick(
                    lang,
                    f"గమనిక: ఇది మీ ₹{business_limit} వ్యాపార బడ్జెట్‌ను ₹{over_by} మించిపోయింది.",
                    f"नोट: यह आपके ₹{business_limit} व्यापार बजट से ₹{over_by} अधिक है।",
                    f"Note: This exceeds your ₹{business_limit} safe business budget by ₹{over_by}.",
                )
        out.append(
            CoFounderMoneyDraftProposal(
                action_id=action_id,
                action_type=act,  # type: ignore[arg-type]
                localized_action_label=localize_action_type(act, lang),
                amount_inr=amt,
                item=item,
                note=note,
                counterparty_label=cp,
                expected_record_version=1,
                preview_hash=preview_hash,
                expires_at=expires_at,
                capital_reserve_warning=warn,
                over_limit_by_inr=over_by,
                warning_text=warn_text,
            )
        )
    return out


_START_BUSINESS_INTENT_RE = re.compile(
    r"\b(?:start|open|launch)\s+(?:a\s+|my\s+|own\s+|with\s+)?"
    r"(?:business|mushroom|tuition|tiffin|food|tailor(?:ing)?|shop|trading|tea\s+stall)"
    r"|\bhelp\s+me\s+start\b|వ్యాపారం\s+మొదలు|టీ\s*(?:స్టాల్|దుకాణం)\s*(?:పెట్ట|మొదలు|ప్రారంభించ)|\btea\s+stall\s+(?:pettali|pettalanukuntunnaanu|pettalanukuntunnanu)\b|बिज़?नेस\s+शुरू|कारोबार\s+शुरू", re.I
)
# Prospective business questions aren't completed ledger entries. The
# compiler still holds these utterances; only the read-only guidance router
# may classify them separately. A past sale/purchase/receipt always stays on
# the ordinary accounting hold path.
_PROSPECTIVE_COST_CUE = re.compile(
    r"ఎక్కడ\s*మొదలు|మొదలు\s*పెట్టాలి|ఏ\s*ఖర్చులు?\s*చూడాలి|అమ్మడానికి|"
    r"ముందుగా.{0,45}(?:చూడాలి|తెలుసుకోవాలి|అడగాలి)|"
    r"\b(?:how (?:do|can|should) i (?:start|sell)|what costs? should i (?:check|consider)|before (?:starting|selling))\b|"
    r"बेचने से पहले|कौन से खर्च|कैसे शुरू", re.I,
)
_COMPLETED_MONEY_ASSERTION = re.compile(
    r"అమ్మాను|అమ్మాము|అమ్మేశాను|కొన్నాను|చెల్లించాను|వచ్చాయి|వచ్చింది|ఖర్చు\s*(?:అయ్యింది|అయింది|చేశాను)|"
    r"\b(?:sold|spent|bought|paid|received|earned|ammanu|ammaanu|konnanu|konnaanu|pettanu)\b|"
    r"बेचा|खरीदा|चुकाया|मिला", re.I,
)


def _prospective_cost_question(text: str) -> bool:
    return bool(_PROSPECTIVE_COST_CUE.search(text) and not _COMPLETED_MONEY_ASSERTION.search(text))


_OFFICE_CUE_RE = re.compile(
    r"\b(nearest\s+office|local\s+office|where\s+to\s+go|office\s+address|dic\b|csc\b|"
    r"meeseva|mee\s*seva|lead\s+bank|branch\s+address|rseti|office)\b|"
    r"(ఆఫీసు|ఆఫీస్|ఆఫీసులు|కార్యాలయ|మీ-సేవ|మీసేవ|చిరునామా|ఎక్కడికి\s*వెళ్లాలి)|"
    r"(ऑफिस|कार्यालय|पता|कहाँ\s*जाएँ|मी-सेवा)",
    re.IGNORECASE,
)
_PIN_ANSWER = re.compile(
    r"(?:my\s+|నా\s+|मेरा\s+)?(?:(?:pin(?:\s*code)?|పిన్(?:\s*కోడ్)?|पिन(?:\s*कोड)?)\s*(?:is|है|:)?\s*)?"
    r"[1-9]\d{5}(?:\s*है)?[.!।]?", re.I
)


_NEGATED_LOAN_RE = re.compile(
    r"\b(?:not\s+a\s+loan|no\s+loan|don['’]?t\s+want\s+(?:a\s+)?loan|without\s+(?:a\s+)?loan|"
    r"loan\s+(?:vaddu|kaadu|kadu|nahi|nahin)(?:\s+chahiye)?|no\s+funding|not\s+funding)\b|"
    r"(?:లోన్|రుణం)\s*(?:వద్దు|కాదు)|(?:लोन|ऋण)\s*(?:नहीं|मत)",
    re.IGNORECASE,
)
_BUYER_FOCUS_RE = re.compile(
    r"\b(?:existing\s+(?:buyer|customer)s?|my\s+(?:buyer|customer)s?|regular\s+(?:buyer|customer)s?|"
    r"buyers?|customers?|konugoludar(?:u|ulu)?|grahak(?:on)?)\b|"
    r"(?:కస్టమర్|కొనుగోలుదారు|గ్రాహక్|ग्राहक|खरीदार)",
    re.IGNORECASE,
)
_WORK_SELL_PATTERNS: tuple[tuple[str, str], ...] = (
    # English: "work in Kurnool, sell in Vijayawada" / "operating in Warangal and selling in Hyderabad"
    (
        r"\b(?:work|operate|operating|prepare|preparing|make|making|produce|producing)\s+(?:in|from|at)\s+"
        r"([A-Za-z][A-Za-z .'-]{1,40}?)(?=\s*(?:,|;|\band\b|\bbut\b|\bsell|\bdeliver|\bwhile\b|$))",
        "work",
    ),
    (
        r"\b(?:sell|selling|supply|supplying|deliver|delivering)\s+(?:in|to|at)\s+"
        r"([A-Za-z][A-Za-z .'-]{1,40}?)(?=\s*(?:,|;|\.|!|\band\b|\bbut\b|\bwork|\bprepare|\bmake|$))",
        "sell",
    ),
    # Telugu Roman: "Kurnool lo prepare chesi Vijayawada lo sell chesta"
    (
        r"\b([A-Za-z][A-Za-z'-]{1,30})\s+lo\s+(?:prepare|make|work|chey|chesi|tayar)",
        "work",
    ),
    (
        r"\b([A-Za-z][A-Za-z'-]{1,30})\s+lo\s+(?:sell|amma|ammuta|supply|deliver|chesta)",
        "sell",
    ),
    # Hindi Roman: "Markapuram mein banakar Vijayawada mein bechna hai"
    (
        r"\b([A-Za-z][A-Za-z'-]{1,30})\s+me(?:in)?\s+(?:bana(?:kar|na|ke)?|kaam|taiyar)",
        "work",
    ),
    (
        r"\b([A-Za-z][A-Za-z'-]{1,30})\s+me(?:in)?\s+(?:bech(?:na|kar|ta|ti|unga|ungi)?|supply|deliver)",
        "sell",
    ),
)
_NOISE_PLACE_WORDS = frozenset({"my", "our", "the", "a", "an", "home", "this", "that", "here", "there"})


def is_negated_loan_request(text: str) -> bool:
    return bool(_NEGATED_LOAN_RE.search(text or ""))


def _clean_place(raw: str) -> str | None:
    cleaned = re.sub(r"\s+", " ", (raw or "").strip(" ,.;:!?"))
    if not cleaned or len(cleaned) < 2:
        return None
    if cleaned.lower() in _NOISE_PLACE_WORDS:
        return None
    return cleaned


def extract_work_and_sell_places(message: str) -> ExtractedScopeInfo | None:
    """Deterministically separate work/prepare vs sell/deliver places without collapsing districts."""
    text = (message or "").strip()
    if not text:
        return None
    work_place: str | None = None
    sell_place: str | None = None
    for pattern_str, role in _WORK_SELL_PATTERNS:
        m = re.search(pattern_str, text, re.IGNORECASE)
        if not m:
            continue
        candidate = _clean_place(m.group(1))
        if candidate is None:
            continue
        if role == "work" and work_place is None:
            work_place = candidate
        elif role == "sell" and sell_place is None:
            sell_place = candidate

    negated_loan = is_negated_loan_request(text)
    buyer_focus = bool(_BUYER_FOCUS_RE.search(text))
    if work_place is None and sell_place is None and not negated_loan:
        return None
    cross_jurisdiction = bool(
        work_place and sell_place and work_place.lower() != sell_place.lower()
    )
    return ExtractedScopeInfo(
        work_place=work_place,
        sell_place=sell_place,
        cross_jurisdiction=cross_jurisdiction,
        negated_loan=negated_loan,
        buyer_focus=buyer_focus,
    )


def _office_request(text: str, history=()) -> bool:
    if _OFFICE_CUE_RE.search(text):
        return True
    last = next((h for h in reversed(history) if h.role == "assistant"), None)
    return bool(last and _PIN_ANSWER.fullmatch(text.strip())
                and (last.intent in {"check_schemes", "locate_office"} or _OFFICE_CUE_RE.search(last.text)))


_DOC_CUE_RE = re.compile(
    r"\b(pdf|loan\s+note|project\s+note|project\s+report|registration\s+kit|"
    r"prep\s+sheet|printout|printable|download\s+pdf|action\s+packet|dpr)\b|"
    r"(పీడీఎఫ్|ప్రాజెక్ట్\s*నోట్|పత్రం\s*డౌన్‌లోడ్)|"
    r"(पीडीएफ|लोन\s*नोट|प्रोजेक्ट\s*नोट|प्रिंट)",
    re.IGNORECASE,
)
_PLAYBOOK_CUE_RE = re.compile(
    r"\b(tuition\s+fees?|teaching\s+fees?|lesson\s+fees?|pricing|price\s+my|how\s+much\s+to\s+charge|attract|"
    r"get\s+students|more\s+students|get\s+customers|more\s+customers|find\s+customers|"
    r"clients|marketing|whatsapp\s+pitch|pamphlet|flyer|promote|grow\s+my|playbook|"
    r"set\s+tuition|set\s+prices?)\b|"
    r"(ఫీజు|ధరలు\s*ఎలా|విద్యార్థు|కస్టమర్|ప్రచార|పాంప్లెట్|మార్కెటింగ్)|"
    r"(फीस|कीमत\s*कैसे|छात्र|ग्राहक|प्रचार|पर्चे|मार्केटिंग)",
    re.IGNORECASE,
)
_REG_FEE_RE = re.compile(
    r"\b(?:registration|fssai|application|loan|licen[cs]e)\s+(?:fees?|charges?)\b|"
    r"(?:నమోదు|లైసెన్స్|రుణ)\s*(?:ఫీజు|రుసుము)|(?:पंजीकरण|लोन|आवेदन|लाइसेंस)\s*(?:की\s*)?(?:फीस|शुल्क)",
    re.IGNORECASE,
)
_LOAN_DOC_RE = re.compile(
    r"\b(loan|mudra|pmmy|svanidhi|emi|bank|project\s+note|dpr)\b|"
    r"(రుణ|లోన్|బ్యాంక్|लोन|ऋण|बैंक)",
    re.IGNORECASE,
)
_SCHEME_CUE_RE = re.compile(
    r"\b(scheme|schemes|license|licence|gst|fssai|udyam|mudra|svanidhi|vishwakarma|loan)\b|"
    r"(పథక|లైసెన్స్|రుణ|योजना|लाइसेंस|लोन|ऋण)",
    re.IGNORECASE,
)
_STAGE_ORDER: tuple[CoFounderWorkflowStage, ...] = (
    "S1_IDEA_SETUP",
    "S2_PRICING_FEES",
    "S3_GET_CUSTOMERS",
    "S4_PAPERWORK_OFFICE",
    "S5_DAILY_RUN",
)


def _merge_completed_stages(
    existing: list[CoFounderWorkflowStage],
    additions: list[CoFounderWorkflowStage],
) -> list[CoFounderWorkflowStage]:
    seen = set(existing) | set(additions)
    return [s for s in _STAGE_ORDER if s in seen]


def _stage_for_intent(intent: CoFounderIntent, message: str = "") -> CoFounderWorkflowStage:
    if intent == "explore_business":
        return "S1_IDEA_SETUP"
    if intent == "plan_profit":
        return "S2_PRICING_FEES"
    if intent == "business_playbook_guide":
        lower = message.lower()
        if any(
            k in lower
            for k in (
                "attract",
                "student",
                "customer",
                "marketing",
                "whatsapp",
                "విద్యార్థు",
                "కస్టమర్",
                "ग्राहक",
                "छात्र",
            )
        ):
            return "S3_GET_CUSTOMERS"
        return "S2_PRICING_FEES"
    if intent in ("check_schemes", "locate_office", "generate_document"):
        return "S4_PAPERWORK_OFFICE"
    if intent in ("record_money", "scan_bill"):
        return "S5_DAILY_RUN"
    return "S1_IDEA_SETUP"


_RAW_TOKEN = re.compile(r"[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+")
_ID_SOLICITATION = re.compile(
    r"(?:aadhaar|aadhar|pan)\s*(?:card\s*)?(?:no\.?|number)|"
    r"(?:आधार|पैन)\s*(?:कार्ड\s*)?(?:नंबर|संख्या)|"
    r"(?:ఆధార్|పాన్)\s*(?:కార్డు\s*)?(?:నంబరు|నంబర్|సంఖ్య)", re.I,
)


# Match only standalone Latin runs. Native suffixes (e.g. PDFకి or PDFमें)
# are fine, but terms adjacent to ASCII letters, digits or '_' are not tokens.
_ALLOWED_LATIN_TERMS = re.compile(
    r"(?<![A-Za-z0-9_])(?:PDF|GST|FSSAI|CSC|PIN|EMI|SHG|RSETI|PMMY|Udyam|WhatsApp)(?![A-Za-z0-9_])",
    re.IGNORECASE | re.ASCII,
)
_UNCHECKED_OUTCOME = re.compile(
    r"\b(?:you\s+(?:are|already)\s+(?:eligible|approved|registered|exempt)|"
    r"you\s+(?:qualify|are\s+entitled)|(?:loan|grant|benefit|profit|approval)\s+(?:is\s+)?guaranteed|"
    r"guaranteed\s+(?:loan|grant|benefit|profit|approval)|no\s+(?:gst|licen[cs]e)\s+(?:is\s+)?required|"
    r"(?:(?:i|we)\s+(?:have\s+)?|(?:i|we)[\x27’]ve\s+)(?:saved|submitted|registered|filed|approved)|(?:has|have|was|were)\s+(?:already\s+)?been\s+(?:saved|submitted|registered|filed|approved)|"
    r"(?:confirmed|verified)\s+(?:street\s+)?(?:address|opening\s+hours)|"
    r"(?:office|bank)\s+(?:opens|closes)\s+at)\b"
    r"|(?:మీరు\s+అర్హులు|ఆమోదం\s+ఖాయం|తప్పకుండా\s+లోన్|నమోదు\s+పూర్తయింది|సేవ్\s+చేశాను|దరఖాస్తు\s+పంపాను)"
    r"|(?:आप\s+पात्र\s+हैं|पक्की\s+मंज़ूरी|मंज़ूरी\s+मिल\s+गई|आपका\s+लोन\s+पक्का|"
    r"पंजीकरण\s+हो\s+गया|आवेदन\s+जमा\s+हो\s+गया|सेव\s+कर\s+दिया)"
    r"|(?:(?:GST|जीएसटी)\s+(?:देना|लेना|पंजीकरण)\s+ज़रूरी\s+नहीं|(?:GST|జీఎస్టీ)\s+అవసరం\s+లేదు)", re.I
)

_SPEND_DIRECTIVE = re.compile(
    r"\b(?:buy|purchase|pay|spend|invest|go\s+ahead\s+and\s+order)\b"
    r"|(?:కొనండి|కొనేయండి|చెల్లించండి|ఖర్చు\s*పెట్టండి|పెట్టుబడి\s*పెట్టండి)"
    r"|(?:ख़?रीदें|ख़?रीद\s+लीजिए|भुगतान\s+करें|खर्च\s+करें|निवेश\s+करें)", re.I
)


def _script_clean(value: object, lang: str) -> bool:
    if not isinstance(value, str) or not value.strip() or len(value) > 1000:
        return False
    if _RAW_TOKEN.search(value) or contains_private_id(value) or _ID_SOLICITATION.search(value):
        return False
    ranges = {"te": (0x0C00, 0x0C7F), "hi": (0x0900, 0x097F)}
    if lang == "en":
        letters = [c for c in value if c.isalpha()]
        return bool(letters) and all(c.isascii() for c in letters)
    remaining = _ALLOWED_LATIN_TERMS.sub("", value)
    letters = [c for c in remaining if c.isalpha()]
    lo, hi = ranges.get(lang, (0, 0))
    return bool(letters) and all(lo <= ord(c) <= hi for c in letters)


def _reply_numeric_evidence(
    intent: str, proposal: CoFounderProposal | None, fallback: str,
) -> str:
    """Numerals in IDs, URLs, raw suggestions and provider prose are not facts."""
    bits = [fallback]
    if proposal is None:
        return fallback
    if intent == "explore_business":
        for option in proposal.business_options:
            bits.extend(str(v) for v in (
                option.startup_cost_inr, option.recommended_total_savings_inr,
                option.recommended_home_reserve_inr, option.recommended_business_budget_inr,
                option.expected_daily_profit_min_inr, option.expected_daily_profit_max_inr,
                option.suggested_price_inr, option.suggested_unit_cost_inr, option.suggested_daily_units,
            ))
    elif intent == "check_schemes":
        bits.extend(scheme.summary for scheme in proposal.schemes
                    if scheme.outcome == "applicable" and scheme.matched_tier)
    elif intent == "generate_document" and proposal.document_packet:
        packet = proposal.document_packet
        bits.extend(str(v) for v in (packet.pincode, packet.startup_budget_inr,
            packet.safe_reserve_inr, packet.daily_profit_inr, packet.monthly_profit_inr,
            packet.safe_monthly_emi_inr))
    elif intent == "locate_office" and proposal.office_locator:
        bits.append(proposal.office_locator.pincode)
    elif intent not in {"explore_business", "check_schemes", "generate_document", "locate_office"}:
        bits.append(proposal.model_dump_json())
    return " ".join(bits)


def _decimal_tokens(source: str) -> set[Decimal]:
    out = set()
    for n in _NUMBER_TOKEN_RE.findall(source):
        try:
            amount = Decimal(n.replace(",", ""))
        except ArithmeticError:
            continue
        if amount.is_finite():
            out.add(amount)
    return out


def _prefer_llm_reply(
    llm_data: dict[str, Any] | None, *, lang: str, intent: str, fallback: str,
    proposal: CoFounderProposal | None,
    business_category: str | None = None,
) -> str:
    """llm_data exists only for a successful, non-mock structured model call."""
    # A curated address certifies neither local eligibility nor fees or training.
    # Office navigation uses the same deterministic reply even if the model offers prose.
    if intent == "locate_office" or (intent == "plan_profit" and proposal is not None and proposal.profit_plan is not None):
        llm_data = None
    raw = (llm_data or {}).get("assistant_reply")
    forbidden_hit = False
    if raw and business_category:
        try:
            pack = get_domain_pack(business_category)
            forbidden_hit = contains_forbidden_terms(pack, raw)
        except KeyError:
            forbidden_hit = False
    planning_only = intent == "explore_business"
    if (not forbidden_hit and llm_data and llm_data.get("intent") == intent and _script_clean(raw, lang)
            and not _UNCHECKED_OUTCOME.search(raw)
            and not (planning_only and _SPEND_DIRECTIVE.search(raw))):
        numbers = _decimal_tokens(raw)
        evidence = _reply_numeric_evidence(intent, proposal, fallback)
        if numbers <= _decimal_tokens(evidence) and not (planning_only and numbers):
            result = raw.strip()
            if planning_only:
                # Keep the funding caveat even if the model's wording is fluent.
                return result if result == fallback else f"{result} {fallback}"
            return result
    if _script_clean(fallback, lang):
        return fallback
    # Some legacy localized labels include Latin-brand names. Use a native
    # sentence, not a mutilated proper name or a raw technical token.
    templates = {
        "explore_business": ("మీకు సరిపోయే వ్యాపార మార్గాలను కింద చూడండి.", "नीचे अपने काम के विकल्प देखें।"),
        "plan_profit": ("మీరు ఇచ్చిన వివరాలతో లాభ అంచనాను లెక్కించాను.", "आपके दिए आँकड़ों से मुनाफे का अनुमान निकाला है।"),
        "record_money": ("ఈ వివరాలను తనిఖీ చేయండి. మీరు ఆమోదించే వరకు నమోదు చేయను.", "ये विवरण जाँच लें। आपकी मंज़ूरी तक कुछ दर्ज नहीं होगा।"),
        "check_schemes": ("కింద ఉన్న పథకాల షరతులను చూడండి. తుది అర్హతను సంబంధిత కార్యాలయం నిర్ధారిస్తుంది.", "नीचे योजनाओं की शर्तें देखें। अंतिम पात्रता संबंधित कार्यालय तय करेगा।"),
        "business_playbook_guide": ("ధరలు, లాభ అంచనా, కొత్త కస్టమర్లను చేరుకునే పద్ధతులు కింద ఉన్నాయి.", "नीचे कीमतें, मुनाफे का अनुमान और नए ग्राहक जोड़ने के तरीके हैं।"),
        "locate_office": ("మీ ప్రాంతానికి సంబంధించిన కార్యాలయ వివరాల కోసం కింద చూడండి.", "अपने इलाके के कार्यालय की जानकारी नीचे देखें।"),
        "generate_document": ("ప్రింట్ తీసుకోడానికి సిద్ధమైన పత్రాన్ని కింద చూడండి.", "छापने के लिए तैयार पत्र नीचे देखें।"),
        "scan_bill": ("బిల్లును చదవడానికి కింద ఉన్న సూచనలను అనుసరించండి.", "बिल पढ़ने के लिए नीचे दिए निर्देश देखें।"),
    }
    te, hi = templates.get(intent, ("మీకు కావలసిన సహాయం గురించి ఇంకొంచెం చెప్పండి.", "बताएँ आपको किस बात में मदद चाहिए।"))
    return _pick(lang, te, hi, "See the checked details below, or clarify your request.")


def _format_history_for_prompt(history: list[CoFounderHistoryTurn]) -> str:
    if not history:
        return "None (first turn)."
    lines: list[str] = []
    for item in history[-6:]:
        role = "Founder" if item.role == "user" else "Co-Founder"
        meta = f" [intent={item.intent}, stage={item.stage}]" if (item.intent or item.stage) else ""
        lines.append(f"- {role}{meta}: {item.text.strip()[:220]}")
    return "\n".join(lines)


async def _build_document_packet_proposal(
    *,
    doc_type: str,
    business_key: str,
    business_title: str,
    business_category: str,
    startup_budget_inr: Decimal,
    safe_reserve_inr: Decimal,
    pincode: str | None,
    state: str | None,
    lang: str,
    area_type: AreaType | None = None,
    pricing_snapshot_price: Decimal | None = None,
    pricing_snapshot_cost: Decimal | None = None,
    pricing_snapshot_units: int | None = None,
) -> CoFounderDocumentPacketProposal:
    resolved_type = "loan_project_note" if doc_type == "loan_project_note" else "registration_prep_kit"
    daily_profit, monthly_profit, sell, unit_cost, units, _over_limit = note_figures(
        key=business_key, category=business_category, budget=startup_budget_inr, state=state or "",
        price=pricing_snapshot_price, cost=pricing_snapshot_cost, units=pricing_snapshot_units,
    )
    safe_emi = quantize_inr(max(ZERO, monthly_profit) * Decimal("0.30"))

    office_summary = _pick(
        lang,
        "మీ 6 అంకెల పిన్ కోడ్ (ఉదా: 500020, 110001, 400001, 504293, 271831, 823001) ఇస్తే ఏ కార్యాలయాన్ని సంప్రదించాలో చెబుతాను. వెళ్లే ముందు చిరునామా నిర్ధారించుకోండి.",
        "अपना 6 अंकों का पिन कोड (जैसे 500020, 110001, 400001, 504293, 271831, 823001) बताएं तो संबंधित कार्यालय खोज सकते हैं। जाने से पहले पता पक्का करें।",
        "Share your 6-digit PIN code (e.g., 500020, 110001, 400001, 504293, 271831, 823001) to find an office to contact; confirm its address before travelling.",
    )
    counter_script = ""
    resolved_state = state
    if pincode:
        loc = await resolve_pincode_offices(
            pincode=pincode,
            business_category=business_category,
            business_title=business_title,
            goal="loan" if resolved_type == "loan_project_note" else "registration",
            language_code=lang, area_type_hint=area_type,
        )
        resolved_state = get_confirmed_pincode_state(pincode) or state
        area_type = loc.area_type if pincode in CURATED_PINCODES else area_type
        counter_script = loc.counter_script
        if loc.offices:
            top = loc.offices[0]
            phone_part = f" · Tel: {top.phone}" if top.phone else ""
            office_summary = f"{top.name} — {top.address}{phone_part}"
    else:
        counter_script = _pick(
            lang,
            f"నమస్కారం, {business_title} కోసం నేను నా ప్రింటెడ్ ప్యాకెట్‌తో వచ్చాను — దయచేసి ముద్ర లోన్ లేదా ఉచిత ఉద్యమ్ నమోదులో సహాయం చేయండి.",
            f"नमस्ते, मैं {business_title} के प्रिंटेड पैकेट के साथ आया/आई हूँ — कृपया मुद्रा लोन या मुफ़्त उद्यम पंजीकरण में मदद करें।",
            f"Hello, I have my printed packet for {business_title} — please guide me on Mudra Shishu loan or free Udyam registration.",
        )

    if resolved_type == "loan_project_note":
        title = _pick(lang, "బ్యాంక్ / ముద్ర లోన్ ప్రాజెక్ట్ నోట్ PDF", "बैंक / मुद्रा लोन प्रोजेक्ट नोट PDF", "Bank / Mudra Loan Project Note PDF")
        subtitle = _pick(
            lang,
            "లాభం అంచనా, నెలవారీ వాయిదా ఉదాహరణ, సంప్రదించాల్సిన కార్యాలయం. ఇది రుణ ఆమోదం కాదు.",
            "मुनाफे का अनुमान, मासिक किस्त का उदाहरण और संपर्क कार्यालय। यह ऋण मंज़ूरी नहीं है।",
            "Printable note with projected profit, an illustrative EMI marker, and an office referral. This is not a loan approval.",
        )
        portal_label = _pick(lang, "ముద్ర రుణం: ప్రభుత్వ వివరాలు", "मुद्रा ऋण: सरकारी जानकारी", "Official PMMY / MUDRA information")
        portal_url = PMMY_INFO_URL
        scam_warning = _pick(
            lang,
            "హెచ్చరిక: ప్రభుత్వ లోన్ దరఖాస్తు కోసం ఎవరికీ ముందస్తు కమీషన్ లేదా ఏజెంట్ ఫీజు చెల్లించకండి.",
            "चेतावनी: सरकारी लोन आवेदन के लिए किसी को भी एडवांस कमीशन या एजेंट फीस न दें।",
            "Warning: Never pay upfront commissions or broker fees for Mudra / PM SVANidhi loans.",
        )
        checklist = [
            _pick(lang, "వ్యక్తిగత ప్రభుత్వ ID / eKYC: [ఒరిజినల్ నేరుగా బ్యాంకుకు తీసుకెళ్లండి]", "व्यक्तिगत सरकारी ID / eKYC: [ओरिजिनल साथ ले जाएँ]", "Personal Govt ID / eKYC: [Carry original to Bank — do not enter online]"),
            _pick(lang, "2 పాస్‌పోర్ట్ ఫోటోలు మరియు చివరి 6 నెలల బ్యాంక్ పాస్‌బుక్", "2 पासपोर्ट फोटो और पिछले 6 महीने की बैंक पासबुक", "2 passport photos & last 6 months bank passbook"),
            _pick(lang, "ఈ ప్రింటెడ్ లోన్ ప్రాజెక్ట్ నోట్", "यह प्रिंटेड लोन प्रोजेक्ट नोट", "This printed Loan Project Note"),
        ]
    else:
        title = _pick(lang, "నమోదుకు సిద్ధత పత్రం", "पंजीकरण की तैयारी का पत्र", "Registration preparation kit")
        subtitle = _pick(
            lang,
            "CSC / మీ-సేవ ఆపరేటర్ కోసం పూర్తిగా సిద్ధమైన ఫారం వివరాలు & చెక్‌లిస్ట్.",
            "CSC / मी-सेवा ऑपरेटर के लिए तैयार फ़ॉर्म विवरण और चेकलिस्ट।",
            "Pre-filled operator prep sheet for CSC / MeeSeva with official .gov.in URLs & checklist.",
        )
        if business_category == "food":
            portal_label = "FoSCoS (official registration and licence portal)"
            portal_url = "https://foscos.fssai.gov.in"
        else:
            portal_label = "udyamregistration.gov.in (Free)"
            portal_url = "https://udyamregistration.gov.in"
        scam_warning = _pick(
            lang,
            "హెచ్చరిక: ఉద్యమ్ నమోదు 100% ఉచితం — .gov.in కాకుండా ఏ ప్రైవేట్ వెబ్‌సైట్‌కూ డబ్బు చెల్లించవద్దు.",
            "चेतावनी: उद्यम पंजीकरण 100% मुफ़्त है — .gov.in के अलावा किसी निजी वेबसाइट पर पैसे न दें।",
            "Warning: Udyam Registration is 100% FREE on udyamregistration.gov.in — avoid paid lookalike sites.",
        )
        checklist = [
            _pick(lang, "వ్యక్తిగత ప్రభుత్వ ID / eKYC: [ఒరిజినల్ నేరుగా CSC కు తీసుకెళ్లండి]", "व्यक्तिगत सरकारी ID / eKYC: [ओरिजिनल साथ ले जाएँ]", "Personal Govt ID / eKYC: [Carry original to CSC — do not enter online]"),
            _pick(lang, "వ్యాపార పేరు, పని చిరునామా & ప్రారంభ పెట్టుబడి వివరాలు", "व्यापार नाम, कार्य पता और शुरुआती बजट विवरण", "Business name, locality address & startup investment"),
            *([_pick(lang, "ఆహార పదార్థాల జాబితా, తగిన నమోదు లేదా లైసెన్సు చూడండి.", "खाद्य पदार्थों की सूची रखें और सही लाइसेंस या पंजीकरण की जाँच करें।", "Food only: check the applicable FSSAI registration or licence in FoSCoS.")] if business_category == "food" else []),
        ]

    privacy_notice = _pick(
        lang,
        "గోప్యతా భద్రత: సహాయక్ ఏఐ మీ వ్యక్తిగత ID నంబర్లను ఎక్కడా అడగదు, సేవ్ చేయదు లేదా PDF లో ముద్రించదు.",
        "गोपनीयता सुरक्षा: हम कभी भी आपके निजी सरकारी ID नंबर नहीं पूछते, सेव करते या PDF में छापते हैं।",
        "Privacy guarantee: SahayakAI never asks for, stores, or prints personal government ID numbers in DB or PDFs.",
    )

    return CoFounderDocumentPacketProposal(
        doc_type=resolved_type,  # type: ignore[arg-type]
        title=title,
        subtitle=subtitle,
        business_title=business_title,
        business_category=business_category,  # type: ignore[arg-type]
        pincode=pincode,
        state=resolved_state or "",
        area_type=area_type or "metro",
        startup_budget_inr=startup_budget_inr,
        safe_reserve_inr=safe_reserve_inr,
        selling_price_inr=sell,
        unit_cost_inr=unit_cost,
        units_per_day=units,
        daily_profit_inr=daily_profit,
        monthly_profit_inr=monthly_profit,
        safe_monthly_emi_inr=safe_emi,
        nearest_office_summary=office_summary,
        checklist_items=checklist,
        counter_script=counter_script,
        official_portal_label=portal_label,
        official_portal_url=portal_url,
        scam_warning=scam_warning,
        privacy_notice=privacy_notice,
    )


def _private_fields(value: Any) -> bool:
    if isinstance(value, str):
        return contains_private_id(value)
    if isinstance(value, dict):
        return any(_private_fields(v) for v in value.values())
    return isinstance(value, (tuple, list)) and any(_private_fields(v) for v in value)


class VerifiedCapitalContext(CoFounderContextInput):
    """Internal-only, loaded from a confirmed, owner-scoped server ledger record."""


def spoken_category(message: str) -> str | None:
    """A specified new venture is a preview; an old saved profile does not redefine the question."""
    matchers = {
        "tuition": r"\b(?:tuition|tutor|teach|teaching)\b|ట్యూషన్|పాఠాలు|నేర్పించ|చదువు చెప్ప|లెక్కలు చెప్ప|బోధి|ट्यूशन|पढ़ा सक|पढ़ाती|पढ़ाता|सिखा",
        "tailoring": r"tailor|stitch|sewing|కుట్టు|కుట్టడం|సిలాయి|सिलाई|दर्जी",
        "care_repair": r"repair|electrician|plumber|రిపేర్|మరమ్మ[తు]|मरम्मत|बिजली का काम",
        "crafts": r"handicraft|handmade|weav|అల్లిక|చేనేత|बुनाई|हस्तशिल्प",
        "food": r"cook|tiffin|food business|mushroom|వంట|టిఫిన్|పుట్టగొడుగు|మష్రూమ్|खाना|टिफिन|मशरूम",
    }
    # "I sell tiffin, but now I want to teach": the new clause wins over the old example.
    clauses = re.split(r"\bbut now\b|\binstead(?: of that)?[,]?\s+I|\bswitch(?:ing)? to\b|लेकिन अब|छोड़कर अब|కానీ ఇప్పుడు|బదులు ఇప్పుడు", message, flags=re.I)
    target = clauses[-1] or message
    found = [category for category, pattern in matchers.items() if re.search(pattern, target, re.I)]
    return found[0] if len(found) == 1 else ("custom" if found else None)


def _new_venture(active, ctx, message):
    category = spoken_category(message)
    previous = (active.business_category if active else None) or ctx.business_category
    if not category:
        return active, ctx
    if active and category != previous:
        # Preserve the owner's location/capital, not the old business pricing or milestones.
        active = active.model_copy(update={"business_category":category, "business_key":None,
            "title":None,"pricing_snapshot":None,"current_stage":"S1_IDEA_SETUP","completed_stages":[]})
    updates = {"business_category":category}
    if category != previous:
        updates["offering_name"] = None
    return active, ctx.model_copy(update=updates)


async def run_cofounder_turn(
    *,
    message: str,
    language_code: str,
    llm_model: str,
    founder_id: UUID | None = None,
    founder_context: CoFounderContextInput | None = None,
    spent_so_far_inr: Decimal = ZERO,
    history: list[CoFounderHistoryTurn] | None = None,
    active_business: CoFounderActiveBusinessInput | None = None,
    _tool_intent: CoFounderIntent | None = None,
    _local_only: bool = False,
    _verified_profit: tuple[Decimal, Decimal, int] | None = None,
) -> CoFounderTurnResponse:
    """Execute one fluid 5-stage AI Co-Founder turn ('AI Proposes, Founder Approves')."""
    lang = normalize_short_lang(language_code, default="te")
    norm_bcp47 = normalize_bcp47_lang(lang)
    ctx = founder_context or CoFounderContextInput()
    active_business, ctx = _new_venture(active_business, ctx, message)
    confirmed_capital = founder_id is not None and isinstance(ctx, VerifiedCapitalContext)
    turn_history = list(history or [])[-6:]
    clean_msg = message.strip()
    turn_id = f"turn_{uuid4().hex[:10]}"

    active_category = (
        (active_business.business_category if active_business else None)
        or ctx.business_category
        or "food"
    )
    active_title = (
        (active_business.title if active_business else None)
        or ctx.offering_name
        or get_domain_pack(active_category).localized_offering(lang)
    )
    def preferred(primary: Decimal | None, secondary: Decimal | None) -> Decimal | None:
        return primary if primary is not None else secondary

    spoken_savings = _read_entered_savings(clean_msg)
    stored_savings = preferred(active_business.total_savings_inr if active_business else None, ctx.total_savings_inr)
    reported_savings = preferred(spoken_savings, stored_savings)
    recorded_cap = preferred(active_business.startup_budget_inr if active_business else None, ctx.business_limit_inr)
    entered_cap = _read_entered_budget(clean_msg)
    stated_reserve = preferred(active_business.safe_reserve_inr if active_business else None, ctx.household_reserve_inr)
    if confirmed_capital:
        # Client estimates and old phone snapshots cannot lower confirmed household
        # protection, enlarge a verified business ceiling, or invent new savings.
        stored_savings = reported_savings = ctx.total_savings_inr
        stated_reserve, recorded_cap = ctx.household_reserve_inr, ctx.business_limit_inr
        if entered_cap is not None and recorded_cap is not None:
            entered_cap = min(entered_cap, recorded_cap)
    # The bundled web client has no savings-provenance flag and sends these
    # exact onboarding placeholders. Do not pass them off as actual funds.
    legacy_defaults = not confirmed_capital and (stored_savings, stated_reserve, recorded_cap) == _LEGACY_ONBOARDING_AMOUNTS
    exploration_savings, exploration_reserve, exploration_prior_cap = (
        (spoken_savings, None, None) if legacy_defaults else (reported_savings, stated_reserve, recorded_cap)
    )
    stated_cap = min(recorded_cap, entered_cap) if recorded_cap is not None and entered_cap is not None else preferred(recorded_cap, entered_cap)
    total_savings, safe_reserve, business_limit = _safe_split_for_budget(
        reported_savings if reported_savings is not None else ZERO,
        minimum_reserve=stated_reserve, spending_cap=stated_cap,
    )
    extracted_pin = extract_pincode(clean_msg)
    active_pincode = (extracted_pin or safe_pincode(active_business.pincode if active_business else None)
                      or safe_pincode(ctx.pincode))
    stated_state = (active_business.state.strip() if active_business and active_business.state else None) or (
        ctx.state.strip() if "state" in ctx.model_fields_set else None)
    resolved_state = get_confirmed_pincode_state(active_pincode) or stated_state or None
    residence_hint = (active_business.area_type if active_business else None) or ctx.area_type
    route_area = (get_pincode_metadata(active_pincode)[1]
                  if active_pincode in CURATED_PINCODES else residence_hint)
    resolved_area: AreaClassification = route_area or "unknown"
    existing_completed: list[CoFounderWorkflowStage] = list(
        active_business.completed_stages if active_business else []
    )
    current_stage: CoFounderWorkflowStage = (
        active_business.current_stage if active_business else "S1_IDEA_SETUP"
    )
    business_key = (
        (active_business.business_key if active_business and active_business.business_key else None)
        or match_playbook_key(title=active_title, category=active_category, message=clean_msg)
    )
    if business_key == "home_tuition" and not (active_business and active_business.business_category):
        active_category = "tuition"
    elif business_key == "mushroom_farming" and not (active_business and active_business.business_category):
        active_category = "food"

    private_input = _private_fields([clean_msg, active_title, ctx.model_dump(mode="python"),
        active_business.model_dump(mode="python") if active_business else None,
        [h.model_dump(mode="python") for h in turn_history]])
    # 1. P0 Negation safety — NEVER create drafts or commit on cancel/negation phrases!
    negated_loan = is_negated_loan_request(clean_msg)
    buyer_focus = bool(_BUYER_FOCUS_RE.search(clean_msg))
    extracted_scope = extract_work_and_sell_places(clean_msg)

    # Bypass full-turn cancel only when the founder is explicitly redirecting away from a loan
    # to a positive topic (e.g. "loan vaddu, existing buyer gurinchi cheppu").
    bypass_cancel_for_negated_loan = negated_loan and (
        buyer_focus
        or (
            extracted_scope is not None
            and (extracted_scope.work_place is not None or extracted_scope.sell_place is not None)
        )
    )
    if not bypass_cancel_for_negated_loan and (
        is_cancel_utterance(clean_msg)
        or re.search(r"(?:मत\s*लिखो|రాయి\s*వద్దు|\bdon['’]?t\s+save\b)", clean_msg, re.I)
    ):
        reply = _pick(
            lang,
            "సరే, రద్దు చేశాను. ఏ వివరాలు సేవ్ కాలేదు.",
            "ठीक है, रद्द कर दिया। कुछ भी सेव नहीं हुआ।",
            "Okay, cancelled. Nothing was saved.",
        )
        return CoFounderTurnResponse(
            turn_id=turn_id,
            transcript="" if private_input else clean_msg,
            language_code=norm_bcp47,
            intent="cancel",
            assistant_reply=reply,
            spoken_reply=sanitize_tts_text(reply, norm_bcp47),
            proposal=None,
            next_suggestions=_default_suggestions("explore_business", lang),
            provider="safety_guard",
            workflow_stage=current_stage,
            completed_stages=existing_completed,
            resolved_state=None if private_input else resolved_state,
            resolved_area_type=resolved_area,
            resolved_pincode=None if private_input else active_pincode,
        )

    if private_input:
        privacy_reply = _pick(lang, "వ్యక్తిగత గుర్తింపు సంఖ్యలు ఇవ్వకుండా మళ్లీ చెప్పండి.",
                              "निजी पहचान संख्या हटाकर दोबारा बताएँ।",
                              "Please remove personal ID numbers and try again.")
        return CoFounderTurnResponse(turn_id=turn_id, transcript="", language_code=norm_bcp47,
            intent="clarify", assistant_reply=privacy_reply, spoken_reply=privacy_reply,
            provider="privacy_guard", workflow_stage=current_stage, completed_stages=existing_completed,
            resolved_state=None, resolved_pincode=None, resolved_area_type="unknown")

    # 2. Single structured LLM call (Gemini 3.8 Flash -> 3.5 Flash Lite fallback)
    llm_data: dict[str, Any] | None = None
    used_provider = f"fallback:{llm_model}"
    llm = None if _local_only else get_llm_gateway(model_override=llm_model)
    script_rule = native_script_lock_instruction(lang)
    history_block = _format_history_for_prompt(turn_history)
    playbook_ctx = build_playbook_prompt_context(business_key)
    preview_savings, preview_reserve, preview_limit, illustrative = _exploration_budget(
        savings=exploration_savings, reserve=exploration_reserve, prior_cap=exploration_prior_cap, entered_cap=entered_cap)
    seen_schemes_recently = any(h.intent == "check_schemes" for h in turn_history)
    seen_explore_recently = any(h.intent == "explore_business" for h in turn_history)

    system_prompt = (
        "You are SahayakAI, a calm, practical, warm AI Co-Founder for Indian micro-entrepreneurs. "
        "Your USP is 'AI Proposes, Founder Approves': traverse our 5-stage workflow cleanly forward, "
        "backward, or by direct jump without looping or dropping context.\n"
        f"Locked language: {norm_bcp47}. {script_rule} "
        "For Telugu or Hindi, retain standalone approved common terms (PDF, GST, FSSAI, CSC, PIN, EMI, SHG, "
        "RSETI, PMMY, Udyam, WhatsApp) only when surrounded by native-language prose.\n"
        f"Active Business: title='{active_title}', key={business_key}, category={active_category}, "
        f"state={resolved_state or 'unknown'}, area_type={route_area or 'unknown'}, pincode={active_pincode or 'unset'}, savings={reported_savings if reported_savings is not None else 'unknown'}, "
        f"recorded_context_budget=₹{business_limit}, protected_reserve=₹{safe_reserve}, daily_hours={ctx.daily_hours}.\n"
        f"For idea exploration only: {'illustrative' if illustrative else 'reported-funds'} "
        f"scenario ₹{preview_savings}, reserve ₹{preview_reserve}, business ceiling ₹{preview_limit}. "
        "Do not present illustrative figures as the founder's cash or say anything was saved, submitted or approved.\n"
        f"State Machine: current_stage={current_stage}, completed_stages={existing_completed}.\n"
        f"Recent conversation (last 6 turns):\n{history_block}\n"
        f"Grounding benchmarks:\n{playbook_ctx}\n"
        "STRICT ANTI-REPETITION RULES:\n"
        "- NEVER repeat a business list or scheme list already shown in history unless explicitly asked.\n"
        "- When the founder asks a multi-part operational question (e.g. setting tuition fees AND attracting students), "
        "use intent='business_playbook_guide' (S2_PRICING_FEES / S3_GET_CUSTOMERS) with 3-5 hyper-local customer_acquisition_steps "
        "and a ready-to-share WhatsApp marketing_script in the locked language.\n"
        "- A PIN is geographic context. Only when asked where to go / nearest DIC / CSC / Lead Bank, "
        "use intent='locate_office' (S4_PAPERWORK_OFFICE) and extract pincode.\n"
        "- When the founder asks for a PDF, loan project note, registration prep kit, or paperwork printout, "
        "use intent='generate_document' (S4_PAPERWORK_OFFICE) and set doc_type.\n"
        "- explore_business (S1): founder shares a new skill/idea/budget to pick a business.\n"
        "- plan_profit (S2): founder gives unit price, cost, and quantity to compute exact profit (Python computes math).\n"
        "- check_schemes (S4): founder specifically asks about government schemes/loans/GST/FSSAI/Udyam.\n"
        "- record_money (S5): founder logs a sale/expense/advance/udhaar_sale/owner_draw with an explicit ₹ amount. NEVER invent ₹100.\n"
        "- scan_bill (S5): founder wants to read/scan a supplier bill or letter.\n"
        "- clarify: ONLY if genuinely ambiguous with no actionable stage/topic.\n"
        f"History flags: schemes_already_shown={seen_schemes_recently}, explore_already_shown={seen_explore_recently}.\n"
        "Never request or repeat government ID numbers. Do not imply eligibility, approval or a completed save. "
        "Keep assistant_reply warm, direct, and strictly 2-3 short sentences with zero jargon."
    )
    if llm is None:
        used_provider = "verified_local"
    else:
        try:
            llm_res = await llm.generate_structured(
                schema_name="CoFounderTurn",
                system_prompt=system_prompt,
                user_input=clean_msg,
                prompt_version="cofounder_v2_5stage",
                response_schema=_COFOUNDER_RESPONSE_SCHEMA,
            )
            raw_payload = llm_res.structured_payload
            if (
                isinstance(raw_payload, dict)
                and not raw_payload.get("parse_error")
                and raw_payload.get("note") != "mock_structured_output"
                and not llm_res.model_version.startswith("mock")
                and not llm_res.model_version.startswith("dry-run")
            ):
                llm_data = raw_payload
                used_provider = llm_res.model_version
        except (httpx.HTTPError, RuntimeError, ValueError):
            llm_data = None
            used_provider = f"fallback:{llm_model}"

    # Only explicit document requests and an immediate PIN follow-up override a live classification.
    intent: CoFounderIntent
    lower = clean_msg.lower()
    llm_intent = str(llm_data.get("intent") or "") if llm_data else ""
    last_answer = next((h for h in reversed(turn_history) if h.role == "assistant"), None)
    office_request = _office_request(clean_msg, turn_history)
    reported = reported_transactions(clean_msg)
    prospective_cost = bool(reported is not None and "unconfirmed" in reported[1] and _prospective_cost_question(clean_msg))
    if _tool_intent is not None:
        # Server-selected, read-only tool; never accepted from the wire.
        intent = _tool_intent
    elif negated_loan:
        # "not a loan; ask about my existing buyer" must NEVER open funding/schemes/loan PDFs.
        intent = "clarify"
    elif _DOC_CUE_RE.search(clean_msg):
        intent = "generate_document"
    elif prospective_cost:
        # A safe non-writing guide may answer a planning question; even a
        # model's conflicting accounting intent cannot create a money draft.
        intent = "explore_business" if llm_intent == "explore_business" else "business_playbook_guide"
    elif reported is not None and not (_SCHEME_CUE_RE.search(clean_msg) or _REG_FEE_RE.search(clean_msg)) and _parse_deterministic_profit_inputs(clean_msg) is None:
        intent = "clarify" if "unconfirmed" in reported[1] else "record_money"
    elif office_request and (
        not _SCHEME_CUE_RE.search(clean_msg)
        or (active_pincode and re.search(r"దగ్గర్లో|దగ్గరలో|సమీపంలో|\b(?:nearby|nearest|local)\b|पास|नज़दीक", clean_msg, re.I))
    ):
        intent = "locate_office"
    elif llm_intent in _ALLOWED_INTENTS and not (llm_intent == "locate_office" and extracted_pin and not office_request):
        intent = llm_intent  # type: ignore[assignment]
    elif (_START_BUSINESS_INTENT_RE.search(clean_msg)
          or (entered_cap is not None and last_answer and last_answer.intent == "explore_business"
              and not _OFFICE_CUE_RE.search(clean_msg))):
        intent = "explore_business"
    elif office_request:
        intent = "locate_office"
    elif _PLAYBOOK_CUE_RE.search(clean_msg) and not _REG_FEE_RE.search(clean_msg) and _parse_deterministic_profit_inputs(clean_msg) is None:
        intent = "business_playbook_guide"
    elif any(k in lower or k in clean_msg for k in ("scan", "bill", "receipt", "photo", "బిల్లు", "ఫోటో", "बिल", "फोटो")):
        intent = "scan_bill"
    elif _parse_deterministic_profit_inputs(clean_msg) is not None:
        intent = "plan_profit"
    elif _SCHEME_CUE_RE.search(clean_msg) or _REG_FEE_RE.search(clean_msg):
        if seen_schemes_recently and active_pincode and any(k in lower for k in ("next", "where", "office", "go", "how", "తర్వాత", "ఆఫీస్", "आगे")):
            intent = "locate_office"
        else:
            intent = "check_schemes"
    elif _extract_flexible_money_drafts(message=clean_msg, founder_id=founder_id, category=active_category, lang=lang):
        intent = "record_money"
    elif spoken_category(clean_msg) is not None or _TEACH_SKILL.search(clean_msg) or any(k in lower or k in clean_msg for k in ("start", "idea", "business", "good at", "want to", "mushroom", "cook", "tiffin", "tailor", "dairy", "kirana", "shop", "craft", "repair", "tuition", "వ్యాపార", "ఆలోచన", "మొదలు", "మష్రూమ్", "వంట", "కుట్టు", "ట్యూషన్", "బిज़नेस", "बिज़नेस", "शुरू", "आइडिया", "मशरूम", "खाना", "सिलाई", "किराना", "हुनर", "ट्यूशन")):
        intent = "explore_business"
    else:
        intent = "clarify"

    # Office navigation never needs a model-proposed loan or registration shortcut.
    raw_sugs = llm_data.get("next_suggestions") if llm_data and intent != "locate_office" else None
    next_suggestions = (
        [str(s).strip() for s in raw_sugs if str(s).strip()][:3]
        if isinstance(raw_sugs, list) and any(str(s).strip() for s in raw_sugs)
        else _default_suggestions(intent, lang, active_pincode)
    )

    # 4. Build verified, deterministic-engine-backed Proposal Card
    proposal_id = f"prop_{uuid4().hex[:8]}"
    resolved_pincode = active_pincode
    next_stage: CoFounderWorkflowStage = _stage_for_intent(intent, clean_msg)

    if intent == "explore_business":
        raw_opts = llm_data.get("business_options") if llm_data else None
        default_title = _pick(lang, "మీ వ్యాపార మార్గాలు", "आपके कारोबार के विकल्प", "Your business options")
        verified_opts = []
        p_title = default_title
        if isinstance(raw_opts, list):
            for i, opt in enumerate(raw_opts[:3]):
                if not isinstance(opt, dict):
                    continue
                verified = _verify_business_option(
                    raw=opt, total_savings_hint=preview_savings, lang=lang, state=resolved_state,
                    area_type=route_area, idx=i, minimum_reserve=preview_reserve,
                    spending_cap=preview_limit, untrusted_text=True,
                )
                if verified is not None:
                    verified_opts.append(verified)
            raw_title = llm_data.get("proposal_title")
            if verified_opts and _script_clean(raw_title, lang):
                candidate = raw_title.strip()
                if len(candidate) <= 120:
                    p_title = candidate
        if not verified_opts:
            idea_message = clean_msg
            if entered_cap is not None and last_answer and last_answer.intent == "explore_business":
                earlier_idea = next((h.text for h in reversed(turn_history)
                                     if h.role == "user" and _START_BUSINESS_INTENT_RE.search(h.text)), "")
                idea_message = f"{clean_msg} {earlier_idea}"
            p_title, _, verified_opts = _deterministic_business_options(
                idea_message, lang, preview_savings, resolved_state, route_area,
                minimum_reserve=preview_reserve, spending_cap=preview_limit,
            )
        can_approve = bool(verified_opts)
        if illustrative:
            assumption = _pick(lang, "కేవలం లెక్క కోసం ఉదాహరణ", "सिर्फ़ हिसाब का उदाहरण", "Illustrative only")
            p_title = f"{p_title} ({assumption})"
            preview_savings_label, preview_reserve_label, preview_limit_label = (
                f"{v:,.2f}".rstrip("0").rstrip(".") for v in (preview_savings, preview_reserve, preview_limit)
            )
            note = _pick(lang,
                f"ఇది ₹{preview_savings_label} ఉంటే ఎలా పంచుకోవచ్చో చూపించే ఉదాహరణ: ఇంటికి ₹{preview_reserve_label}, వ్యాపారానికి గరిష్ఠంగా ₹{preview_limit_label}. సేవ్ చేసే ముందు మీ నిజమైన పొదుపు చెప్పండి.",
                f"यह ₹{preview_savings_label} का सिर्फ़ उदाहरण है: घर के लिए ₹{preview_reserve_label}, कारोबार के लिए अधिकतम ₹{preview_limit_label}। सेव करने से पहले अपनी असली बचत बताइए।",
                f"An example, not confirmed funds: of ₹{preview_savings_label}, keep ₹{preview_reserve_label} for home and plan with up to ₹{preview_limit_label}. Confirm your actual savings before saving a plan.")
            if entered_cap is not None:
                note = _pick(lang,
                    f"మీరు చెప్పిన వ్యాపార పరిమితి ₹{preview_limit_label}. ఉదాహరణకు 60 శాతం ఇంటికి పక్కన పెట్టాలంటే మొత్తం ₹{preview_savings_label} కావాలి; అందులో ₹{preview_reserve_label} ఇంటికి. ఇది మీ నిజమైన పొదుపు కాదు. ప్లాన్ సేవ్ చేసే ముందు మీ పొదుపు చెప్పండి.",
                    f"आपने कारोबार के लिए ₹{preview_limit_label} की सीमा बताई है। उदाहरण में 60 प्रतिशत घर के लिए अलग रखने पर कुल ₹{preview_savings_label} चाहिए, जिसमें ₹{preview_reserve_label} घर के लिए है। यह आपकी वास्तविक बचत नहीं है। योजना सेव करने से पहले अपनी बचत बताइए।",
                    f"Your stated business spending cap is ₹{preview_limit_label}. As a 60/40 example, that would require ₹{preview_savings_label} total and leave ₹{preview_reserve_label} for home. This is not confirmed savings. Confirm your actual savings before saving a plan.")
            for option in verified_opts:
                option.why_it_fits = f"{assumption}. {option.why_it_fits}".strip()
            if not verified_opts:
                note += " " + _pick(lang,
                    "ఈ పరిమితిలో ఖర్చు చేయకుండా ముందుగా కస్టమర్ల ఆసక్తి చూడండి.",
                    "इस सीमा में पहले बिना खर्च ग्राहकों की रुचि जाँचें।",
                    "At this limit, start by testing customer interest without spending.")
            reply = note
        elif not verified_opts:
            reply = _pick(lang,
                "ఇంటి డబ్బు పక్కన పెట్టాక ఈ వ్యాపారాలకు ప్రస్తుతం బడ్జెట్ సరిపోదు. ముందుగా ఖర్చు లేకుండా కస్టమర్ల ఆసక్తి చూడండి.",
                "घर का पैसा अलग रखने के बाद इनमें से कोई विकल्प बजट में नहीं है। पहले बिना खर्च ग्राहकों की रुचि जाँचें।",
                "None of these options fits the amount available after protecting household funds. First test customer interest without spending.")
        else:
            reply = _pick(lang,
                "పొదుపు నుంచి ఇంటి డబ్బు పక్కన పెట్టాక సరిపోయే వ్యాపారాలు కింద ఉన్నాయి.",
                "घर का पैसा अलग रखने के बाद बजट में आने वाले विकल्प नीचे हैं।",
                "These options fit within the amount available after protecting household funds.")
        estimate_note = _pick(
            lang,
            "ధరలు, అమ్మకాలు, లాభం కేవలం ఊహా లెక్కలు; నిజమైన ఖర్చు లేదా గిరాకీ ఇంకా నిర్ధారించలేదు.",
            "दाम, बिक्री और मुनाफ़ा केवल उदाहरण हैं; असली लागत या माँग जाँची नहीं गई।",
            "Prices, sales and profit are hypothetical examples; actual costs and demand are not confirmed.",
        )
        reply = f"{reply} {estimate_note}"
        proposal = CoFounderProposal(
            proposal_id=proposal_id, intent="explore_business", title=p_title,
            summary=reply, can_approve=can_approve, business_options=verified_opts,
        )
    elif intent == "business_playbook_guide":
        raw_steps = (llm_data or {}).get("customer_acquisition_steps")
        clean_steps = [
            item.strip() for item in (raw_steps if isinstance(raw_steps, list) else [])
            if _script_clean(item, lang)
        ][:5]
        raw_pitch = (llm_data or {}).get("marketing_script")
        use_pitch = raw_pitch.strip() if _script_clean(raw_pitch, lang) else None
        guide = build_playbook_guide(
            business_key=business_key,
            business_title=active_title if active_business and active_business.title else None,
            business_category=active_category,
            business_limit_inr=business_limit,
            state=resolved_state or "",
            language_code=lang,
            area_type=route_area,
            override_steps=clean_steps if len(clean_steps) >= 3 else None,
            override_pitch=use_pitch,
        )
        # Older playbook templates contain a blanket threshold, not a verified
        # conclusion from actual turnover, activity, state and exemptions.
        if any("gst" in line.lower() for line in guide.compliance_notes):
            general_gst = _pick(lang,
                "మీ వ్యాపారం, రాష్ట్రం, వార్షిక అమ్మకాల ఆధారంగా పన్ను నమోదు అవసరమా అని నిపుణుడిని అడగండి.",
                "अपने कारोबार, राज्य और सालाना बिक्री के आधार पर कर पंजीकरण की शर्तें पूछें।",
                "Confirm GST registration requirements for your activity, state and annual sales with a tax adviser.")
            guide.compliance_notes = [line for line in guide.compliance_notes if "gst" not in line.lower()] + [general_gst]
        next_stage = "S3_GET_CUSTOMERS"
        reply = _pick(lang,
            "ఇవి ఉదాహరణ ధరలే. మీ దగ్గర ఒకరు ఈ ధరకు కొంటారో అడిగి చూడండి.",
            "ये दाम सिर्फ़ उदाहरण हैं। पास के एक ग्राहक से पूछिए कि क्या वे इस दाम पर खरीदेंगे।",
            "These prices are examples, not a local quote or guaranteed income. Ask one potential customer what they would pay.")
        if prospective_cost:
            if re.search(r"టీ|చాయ్|\btea\b|चाय", clean_msg, re.I):
                reply = _pick(lang,
                    "ఉదయం టీ కొనేవాళ్లు ఎక్కడ ఉంటారో ముందుగా చూడండి. పాలు, టీ పొడి, చక్కెర, ఇంధనం, కప్పుల ధరలు అడిగి రాయండి. ఇప్పుడే కొనకుండా కస్టమర్లకు ఎంత ధర సరిపోతుందో తెలుసుకోండి.",
                    "पहले देखिए सुबह चाय खरीदने वाले कहाँ मिलते हैं। दूध, चायपत्ती, चीनी, ईंधन और कप के दाम लिखिए। अभी सामान खरीदे बिना ग्राहकों से उनकी पसंद पूछिए।",
                    "First find where morning tea buyers gather. Write down actual milk, tea powder, sugar, fuel and cup prices. Ask buyers what they would pay before buying stock.")
            else:
                reply = _pick(lang,
                    "ముందుగా కస్టమర్ల అవసరం, వారు ఇచ్చే ధర, సరుకు మరియు రోజువారీ ఖర్చులు అడిగి రాయండి. నిజమైన ధరలు తెలియకముందు ఖర్చు చేయవద్దు.",
                    "पहले ग्राहकों की ज़रूरत, उनका दाम, सामग्री और रोज़ के खर्च पूछकर लिखें। असली दाम जाने बिना खर्च न करें।",
                    "Ask potential customers what they need and would pay, then note actual materials and daily costs. Do not spend before checking prices.")
            reply += " " + _pick(lang, "కింద ఉన్న ధరలు ఊహా ఉదాహరణలే.", "नीचे के दाम सिर्फ़ उदाहरण हैं।", "The prices below are hypothetical examples.")
        proposal = CoFounderProposal(
            proposal_id=proposal_id,
            intent="business_playbook_guide",
            title=_pick(lang, "ధరల నిర్ణయం & కస్టమర్ ఆకర్షణ ప్లాన్", "कीमत और ग्राहक बढ़ाने की कार्य योजना", "Pricing Tiers & Customer Playbook"),
            summary=_pick(
                lang,
                "దశాంశ లెక్కలతో నిర్ధారిత లాభ అంచనా + WhatsApp ప్రచార మెసేజ్.",
                "सटीक गणित से सत्यापित मुनाफा अनुमान और तैयार WhatsApp संदेश।",
                "Verified Decimal profit projection + local acquisition steps + 1-tap WhatsApp pitch.",
            ),
            can_approve=False,
            playbook_guide=guide,
        )
    elif intent == "locate_office":
        pin_to_use = active_pincode  # Never route to an invented LLM-supplied PIN.
        if pin_to_use:
            resolved_pincode = pin_to_use
            locator = await resolve_pincode_offices(
                pincode=pin_to_use,
                business_category=active_category,
                business_title=active_title,
                goal=clean_msg,
                language_code=lang, area_type_hint=residence_hint,
            )
            resolved_state = get_confirmed_pincode_state(pin_to_use) or resolved_state
            resolved_area = locator.area_classification
            next_stage = "S4_PAPERWORK_OFFICE"
            curated = locator.source == "curated_verified"
            reply = _pick(lang,
                f"పిన్ {locator.pincode} కోసం సంప్రదించాల్సిన కార్యాలయాలను చూడండి. వెళ్లే ముందు చిరునామా సరిచూసుకోండి.",
                f"पिन {locator.pincode} के लिए संपर्क कार्यालय देखें। जाने से पहले पता पक्का कर लें।",
                f"Here are office contacts to check for PIN {locator.pincode}. Confirm the address before visiting.") if curated else _pick(lang,
                "ఈ పిన్‌కు ఖచ్చితమైన శాఖ చిరునామా నా దగ్గర లేదు. మ్యాప్‌లో వెతికి, వెళ్లే ముందు కార్యాలయాన్ని నిర్ధారించుకోండి.",
                "इस पिन की शाखा का पक्का पता मेरे पास नहीं है। नक्शे पर खोजें और जाने से पहले कार्यालय की पुष्टि करें।",
                "I don’t have a verified branch address for this PIN. Use the map search and confirm the office before travelling.")
            proposal = CoFounderProposal(
                proposal_id=proposal_id,
                intent="locate_office",
                title=_pick(lang, f"కార్యాలయ సమాచారం ({locator.pincode})", f"कार्यालय की जानकारी ({locator.pincode})", f"Office referrals for PIN {locator.pincode}"),
                summary=locator.gst_threshold_note,
                can_approve=False,
                office_locator=locator,
            )
        else:
            next_stage = "S4_PAPERWORK_OFFICE"
            reply = _pick(
                lang,
                "మీ ఆరు అంకెల పిన్ కోడ్ చెప్పండి, లేదా కింది ప్రాంతాన్ని ఎంచుకోండి. ఏ కార్యాలయాన్ని సంప్రదించాలో చూస్తాం.",
                "अपना छह अंकों का पिन कोड बताइए या नीचे से जगह चुनिए। हम देखेंगे कि किस कार्यालय से संपर्क करें।",
                "Enter the six-digit PIN or choose a listed area to find an office referral or map search.",
            )
            pin_labels = [
                (pin, pin + " · " + _pick(lang, te, hi, en)) for pin, te, hi, en in (
                    ("500020", "హైదరాబాద్", "हैदराबाद", "Hyderabad"),
                    ("110001", "న్యూఢిల్లీ", "नई दिल्ली", "New Delhi"),
                    ("400001", "ముంబై", "मुंबई", "Mumbai"),
                    ("504293", "ఆసిఫాబాద్", "आसिफाबाद", "Asifabad"),
                    ("271831", "శ్రావస్తి", "श्रावस्ती", "Shravasti"),
                    ("823001", "గయ", "गया", "Gaya"),
                )
            ]
            proposal = CoFounderProposal(
                proposal_id=proposal_id,
                intent="locate_office",
                title=_pick(lang, "పిన్ కోడ్ ఎంచుకోండి", "पिन कोड चुनें", "Select Your PIN Code"),
                summary=reply,
                can_approve=False,
                clarify_options=[
                    CoFounderClarifyOption(
                        label=lbl,
                        reply_text=_pick(lang, f"పిన్ కోడ్ {pin} కు దగ్గరి ఆఫీస్ చూపండి", f"पिन कोड {pin} के पास ऑफिस दिखाएं", f"Find nearest office for PIN {pin}"),
                    )
                    for pin, lbl in pin_labels
                ],
            )
    elif intent == "generate_document":
        raw_doc = str((llm_data or {}).get("doc_type") or "")
        if (_LOAN_DOC_RE.search(clean_msg) and not re.search(r"registration|udyam|fssai|నమోదు|पंजीकरण", lower)):
            doc_type = "loan_project_note"
        elif raw_doc in ("loan_project_note", "registration_prep_kit"):
            doc_type = raw_doc
        else:
            doc_type = "registration_prep_kit"
        snap = active_business.pricing_snapshot if active_business else None
        packet = await _build_document_packet_proposal(
            doc_type=doc_type,
            business_key=business_key,
            business_title=active_title,
            business_category=active_category,
            startup_budget_inr=business_limit,
            safe_reserve_inr=safe_reserve,
            pincode=active_pincode,
            state=resolved_state,
            lang=lang,
            area_type=route_area,
            pricing_snapshot_price=snap.selling_price_per_unit_inr if snap else None,
            pricing_snapshot_cost=snap.unit_cost_inr if snap else None,
            pricing_snapshot_units=snap.units_per_day if snap else None,
        )
        resolved_state = packet.state or None
        resolved_area = route_area or "unknown"
        next_stage = "S4_PAPERWORK_OFFICE"
        reply = _pick(
            lang,
            f"{packet.business_title} కోసం మీ ప్రింటబుల్ '{packet.title}' సిద్ధమైంది. మీ వ్యక్తిగత ID నంబర్లను సేవ్ చేయకుండా సురక్షితంగా రూపొందించాను — డౌన్‌లోడ్ బటన్ నొక్కి ప్రింట్ తీసుకోండి.",
            f"{packet.business_title} के लिए आपका प्रिंटेबल '{packet.title}' तैयार है। बिना कोई निजी ID नंबर सेव किए सुरक्षित PDF बनाई गई है — डाउनलोड बटन दबाकर प्रिंट लें।",
            f"Your ready-to-print {packet.title} for {packet.business_title} is ready. No personal ID digits are stored or printed — tap Download Ready-to-Print PDF below.",
        )
        proposal = CoFounderProposal(
            proposal_id=proposal_id,
            intent="generate_document",
            title=packet.title,
            summary=packet.subtitle,
            can_approve=False,
            document_packet=packet,
        )
    elif intent == "plan_profit":
        parsed_pi = (llm_data.get("profit_inputs") if llm_data else None) or {}
        det_pi = _parse_deterministic_profit_inputs(clean_msg)
        # Model guesses do not establish input values. The canonical tool
        # receipts or locally explicit authored roles are the only authority.
        price, cost, units = det_pi or (None, None, None)
        if _tool_intent == "plan_profit":
            price, cost, units = _verified_profit or det_pi or (None, None, None)
        if price is None or price <= ZERO or cost is None or units is None:
            # Never fabricate math inputs!
            intent = "clarify"
            reply = _pick(
                lang,
                "ఖచ్చితమైన లాభం లెక్కించడానికి అమ్మకం ధర, తయారీ ఖర్చు మరియు రోజుకు ఎన్ని ప్యాకెట్లు చెబుతారా?",
                "सही मुनाफा निकालने के लिए बिक्री कीमत, लागत और रोज़ कितने पैकेट बेचेंगे बताएं।",
                "To calculate real profit, please tell me selling price, cost per unit, and daily units.",
            )
            proposal = CoFounderProposal(
                proposal_id=proposal_id,
                intent="clarify",
                title=_pick(lang, "చిన్న వివరం కావాలి", "एक छोटी जानकारी चाहिए", "One Quick Detail"),
                summary=reply,
                can_approve=False,
                clarify_options=[
                    CoFounderClarifyOption(
                        label=_pick(lang, "15 ప్యాకెట్లు · ₹100 / ఖర్చు ₹60", "15 पैकेट · ₹100 / लागत ₹60", "15 packs · ₹100 / cost ₹60"),
                        reply_text=_pick(lang, "15 ప్యాకెట్లు ₹100, ఖర్చు ₹60 — లాభం ఎంత?", "15 पैकेट ₹100, लागत ₹60 — मुनाफा कितना?", "If I sell 15 packs at ₹100, cost ₹60, what's my profit?"),
                    ),
                    CoFounderClarifyOption(
                        label=_pick(lang, "10 టిఫిన్లు · ₹80 / ఖర్చు ₹50", "10 टिफिन · ₹80 / लागत ₹50", "10 tiffins · ₹80 / cost ₹50"),
                        reply_text=_pick(lang, "10 టిఫిన్లు ₹80, ఖర్చు ₹50 — లాభం ఎంత?", "10 टिफिन ₹80, लागत ₹50 — मुनाफा कितना?", "10 tiffins at ₹80, cost ₹50 — profit check"),
                    ),
                ],
            )
        else:
            p_cat = str(parsed_pi.get("business_category") or active_category).strip().lower()
            p_unit = str(parsed_pi.get("unit_label") or get_domain_pack(p_cat if p_cat in _ALLOWED_CATEGORIES else "food").unit_label)
            # The immutable proposal shape still requires a provisional
            # scenario projection. Model guesses cannot become reviewed
            # expense/hours or saved assumptions; the UI and actual apply
            # require founder-entered values, including explicit zero.
            p_hours = ctx.daily_hours
            p_overhead = ZERO
            profit_plan = _build_profit_proposal(
                scenario_name=str(parsed_pi.get("scenario_name") or _pick(lang, "రోజువారీ లాభ అంచనా", "रोज़ाना मुनाफा जाँच", "Daily Profit Check")),
                business_category=p_cat,
                unit_label=p_unit,
                selling_price=price,
                unit_cost=cost,
                units_per_day=units,
                founder_hours=p_hours,
                fixed_overhead=p_overhead,
                business_limit=business_limit,
                lang=lang,
                candidate_llm_text=None,
            )
            reply = _pick(lang, "లాభం లెక్కించే ముందు మీ ధర, ఒక్కో వస్తువు ఖర్చు, సంఖ్య, రోజువారీ ఖర్చు, పని గంటలు, వృథా శాతం చూసి నిర్ధారించండి.", "मुनाफ़ा रखने से पहले अपना दाम, प्रति इकाई लागत, संख्या, रोज़ का खर्च, काम के घंटे और बर्बादी जाँचें।", "Review your price, unit cost, units, daily costs, hours and waste before keeping this profit estimate.")
            profit_plan.explanation = reply
            proposal = CoFounderProposal(
                proposal_id=proposal_id,
                intent="plan_profit",
                title=_pick(lang, "లాభం లెక్కకు వివరాలు చూడండి", "मुनाफ़े के लिए विवरण जाँचें", "Review profit inputs"),
                summary=_pick(
                    lang,
                    "ఇది ఇంకా ఉదాహరణ లెక్క మాత్రమే. మీ నిజమైన పని గంటలు, రోజువారీ ఖర్చులు, వృథా శాతం రాసి చూసిన తర్వాతే సేవ్ చేయండి.",
                    "यह अभी सिर्फ़ उदाहरण है। अपने असली काम के घंटे, रोज़ का खर्च और बर्बादी भरकर जाँचें, फिर सहेजें।",
                    "This is a provisional example only. Enter and review your actual work hours, daily expenses and waste before saving.",
                ),
                can_approve=True,
                profit_plan=profit_plan,
            )
    elif intent == "record_money":
        # Use only amounts actually extracted from the utterance, never an LLM default.
        raw_drafts = _extract_flexible_money_drafts(
            message=clean_msg, founder_id=founder_id, category=active_category, lang=lang
        )
        money_drafts = _build_money_draft_proposals(
            raw_drafts=raw_drafts,
            founder_id=founder_id,
            business_limit=business_limit,
            spent_so_far=spent_so_far_inr,
            lang=lang,
            budget_verified=reported_savings is not None,
        )
        unresolved = reported[1] if reported is not None else set()
        question = ""
        if "sale" in unresolved:
            question = _pick(lang, "అమ్మిన వాటికి మొత్తం ఎంత వచ్చింది?", "बिक्री का कुल कितना हुआ?", "What was the total for the sale?")
        if "expense" in unresolved:
            question = (question + " " + _pick(lang, "మొత్తం ఖర్చు ఎంత అయింది?", "खर्च का कुल कितना हुआ?", "What was the total expense?")).strip()
        if "income" in unresolved:
            question = (question + " " + _pick(lang, "మీకు వచ్చిన డబ్బు అమ్మకానికా, ముందుగా ఇచ్చినదా లేక వేరే దానికా?",
                "आपको मिली रकम बिक्री की थी, अग्रिम थी, या किसी और काम की?",
                "Was the payment you received for a sale, an advance, or something else?")).strip()
        if not money_drafts:
            # Zero silent ₹100.00 fabrication!
            intent = "clarify"
            reply = _pick(
                lang,
                "మొత్తం (₹) స్పష్టంగా అర్థం కాలేదు. దయచేసి వస్తువు మరియు ఎంత రూపాయలు జరిగిందో చెప్పండి.",
                "रकम (₹) साफ समझ नहीं आई। कृपया सामान और कितने रुपये हुए फिर बताएं।",
                "I couldn't confirm the exact amount. Please tell me the item and amount in ₹.",
            )
            reply = question or reply
            proposal = CoFounderProposal(
                proposal_id=proposal_id,
                intent="clarify",
                title=_pick(lang, "మొత్తం (₹) చెప్పండి", "रकम (₹) बताएं", "Confirm Amount (₹)"),
                summary=reply,
                can_approve=False,
                clarify_options=[
                    CoFounderClarifyOption(
                        label=_pick(lang, "పాలు ₹120 ఖర్చు", "दूध ₹120 खर्च", "Spent ₹120 on milk"),
                        reply_text=_pick(lang, "పాలు ₹120 ఖర్చు రాయండి", "दूध पर ₹120 खर्च लिखें", "Spent ₹120 on milk"),
                    ),
                    CoFounderClarifyOption(
                        label=_pick(lang, "₹500 అమ్మకం", "₹500 बिक्री", "₹500 cash sale"),
                        reply_text=_pick(lang, "ఈ రోజు ₹500 అమ్మకం వచ్చింది", "आज ₹500 बिक्री हुई", "Received ₹500 cash sale"),
                    ),
                ],
            )
        else:
            first = money_drafts[0]
            reply = _pick(
                lang,
                f"₹{first.amount_inr} {first.localized_action_label} సిద్ధమైంది. సేవ్ చేసే ముందు ఒకసారి సరిచూసి ఆమోదించండి.",
                f"₹{first.amount_inr} {first.localized_action_label} तैयार है। सेव करने से पहले जाँचकर मंज़ूर करें।",
                f"Ready to record ₹{first.amount_inr} {first.localized_action_label}. Review and approve to save.",
            )
            if len(money_drafts) > 1:
                reply = _pick(lang, "నమోదులను వేర్వేరుగా సరిచూసి ఆమోదించండి.",
                              "हर एंट्री अलग देखकर मंज़ूर करें।", "Review and approve each entry separately.")
            if question:
                reply = f"{reply} {question}"
            proposal = CoFounderProposal(
                proposal_id=proposal_id,
                intent="record_money",
                title=_pick(lang, "సేవ్ చేయడానికి సిద్ధం", "सेव के लिए तैयार एंट्री", "Ready to Record"),
                summary=first.warning_text or _pick(
                    lang,
                    "మీరు ఆమోదించే వరకు ఖాతాలో ఏదీ మారదు.",
                    "आपके मंज़ूर करने तक खाते में कुछ नहीं बदलेगा।",
                    "Nothing is saved until you tap Approve & Save.",
                ),
                can_approve=True,
                money_drafts=money_drafts,
            )
    elif intent == "check_schemes":
        scheme_cat = str((llm_data or {}).get("scheme_category") or active_category).strip().lower()
        if (scheme_cat not in _ALLOWED_CATEGORIES or (scheme_cat == "food" and active_category != "food")):
            scheme_cat = active_category
        schemes = _evaluate_verified_schemes(category=scheme_cat, lang=lang, state=resolved_state, area_type=route_area, limit=5)
        reply = _pick(
            lang,
            "మీ వ్యాపారానికి సంబంధించిన పథకాలు, నమోదుల వివరాలు ఇవి. మీ పరిస్థితికి ఏది వర్తిస్తుందో కింద చూడండి.",
            "आपके कारोबार से जुड़ी योजनाएँ और पंजीकरण नीचे हैं। देखें कि किनके लिए और जानकारी चाहिए।",
            "Here are the schemes and registrations to check for this activity. Missing facts mean eligibility is not confirmed.",
        )
        proposal = CoFounderProposal(
            proposal_id=proposal_id,
            intent="check_schemes",
            title=_pick(lang, "నిర్ధారిత పథకాలు & లైసెన్స్‌లు", "सत्यापित योजनाएं व लाइसेंस", "Verified Schemes & Licenses"),
            summary=_pick(
                lang,
                "తుది మంజూరు బ్యాంకు లేదా సంబంధిత శాఖ నిర్ణయంపై ఆధారపడి ఉంటుంది.",
                "अंतिम मंजूरी बैंक या संबंधित सरकारी विभाग पर निर्भर करती है।",
                "Checked strictly via verified policy rules; final sanction rests with the bank/department.",
            ),
            can_approve=False,
            schemes=schemes,
        )
    elif intent == "scan_bill":
        reply = _pick(
            lang,
            "మీ సరఫరాదారు బిల్లు లేదా బ్యాంకు లెటర్ ఫోటో తీయండి — నేను సురక్షితంగా చదివి సరళమైన భాషలో వివరిస్తాను.",
            "अपने बिल या बैंक पत्र की फोटो लें — मैं उसे सुरक्षित रूप से पढ़कर सरल भाषा में समझा दूँगा।",
            "Take a photo of your supplier bill or letter — I'll redact private numbers and explain it plainly.",
        )
        proposal = CoFounderProposal(
            proposal_id=proposal_id,
            intent="scan_bill",
            title=_pick(lang, "బిల్లు చదవండి", "बिल पढ़ें", "Read a Bill"),
            summary=_pick(
                lang,
                "ఆధార్/ఫోన్/బ్యాంక్ నంబర్లు ఆటోమేటిక్‌గా దాచబడతాయి.",
                "आधार, फ़ोन और बैंक नंबर अपने-आप छिपा दिए जाते हैं।",
                "Aadhaar, phone, PAN, and bank account numbers are redacted automatically.",
            ),
            can_approve=False,
            bill_scan_hint=reply,
        )
    elif negated_loan:
        reply = _pick(
            lang,
            "సరే, లోన్ లేదా ఫండింగ్ గురించి చూడటం లేదు. మీ ప్రస్తుత కస్టమర్ గురించి ఏ విషయం పరిశీలించాలి — ఆర్డర్ పరిమాణం, ధర, లేదా చెల్లింపు సమయం?",
            "ठीक है, हम लोन या फंडिंग पर नहीं जा रहे हैं। अपने मौजूदा ग्राहक के बारे में क्या जाँचना चाहते हैं — ऑर्डर की मात्रा, कीमत, या भुगतान का समय?",
            "Understood — skipping loans and funding. What would you like to check about your existing buyer — order quantity, price, or payment terms?",
        )
        clarify_opts = [
            CoFounderClarifyOption(
                label=_pick(lang, "కస్టమర్ ఆర్డర్ పరిమాణం", "ग्राहक के ऑर्डर की मात्रा", "Check buyer order size"),
                reply_text=_pick(lang, "నా ప్రస్తుత కస్టమర్ ఎన్ని యూనిట్లు అడుగుతున్నారు?", "मेरे मौजूदा ग्राहक कितनी मात्रा मांग रहे हैं?", "How many units is my existing buyer asking for?"),
            ),
            CoFounderClarifyOption(
                label=_pick(lang, "చెల్లింపు విధానం", "भुगतान का तरीका", "Check payment timing"),
                reply_text=_pick(lang, "కస్టమర్ వెంటనే చెల్లిస్తారా లేదా అప్పుగా తీసుకుంటారా?", "ग्राहक तुरंत पैसे देंगे या उधार पर लेंगे?", "Will my buyer pay upfront or on credit?"),
            ),
        ]
        proposal = CoFounderProposal(
            proposal_id=proposal_id,
            intent="clarify",
            title=_pick(lang, "మీ ప్రస్తుత కస్టమర్ గురించి", "आपके मौजूदा ग्राहक के बारे में", "About your existing buyer"),
            summary=reply,
            can_approve=False,
            clarify_options=clarify_opts,
        )
    else:
        reply = _pick(
            lang,
            "మీ వ్యాపార ఆలోచన, బడ్జెట్ లేదా ఈ రోజు ఖర్చు/అమ్మకం గురించి చెప్పండి — నేను అన్నీ సిద్ధం చేస్తాను.",
            "अपना बिज़नेस आइडिया, बजट या आज का खर्च/बिक्री बताएं — मैं सब तैयार कर दूँगा।",
            "Tell me your business idea, available budget, or today's sale/expense — I'll prepare the plan for you.",
        )
        raw_cl = (llm_data or {}).get("clarify_options")
        clarify_opts = (
            [
                CoFounderClarifyOption(label=str(o["label"])[:80], reply_text=str(o["reply_text"])[:160])
                for o in raw_cl[:3]
                if isinstance(o, dict) and o.get("label") and o.get("reply_text")
            ]
            if isinstance(raw_cl, list) and raw_cl
            else [
                CoFounderClarifyOption(
                    label=_pick(lang, "కొత్త వ్యాపార ఆలోచన", "नया बिज़नेस आइडिया", "Explore a business idea"),
                    reply_text=_pick(lang, "నాకు ₹10,000 ఉంది, వంట వ్యాపారం మొదలుపెట్టాలి", "मेरे पास ₹10,000 हैं, खाना बिज़नेस शुरू करना है", "I'm good at cooking — help me start with ₹10,000"),
                ),
                CoFounderClarifyOption(
                    label=_pick(lang, "లాభం లెక్కించండి", "मुनाफा जाँचें", "Check real profit"),
                    reply_text=_pick(lang, "15 ప్యాకెట్లు ₹100, ఖర్చు ₹60 — లాభం ఎంత?", "15 पैकेट ₹100, लागत ₹60 — मुनाफा कितना?", "If I sell 15 packs at ₹100, cost ₹60, what's my real profit?"),
                ),
                CoFounderClarifyOption(
                    label=_pick(lang, "పథకాలు & లైసెన్స్‌లు", "सरकारी योजनाएं", "Schemes & licenses"),
                    reply_text=_pick(lang, "నాకు ఏ ప్రభుత్వ పథకాలు వర్తిస్తాయి?", "मेरे काम के लिए कौन सी सरकारी योजनाएं हैं?", "Which government schemes & licenses do I need?"),
                ),
            ]
        )
        proposal = CoFounderProposal(
            proposal_id=proposal_id,
            intent="clarify",
            title=_pick(lang, "ఎక్కడి నుండి మొదలుపెడదాం?", "कहाँ से शुरू करें?", "Where shall we start?"),
            summary=reply,
            can_approve=False,
            clarify_options=clarify_opts,
        )

    # A model paraphrase must not drop a required amount question, relabel an expense, or reintroduce loans.
    if not negated_loan and (reported is None or intent not in {"record_money", "clarify"}):
        prior_reply = reply
        safe_reply_data = llm_data
        if prospective_cost and intent == "business_playbook_guide":
            raw = (llm_data or {}).get("assistant_reply")
            if not isinstance(raw, str) or _SPEND_DIRECTIVE.search(raw) or _decimal_tokens(raw):
                safe_reply_data = None
        reply = _prefer_llm_reply(
            safe_reply_data,
            lang=lang,
            intent=intent,
            fallback=reply,
            proposal=proposal,
            business_category=active_business.business_category if active_business else None,
        )
        if prospective_cost and intent == "business_playbook_guide" and reply != prior_reply:
            reply = f"{reply} {prior_reply}"
    if proposal and proposal.intent == "clarify":
        proposal.summary = reply
    next_suggestions = [item for item in next_suggestions if _script_clean(item, lang)
                        and (not extract_pincode(item) or extract_pincode(item) == active_pincode)]
    if not next_suggestions:
        next_suggestions = [_pick(lang, "తర్వాత ఏం చేయాలి?", "अगला कदम क्या है?", "What should I do next?")]
    spoken = sanitize_tts_text(reply, norm_bcp47)
    # Previews and advice are not acknowledged milestones.
    final_completed = list(existing_completed)
    return CoFounderTurnResponse(
        turn_id=turn_id,
        transcript=clean_msg,
        language_code=norm_bcp47,
        intent=intent,
        assistant_reply=reply,
        spoken_reply=spoken,
        proposal=proposal,
        next_suggestions=next_suggestions,
        provider=used_provider,
        workflow_stage=next_stage,
        completed_stages=final_completed,
        resolved_state=resolved_state,
        resolved_pincode=resolved_pincode,
        resolved_area_type=resolved_area,
        extracted_scope=extracted_scope,
    )

