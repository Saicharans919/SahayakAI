"""Flow F03: Pure-Python 3-Archetype Decimal finance engine, What-If & Adaptive Teach-Back."""

import hashlib
import hmac
import json
import re
import time
from decimal import Decimal, InvalidOperation
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy import String, and_, case, cast, desc, func, select
from sqlalchemy.dialects.postgresql import JSONB

from app.api.v1.context import (
    TYPED_CAP_REVIEW_EVENT,
    checked_cap_basis,
    get_active_business_profile_in_tx,
    profile_witness_query,
    reviewed_basis,
)
from app.core.config import get_settings
from app.core.database import ensure_founder_exists_in_tx, founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.features import require_domain_enabled, require_feature
from app.core.guardrails import require_adult_audience
from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_current_founder_id
from app.core.trace_store import record_pipeline_trace
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario
from app.models.founder import FounderContext
from app.prompts.loader import render_prompt
from app.schemas.decision_receipt import (
    BillPreviewResultDTO,
    CashCeilingResultDTO,
    DatedCashScheduleResultDTO,
    DatedCashStepDTO,
    MoqPurchaseResultDTO,
    SalesSummaryResultDTO,
    ScenarioEstimateRequest,
    ScenarioEstimateResponse,
)
from app.schemas.domain import (
    FinancialScenarioSummary,
    TeachBackRequest,
    TeachBackResponse,
    WhatIfPreviewResponse,
    WhatIfProjection,
    WhatIfQuantityLeg,
    WhatIfQuantityPairRequest,
    WhatIfQuantityPairResponse,
    WhatIfRequest,
    WhatIfResponse,
)
from app.schemas.lot_decision import LotDecisionPreviewV2, LotDecisionRequestV2
from app.services.blueprint.decision_context import (
    DecisionContextPreview,
    DecisionContextRequest,
    project_first_lot,
)
from app.services.blueprint.lot_decision import (
    choose_lot_decision,
    get_lot_decision_candidate,
    prepare_lot_decision,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.blueprint_cash import (
    bill_preview,
    cash_ceiling,
    sales_summary,
)
from app.services.finance.dated_cash import (
    DatedCashEvent,
    compute_moq_purchase_plan,
    project_dated_cash_schedule,
)
from app.services.finance.decimal_utils import quantize_inr
from app.services.finance.engine import (
    FinanceScenarioInput,
    FinanceScenarioOutput,
    calculate_financial_scenario,
)
from app.services.finance.guard import (
    build_bilingual_finance_explanation,
    build_hindi_finance_explanation,
    guard_narrative_against_llm_math,
)
from app.services.gateways.arena import ModelSelection, resolve_model_selection
from app.services.gateways.interfaces import strict_founder_json

router = APIRouter(prefix="/finance", tags=["finance"])


def _project(
    payload: WhatIfRequest,
    *,
    category: str,
    archetype: str,
    unit_label: str,
    business_limit: Decimal,
    allow_candidate: bool,
) -> tuple[FinanceScenarioOutput, WhatIfProjection]:
    fin_input = FinanceScenarioInput(
        selling_price_per_meal_inr=payload.selling_price_per_meal_inr,
        ingredient_cost_per_meal_inr=payload.ingredient_cost_per_meal_inr,
        daily_meals=payload.daily_meals,
        founder_hours_per_day=payload.founder_hours_per_day,
        fixed_daily_overhead_inr=payload.fixed_daily_overhead_inr,
        wastage_percent=payload.wastage_percent,
        ingredient_cost_shock_percent=payload.ingredient_cost_shock_percent,
        cancelled_orders=payload.cancelled_orders,
        ingredients_already_purchased=payload.ingredients_already_purchased,
        recoverable_ingredient_value_inr=payload.recoverable_ingredient_value_inr,
        customer_advances_inr=payload.customer_advances_inr,
        credit_sales_unpaid_inr=payload.credit_sales_unpaid_inr,
        supplier_credit_payable_inr=payload.supplier_credit_payable_inr,
        owner_draw_inr=payload.owner_draw_inr,
        proposed_monthly_emi_inr=payload.proposed_monthly_emi_inr,
        business_limit_inr=business_limit,
        economic_archetype=archetype,
        business_category=category,
        unit_label=unit_label,
        hours_per_unit=payload.hours_per_unit,
    )
    out = calculate_financial_scenario(fin_input)
    det_te, det_en, tb_te, tb_en = build_bilingual_finance_explanation(out)
    det_hi, tb_hi = build_hindi_finance_explanation(out)

    llm_math_replaced = False
    final_te = det_te
    final_en = det_en
    if allow_candidate and payload.candidate_llm_explanation:
        guarded_en, replaced = guard_narrative_against_llm_math(
            payload.candidate_llm_explanation,
            out.to_decimal_map(),
            deterministic_fallback=det_en,
        )
        final_en = guarded_en
        llm_math_replaced = replaced
    return out, WhatIfProjection(
        business_category=category,
        economic_archetype=out.economic_archetype,  # type: ignore[arg-type]
        unit_label=out.unit_label,
        fulfilled_meals=out.fulfilled_meals,
        fulfilled_units=out.fulfilled_units,
        effective_unit_ingredient_cost_inr=out.effective_unit_ingredient_cost_inr,
        unit_contribution_margin_inr=out.unit_contribution_margin_inr,
        gross_margin_percent=out.gross_margin_percent,
        revenue_inr=out.revenue_inr,
        ingredient_cost_inr=out.ingredient_cost_inr,
        wastage_cost_inr=out.wastage_cost_inr,
        committed_cancellation_loss_inr=out.committed_cancellation_loss_inr,
        total_operating_cost_inr=out.total_operating_cost_inr,
        actual_profit_inr=out.actual_profit_inr,
        cash_on_hand_inr=out.cash_on_hand_inr,
        customer_advances_liability_inr=out.customer_advances_liability_inr,
        credit_receivables_inr=out.credit_receivables_inr,
        supplier_credit_payable_inr=out.supplier_credit_payable_inr,
        owner_draw_inr=out.owner_draw_inr,
        working_capital_needed_inr=out.working_capital_needed_inr,
        working_capital_turnover=out.working_capital_turnover,
        exceeds_business_limit=out.exceeds_business_limit,
        break_even_meals=out.break_even_meals,
        break_even_units=out.break_even_units,
        break_even_achievable=out.break_even_achievable,
        hourly_earnings_inr=out.hourly_earnings_inr,
        zero_hour_guard_triggered=out.zero_hour_guard_triggered,
        max_daily_units_by_hours=out.max_daily_units_by_hours,
        capacity_cap_exceeded=out.capacity_cap_exceeded,
        imputed_founder_labour_cost_inr=out.imputed_founder_labour_cost_inr,
        profit_after_founder_labour_inr=out.profit_after_founder_labour_inr,
        shocked_plus_20_unit_cost_inr=out.shocked_plus_20_unit_cost_inr,
        shocked_plus_20_profit_inr=out.shocked_plus_20_profit_inr,
        high_debt_risk=out.high_debt_risk,
        proposed_monthly_emi_inr=out.proposed_monthly_emi_inr,
        estimated_monthly_profit_inr=out.estimated_monthly_profit_inr,
        cancellation_mode=out.cancellation_mode,
        llm_math_replaced=llm_math_replaced,
        explanation_te=final_te,
        explanation_en=final_en,
        explanation_hi=det_hi,
        teach_back_prompt_te=tb_te,
        teach_back_prompt_en=tb_en,
        teach_back_prompt_hi=tb_hi,
    )


def _context_error() -> SahayakError:
    return SahayakError(
        code="WHAT_IF_CONTEXT_REVIEW_REQUIRED",
        message_en="Recheck the current business profile and cash limit before saving.",
        message_te="సేవ్ చేసే ముందు ప్రస్తుత వ్యాపార వివరాలు, నగదు పరిమితి మళ్లీ చూసుకోండి.",
        message_hi="सहेजने से पहले कारोबार की मौजूदा जानकारी और नकदी सीमा फिर से देखें।",
        status_code=status.HTTP_409_CONFLICT,
    )


def _reviewed_cap_amount(values: dict) -> Decimal:
    # Typed saves persist canonical fixed-paise strings, never guessed historical defaults.
    def amount(field: str) -> Decimal:
        text = values[field]
        if not isinstance(text, str):
            raise ValueError("amount not authored by the typed writer")
        parsed = Decimal(text)
        if not parsed.is_finite() or parsed < 0:
            raise ValueError("invalid amount")
        exact = quantize_inr(parsed)
        if parsed != exact or text != format(exact, "f") or (exact == 0 and exact.is_signed()):
            raise ValueError("invalid paise")
        return exact

    try:
        savings = amount("total_savings_inr")
        reserve = amount("household_reserve_inr")
        limit = amount("business_limit_inr")
        if reserve > savings or limit != savings - reserve:
            raise ValueError("inconsistent cap arithmetic")
    except (KeyError, TypeError, ValueError, InvalidOperation) as exc:
        raise _context_error() from exc
    return limit


async def _review_context(session, founder_id: UUID, payload: WhatIfRequest, *, lock: bool):
    if payload.expected_profile_basis is not None:
        query = profile_witness_query(founder_id, include_cap=True)
    else:
        query = (
            # Keep unwitnessed and duplicated current caps visible: either condition must hold.
            select(FounderContext, AuditEvent.payload_json)
            .outerjoin(
                AuditEvent,
                and_(
                    FounderContext.fact_key == "capital_firewall",
                    AuditEvent.founder_id == FounderContext.founder_id,
                    AuditEvent.event_type == TYPED_CAP_REVIEW_EVENT,
                    AuditEvent.entity_type == "founder_context",
                    AuditEvent.entity_id == cast(FounderContext.id, String),
                ),
            )
            .where(
                FounderContext.founder_id == founder_id,
                FounderContext.superseded_by.is_(None),
                FounderContext.fact_key.in_(("business_profile", "capital_firewall")),
            )
            .order_by(FounderContext.fact_key, FounderContext.version)
        )
    if lock:
        query = query.with_for_update(of=FounderContext)
    rows = (await session.execute(query)).all()
    profile, caps = (
        [(row, witness) for row, witness in rows if row.fact_key == key]
        for key in ("business_profile", "capital_firewall")
    )
    if len(profile) != 1 or len(caps) != 1:
        raise _context_error()
    business, profile_marker = profile[0]
    firewall, witness = caps[0]
    if any(
        row.status != "confirmed" or row.version < 1 or not row.id for row in (business, firewall)
    ):
        raise _context_error()
    if (
        not isinstance(witness, dict)
        or type(witness.get("version")) is not int
        or witness != {"fact_key": "capital_firewall", "version": firewall.version}
    ):
        raise _context_error()
    if payload.expected_profile_basis is not None:
        basis = reviewed_basis(business, profile_marker, founder_id)
        if basis is None or basis.profile_basis != payload.expected_profile_basis:
            raise _context_error()
        # Opting in pins the authored unit. Do not switch to the pack default or
        # accept an override on the strength of the displayed category alone.
        for given, exact in ((payload.business_category, basis.business_category),
                             (payload.economic_archetype, basis.economic_archetype),
                             (payload.unit_label, basis.unit_label),
                             (payload.offering_name, business.offering_name), (payload.entry_mode, business.entry_mode)):
            if given is not None and given != exact:
                raise _context_error()
    cash_limit = _reviewed_cap_amount(firewall.fact_value)
    category = payload.business_category or business.business_category
    require_domain_enabled(category)
    pack = get_domain_pack(category)
    archetype = payload.economic_archetype or (
        pack.economic_archetype if payload.business_category else business.economic_archetype
    )
    unit = payload.unit_label or (
        pack.unit_label if payload.business_category else business.unit_label
    )
    if payload.expected_profile_basis is not None:
        category, archetype, unit = basis.business_category, basis.economic_archetype, basis.unit_label
    offering = payload.offering_name or business.offering_name or pack.localized_offering("en")
    entry = payload.entry_mode or business.entry_mode
    facts = None
    if (category, archetype, unit) == (
        business.business_category,
        business.economic_archetype,
        business.unit_label,
    ):
        facts = (
            str(business.id),
            business.version,
            str(firewall.id),
            firewall.version,
            str(cash_limit),
            offering,
            entry,
        )
    return category, archetype, unit, offering, entry, cash_limit, facts


def _review_key(founder_id, payload, facts, projection):
    if facts is None:
        return None
    # Server-keyed HMAC-SHA256 review key binding preview state to exact save precondition.
    values = [
        str(founder_id),
        # Omitted/explicit-null expectation must retain pre-existing standard fingerprints.
        payload.model_dump(mode="json", exclude={"expected_profile_basis"} if payload.expected_profile_basis is None else set()),
        facts,
        projection.model_dump(mode="json"),
    ]
    key_material = hashlib.sha256(
        b"sahayakai:what_if_review:v1:" + get_settings().jwt_secret_key.encode("utf-8")
    ).digest()
    encoded = json.dumps(values, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hmac.new(key_material, encoded, hashlib.sha256).hexdigest()


@router.post(
    "/what-if/preview",
    response_model=WhatIfPreviewResponse,
    summary="Calculate an unsaved Decimal scenario from the current reviewed context",
)
async def preview_what_if(
    payload: WhatIfRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> WhatIfPreviewResponse:
    async with founder_rls_transaction(founder_id) as session:
        category, archetype, unit, _, _, cap, facts = await _review_context(
            session, founder_id, payload, lock=False
        )
        _, result = _project(
            payload,
            category=category,
            archetype=archetype,
            unit_label=unit,
            business_limit=cap,
            allow_candidate=False,
        )
        key = _review_key(founder_id, payload, facts, result)
        return WhatIfPreviewResponse(saved=False, review_key=key, **result.model_dump())


def _quantity_leg(quantity: int, result: WhatIfProjection) -> WhatIfQuantityLeg:
    return WhatIfQuantityLeg(
        planned_units=quantity,
        projected_fulfilled_units=result.fulfilled_units,
        working_capital_needed_inr=result.working_capital_needed_inr,
        unit_contribution_margin_inr=result.unit_contribution_margin_inr,
        projected_profit_inr=result.actual_profit_inr,
        exceeds_business_limit=result.exceeds_business_limit,
        time_capacity_limited=result.capacity_cap_exceeded,
    )


def _pair_input_error() -> SahayakError:
    return SahayakError(
        code="WHAT_IF_QUANTITIES_REVIEW_REQUIRED",
        message_en="Choose two different whole quantities that fit the cancellation assumptions.",
        message_te="రద్దు లెక్కలకు సరిపోయే రెండు వేర్వేరు పూర్ణ సంఖ్యలు ఎంచుకోండి.",
        message_hi="रद्द होने की मान्यता के अनुसार दो अलग पूरी मात्राएँ चुनें।",
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
    )


@router.post(
    "/what-if/compare-quantities",
    response_model=WhatIfQuantityPairResponse,
    summary="Compare two trial quantities under one unsaved Decimal scenario context",
)
async def compare_what_if_quantities(
    request: WhatIfQuantityPairRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> WhatIfQuantityPairResponse:
    base = request.base
    alternative = request.alternative_quantity
    if (
        base.daily_meals > 1_000_000
        or base.daily_meals == alternative
        or base.cancelled_orders > min(base.daily_meals, alternative)
    ):
        raise _pair_input_error()
    async with founder_rls_transaction(founder_id) as session:
        # One SELECT returns the active profile and cap rows for both projections.
        category, archetype, unit, _, _, cap, facts = await _review_context(
            session, founder_id, base, lock=False
        )
        if facts is None:
            raise _context_error()

        def project(payload: WhatIfRequest) -> WhatIfProjection:
            try:
                return _project(
                    payload,
                    category=category,
                    archetype=archetype,
                    unit_label=unit,
                    business_limit=cap,
                    allow_candidate=False,
                )[1]
            except (ArithmeticError, ValueError) as exc:
                raise _pair_input_error() from exc

        initial = project(base)
        if _review_key(founder_id, base, facts, initial) != request.base_review_key:
            raise _context_error()
        changed = project(base.model_copy(update={"daily_meals": alternative}))
        return WhatIfQuantityPairResponse(
            saved=False,
            unit_label=unit,
            reviewed_business_limit_inr=cap,
            base=_quantity_leg(base.daily_meals, initial),
            alternate=_quantity_leg(alternative, changed),
            working_capital_delta_inr=changed.working_capital_needed_inr
            - initial.working_capital_needed_inr,
            projected_profit_delta_inr=changed.actual_profit_inr - initial.actual_profit_inr,
        )


@router.post(
    "/what-if",
    response_model=WhatIfResponse,
    summary="Run pure-Python 3-archetype Decimal What-If (A06, A07, A14, A16, A21)",
)
async def run_what_if(
    payload: WhatIfRequest,
    request: Request,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
    if_match: Annotated[str | None, Header(alias="If-Match", max_length=160)] = None,
) -> WhatIfResponse:
    # A single specific reviewed scenario is required. A wildcard or list is not a decision.
    reviewed = if_match.strip() if if_match is not None else ""
    if len(request.headers.getlist("If-Match")) != 1 or not re.fullmatch(r'"[0-9a-f]{64}"', reviewed):
        raise SahayakError(
            code="WHAT_IF_PREVIEW_REQUIRED",
            message_en="Preview this scenario, then choose Save for that exact version.",
            message_te="ముందు ఈ లెక్కను చూసుకోండి. ఆ తర్వాత అదే లెక్కను భద్రపరచండి.",
            message_hi="पहले ये आँकड़े देखें, फिर उसी हिसाब को सहेजें।",
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
        )
    t0 = time.perf_counter()
    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        (
            category,
            archetype,
            unit_label,
            offering_name,
            entry_mode,
            business_limit,
            facts,
        ) = await _review_context(session, founder_id, payload, lock=True)
        pack = get_domain_pack(category)
        out, projection = _project(
            payload, category=pack.business_category, archetype=archetype, unit_label=unit_label,
            business_limit=business_limit, allow_candidate=False,
        )
        key = _review_key(founder_id, payload, facts, projection)
        if key is None or reviewed != f'"{key}"':
            raise _context_error()

        scenario = FinancialScenario(
            founder_id=founder_id,
            scenario_name=payload.scenario_name,
            scenario_type=payload.scenario_type,
            business_category=pack.business_category,
            economic_archetype=out.economic_archetype,
            unit_label=out.unit_label,
            offering_name=offering_name,
            entry_mode=entry_mode,
            # A version precondition is not an economic assumption or a stored credential.
            inputs_json={k: str(v) for k, v in payload.model_dump(exclude={"expected_profile_basis"}).items()},
            outputs_json={
                **{k: str(v) for k, v in out.to_decimal_map().items()},
                "fulfilled_meals": out.fulfilled_meals,
                "fulfilled_units": out.fulfilled_units,
                "break_even_meals": out.break_even_meals,
                "break_even_units": out.break_even_units,
                "zero_hour_guard_triggered": out.zero_hour_guard_triggered,
                "high_debt_risk": out.high_debt_risk,
                "cancellation_mode": out.cancellation_mode,
                "capacity_cap_exceeded": out.capacity_cap_exceeded,
            },
            engine_version="2.0.0-decimal",
        )
        session.add(scenario)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="finance_what_if_computed",
                entity_type="financial_scenarios",
                entity_id=str(scenario.id),
                model_version=models.llm_model,
                payload_json={
                    "scenario_type": payload.scenario_type,
                    "business_category": pack.business_category,
                    "economic_archetype": out.economic_archetype,
                    "actual_profit_inr": str(out.actual_profit_inr),
                    "llm_math_replaced": projection.llm_math_replaced,
                },
            )
        )

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    record_pipeline_trace(
        stage="finance.what_if",
        business_category=pack.business_category,
        asr_model=models.asr_model,
        llm_model=models.llm_model,
        tts_model=models.tts_model,
        vlm_model=models.vlm_model,
        latency_ms=elapsed_ms,
        payload={
            "economic_archetype": out.economic_archetype,
            "unit_label": out.unit_label,
            "actual_profit_inr": str(out.actual_profit_inr),
            "cash_on_hand_inr": str(out.cash_on_hand_inr),
            "hourly_earnings_inr": (
                str(out.hourly_earnings_inr) if out.hourly_earnings_inr else None
            ),
            "llm_math_replaced": projection.llm_math_replaced,
        },
    )

    return WhatIfResponse(scenario_id=scenario.id, **projection.model_dump())


@router.post(
    "/teach-back",
    response_model=TeachBackResponse,
    summary="Optional, non-blocking Adaptive Teach-Back check (gated by ENABLE_TEACH_BACK)",
)
async def submit_teach_back(
    payload: TeachBackRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> TeachBackResponse:
    require_feature("ENABLE_TEACH_BACK")
    async with founder_rls_transaction(founder_id) as session:
        stored_cat, _, _, _, _ = await get_active_business_profile_in_tx(session, founder_id)
        pack = get_domain_pack(payload.business_category or stored_cat)
        unit_label = pack.unit_label
        unit_label_te = pack.localized_unit("te")
        unit_label_hi = pack.localized_unit("hi")

        if payload.action == "skip":
            understood = False
            simpler_te = "సరే, మీరు తర్వాత ఎప్పుడైనా దీనిని చూడవచ్చు. కొనసాగండి."
            simpler_en = "No problem — you can continue right away and revisit anytime."
            simpler_hi = "कोई बात नहीं — आप अभी आगे बढ़ सकते हैं और कभी भी दोबारा देख सकते हैं।"
        elif payload.action == "explain_simpler":
            understood = False
            _, simpler_te = render_prompt(
                "finance_narrator", "teach_back_simpler_te", unit_label_te=unit_label_te
            )
            _, simpler_en = render_prompt(
                "finance_narrator", "teach_back_simpler_en", unit_label=unit_label
            )
            _, simpler_hi = render_prompt(
                "finance_narrator", "teach_back_simpler_hi", unit_label_hi=unit_label_hi
            )
        else:
            is_correct = (payload.selected_option or "").strip().lower() == "liability"
            understood = is_correct
            if is_correct:
                simpler_te = (
                    f"సరిగ్గా చెప్పారు! {unit_label_te} అందించిన తర్వాతే అడ్వాన్స్ నిజమైన ఆదాయం అవుతుంది."
                )
                simpler_en = (
                    f"Spot on! Advances only become earned revenue once the "
                    f"{unit_label} is delivered."
                )
                simpler_hi = (
                    f"बिल्कुल सही! {unit_label_hi} देने के बाद ही एडवांस आपकी असली कमाई बनता है।"
                )
            else:
                _, simpler_te = render_prompt(
                    "finance_narrator", "teach_back_simpler_te", unit_label_te=unit_label_te
                )
                _, simpler_en = render_prompt(
                    "finance_narrator", "teach_back_simpler_en", unit_label=unit_label
                )
                _, simpler_hi = render_prompt(
                    "finance_narrator", "teach_back_simpler_hi", unit_label_hi=unit_label_hi
                )

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="adaptive_teach_back_logged",
                entity_type="financial_scenarios",
                entity_id=str(payload.scenario_id) if payload.scenario_id else None,
                payload_json={
                    "action": payload.action,
                    "understood": understood,
                    "business_category": pack.business_category,
                },
            )
        )

    return TeachBackResponse(
        understood=understood,
        blocked=False,
        can_continue=True,
        explanation_te=simpler_te,
        explanation_en=simpler_en,
        explanation_hi=simpler_hi,
    )


@router.get(
    "/scenarios",
    response_model=list[FinancialScenarioSummary],
    status_code=status.HTTP_200_OK,
    summary="List saved pure-Python Decimal financial scenarios under RLS (F03)",
)
async def list_financial_scenarios(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> list[FinancialScenarioSummary]:
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(FinancialScenario)
                .where(FinancialScenario.founder_id == founder_id)
                .order_by(desc(FinancialScenario.created_at))
                .limit(20)
            )
        ).scalars().all()
        return [
            FinancialScenarioSummary(
                id=row.id,
                scenario_name=row.scenario_name,
                scenario_type=row.scenario_type,
                business_category=row.business_category,
                economic_archetype=row.economic_archetype,
                unit_label=row.unit_label,
                offering_name=row.offering_name,
                entry_mode=row.entry_mode,
                outputs_json=row.outputs_json,
                engine_version=row.engine_version,
                created_at=row.created_at,
            )
            for row in rows
        ]


