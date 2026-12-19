"""Declarative, localized (te/hi/en) flagship business playbooks for Co-Founder.

Curated Hyderabad/Telangana micro-business benchmarks:
1. `home_tuition` — Home Tuition Centre (గృహ ట్యూషన్ కేంద్రం / होम ट्यूशन सेंटर)
2. `home_tiffin` — Home Tiffin / Cooking Kitchen (హోమ్ టిఫిన్ & వంట / होम टिफिन और कुकिंग)
3. `mushroom_farming` — Oyster Mushroom Farming (పుట్టగొడుగుల పెంపకం / मशरूम की खेती)

All profit math runs strictly through pure-Python `services/finance/engine.py` (Decimal).
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from app.core.language import normalize_short_lang
from app.schemas.domain import (
    CoFounderFeeTier,
    CoFounderPlaybookGuide,
    CoFounderProfitProposal,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import ZERO, quantize_inr
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.finance.guard import (
    build_bilingual_finance_explanation,
    build_hindi_finance_explanation,
)


def _pick(lang: str, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else (hi if lang == "hi" else en)


def match_playbook_key(
    *,
    title: str | None = None,
    category: str | None = None,
    message: str | None = None,
) -> str:
    """Resolve the closest flagship playbook key from active business or query text."""
    combined = f"{title or ''} {message or ''}"
    lower = combined.lower()
    cat = (category or "").strip().lower()

    if cat == "tuition" or any(
        k in lower or k in combined
        for k in (
            "tuition",
            "tutor",
            "teach",
            "student",
            "coaching",
            "home class",
            "ట్యూషన్",
            "విద్యార్థు",
            "పాఠ",
            "ट्यूशन",
            "छात्र",
            "पढ़ा",
        )
    ):
        return "home_tuition"

    if any(
        k in lower or k in combined
        for k in (
            "mushroom",
            "oyster",
            "spawn",
            "మష్రూమ్",
            "పుట్టగొడుగు",
            "मशरूम",
        )
    ):
        return "mushroom_farming"

    if cat == "food" or any(
        k in lower or k in combined
        for k in (
            "tiffin",
            "cook",
            "kitchen",
            "lunch",
            "breakfast",
            "meal",
            "snack",
            "వంట",
            "టిఫిన్",
            "భోజన",
            "खाना",
            "टिफिन",
            "नाश्ता",
            "रसोई",
        )
    ):
        return "home_tiffin"

    return "custom"


def english_title_for_playbook(business_key: str, fallback: str = "Micro Business") -> str:
    mapping = {
        "home_tuition": "Home Tuition Centre",
        "home_tiffin": "Home Tiffin & Cooking Kitchen",
        "mushroom_farming": "Oyster Mushroom Farming",
    }
    return mapping.get(business_key, fallback)


def build_playbook_prompt_context(business_key: str) -> str:
    """Return concise factual grounding for Gemini prompts (Hyderabad/Telangana benchmarks)."""
    if business_key == "home_tuition":
        return (
            "Curated Home Tuition benchmarks (Hyderabad/Telangana): "
            "Class 1-5: Rs.500-800/month, Class 6-8: Rs.800-1200/month, Class 9-10: Rs.1200-1800/month, "
            "small batch 8-12 students. Acquisition: 3-day free demo batch, colony/apartment WhatsApp broadcast, "
            "Rs.100 friend-referral discount, A5 flyers near local schools/kirana shops. "
            "Compliance: ZERO FSSAI needed; optional free Udyam Registration (udyamregistration.gov.in) "
            "for bank/loan credibility; Telangana Rs.20L GST threshold applies."
        )
    if business_key == "home_tiffin":
        return (
            "Curated Home Tiffin benchmarks (Hyderabad/Telangana): "
            "Breakfast Rs.40-60, Lunch/Dinner box Rs.80-120 (raw material target <=50-55% of price). "
            "Acquisition: free/Rs.30 sample tasting boxes for hostels/PGs/offices, weekly subscription discount, "
            "daily WhatsApp menu sent by 8 AM, evening pre-orders to cut wastage. "
            "Compliance: mandatory FSSAI Basic Registration (Rs.100/yr at foscos.fssai.gov.in), free Udyam Registration, "
            "2025 PM SVANidhi (Rs.15k/25k/50k + Rs.30k RuPay) or Mudra Shishu loan, Telangana Rs.20L GST threshold."
        )
    if business_key == "mushroom_farming":
        return (
            "Curated Oyster Mushroom Farming benchmarks (Hyderabad/Telangana): "
            "Starter setup Rs.10,000-18,000 for 50-100 bags (spawn, polybags, shade rack, 25-30 day harvest cycle). "
            "Wholesale Rs.160-200/kg, Retail Rs.220-260/kg (250g fresh packs Rs.55-65). "
            "Acquisition: pre-book vegetable vendors, gated-community WhatsApp groups, 250g fresh trial packs to restaurants. "
            "Compliance: free Udyam Registration, Mudra Shishu loan & DIC/RSETI training support, optional FSSAI Basic for packaged retail."
        )
    return "Provide practical Indian micro-business pricing tiers, local 7-day customer acquisition steps, and a short WhatsApp pitch."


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
) -> CoFounderPlaybookGuide:
    """Build a verified pricing + customer-acquisition playbook backed by Decimal math."""
    lang = normalize_short_lang(language_code, default="te")
    key = business_key if business_key in ("home_tuition", "home_tiffin", "mushroom_farming") else "custom"

    if key == "home_tuition":
        title = business_title or _pick(
            lang,
            "గృహ ట్యూషన్ కేంద్రం",
            "होम ट्यूशन सेंटर",
            "Home Tuition Centre",
        )
        fee_tiers = [
            CoFounderFeeTier(
                tier_name=_pick(lang, "తరగతి 1–5 (ప్రాథమిక)", "कक्षा 1–5 (प्राथमिक)", "Class 1–5 (Primary)"),
                price_range_inr=_pick(lang, "₹500–₹800 / నెల", "₹500–₹800 / महीना", "₹500–₹800 / month"),
                suggested_price_inr=Decimal("650.00"),
                suggested_unit_cost_inr=Decimal("40.00"),
                suggested_units=10,
                notes=_pick(lang, "చిన్న బ్యాచ్: 8–12 విద్యార్థులు (రోజుకు 1.5 గంట)", "छोटा बैच: 8–12 छात्र (रोज़ 1.5 घंटे)", "Small batch: 8–12 students (1.5 hrs/day)"),
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "తరగతి 6–8 (మధ్యస్థం)", "कक्षा 6–8 (मिडिल)", "Class 6–8 (Middle)"),
                price_range_inr=_pick(lang, "₹800–₹1,200 / నెల", "₹800–₹1,200 / महीना", "₹800–₹1,200 / month"),
                suggested_price_inr=Decimal("1000.00"),
                suggested_unit_cost_inr=Decimal("50.00"),
                suggested_units=10,
                notes=_pick(lang, "గణితం & సైన్స్ ఫోకస్‌తో ఎక్కువ డిమాండ్", "गणित और विज्ञान पर ज़ोर से ज़्यादा मांग", "Strong demand for Maths & Science help"),
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "తరగతి 9–10 (హై స్కూల్)", "कक्षा 9–10 (हाई स्कूल)", "Class 9–10 (Board Prep)"),
                price_range_inr=_pick(lang, "₹1,200–₹1,800 / నెల", "₹1,200–₹1,800 / महीना", "₹1,200–₹1,800 / month"),
                suggested_price_inr=Decimal("1500.00"),
                suggested_unit_cost_inr=Decimal("60.00"),
                suggested_units=8,
                notes=_pick(lang, "వారంకోసారి చిన్న పరీక్షలు మరియు తల్లిదండ్రులకు అప్‌డేట్", "हर हफ्ते छोटा टेस्ट और माता-पिता को रिपोर्ट", "Weekly practice test + parent progress note"),
            ),
        ]
        # Model 10 students paying avg ₹1,000/month across 26 teaching days (₹38.46/student/day)
        profit_plan, monthly_profit = _compute_profit_proposal(
            scenario_name=_pick(lang, "10 విద్యార్థుల బ్యాచ్ అంచనా", "10 छात्रों का बैच मुनाफा", "10-Student Batch Projection"),
            business_category="tuition",
            economic_archetype="service_time",
            unit_label="student_day",
            selling_price=Decimal("38.46"),
            unit_cost=Decimal("2.00"),
            units_per_day=10,
            founder_hours=Decimal("3.00"),
            fixed_daily_overhead=Decimal("15.00"),
            hours_per_unit=Decimal("0.25"),
            business_limit=business_limit_inr,
            lang=lang,
        )
        steps = [
            _pick(
                lang,
                "మొదటి 3 రోజులు ఉచిత డెమో తరగతులు నిర్వహించి 10–12 మంది తల్లిదండ్రులను ఆహ్వానించండి.",
                "पहले 3 दिन मुफ़्त डेमो क्लास रखें और 10–12 माता-पिता को बुलाएँ।",
                "Run a 3-day free demo batch and invite 10–12 neighbourhood parents.",
            ),
            _pick(
                lang,
                "మీ కాలనీ/అపార్ట్‌మెంట్ WhatsApp గ్రూపుల్లో కింది మెసేజ్‌ను ఉదయం & సాయంత్రం షేర్ చేయండి.",
                "अपनी कॉलोनी और अपार्टमेंट के WhatsApp ग्रुप में नीचे दिया गया संदेश भेजें।",
                "Post the ready-to-share WhatsApp pitch below in colony and apartment parent groups.",
            ),
            _pick(
                lang,
                "ఒక స్నేహితుడిని చేర్పిస్తే నెల ఫీజులో ₹100 తగ్గింపు (రెఫరల్ ఆఫర్) ప్రకటించండి.",
                "एक दोस्त को जोड़ने पर महीने की फीस में ₹100 की छूट (रेफ़रल ऑफर) दें।",
                "Offer a ₹100 referral discount for every parent who brings a classmate.",
            ),
            _pick(
                lang,
                "దగ్గరలోని పాఠశాలలు, కిరాణా షాపులు, స్టేషనరీ దగ్గర 50 చిన్న A5 పాంప్లెట్లు ఉంచండి.",
                "पास के स्कूल, किराना और स्टेशनरी दुकानों पर 50 छोटे A5 पर्चे रखें।",
                "Place 50 simple A5 flyers near local schools, kirana shops, and stationery stores.",
            ),
        ]
        pitch = _pick(
            lang,
            "నమస్కారం తల్లిదండ్రులకు! మా ఇంటి ట్యూషన్ కేంద్రంలో 1 నుండి 10వ తరగతి వరకు చిన్న బ్యాచ్‌లలో (8–12 మంది మాత్రమే) వ్యక్తిగత శ్రద్ధతో ట్యూషన్ ప్రారంభమవుతోంది. ఫీజు నెలకు ₹500 నుండి ₹1,800 వరకు మాత్రమే. 3 రోజుల ఉచిత డెమో క్లాస్ కోసం ఈ రోజే మీ సీటును బుక్ చేసుకోండి! స్నేహితుడిని చేర్పిస్తే ₹100 తగ్గింపు.",
            "नमस्ते माता-पिता! हमारे होम ट्यूशन सेंटर में कक्षा 1 से 10 तक छोटे बैच (सिर्फ़ 8–12 छात्र) में व्यक्तिगत ध्यान के साथ पढ़ाई शुरू हो रही है। फीस केवल ₹500 से ₹1,800 प्रति माह। 3 दिन की मुफ़्त डेमो क्लास के लिए आज ही सीट बुक करें! दोस्त को लाने पर ₹100 की छूट।",
            "Hello Parents! Small-batch Home Tuition (only 8–12 students per batch) for Classes 1–10 with daily homework help & weekly tests. Monthly fees: Class 1–5 ₹500–₹800 | Class 6–8 ₹800–₹1,200 | Class 9–10 ₹1,200–₹1,800. Join a 3-day FREE demo class this week! Refer a friend and get ₹100 off your first month. Message to reserve a seat.",
        )
        compliance = [
            _pick(
                lang,
                "ఇంటి ట్యూషన్‌కు FSSAI లైసెన్స్ అస్సలు అవసరం లేదు.",
                "होम ट्यूशन के लिए FSSAI लाइसेंस की कोई ज़रूरत नहीं है।",
                "Zero FSSAI license required for a home tuition centre.",
            ),
            _pick(
                lang,
                "బ్యాంక్ ఖాతా/రుణ నమ్మకం కోసం udyamregistration.gov.in లో ఉచిత ఉద్యమ్ నమోదు (ఐచ్ఛికం) చేసుకోవచ్చు.",
                "बैंक और लोन विश्वास के लिए udyamregistration.gov.in पर मुफ़्त उद्यम पंजीकरण (वैकल्पिक) कर सकते हैं।",
                "Optional free Udyam Registration (udyamregistration.gov.in) helps build bank/loan credibility.",
            ),
            _pick(
                lang,
                f"{state} లో వార్షిక ఆదాయం ₹20 లక్షల లోపు ఉంటే GST తప్పనిసరి కాదు.",
                f"{state} में सालाना कमाई ₹20 लाख से कम रहने पर GST ज़रूरी नहीं है।",
                f"In {state}, annual receipts below ₹20 lakh are exempt from GST registration.",
            ),
        ]
    elif key == "home_tiffin":
        title = business_title or _pick(
            lang,
            "హోమ్ టిఫిన్ & వంట కేంద్రం",
            "होम टिफिन और कुकिंग",
            "Home Tiffin & Cooking Kitchen",
        )
        fee_tiers = [
            CoFounderFeeTier(
                tier_name=_pick(lang, "ఉదయం టిఫిన్ బాక్స్", "सुबह का नाश्ता बॉक्स", "Breakfast Box"),
                price_range_inr=_pick(lang, "₹40–₹60 / బాక్స్", "₹40–₹60 / बॉक्स", "₹40–₹60 / box"),
                suggested_price_inr=Decimal("50.00"),
                suggested_unit_cost_inr=Decimal("26.00"),
                suggested_units=15,
                notes=_pick(lang, "సరుకు ఖర్చు 52% లోపు ఉంచండి", "कच्चे माल की लागत 52% से कम रखें", "Keep raw material cost <=52%"),
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "మధ్యాహ్నం / రాత్రి భోజనం", "दोपहर / रात टिफिन", "Lunch / Dinner Box"),
                price_range_inr=_pick(lang, "₹80–₹120 / బాక్స్", "₹80–₹120 / बॉक्स", "₹80–₹120 / box"),
                suggested_price_inr=Decimal("100.00"),
                suggested_unit_cost_inr=Decimal("52.00"),
                suggested_units=15,
                notes=_pick(lang, "ఇంటి రుచి + ప్యాకింగ్ కలిపి సరైన ధర", "घर का स्वाद और साफ़ पैकिंग सहित सही दाम", "Balanced home-style meal margin"),
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "వారపు సబ్‌స్క్రిప్షన్ (6 రోజులు)", "साप्ताहिक प्लान (6 दिन)", "Weekly Subscription (6 Days)"),
                price_range_inr=_pick(lang, "₹450–₹650 / వారం", "₹450–₹650 / हफ़्ता", "₹450–₹650 / week"),
                suggested_price_inr=Decimal("95.00"),
                suggested_unit_cost_inr=Decimal("50.00"),
                suggested_units=12,
                notes=_pick(lang, "ముందస్తు చెల్లింపుతో వృథా తగ్గుతుంది", "एडवांस बुकिंग से खाना खराब नहीं होता", "Pre-paid orders cut wastage near zero"),
            ),
        ]
        profit_plan, monthly_profit = _compute_profit_proposal(
            scenario_name=_pick(lang, "15 టిఫిన్ బాక్సుల అంచనా", "15 टिफिन बॉक्स मुनाफा", "15-Box Daily Tiffin Projection"),
            business_category="food",
            economic_archetype="make_to_order",
            unit_label="meal",
            selling_price=Decimal("100.00"),
            unit_cost=Decimal("52.00"),
            units_per_day=15,
            founder_hours=Decimal("4.00"),
            fixed_daily_overhead=Decimal("60.00"),
            hours_per_unit=Decimal("0.25"),
            business_limit=business_limit_inr,
            lang=lang,
        )
        steps = [
            _pick(
                lang,
                "దగ్గరలోని హాస్టళ్లు, పీజీలు మరియు ఆఫీసులకు ఉచిత లేదా ₹30 నమూనా రుచి బాక్సులు ఇవ్వండి.",
                "पास के हॉस्टल, पीजी और दफ़्तरों में मुफ़्त या ₹30 के सैंपल टेस्टिंग बॉक्स भेजें।",
                "Share free or ₹30 sample tasting boxes with nearby hostels, PGs, and small offices.",
            ),
            _pick(
                lang,
                "ప్రతి రోజు ఉదయం 8 గంటలలోపు ఆ రోజు మెనూను WhatsApp లో పంపి ముందుగా బుకింగ్ తీసుకోండి.",
                "हर सुबह 8 बजे तक आज का मेन्यू WhatsApp पर भेजकर पहले से ऑर्डर कन्फर्म करें।",
                "Broadcast the daily fresh menu on WhatsApp by 8 AM and confirm pre-orders.",
            ),
            _pick(
                lang,
                "6 రోజుల వారపు ప్లాన్ తీసుకునే వారికి ₹30–₹50 తగ్గింపు ఇచ్చి స్థిర కస్టమర్లను సంపాదించండి.",
                "6 दिन के साप्ताहिक प्लान पर ₹30–₹50 की छूट देकर पक्के ग्राहक बनाएं।",
                "Give a ₹30–₹50 weekly subscription discount to lock in repeat buyers.",
            ),
            _pick(
                lang,
                "రాత్రి 8 గంటలలోపే ఆర్డర్లు తీసుకోవడం వల్ల సరుకు వృథా తగ్గి నగదు చేతిలో ఉంటుంది.",
                "रात 8 बजे तक प्री-ऑर्डर लेने से खर्च नियंत्रण में रहता है और बर्बादी घटती है।",
                "Close dinner/next-day pre-orders by 8 PM so ingredients match exact demand.",
            ),
        ]
        pitch = _pick(
            lang,
            "తాజాగా ఇంట్లో వండిన శుభ్రమైన టిఫిన్ & భోజనం! ఉదయం టిఫిన్ ₹40–₹60 | మధ్యాహ్నం/రాత్రి బాక్స్ ₹80–₹120. వారపు సబ్‌స్క్రిప్షన్‌పై ప్రత్యేక తగ్గింపు. మీ మొదటి ట్రయల్ బాక్స్ కోసం ఈ రోజే ఆర్డర్ చేయండి!",
            "ताज़ा, साफ़ और घर जैसा बना टिफिन और खाना! सुबह का नाश्ता ₹40–₹60 | दोपहर/रात बॉक्स ₹80–₹120। साप्ताहिक प्लान पर विशेष छूट। आज ही पहला ट्रायल बॉक्स ऑर्डर करें!",
            "Fresh, hygienic Home-Style Tiffins & Meals! Breakfast ₹40–₹60 | Lunch/Dinner Box ₹80–₹120. Weekly subscription discount available & daily menu on WhatsApp at 8 AM. Reply to book your ₹30/first tasting box today!",
        )
        compliance = [
            _pick(
                lang,
                "అమ్మకాలు మొదలయ్యే ముందు foscos.fssai.gov.in లో FSSAI ప్రాథమిక నమోదు (₹100/సం) తప్పనిసరి.",
                "बिक्री शुरू करने से पहले foscos.fssai.gov.in पर FSSAI बेसिक पंजीकरण (₹100/वर्ष) ज़रूरी है।",
                "Complete mandatory FSSAI Basic Registration (₹100/yr) on foscos.fssai.gov.in before paid sales.",
            ),
            _pick(
                lang,
                "udyamregistration.gov.in లో ఉచిత ఉద్యమ్ నమోదు + అర్హత ఉంటే 2025 PM స్వనిధి (₹15k/₹25k/₹50k + ₹30k రూపే కార్డ్) లేదా ముద్ర శిశు రుణం.",
                "udyamregistration.gov.in पर मुफ़्त उद्यम + पात्र होने पर 2025 पीएम स्वनिधि (₹15k/₹25k/₹50k + ₹30k RuPay कार्ड) या मुद्रा शिशु लोन।",
                "Free Udyam Registration + 2025 PM SVANidhi (₹15k/₹25k/₹50k + ₹30k RuPay card) or Mudra Shishu loan.",
            ),
            _pick(
                lang,
                f"{state} లో వార్షిక అమ్మకాలు ₹20 లక్షల లోపు ఉంటే GST అవసరం లేదు.",
                f"{state} में सालाना बिक्री ₹20 लाख से कम होने पर GST ज़रूरी नहीं है।",
                f"Below ₹20 lakh annual turnover in {state}, GST registration is not required for local sales.",
            ),
        ]
    elif key == "mushroom_farming":
        title = business_title or _pick(
            lang,
            "ఆయిస్టర్ పుట్టగొడుగుల పెంపకం",
            "ऑयस्टर मशरूम की खेती",
            "Oyster Mushroom Farming",
        )
        fee_tiers = [
            CoFounderFeeTier(
                tier_name=_pick(lang, "హోల్‌సేల్ (మార్కెట్ / వ్యాపారులకు)", "थोक भाव (सब्ज़ी विक्रेता)", "Wholesale (Vendors)"),
                price_range_inr=_pick(lang, "₹160–₹200 / కిలో", "₹160–₹200 / किलो", "₹160–₹200 / kg"),
                suggested_price_inr=Decimal("180.00"),
                suggested_unit_cost_inr=Decimal("95.00"),
                suggested_units=5,
                notes=_pick(lang, "పెద్ద మొత్తంలో ఒకేసారి అమ్ముకోవడానికి", "एक साथ ज़्यादा फसल बेचने के लिए", "Fast bulk clearing to mandis/vendors"),
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "రిటైల్ (కుటుంబాలకు నేరుగా)", "रिटेल (परिवारों को सीधा)", "Retail (Direct Home)"),
                price_range_inr=_pick(lang, "₹220–₹260 / కిలో", "₹220–₹260 / किलो", "₹220–₹260 / kg"),
                suggested_price_inr=Decimal("240.00"),
                suggested_unit_cost_inr=Decimal("95.00"),
                suggested_units=4,
                notes=_pick(lang, "250 గ్రా. తాజా ప్యాక్ ₹60కి సులభంగా అమ్ముడవుతుంది", "250 ग्राम पैक ₹60 में आसानी से बिकता है", "250g fresh tray at ₹60 gives best margin"),
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "ప్రారంభ సెటప్ (50–100 బ్యాగులు)", "शुरुआती सेटअप (50–100 बैग)", "Starter Setup (50–100 Bags)"),
                price_range_inr=_pick(lang, "₹10,000–₹18,000 మొత్తం", "₹10,000–₹18,000 कुल", "₹10,000–₹18,000 total"),
                suggested_price_inr=Decimal("220.00"),
                suggested_unit_cost_inr=Decimal("95.00"),
                suggested_units=4,
                notes=_pick(lang, "స్పాన్, పాలీబ్యాగ్, నీడ ర్యాక్ · 25–30 రోజుల పంట", "स्पॉन, बैग और शेड रैक · 25–30 दिन में फसल", "Spawn, polybags, shade rack · 25–30 day cycle"),
            ),
        ]
        profit_plan, monthly_profit = _compute_profit_proposal(
            scenario_name=_pick(lang, "4 కిలోల రోజువారీ పంట అంచనా", "रोज़ 4 किलो मशरूम मुनाफा", "4 kg/day Staggered Harvest"),
            business_category="food",
            economic_archetype="make_to_order",
            unit_label="kg",
            selling_price=Decimal("220.00"),
            unit_cost=Decimal("95.00"),
            units_per_day=4,
            founder_hours=Decimal("2.50"),
            fixed_daily_overhead=Decimal("40.00"),
            hours_per_unit=Decimal("0.50"),
            business_limit=business_limit_inr,
            lang=lang,
        )
        steps = [
            _pick(
                lang,
                "పంట కోతకు 5 రోజుల ముందే స్థానిక కూరగాయల వ్యాపారులతో ధర మాట్లాడి ప్రీ-బుకింగ్ తీసుకోండి.",
                "फसल कटने से 5 दिन पहले स्थानीय सब्ज़ी विक्रेताओं से प्री-बुकिंग तय करें।",
                "Pre-book local vegetable vendors 5 days before harvest day so stock sells fresh.",
            ),
            _pick(
                lang,
                "సమీప గేటెడ్ కమ్యూనిటీ మరియు అపార్ట్‌మెంట్ WhatsApp గ్రూపుల్లో 250 గ్రా. తాజా ప్యాక్ ఫోటోలు పంపండి.",
                "पास की सोसायटी और अपार्टमेंट WhatsApp ग्रुप में 250 ग्राम ताज़ा पैक बेचें।",
                "Sell 250g fresh packs directly inside gated-community WhatsApp groups.",
            ),
            _pick(
                lang,
                "దగ్గరలోని రెస్టారెంట్లు, క్యాటరర్లకు 250 గ్రా. ట్రయల్ ప్యాక్ ఇచ్చి వారాంతపు ఆర్డర్లు తెచ్చుకోండి.",
                "नज़दीकी रेस्टोरेंट और कैटरर्स को 250 ग्राम ट्रायल पैक देकर पक्के ऑर्डर लें।",
                "Drop 250g fresh trial packs at nearby restaurants and caterers for weekly orders.",
            ),
            _pick(
                lang,
                "ప్రతి 10 రోజులకు ఒక బ్యాచ్ వేస్తే నెలంతా నిరంతర ఆదాయం వస్తుంది.",
                "हर 10 दिन में नया बैच लगाने से पूरे महीने लगातार कमाई होती है।",
                "Stagger batches every 10 days for steady harvest income instead of one spike.",
            ),
        ]
        pitch = _pick(
            lang,
            "తాజాగా ఇంట్లో పెంచిన రసాయన రహిత ఆయిస్టర్ పుట్టగొడుగులు! 250 గ్రా. ప్యాక్ ₹60 | 1 కిలో ₹220–₹260. కోసిన రోజే నేరుగా మీ ఇంటికి — వారాంతపు బుకింగ్ కోసం మెసేజ్ చేయండి!",
            "घर पर उगाए ताज़े, रसायन-मुक्त ऑयस्टर मशरूम! 250 ग्राम पैक ₹60 | 1 किलो ₹220–₹260। ताज़ी फसल सीधे आपके घर — इस हफ़्ते की बुकिंग के लिए संदेश भेजें!",
            "Farm-fresh, chemical-free Home-Grown Oyster Mushrooms! 250g fresh pack ₹60 | 1 kg ₹220–₹260. Harvested on delivery morning for maximum freshness. Message now to pre-book this week's batch!",
        )
        compliance = [
            _pick(
                lang,
                "udyamregistration.gov.in లో ఉచిత ఉద్యమ్ నమోదు చేసుకోండి.",
                "udyamregistration.gov.in पर मुफ़्त उद्यम पंजीकरण करें।",
                "Complete free Udyam Registration on udyamregistration.gov.in.",
            ),
            _pick(
                lang,
                "విస్తరణ కోసం ముద్ర శిశు రుణం మరియు జిల్లా పరిశ్రమల కేంద్రం (DIC) / RSETI ఉచిత శిక్షణ సహాయం పొందవచ్చు.",
                "काम बढ़ाने के लिए मुद्रा शिशु लोन और ज़िला उद्योग केंद्र (DIC) / RSETI मुफ़्त प्रशिक्षण उपलब्ध है।",
                "Check Mudra Shishu Loan and district DIC / RSETI training support for expansion.",
            ),
            _pick(
                lang,
                "బ్రాండెడ్ రిటైల్ ప్యాకెట్లు అమ్మితే FSSAI ప్రాథమిక నమోదు (₹100/సం) తీసుకోవడం ఉత్తమం.",
                "ब्रांडेड रिटेल पैक बेचने पर FSSAI बेसिक पंजीकरण (₹100/वर्ष) लेना सुरक्षित है।",
                "Optional FSSAI Basic (₹100/yr) is recommended when selling branded/packaged retail trays.",
            ),
        ]
    else:
        cat = business_category or "custom"
        pack = get_domain_pack(cat)
        title = business_title or pack.localized_offering(lang)
        default_price = quantize_inr(pack.default_economics.get("selling_price_per_unit_inr", "150"))
        default_cost = quantize_inr(pack.default_economics.get("direct_cost_per_unit_inr", "80"))
        default_units = max(1, int(pack.default_economics.get("daily_units", 8)))
        fee_tiers = [
            CoFounderFeeTier(
                tier_name=_pick(lang, "ప్రాథమిక ప్యాక్ / సేవ", "शुरुआती पैक / सेवा", "Starter Offer"),
                price_range_inr=f"₹{int(default_price * Decimal('0.85'))}–₹{int(default_price)}",
                suggested_price_inr=default_price,
                suggested_unit_cost_inr=default_cost,
                suggested_units=default_units,
                notes=_pick(lang, "మొదటి కస్టమర్లను ఆకర్షించే ధర", "पहले ग्राहकों के लिए सही कीमत", "Introductory price for first 10 buyers"),
            ),
            CoFounderFeeTier(
                tier_name=_pick(lang, "రెగ్యులర్ రేటు", "नियमित कीमत", "Standard Rate"),
                price_range_inr=f"₹{int(default_price)}–₹{int(default_price * Decimal('1.25'))}",
                suggested_price_inr=quantize_inr(default_price * Decimal("1.15")),
                suggested_unit_cost_inr=default_cost,
                suggested_units=max(1, default_units - 1),
                notes=_pick(lang, "ఖర్చు పెరిగినా సురక్షిత లాభం", "खर्च बढ़ने पर भी सुरक्षित मुनाफा", "Protects healthy margin against cost spikes"),
            ),
        ]
        profit_plan, monthly_profit = _compute_profit_proposal(
            scenario_name=_pick(lang, "రోజువారీ లాభ అంచనా", "रोज़ाना मुनाफा अनुमान", "Daily Profit Projection"),
            business_category=pack.business_category,
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
            selling_price=default_price,
            unit_cost=default_cost,
            units_per_day=default_units,
            founder_hours=Decimal("4.00"),
            fixed_daily_overhead=Decimal("30.00"),
            hours_per_unit=Decimal("0.40"),
            business_limit=business_limit_inr,
            lang=lang,
        )
        steps = [
            _pick(lang, "పక్కింటి 10 మందితో చిన్న ట్రయల్ ఆఫర్ ప్రారంభించి ఫీడ్‌బ్యాక్ తీసుకోండి.", "पास के 10 लोगों से छोटा ट्रायल ऑफर शुरू कर राय लें।", "Run a small trial offer with 10 nearby households and collect feedback."),
            _pick(lang, "మీ కాలనీ WhatsApp గ్రూపుల్లో కింది రేట్ మెసేజ్ షేర్ చేయండి.", "अपनी कॉलोनी WhatsApp ग्रुप में नीचे दिया गया रेट संदेश भेजें।", "Share the short rate message below in local WhatsApp groups."),
            _pick(lang, "మొదటి కస్టమర్లకు రిఫరల్ తగ్గింపు ఇచ్చి కొత్త ఆర్డర్లు పెంచండి.", "पहले ग्राहकों को रेफ़रल छूट देकर नए ऑर्डर बढ़ाएं।", "Offer a small referral discount to turn happy buyers into repeat promoters."),
            _pick(lang, "ప్రతి రోజు ఖర్చు, అమ్మకం నమోదు చేసి లాభాన్ని సరిచూసుకోండి.", "रोज़ का खर्च और बिक्री लिखकर असली मुनाफा जाँचें।", "Track daily sales and costs in SahayakAI to verify real margin."),
        ]
        pitch = _pick(
            lang,
            f"నమస్కారం! మా వద్ద {title} అందుబాటులో ఉంది. నాణ్యమైన సేవ, సరైన ధర ₹{int(default_price)} నుండి. ఈ వారపు బుకింగ్ కోసం మెసేజ్ చేయండి!",
            f"नमस्ते! हमारे पास {title} उपलब्ध है। भरोसेमंद सेवा, सही दाम ₹{int(default_price)} से शुरू। इस हफ़्ते बुकिंग के लिए संदेश भेजें!",
            f"Hello neighbours! {title} is now open locally starting at ₹{int(default_price)}. Reliable quality & clear pricing. Message today to book your slot!",
        )
        compliance = [
            _pick(lang, "udyamregistration.gov.in లో ఉచిత ఉద్యమ్ నమోదు చేసుకోవచ్చు.", "udyamregistration.gov.in पर मुफ़्त उद्यम पंजीकरण कर सकते हैं।", "Free Udyam Registration is available at udyamregistration.gov.in."),
            _pick(lang, f"{state} లో వార్షిక టర్నోవర్ ₹20 లక్షల లోపు ఉంటే GST అవసరం లేదు.", f"{state} में ₹20 लाख से कम पर GST ज़रूरी नहीं है।", f"Below ₹20 lakh turnover in {state}, GST registration is generally not required."),
        ]

    if override_steps and len(override_steps) >= 3:
        steps = override_steps[:5]
    if override_pitch and override_pitch.strip():
        pitch = override_pitch.strip()

    quick_actions = [
        _pick(lang, "నా ఖచ్చితమైన ధర & లాభం సెట్ చేయండి", "मेरी सही कीमत और मुनाफा तय करें", "Set my exact fee & profit"),
        _pick(lang, "నమోదు / లోన్ PDF ప్యాకెట్ తయారు చేయండి", "पंजीकरण / लोन PDF तैयार करें", "Prepare registration / loan PDF"),
        _pick(lang, "పిన్ కోడ్‌తో దగ్గరి ఆఫీస్ వెతకండి", "पिन कोड से नज़दीकी ऑफिस खोजें", "Find nearest office by PIN code"),
    ]

    return CoFounderPlaybookGuide(
        business_key=key,
        business_title=title,
        fee_tiers=fee_tiers,
        verified_profit_plan=profit_plan,
        estimated_monthly_profit_inr=monthly_profit,
        customer_acquisition_steps=steps,
        marketing_script=pitch,
        compliance_notes=compliance,
        quick_actions=quick_actions,
    )
