"""Deterministic effective-dated policy evaluator returning strictly 4 states.

Always runs BEFORE any pgvector RAG explanation. Never delegates eligibility to an LLM.
Enforces strict category routing so non-food founders NEVER receive FSSAI requirements (A21).
"""

import re
from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Literal, get_args

from pydantic import BaseModel, Field

from app.services.domain_registry.models import BusinessCategory
from app.services.policy.loader import AuditableRuleSeed

_SHA256_HEX_RE = re.compile(r"^[0-9a-fA-F]{64}$")

EvaluationOutcome = Literal[
    "applicable",
    "not_applicable",
    "missing_facts",
    "stale_or_paused",
    "unverified_lead",
]


_INDIA = timezone(timedelta(hours=5, minutes=30))
_NO_REVIEWER = frozenset({"na", "n a", "none", "null", "nil", "tbd", "tba", "tbc",
                          "not applicable", "not available", "not assigned", "unassigned",
                          "not reviewed", "not yet reviewed", "no review", "no reviewer",
                          "not provided", "to be determined", "to be assigned", "placeholder"})


def is_rule_provenance_verified(rule: AuditableRuleSeed, *, as_of: date | None = None) -> bool:
    """Reject impossible or explicitly unreviewed seed metadata; not a rights or identity attestation."""
    digest = (rule.source_sha256 or "").strip()
    if not _SHA256_HEX_RE.fullmatch(digest):
        return False
    reviewer = (rule.reviewer or "").strip()
    review_label = " ".join(re.findall(r"[^\W_]+", reviewer.casefold()))
    if not review_label or review_label in _NO_REVIEWER or re.search(
        r"(?:^|[^a-z])(?:hold|pending|unverified|unreviewed|withdrawn|revoked|unknown|not[ _-]+verified)(?:$|[^a-z])",
        reviewer, re.IGNORECASE,
    ):
        return False
    review, retrieval = rule.reviewed_at, rule.retrieved_at
    if any(not isinstance(t, datetime) or t.utcoffset() is None for t in (review, retrieval)):
        return False
    # A founder-supplied future date cannot make a future review appear to have happened;
    # a historical query cannot use a review completed after its India-local decision day.
    now = datetime.now(UTC)
    return retrieval <= review <= now and (as_of is None or review.astimezone(_INDIA).date() <= as_of)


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
    provenance_verified: bool = True
    provenance_note: str | None = None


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


FSSAI_UNVERIFIED_GUARDRAILS = {
    "guardrail": "The registration or licence type and current fee have not been verified for this food activity. Check the official FoSCoS portal before paying. This is not permission to sell.",
    "guardrail_te": "మీ ఆహార వ్యాపారానికి ఏ నమోదు లేదా లైసెన్స్ అవసరమో, ప్రస్తుత ఫీజు ఎంతో నిర్ధారించలేదు. డబ్బు చెల్లించే ముందు అధికారిక FoSCoS పోర్టల్‌లో తెలుసుకోండి. ఇది అమ్మకాలకు అనుమతి కాదు.",
    "guardrail_hi": "आपके खाद्य कारोबार के लिए सही पंजीकरण या लाइसेंस और मौजूदा शुल्क की पुष्टि नहीं हुई है। पैसे देने से पहले आधिकारिक FoSCoS पोर्टल पर जाँच करें। यह बिक्री की अनुमति नहीं है।",
}

GST_UNVERIFIED_GUARDRAILS = {
    "guardrail": "Current GST treatment for this business has not been verified. Confirm the actual work state, what goods or services are supplied and where and how sales are made with a tax adviser before deciding.",
    "guardrail_te": "ఈ వ్యాపారానికి ప్రస్తుతం GST ఎలా వర్తిస్తుందో నిర్ధారించలేదు. పని చేసే రాష్ట్రం, ఏ వస్తువులు లేదా సేవలు అందిస్తున్నారో, ఎక్కడ ఎలా అమ్ముతున్నారో పన్ను నిపుణుడితో నిర్ధారించుకోండి.",
    "guardrail_hi": "इस कारोबार पर अभी GST कैसे लागू होता है, इसकी पुष्टि नहीं हुई है। काम करने का राज्य, असल सामान या सेवा और बिक्री कहाँ व कैसे होती है, यह पहले कर सलाहकार से जाँच लें।",
}

