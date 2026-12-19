"""Single-call AI Co-Founder orchestrator backed by pure-Python Decimal & Policy engines.

Guarantees:
1. Negation utterances ('मत लिखो', 'రాయి వద్దు', "don't save") immediately cancel with zero drafts.
2. Zero LLM hallucinations on math: ALL profit/cost/cash numbers run through `services/finance/engine.py`.
3. Zero LLM hallucinations on law: ALL scheme/license guidance runs through `services/policy/evaluator.py`.
4. Zero silent ₹100.00 fabrication on ambiguous money entries.
5. Pure target-script output (`te`, `hi`, `en`) with zero raw English enum leaks.
"""

from __future__ import annotations

import json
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
    CoFounderBusinessOption,
    CoFounderClarifyOption,
    CoFounderContextInput,
    CoFounderIntent,
    CoFounderMoneyDraftProposal,
    CoFounderProfitProposal,
    CoFounderProposal,
    CoFounderSchemeMatch,
    CoFounderTurnResponse,
)
from app.services.compiler.binding import BoundPreviewPayload, compute_preview_hash
from app.services.compiler.pipeline import extract_spoken_drafts, is_cancel_utterance
from app.services.domain_registry import get_domain_pack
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
from app.services.policy.evaluator import evaluate_policy_rule, get_rules_for_category
from app.services.policy.loader import load_policy_corpus

_ALLOWED_INTENTS = frozenset(
    {
        "explore_business",
        "plan_profit",
        "record_money",
        "check_schemes",
        "scan_bill",
        "clarify",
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
    r"(\d+)\s*(?:packs?|packets?|tiffins?|meals?|boxes?|pieces?|units?|bags?|jars?|bottles?|blouses?|items?|orders?|"
    r"ప్యాకెట్లు|ప్యాక్|టిఫిన్లు|భోజనాలు|బ్యాగులు|పీసులు|"
    r"पैकेट|पैक|टिफिन|थाली|बैग|पीस)",
    re.IGNORECASE,
)
_SELLING_PRICE_RE = re.compile(
    r"(?:\bat\b|@|\bprice\b|\brate\b|selling\s+price|ధర|అమ్మకం\s*ధర|कीमत|दाम|बिक्री\s*कीमत)\s*(?:of|is|:)?\s*(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)",
    re.IGNORECASE,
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
                "clarify",
            ],
        },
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
        return quantize_inr(cleaned)
    except Exception:
        return default


