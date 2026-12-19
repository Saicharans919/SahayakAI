"""Deterministic effective-dated policy evaluator returning strictly 4 states.

Always runs BEFORE any pgvector RAG explanation. Never delegates eligibility to an LLM.
Enforces strict category routing so non-food founders NEVER receive FSSAI requirements (A21).
"""

from datetime import date
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.services.policy.loader import AuditableRuleSeed

EvaluationOutcome = Literal[
    "applicable",
    "not_applicable",
    "missing_facts",
    "stale_or_paused",
]


class PolicyEvaluationResult(BaseModel):
    rule_code: str
    scheme_name: str
    outcome: EvaluationOutcome
    matched_tier: str | None = None
    missing_facts: list[str] = Field(default_factory=list)
    reason_en: str
    reason_te: str
    reason_hi: str = ""
    guardrail: str
    guardrail_te: str = ""
    guardrail_hi: str = ""
    source_url: str
    document_id: str
    effective_from: date
    retrieved_at: str
    fallback_rule_codes: list[str] = Field(default_factory=list)


_SPECIAL_CATEGORY_STATES = frozenset({"manipur", "mizoram", "nagaland", "tripura"})
_GST_20L_OPT_OUT_STATES = frozenset(
    {
        "telangana",
        "arunachal pradesh",
        "meghalaya",
        "puducherry",
        "sikkim",
        "uttarakhand",
    }
)


# Display labels are separate from the machine-readable field keys.
_MISSING_FACT_LABELS: dict[str, tuple[str, str, str]] = {
    "annual_turnover_inr": ('total sales in a year', 'ఏడాదిలో మొత్తం అమ్మకాలు', 'साल भर की कुल बिक्री'),
    "kind_of_business": ('type of food business', 'మీ ఆహార వ్యాపారం ఏ రకమో', 'खाने के कारोबार का प्रकार'),
    "daily_meal_capacity": ('how many meals you can prepare per day', 'రోజుకు ఎన్ని భోజనాలు తయారు చేయగలరో', 'एक दिन में कितने लोगों का खाना बना सकते हैं'),
    "sales_channel": ('where or how you sell', 'ఎక్కడ లేదా ఎలా అమ్ముతారో', 'कहाँ या कैसे बेचते हैं'),
    "trade_category": ('what kind of work you do', 'మీరు చేసే పని ఏదో', 'आप किस तरह का काम करते हैं'),
    "applicant_age_years": ("the applicant's age", 'దరఖాస్తు చేసేవారి వయసు', 'आवेदन करने वाले की उम्र'),
    "is_urban_street_vendor": ('whether you sell on the street in a town or city', 'పట్టణంలో వీధిలో అమ్ముతారో లేదో', 'क्या आप शहर या कस्बे में सड़क पर सामान बेचते हैं'),
    "has_vending_certificate_or_lor": ('whether you have a street vending certificate or a recommendation letter', 'వీధి వ్యాపార ధ్రువపత్రం లేదా సిఫార్సు లేఖ ఉందో లేదో', 'क्या आपके पास सड़क पर सामान बेचने का प्रमाणपत्र या सिफ़ारिश पत्र है'),
    "has_physical_commercial_shop": ('whether you have a shop or a separate place for your business', 'వ్యాపారం కోసం దుకాణం లేదా ప్రత్యేక స్థలం ఉందో లేదో', 'क्या आपके पास दुकान या काम की अलग जगह है'),
    "employee_count": ('number of employees', 'ఉద్యోగుల సంఖ్య', 'कर्मचारियों की संख्या'),
    "plant_machinery_investment_inr": ('how much you invested in machinery and equipment', 'వ్యాపార యంత్రాలు, పరికరాలపై ఎంత పెట్టుబడి పెట్టారో', 'मशीनों और उपकरणों में कितना पैसा लगाया है'),
    "uses_delivery_aggregator": ('whether you take orders through a delivery app', 'డెలివరీ యాప్ ద్వారా ఆర్డర్లు తీసుకుంటారో లేదో', 'क्या आप डिलीवरी ऐप से ऑर्डर लेते हैं'),
    "interstate_supply": ('whether you sell goods or provide services to another state', 'వేరే రాష్ట్రానికి సరుకులు అమ్ముతారో లేదా సేవలు అందిస్తారో', 'क्या आप दूसरे राज्य में सामान बेचते हैं या सेवाएँ देते हैं'),
    "loan_amount_requested_inr": ('how much you want to borrow', 'ఎంత రుణం కావాలో', 'कितना ऋण चाहिए'),
    "is_loan_defaulter": ('whether a previous loan went into default', 'గతంలో తీసుకున్న రుణం చెల్లించకపోవడంతో డిఫాల్ట్\u200cగా నమోదైందో లేదో', 'क्या किसी पुराने ऋण का भुगतान न होने से उसे डिफ़ॉल्ट माना गया'),
    "prior_tarun_repaid": ('whether you fully repaid a previous Tarun loan', 'గతంలో తీసుకున్న తరుణ్ రుణం పూర్తిగా చెల్లించారో లేదో', 'क्या आपने पिछला तरुण ऋण पूरा चुका दिया'),
    "project_cost_inr": ('total project cost', 'ప్రాజెక్టుకు అయ్యే మొత్తం ఖర్చు', 'परियोजना की कुल लागत'),
    "consent_purpose": ('what the permission is for', 'దేనికి అనుమతి అడిగారో', 'अनुमति किस काम के लिए है'),
    "consent_status": ('whether you gave or withdrew permission', 'అనుమతి ఇచ్చారో లేదా వెనక్కి తీసుకున్నారో', 'क्या आपने अनुमति दी या वापस ले ली'),
    "area_type": ('whether your business is in an urban or rural area', 'మీ వ్యాపారం పట్టణ ప్రాంతంలో ఉందా, గ్రామీణ ప్రాంతంలో ఉందా', 'आपका काम शहरी इलाके में है या ग्रामीण इलाके में'),
    "state": ('the state where your business operates', 'మీ వ్యాపారం ఉన్న రాష్ట్రం', 'आपका काम किस राज्य में है'),
    "business_category": ('type of business', 'మీ వ్యాపారం ఏ రకమో', 'कारोबार का प्रकार'),
}

