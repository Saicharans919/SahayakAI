"""Flow F02: Domain-aware compliance (A05/A09/A21), competitors, 7-day pilot & evidence."""

from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select

from app.api.v1.context import _upsert_context_fact_in_tx, get_active_business_profile_in_tx
from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_domain_enabled
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
from app.models.founder import FounderContext
from app.models.pilot import CompetitorObservation, PilotEvidence, PilotExperiment
from app.schemas.domain import (
    BottomUpDemandRangeResponse,
    CompetitorObservationRequest,
    CompetitorObservationResponse,
    ComplianceCheckRequest,
    ComplianceCheckResponse,
    OpportunityOptionsRequest,
    OpportunityOptionsResponse,
    PilotEvidenceRecordResponse,
    PilotEvidenceRequest,
    PilotEvidenceScoreResponse,
    PilotExperimentCreateRequest,
    PilotExperimentResponse,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import quantize_inr
from app.services.pilot.scoring import (
    build_seven_day_pilot_kit,
    compute_bottom_up_demand_range,
    generate_domain_options,
    score_pilot_evidence,
)
from app.services.policy.evaluator import PolicyEvaluationResult, evaluate_policy_rule
from app.services.policy.loader import load_policy_corpus

router = APIRouter(prefix="/pilot", tags=["pilot"])


@router.post(
    "/compliance-check",
    response_model=ComplianceCheckResponse,
    summary="Domain-routed pre-activity compliance check (FSSAI for food only — A05/A09/A21)",
)
async def run_pre_activity_compliance_check(
    payload: ComplianceCheckRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ComplianceCheckResponse:
    async with founder_rls_transaction(founder_id) as session:
        stored_cat, arch, unit, offering, entry = await get_active_business_profile_in_tx(
            session, founder_id
        )
        category = payload.business_category or stored_cat
        require_domain_enabled(category)
        pack = get_domain_pack(category)

        corpus = load_policy_corpus()
        rule_map = {r.rule_code: r for r in corpus.rules}
        eval_as_of = max(date.today(), date(2026, 4, 1))

        facts: dict[str, object] = {"business_category": pack.business_category}
        if payload.annual_turnover_inr is not None:
            facts["annual_turnover_inr"] = str(quantize_inr(payload.annual_turnover_inr))
        if payload.kind_of_business is not None:
            facts["kind_of_business"] = payload.kind_of_business
        if payload.daily_meal_capacity is not None:
            facts["daily_meal_capacity"] = payload.daily_meal_capacity
        if payload.sales_channel is not None:
            facts["sales_channel"] = payload.sales_channel
        if payload.uses_delivery_aggregator is not None:
            facts["uses_delivery_aggregator"] = payload.uses_delivery_aggregator
        elif payload.sales_channel is not None:
            facts["uses_delivery_aggregator"] = payload.sales_channel in (
                "delivery_aggregator",
                "mixed",
            )
        if payload.interstate_supply is not None:
            facts["interstate_supply"] = payload.interstate_supply
        if payload.trade_category is not None:
            facts["trade_category"] = payload.trade_category
        if payload.applicant_age_years is not None:
            facts["applicant_age_years"] = payload.applicant_age_years
        if payload.is_urban_street_vendor is not None:
            facts["is_urban_street_vendor"] = payload.is_urban_street_vendor
        if payload.has_vending_certificate_or_lor is not None:
            facts["has_vending_certificate_or_lor"] = payload.has_vending_certificate_or_lor
        if payload.has_physical_commercial_shop is not None:
            facts["has_physical_commercial_shop"] = payload.has_physical_commercial_shop
        if payload.employee_count is not None:
            facts["employee_count"] = payload.employee_count
        if payload.plant_machinery_investment_inr is not None:
            facts["plant_machinery_investment_inr"] = str(
                quantize_inr(payload.plant_machinery_investment_inr)
            )

        domain_evals: list[PolicyEvaluationResult] = []
        fssai_eval: PolicyEvaluationResult | None = None
        gst_eval: PolicyEvaluationResult | None = None

        for code in pack.compliance_rule_ids:
            rule = rule_map.get(code)
            if rule is None:
                continue
            # Evaluate primary triage rules (skip credit/paused schemes unless facts passed)
            if code in ("PMMY_MUDRA", "PMEGP_KVIC_STATUS"):
                continue
            ev = evaluate_policy_rule(
                rule, facts, as_of=eval_as_of, business_category=pack.business_category
            )
            domain_evals.append(ev)
            if code == "FSSAI_REG_2026":
                fssai_eval = ev
            elif code == "GST_TRIAGE_CGST":
                gst_eval = ev

        if gst_eval is None and "GST_TRIAGE_CGST" in rule_map:
            gst_eval = evaluate_policy_rule(
                rule_map["GST_TRIAGE_CGST"],
                facts,
                as_of=eval_as_of,
                business_category=pack.business_category,
            )
        assert gst_eval is not None

        if pack.requires_fssai:
            has_missing = any(
                ev.outcome == "missing_facts"
                for ev in ([fssai_eval, gst_eval] if fssai_eval else [gst_eval])
            )
        else:
            # Non-food domains never gate on FSSAI; require at least GST or primary rule facts
            has_missing = gst_eval.outcome == "missing_facts" and all(
                ev.outcome == "missing_facts" for ev in domain_evals
            )

        acknowledged = bool(payload.acknowledge_compliance and not has_missing)
        can_proceed = acknowledged

        if acknowledged:
            primary_tier = (
                domain_evals[0].matched_tier or domain_evals[0].rule_code
                if domain_evals
                else pack.compliance_rule_ids[0]
            )
            await _upsert_context_fact_in_tx(
                session,
                founder_id=founder_id,
                fact_key="pre_activity_compliance_checked",
                fact_value={
                    "acknowledged": True,
                    "business_category": pack.business_category,
                    "fssai_outcome": fssai_eval.outcome if fssai_eval else "not_applicable",
                    "fssai_tier": fssai_eval.matched_tier if fssai_eval else None,
                    "primary_rule_tier": primary_tier,
                    "gst_outcome": gst_eval.outcome,
                    "gst_tier": gst_eval.matched_tier,
                    "checked_at": datetime.now(UTC).isoformat(),
                },
                fact_status="confirmed",
                provenance="pre_activity_compliance_triage",
                business_category=pack.business_category,
                economic_archetype=arch,
                unit_label=unit,
                offering_name=offering,
                entry_mode=entry,
            )

    if pack.requires_fssai:
        if has_missing:
            alert_en = (
                "Compliance check incomplete: provide turnover, Kind of Business, daily capacity, "
                "and sales channel before paid food sales."
            )
            alert_te = (
                "నిబంధనల తనిఖీ అసంపూర్ణంగా ఉంది: డబ్బు తీసుకుని అమ్మే ముందు వార్షిక ఆదాయం, "
                "వ్యాపార రకం, రోజువారీ భోజనాల సంఖ్య, మరియు అమ్మకపు మార్గాన్ని ఇవ్వండి."
            )
            alert_hi = (
                "नियमों की जाँच अधूरी है: पैसे लेकर बिक्री शुरू करने से पहले सालाना कमाई, "
                "काम का प्रकार, रोज़ाना क्षमता और बिक्री का तरीका बताएं।"
            )
        elif not acknowledged:
            alert_en = (
                "FSSAI Basic Registration (₹100/yr) is required before paid food sales. "
                "Acknowledge this check to prepare your 7-day validation pilot."
            )
            alert_te = (
                "డబ్బు తీసుకుని ఆహారం అమ్మే ముందు FSSAI ప్రాథమిక నమోదు (₹100/సం) తప్పనిసరి. "
                "7-రోజుల పైలట్ సిద్ధం చేయడానికి దీనిని నిర్ధారించండి."
            )
            alert_hi = (
                "पैसे लेकर खाने की बिक्री से पहले FSSAI बुनियादी पंजीकरण (₹100/वर्ष) ज़रूरी है। "
                "7-दिन का ट्रायल तैयार करने के लिए इसे स्वीकार करें।"
            )
        else:
            alert_en = (
                "Pre-activity compliance acknowledged. Complete FSSAI registration via "
                "foscos.fssai.gov.in before taking paid orders."
            )
            alert_te = (
                "ప్రాథమిక నిబంధనల తనిఖీ పూర్తయింది. డబ్బు తీసుకుని ఆర్డర్లు ప్రారంభించే ముందు "
                "foscos.fssai.gov.in లో FSSAI నమోదు పూర్తి చేయండి."
            )
            alert_hi = (
                "शुरुआती नियम जाँच पूरी हुई। पैसे वाले ऑर्डर लेने से पहले "
                "foscos.fssai.gov.in पर FSSAI पंजीकरण पूरा करें।"
            )
    else:
        domain_name_en = pack.localized_name("en")
        domain_name_te = pack.localized_name("te")
        domain_name_hi = pack.localized_name("hi")
        if has_missing:
            alert_en = (
                f"Compliance triage incomplete for {domain_name_en}: provide estimated annual "
                "turnover and sales channel."
            )
            alert_te = (
                f"{domain_name_te} నిబంధనల తనిఖీ కోసం వార్షిక టర్నోవర్ మరియు అమ్మకపు వివరాలు ఇవ్వండి."
            )
            alert_hi = (
                f"{domain_name_hi} नियम जाँच के लिए अनुमानित सालाना कमाई और बिक्री का तरीका बताएं।"
            )
        elif not acknowledged:
            alert_en = (
                f"Reviewed {domain_name_en} rules ({', '.join(pack.compliance_rule_ids[:2])}). "
                "Acknowledge to unlock your 7-day validation pilot."
            )
            alert_te = (
                f"{domain_name_te} నిబంధనలు తనిఖీ చేయబడ్డాయి. 7-రోజుల పైలట్ ప్రారంభించడానికి నిర్ధారించండి."
            )
            alert_hi = (
                f"{domain_name_hi} के नियम जाँच लिए गए हैं। 7-दिन का ट्रायल शुरू करने के लिए पुष्टि करें।"
            )
        else:
            alert_en = f"Pre-activity compliance triage acknowledged for {domain_name_en}."
            alert_te = f"{domain_name_te} కోసం ప్రాథమిక నిబంధనల తనిఖీ నిర్ధారించబడింది."
            alert_hi = f"{domain_name_hi} के लिए शुरुआती नियम जाँच की पुष्टि हो गई है।"

    return ComplianceCheckResponse(
        business_category=pack.business_category,
        requires_fssai=pack.requires_fssai,
        fssai=fssai_eval,
        gst=gst_eval,
        domain_evaluations=domain_evals,
        can_proceed_to_paid_sales=can_proceed,
        acknowledged=acknowledged,
        alert_te=alert_te,
        alert_en=alert_en,
        alert_hi=alert_hi,
    )


@router.post(
    "/competitors",
    status_code=status.HTTP_201_CREATED,
    response_model=CompetitorObservationResponse,
    summary="Record founder-observed local competitor prices & daily capacity bounds (F02)",
)
async def create_competitor_observation(
    payload: CompetitorObservationRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> CompetitorObservationResponse:
    price = quantize_inr(payload.observed_price_inr)
    radius = quantize_inr(payload.service_radius_km)

    async with founder_rls_transaction(founder_id) as session:
        obs = CompetitorObservation(
            founder_id=founder_id,
            competitor_label=payload.competitor_label.strip(),
            item_name=payload.item_name.strip(),
            observed_price=price,
            service_radius_km=radius,
            reachable_customers=payload.reachable_customers,
            daily_capacity_bound=payload.daily_capacity_bound,
        )
        session.add(obs)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="competitor_observation_recorded",
                entity_type="competitor_observations",
                entity_id=str(obs.id),
                payload_json={"item_name": obs.item_name, "observed_price": str(price)},
            )
        )
        return CompetitorObservationResponse(
            id=obs.id,
            competitor_label=obs.competitor_label,
            item_name=obs.item_name,
            observed_price_inr=quantize_inr(obs.observed_price),
            service_radius_km=quantize_inr(obs.service_radius_km),
            reachable_customers=obs.reachable_customers,
            daily_capacity_bound=obs.daily_capacity_bound,
            observed_at=obs.observed_at,
        )


@router.get(
    "/competitors",
    response_model=list[CompetitorObservationResponse],
    summary="List founder-observed local competitor price and capacity records (F02)",
)
async def list_competitor_observations(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> list[CompetitorObservationResponse]:
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(CompetitorObservation)
                .where(CompetitorObservation.founder_id == founder_id)
                .order_by(desc(CompetitorObservation.observed_at))
            )
        ).scalars().all()
        return [
            CompetitorObservationResponse(
                id=row.id,
                competitor_label=row.competitor_label,
                item_name=row.item_name,
                observed_price_inr=quantize_inr(row.observed_price),
                service_radius_km=quantize_inr(row.service_radius_km),
                reachable_customers=row.reachable_customers,
                daily_capacity_bound=row.daily_capacity_bound,
                observed_at=row.observed_at,
            )
            for row in rows
        ]


