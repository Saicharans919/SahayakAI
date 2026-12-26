"""Flow F02: Domain-aware compliance (A05/A09/A21), competitors, 7-day pilot & evidence."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select

from app.api.v1.context import get_active_business_profile_in_tx
from app.core.database import founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_domain_enabled
from app.core.security import get_current_founder_id
from app.models.audit import AuditEvent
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
    compute_bottom_up_demand_range,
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
        stored_cat, *_ = await get_active_business_profile_in_tx(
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
        if gst_eval is None:
            # The response requires a GST evaluation. Do not invent one or
            # treat a missing seed as an approval.
            raise SahayakError(
                code="COMPLIANCE_REVIEW_REQUIRED",
                message_en="The compliance check is not available. Verify the current requirements before paid sales. Continue with paper practice or a no-spend check.",
                message_te="నిబంధనల తనిఖీ అందుబాటులో లేదు. డబ్బు తీసుకుని అమ్మే ముందు ప్రస్తుత నిబంధనలు నిర్ధారించుకోండి. కాగితంపై లేదా ఖర్చు లేకుండా సాధన చేయవచ్చు.",
                message_hi="नियमों की जाँच अभी उपलब्ध नहीं है। पैसे लेकर बिक्री से पहले मौजूदा शर्तों की पुष्टि करें। कागज़ पर या बिना खर्च के अभ्यास कर सकते हैं।",
                status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            )

    # This legacy endpoint receives self-reported triage facts, not the
    # reviewed legal authority needed to authorize paid activity. Acknowledging
    # an informational check cannot imply clearance or persist a confirmed fact.
    if pack.requires_fssai:
        alert_en = "This check does not clear paid food sales. Verify the type of FSSAI registration or licence, current fee and other requirements for your activity before paying or taking paid orders. Paper or no-spend practice remains available."
        alert_te = "ఈ తనిఖీ డబ్బు తీసుకుని ఆహారం అమ్మడానికి అనుమతి కాదు. డబ్బు చెల్లించే లేదా చెల్లింపు ఆర్డర్లు తీసుకునే ముందు మీ వ్యాపారానికి ఏ FSSAI నమోదు లేదా లైసెన్స్, ప్రస్తుత ఫీజు, ఇతర నిబంధనలు వర్తిస్తాయో నిర్ధారించుకోండి. కాగితంపై లేదా ఖర్చు లేకుండా సాధన చేయవచ్చు."
        alert_hi = "यह जाँच पैसे लेकर खाना बेचने की अनुमति नहीं है। पैसे देने या भुगतान वाले ऑर्डर लेने से पहले अपने काम के लिए सही FSSAI पंजीकरण या लाइसेंस, मौजूदा शुल्क और बाकी शर्तों की पुष्टि करें। कागज़ पर या बिना खर्च के अभ्यास कर सकते हैं।"
    else:
        alert_en = "This check does not clear paid sales. Verify the current requirements for your activity with the appropriate authority before paying or taking paid orders. Paper or no-spend practice remains available."
        alert_te = "ఈ తనిఖీ డబ్బు తీసుకుని అమ్మడానికి అనుమతి కాదు. డబ్బు చెల్లించే లేదా చెల్లింపు ఆర్డర్లు తీసుకునే ముందు మీ వ్యాపారానికి వర్తించే ప్రస్తుత నిబంధనలను సంబంధిత అధికారులతో నిర్ధారించుకోండి. కాగితంపై లేదా ఖర్చు లేకుండా సాధన చేయవచ్చు."
        alert_hi = "यह जाँच पैसे लेकर बिक्री की अनुमति नहीं है। पैसे देने या भुगतान वाले ऑर्डर लेने से पहले संबंधित विभाग से अपने काम की मौजूदा शर्तों की पुष्टि करें। कागज़ पर या बिना खर्च के अभ्यास कर सकते हैं।"

    return ComplianceCheckResponse(
        business_category=pack.business_category,
        requires_fssai=pack.requires_fssai,
        fssai=fssai_eval,
        gst=gst_eval,
        domain_evaluations=domain_evals,
        can_proceed_to_paid_sales=False,
        acknowledged=False,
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
    raise SahayakError(
        code="COMPETITOR_OBSERVATION_REVIEW_REQUIRED",
        message_en="Nothing was recorded. Check the price unit, date and source first.",
        message_te="ఏదీ నమోదు చేయలేదు. ఏ కొలతకు, ఎప్పుడు, ఎక్కడ చూశారో ముందు చూసుకోండి.",
        message_hi="कुछ दर्ज नहीं हुआ। पहले जाँचें कि किस इकाई का भाव कब और कहाँ देखा था।",
        status_code=status.HTTP_428_PRECONDITION_REQUIRED,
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
    raise SahayakError(
        code="PILOT_OPTIONS_EVIDENCE_REQUIRED",
        message_en="No options were generated. Comparable evidence and reviewed costs are needed.",
        message_te="ఎంపికలు తయారు చేయలేదు. పోల్చగల వివరాలు, చూసిన ఖర్చులు కావాలి.",
        message_hi="कोई विकल्प नहीं बनाया गया। तुलना योग्य जानकारी और जाँची हुई लागत चाहिए।",
        status_code=status.HTTP_428_PRECONDITION_REQUIRED,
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
    # Historical acknowledgements do not establish scope for a new pilot launch.
    raise SahayakError(
        code="PILOT_LAUNCH_REVIEW_REQUIRED",
        message_en="This pilot cannot be started here. Review the current plan before launch.",
        message_te="ఇక్కడ ట్రయల్ మొదలుపెట్టలేరు. మొదలుపెట్టే ముందు ప్రస్తుత ప్రణాళికను చూసుకోండి.",
        message_hi="यहाँ से ट्रायल शुरू नहीं किया जा सकता। पहले मौजूदा योजना की जाँच करें।",
        status_code=status.HTTP_428_PRECONDITION_REQUIRED,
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