_GENERIC_MISSING_FACT = (
    "another detail about your business or application",
    "మీ వ్యాపారం లేదా దరఖాస్తుకు సంబంధించిన మరో విషయం",
    "आपके कारोबार या आवेदन की एक और जानकारी",
)


def _missing_fact_reasons(keys: list[str]) -> dict[str, str]:
    # Unknown keys share one fallback label; never echo field names or values.
    labels = [_MISSING_FACT_LABELS.get(key, _GENERIC_MISSING_FACT) for key in keys]
    en, te, hi = (
        "; ".join(dict.fromkeys(label[index] for label in labels))
        for index in range(3)
    )
    return {
        "reason_en": f"To finish this check, please confirm: {en}.",
        "reason_te": f"ఈ తనిఖీ పూర్తి చేయడానికి ఈ వివరాలు చెప్పండి: {te}.",
        "reason_hi": f"यह जाँच पूरी करने के लिए ये जानकारी दें: {hi}।",
    }


def get_rules_for_category(
    rules: list[AuditableRuleSeed],
    business_category: str | None,
) -> list[AuditableRuleSeed]:
    """Filter auditable policy rules strictly by business_category (A21)."""
    category = (business_category or "food").strip().lower()
    return [
        r
        for r in rules
        if "all" in r.applicable_categories or category in r.applicable_categories
    ]


