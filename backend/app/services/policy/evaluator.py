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
    guardrail: str
    source_url: str
    document_id: str
    effective_from: date
    retrieved_at: str
    fallback_rule_codes: list[str] = Field(default_factory=list)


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
                f"{rule.scheme_name} ప్రస్తుతం '{rule.status}' స్థితిలో ఉంది. "
                "అధికారిక నిర్ధారణ వచ్చే వరకు కొత్త దరఖాస్తులు సిఫార్సు చేయబడవు."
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
        )

    # 2. Missing required facts check (never fabricate defaults — A09)
    missing = [key for key in rule.required_facts if key not in facts or facts[key] is None]
    if missing:
        return PolicyEvaluationResult(
            **base_meta,
            outcome="missing_facts",
            missing_facts=missing,
            reason_en=f"Missing required facts to evaluate {rule.rule_code}: {', '.join(missing)}.",
            reason_te=(
                f"{rule.scheme_name} అర్హతను తనిఖీ చేయడానికి అవసరమైన వివరాలు లేవు: {', '.join(missing)}."
            ),
        )

    # 3. Rule-specific deterministic threshold triage (exact Decimal math)
    if rule.rule_code == "FSSAI_REG_2026":
        turnover = Decimal(str(facts["annual_turnover_inr"]))
        if turnover <= Decimal("15000000"):
            tier = "Basic Registration (₹100/yr)"
        elif turnover <= Decimal("500000000"):
            tier = "State Licence"
        else:
            tier = "State/Central Licence"
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=tier,
            reason_en=(
                f"Mandatory pre-selling FSSAI requirement applies: {tier}. "
                "Complete registration before starting paid food sales."
            ),
            reason_te=(
                f"ఆహార అమ్మకాలు ప్రారంభించే ముందు FSSAI తప్పనిసరి: {tier}. "
                "డబ్బు తీసుకుని అమ్మకాలు మొదలుపెట్టే ముందు నమోదు చేసుకోండి."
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
                    f"'{trade}' వృత్తి PM విశ్వకర్మ జాబితాలో లేదు. Udyam లేదా PMMY పరిశీలించండి."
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
                "PM విశ్వకర్మ కింద ₹15,000 టూల్‌కిట్ & రాయితీ రుణానికి ప్రాథమిక అర్హత ఉంది. "
                "CSC ద్వారా నమోదు చేయవచ్చు."
            ),
        )

    if rule.rule_code == "PM_SVANIDHI_2020":
        is_vendor = bool(facts.get("is_urban_street_vendor"))
        has_lor = bool(facts.get("has_vending_certificate_or_lor"))
        if not is_vendor:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en="PM SVANidhi applies only to urban street / mobile vendors.",
                reason_te="PM స్వనిధి పట్టణ వీధి వ్యాపారులకు మాత్రమే వర్తిస్తుంది.",
            )
        if not has_lor:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier="Obtain ULB Certificate of Vending / LoR First",
                reason_en=(
                    "Urban vendor eligible once ULB Certificate of Vending or Letter of "
                    "Recommendation (LoR) is issued for ₹10,000 Tranche 1."
                ),
                reason_te=(
                    "మునిసిపల్ వెండింగ్ కార్డు లేదా LoR పొందిన తర్వాత ₹10,000 మొదటి విడతకు అర్హత ఉంటుంది."
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier="₹10,000 / ₹20,000 / ₹50,000 Tranches (7% Interest Subsidy)",
            reason_en=(
                "Eligible for PM SVANidhi collateral-free working capital tranches; "
                "final sanction rests with lending bank."
            ),
            reason_te=(
                "PM స్వనిధి వర్కింగ్ క్యాపిటల్ రుణ విడతలకు ప్రాథమిక అర్హత ఉంది."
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
                    "MoMSME S.O. 1364(E) ప్రకారం మైక్రో ఎంటర్‌ప్రైజ్‌గా ఉచిత Udyam నమోదుకు "
                    "అర్హత ఉంది. ఇది ఇతర లైసెన్సులు లేదా GST కి ప్రత్యామ్నాయం కాదు."
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="not_applicable",
            reason_en=(
                "Exceeds Micro Enterprise thresholds (investment ≤ ₹2.5 Cr & turnover ≤ ₹10 Cr)."
            ),
            reason_te="మైక్రో ఎంటర్‌ప్రైజ్ పరిమితులను మించిపోయింది.",
        )

    if rule.rule_code == "GST_TRIAGE_CGST":
        turnover = Decimal(str(facts["annual_turnover_inr"]))
        uses_aggregator = bool(facts.get("uses_delivery_aggregator"))
        interstate = bool(facts.get("interstate_supply"))
        is_exclusive_goods = category in ("retail_vending", "crafts")
        threshold = Decimal("4000000") if is_exclusive_goods else Decimal("2000000")
        threshold_label = "₹40 lakh" if is_exclusive_goods else "₹20 lakh"
        threshold_label_te = "₹40 లక్షలు" if is_exclusive_goods else "₹20 లక్షలు"

        if turnover > threshold or interstate:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier="Mandatory GST Registration Triage (Refer to CA/CSC)",
                reason_en=(
                    f"Aggregate turnover exceeds {threshold_label} (or interstate supply applies). "
                    "Consult a local CA/CSC for GST registration."
                ),
                reason_te=(
                    f"వార్షిక టర్నోవర్ {threshold_label_te} దాటింది (లేదా అంతర్-రాష్ట్ర సరఫరా ఉంది). "
                    "GST నమోదు కోసం స్థానిక CA లేదా CSC ను సంప్రదించండి."
                ),
            )
        if uses_aggregator:
            return PolicyEvaluationResult(
                **base_meta,
                outcome="applicable",
                matched_tier=(
                    f"Sec 9(5) Aggregator 5% GST Triage (Counts Toward {threshold_label} Limit)"
                ),
                reason_en=(
                    f"Delivery/aggregator apps handle 5% GST under Sec 9(5) where applicable, "
                    f"yet app sales still count toward the {threshold_label} aggregate threshold."
                ),
                reason_te=(
                    f"యాప్స్ సెక్షన్ 9(5) కింద 5% GST చెల్లిస్తాయి, కానీ యాప్ అమ్మకాలు కూడా "
                    f"మీ {threshold_label_te} పరిమితిలో లెక్కించబడతాయి."
                ),
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="not_applicable",
            matched_tier=f"Below {threshold_label} Threshold (Direct Local Operations)",
            reason_en=(
                f"Below {threshold_label} general-state threshold for direct local sales. "
                "Track aggregate turnover and review with CA/CSC if sales grow."
            ),
            reason_te=(
                f"స్థానిక నేరుగా అమ్మకాలకు {threshold_label_te} లోపు GST తప్పనిసరి కాదు. "
                "అమ్మకాలు పెరిగితే CA/CSC తో తనిఖీ చేసుకోండి."
            ),
        )

    if rule.rule_code == "PMMY_MUDRA":
        if bool(facts.get("is_loan_defaulter")):
            return PolicyEvaluationResult(
                **base_meta,
                outcome="not_applicable",
                reason_en="PMMY requires a non-defaulter credit history.",
                reason_te="PMMY లోన్ కోసం గతంలో బకాయి ఎగవేత (డిఫాల్ట్) ఉండకూడదు.",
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
            )
        return PolicyEvaluationResult(
            **base_meta,
            outcome="applicable",
            matched_tier=tier,
            reason_en=f"Eligible for PMMY {tier} screening. Final terms rest strictly with lender.",
            reason_te=f"PMMY {tier} వర్గానికి ప్రాథమిక అర్హత ఉంది. తుది మంజూరు బ్యాంకు నిర్ణయంపై ఆధారపడి ఉంటుంది.",
        )

    return PolicyEvaluationResult(
        **base_meta,
        outcome="applicable",
        reason_en=f"{rule.scheme_name} active rule evaluated with provided facts.",
        reason_te=f"{rule.scheme_name} నిబంధన అందించిన వివరాలతో తనిఖీ చేయబడింది.",
    )