UDYAM_UNVERIFIED_GUARDRAILS = {
    "guardrail": "Current Udyam classification and registration requirements have not been verified for this activity. Check the official Udyam portal before acting; this is not a licence, credit or benefit approval.",
    "guardrail_te": "ఈ పనికి ఉద్యమ్ వర్గీకరణ, నమోదు నిబంధనలు ఇంకా నిర్ధారించలేదు. నిర్ణయం తీసుకునే ముందు అధికారిక ఉద్యమ్ పోర్టల్‌లో తెలుసుకోండి. ఇది లైసెన్స్, రుణం లేదా పథకం ఆమోదం కాదు.",
    "guardrail_hi": "इस काम की मौजूदा उद्यम श्रेणी और पंजीकरण की शर्तें जाँची नहीं गई हैं। कदम उठाने से पहले आधिकारिक उद्यम पोर्टल देखें। यह लाइसेंस, ऋण या लाभ की मंज़ूरी नहीं है।",
}

# A source pointer is not a rule. These labels describe questions, not government decisions.
# Keep the source-only path before any evaluation of the founder's potentially sensitive facts.
_HELD_GUARDS = {
    "guardrail": "This source has not been verified for your situation. It does not confirm eligibility or approval.",
    "guardrail_te": "ఈ సమాచారం మీ పరిస్థితికి వర్తిస్తుందో ఇంకా నిర్ధారించలేదు. ఇది అర్హత లేదా అనుమతి కాదు.",
    "guardrail_hi": "आपकी स्थिति के लिए इस जानकारी की जाँच नहीं हुई है। यह पात्रता या मंज़ूरी नहीं है।",
}
_HELD_STALE = (
    "Our information needs review. Check the official source for the current position.",
    "మా సమాచారాన్ని మళ్లీ తనిఖీ చేయాలి. ప్రస్తుత వివరాలు అధికారిక వనరులో చూడండి.",
    "हमारी जानकारी दोबारा जाँची जानी है। ताज़ा स्थिति आधिकारिक स्रोत से पता करें।",
)
_HELD_ENQUIRY = (
    "Check the current requirements with the issuing office before deciding.",
    "నిర్ణయం తీసుకునే ముందు ప్రస్తుత నిబంధనల గురించి సంబంధిత కార్యాలయంలో అడగండి.",
    "फ़ैसला करने से पहले संबंधित कार्यालय से मौजूदा शर्तें पूछ लें।",
)
_ENQUIRY_BY_CODE = {
    "PM_VISHWAKARMA_2023": ("Ask which trades and circumstances the current rules cover.",
        "ప్రస్తుతం ఏ వృత్తులకు, ఏ పరిస్థితుల్లో వర్తిస్తుందో అడగండి.",
        "पूछें कि मौजूदा शर्तें किन कामों पर और किन परिस्थितियों में लागू होती हैं।"),
    "PM_SVANIDHI_2020": ("Ask the local body about the place where you actually vend and what it checks.",
        "మీరు నిజంగా అమ్మే చోటుకు వర్తించే నిబంధనలు, ఏ వివరాలు చూస్తారో స్థానిక సంస్థలో అడగండి.",
        "जहाँ आप सच में सामान बेचते हैं, वहाँ की शर्तें और ज़रूरी जाँच स्थानीय निकाय से पूछें।"),
    "SHOP_ESTABLISHMENT_TRIAGE": ("Tell the state labour desk where the work is done and ask which rules to check.",
        "మీరు పని చేసే చోటు చెప్పి, ఏ నిబంధనలు చూడాలో రాష్ట్ర కార్మిక శాఖలో అడగండి.",
        "राज्य के श्रम विभाग को काम की जगह बताकर पूछें कि कौन सी शर्तें जाँचनी हैं।"),
    "PMMY_MUDRA": ("If you want to explore borrowing, ask the lender about terms; no loan is recommended here.",
        "మీరు రుణం గురించి తెలుసుకోవాలనుకుంటేనే, నిబంధనలు బ్యాంకులో అడగండి. ఇది రుణం తీసుకోమనే సలహా కాదు.",
        "अगर आप ऋण के बारे में जानना चाहते हैं तो शर्तें बैंक से पूछें। यहाँ ऋण लेने की सलाह नहीं दी जा रही है।"),
    "DAY_NRLM_SHG_CREDIT": ("Ask the local livelihoods mission how to check the group's current options.",
        "మీ సంఘానికి ప్రస్తుతం ఏ మార్గాలు ఉన్నాయో స్థానిక జీవనోపాధి మిషన్ వద్ద అడగండి.",
        "अपने समूह के लिए मौजूदा विकल्प कैसे जाँचें, यह स्थानीय आजीविका मिशन से पूछें।"),
    "RSETI_FREE_TRAINING": ("Before travelling, ask the district institute about the course, dates, costs and available places.",
        "వెళ్లే ముందు కోర్సు, తేదీలు, ఖర్చు, ఖాళీ సీట్ల గురించి జిల్లా శిక్షణ కేంద్రంలో అడగండి.",
        "जाने से पहले ज़िले के प्रशिक्षण केंद्र से कोर्स, तारीखें, खर्च और खाली सीटों के बारे में पूछें।"),
}
_HELD_SCOPED_CODES = frozenset({"FSSAI_REG_2026", "GST_TRIAGE_CGST", "UDYAM_MICRO_2025"})


