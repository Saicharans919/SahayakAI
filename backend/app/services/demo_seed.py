"""Idempotent cross-platform demo seeding for Lakshmi, Anitha, & Ramesh."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import uuid4

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.core.security import create_access_token, hash_phone, hash_secret
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario, Transaction
from app.models.founder import Consent, Founder, FounderContext
from app.models.ops import DailyAction, InventoryStock, Order
from app.models.pilot import CompetitorObservation
from app.models.support import PolicyChunk, SchemeRule, SupportResource
from app.services.domain_registry import get_domain_pack
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.finance.guard import build_bilingual_finance_explanation
from app.services.gateways.factory import get_embedding_adapter
from app.services.policy.loader import load_policy_corpus

DEMO_PASSWORD = "DemoPass123!"
DEMO_PIN = "2468"

PERSONAS: dict[str, dict[str, Any]] = {
    "lakshmi": {
        "key": "lakshmi",
        "phone": "9000000001",
        "display_name": "Lakshmi (Home Food)",
        "preferred_language": "te-IN",
        "business_category": "food",
        "entry_mode": "start_new",
        "offering_name": "Homestyle Tiffin Box",
        "daily_hours": Decimal("4.00"),
        "skills": ["tiffins", "lunch_box"],
        "equipment": ["gas_stove", "mixie", "tiffin_boxes"],
        "total_savings": Decimal("10000.00"),
        "household_reserve": Decimal("6000.00"),
        "business_limit": Decimal("4000.00"),
        "slug": "lakshmi-home-tiffins",
        "storefront_title": "లక్ష్మి ఇంటి టిఫిన్స్",
        "storefront_items": [
            {
                "name_te": "ఉదయం ఇడ్లీ & సాంబార్",
                "name_en": "Morning Idli & Sambar",
                "price_inr": "60.00",
            },
            {
                "name_te": "ఇంటి భోజన టిఫిన్ బాక్స్",
                "name_en": "Homestyle Lunch Box",
                "price_inr": "100.00",
            },
        ],
        "hygiene_note_te": "తాజాగా ఇంట్లో వండినది · FSSAI ప్రాథమిక నమోదు తనిఖీ",
        "inventory": [
            ("Rice", "kg", "1.000", "0.250", "60.00"),
            ("Vegetables", "kg", "0.500", "0.200", "80.00"),
            ("Dal", "kg", "0.400", "0.100", "140.00"),
        ],
        "udhaar_customer": "Raju Garu (Office)",
        "udhaar_amount": Decimal("300.00"),
    },
    "anitha": {
        "key": "anitha",
        "phone": "9000000002",
        "display_name": "Anitha (Home Tailoring)",
        "preferred_language": "kn-IN",
        "business_category": "tailoring",
        "entry_mode": "already_running",
        "offering_name": "Blouse & Kurti Stitching",
        "daily_hours": Decimal("5.00"),
        "skills": ["blouse_stitching", "alterations"],
        "equipment": ["sewing_machine", "overlock", "steam_iron"],
        "total_savings": Decimal("15000.00"),
        "household_reserve": Decimal("9000.00"),
        "business_limit": Decimal("6000.00"),
        "slug": "anitha-boutique-stitch",
        "storefront_title": "ಅನಿತಾ ಹೋಮ್ ಟೈಲರಿಂಗ್ — Rate Card",
        "storefront_items": [
            {
                "name_te": "లైనింగ్ బ్లౌజ్ కుట్టు",
                "name_en": "Lining Blouse Stitching",
                "price_inr": "350.00",
            },
            {
                "name_te": "కుర్తీ & ఆల్టరేషన్",
                "name_en": "Kurti & Alteration",
                "price_inr": "450.00",
            },
        ],
        "hygiene_note_te": "సమయానికి ఖచ్చితమైన ఫిట్టింగ్ · PM Vishwakarma టైలర్",
        "inventory": [
            ("Cotton Lining", "m", "5.000", "1.000", "65.00"),
            ("Thread & Hooks", "pack", "4.000", "0.500", "50.00"),
        ],
        "udhaar_customer": "Kavya Madam",
        "udhaar_amount": Decimal("700.00"),
    },
    "ramesh": {
        "key": "ramesh",
        "phone": "9000000003",
        "display_name": "Ramesh (Kirana / Retail)",
        "preferred_language": "hi-IN",
        "business_category": "retail_vending",
        "entry_mode": "already_running",
        "offering_name": "Daily Essential Pack",
        "daily_hours": Decimal("8.00"),
        "skills": ["kirana_staples", "street_cart"],
        "equipment": ["weigh_scale", "upi_qr", "display_rack"],
        "total_savings": Decimal("25000.00"),
        "household_reserve": Decimal("15000.00"),
        "business_limit": Decimal("10000.00"),
        "slug": "ramesh-kirana-essentials",
        "storefront_title": "रमेश किराना व डेली स्टोर्स",
        "storefront_items": [
            {
                "name_te": "రోజువారీ కిరాణా ప్యాక్",
                "name_en": "Daily Kirana Essentials Pack",
                "price_inr": "120.00",
            },
            {
                "name_te": "పప్పు & నూనె కాంబో",
                "name_en": "Dal & Cooking Oil Combo",
                "price_inr": "240.00",
            },
        ],
        "hygiene_note_te": "సరైన తూకం & తాజా స్టాక్ · UPI & నగదు అందుబాటులో ఉంది",
        "inventory": [
            ("Wholesale Staples Pack", "unit", "10.000", "1.000", "95.00"),
            ("Carry Bags & Tape", "pack", "3.000", "0.200", "40.00"),
        ],
        "udhaar_customer": "Suresh Bhai (Neighbour)",
        "udhaar_amount": Decimal("480.00"),
    },
}

_DEMO_RESOURCES = (
    {
        "category": "csc",
        "name": "Digital Seva Common Service Centre (CSC)",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "Official CSC Locator Portal",
        "address_or_portal": "https://locator.csccloud.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "dic",
        "name": "District Industries Centre (DIC) — MSME Helpdesk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "TS-iPASS / MoMSME Portal",
        "address_or_portal": "https://udyamregistration.gov.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "shg",
        "name": "MEPMA / SERP Urban Women SHG Federation Desk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "Municipal Ward SHG Resource Centre",
        "address_or_portal": "https://tmepma.cgg.gov.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "bank_bc",
        "name": "JanSamarth / Public Sector Bank BC Micro-Credit Desk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "JanSamarth PMMY Helpdesk",
        "address_or_portal": "https://www.jansamarth.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "mentor",
        "name": "WE-Hub / Local Micro-Enterprise Mentor Desk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "WE-Hub Women Entrepreneurship Desk",
        "address_or_portal": "https://wehub.telangana.gov.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
)


async def seed_policy_and_resources_in_session(session: AsyncSession) -> tuple[int, int]:
    """Idempotently upsert all policy_corpus rules (plus PolicyChunk) and support_resources."""
    corpus = load_policy_corpus()
    embedder = get_embedding_adapter()
    rules_count = 0
    for rule in corpus.rules:
        chunk_text = f"{rule.scheme_name}: {rule.clause}. {rule.guardrail}"
        citation_ref = f"{rule.document_id} ({rule.source_url})"
        emb = await embedder.embed(chunk_text)

        existing = (
            await session.execute(select(SchemeRule).where(SchemeRule.rule_code == rule.rule_code))
        ).scalar_one_or_none()
        if existing is None:
            rule_obj = SchemeRule(
                rule_code=rule.rule_code,
                scheme_name=rule.scheme_name,
                authority=rule.authority,
                document_id=rule.document_id,
                clause=rule.clause,
                source_url=str(rule.source_url),
                source_sha256=rule.source_sha256,
                jurisdiction=rule.jurisdiction,
                effective_from=rule.effective_from,
                effective_to=rule.effective_to,
                retrieved_at=rule.retrieved_at,
                reviewed_at=rule.reviewed_at,
                reviewer=rule.reviewer,
                status=rule.status,
                required_facts=rule.required_facts,
                conditions_json={
                    **rule.conditions,
                    "applicable_categories": rule.applicable_categories,
                },
                guardrail_text=rule.guardrail,
                fallback_rule_codes=rule.fallback_rule_codes,
            )
            session.add(rule_obj)
            await session.flush()
        else:
            rule_obj = existing
            rule_obj.scheme_name = rule.scheme_name
            rule_obj.authority = rule.authority
            rule_obj.document_id = rule.document_id
            rule_obj.clause = rule.clause
            rule_obj.source_url = str(rule.source_url)
            rule_obj.source_sha256 = rule.source_sha256
            rule_obj.jurisdiction = rule.jurisdiction
            rule_obj.effective_from = rule.effective_from
            rule_obj.effective_to = rule.effective_to
            rule_obj.retrieved_at = rule.retrieved_at
            rule_obj.reviewed_at = rule.reviewed_at
            rule_obj.reviewer = rule.reviewer
            rule_obj.status = rule.status
            rule_obj.required_facts = rule.required_facts
            rule_obj.conditions_json = {
                **rule.conditions,
                "applicable_categories": rule.applicable_categories,
            }
            rule_obj.guardrail_text = rule.guardrail
            rule_obj.fallback_rule_codes = rule.fallback_rule_codes

        existing_chunk = (
            await session.execute(
                select(PolicyChunk).where(
                    PolicyChunk.rule_id == rule_obj.id,
                    PolicyChunk.chunk_index == 0,
                )
            )
        ).scalar_one_or_none()
        if existing_chunk is None:
            session.add(
                PolicyChunk(
                    rule_id=rule_obj.id,
                    chunk_index=0,
                    content_en=chunk_text,
                    content_te=None,
                    citation_ref=citation_ref,
                    embedding=emb.vector,
                )
            )
        else:
            existing_chunk.content_en = chunk_text
            existing_chunk.citation_ref = citation_ref
            existing_chunk.embedding = emb.vector
        rules_count += 1

    now = datetime.now(UTC)
    resources_count = 0
    for item in _DEMO_RESOURCES:
        existing_res = (
            await session.execute(
                select(SupportResource).where(
                    SupportResource.category == item["category"],
                    SupportResource.name == item["name"],
                )
            )
        ).scalar_one_or_none()
        if existing_res is None:
            session.add(
                SupportResource(
                    category=item["category"],
                    name=item["name"],
                    district=item["district"],
                    state=item["state"],
                    contact_channel=item["contact_channel"],
                    address_or_portal=item["address_or_portal"],
                    verified_at=now,
                    verified_by=item["verified_by"],
                    is_active=True,
                )
            )
            resources_count += 1
    return rules_count, resources_count


async def seed_or_reset_persona_in_session(
    session: AsyncSession,
    persona_key: str,
    *,
    reset: bool = True,
) -> dict[str, Any]:
    """Idempotently seed or reset one demo persona with full RLS-isolated business data."""
    cfg = PERSONAS[persona_key]
    phone_digest = hash_phone(cfg["phone"])
    pack = get_domain_pack(cfg["business_category"])

    existing = (
        await session.execute(select(Founder).where(Founder.phone_hash == phone_digest))
    ).scalar_one_or_none()

    if existing is not None and not reset:
        return {
            "persona": persona_key,
            "founder_id": existing.id,
            "display_name": existing.display_name,
            "phone": cfg["phone"],
            "business_category": cfg["business_category"],
            "economic_archetype": pack.economic_archetype,
            "entry_mode": cfg["entry_mode"],
            "preferred_language": existing.preferred_language,
            "access_token": create_access_token(existing.id),
            "created": False,
        }

    if existing is not None:
        await session.execute(delete(Founder).where(Founder.id == existing.id))
        await session.flush()

    founder_id = uuid4()
    founder = Founder(
        id=founder_id,
        phone_hash=phone_digest,
        display_name=cfg["display_name"],
        preferred_language=cfg["preferred_language"],
        password_hash=hash_secret(DEMO_PASSWORD),
        pin_hash=hash_secret(DEMO_PIN),
        storefront_slug=cfg["slug"],
    )
    session.add(founder)
    await session.flush()

    # Granular consents
    now = datetime.now(UTC)
    for purpose in (
        "voice_transcription",
        "business_analytics",
        "referral_sharing",
        "document_processing",
    ):
        session.add(
            Consent(
                founder_id=founder_id,
                purpose=purpose,
                policy_version="2025-11-13",
                status="granted",
                granted_at=now,
            )
        )

    # Confirmed Business Profile + Capital Firewall + Storefront
    session.add(
        FounderContext(
            founder_id=founder_id,
            fact_key="business_profile",
            fact_value={
                "business_category": cfg["business_category"],
                "economic_archetype": pack.economic_archetype,
                "unit_label": pack.unit_label,
                "offering_name": cfg["offering_name"],
                "entry_mode": cfg["entry_mode"],
                "daily_hours": str(cfg["daily_hours"]),
                "skills": cfg["skills"],
                "equipment": cfg["equipment"],
            },
            status="confirmed",
            provenance="demo_seed",
            business_category=cfg["business_category"],
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
            offering_name=cfg["offering_name"],
            entry_mode=cfg["entry_mode"],
        )
    )
    session.add(
        FounderContext(
            founder_id=founder_id,
            fact_key="capital_firewall",
            fact_value={
                "total_savings_inr": str(cfg["total_savings"]),
                "household_reserve_inr": str(cfg["household_reserve"]),
                "business_limit_inr": str(cfg["business_limit"]),
            },
            status="confirmed",
            provenance="demo_seed",
            business_category=cfg["business_category"],
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
            offering_name=cfg["offering_name"],
            entry_mode=cfg["entry_mode"],
        )
    )
    session.add(
        FounderContext(
            founder_id=founder_id,
            fact_key="public_storefront_menu",
            fact_value={
                "kitchen_title_te": cfg["storefront_title"],
                "business_category": cfg["business_category"],
                "offer_card_type": pack.offer_card_type,
                "unit_label": pack.unit_label,
                "items": cfg["storefront_items"],
                "preorder_cutoff_te": "రాత్రి 8 గంటల లోపు ఆర్డర్ చేయండి",
                "hygiene_note_te": cfg["hygiene_note_te"],
            },
            status="confirmed",
            provenance="demo_seed",
            business_category=cfg["business_category"],
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
            offering_name=cfg["offering_name"],
            entry_mode=cfg["entry_mode"],
        )
    )

    if cfg["entry_mode"] == "already_running":
        session.add(
            FounderContext(
                founder_id=founder_id,
                fact_key="pre_activity_compliance_checked",
                fact_value={
                    "acknowledged": True,
                    "business_category": cfg["business_category"],
                    "primary_rule_tier": pack.compliance_rule_ids[0],
                    "gst_tier": "Below threshold (triage)",
                    "checked_at": now.isoformat(),
                },
                status="confirmed",
                provenance="demo_seed",
                business_category=cfg["business_category"],
                economic_archetype=pack.economic_archetype,
                unit_label=pack.unit_label,
                offering_name=cfg["offering_name"],
                entry_mode=cfg["entry_mode"],
            )
        )

    # Financial Scenario baseline
    econ = pack.default_economics
    fin_out = calculate_financial_scenario(
        FinanceScenarioInput(
            selling_price_per_meal_inr=econ.selling_price_per_unit_inr,
            ingredient_cost_per_meal_inr=econ.direct_cost_per_unit_inr,
            daily_meals=econ.daily_units,
            founder_hours_per_day=econ.founder_hours_per_day,
            fixed_daily_overhead_inr=econ.fixed_daily_overhead_inr,
            wastage_percent=econ.wastage_percent,
            business_limit_inr=cfg["business_limit"],
            economic_archetype=pack.economic_archetype,
            business_category=cfg["business_category"],
            unit_label=pack.unit_label,
        )
    )
    build_bilingual_finance_explanation(fin_out)
    session.add(
        FinancialScenario(
            founder_id=founder_id,
            scenario_name=f"{cfg['offering_name']} Baseline",
            scenario_type="what_if",
            business_category=cfg["business_category"],
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
            offering_name=cfg["offering_name"],
            entry_mode=cfg["entry_mode"],
            inputs_json={
                "selling_price_per_meal_inr": str(econ.selling_price_per_unit_inr),
                "ingredient_cost_per_meal_inr": str(econ.direct_cost_per_unit_inr),
                "daily_meals": econ.daily_units,
                "founder_hours_per_day": str(econ.founder_hours_per_day),
            },
            outputs_json={
                **{k: str(v) for k, v in fin_out.to_decimal_map().items()},
                "fulfilled_meals": fin_out.fulfilled_meals,
                "fulfilled_units": fin_out.fulfilled_units,
                "break_even_meals": fin_out.break_even_meals,
                "zero_hour_guard_triggered": fin_out.zero_hour_guard_triggered,
                "high_debt_risk": fin_out.high_debt_risk,
                "cancellation_mode": fin_out.cancellation_mode,
            },
            engine_version="2.0.0-decimal",
        )
    )

    # Inventory, Order, Append-Only Udhaar entry, Daily Actions, Competitor & Pilot
    for name, unit, on_hand, per_unit, unit_cost in cfg["inventory"]:
        session.add(
            InventoryStock(
                founder_id=founder_id,
                ingredient_name=name,
                unit=unit,
                stock_on_hand=Decimal(on_hand),
                per_meal_qty=Decimal(per_unit),
                unit_cost=Decimal(unit_cost),
            )
        )

    order = Order(
        founder_id=founder_id,
        customer_label=cfg["udhaar_customer"],
        items_json=[
            {
                "item": cfg["offering_name"],
                "qty": 3,
                "unit_price_inr": str(econ.selling_price_per_unit_inr),
            }
        ],
        total_amount=cfg["udhaar_amount"],
        advance_paid=Decimal("0.00"),
        business_category=cfg["business_category"],
        unit_label=pack.unit_label,
        amount_paid=Decimal("0.00"),
        udhaar_due=cfg["udhaar_amount"],
        udhaar_due_date=date.today() + timedelta(days=3),
        status="confirmed",
        scheduled_for=date.today(),
    )
    session.add(order)
    await session.flush()

    session.add(
        Transaction(
            founder_id=founder_id,
            operation_id=f"op_seed_udhaar_{persona_key}_{uuid4().hex[:6]}",
            txn_type="udhaar_sale",
            amount=cfg["udhaar_amount"],
            currency="INR",
            committed_status="committed",
            order_id=order.id,
            is_udhaar=True,
            counterparty_label=cfg["udhaar_customer"],
            note=f"Seeded credit (Udhaar) due from {cfg['udhaar_customer']}",
        )
    )

    session.add(
        CompetitorObservation(
            founder_id=founder_id,
            competitor_label=f"Local {cfg['business_category'].title()} Peer",
            item_name=cfg["offering_name"],
            observed_price=econ.selling_price_per_unit_inr,
            service_radius_km=Decimal("2.00"),
            reachable_customers=50,
            daily_capacity_bound=15,
        )
    )

    tomorrow = date.today() + timedelta(days=1)
    for rank, (te_t, en_t) in enumerate(
        [
            (
                f"రేపటి {pack.localized_unit('te')} ఆర్డర్లను నిర్ధారించండి.",
                f"Confirm tomorrow's {pack.unit_label} orders.",
            ),
            ("స్టాక్ చూసి అవసరమైన సరుకులు మాత్రమే కొనండి.", "Check stock on hand before buying inputs."),
            ("ఉధార్ & అమ్మకాలను సాయంత్రం నమోదు చేయండి.", "Log day-end sales and Udhaar dues."),
        ],
        start=1,
    ):
        session.add(
            DailyAction(
                founder_id=founder_id,
                action_date=tomorrow,
                rank=rank,
                title_te=te_t,
                title_en=en_t,
                trigger_event="demo_seed",
                status="pending",
            )
        )

    session.add(
        AuditEvent(
            founder_id=founder_id,
            event_type="demo_persona_seeded",
            entity_type="founders",
            entity_id=str(founder_id),
            payload_json={"persona": persona_key, "business_category": cfg["business_category"]},
        )
    )

    return {
        "persona": persona_key,
        "founder_id": founder_id,
        "display_name": cfg["display_name"],
        "phone": cfg["phone"],
        "business_category": cfg["business_category"],
        "economic_archetype": pack.economic_archetype,
        "entry_mode": cfg["entry_mode"],
        "preferred_language": cfg["preferred_language"],
        "access_token": create_access_token(founder_id),
        "created": True,
    }


async def run_demo_seed(*, persona: str = "all", reset: bool = False) -> dict[str, Any]:
    """Run idempotent demo seed using DATABASE_ADMIN_URL (bypasses RLS for multi-persona setup)."""
    settings = get_settings()
    engine = create_async_engine(settings.database_admin_url, echo=False)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    keys = list(PERSONAS.keys()) if persona == "all" else [persona]
    seeded_personas: list[dict[str, Any]] = []
    async with factory() as session:
        async with session.begin():
            rules_cnt, res_cnt = await seed_policy_and_resources_in_session(session)
            for key in keys:
                seeded_personas.append(
                    await seed_or_reset_persona_in_session(session, key, reset=reset)
                )
    await engine.dispose()
    return {
        "rules_upserted": rules_cnt,
        "resources_inserted": res_cnt,
        "personas": seeded_personas,
    }