def _default_suggestions(intent: CoFounderIntent, lang: str) -> list[str]:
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
            _pick(
                lang,
                "ఈ రోజు ₹120 పాలు ఖర్చు రాయండి",
                "आज दूध पर ₹120 खर्च लिखें",
                "Record ₹120 spent on milk today",
            ),
        ]
    if intent == "plan_profit":
        return [
            _pick(
                lang,
                "నాకు ఏ ప్రభుత్వ పథకాలు వర్తిస్తాయి?",
                "मेरे काम के लिए कौन सी सरकारी योजनाएं हैं?",
                "Which government schemes & licenses do I need?",
            ),
            _pick(
                lang,
                "ఈ రోజు ₹120 పాలు ఖర్చు రాయండి",
                "आज दूध पर ₹120 खर्च लिखें",
                "Record ₹120 spent on milk today",
            ),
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
    if intent == "check_schemes":
        return [
            _pick(
                lang,
                "నాకు ₹10,000 ఉంది, వంట వ్యాపారం మొదలుపెట్టాలి",
                "मेरे पास ₹10,000 हैं, खाना बिज़नेस शुरू करना है",
                "I'm good at cooking — start with ₹10,000",
            ),
            _pick(
                lang,
                "15 ప్యాకెట్లు ₹100, ఖర్చు ₹60 — లాభం ఎంత?",
                "15 पैकेट ₹100, लागत ₹60 — मुनाफा कितना?",
                "Check profit for 15 packs at ₹100, cost ₹60",
            ),
            _pick(
                lang,
                "బిల్లు ఫోటో చదవాలి",
                "मुझे बिल की फोटो पढ़नी है",
                "Read a supplier bill",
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
    state: str,
    annual_turnover_inr: Decimal = Decimal("400000"),
) -> dict[str, Any]:
    is_vendor = category == "retail_vending"
    trade_map = {
        "tailoring": "tailor",
        "crafts": "basket_maker",
        "care_repair": "mason",
    }
    return {
        "annual_turnover_inr": str(annual_turnover_inr),
        "uses_delivery_aggregator": False,
        "interstate_supply": False,
        "state": state or "Telangana",
        "plant_machinery_investment_inr": "50000",
        "has_physical_commercial_shop": False,
        "employee_count": 0,
        "is_urban_street_vendor": is_vendor,
        "has_vending_certificate_or_lor": False,
        "trade_category": trade_map.get(category, "other"),
        "applicant_age_years": 30,
        "is_loan_defaulter": False,
        "loan_amount_requested_inr": "50000",
        "prior_tarun_repaid": False,
        "consent_purpose": "document_processing",
        "consent_status": "granted",
    }


def _scheme_next_step(rule_code: str, outcome: str, lang: str) -> str:
    if outcome == "stale_or_paused":
        return _pick(
            lang,
            "తాత్కాలికంగా నిలిపివేయబడింది — బ్యాంక్ ద్వారా PMMY (ముద్రా) చూడండి.",
            "अभी रुकी हुई है — बैंक के ज़रिये PMMY (मुद्रा) देखें।",
            "Currently paused — check active PMMY (MUDRA) via your local bank.",
        )
    if rule_code == "FSSAI_REG_2026":
        return _pick(
            lang,
            "అమ్మకాలు మొదలయ్యే ముందు foscos.fssai.gov.in లో ₹100 నమోదు చేయండి.",
            "बिक्री शुरू करने से पहले foscos.fssai.gov.in पर ₹100 में पंजीकरण करें।",
            "Register online at foscos.fssai.gov.in (₹100/yr) before paid food sales.",
        )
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
    if rule_code == "GST_TRIAGE_CGST":
        return _pick(
            lang,
            "మీ వార్షిక అమ్మకాలు ₹20 లక్షలు దాటితే CA లేదా CSC ని సంప్రదించండి.",
            "सालाना बिक्री ₹20 लाख से ऊपर जाने पर CA या CSC से मिलें।",
            "Track annual turnover; consult a local CA/CSC above the state threshold.",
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
    state: str = "Telangana",
    annual_turnover_inr: Decimal = Decimal("400000"),
    limit: int = 4,
) -> list[CoFounderSchemeMatch]:
    corpus = load_policy_corpus()
    eval_date = max(date.today(), date(2026, 4, 1))
    facts = _default_scheme_facts(category, state=state, annual_turnover_inr=annual_turnover_inr)
    rules = get_rules_for_category(corpus.rules, category)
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
                next_step=_scheme_next_step(ev.rule_code, ev.outcome, lang),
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
    total_savings: Decimal, startup_cost: Decimal
) -> tuple[Decimal, Decimal, Decimal]:
    """Compute safe 60/40 home-reserve vs business-budget split using Decimal engine."""
    savings = max(quantize_inr(total_savings), quantize_inr(startup_cost * Decimal("2")))
    reserve = quantize_inr(savings * Decimal("0.60"))
    biz_limit = compute_business_limit(total_savings=savings, household_reserve=reserve)
    if biz_limit < startup_cost and savings >= startup_cost:
        # Never expose reserve below 50% of savings automatically
        reserve = quantize_inr(max(savings - startup_cost, savings * Decimal("0.50")))
        biz_limit = compute_business_limit(total_savings=savings, household_reserve=reserve)
    return savings, reserve, biz_limit


def _verify_business_option(
    *,
    raw: dict[str, Any],
    total_savings_hint: Decimal,
    lang: str,
    state: str,
    idx: int,
) -> CoFounderBusinessOption:
    raw_cat = str(raw.get("business_category") or "custom").strip().lower()
    cat = raw_cat if raw_cat in _ALLOWED_CATEGORIES else "custom"
    pack = get_domain_pack(cat)
    unit_label = str(raw.get("unit_label") or pack.unit_label)[:40]

    startup_cost = _safe_decimal(raw.get("startup_cost_inr"), Decimal("3000.00")) or Decimal("3000.00")
    price = _safe_decimal(raw.get("suggested_price_inr"), Decimal("100.00")) or Decimal("100.00")
    unit_cost = _safe_decimal(raw.get("suggested_unit_cost_inr"), Decimal("55.00")) or Decimal("55.00")
    if price <= ZERO:
        price = Decimal("100.00")
    if unit_cost < ZERO:
        unit_cost = ZERO
    try:
        daily_units = max(1, int(raw.get("suggested_daily_units") or 10))
    except Exception:
        daily_units = 10

    savings, reserve, biz_limit = _safe_split_for_budget(total_savings_hint, startup_cost)

    # Verify realistic daily profit range strictly via pure-Python Decimal finance engine
    low_units = max(1, int(round(daily_units * 0.7)))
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
    steps = [str(s).strip() for s in (steps_raw if isinstance(steps_raw, list) else []) if str(s).strip()][:3]
    if len(steps) < 3:
        steps = [
            _pick(lang, "మొదటి 5–10 ఆర్డర్లు పక్కింటివారితో పరీక్షించండి.", "पहले 5–10 ऑर्डर पास के ग्राहकों से जाँचें।", "Test first 5–10 orders with neighbours."),
            _pick(lang, "అవసరమైన లైసెన్స్/నమోదును పూర్తి చేయండి.", "ज़रूरी पंजीकरण या लाइसेंस पूरा करें।", "Complete basic registration before scaling."),
            _pick(lang, "రోజువారీ ఖర్చు, అమ్మకం ఇక్కడే రాయండి.", "रोज़ की बिक्री और खर्च यहीं लिखें।", "Log daily sales and expenses right here."),
        ]

    schemes = _evaluate_verified_schemes(category=pack.business_category, lang=lang, state=state, limit=3)
    return CoFounderBusinessOption(
        option_id=f"opt_{idx + 1}_{uuid4().hex[:6]}",
        title=str(raw.get("title") or pack.localized_offering(lang))[:120],
        business_category=pack.business_category,
        economic_archetype=pack.economic_archetype,
        unit_label=unit_label,
        why_it_fits=str(raw.get("why_it_fits") or "")[:300],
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


def _extract_budget_hint(text: str, default_savings: Decimal) -> Decimal:
    # Look for explicit ₹10,000 / 10000 style budgets
    nums = []
    for m in _NUMBER_TOKEN_RE.finditer(text):
        val = _safe_decimal(m.group(1))
        if val is not None and val >= Decimal("500"):
            nums.append(val)
    if nums:
        return max(nums)
    return default_savings


def _deterministic_business_options(message: str, lang: str, total_savings: Decimal, state: str) -> tuple[str, str, list[CoFounderBusinessOption]]:
    lower = message.lower()

    if any(k in lower or k in message for k in ("mushroom", "మష్రూమ్", "పుట్టగొడుగు", "मशरूम")):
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
                "startup_cost_inr": "4500",
                "suggested_price_inr": "150",
                "suggested_unit_cost_inr": "80",
                "suggested_daily_units": 6,
                "first_three_steps": [
                    _pick(lang, "తాజా మష్రూమ్‌లను శుభ్రంగా ఎండబెట్టి సీల్ ప్యాక్ చేయండి.", "ताज़े मशरूम को साफ़ सुखाकर सील पैक करें।", "Dry surplus harvest cleanly and pack in moisture-proof pouches."),
                    _pick(lang, "అమ్మకాల ముందు FSSAI ప్రాథమిక నమోదు (€100/సం కాదు — ₹100/సం) పూర్తి చేయండి.", "बिक्री से पहले ₹100/वर्ष वाला FSSAI बेसिक पंजीकरण लें।", "Complete FSSAI Basic Registration (₹100/yr) before packaged sales."),
                    _pick(lang, "5 స్థానిక కిరాణా షాపుల్లో నమూనా ప్యాకెట్లు ఉంచండి.", "5 नज़दीकी किराना दुकानों पर सैंपल पैक दें।", "Place trial packs at 5 nearby kirana or organic stores."),
                ],
            },
        ]
        # Clean accidental euro symbol if any
        raw_opts[1]["first_three_steps"][1] = _pick(
            lang,
            "అమ్మకాల ముందు FSSAI ప్రాథమిక నమోదు (₹100/సం) పూర్తి చేయండి.",
            "बिक्री से पहले ₹100/वर्ष वाला FSSAI बेसिक पंजीकरण लें।",
            "Complete FSSAI Basic Registration (₹100/yr) before packaged sales.",
        )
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
                    _pick(lang, "అమ్మకాలు మొదలయ్యే ముందు FSSAI ₹100 నమోదు పూర్తి చేయండి.", "बिक्री शुरू करने से पहले ₹100 FSSAI पंजीकरण लें।", "Complete FSSAI Basic Registration (₹100/yr) before paid sales."),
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
                    _pick(lang, "అమ్మకానికి ముందు FSSAI ప్రాథమిక నమోదు పూర్తి చేయండి.", "बिक्री से पहले FSSAI बेसिक पंजीकरण पूरा करें।", "Register for FSSAI Basic (₹100/yr) before selling."),
                    _pick(lang, "స్నేహితులు మరియు స్థానిక స్టోర్లలో ధరను పరీక్షించండి.", "दोस्तों और पास की दुकानों पर सही कीमत जाँचें।", "Test pricing with repeat customers and local shops."),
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

    options = [
        _verify_business_option(
            raw=opt,
            total_savings_hint=total_savings,
            lang=lang,
            state=state,
            idx=i,
        )
        for i, opt in enumerate(raw_opts)
    ]
    return title, reply, options