def _held_enquiry(rule: AuditableRuleSeed, facts: dict[str, Any], day: date) -> PolicyEvaluationResult:
    reasons = _ENQUIRY_BY_CODE.get(rule.rule_code, _HELD_ENQUIRY)
    state: EvaluationOutcome = "unverified_lead"
    missing: list[str] = []
    if rule.status in {"paused", "superseded"} or day < rule.effective_from or (
        rule.effective_to is not None and day > rule.effective_to
    ):
        state, reasons = "stale_or_paused", _HELD_STALE
    elif rule.rule_code == "PM_SVANIDHI_2020" and facts.get("area_type") == "rural_aspirational":
        # Residential or catchment area cannot resolve the actual vending site.
        pass
    else:
        missing = [k for k in rule.required_facts if facts.get(k) is None]
        if missing:
            state = "missing_facts"
    return PolicyEvaluationResult(
        rule_code=rule.rule_code, scheme_name=rule.scheme_name, outcome=state, matched_tier=None,
        missing_facts=missing, reason_en=reasons[0], reason_te=reasons[1], reason_hi=reasons[2],
        **_HELD_GUARDS, source_url=str(rule.source_url), document_id=rule.document_id,
        effective_from=rule.effective_from, retrieved_at=rule.retrieved_at.isoformat(),
        fallback_rule_codes=[], provenance_verified=False,
        provenance_note="Source and review pending; this app cannot decide eligibility.",
    )


def public_guardrails(rule: AuditableRuleSeed, *, as_of: date | None = None) -> dict[str, str]:
    if rule_uses_unverified_guardrails(rule, as_of=as_of):
        return {
            "FSSAI_REG_2026": FSSAI_UNVERIFIED_GUARDRAILS,
            "GST_TRIAGE_CGST": GST_UNVERIFIED_GUARDRAILS,
            "UDYAM_MICRO_2025": UDYAM_UNVERIFIED_GUARDRAILS,
        }.get(rule.rule_code, _HELD_GUARDS)
    return {"guardrail": rule.guardrail, "guardrail_te": rule.guardrail_te, "guardrail_hi": rule.guardrail_hi}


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


def _has_verified_fssai_conditions(rule: AuditableRuleSeed) -> bool:
    cond = rule.conditions or {}
    if cond.get("synthetic_unverified_conditions"):
        return False
    tiers = cond.get("tiers")
    return isinstance(tiers, list) and len(tiers) > 0


def _has_verified_gst_conditions(rule: AuditableRuleSeed) -> bool:
    cond = rule.conditions or {}
    if cond.get("synthetic_unverified_conditions"):
        return False
    return (
        "general_state_goods_threshold_inr" in cond
        and "general_state_service_threshold_inr" in cond
    )


def _safe_nonneg_decimal(value: Any) -> Decimal | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (dict, list, tuple, set)):
        return None
    try:
        dec = Decimal(str(value).strip())
    except Exception:
        return None
    if not dec.is_finite() or dec < Decimal("0"):
        return None
    return dec


def _strict_bool(value: Any) -> bool | None:
    return value if isinstance(value, bool) else None


def rule_uses_unverified_guardrails(rule: AuditableRuleSeed, *, as_of: date | None = None) -> bool:
    if rule.rule_code == "FSSAI_REG_2026":
        return not is_rule_provenance_verified(rule, as_of=as_of) or not _has_verified_fssai_conditions(rule)
    if rule.rule_code == "GST_TRIAGE_CGST":
        return not is_rule_provenance_verified(rule, as_of=as_of) or not _has_verified_gst_conditions(rule)
    return not is_rule_provenance_verified(rule, as_of=as_of)


_KNOWN_CATEGORIES = frozenset(get_args(BusinessCategory))


def reported_business_category(explicit: str | None, facts: dict[str, Any]) -> str | None:
    """Normalize only a known, unambiguous reported category; do not echo raw values."""
    raw = facts.get("business_category")
    values = ([explicit] if explicit is not None else []) + ([raw] if "business_category" in facts else [])
    if not values or any(not isinstance(v, str) for v in values):
        return None
    categories = {v.strip().lower() for v in values}
    if len(categories) != 1:
        return None
    category = categories.pop()
    return category if category in _KNOWN_CATEGORIES else None


