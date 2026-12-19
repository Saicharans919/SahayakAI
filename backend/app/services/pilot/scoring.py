"""Deterministic F02 logic: bottom-up demand range, domain-bounded options, and A03/A04 scoring.

Zero fabricated external market statistics; pure Python Decimal math only.
"""

from collections.abc import Sequence
from decimal import Decimal
from statistics import median
from typing import Any
from uuid import UUID

from app.models.pilot import CompetitorObservation, PilotEvidence
from app.prompts.loader import render_prompt
from app.schemas.domain import (
    BottomUpDemandRangeResponse,
    HomeFoodOptionItem,
    PilotEvidenceScoreResponse,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import ZERO, quantize_inr

_FAMILY_TAGS = frozenset({"family", "friend"})

_CARD_TYPE_LABELS_TE: dict[str, str] = {
    "menu": "ట్రయల్ మెనూ",
    "rate_card": "రేట్ కార్డ్",
    "catalogue": "కేటలాగ్ కార్డ్",
    "batch_card": "బ్యాచ్ కార్డ్",
}


def _resolve_card_type_label_hi(card_type: str) -> str:
    return {
        "menu": "ट्रायल मेनू",
        "rate_card": "रेट कार्ड",
        "catalogue": "कैटलॉग कार्ड",
        "batch_card": "बैच कार्ड",
    }.get(card_type, "ट्रायल कार्ड")


def compute_bottom_up_demand_range(
    observations: Sequence[CompetitorObservation],
    *,
    unit_label: str = "meal",
) -> BottomUpDemandRangeResponse:
    """Compute realistic weekly demand range strictly from founder-observed rivals."""
    if not observations:
        return BottomUpDemandRangeResponse(
            observation_count=0,
            min_observed_price_inr=None,
            median_observed_price_inr=None,
            max_observed_price_inr=None,
            conservative_weekly_orders=0,
            realistic_weekly_orders=0,
            daily_capacity_cap=0,
            note_en=(
                "No competitor observations logged yet. Record at least 1 local price and "
                "daily capacity bound to compute a bottom-up range (zero fabricated stats)."
            ),
            note_te=(
                "ఇంకా స్థానిక పోటీదారుల ధరలు నమోదు కాలేదు. కనీసం ఒక స్థానిక ధర మరియు "
                "రోజువారీ సామర్థ్యాన్ని నమోదు చేయండి."
            ),
            note_hi=(
                "अभी तक आस-पास की दुकानों के दाम दर्ज नहीं हुए हैं। अनुमान निकालने के लिए "
                "कम से कम 1 स्थानीय दाम और रोज़ाना क्षमता दर्ज करें।"
            ),
        )

    prices = sorted(quantize_inr(obs.observed_price) for obs in observations)
    min_price = prices[0]
    max_price = prices[-1]
    med_price = quantize_inr(Decimal(str(median(prices))))

    daily_cap = min(obs.daily_capacity_bound for obs in observations)
    avg_reachable = sum(obs.reachable_customers for obs in observations) // len(observations)

    conservative_daily = max(1, min(daily_cap // 2 or 1, max(1, avg_reachable // 10)))
    realistic_daily = max(
        conservative_daily,
        min(max(1, (daily_cap * 85) // 100), max(1, avg_reachable // 4)),
    )

    return BottomUpDemandRangeResponse(
        observation_count=len(observations),
        min_observed_price_inr=min_price,
        median_observed_price_inr=med_price,
        max_observed_price_inr=max_price,
        conservative_weekly_orders=conservative_daily * 6,
        realistic_weekly_orders=realistic_daily * 6,
        daily_capacity_cap=daily_cap,
        note_en=(
            f"Computed strictly from your {len(observations)} local observations "
            f"(₹{min_price}–₹{max_price}, cap {daily_cap} {unit_label}s/day)."
        ),
        note_te=(
            f"మీరు గమనించిన {len(observations)} స్థానిక వివరాల ఆధారంగా లెక్కించబడింది "
            f"(₹{min_price}–₹{max_price}, రోజుకు గరిష్టం {daily_cap} యూనిట్లు)."
        ),
        note_hi=(
            f"आपके दर्ज किए {len(observations)} स्थानीय दामों के आधार पर निकाला गया "
            f"(₹{min_price}–₹{max_price}, रोज़ाना अधिकतम {daily_cap} यूनिट)।"
        ),
    )


def generate_domain_options(
    *,
    business_category: str = "food",
    daily_hours_available: Decimal,
    business_limit_inr: Decimal,
    median_observed_price_inr: Decimal | None = None,
) -> list[HomeFoodOptionItem]:
    """Generate 3 domain-specific options strictly bounded by daily hours & business limit."""
    pack = get_domain_pack(business_category)
    limit = quantize_inr(business_limit_inr)
    hours = quantize_inr(daily_hours_available)
    base_price = (
        quantize_inr(median_observed_price_inr)
        if median_observed_price_inr is not None
        else pack.default_economics.selling_price_per_unit_inr
    )

    results: list[HomeFoodOptionItem] = []
    for tpl in pack.starter_options:
        opt_hours = quantize_inr(min(tpl.preferred_hours, hours))
        startup = quantize_inr(min(tpl.preferred_startup_inr, limit))
        max_units = max(1, int(opt_hours * Decimal(tpl.units_per_hour)))
        suggested = quantize_inr(max(tpl.min_price_inr, base_price * tpl.price_multiplier))
        results.append(
            HomeFoodOptionItem(
                option_code=tpl.option_code,
                title_en=tpl.title_en,
                title_te=tpl.title_te,
                title_hi=tpl.title_hi or tpl.title_en,
                estimated_startup_inr=startup,
                daily_hours_required=opt_hours,
                max_daily_meals=max_units,
                suggested_price_inr=suggested,
                compliance_note_en=tpl.compliance_note_en,
                compliance_note_te=tpl.compliance_note_te,
                compliance_note_hi=tpl.compliance_note_hi or tpl.compliance_note_en,
            )
        )
    return results


def build_seven_day_pilot_kit(
    *,
    option_title: str,
    duration_days: int,
    spend_cap_inr: Decimal,
    item_price_inr: Decimal,
    menu_items_te: list[str],
    business_category: str = "food",
) -> tuple[dict[str, Any], dict[str, Any], str, dict[str, Any]]:
    """Build deterministic domain-aware Offer/Rate card, outreach, survey, & stop rule."""
    pack = get_domain_pack(business_category)
    cap = quantize_inr(spend_cap_inr)
    price = quantize_inr(item_price_inr)
    joined_items = ", ".join(menu_items_te)
    unit_label = pack.unit_label
    unit_label_te = pack.localized_unit("te")
    unit_label_hi = pack.localized_unit("hi")
    domain_name_te = pack.localized_name("te")
    domain_name_hi = pack.localized_name("hi")
    card_type_label = _CARD_TYPE_LABELS_TE.get(pack.offer_card_type, "ట్రయల్ కార్డ్")
    card_type_label_hi = _resolve_card_type_label_hi(pack.offer_card_type)

    stop_rule = {
        "max_test_spend_inr": str(cap),
        "duration_days": duration_days,
        "min_non_family_paid_orders": 5,
        "rule_en": (
            f"Stop or adjust offer if fewer than 5 non-family paid {unit_label} orders arrive "
            f"within {duration_days} days or spend reaches ₹{cap}."
        ),
        "rule_te": (
            f"{duration_days} రోజుల్లో కుటుంబం కాని వారి నుండి కనీసం 5 చెల్లించిన ఆర్డర్లు రాకపోతే "
            f"లేదా ఖర్చు ₹{cap} చేరితే ఆఫర్‌ను మార్చండి."
        ),
        "rule_hi": (
            f"{duration_days} दिनों में परिवार के बाहर से कम से कम 5 पैसे वाले ऑर्डर न आएँ "
            f"या खर्च ₹{cap} तक पहुँचे, तो ऑफ़र रोकें या बदलें।"
        ),
    }

    _, card_title_te = render_prompt(
        "pilot_kit", "card_title_te", option_title=option_title, card_type_label=card_type_label
    )
    _, card_title_hi = render_prompt(
        "pilot_kit", "card_title_hi", option_title=option_title, card_type_label=card_type_label_hi
    )
    _, preorder_cutoff_te = render_prompt("pilot_kit", "preorder_cutoff_te")
    _, preorder_cutoff_hi = render_prompt("pilot_kit", "preorder_cutoff_hi")
    _, badge_te = render_prompt(
        "pilot_kit",
        "hygiene_badge_food_te" if pack.requires_fssai else "hygiene_badge_nonfood_te",
    )
    _, badge_hi = render_prompt(
        "pilot_kit",
        "hygiene_badge_food_hi" if pack.requires_fssai else "hygiene_badge_nonfood_hi",
    )
    _, whatsapp_te = render_prompt(
        "pilot_kit",
        "whatsapp_share_te",
        domain_name_te=domain_name_te,
        joined_items=joined_items,
        option_title=option_title,
        price=price,
        unit_label_te=unit_label_te,
    )
    _, whatsapp_hi = render_prompt(
        "pilot_kit",
        "whatsapp_share_hi",
        domain_name_hi=domain_name_hi,
        joined_items=joined_items,
        option_title=option_title,
        price=price,
        unit_label_hi=unit_label_hi,
    )
    _, outreach_script_te = render_prompt(
        "pilot_kit",
        "outreach_script_te",
        domain_name_te=domain_name_te,
        joined_items=joined_items,
        unit_label_te=unit_label_te,
        price=price,
    )
    _, outreach_script_hi = render_prompt(
        "pilot_kit",
        "outreach_script_hi",
        domain_name_hi=domain_name_hi,
        joined_items=joined_items,
        unit_label_hi=unit_label_hi,
        price=price,
    )

    menu_card = {
        "offer_card_type": pack.offer_card_type,
        "business_category": pack.business_category,
        "unit_label": unit_label,
        "title_te": card_title_te,
        "title_hi": card_title_hi,
        "items_te": menu_items_te,
        "price_inr": str(price),
        "preorder_cutoff_te": preorder_cutoff_te,
        "preorder_cutoff_hi": preorder_cutoff_hi,
        "hygiene_badge_te": badge_te,
        "hygiene_badge_hi": badge_hi,
        "whatsapp_share_text_te": whatsapp_te,
        "whatsapp_share_text_hi": whatsapp_hi,
        "outreach_script_hi": outreach_script_hi,
    }

    survey = {
        "questions": [
            {
                "id": "q1_price",
                "te": render_prompt(
                    "pilot_kit", "survey_q1_te", unit_label_te=unit_label_te, price=price
                )[1],
                "hi": render_prompt(
                    "pilot_kit", "survey_q1_hi", unit_label_hi=unit_label_hi, price=price
                )[1],
                "en": render_prompt(
                    "pilot_kit", "survey_q1_en", unit_label=unit_label, price=price
                )[1],
            },
            {
                "id": "q2_timing",
                "te": render_prompt("pilot_kit", "survey_q2_te")[1],
                "hi": render_prompt("pilot_kit", "survey_q2_hi")[1],
                "en": render_prompt("pilot_kit", "survey_q2_en")[1],
            },
            {
                "id": "q3_paid_trial",
                "te": render_prompt("pilot_kit", "survey_q3_te", unit_label_te=unit_label_te)[1],
                "hi": render_prompt("pilot_kit", "survey_q3_hi", unit_label_hi=unit_label_hi)[1],
                "en": render_prompt("pilot_kit", "survey_q3_en", unit_label=unit_label)[1],
            },
        ]
    }
    return stop_rule, menu_card, outreach_script_te, survey


def score_pilot_evidence(
    pilot_id: UUID,
    rows: Sequence[PilotEvidence],
) -> PilotEvidenceScoreResponse:
    """Provenance-tracked Evidence-to-Action scorer enforcing A03 & A04 deterministically."""
    unique_by_uid: dict[str, PilotEvidence] = {}
    for row in rows:
        if row.response_uid not in unique_by_uid:
            unique_by_uid[row.response_uid] = row

    unique_rows = list(unique_by_uid.values())
    total_unique = len(unique_rows)

    casual_or_unpaid = 0
    family_or_friend = 0
    refunded_or_cancelled = 0
    fulfilled_paid = 0
    non_family_fulfilled_paid = 0
    validated_revenue = ZERO

    for row in unique_rows:
        is_family = (row.relationship_tag or "").lower() in _FAMILY_TAGS
        if is_family:
            family_or_friend += 1

        if row.refund_status == "refunded" or row.fulfilment_status == "cancelled":
            refunded_or_cancelled += 1
            continue

        received = quantize_inr(row.amount_received)
        is_fulfilled_paid = (
            row.payment_status == "paid"
            and row.fulfilment_status == "fulfilled"
            and received > ZERO
        )
        if is_fulfilled_paid:
            fulfilled_paid += 1
            validated_revenue = quantize_inr(validated_revenue + received)
            if not is_family:
                non_family_fulfilled_paid += 1
        else:
            casual_or_unpaid += 1

    family_bias_warning = family_or_friend > 0 and (
        non_family_fulfilled_paid == 0 or family_or_friend >= non_family_fulfilled_paid
    )

    if non_family_fulfilled_paid >= 5:
        tier = "validated"
        recommendation = "proceed_within_limit"
        summary_en = (
            f"Strong signal: {non_family_fulfilled_paid} non-family fulfilled paid orders "
            f"(₹{validated_revenue} validated). Safe to continue within your business limit."
        )
        summary_te = (
            f"మంచి డిమాండ్ ఉంది: కుటుంబం కాని వారి నుండి {non_family_fulfilled_paid} చెల్లించిన "
            f"ఆర్డర్లు (₹{validated_revenue}) పూర్తయ్యాయి. మీ వ్యాపార పరిమితిలో ముందుకు వెళ్లవచ్చు."
        )
        summary_hi = (
            f"मज़बूत मांग है: परिवार के बाहर से {non_family_fulfilled_paid} भुगतान किए गए ऑर्डर "
            f"(₹{validated_revenue}) पूरे हुए। आप अपनी व्यापार सीमा के भीतर आगे बढ़ सकते हैं।"
        )
    elif non_family_fulfilled_paid >= 1 or fulfilled_paid >= 3:
        tier = "emerging"
        recommendation = "run_small_test"
        summary_en = (
            f"Early signal: {fulfilled_paid} fulfilled paid orders "
            f"({non_family_fulfilled_paid} non-family). Keep batches small until 5 non-family "
            "paid orders confirm demand."
        )
        summary_te = (
            f"ప్రారంభ డిమాండ్ కనిపిస్తోంది: {fulfilled_paid} చెల్లించిన ఆర్డర్లు "
            f"({non_family_fulfilled_paid} బయటి కస్టమర్లు). 5 బయటి ఆర్డర్లు వచ్చే వరకు చిన్న బ్యాచ్‌లే చేయండి."
        )
        summary_hi = (
            f"शुरुआती संकेत हैं: {fulfilled_paid} भुगतान किए गए ऑर्डर "
            f"({non_family_fulfilled_paid} बाहरी ग्राहक)। 5 बाहरी ऑर्डर पूरे होने तक छोटे बैच ही रखें।"
        )
    else:
        tier = "weak"
        recommendation = "do_not_spend_more"
        summary_en = (
            f"Weak demand signal: {casual_or_unpaid} unpaid/casual replies and "
            f"{fulfilled_paid} fulfilled paid orders (excluding {refunded_or_cancelled} "
            "refunded/cancelled). Do not spend extra capital until real paid orders arrive."
        )
        summary_te = (
            f"డిమాండ్ ఇంకా బలహీనంగా ఉంది: {casual_or_unpaid} సాధారణ సమాధానాలు ఉన్నాయి కానీ "
            f"చెల్లించిన ఆర్డర్లు {fulfilled_paid} మాత్రమే. నిజమైన డబ్బు చెల్లించిన ఆర్డర్లు వచ్చే వరకు "
            "అదనపు ఖర్చు పెట్టకండి."
        )
        summary_hi = (
            f"अभी मांग कमज़ोर है: {casual_or_unpaid} बिना भुगतान वाले जवाब और केवल "
            f"{fulfilled_paid} पूरे हुए पेड ऑर्डर हैं। असली पेड ऑर्डर आने तक अतिरिक्त पैसा न लगाएं।"
        )

    return PilotEvidenceScoreResponse(
        pilot_id=pilot_id,
        total_unique_responses=total_unique,
        casual_or_unpaid_replies=casual_or_unpaid,
        family_or_friend_replies=family_or_friend,
        refunded_or_cancelled_excluded=refunded_or_cancelled,
        fulfilled_paid_orders=fulfilled_paid,
        non_family_fulfilled_paid_orders=non_family_fulfilled_paid,
        validated_revenue_inr=validated_revenue,
        evidence_tier=tier,  # type: ignore[arg-type]
        spend_recommendation=recommendation,  # type: ignore[arg-type]
        family_bias_warning=family_bias_warning,
        summary_te=summary_te,
        summary_en=summary_en,
        summary_hi=summary_hi,
    )