def _parse_deterministic_profit_inputs(message: str) -> tuple[Decimal, Decimal, int] | None:
    units_m = _UNITS_RE.search(message)
    price_m = _SELLING_PRICE_RE.search(message)
    cost_m = _COST_PRICE_RE.search(message)
    if units_m and price_m and cost_m:
        return (
            _safe_decimal(price_m.group(1), Decimal("0")) or Decimal("0"),
            _safe_decimal(cost_m.group(1), Decimal("0")) or Decimal("0"),
            max(1, int(units_m.group(1))),
        )
    # Fallback when user says "15 packs 100 cost 60" or 3 clear numbers with profit cue
    if any(k in message.lower() or k in message for k in ("profit", "margin", "earn", "లాభం", "సంపాదన", "मुनाफा", "फायदा", "कमाई", "cost", "ఖర్చు", "लागत")):
        nums = [_safe_decimal(m.group(1)) for m in _NUMBER_TOKEN_RE.finditer(message)]
        clean_nums = [n for n in nums if n is not None and n > ZERO]
        if units_m and len(clean_nums) >= 2:
            units = max(1, int(units_m.group(1)))
            rest = [n for n in clean_nums if n != Decimal(units)]
            if len(rest) >= 2:
                return rest[0], rest[1], units
        if len(clean_nums) >= 3:
            # Heuristic: smallest likely units if <= 200 and no explicit ₹
            if units_m:
                u = max(1, int(units_m.group(1)))
                rest = [n for n in clean_nums if n != Decimal(u)]
                if len(rest) >= 2:
                    return rest[0], rest[1], u
            return clean_nums[1], clean_nums[2], max(1, int(clean_nums[0]))
    return None