def _held_scoped_routing(rule: AuditableRuleSeed, facts: dict[str, Any], explicit: str | None,
                         day: date) -> PolicyEvaluationResult | None:
    category = reported_business_category(explicit, facts)
    in_scope = category is not None and ("all" in rule.applicable_categories or category in rule.applicable_categories)
    out_of_scope = category is not None and not in_scope
    stale = rule.status in {"paused", "superseded"} or day < rule.effective_from or (
        rule.effective_to is not None and day > rule.effective_to)
    if in_scope and not stale:
        return None
    base = _held_enquiry(rule, {}, day)
    if out_of_scope:
        return base.model_copy(update={
            "outcome": "not_applicable", "missing_facts": [], **public_guardrails(rule, as_of=day),
            "reason_en": "This app does not route this enquiry for the selected activity. This is not a legal exemption.",
            "reason_te": "మీరు ఎంచుకున్న పనికి ఈ ప్రశ్నను యాప్ చూపదు. ఇది చట్టపరమైన మినహాయింపు కాదు.",
            "reason_hi": "चुने हुए काम के लिए ऐप यह पूछताछ नहीं दिखाता। इसका मतलब क़ानूनी छूट नहीं है।",
        })
    if stale:
        return base.model_copy(update=public_guardrails(rule, as_of=day))
    return base.model_copy(update={
        "outcome": "missing_facts", "missing_facts": ["business_category"],
        **_missing_fact_reasons(["business_category"]),
    })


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
    require_verified_provenance: bool = True,
) -> PolicyEvaluationResult:
    """Deterministically evaluate an auditable rule against confirmed founder facts.

    Fail-closed provenance (Blueprint v3 EVID-01 / EVID-03): when `require_verified_provenance`
    is True (default), any rule lacking a real 64-hex `source_sha256` or `reviewed_at` timestamp
    is NEVER returned as `applicable` — it is downgraded to `unverified_lead` with
    `provenance_verified=False`. Populated but unverified FSSAI/GST authority also
    cannot publish definitive tier/exception advice or its raw guardrails on other outcomes.
    """
    prov_ok = is_rule_provenance_verified(rule, as_of=as_of)
    # Local stop independently of legal-source status, effectivity or free-form purpose.
    raw_consent = facts.get("consent_status")
    stop = raw_consent.strip().casefold() if isinstance(raw_consent, str) else None
    if rule.rule_code == "DPDP_ACT_RULES_2025" and stop in ("withdrawn", "deletion_requested"):
        return PolicyEvaluationResult(
            rule_code=rule.rule_code, scheme_name=rule.scheme_name, outcome="not_applicable",
            matched_tier=f"Processing Blocked ({stop})", provenance_verified=prov_ok,
            provenance_note="Local stop only; neither legal compliance nor deletion completion was assessed.",
            reason_en="Stop processing this request; consent was withdrawn or deletion was requested.",
            reason_te="ఈ అభ్యర్థనను ఇక్కడ ఆపాలి. అనుమతి వెనక్కి తీసుకున్నారు లేదా డేటా తొలగించాలని కోరారు.",
            reason_hi="इस अनुरोध पर कार्रवाई रोकें। सहमति वापस ली गई है या डेटा हटाने को कहा गया है।",
            guardrail="This does not confirm that any data was deleted.",
            guardrail_te="డేటా తొలగించినట్టు ఇది నిర్ధారణ కాదు.",
            guardrail_hi="यह डेटा हटाए जाने की पुष्टि नहीं है।",
            source_url=str(rule.source_url), document_id=rule.document_id,
            effective_from=rule.effective_from, retrieved_at=rule.retrieved_at.isoformat(),
        )
    if require_verified_provenance and not prov_ok and rule.rule_code not in _HELD_SCOPED_CODES:
        return _held_enquiry(rule, facts, as_of or date.today())
    if require_verified_provenance and not prov_ok and rule.rule_code in _HELD_SCOPED_CODES:
        route = _held_scoped_routing(rule, facts, business_category, as_of or date.today())
        if route is not None:
            return route
    result = _evaluate_policy_rule_core(
        rule,
        facts,
        as_of=as_of,
        business_category=business_category,
        provenance_verified=prov_ok,
    )
    is_tax_or_food = rule.rule_code in {"FSSAI_REG_2026", "GST_TRIAGE_CGST"}
    if require_verified_provenance and not prov_ok and is_tax_or_food:
        guardrails = (
            FSSAI_UNVERIFIED_GUARDRAILS
            if rule.rule_code == "FSSAI_REG_2026"
            else GST_UNVERIFIED_GUARDRAILS
        )
        result = result.model_copy(update={**guardrails, "fallback_rule_codes": []})
    if require_verified_provenance and not prov_ok and (
        result.outcome == "applicable"
        or (is_tax_or_food and result.outcome == "not_applicable" and result.matched_tier is not None)
    ):
        return result.model_copy(
            update={
                "outcome": "unverified_lead",
                "matched_tier": None,
                "provenance_verified": False,
                "provenance_note": (
                    "Source document SHA-256 hash and human review timestamp are pending verification."
                ),
                "reason_en": (
                    f"{rule.scheme_name} is shown as an unverified lead only because its official "
                    "source document hash and review date are not yet verified. Confirm current "
                    "eligibility directly on the official portal before acting."
                ),
                "reason_te": (
                    f"{rule.scheme_name} అధికారిక పత్రం ఇంకా నిర్ధారించబడనందున దీనిని ప్రాథమిక "
                    "సూచనగా మాత్రమే చూపిస్తున్నాం. నిర్ణయం తీసుకునే ముందు అధికారిక పోర్టల్‌లో "
                    "తప్పక నిర్ధారించుకోండి."
                ),
                "reason_hi": (
                    f"{rule.scheme_name} के आधिकारिक दस्तावेज़ की पुष्टि अभी बाकी है, इसलिए इसे "
                    "केवल शुरुआती संकेत के रूप में दिखाया गया है। कदम उठाने से पहले आधिकारिक "
                    "पोर्टल पर पात्रता की पुष्टि करें।"
                ),
            }
        )
    return result