@router.get(
    "/demand-range",
    response_model=BottomUpDemandRangeResponse,
    summary="Compute bottom-up weekly demand range strictly from founder observations (F02)",
)
async def get_bottom_up_demand_range(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> BottomUpDemandRangeResponse:
    async with founder_rls_transaction(founder_id) as session:
        _, _, unit_label, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        rows = (
            await session.execute(
                select(CompetitorObservation).where(
                    CompetitorObservation.founder_id == founder_id
                )
            )
        ).scalars().all()
    return compute_bottom_up_demand_range(rows, unit_label=unit_label)


@router.post(
    "/options",
    response_model=OpportunityOptionsResponse,
    summary="Generate 3 domain-specific options capped by daily hours and business limit (F02/A21)",
)
async def get_home_food_options(
    payload: OpportunityOptionsRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> OpportunityOptionsResponse:
    async with founder_rls_transaction(founder_id) as session:
        stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        category = payload.business_category or stored_cat
        require_domain_enabled(category)
        pack = get_domain_pack(category)

        limit = payload.business_limit_inr
        if limit is None:
            firewall_fact = (
                await session.execute(
                    select(FounderContext)
                    .where(
                        FounderContext.founder_id == founder_id,
                        FounderContext.fact_key == "capital_firewall",
                        FounderContext.superseded_by.is_(None),
                    )
                    .order_by(desc(FounderContext.version))
                    .limit(1)
                )
            ).scalar_one_or_none()
            limit = (
                quantize_inr(firewall_fact.fact_value["business_limit_inr"])
                if firewall_fact is not None
                else Decimal("4000.00")
            )
        else:
            limit = quantize_inr(limit)

        observations = (
            await session.execute(
                select(CompetitorObservation).where(
                    CompetitorObservation.founder_id == founder_id
                )
            )
        ).scalars().all()

    demand = compute_bottom_up_demand_range(observations, unit_label=pack.unit_label)
    options = generate_domain_options(
        business_category=pack.business_category,
        daily_hours_available=payload.daily_hours_available,
        business_limit_inr=limit,
        median_observed_price_inr=demand.median_observed_price_inr,
    )
    return OpportunityOptionsResponse(
        business_category=pack.business_category,
        unit_label=pack.unit_label,
        business_limit_inr=limit,
        daily_hours_available=quantize_inr(payload.daily_hours_available),
        options=options,
    )


@router.post(
    "/experiments",
    status_code=status.HTTP_201_CREATED,
    response_model=PilotExperimentResponse,
    summary="Create a 7-day validation pilot (enforces food-only FSSAI check A05 & A21)",
)
async def create_pilot_experiment(
    payload: PilotExperimentCreateRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> PilotExperimentResponse:
    spend_cap = quantize_inr(payload.spend_cap_inr)
    item_price = quantize_inr(payload.item_price_inr)

    async with founder_rls_transaction(founder_id) as session:
        stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        category = payload.business_category or stored_cat
        require_domain_enabled(category)
        pack = get_domain_pack(category)

        if payload.accepts_paid_orders:
            compliance_fact = (
                await session.execute(
                    select(FounderContext)
                    .where(
                        FounderContext.founder_id == founder_id,
                        FounderContext.fact_key == "pre_activity_compliance_checked",
                        FounderContext.superseded_by.is_(None),
                    )
                    .order_by(desc(FounderContext.version))
                    .limit(1)
                )
            ).scalar_one_or_none()

            if compliance_fact is None or not bool(
                compliance_fact.fact_value.get("acknowledged")
            ):
                if pack.requires_fssai:
                    msg_en = (
                        "Paid home-food sales require completing the pre-activity FSSAI & GST "
                        "compliance check first (A05)."
                    )
                    msg_te = (
                        "డబ్బు తీసుకుని ఆహారం అమ్మే ముందు తప్పనిసరిగా FSSAI & GST నిబంధనల "
                        "తనిఖీ పూర్తి చేయాలి."
                    )
                else:
                    msg_en = (
                        f"Paid {pack.localized_name('en')} pilot requires completing the "
                        "pre-activity compliance triage first."
                    )
                    msg_te = (
                        f"{pack.localized_name('te')} పైలట్ ప్రారంభించే ముందు ప్రాథమిక నిబంధనల "
                        "తనిఖీని నిర్ధారించండి."
                    )
                raise SahayakError(
                    code="COMPLIANCE_CHECK_REQUIRED",
                    message_en=msg_en,
                    message_te=msg_te,
                    status_code=status.HTTP_428_PRECONDITION_REQUIRED,
                    details={
                        "required_endpoint": "/v1/pilot/compliance-check",
                        "business_category": pack.business_category,
                    },
                )

        stop_rule, menu_card, outreach_script_te, survey = build_seven_day_pilot_kit(
            option_title=payload.option_title.strip(),
            duration_days=payload.duration_days,
            spend_cap_inr=spend_cap,
            item_price_inr=item_price,
            menu_items_te=payload.menu_items_te,
            business_category=pack.business_category,
        )

        pilot = PilotExperiment(
            founder_id=founder_id,
            option_title=payload.option_title.strip(),
            duration_days=payload.duration_days,
            spend_cap=spend_cap,
            stop_rule_json=stop_rule,
            menu_card_payload=menu_card,
            outreach_script_te=outreach_script_te,
            survey_payload=survey,
            status="active",
        )
        session.add(pilot)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="pilot_experiment_created",
                entity_type="pilot_experiments",
                entity_id=str(pilot.id),
                payload_json={
                    "option_title": pilot.option_title,
                    "business_category": pack.business_category,
                    "spend_cap_inr": str(spend_cap),
                    "accepts_paid_orders": payload.accepts_paid_orders,
                },
            )
        )

        return PilotExperimentResponse(
            id=pilot.id,
            option_title=pilot.option_title,
            duration_days=pilot.duration_days,
            spend_cap_inr=quantize_inr(pilot.spend_cap),
            stop_rule_json=pilot.stop_rule_json,
            menu_card_payload=pilot.menu_card_payload,
            outreach_script_te=pilot.outreach_script_te,
            survey_payload=pilot.survey_payload,
            status=pilot.status,
            created_at=pilot.created_at,
        )


@router.get(
    "/experiments",
    response_model=list[PilotExperimentResponse],
    summary="List founder's 7-day validation pilots under RLS (F02)",
)
async def list_pilot_experiments(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> list[PilotExperimentResponse]:
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(PilotExperiment)
                .where(PilotExperiment.founder_id == founder_id)
                .order_by(desc(PilotExperiment.created_at))
            )
        ).scalars().all()
        return [
            PilotExperimentResponse(
                id=row.id,
                option_title=row.option_title,
                duration_days=row.duration_days,
                spend_cap_inr=quantize_inr(row.spend_cap),
                stop_rule_json=row.stop_rule_json,
                menu_card_payload=row.menu_card_payload,
                outreach_script_te=row.outreach_script_te,
                survey_payload=row.survey_payload,
                status=row.status,
                created_at=row.created_at,
            )
            for row in rows
        ]