def evaluate_policy_rule(
    rule: AuditableRuleSeed,
    facts: dict[str, Any],
    *,
    as_of: date | None = None,
    business_category: str | None = None,
) -> PolicyEvaluationResult:
    """Deterministically evaluate an auditable rule against confirmed founder facts."""
    eval_date = as_of or date.today()
    category = (
        business_category
        or str(facts.get("business_category") or "")
        or "food"
    ).strip().lower()

    base_meta = {
        "rule_code": rule.rule_code,
        "scheme_name": rule.scheme_name,
        "guardrail": rule.guardrail,
        "guardrail_te": rule.guardrail_te or rule.guardrail,
        "guardrail_hi": rule.guardrail_hi or rule.guardrail,
        "source_url": str(rule.source_url),
        "document_id": rule.document_id,
        "effective_from": rule.effective_from,
        "retrieved_at": rule.retrieved_at.isoformat(),
        "fallback_rule_codes": list(rule.fallback_rule_codes),
    }

    # 0. Strict domain category routing (A21: never apply food-only FSSAI to non-food trades)
    if (
        "all" not in rule.applicable_categories
        and category not in rule.applicable_categories
        and not (rule.rule_code == "PM_SVANIDHI_2020" and str(facts.get("area_type") or "").strip().lower() == "rural_aspirational")
    ):
        return PolicyEvaluationResult(
            **base_meta,
            outcome="not_applicable",
            reason_en=(
                f"{rule.scheme_name} does not apply to business category '{category}'."
            ),
            reason_te=(
                f"'{category}' వ్యాపార విభాగానికి {rule.scheme_name} వర్తించదు."
            ),
            reason_hi=(
                f"'{category}' व्यापार श्रेणी के लिए {rule.scheme_name} लागू नहीं है।"
            ),
        )

    # 1. Status & effective-date staleness check (blocks paused PMEGP & superseded rules — A09)
    if rule.status in ("paused", "superseded"):
        return PolicyEvaluationResult(
            **base_meta,
            outcome="stale_or_paused",
            reason_en=(
                f"{rule.scheme_name} is currently marked '{rule.status}'. "
                "Fresh recommendations are blocked pending official verification."
            ),
            reason_te=(
                f"{rule.scheme_name} ప్రస్తుతం తాత్కాలికంగా నిలిపివేయబడింది. "
                "అధికారిక నిర్ధారణ వచ్చే వరకు కొత్త దరఖాస్తులు సిఫార్సు చేయబడవు."
            ),
            reason_hi=(
                f"{rule.scheme_name} फिलहाल रुकी हुई है। "
                "सरकारी पुष्टि आने तक नए आवेदन की सलाह नहीं दी जाती।"
            ),
        )

    if eval_date < rule.effective_from or (
        rule.effective_to is not None and eval_date > rule.effective_to
    ):
        return PolicyEvaluationResult(
            **base_meta,
            outcome="stale_or_paused",
            reason_en=(
                f"{rule.scheme_name} is outside its effective window "
                f"({rule.effective_from} to {rule.effective_to or 'open'})."
            ),
            reason_te=(
                f"{rule.scheme_name} నిబంధన ప్రస్తుత తేదీకి అమలులో లేదు. "
                "అధికారిక పోర్టల్‌లో నిర్ధారించండి."
            ),
            reason_hi=(
                f"{rule.scheme_name} नियम अभी लागू अवधि में नहीं है। "
                "सरकारी पोर्टल पर जाँच करें।"
            ),
        )

    # Area routing chooses a conversation to have, not a legal eligibility decision.
    # Apply this before testing for unrelated urban documents. Preserve the old path
    # when no area is supplied; status and effective dates already took precedence.
    area = str(facts.get("area_type") or "").strip().lower()
    if rule.rule_code == "PM_SVANIDHI_2020" and area == "rural_aspirational":
        return PolicyEvaluationResult(
            **{**base_meta, "fallback_rule_codes": ["DAY_NRLM_SHG_CREDIT", "PMMY_MUDRA"]},
            outcome="not_applicable",
            reason_en="For this rural enquiry, ask the block mission about self-help group bank linkage or ask a bank about Mudra. If your vending site is urban or peri-urban, verify its coverage with the local body.",
            reason_te="ఈ ప్రాంతంలో స్వయం సహాయక సంఘ రుణం గురించి మండల కార్యాలయంలో, ముద్ర రుణం గురించి బ్యాంకులో అడగండి. మీరు అమ్మే చోటు పట్టణంలో లేదా పట్టణానికి దగ్గరగా ఉంటే స్థానిక సంస్థ వద్ద స్వనిధి వర్తిస్తుందో తెలుసుకోండి.",
            reason_hi="इस क्षेत्र में समूह ऋण के लिए ब्लॉक कार्यालय या मुद्रा ऋण के लिए बैंक से पूछें। अगर बिक्री की जगह शहर में या उसके पास है तो स्थानीय निकाय से स्वनिधि का क्षेत्र जाँचें।",
        )

    if rule.rule_code in {"DAY_NRLM_SHG_CREDIT", "RSETI_FREE_TRAINING"}:
        if area not in {"metro", "rural_aspirational"}:
            return PolicyEvaluationResult(
                **base_meta, outcome="missing_facts", missing_facts=["area_type"],
                **_missing_fact_reasons(["area_type"]),
            )
        if area == "metro":
            return PolicyEvaluationResult(
                **base_meta, outcome="not_applicable",
                reason_en="This referral is for a rural enquiry. If the business operates in a village, confirm the operating area.",
                reason_te="ఇది గ్రామీణ ప్రాంతానికి సంబంధించిన సమాచారం. వ్యాపారం గ్రామంలో ఉంటే ఆ ప్రాంతాన్ని నిర్ధారించండి.",
                reason_hi="यह जानकारी ग्रामीण इलाके के लिए है। काम गाँव में है तो उस इलाके की पुष्टि करें।",
            )
        if rule.rule_code == "DAY_NRLM_SHG_CREDIT":
            missions = {
                "telangana": ("SERP Telangana", "తెలంగాణ సెర్ప్", "तेलंगाना सर्प"),
                "uttar pradesh": ("UPSRLM", "ఉత్తరప్రదేశ్ గ్రామీణ జీవనోపాధి మిషన్", "उत्तर प्रदेश राज्य ग्रामीण आजीविका मिशन"),
                "bihar": ("JEEViKA Bihar", "బిహార్ జీవిక", "बिहार जीविका"),
            }
            en, te, hi = missions.get(
                str(facts.get("state") or "").strip().lower(),
                ("the state rural livelihoods mission", "రాష్ట్ర గ్రామీణ జీవనోపాధి మిషన్", "राज्य ग्रामीण आजीविका मिशन"),
            )
            return PolicyEvaluationResult(
                **base_meta, outcome="applicable",
                reason_en=f"Ask {en} at the block office about joining a women's self-help group and bank linkage. The group and bank must check the application; credit is not assured.",
                reason_te=f"{te} స్థానిక కార్యాలయంలో మహిళా స్వయం సహాయక సంఘంలో చేరడం, బ్యాంకు రుణం గురించి అడగండి. సంఘం, బ్యాంకు పరిశీలించిన తర్వాతే నిర్ణయం తీసుకుంటాయి.",
                reason_hi=f"{hi} के ब्लॉक कार्यालय से महिला स्वयं सहायता समूह और बैंक ऋण की प्रक्रिया पूछें। अंतिम फैसला समूह और बैंक की जाँच पर है।",
            )
        return PolicyEvaluationResult(
            **base_meta, outcome="applicable",
            reason_en="Ask the district bank-sponsored RSETI about free residential training. Confirm course, intake criteria, dates and a place before travel; training does not guarantee credit.",
            reason_te="జిల్లాలో బ్యాంకు ఆధ్వర్యంలోని గ్రామీణ స్వయం ఉపాధి శిక్షణ కేంద్రంలో ఉచిత వసతి శిక్షణ గురించి అడగండి. వెళ్లే ముందు కోర్సు, అర్హత, తేదీ, సీటు నిర్ధారించుకోండి. శిక్షణతో రుణం ఖాయం కాదు.",
            reason_hi="ज़िले के बैंक प्रायोजित ग्रामीण स्वरोज़गार प्रशिक्षण केंद्र से मुफ़्त आवासीय प्रशिक्षण की जानकारी लें। जाने से पहले पाठ्यक्रम, पात्रता, तारीख और सीट जाँचें। प्रशिक्षण से ऋण पक्का नहीं होता।",
        )

    # 2. Missing required facts check (never fabricate defaults — A09)
    missing = [key for key in rule.required_facts if key not in facts or facts[key] is None]
    if missing:
        return PolicyEvaluationResult(
            **base_meta,
            outcome="missing_facts",
            missing_facts=missing,
            **_missing_fact_reasons(missing),
        )

    # 3. Rule-specific deterministic threshold triage (exact Decimal math)
    if rule.rule_code == "FSSAI_REG_2026":
        turnover = Decimal(str(facts["annual_turnover_inr"]))
        if turnover <= Decimal("15000000"):
            tier = "Basic Registration (₹100/yr)"
            tier_te = "ప్రాథమిక నమోదు (₹100/సం)"
            tier_hi = "बुनियादी पंजीकरण (₹100/वर्ष)"
        elif turnover <= Decimal("500000000"):
            tier = "State Licence"
            tier_te = "రాష్ట్ర లైసెన్స్"
            tier_hi = "राज्य लाइसेंस"
        else:
            tier = "Central Licence"
            tier_te = "కేంద్ర లైసెన్స్"
            tier_hi = "केंद्रीय लाइसेंस"
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=tier,
            reason_en=(
                f"Mandatory pre-selling FSSAI requirement applies: {tier}. "
                "Complete registration before starting paid food sales."
            ),
            reason_te=(
                f"ఆహార అమ్మకాలు ప్రారంభించే ముందు FSSAI తప్పనిసరి: {tier_te}. "
                "డబ్బు తీసుకుని అమ్మకాలు మొదలుపెట్టే ముందు నమోదు చేసుకోండి."
            ),
            reason_hi=(
                f"खाने की बिक्री शुरू करने से पहले FSSAI ज़रूरी है: {tier_hi}। "
                "पैसे लेकर बिक्री शुरू करने से पहले पंजीकरण पूरा करें।"
            ),
        )

    if rule.rule_code == "PM_VISHWAKARMA_2023":
        trade = str(facts["trade_category"]).strip().lower()
        age = int(facts["applicant_age_years"])
        eligible_trades = {
            str(t).lower() for t in rule.conditions.get("eligible_trades", [])
        }
        if age < int(rule.conditions.get("min_age_years", 18)):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en="Applicant must be at least 18 years old for PM Vishwakarma.",
                reason_te="PM విశ్వకర్మకు దరఖాస్తుదారు వయసు కనీసం 18 సంవత్సరాలు ఉండాలి.",
                reason_hi="पीएम विश्वकर्मा के लिए आवेदक की उम्र कम से कम 18 वर्ष होनी चाहिए।",
            )
        if trade not in eligible_trades:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en=(
                    f"Trade '{trade}' is not in the 18 traditional PM Vishwakarma trades. "
                    "Check Udyam or PMMY instead."
                ),
                reason_te=(
                    f"'{trade}' వృత్తి PM విశ్వకర్మ 18 సాంప్రదాయ వృత్తుల జాబితాలో లేదు. "
                    "ఉద్యమ్ లేదా PMMY పరిశీలించండి."
                ),
                reason_hi=(
                    f"'{trade}' काम पीएम विश्वकर्मा के 18 पारंपरिक व्यवसायों में शामिल नहीं है। "
                    "इसके बजाय उद्यम या PMMY देखें।"
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier="₹15,000 Toolkit e-Voucher + ₹1L/₹2L Credit @ 5% Cap",
            reason_en=(
                "Eligible traditional trade under PM Vishwakarma. Register via CSC; "
                "final verification rests with local body and bank."
            ),
            reason_te=(
                "PM విశ్వకర్మ కింద ₹15,000 టూల్‌కిట్ మరియు 5% వడ్డీ రాయితీ రుణానికి ప్రాథమిక అర్హత ఉంది. "
                "CSC ద్వారా నమోదు చేయవచ్చు."
            ),
            reason_hi=(
                "पीएम विश्वकर्मा के तहत ₹15,000 टूलकिट और 5% ब्याज पर ऋण के लिए शुरुआती पात्रता है। "
                "CSC से पंजीकरण करें; अंतिम फैसला स्थानीय निकाय और बैंक का होगा।"
            ),
        )

    if rule.rule_code == "PM_SVANIDHI_2020":
        is_vendor = bool(facts.get("is_urban_street_vendor"))
        has_lor = bool(facts.get("has_vending_certificate_or_lor"))
        if not is_vendor:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en=(
                    "PM SVANidhi applies only to urban, peri-urban, and census-town street / "
                    "mobile vendors."
                ),
                reason_te=(
                    "PM స్వనిధి పట్టణ మరియు పరిసర ప్రాంత వీధి వ్యాపారులకు మాత్రమే వర్తిస్తుంది."
                ),
                reason_hi=(
                    "पीएम स्वनिधि केवल शहरी और आसपास के कस्बों के रेहड़ी-पटरी विक्रेताओं के लिए है।"
                ),
            )
        if not has_lor:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier="Obtain ULB Certificate of Vending / LoR First",
                reason_en=(
                    "Eligible once ULB Certificate of Vending or Letter of Recommendation (LoR) "
                    "is issued for restructured ₹15,000 Tranche 1 (plus ₹25,000 / ₹50,000 "
                    "tranches and ₹30,000 UPI-linked RuPay credit card)."
                ),
                reason_te=(
                    "మునిసిపల్ వెండింగ్ కార్డు లేదా LoR పొందిన తర్వాత ₹15,000 మొదటి విడత "
                    "(ఆపై ₹25,000 / ₹50,000 మరియు ₹30,000 UPI రూపే క్రెడిట్ కార్డ్) కు అర్హత ఉంటుంది."
                ),
                reason_hi=(
                    "नगर निकाय से वेंडिंग प्रमाणपत्र या LoR मिलने पर ₹15,000 की पहली किस्त "
                    "(आगे ₹25,000 / ₹50,000 और ₹30,000 UPI RuPay क्रेडिट कार्ड) के लिए पात्र होंगे।"
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=(
                "₹15,000 / ₹25,000 / ₹50,000 Tranches + ₹30,000 UPI RuPay Card (7% Subsidy)"
            ),
            reason_en=(
                "Eligible for restructured 2025 PM SVANidhi collateral-free working capital "
                "tranches (₹15,000 / ₹25,000 / ₹50,000) and ₹30,000 UPI-linked RuPay credit card "
                "across urban and peri-urban/census towns; final sanction rests with lending bank."
            ),
            reason_te=(
                "2025 సవరించిన PM స్వనిధి కింద ₹15,000 / ₹25,000 / ₹50,000 విడతలు మరియు "
                "₹30,000 UPI రూపే క్రెడిట్ కార్డుకు ప్రాథమిక అర్హత ఉంది. తుది మంజూరు బ్యాంకు నిర్ణయం."
            ),
            reason_hi=(
                "संशोधित 2025 पीएम स्वनिधि के तहत ₹15,000 / ₹25,000 / ₹50,000 की किस्तें "
                "और ₹30,000 UPI RuPay क्रेडिट कार्ड के लिए शुरुआती पात्रता है। अंतिम मंजूरी बैंक देगा।"
            ),
        )

    if rule.rule_code == "SHOP_ESTABLISHMENT_TRIAGE":
        has_shop = bool(facts.get("has_physical_commercial_shop"))
        emp_count = int(facts.get("employee_count", 0))
        if not has_shop:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                matched_tier="Home-Based Micro Operation (Verify Municipal Rules)",
                reason_en=(
                    "Home-based micro operations usually do not require commercial Shop Act "
                    "registration unless opening a dedicated storefront or hiring staff."
                ),
                reason_te=(
                    "ఇంటి నుండే నిర్వహించే చిన్న పనికి సాధారణంగా షాప్ యాక్ట్ అవసరం లేదు; "
                    "ప్రత్యేక షాపు లేదా సిబ్బంది ఉంటే CSC వద్ద తనిఖీ చేయండి."
                ),
                reason_hi=(
                    "घर से चलने वाले छोटे काम के लिए आमतौर पर शॉप एक्ट पंजीकरण नहीं चाहिए; "
                    "अलग दुकान या कर्मचारी रखने पर CSC में जाँच करें।"
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=f"State Shop & Establishment Registration ({emp_count} staff)",
            reason_en=(
                "Physical commercial shop indicated — register under your State Shops & "
                "Establishments portal via CSC."
            ),
            reason_te=(
                "ప్రత్యేక షాపు ఉన్నందున రాష్ట్ర షాప్ & ఎస్టాబ్లిష్‌మెంట్ పోర్టల్‌లో నమోదు చేసుకోండి."
            ),
            reason_hi=(
                "अलग दुकान होने के कारण राज्य शॉप एंड एस्टैब्लिशमेंट पोर्टल पर CSC के माध्यम से पंजीकरण करें।"
            ),
        )

    if rule.rule_code == "UDYAM_MICRO_2025":
        investment = Decimal(str(facts["plant_machinery_investment_inr"]))
        turnover = Decimal(str(facts["annual_turnover_inr"]))
        if investment <= Decimal("25000000") and turnover <= Decimal("100000000"):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier="Micro Enterprise (Free Online Registration, No Renewal)",
                reason_en=(
                    "Qualifies as a Micro Enterprise under MoMSME S.O. 1364(E) "
                    "(investment ≤ ₹2.5 Cr and turnover ≤ ₹10 Cr). Optional for start; "
                    "does not replace sector licences or GST."
                ),
                reason_te=(
                    "MoMSME S.O. 1364(E) ప్రకారం మైక్రో ఎంటర్‌ప్రైజ్‌గా ఉచిత ఉద్యమ్ నమోదుకు "
                    "అర్హత ఉంది. ఇది ఇతర లైసెన్సులు లేదా GST కి ప్రత్యామ్నాయం కాదు."
                ),
                reason_hi=(
                    "MoMSME S.O. 1364(E) के तहत सूक्ष्म उद्यम के रूप में मुफ्त उद्यम पंजीकरण के लिए "
                    "पात्र हैं। यह अन्य लाइसेंस या GST का विकल्प नहीं है।"
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="not_applicable",
            reason_en=(
                "Exceeds Micro Enterprise thresholds (investment ≤ ₹2.5 Cr & turnover ≤ ₹10 Cr)."
            ),
            reason_te="మైక్రో ఎంటర్‌ప్రైజ్ పరిమితులను మించిపోయింది.",
            reason_hi="सूक्ष्म उद्यम सीमा (निवेश ≤ ₹2.5 करोड़ और टर्नओवर ≤ ₹10 करोड़) से अधिक है।",
        )

    if rule.rule_code == "GST_TRIAGE_CGST":
        turnover = Decimal(str(facts["annual_turnover_inr"]))
        uses_aggregator = bool(facts.get("uses_delivery_aggregator"))
        interstate = bool(facts.get("interstate_supply"))
        raw_state = str(facts.get("state") or "Telangana").strip()
        state_key = raw_state.lower()
        is_exclusive_goods = category in ("retail_vending", "crafts")

        if state_key in _SPECIAL_CATEGORY_STATES:
            threshold = Decimal("1000000")
            threshold_label = "₹10 lakh"
            threshold_label_te = "₹10 లక్షలు"
            threshold_label_hi = "₹10 लाख"
            state_note_en = f"special-category state ({raw_state})"
            state_note_te = f"ప్రత్యేక వర్గ రాష్ట్రం ({raw_state})"
            state_note_hi = f"विशेष श्रेणी राज्य ({raw_state})"
        elif state_key in _GST_20L_OPT_OUT_STATES:
            threshold = Decimal("2000000")
            threshold_label = "₹20 lakh"
            threshold_label_te = "₹20 లక్షలు"
            threshold_label_hi = "₹20 लाख"
            state_note_en = (
                f"{raw_state} threshold (₹20 lakh for both goods and services under "
                "CBIC Notification 10/2019-CT)"
            )
            state_note_te = (
                f"{raw_state} పరిమితి (CBIC నోటిఫికేషన్ 10/2019 ప్రకారం సరుకులు & సేవలకు ₹20 లక్షలు)"
            )
            state_note_hi = (
                f"{raw_state} सीमा (CBIC अधिसूचना 10/2019 के तहत वस्तु व सेवा दोनों के लिए ₹20 लाख)"
            )
        elif is_exclusive_goods:
            threshold = Decimal("4000000")
            threshold_label = "₹40 lakh"
            threshold_label_te = "₹40 లక్షలు"
            threshold_label_hi = "₹40 लाख"
            state_note_en = f"{raw_state} opted-in goods threshold"
            state_note_te = f"{raw_state} సరుకుల పరిమితి"
            state_note_hi = f"{raw_state} वस्तु सीमा"
        else:
            threshold = Decimal("2000000")
            threshold_label = "₹20 lakh"
            threshold_label_te = "₹20 లక్షలు"
            threshold_label_hi = "₹20 लाख"
            state_note_en = f"{raw_state} services/mixed threshold"
            state_note_te = f"{raw_state} సేవల పరిమితి"
            state_note_hi = f"{raw_state} सेवा सीमा"

        if turnover > threshold or interstate:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier="Mandatory GST Registration Triage (Refer to CA/CSC)",
                reason_en=(
                    f"Aggregate turnover exceeds {threshold_label} ({state_note_en}) "
                    "or interstate supply applies. Consult a local CA/CSC for GST registration."
                ),
                reason_te=(
                    f"వార్షిక టర్నోవర్ {threshold_label_te} దాటింది ({state_note_te}) "
                    "లేదా అంతర్-రాష్ట్ర సరఫరా ఉంది. GST నమోదు కోసం స్థానిక CA లేదా CSC ను సంప్రదించండి."
                ),
                reason_hi=(
                    f"सालाना टर्नओवर {threshold_label_hi} से अधिक है ({state_note_hi}) "
                    "या दूसरे राज्य में बिक्री है। GST पंजीकरण के लिए स्थानीय CA या CSC से मिलें।"
                ),
            )
        if uses_aggregator and category == "food":
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier=(
                    f"Sec 9(5) Food Aggregator 5% GST Triage (Counts Toward {threshold_label} Limit)"
                ),
                reason_en=(
                    "Food delivery aggregators handle 5% GST under Sec 9(5) for restaurant/food "
                    f"services, yet app sales still count toward the {threshold_label} "
                    f"{state_note_en}."
                ),
                reason_te=(
                    "ఆహార డెలివరీ యాప్స్ సెక్షన్ 9(5) కింద 5% GST చెల్లిస్తాయి, కానీ యాప్ అమ్మకాలు కూడా "
                    f"మీ {threshold_label_te} పరిమితిలో లెక్కించబడతాయి."
                ),
                reason_hi=(
                    "फ़ूड डिलीवरी ऐप धारा 9(5) के तहत 5% GST जमा करते हैं, लेकिन ऐप की बिक्री भी "
                    f"आपकी {threshold_label_hi} सीमा में गिनी जाती है।"
                ),
            )
        if uses_aggregator and is_exclusive_goods:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier=(
                    f"Online Marketplace Goods GST Triage (CA/CSC Check · {threshold_label} Limit)"
                ),
                reason_en=(
                    "Retail goods sold through e-commerce marketplaces are NOT covered by "
                    "Sec 9(5) 5% restaurant GST. Check intra-state ECO / Sec 24 obligations "
                    f"with a local CA/CSC ({state_note_en})."
                ),
                reason_te=(
                    "ఆన్‌లైన్ మార్కెట్‌ప్లేస్ ద్వారా సరుకుల అమ్మకాలకు 5% సెక్షన్ 9(5) నిబంధన వర్తించదు. "
                    f"స్థానిక CA లేదా CSC వద్ద GST నమోదు నియమాలను తనిఖీ చేసుకోండి ({state_note_te})."
                ),
                reason_hi=(
                    "ऑनलाइन मार्केटप्लेस पर सामान की बिक्री पर धारा 9(5) का 5% नियम लागू नहीं होता। "
                    f"स्थानीय CA या CSC से ई-कॉमर्स GST नियम जाँचें ({state_note_hi})।"
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="not_applicable",
            matched_tier=f"Below {threshold_label} Threshold ({raw_state} Local Operations)",
            reason_en=(
                f"Below {threshold_label} ({state_note_en}) for direct local sales. "
                "Track aggregate turnover and review with CA/CSC if sales grow."
            ),
            reason_te=(
                f"స్థానిక నేరుగా అమ్మకాలకు {threshold_label_te} లోపు ({state_note_te}) GST తప్పనిసరి కాదు. "
                "అమ్మకాలు పెరిగితే CA/CSC తో తనిఖీ చేసుకోండి."
            ),
            reason_hi=(
                f"सीधी स्थानीय बिक्री के लिए {threshold_label_hi} के भीतर ({state_note_hi}) GST ज़रूरी नहीं है। "
                "बिक्री बढ़ने पर CA/CSC से सलाह लें।"
            ),
        )

    if rule.rule_code == "PMMY_MUDRA":
        if bool(facts.get("is_loan_defaulter")):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en="PMMY requires a non-defaulter credit history.",
                reason_te="PMMY లోన్ కోసం గతంలో బకాయి ఎగవేత (డిఫాల్ట్) ఉండకూడదు.",
                reason_hi="PMMY ऋण के लिए पुराना कोई डिफ़ॉल्ट (बकाया चूक) नहीं होना चाहिए।",
            )
        requested = Decimal(str(facts["loan_amount_requested_inr"]))
        prior_tarun = bool(facts.get("prior_tarun_repaid"))
        if requested <= Decimal("0") or requested > Decimal("2000000"):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en=(
                    "Requested amount is outside PMMY collateral-free range (₹1 to ₹20 lakh)."
                ),
                reason_te="కోరిన మొత్తం PMMY పరిధి (₹20 లక్షల లోపు) లో లేదు.",
                reason_hi="मांगी गई राशि PMMY सीमा (₹1 से ₹20 लाख) से बाहर है।",
            )
        if requested <= Decimal("50000"):
            tier = "Shishu (≤ ₹50,000)"
        elif requested <= Decimal("500000"):
            tier = "Kishore (₹50,001 – ₹5,00,000)"
        elif requested <= Decimal("1000000"):
            tier = "Tarun (₹5,00,001 – ₹10,00,000)"
        elif prior_tarun:
            tier = "Tarun+ (₹10,00,001 – ₹20,00,000)"
        else:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en="Tarun+ (₹10L–₹20L) requires prior successful Tarun loan repayment.",
                reason_te="Tarun+ కోసం ముందుగా Tarun లోన్ పూర్తిగా తిరిగి చెల్లించి ఉండాలి.",
                reason_hi="Tarun+ (₹10–₹20 लाख) के लिए पहले Tarun ऋण पूरा चुका होना चाहिए।",
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=tier,
            reason_en=f"Eligible for PMMY {tier} screening. Final terms rest strictly with lender.",
            reason_te=(
                f"PMMY {tier} వర్గానికి ప్రాథమిక అర్హత ఉంది. తుది మంజూరు బ్యాంకు నిర్ణయంపై ఆధారపడి ఉంటుంది."
            ),
            reason_hi=(
                f"PMMY {tier} के लिए शुरुआती पात्रता है। अंतिम मंजूरी पूरी तरह बैंक पर निर्भर है।"
            ),
        )

    if rule.rule_code == "DPDP_ACT_RULES_2025":
        purpose = str(facts.get("consent_purpose") or "").strip()
        consent_status = str(facts.get("consent_status") or "").strip().lower()
        if consent_status == "granted":
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier=f"DPDP Consent Active ({purpose})",
                reason_en=(
                    f"DPDP-aligned consent for '{purpose}' is currently granted. "
                    "You may withdraw consent or request deletion at any time."
                ),
                reason_te=(
                    f"'{purpose}' కోసం మీ అనుమతి ప్రస్తుతం అమలులో ఉంది. "
                    "మీరు ఎప్పుడైనా అనుమతి రద్దు చేయవచ్చు లేదా తొలగింపు కోరవచ్చు."
                ),
                reason_hi=(
                    f"'{purpose}' के लिए आपकी सहमति अभी चालू है। "
                    "आप कभी भी सहमति वापस ले सकते हैं या डेटा हटाने का अनुरोध कर सकते हैं।"
                ),
            )
        if consent_status in ("withdrawn", "deletion_requested"):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                matched_tier=f"Processing Blocked ({consent_status})",
                reason_en=(
                    f"Processing for '{purpose}' is blocked because consent status is "
                    f"'{consent_status}'."
                ),
                reason_te=(
                    f"'{purpose}' అనుమతి నిలిపివేయబడినందున ఈ డేటా ప్రాసెసింగ్ ఆపబడింది."
                ),
                reason_hi=(
                    f"'{purpose}' के लिए सहमति वापस होने के कारण डेटा प्रोसेसिंग रोक दी गई है।"
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="missing_facts",
            missing_facts=["consent_status"],
            **_missing_fact_reasons(["consent_status"]),
        )

    return PolicyEvaluationResult(
        **base_meta,
        outcome="applicable",
        reason_en=f"{rule.scheme_name} active rule evaluated with provided facts.",
        reason_te=f"{rule.scheme_name} నిబంధన అందించిన వివరాలతో తనిఖీ చేయబడింది.",
        reason_hi=f"{rule.scheme_name} नियम दिए गए विवरण से जाँचा गया है।",
    )