class _PrivateContextRoute(APIRoute):
    """A rejected extra field must not echo unrequested private text via FastAPI's 422."""
    def get_route_handler(self):
        run = super().get_route_handler()

        async def checked_request(request: Request):
            try:
                return await run(request)
            except RequestValidationError:
                raise SahayakError(code="DECISION_CONTEXT_INVALID_INPUT", status_code=422,
                    message_en="Provide the reviewed profile reference and a whole number of paise.",
                    message_hi="समीक्षा किए गए प्रोफ़ाइल का संदर्भ और राशि पूरे पैसों में दें।",
                    message_te="సమీక్షించిన ప్రొఫైల్ వివరాన్ని, మొత్తాన్ని పూర్తి పైసల్లో ఇవ్వండి.") from None

        return checked_request


def _decision_context_hold() -> SahayakError:
    return SahayakError(code="DECISION_CONTEXT_REVIEW_REQUIRED", status_code=409,
        message_en="Review the current business profile and household business-spending ceiling in Plan.",
        message_hi="प्लान में मौजूदा कारोबार की प्रोफ़ाइल और कारोबार पर घरेलू खर्च की सीमा फिर जाँचें।",
        message_te="ప్లాన్‌లో ఇప్పటి వ్యాపార ప్రొఫైల్‌ను, వ్యాపారానికి ఇంటి ఖర్చు పరిమితిని మళ్లీ చూడండి.")


