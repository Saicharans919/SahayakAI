"""Localized starter playbooks grounded in a versioned catalog and Decimal scenarios.

Rates are examples, not surveyed local prices. Confirm actual fees, costs and demand
before acting. Legal requirements are evaluated in the policy service, not inferred
from these examples. Public function signatures remain compatible with the PDF and
Co-Founder action routes.
"""
from __future__ import annotations

from decimal import Decimal

from app.core.language import normalize_short_lang
from app.schemas.domain import CoFounderFeeTier, CoFounderPlaybookGuide, CoFounderProfitProposal
from app.services.cofounder.playbook_registry import registry, resolve_playbook
from app.services.domain_registry import get_domain_pack
from app.services.domain_registry.loader import REQUIRED_CATEGORIES
from app.services.finance.decimal_utils import ZERO, quantize_inr
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.finance.guard import (
    build_bilingual_finance_explanation,
    build_hindi_finance_explanation,
)


def _pick(lang: str, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else hi if lang == "hi" else en


def match_playbook_key(
    *, title: str | None = None, category: str | None = None, message: str | None = None,
) -> str:
    return resolve_playbook(title or "", category or "", message or "")


def english_title_for_playbook(business_key: str, fallback: str = "Micro Business") -> str:
    row = registry().get(business_key)
    return row.title.en if row else fallback


def build_playbook_prompt_context(business_key: str) -> str:
    row = registry().get(business_key)
    if not row:
        return ("Suggest one low-cost demand test for this business. Ask for real prices and costs; "
                "do not invent customers, sales, registration requirements or loan eligibility.")
    return (f"{row.title.en}. {row.prompt_note} " + row.sample_note.en + " "
            "Use official policy evidence for compliance questions, never infer eligibility from a PIN. "
            "Do not equate an example projection with a sale, savings or net income.")


def _compute_profit_proposal(
    *,
    scenario_name: str,
    business_category: str,
    economic_archetype: str,
    unit_label: str,
    selling_price: Decimal,
    unit_cost: Decimal,
    units_per_day: int,
    founder_hours: Decimal,
    fixed_daily_overhead: Decimal,
    hours_per_unit: Decimal,
    business_limit: Decimal,
    lang: str,
) -> tuple[CoFounderProfitProposal, Decimal]:
    out = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=quantize_inr(selling_price),
            ingredient_cost_per_meal_inr=quantize_inr(unit_cost),
            daily_meals=max(1, int(units_per_day)),
            founder_hours_per_day=max(ZERO, quantize_inr(founder_hours)),
            fixed_daily_overhead_inr=max(ZERO, quantize_inr(fixed_daily_overhead)),
            business_limit_inr=max(ZERO, quantize_inr(business_limit)),
            economic_archetype=economic_archetype,
            business_category=business_category,
            unit_label=unit_label,
            hours_per_unit=hours_per_unit,
        )
    )
    det_te, det_en, _, _ = build_bilingual_finance_explanation(out)
    det_hi, _ = build_hindi_finance_explanation(out)
    explanation = det_te if lang == "te" else (det_hi if lang == "hi" else det_en)

    proposal = CoFounderProfitProposal(
        scenario_name=scenario_name,
        business_category=business_category,  # type: ignore[arg-type]
        economic_archetype=economic_archetype,  # type: ignore[arg-type]
        unit_label=unit_label,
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
    return proposal, out.estimated_monthly_profit_inr


def build_playbook_guide(
    *,
    business_key: str,
    business_title: str | None = None,
    business_category: str = "custom",
    business_limit_inr: Decimal = Decimal("4000.00"),
    state: str = "Telangana",
    language_code: str = "te",
    override_steps: list[str] | None = None,
    override_pitch: str | None = None,
    area_type: str | None = None,
) -> CoFounderPlaybookGuide:
    """Build a preview, not a quote, sale, booking, or eligibility determination.

    area_type is only a routing hint; unknown locations receive neutral advice.
    state remains accepted for legacy callers, never as proof of a tax threshold.
    """
    lang = normalize_short_lang(language_code, default="te")
    row = registry().get(business_key)
    if row is not None:
        scenario = row.scenario
        title = business_title or row.title.in_lang(lang)
        fee_tiers = [
            CoFounderFeeTier(
                tier_name=t.tier_name.in_lang(lang),
                price_range_inr=t.price_range_inr.in_lang(lang),
                notes=t.notes.in_lang(lang),
                suggested_price_inr=t.suggested_price_inr,
                suggested_unit_cost_inr=t.suggested_unit_cost_inr,
                suggested_units=t.suggested_units,
            ) for t in row.tiers
        ]
        profit_plan, monthly_profit = _compute_profit_proposal(
            scenario_name=scenario.scenario_name.in_lang(lang),
            business_category=scenario.business_category,
            economic_archetype=scenario.economic_archetype,
            unit_label=scenario.unit_label,
            selling_price=scenario.selling_price,
            unit_cost=scenario.unit_cost,
            units_per_day=scenario.units_per_day,
            founder_hours=scenario.founder_hours,
            fixed_daily_overhead=scenario.fixed_daily_overhead,
            hours_per_unit=scenario.hours_per_unit,
            business_limit=business_limit_inr,
            lang=lang,
        )
        first = row.first_step.for_area(area_type).in_lang(lang)
        steps = [first, *(s.in_lang(lang) for s in row.steps)]
        pitch = row.pitch.in_lang(lang)
        compliance = [n.in_lang(lang) for n in row.compliance]
        note = row.sample_note.in_lang(lang)
    else:
        # Unknown ventures still get a useful, explicitly illustrative next step.
        # DomainPack.default_economics is a validated model, not a dictionary.
        category = business_category if business_category in REQUIRED_CATEGORIES else "custom"
        pack = get_domain_pack(category)
        econ = pack.default_economics
        title = business_title or pack.localized_offering(lang)
        price = quantize_inr(econ.selling_price_per_unit_inr)
        cost = quantize_inr(econ.direct_cost_per_unit_inr)
        units = econ.daily_units
        fee_tiers = [
            CoFounderFeeTier(
                tier_name=_pick(lang, "చిన్న ప్రయత్నం", "छोटी शुरुआत", "Trial offer"),
                price_range_inr=f"₹{quantize_inr(price * Decimal('0.85')):,.2f}–₹{price:,.2f}",
                suggested_price_inr=price, suggested_unit_cost_inr=cost, suggested_units=units,
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "సాధారణ ధర", "सामान्य दर", "Standard rate"),
                price_range_inr=f"₹{price:,.2f}–₹{quantize_inr(price * Decimal('1.25')):,.2f}",
                suggested_price_inr=quantize_inr(price * Decimal("1.15")),
                suggested_unit_cost_inr=cost, suggested_units=max(1, units - 1),
            ),
        ]
        profit_plan, monthly_profit = _compute_profit_proposal(
            scenario_name=_pick(lang, "ఒక రోజు లెక్కకు ఉదాహరణ", "एक दिन के हिसाब की मिसाल", "Illustrative daily scenario"),
            business_category=pack.business_category, economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label, selling_price=price, unit_cost=cost, units_per_day=units,
            founder_hours=Decimal("4.00"), fixed_daily_overhead=Decimal("30.00"),
            hours_per_unit=Decimal("0.40"), business_limit=business_limit_inr, lang=lang,
        )
        first = _pick(lang, "దగ్గర్లో ఒకరిని అడగండి: మీ పనితో వారికి ఏ సాయం కావాలి?",
                      "पास के एक व्यक्ति से पूछें: उन्हें आपके काम से क्या मदद चाहिए?",
                      "Ask one nearby person what they need from a business like yours.")
        steps = [
            first,
            _pick(lang, "ఒక పని చేయడానికి అయ్యే సమయం, ఖర్చు తెలుసుకోండి.", "एक काम में लगने वाला समय और खर्च पता करें।", "Find out the time and cost for one order."),
            _pick(lang, "ఖర్చు చేసే ముందు కొనేవారితో ధర, రోజు ఒప్పుకోండి.", "खर्च करने से पहले खरीदार से दाम और दिन तय करें।", "Agree on price and date before spending."),
            _pick(lang, "చెల్లింపు వచ్చాక నిజమైన అమ్మకం, ఖర్చు నమోదు చేయండి.", "भुगतान मिलने पर असली बिक्री और खर्च लिखें।", "After payment, record the actual sale and cost."),
        ]
        pitch = _pick(lang, f"నమస్కారం! {title} ప్రయత్నించాలని ఉంది. మీకు ఏం కావాలో చెబుతారా? ధర, సమయం మాట్లాడుకుందాం.",
                      f"नमस्ते! मैं {title} शुरू करने की सोच रहा हूँ। आपको क्या चाहिए? दाम और समय मिलकर तय करें।",
                      f"Hello! I’m testing an idea: {title}. What would you need? We can agree on price and timing first.")
        compliance = [_pick(lang, "మీ పని, ప్రదేశం బట్టి ఏ నమోదు అవసరమో స్థానిక కార్యాలయంలో అడగండి.",
                            "अपने काम और जगह के हिसाब से ज़रूरी पंजीकरण स्थानीय कार्यालय से पूछें।",
                            "Ask the local office which registrations apply to your activity and location.")]
        note = _pick(lang, "ఇవి ఉదాహరణ ధరలు. నిజమైన ధర, ఖర్చు తెలుసుకుని మార్చండి.",
                     "ये मिसाल की दरें हैं। असली भाव और खर्च पूछकर इन्हें बदलें।",
                     "Example rates only. Replace them with actual local prices and costs.")

    # Keep at least one contextual, low-cost first step and a labeled price example
    # when a trusted caller supplies localized, screened suggestions.
    if override_steps and len(override_steps) >= 3:
        steps = [first, *[s for s in override_steps if s and s != first][:4]]
    if override_pitch and override_pitch.strip():
        pitch = override_pitch.strip()
    for tier in fee_tiers:
        tier.notes = " ".join(x for x in (note, tier.notes) if x)

    return CoFounderPlaybookGuide(
        business_key=row.key if row else "custom",
        business_title=title, fee_tiers=fee_tiers, verified_profit_plan=profit_plan,
        estimated_monthly_profit_inr=monthly_profit, customer_acquisition_steps=steps,
        marketing_script=pitch, compliance_notes=compliance,
        quick_actions=[
            _pick(lang, "నా నిజమైన ధరతో లెక్క చూడండి", "मेरे असली दाम से हिसाब देखें", "Try my actual price"),
            _pick(lang, "నమోదు కోసం PDF తయారు చేయండి", "पंजीकरण के लिए PDF तैयार करें", "Prepare my document PDF"),
            _pick(lang, "పిన్ కోడ్‌తో కార్యాలయం వెతకండి", "पिन कोड से कार्यालय खोजें", "Find an office by PIN"),
        ],
    )
