"""Flow F03: Pure-Python 3-Archetype Decimal finance engine, What-If & Adaptive Teach-Back."""

import time
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select

from app.api.v1.context import get_active_business_profile_in_tx
from app.core.database import ensure_founder_exists_in_tx, founder_rls_transaction
from app.core.features import require_domain_enabled, require_feature
from app.core.security import get_current_founder_id
from app.core.trace_store import record_pipeline_trace
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario
from app.models.founder import FounderContext
from app.prompts.loader import render_prompt
from app.schemas.domain import (
    FinancialScenarioSummary,
    TeachBackRequest,
    TeachBackResponse,
    WhatIfRequest,
    WhatIfResponse,
)
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import quantize_inr
from app.services.finance.engine import FinanceScenarioInput, calculate_financial_scenario
from app.services.finance.guard import (
    build_bilingual_finance_explanation,
    build_hindi_finance_explanation,
    guard_narrative_against_llm_math,
)
from app.services.gateways.arena import ModelSelection, resolve_model_selection

router = APIRouter(prefix="/finance", tags=["finance"])


@router.post(
    "/what-if",
    response_model=WhatIfResponse,
    summary="Run pure-Python 3-archetype Decimal What-If (A06, A07, A14, A16, A21)",
)
async def run_what_if(
    payload: WhatIfRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
    models: Annotated[ModelSelection, Depends(resolve_model_selection)],
) -> WhatIfResponse:
    t0 = time.perf_counter()
    async with founder_rls_transaction(founder_id) as session:
        await ensure_founder_exists_in_tx(session, founder_id)
        stored_cat, stored_arch, stored_unit, stored_offering, stored_entry = (
            await get_active_business_profile_in_tx(session, founder_id)
        )
        category = payload.business_category or stored_cat
        require_domain_enabled(category)
        pack = get_domain_pack(category)

        archetype = payload.economic_archetype or (
            pack.economic_archetype if payload.business_category else stored_arch
        )
        unit_label = payload.unit_label or (
            pack.unit_label if payload.business_category else stored_unit
        )
        offering_name = payload.offering_name or stored_offering or pack.localized_offering("en")
        entry_mode = payload.entry_mode or stored_entry

        fw_fact = (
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
        business_limit = (
            quantize_inr(fw_fact.fact_value["business_limit_inr"])
            if fw_fact is not None
            else Decimal("4000.00")
        )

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
            business_category=pack.business_category,
            unit_label=unit_label,
            hours_per_unit=payload.hours_per_unit,
        )
        out = calculate_financial_scenario(fin_input)
        det_te, det_en, tb_te, tb_en = build_bilingual_finance_explanation(out)
        det_hi, tb_hi = build_hindi_finance_explanation(out)

        llm_math_replaced = False
        final_te = det_te
        final_en = det_en
        if payload.candidate_llm_explanation:
            guarded_en, replaced = guard_narrative_against_llm_math(
                payload.candidate_llm_explanation,
                out.to_decimal_map(),
                deterministic_fallback=det_en,
            )
            final_en = guarded_en
            llm_math_replaced = replaced

        scenario = FinancialScenario(
            founder_id=founder_id,
            scenario_name=payload.scenario_name,
            scenario_type=payload.scenario_type,
            business_category=pack.business_category,
            economic_archetype=out.economic_archetype,
            unit_label=out.unit_label,
            offering_name=offering_name,
            entry_mode=entry_mode,
            inputs_json={k: str(v) for k, v in payload.model_dump().items()},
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
                    "llm_math_replaced": llm_math_replaced,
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
            "llm_math_replaced": llm_math_replaced,
        },
    )

    return WhatIfResponse(
        scenario_id=scenario.id,
        business_category=pack.business_category,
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