def _decision_context_query(owner: UUID):
    # Keep both real writer joins, including missing/duplicate markers. Avoid
    # materializing profile JSON, offerings, lists or unrelated household fields.
    # Retain the JSON value type of each cap scalar so numeric/bad legacy fields
    # are not silently converted into a canonical string by SQL text extraction.
    fc = FounderContext
    is_cap = fc.fact_key == "capital_firewall"
    is_profile = fc.fact_key == "business_profile"
    cap_fields = ("total_savings_inr", "household_reserve_inr", "business_limit_inr")
    arguments = [part for k in cap_fields for part in (k, fc.fact_value[k])]
    cap_projection = case((is_cap, func.jsonb_build_object(*arguments, type_=JSONB)), else_=None)
    return profile_witness_query(owner, include_cap=True).with_only_columns(
        fc.id, fc.founder_id, fc.fact_key, fc.superseded_by, fc.status, fc.version,
        case((is_profile, fc.business_category), else_=None).label("business_category"),
        case((is_profile, fc.economic_archetype), else_=None).label("economic_archetype"),
        case((is_profile, fc.unit_label), else_=None).label("unit_label"),
        cap_projection.label("fact_value"), AuditEvent.payload_json.label("witness"),
    ).limit(3)


async def preview_decision_context(
    payload: DecisionContextRequest | LotDecisionRequestV2, founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    request: Request, response: Response,
) -> DecisionContextPreview | LotDecisionPreviewV2:
    if isinstance(payload,LotDecisionRequestV2):
        if not get_settings().finance_reviewed_lot_decision_enabled:
            raise SahayakError(code="LOT_DECISION_UNAVAILABLE",status_code=404,
                message_en="This reviewed comparison is unavailable.",message_te="ఈ పరిశీలన ప్రస్తుతం అందుబాటులో లేదు.",
                message_hi="यह समीक्षा अभी उपलब्ध नहीं है।")
        try:
            # FastAPI has validated the closed DTO; additionally reject ambiguous
            # duplicate keys, non-integer JSON numbers, extra query fields and oversized raw V2 packets.
            body=strict_founder_json(await request.body(),8192)
            if body.get("version")!="lot_decision_v2" or request.query_params:raise ValueError("invalid lot packet")
        except (ValueError,UnicodeError,TypeError,RecursionError):
            raise SahayakError(code="DECISION_CONTEXT_INVALID_INPUT",status_code=422,
                message_en="Review the required comparison answers.",message_te="పోలికకు కావలసిన సమాధానాలు పరిశీలించండి.",
                message_hi="तुलना के ज़रूरी उत्तर जाँचें।") from None
        response.headers["Cache-Control"]="no-store"
    async with founder_rls_transaction(founder_id) as session:
        rows = (await session.execute(_decision_context_query(founder_id))).all()
        if (len(rows) != 2 or any(r.founder_id != founder_id or r.superseded_by is not None for r in rows)
                or {r.fact_key for r in rows} != {"business_profile", "capital_firewall"}):
            raise _decision_context_hold()
        profile, cap = sorted(rows, key=lambda r:r.fact_key)
        basis = reviewed_basis(profile, profile.witness, founder_id)
        money = checked_cap_basis(cap, cap.witness)
        if (basis is None or basis.profile_basis != payload.expected_profile_basis or
                not isinstance(cap.id, UUID) or money is None):
            raise _decision_context_hold()
        if isinstance(payload,DecisionContextRequest):
            return project_first_lot(basis.profile_basis, payload.proposed_first_lot_upfront_paise, money[2])
        prepared=prepare_lot_decision(payload,basis.profile_basis.model_copy(deep=True),cap.version,money[2])
    # Owner witness transaction has exited. No model/provider or optional await
    # can keep it open, and the candidate receives only issued categorical refs.
    candidate=None
    if prepared.goal!="avoid_spend" and sum(o.next_check!="pause_no_spend" for o in prepared.options)>1:
        try:
            candidate=get_lot_decision_candidate()
        except Exception:
            pass
    return await choose_lot_decision(prepared,candidate)