def _evaluate_policy_rule_core(
    rule: AuditableRuleSeed,
    facts: dict[str, Any],
    *,
    as_of: date | None = None,
    business_category: str | None = None,
    provenance_verified: bool = True,
) -> PolicyEvaluationResult:
    eval_date = as_of or date.today()
    category = (
        business_category
        or str(facts.get("business_category") or "")
        or "food"
    ).strip().lower()
    pending_udyam = rule.rule_code == "UDYAM_MICRO_2025" and not provenance_verified
    # Pending authority must not infer a food category or echo arbitrary raw
    # caller input. Valid explicit category still routes normally.
    raw_category = business_category if business_category is not None else facts.get("business_category", "food")
    valid_udyam_category = isinstance(raw_category, str) and raw_category.strip().lower() in rule.applicable_categories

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
        "provenance_verified": provenance_verified,
        "provenance_note": (
            None
            if provenance_verified
            else "Source document SHA-256 hash or human review timestamp is pending verification."
        ),
    }

    if rule.rule_code == "UDYAM_MICRO_2025" and not provenance_verified:
        base_meta.update(UDYAM_UNVERIFIED_GUARDRAILS, fallback_rule_codes=[])
    elif rule.rule_code == "FSSAI_REG_2026" and not _has_verified_fssai_conditions(rule):
        # The seed is an auditable source pointer, not an admitted current
        # classification of the reviewed activity or a verified fee.
        base_meta.update(FSSAI_UNVERIFIED_GUARDRAILS, fallback_rule_codes=[])
    elif rule.rule_code == "GST_TRIAGE_CGST" and not _has_verified_gst_conditions(rule):
        # Legacy reported facts do not bind the current actual supply, work
        # jurisdiction or channel to reviewed GST authority.
        base_meta.update(GST_UNVERIFIED_GUARDRAILS, fallback_rule_codes=[])

    # 0. Strict domain category routing (A21: never apply food-only FSSAI to non-food trades)
    if (
        "all" not in rule.applicable_categories
        and category not in rule.applicable_categories
        and not pending_udyam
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

    if pending_udyam and not valid_udyam_category:
        return PolicyEvaluationResult(
            **base_meta, outcome="missing_facts", missing_facts=["business_category"],
            **_missing_fact_reasons(["business_category"]),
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
        if not _has_verified_fssai_conditions(rule):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="stale_or_paused",
                reason_en="The reported details alone do not establish the current registration or licence category. The official conditions for this activity need verification.",
                reason_te="మీరు చెప్పిన వివరాలతో మాత్రమే ప్రస్తుతం ఏ నమోదు లేదా లైసెన్స్ అవసరమో చెప్పలేము. ఈ వ్యాపారానికి వర్తించే అధికారిక నిబంధనలు తెలుసుకోవాలి.",
                reason_hi="आपकी बताई जानकारी से ही यह तय नहीं हो सकता कि अभी कौन सा पंजीकरण या लाइसेंस चाहिए। इस काम की सरकारी शर्तें जाँचना बाकी है।",
            )
        turnover = _safe_nonneg_decimal(facts.get("annual_turnover_inr"))
        if turnover is None:
            return PolicyEvaluationResult(
                **{**base_meta, **FSSAI_UNVERIFIED_GUARDRAILS, "fallback_rule_codes": []},
                outcome="stale_or_paused",
                reason_en="The reported turnover value could not be verified. Check the official FoSCoS portal before paying.",
                reason_te="మీరు చెప్పిన వార్షిక టర్నోవర్‌ను నిర్ధారించలేకపోయాము. చెల్లించే ముందు అధికారిక FoSCoS పోర్టల్‌లో తనిఖీ చేయండి.",
                reason_hi="बताई गई वार्षिक कमाई की पुष्टि नहीं हो सकी। भुगतान से पहले आधिकारिक FoSCoS पोर्टल जाँचें।",
            )
        if turnover <= Decimal("15000000"):
            matched_tier = "Basic Registration (₹100/yr)"
            reason_en = (
                "Based on reported annual turnover up to ₹1.5 crore, FSSAI Basic Registration "
                "(₹100/yr) applies for food businesses. Verify current KoB conditions on FoSCoS before paying."
            )
            reason_te = (
                "సంవత్సరానికి ₹1.5 కోట్ల లోపు ఆహార వ్యాపారానికి FSSAI బేసిక్ రిజిస్ట్రేషన్ (₹100/సంవత్సరం) వర్తిస్తుంది. "
                "చెల్లించే ముందు FoSCoS పోర్టల్‌లో తాజా నిబంధనలను నిర్ధారించుకోండి."
            )
            reason_hi = (
                "₹1.5 करोड़ तक की वार्षिक कमाई वाले खाद्य काम पर FSSAI बेसिक पंजीकरण (₹100/वर्ष) लागू होता है। "
                "भुगतान से पहले FoSCoS पोर्टल पर मौजूदा शर्तें जाँच लें।"
            )
        elif turnover <= Decimal("500000000"):
            matched_tier = "State Licence"
            reason_en = (
                "Based on reported annual turnover between ₹1.5 crore and ₹50 crore, an FSSAI State Licence "
                "applies. Verify current conditions and fees on FoSCoS before applying."
            )
            reason_te = (
                "₹1.5 కోట్ల నుండి ₹50 కోట్ల మధ్య ఆహార వ్యాపారానికి FSSAI రాష్ట్ర లైసెన్స్ వర్తిస్తుంది. "
                "దరఖాస్తు చేసే ముందు FoSCoS పోర్టల్‌లో తాజా నిబంధనలను నిర్ధారించుకోండి."
            )
            reason_hi = (
                "₹1.5 करोड़ से ₹50 करोड़ तक की कमाई वाले खाद्य काम पर FSSAI राज्य लाइसेंस लागू होता है। "
                "आवेदन से पहले FoSCoS पोर्टल पर मौजूदा शर्तें और शुल्क जाँचें।"
            )
        else:
            matched_tier = "State/Central Licence"
            reason_en = (
                "Based on reported annual turnover above ₹50 crore, an FSSAI State/Central Licence "
                "applies. Verify exact KoB conditions on FoSCoS before applying."
            )
            reason_te = (
                "₹50 కోట్లకు పైగా ఆహార వ్యాపారానికి FSSAI రాష్ట్ర/కేంద్ర లైసెన్స్ వర్తిస్తుంది. "
                "దరఖాస్తు చేసే ముందు FoSCoS పోర్టల్‌లో తాజా నిబంధనలను నిర్ధారించుకోండి."
            )
            reason_hi = (
                "₹50 करोड़ से अधिक कमाई वाले खाद्य काम पर FSSAI राज्य/केंद्रीय लाइसेंस लागू होता है। "
                "आवेदन से पहले FoSCoS पोर्टल पर सही शर्तें जाँचें।"
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=matched_tier,
            reason_en=reason_en,
            reason_te=reason_te,
            reason_hi=reason_hi,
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
        investment = _safe_nonneg_decimal(facts.get("plant_machinery_investment_inr"))
        turnover = _safe_nonneg_decimal(facts.get("annual_turnover_inr"))
        invalid = [key for key, value in (("plant_machinery_investment_inr", investment), ("annual_turnover_inr", turnover)) if value is None]
        if invalid:
            return PolicyEvaluationResult(
                **{**base_meta, **UDYAM_UNVERIFIED_GUARDRAILS, "fallback_rule_codes": []},
                outcome="missing_facts", missing_facts=invalid, **_missing_fact_reasons(invalid),
            )
        if not provenance_verified:
            return PolicyEvaluationResult(
                **base_meta, outcome="unverified_lead",
                reason_en=UDYAM_UNVERIFIED_GUARDRAILS["guardrail"],
                reason_te=UDYAM_UNVERIFIED_GUARDRAILS["guardrail_te"],
                reason_hi=UDYAM_UNVERIFIED_GUARDRAILS["guardrail_hi"],
            )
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
        if not _has_verified_gst_conditions(rule):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="stale_or_paused",
                reason_en="These reported details alone do not establish current GST treatment. Which state do you actually work in, what goods or services do you supply, and where and how do you sell, including to other states? Verify the current rules with a tax adviser.",
                reason_te="మీరు చెప్పిన వివరాలతో మాత్రమే ప్రస్తుతం GST ఎలా వర్తిస్తుందో నిర్ణయించలేం. మీరు నిజంగా ఏ రాష్ట్రంలో పని చేస్తున్నారు? ఏ వస్తువులు అమ్ముతున్నారు లేదా ఏ సేవలు ఇస్తున్నారు? ఇతర రాష్ట్రాలకు కూడా అమ్ముతున్నారా, ఎక్కడ ఎలా అమ్ముతున్నారు? తాజా నియమాలను పన్ను నిపుణుడితో నిర్ధారించుకోండి.",
                reason_hi="सिर्फ इन बताई गई बातों से मौजूदा GST स्थिति तय नहीं होती। आप असल में किस राज्य में काम करते हैं, क्या सामान या सेवाएँ देते हैं, और कहाँ व कैसे बेचते हैं, दूसरे राज्यों में भी? मौजूदा नियम कर सलाहकार से जाँचें।",
            )
        turnover = _safe_nonneg_decimal(facts.get("annual_turnover_inr"))
        uses_agg = _strict_bool(facts.get("uses_delivery_aggregator"))
        interstate = _strict_bool(facts.get("interstate_supply"))
        if turnover is None or uses_agg is None or interstate is None:
            return PolicyEvaluationResult(
                **{**base_meta, **GST_UNVERIFIED_GUARDRAILS, "fallback_rule_codes": []},
                outcome="stale_or_paused",
                reason_en="These reported details could not be verified safely. Confirm current GST rules with a local CA or CSC.",
                reason_te="ఈ వివరాలతో GST తనిఖీ నిర్ధారించలేకపోయాము. స్థానిక CA లేదా CSC వద్ద నిర్ధారించుకోండి.",
                reason_hi="इन विवरणों से GST की जाँच सुरक्षित रूप से नहीं हो सकी। स्थानीय CA या CSC से पुष्टि करें।",
            )
        state_raw = str(facts.get("state") or rule.conditions.get("default_state") or "Telangana").strip()
        state_norm = state_raw.lower()
        special_10l = {str(s).strip().lower() for s in rule.conditions.get("special_category_10l_states", [])}
        opt_out_20l = {str(s).strip().lower() for s in rule.conditions.get("opt_out_20l_states", [])}
        service_cats = {"tuition", "care_repair", "tailoring", "custom"}
        if state_norm in special_10l:
            threshold = Decimal("1000000")
            threshold_lakh = 10
        elif state_norm in opt_out_20l or category in service_cats:
            threshold = Decimal("2000000")
            threshold_lakh = 20
        else:
            threshold = Decimal(str(rule.conditions.get("general_state_goods_threshold_inr", 4000000)))
            threshold_lakh = int(threshold // Decimal("100000"))

        if interstate:
            matched_tier = "Mandatory GST Registration (Sec 24 Inter-State Supply)"
            reason_en = (
                "Inter-state supply may trigger mandatory GST registration regardless of threshold "
                f"(state triage threshold: ₹{threshold_lakh} lakh). Confirm with a local CA/CSC."
            )
            reason_te = (
                f"ఇతర రాష్ట్రాలకు అమ్మకాల వల్ల పరిమితితో సంబంధం లేకుండా GST అవసరం కావచ్చు (రాష్ట్ర పరిమితి ₹{threshold_lakh} లక్షలు). "
                "స్థానిక CA/CSC తో నిర్ధారించుకోండి."
            )
            reason_hi = (
                f"दूसरे राज्य में बिक्री पर सीमा देखे बिना GST पंजीकरण ज़रूरी हो सकता है (राज्य सीमा ₹{threshold_lakh} लाख)। "
                "स्थानीय CA/CSC से जाँच लें।"
            )
        elif uses_agg and category == "food":
            matched_tier = "Food Aggregator Sec 9(5) 5% GST Triage"
            reason_en = (
                "Selling food via delivery aggregators triggers Sec 9(5) 5% GST collection triage "
                f"and counts toward the ₹{threshold_lakh} lakh threshold in {state_raw}. Confirm with a local CA/CSC."
            )
            reason_te = (
                f"డెలివరీ యాప్‌ల ద్వారా ఆహార అమ్మకాలకు Sec 9(5) 5% GST వర్తిస్తుంది మరియు ₹{threshold_lakh} లక్షల పరిమితిలో లెక్కిస్తారు. "
                "స్థానిక CA/CSC తో నిర్ధారించుకోండి."
            )
            reason_hi = (
                f"डिलीवरी ऐप से खाने की बिक्री पर Sec 9(5) के तहत 5% GST लागू होता है और यह ₹{threshold_lakh} लाख की सीमा में जुड़ती है। "
                "स्थानीय CA/CSC से जाँच लें।"
            )
        elif uses_agg and category != "food":
            matched_tier = "Goods E-Commerce Marketplace Triage (Sec 24)"
            reason_en = (
                f"Goods marketplaces are NOT covered by Sec 9(5) 5% food-aggregator GST "
                f"(state threshold: ₹{threshold_lakh} lakh for {state_raw}). Confirm Sec 24 e-commerce rules with a local CA/CSC."
            )
            reason_te = (
                f"సరుకుల ఆన్‌లైన్ మార్కెట్‌ప్లేస్‌లకు Sec 9(5) 5% ఫుడ్ GST వర్తించదు "
                f"(రాష్ట్ర పరిమితి ₹{threshold_lakh} లక్షలు). Sec 24 నియమాలను స్థానిక CA/CSC తో నిర్ధారించుకోండి."
            )
            reason_hi = (
                f"सामान वाले ऑनलाइन मार्केटप्लेस पर Sec 9(5) 5% फ़ूड GST लागू नहीं होता "
                f"(राज्य सीमा ₹{threshold_lakh} लाख)। Sec 24 नियम स्थानीय CA/CSC से जाँचें।"
            )
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier=matched_tier,
                reason_en=reason_en,
                reason_te=reason_te,
                reason_hi=reason_hi,
            )
        elif turnover > threshold:
            matched_tier = f"Mandatory GST Registration (Above ₹{threshold_lakh} lakh threshold)"
            reason_en = (
                f"Reported turnover exceeds the ₹{threshold_lakh} lakh threshold for {state_raw}; "
                "GST registration triage indicates mandatory registration. Confirm current rules with a local CA/CSC."
            )
            reason_te = (
                f"{state_raw} కోసం ₹{threshold_lakh} లక్షల పరిమితిని దాటినందున GST నమోదు అవసరం కావచ్చు. "
                "తాజా నియమాలను స్థానిక CA/CSC తో నిర్ధారించుకోండి."
            )
            reason_hi = (
                f"{state_raw} की ₹{threshold_lakh} लाख की सीमा से अधिक कमाई होने पर GST पंजीकरण ज़रूरी हो सकता है। "
                "मौजूदा नियम स्थानीय CA/CSC से जाँचें।"
            )
        else:
            matched_tier = f"Below ₹{threshold_lakh} lakh GST Threshold (Optional)"
            reason_en = (
                f"Reported turnover is within the ₹{threshold_lakh} lakh threshold for {state_raw} "
                "with no inter-state or food-aggregator trigger reported. Confirm current rules with a local CA/CSC."
            )
            reason_te = (
                f"{state_raw} కోసం మీ టర్నోవర్ ₹{threshold_lakh} లక్షల పరిమితి లోపు ఉంది; ప్రస్తుతానికి ఐచ్ఛికం. "
                "స్థానిక CA/CSC తో నిర్ధారించుకోండి."
            )
            reason_hi = (
                f"{state_raw} की ₹{threshold_lakh} लाख की सीमा के अंदर कमाई होने से अभी GST वैकल्पिक है। "
                "स्थानीय CA/CSC से पुष्टि करें।"
            )
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                matched_tier=matched_tier,
                reason_en=reason_en,
                reason_te=reason_te,
                reason_hi=reason_hi,
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=matched_tier,
            reason_en=reason_en,
            reason_te=reason_te,
            reason_hi=reason_hi,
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