@router.post(
    "/evidence",
    status_code=status.HTTP_201_CREATED,
    response_model=PilotEvidenceRecordResponse,
    summary="Log deduped pilot evidence separating family bias & refunds from paid orders",
)
async def record_pilot_evidence(
    payload: PilotEvidenceRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> PilotEvidenceRecordResponse:
    offered = quantize_inr(payload.offered_price_inr)
    received = quantize_inr(payload.amount_received_inr)
    is_family = (payload.relationship_tag or "").lower() in ("family", "friend")
    is_refund = payload.refund_status == "refunded"

    async with founder_rls_transaction(founder_id) as session:
        pilot = (
            await session.execute(
                select(PilotExperiment).where(
                    PilotExperiment.id == payload.pilot_id,
                    PilotExperiment.founder_id == founder_id,
                )
            )
        ).scalar_one_or_none()
        if pilot is None:
            raise SahayakError(
                code="PILOT_NOT_FOUND",
                message_en="Pilot experiment not found for this founder.",
                message_te="పైలట్ ప్రయోగం కనుగొనబడలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        existing = (
            await session.execute(
                select(PilotEvidence).where(
                    PilotEvidence.pilot_id == payload.pilot_id,
                    PilotEvidence.response_uid == payload.response_uid,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return PilotEvidenceRecordResponse(
                id=existing.id,
                pilot_id=payload.pilot_id,
                response_uid=payload.response_uid,
                is_duplicate=True,
                excluded_as_refund=existing.refund_status == "refunded",
                family_or_friend_flagged=(existing.relationship_tag or "")
                in ("family", "friend"),
            )

        ev = PilotEvidence(
            founder_id=founder_id,
            pilot_id=payload.pilot_id,
            response_uid=payload.response_uid,
            relationship_tag=payload.relationship_tag,
            offered_price=offered,
            amount_received=received,
            payment_status=payload.payment_status,
            fulfilment_status=payload.fulfilment_status,
            refund_status=payload.refund_status,
            evidence_source=payload.evidence_source,
        )
        session.add(ev)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="pilot_evidence_recorded",
                entity_type="pilot_evidence",
                entity_id=str(ev.id),
                payload_json={
                    "pilot_id": str(payload.pilot_id),
                    "response_uid": payload.response_uid,
                    "payment_status": payload.payment_status,
                    "refund_status": payload.refund_status,
                },
            )
        )

        return PilotEvidenceRecordResponse(
            id=ev.id,
            pilot_id=payload.pilot_id,
            response_uid=payload.response_uid,
            is_duplicate=False,
            excluded_as_refund=is_refund,
            family_or_friend_flagged=is_family,
        )


@router.get(
    "/experiments/{pilot_id}/score",
    response_model=PilotEvidenceScoreResponse,
    summary="Compute deterministic Evidence-to-Action demand score (A03 & A04)",
)
async def get_pilot_evidence_score(
    pilot_id: UUID,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> PilotEvidenceScoreResponse:
    async with founder_rls_transaction(founder_id) as session:
        pilot = (
            await session.execute(
                select(PilotExperiment).where(
                    PilotExperiment.id == pilot_id,
                    PilotExperiment.founder_id == founder_id,
                )
            )
        ).scalar_one_or_none()
        if pilot is None:
            raise SahayakError(
                code="PILOT_NOT_FOUND",
                message_en="Pilot experiment not found for this founder.",
                message_te="పైలట్ ప్రయోగం కనుగొనబడలేదు.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        rows = (
            await session.execute(
                select(PilotEvidence).where(
                    PilotEvidence.pilot_id == pilot_id,
                    PilotEvidence.founder_id == founder_id,
                )
            )
        ).scalars().all()

    return score_pilot_evidence(pilot_id, rows)