# Route-specific privacy handling; other F03 request/response validation stays unchanged.
router.add_api_route("/decision-context/preview", preview_decision_context, methods=["POST"],
    response_model=DecisionContextPreview | LotDecisionPreviewV2, route_class_override=_PrivateContextRoute,
    summary="Check a proposed first-lot amount or compare explicitly reviewed batch alternatives, not venture funds")


@router.post(
    "/scenario-estimate",
    dependencies=[Depends(rate_limit_dependency("finance.scenario_estimate", max_requests=120))],
    response_model=ScenarioEstimateResponse,
    summary="Pure-Python integer-paise cash ceiling, bill preview, dated cash schedule & MOQ calculator (MATH-01/02/03)",
)
async def estimate_blueprint_scenario(
    payload: ScenarioEstimateRequest,
    request: Request,
    response: Response,
) -> ScenarioEstimateResponse:
    require_adult_audience(request)
    response.headers["Cache-Control"] = "no-store"
    missing: list[str] = []
    ceiling_obj = None
    ceiling_dto: CashCeilingResultDTO | None = None
    bill_dto: BillPreviewResultDTO | None = None
    sales_dto: SalesSummaryResultDTO | None = None
    dated_dto: DatedCashScheduleResultDTO | None = None
    moq_dto: MoqPurchaseResultDTO | None = None

    try:
        if payload.cash_ceiling is not None:
            cc = payload.cash_ceiling
            ceiling_obj = cash_ceiling(
                pool=cc.pool,
                total_paise=cc.total_paise,
                reserve_paise=cc.reserve_paise,
                commitments_paise=cc.commitments_paise,
                already_deducted_paise=cc.already_deducted_paise,
                cap_paise=cc.cap_paise,
                commitments_complete=cc.commitments_complete,
            )
            missing.extend(ceiling_obj.missing_facts)
            ceiling_dto = CashCeilingResultDTO(
                available_paise=ceiling_obj.available_paise,
                obligations_shortfall_paise=ceiling_obj.obligations_shortfall_paise,
                reserve_deducted_paise=ceiling_obj.reserve_deducted_paise,
                new_commitments_deducted_paise=ceiling_obj.new_commitments_deducted_paise,
                missing_facts=list(ceiling_obj.missing_facts),
                provisional=ceiling_obj.provisional,
            )

        if payload.bill_preview is not None:
            if ceiling_obj is None:
                ceiling_obj = cash_ceiling(pool=None, total_paise=None)
                missing.extend(ceiling_obj.missing_facts)
            bp = bill_preview(
                ceiling_obj,
                payload.bill_preview.bill_paise,
                kind=payload.bill_preview.kind,
                balance_is_before_paid_bill=payload.bill_preview.balance_is_before_paid_bill,
            )
            bill_dto = BillPreviewResultDTO(
                bill_paise=bp.bill_paise,
                available_before_bill_paise=bp.available_before_bill_paise,
                gap_paise=bp.gap_paise,
                status=bp.status,
                next_step=bp.next_step,
                provisional=bp.provisional,
            )

        if payload.sales_summary is not None:
            ss = payload.sales_summary
            summary = sales_summary(
                units_sold=ss.units_sold,
                price_each_paise=ss.price_each_paise,
                cost_each_paise=ss.cost_each_paise,
                fixed_paise=ss.fixed_paise,
                unpaid_paise=ss.unpaid_paise,
                labour_accounted=ss.labour_accounted,
                delivery_accounted=ss.delivery_accounted,
            )
            missing.extend(summary.missing_facts)
            sales_dto = SalesSummaryResultDTO(
                revenue_paise=summary.revenue_paise,
                unpaid_paise=summary.unpaid_paise,
                receipts_paise=summary.receipts_paise,
                variable_cost_paise=summary.variable_cost_paise,
                unit_contribution_paise=summary.unit_contribution_paise,
                contribution_paise=summary.contribution_paise,
                surplus_after_stated_costs_paise=summary.surplus_after_stated_costs_paise,
                break_even_units=summary.break_even_units,
                missing_facts=list(summary.missing_facts),
            )

        if payload.dated_cash is not None:
            dc = payload.dated_cash
            sched = project_dated_cash_schedule(
                opening_cash_paise=dc.opening_cash_paise,
                events=[
                    DatedCashEvent(
                        day_index=ev.day_index,
                        label=ev.label,
                        kind=ev.kind,
                        amount_paise=ev.amount_paise,
                        sequence=ev.sequence,
                    )
                    for ev in dc.events
                ],
                outflows_before_inflows=dc.outflows_before_inflows,
            )
            dated_dto = DatedCashScheduleResultDTO(
                opening_cash_paise=sched.opening_cash_paise,
                ending_balance_paise=sched.ending_balance_paise,
                lowest_balance_paise=sched.lowest_balance_paise,
                lowest_balance_day=sched.lowest_balance_day,
                has_shortfall=sched.has_shortfall,
                first_shortfall_day=sched.first_shortfall_day,
                first_shortfall_event_label=sched.first_shortfall_event_label,
                first_shortfall_paise=sched.first_shortfall_paise,
                peak_shortfall_paise=sched.peak_shortfall_paise,
                minimum_extra_cash_needed_paise=sched.minimum_extra_cash_needed_paise,
                steps=[
                    DatedCashStepDTO(
                        day_index=s.day_index,
                        label=s.label,
                        kind=s.kind,
                        delta_paise=s.delta_paise,
                        balance_after_paise=s.balance_after_paise,
                        is_shortfall=s.is_shortfall,
                    )
                    for s in sched.steps
                ],
            )

        if payload.moq_purchase is not None:
            mq = payload.moq_purchase
            avail = mq.available_cash_paise
            if avail is None and ceiling_obj is not None:
                avail = ceiling_obj.available_paise
            plan = compute_moq_purchase_plan(
                required_quantity=mq.required_quantity,
                required_unit=mq.required_unit,
                coverage_per_pack=mq.coverage_per_pack,
                pack_unit=mq.pack_unit,
                price_per_pack_paise=mq.price_per_pack_paise,
                moq_packs=mq.moq_packs,
                pack_increment=mq.pack_increment,
                available_cash_paise=avail,
            )
            moq_dto = MoqPurchaseResultDTO(
                required_quantity_in_pack_unit=plan.required_quantity_in_pack_unit,
                pack_unit=plan.pack_unit,
                packs_needed_before_moq=plan.packs_needed_before_moq,
                packs_to_order=plan.packs_to_order,
                moq_binding=plan.moq_binding,
                excess_packs=plan.excess_packs,
                total_delivered_quantity=plan.total_delivered_quantity,
                price_per_pack_paise=plan.price_per_pack_paise,
                total_cost_paise=plan.total_cost_paise,
                available_cash_paise=plan.available_cash_paise,
                cash_gap_paise=plan.cash_gap_paise,
                within_budget=plan.within_budget,
            )
    except ValueError as exc:
        raise SahayakError(
            code="SCENARIO_ESTIMATE_INVALID_INPUT",
            message_en=str(exc),
            message_te="లెక్క వివరాలను సరిచూసి మళ్లీ నమోదు చేయండి.",
            message_hi="हिसाब के विवरण जाँचकर फिर से दर्ज करें।",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        ) from exc

    return ScenarioEstimateResponse(
        saved=False,
        cash_ceiling=ceiling_dto,
        bill_preview=bill_dto,
        sales_summary=sales_dto,
        dated_cash=dated_dto,
        moq_purchase=moq_dto,
        missing_facts=list(dict.fromkeys(missing)),
    )