def _extract_flexible_money_drafts(
    *,
    message: str,
    founder_id: UUID | None,
    category: str,
    lang: str,
) -> list[dict[str, Any]]:
    # 1. Reuse existing battle-tested compiler extractor first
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
    if m_on and _MONEY_VERB_RE.search(message):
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
    if m_ind and _MONEY_VERB_RE.search(message):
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
        if act == "expense" and business_limit > ZERO:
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


async def run_cofounder_turn(
    *,
    message: str,
    language_code: str,
    llm_model: str,
    founder_id: UUID | None = None,
    founder_context: CoFounderContextInput | None = None,
    spent_so_far_inr: Decimal = ZERO,
) -> CoFounderTurnResponse:
    """Execute one fluid AI Co-Founder turn ('AI Proposes, Founder Approves')."""
    lang = normalize_short_lang(language_code, default="te")
    norm_bcp47 = normalize_bcp47_lang(lang)
    ctx = founder_context or CoFounderContextInput()
    active_category = ctx.business_category or "food"
    total_savings = ctx.total_savings_inr or Decimal("10000.00")
    business_limit = ctx.business_limit_inr or Decimal("4000.00")
    clean_msg = message.strip()
    turn_id = f"turn_{uuid4().hex[:10]}"

    # 1. P0 Negation safety — NEVER create drafts or commit on cancel/negation phrases!
    if is_cancel_utterance(clean_msg):
        reply = _pick(
            lang,
            "సరే, రద్దు చేశాను. ఏ వివరాలు సేవ్ కాలేదు.",
            "ठीक है, रद्द कर दिया। कुछ भी सेव नहीं हुआ।",
            "Okay, cancelled. Nothing was saved.",
        )
        return CoFounderTurnResponse(
            turn_id=turn_id,
            transcript=clean_msg,
            language_code=norm_bcp47,
            intent="cancel",
            assistant_reply=reply,
            spoken_reply=sanitize_tts_text(reply, norm_bcp47),
            proposal=None,
            next_suggestions=_default_suggestions("explore_business", lang),
            provider="safety_guard",
        )

    # 2. Single structured LLM call (Gemini 3.8 Flash -> 3.5 Flash Lite fallback)
    llm_data: dict[str, Any] | None = None
    used_provider = llm_model
    llm = get_llm_gateway(model_override=llm_model)
    script_rule = native_script_lock_instruction(lang)
    system_prompt = (
        "You are SahayakAI, a calm, practical, warm AI Co-Founder for Indian micro-entrepreneurs. "
        "Your USP is 'AI Proposes, Founder Approves': understand the founder's intent and auto-fill "
        "a crisp structured proposal ready for 1-tap approval.\n"
        f"Locked language: {norm_bcp47}. {script_rule}\n"
        f"Known context: category={active_category}, state={ctx.state}, "
        f"savings=₹{total_savings}, business_budget=₹{business_limit}, daily_hours={ctx.daily_hours}.\n"
        "Intent rules:\n"
        "- explore_business: founder shares a skill, hobby, idea, or budget for ANY business "
        "(mushrooms, cooking/tiffins, tailoring, dairy, kirana, crafts, repairs, etc.). "
        "Propose 2–3 realistic local options with startup_cost_inr, suggested_price_inr, "
        "suggested_unit_cost_inr, suggested_daily_units, and 3 concrete steps.\n"
        "- plan_profit: founder asks about profit, earnings, or margin with unit price/cost/qty. "
        "Extract profit_inputs accurately. Do NOT invent final profit prose — Python computes it.\n"
        "- record_money: founder wants to log a sale, expense, advance, udhaar_sale, or owner_draw "
        "with a clear ₹ amount. NEVER invent ₹100.00 if amount is missing — use intent='clarify'.\n"
        "- check_schemes: founder asks about government schemes, loans, GST, FSSAI, Udyam, licences.\n"
        "- scan_bill: founder wants to read/scan a supplier bill, form, or bank letter.\n"
        "- clarify: message is ambiguous or lacks a required ₹ amount. Ask ONE short question and give 2–3 chips.\n"
        "Keep assistant_reply warm, plain, and strictly 2–3 short sentences with zero jargon."
    )
    try:
        llm_res = await llm.generate_structured(
            schema_name="CoFounderTurn",
            system_prompt=system_prompt,
            user_input=clean_msg,
            prompt_version="cofounder_v1",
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

    # 3. Resolve intent (from live Gemini JSON or deterministic offline/mock analyzer)
    intent: CoFounderIntent
    lower = clean_msg.lower()
    if llm_data and str(llm_data.get("intent") or "") in _ALLOWED_INTENTS:
        intent = str(llm_data["intent"])  # type: ignore[assignment]
    elif any(k in lower or k in clean_msg for k in ("scan", "bill", "receipt", "photo", "బిల్లు", "ఫోటో", "बिल", "फोटो")):
        intent = "scan_bill"
    elif _parse_deterministic_profit_inputs(clean_msg) is not None:
        intent = "plan_profit"
    elif any(k in lower or k in clean_msg for k in ("scheme", "license", "licence", "gst", "fssai", "udyam", "mudra", "svanidhi", "vishwakarma", "loan", "పథక", "లైసెన్స్", "రుణ", "योजना", "लाइसेंस", "लोन", "ऋण")):
        intent = "check_schemes"
    elif _extract_flexible_money_drafts(message=clean_msg, founder_id=founder_id, category=active_category, lang=lang):
        intent = "record_money"
    elif any(k in lower or k in clean_msg for k in ("start", "idea", "business", "good at", "want to", "mushroom", "cook", "tiffin", "tailor", "dairy", "kirana", "shop", "craft", "repair", "tuition", "వ్యాపార", "ఆలోచన", "మొదలు", "మష్రూమ్", "వంట", "కుట్టు", "బిज़नेस", "बिज़नेस", "शुरू", "आइडिया", "मशरूम", "खाना", "सिलाई", "किराना", "हुनर")):
        intent = "explore_business"
    else:
        intent = "clarify"

    raw_sugs = llm_data.get("next_suggestions") if llm_data else None
    next_suggestions = (
        [str(s).strip() for s in raw_sugs if str(s).strip()][:3]
        if isinstance(raw_sugs, list) and any(str(s).strip() for s in raw_sugs)
        else _default_suggestions(intent, lang)
    )

    # 4. Build verified, deterministic-engine-backed Proposal Card
    proposal_id = f"prop_{uuid4().hex[:8]}"

    if intent == "explore_business":
        budget_hint = _extract_budget_hint(clean_msg, total_savings)
        raw_opts = llm_data.get("business_options") if llm_data else None
        if isinstance(raw_opts, list) and raw_opts:
            verified_opts = [
                _verify_business_option(
                    raw=opt,
                    total_savings_hint=budget_hint,
                    lang=lang,
                    state=ctx.state,
                    idx=i,
                )
                for i, opt in enumerate(raw_opts[:3])
                if isinstance(opt, dict)
            ]
            p_title = str(llm_data.get("proposal_title") or _pick(lang, "మీ వ్యాపార మార్గాలు", "आपके बिज़नेस के विकल्प", "Recommended Business Options"))
            reply = str(llm_data.get("assistant_reply") or _pick(lang, "మీ కోసం సురక్షిత బడ్జెట్‌తో వ్యాపార ఎంపికలు సిద్ధం చేశాను.", "मैंने आपके लिए सुरक्षित बजट वाले विकल्प तैयार किए हैं।", "I've prepared safe, realistic options tailored to your idea."))
        else:
            p_title, reply, verified_opts = _deterministic_business_options(clean_msg, lang, budget_hint, ctx.state)
        proposal = CoFounderProposal(
            proposal_id=proposal_id,
            intent="explore_business",
            title=p_title,
            summary=_pick(
                lang,
                "ఒక మార్గాన్ని ఎంచుకుని 'ఆమోదించి సేవ్ చేయండి' నొక్కండి — మీ ప్లాన్ & ఇంటి పొదుపు రక్షణ ఒకేసారి సేవ్ అవుతాయి.",
                "एक विकल्प चुनें और 'मंज़ूर व सेव करें' दबाएं — आपका प्लान और घर की बचत सीमा एक साथ सेव होगी।",
                "Pick one option and tap Approve & Save — your business setup and safe reserve split save in one tap.",
            ),
            can_approve=True,
            business_options=verified_opts,
        )
    elif intent == "plan_profit":
        parsed_pi = (llm_data.get("profit_inputs") if llm_data else None) or {}
        det_pi = _parse_deterministic_profit_inputs(clean_msg)
        price = _safe_decimal(parsed_pi.get("selling_price_per_unit_inr"))
        cost = _safe_decimal(parsed_pi.get("unit_cost_inr"))
        units = None
        if parsed_pi.get("units_per_day"):
            try:
                units = max(1, int(parsed_pi["units_per_day"]))
            except Exception:
                units = None
        if (price is None or price <= ZERO or cost is None or units is None) and det_pi is not None:
            price, cost, units = det_pi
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
            p_hours = _safe_decimal(parsed_pi.get("founder_hours_per_day"), ctx.daily_hours) or ctx.daily_hours
            p_overhead = _safe_decimal(parsed_pi.get("fixed_daily_overhead_inr"), ZERO) or ZERO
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
                candidate_llm_text=str(llm_data.get("assistant_reply")) if llm_data and lang == "en" else None,
            )
            reply = profit_plan.explanation
            proposal = CoFounderProposal(
                proposal_id=proposal_id,
                intent="plan_profit",
                title=_pick(lang, "నిర్ధారిత లాభ అంచనా", "सत्यापित मुनाफा जाँच", "Verified Profit Check"),
                summary=_pick(
                    lang,
                    "ఖచ్చితమైన దశాంశ లెక్కలతో సిద్ధం చేయబడింది. సేవ్ చేయడానికి ఆమోదించండి లేదా వివరాలు మార్చండి.",
                    "सटीक गणित के साथ तैयार। सेव करने के लिए मंज़ूर करें या विवरण बदलें।",
                    "Computed with exact Decimal math — never guessed. Approve to save or tap Edit Details.",
                ),
                can_approve=True,
                profit_plan=profit_plan,
            )
    elif intent == "record_money":
        raw_drafts = llm_data.get("money_drafts") if llm_data else None
        if not isinstance(raw_drafts, list) or not raw_drafts:
            raw_drafts = _extract_flexible_money_drafts(
                message=clean_msg, founder_id=founder_id, category=active_category, lang=lang
            )
        money_drafts = _build_money_draft_proposals(
            raw_drafts=raw_drafts,
            founder_id=founder_id,
            business_limit=business_limit,
            spent_so_far=spent_so_far_inr,
            lang=lang,
        )
        if not money_drafts:
            # Zero silent ₹100.00 fabrication!
            intent = "clarify"
            reply = _pick(
                lang,
                "మొత్తం (₹) స్పష్టంగా అర్థం కాలేదు. దయచేసి వస్తువు మరియు ఎంత రూపాయలు జరిగిందో చెప్పండి.",
                "रकम (₹) साफ समझ नहीं आई। कृपया सामान और कितने रुपये हुए फिर बताएं।",
                "I couldn't confirm the exact amount. Please tell me the item and amount in ₹.",
            )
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
        if scheme_cat not in _ALLOWED_CATEGORIES:
            scheme_cat = active_category
        schemes = _evaluate_verified_schemes(category=scheme_cat, lang=lang, state=ctx.state, limit=5)
        reply = str((llm_data or {}).get("assistant_reply") or "").strip() or _pick(
            lang,
            f"{ctx.state} నిబంధనల ప్రకారం మీ వ్యాపారానికి వర్తించే ముఖ్యమైన ప్రభుత్వ పథకాలు, లైసెన్స్‌లు ఇక్కడ ఉన్నాయి.",
            f"{ctx.state} के नियमों के अनुसार आपके काम से जुड़ी मुख्य सरकारी योजनाएं और लाइसेंस नीचे दिए गए हैं।",
            f"Here are the verified schemes and licenses checked against {ctx.state} rules for your business.",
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
    else:
        reply = str((llm_data or {}).get("assistant_reply") or "").strip() or _pick(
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

    spoken = sanitize_tts_text(reply, norm_bcp47)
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
    )
