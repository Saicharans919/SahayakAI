"""Pure-Python Decimal 3-archetype finance engine for Flow F03 (Protect Money).

HARD BOUNDARY (enforced by AST test A16):
Uses ONLY Python standard library (`dataclasses`, `decimal`, `math`).
Zero LLM imports, zero network imports, zero float currency math.

Supports 3 universal micro-enterprise archetypes:
1. `make_to_order` (Food, Tailoring, Crafts)
2. `buy_resell` (Kirana, Retail, Street Vending)
3. `service_time` (Tuition, Care, Beauty & Repair)
"""

import math
from dataclasses import dataclass
from decimal import Decimal

from app.services.finance.decimal_utils import (
    ONE_HUNDRED,
    ZERO,
    quantize_inr,
    safe_divide,
    to_decimal,
)


@dataclass(frozen=True, slots=True)
class FinanceScenarioInput:
    # Legacy field names kept for 100% backward compatibility with A01-A20 tests
    selling_price_per_meal_inr: Decimal
    ingredient_cost_per_meal_inr: Decimal
    daily_meals: int
    founder_hours_per_day: Decimal
    fixed_daily_overhead_inr: Decimal = ZERO
    wastage_percent: Decimal = ZERO
    ingredient_cost_shock_percent: Decimal = ZERO
    cancelled_orders: int = 0
    ingredients_already_purchased: bool = False
    recoverable_ingredient_value_inr: Decimal = ZERO
    customer_advances_inr: Decimal = ZERO
    credit_sales_unpaid_inr: Decimal = ZERO
    owner_draw_inr: Decimal = ZERO
    imputed_founder_hourly_wage_inr: Decimal = Decimal("50.00")
    proposed_monthly_emi_inr: Decimal = ZERO
    business_limit_inr: Decimal = Decimal("4000.00")
    # Dynamic multi-domain archetype extensions
    economic_archetype: str = "make_to_order"
    business_category: str = "food"
    unit_label: str = "meal"
    supplier_credit_payable_inr: Decimal = ZERO
    hours_per_unit: Decimal = Decimal("0.50")


@dataclass(frozen=True, slots=True)
class FinanceScenarioOutput:
    fulfilled_meals: int
    effective_unit_ingredient_cost_inr: Decimal
    unit_contribution_margin_inr: Decimal
    gross_margin_percent: Decimal | None
    revenue_inr: Decimal
    ingredient_cost_inr: Decimal
    wastage_cost_inr: Decimal
    committed_cancellation_loss_inr: Decimal
    fixed_overhead_inr: Decimal
    total_operating_cost_inr: Decimal
    actual_profit_inr: Decimal
    cash_on_hand_inr: Decimal
    customer_advances_liability_inr: Decimal
    credit_receivables_inr: Decimal
    owner_draw_inr: Decimal
    working_capital_needed_inr: Decimal
    exceeds_business_limit: bool
    break_even_meals: int | None
    break_even_achievable: bool
    founder_hours_per_day: Decimal
    hourly_earnings_inr: Decimal | None
    zero_hour_guard_triggered: bool
    imputed_founder_labour_cost_inr: Decimal
    profit_after_founder_labour_inr: Decimal
    shocked_plus_20_unit_cost_inr: Decimal
    shocked_plus_20_profit_inr: Decimal
    high_debt_risk: bool
    proposed_monthly_emi_inr: Decimal
    estimated_monthly_profit_inr: Decimal
    cancellation_mode: str
    # Dynamic archetype metadata & metrics
    economic_archetype: str = "make_to_order"
    business_category: str = "food"
    unit_label: str = "meal"
    fulfilled_units: int = 0
    break_even_units: int | None = None
    supplier_credit_payable_inr: Decimal = ZERO
    working_capital_turnover: Decimal | None = None
    max_daily_units_by_hours: int | None = None
    capacity_cap_exceeded: bool = False

    def to_decimal_map(self) -> dict[str, Decimal]:
        mapping: dict[str, Decimal] = {
            "effective_unit_ingredient_cost_inr": self.effective_unit_ingredient_cost_inr,
            "unit_contribution_margin_inr": self.unit_contribution_margin_inr,
            "revenue_inr": self.revenue_inr,
            "ingredient_cost_inr": self.ingredient_cost_inr,
            "wastage_cost_inr": self.wastage_cost_inr,
            "committed_cancellation_loss_inr": self.committed_cancellation_loss_inr,
            "fixed_overhead_inr": self.fixed_overhead_inr,
            "total_operating_cost_inr": self.total_operating_cost_inr,
            "actual_profit_inr": self.actual_profit_inr,
            "cash_on_hand_inr": self.cash_on_hand_inr,
            "customer_advances_liability_inr": self.customer_advances_liability_inr,
            "credit_receivables_inr": self.credit_receivables_inr,
            "owner_draw_inr": self.owner_draw_inr,
            "working_capital_needed_inr": self.working_capital_needed_inr,
            "imputed_founder_labour_cost_inr": self.imputed_founder_labour_cost_inr,
            "profit_after_founder_labour_inr": self.profit_after_founder_labour_inr,
            "shocked_plus_20_unit_cost_inr": self.shocked_plus_20_unit_cost_inr,
            "shocked_plus_20_profit_inr": self.shocked_plus_20_profit_inr,
            "proposed_monthly_emi_inr": self.proposed_monthly_emi_inr,
            "estimated_monthly_profit_inr": self.estimated_monthly_profit_inr,
            "supplier_credit_payable_inr": self.supplier_credit_payable_inr,
        }
        if self.hourly_earnings_inr is not None:
            mapping["hourly_earnings_inr"] = self.hourly_earnings_inr
        if self.gross_margin_percent is not None:
            mapping["gross_margin_percent"] = self.gross_margin_percent
        if self.working_capital_turnover is not None:
            mapping["working_capital_turnover"] = self.working_capital_turnover
        return mapping


def _validate_base_inputs(inp: FinanceScenarioInput) -> Decimal:
    hours = quantize_inr(inp.founder_hours_per_day)
    if inp.daily_meals < 0:
        raise ValueError("daily_units cannot be negative.")
    if inp.cancelled_orders < 0 or inp.cancelled_orders > inp.daily_meals:
        raise ValueError("cancelled_orders must be between 0 and daily_units.")
    if hours < ZERO:
        raise ValueError("founder_hours_per_day cannot be negative.")
    return hours


def _build_common_output(
    *,
    inp: FinanceScenarioInput,
    archetype: str,
    price: Decimal,
    base_unit_cost: Decimal,
    unit_cost: Decimal,
    fulfilled_units: int,
    revenue: Decimal,
    effective_direct_cost: Decimal,
    wastage_cost: Decimal,
    committed_loss: Decimal,
    fixed_overhead: Decimal,
    total_operating_cost: Decimal,
    actual_profit: Decimal,
    cash_on_hand: Decimal,
    working_capital_needed: Decimal,
    shock_20_unit: Decimal,
    shock_20_profit: Decimal,
    cancellation_mode: str,
    hours: Decimal,
    advances: Decimal,
    credit_sales: Decimal,
    owner_draw: Decimal,
    supplier_credit: Decimal,
    imputed_wage: Decimal,
    monthly_emi: Decimal,
    biz_limit: Decimal,
    working_capital_turnover: Decimal | None,
    max_daily_units_by_hours: int | None,
    capacity_cap_exceeded: bool,
) -> FinanceScenarioOutput:
    wastage_pct = to_decimal(inp.wastage_percent)
    unit_wastage = quantize_inr(unit_cost * (wastage_pct / ONE_HUNDRED))
    unit_contribution = quantize_inr(price - unit_cost - unit_wastage)
    margin_pct_res = safe_divide(unit_contribution * ONE_HUNDRED, price)
    gross_margin_pct = margin_pct_res.value if not margin_pct_res.divided_by_zero else None

    if unit_contribution > ZERO:
        if fixed_overhead == ZERO:
            break_even_units = 1
        else:
            break_even_units = int(math.ceil(fixed_overhead / unit_contribution))
        break_even_achievable = True
    else:
        break_even_units = None
        break_even_achievable = False

    hourly_div = safe_divide(actual_profit, hours)
    hourly_earnings = hourly_div.value
    zero_hour_guard = hourly_div.divided_by_zero

    imputed_labour = quantize_inr(hours * imputed_wage)
    profit_after_labour = quantize_inr(actual_profit - imputed_labour)
    exceeds_business_limit = working_capital_needed > biz_limit

    estimated_monthly_profit = quantize_inr(actual_profit * Decimal("26"))
    high_debt_risk = monthly_emi > ZERO and (
        estimated_monthly_profit <= ZERO
        or monthly_emi > quantize_inr(estimated_monthly_profit * Decimal("0.40"))
    )

    return FinanceScenarioOutput(
        fulfilled_meals=fulfilled_units,
        effective_unit_ingredient_cost_inr=unit_cost,
        unit_contribution_margin_inr=unit_contribution,
        gross_margin_percent=gross_margin_pct,
        revenue_inr=revenue,
        ingredient_cost_inr=effective_direct_cost,
        wastage_cost_inr=wastage_cost,
        committed_cancellation_loss_inr=committed_loss,
        fixed_overhead_inr=fixed_overhead,
        total_operating_cost_inr=total_operating_cost,
        actual_profit_inr=actual_profit,
        cash_on_hand_inr=cash_on_hand,
        customer_advances_liability_inr=advances,
        credit_receivables_inr=credit_sales,
        owner_draw_inr=owner_draw,
        working_capital_needed_inr=working_capital_needed,
        exceeds_business_limit=exceeds_business_limit,
        break_even_meals=break_even_units,
        break_even_achievable=break_even_achievable,
        founder_hours_per_day=hours,
        hourly_earnings_inr=hourly_earnings,
        zero_hour_guard_triggered=zero_hour_guard,
        imputed_founder_labour_cost_inr=imputed_labour,
        profit_after_founder_labour_inr=profit_after_labour,
        shocked_plus_20_unit_cost_inr=shock_20_unit,
        shocked_plus_20_profit_inr=shock_20_profit,
        high_debt_risk=high_debt_risk,
        proposed_monthly_emi_inr=monthly_emi,
        estimated_monthly_profit_inr=estimated_monthly_profit,
        cancellation_mode=cancellation_mode,
        economic_archetype=archetype,
        business_category=inp.business_category,
        unit_label=inp.unit_label,
        fulfilled_units=fulfilled_units,
        break_even_units=break_even_units,
        supplier_credit_payable_inr=supplier_credit,
        working_capital_turnover=working_capital_turnover,
        max_daily_units_by_hours=max_daily_units_by_hours,
        capacity_cap_exceeded=capacity_cap_exceeded,
    )


def calculate_make_to_order(inp: FinanceScenarioInput) -> FinanceScenarioOutput:
    """Archetype 1: Make-to-order (Food, Tailoring, Crafts) with BOM & committed loss."""
    hours = _validate_base_inputs(inp)
    price = quantize_inr(inp.selling_price_per_meal_inr)
    base_unit_cost = quantize_inr(inp.ingredient_cost_per_meal_inr)
    shock_pct = to_decimal(inp.ingredient_cost_shock_percent)
    wastage_pct = to_decimal(inp.wastage_percent)
    fixed_overhead = quantize_inr(inp.fixed_daily_overhead_inr)
    advances = quantize_inr(inp.customer_advances_inr)
    credit_sales = quantize_inr(inp.credit_sales_unpaid_inr)
    owner_draw = quantize_inr(inp.owner_draw_inr)
    recoverable = quantize_inr(inp.recoverable_ingredient_value_inr)
    supplier_credit = quantize_inr(inp.supplier_credit_payable_inr)
    imputed_wage = quantize_inr(inp.imputed_founder_hourly_wage_inr)
    monthly_emi = quantize_inr(inp.proposed_monthly_emi_inr)
    biz_limit = quantize_inr(inp.business_limit_inr)

    shock_multiplier = Decimal("1") + (shock_pct / ONE_HUNDRED)
    unit_cost = quantize_inr(base_unit_cost * shock_multiplier)

    fulfilled_units = inp.daily_meals - inp.cancelled_orders
    revenue = quantize_inr(price * Decimal(fulfilled_units))

    if inp.cancelled_orders == 0:
        cancellation_mode = "none"
        billed_units = inp.daily_meals
        committed_loss = ZERO
    elif inp.ingredients_already_purchased:
        cancellation_mode = "post_shop_committed"
        billed_units = inp.daily_meals
        raw_cancelled_cost = quantize_inr(unit_cost * Decimal(inp.cancelled_orders))
        committed_loss = quantize_inr(max(ZERO, raw_cancelled_cost - recoverable))
    else:
        cancellation_mode = "pre_shop_recoverable"
        billed_units = fulfilled_units
        committed_loss = ZERO

    raw_material_spend = quantize_inr(unit_cost * Decimal(billed_units))
    effective_material_cost = (
        quantize_inr(max(ZERO, raw_material_spend - recoverable))
        if inp.ingredients_already_purchased and inp.cancelled_orders > 0
        else raw_material_spend
    )

    wastage_cost = quantize_inr(effective_material_cost * (wastage_pct / ONE_HUNDRED))
    total_operating_cost = quantize_inr(effective_material_cost + wastage_cost + fixed_overhead)
    actual_profit = quantize_inr(revenue - total_operating_cost)

    cash_from_sales = quantize_inr(revenue - credit_sales)
    cash_on_hand = quantize_inr(
        cash_from_sales + advances - total_operating_cost - owner_draw + supplier_credit
    )

    shock_20_unit = quantize_inr(base_unit_cost * Decimal("1.20"))
    shock_20_ing = quantize_inr(shock_20_unit * Decimal(billed_units))
    if inp.ingredients_already_purchased and inp.cancelled_orders > 0:
        shock_20_ing = quantize_inr(max(ZERO, shock_20_ing - recoverable))
    shock_20_waste = quantize_inr(shock_20_ing * (wastage_pct / ONE_HUNDRED))
    shock_20_profit = quantize_inr(revenue - (shock_20_ing + shock_20_waste + fixed_overhead))

    working_capital_needed = quantize_inr(
        max(ZERO, effective_material_cost + fixed_overhead - supplier_credit)
    )

    return _build_common_output(
        inp=inp,
        archetype="make_to_order",
        price=price,
        base_unit_cost=base_unit_cost,
        unit_cost=unit_cost,
        fulfilled_units=fulfilled_units,
        revenue=revenue,
        effective_direct_cost=effective_material_cost,
        wastage_cost=wastage_cost,
        committed_loss=committed_loss,
        fixed_overhead=fixed_overhead,
        total_operating_cost=total_operating_cost,
        actual_profit=actual_profit,
        cash_on_hand=cash_on_hand,
        working_capital_needed=working_capital_needed,
        shock_20_unit=shock_20_unit,
        shock_20_profit=shock_20_profit,
        cancellation_mode=cancellation_mode,
        hours=hours,
        advances=advances,
        credit_sales=credit_sales,
        owner_draw=owner_draw,
        supplier_credit=supplier_credit,
        imputed_wage=imputed_wage,
        monthly_emi=monthly_emi,
        biz_limit=biz_limit,
        working_capital_turnover=None,
        max_daily_units_by_hours=None,
        capacity_cap_exceeded=False,
    )


def calculate_buy_resell(inp: FinanceScenarioInput) -> FinanceScenarioOutput:
    """Archetype 2: Buy-and-resell (Kirana, Retail, Street Vending).

    Focuses on wholesale purchase cost, unsold/spoilage wastage, working-capital turnover,
    and supplier credit offset.
    """
    hours = _validate_base_inputs(inp)
    price = quantize_inr(inp.selling_price_per_meal_inr)
    base_wholesale_cost = quantize_inr(inp.ingredient_cost_per_meal_inr)
    shock_pct = to_decimal(inp.ingredient_cost_shock_percent)
    wastage_pct = to_decimal(inp.wastage_percent)
    fixed_overhead = quantize_inr(inp.fixed_daily_overhead_inr)
    advances = quantize_inr(inp.customer_advances_inr)
    credit_sales = quantize_inr(inp.credit_sales_unpaid_inr)
    owner_draw = quantize_inr(inp.owner_draw_inr)
    recoverable = quantize_inr(inp.recoverable_ingredient_value_inr)
    supplier_credit = quantize_inr(inp.supplier_credit_payable_inr)
    imputed_wage = quantize_inr(inp.imputed_founder_hourly_wage_inr)
    monthly_emi = quantize_inr(inp.proposed_monthly_emi_inr)
    biz_limit = quantize_inr(inp.business_limit_inr)

    shock_multiplier = Decimal("1") + (shock_pct / ONE_HUNDRED)
    unit_cost = quantize_inr(base_wholesale_cost * shock_multiplier)

    fulfilled_units = inp.daily_meals - inp.cancelled_orders
    revenue = quantize_inr(price * Decimal(fulfilled_units))

    # Purchased inventory for planned shelf volume; unsold/cancelled shelf stock incurs spoilage
    stocked_units = inp.daily_meals if inp.ingredients_already_purchased else fulfilled_units
    cancellation_mode = (
        "none"
        if inp.cancelled_orders == 0
        else (
            "post_shop_committed"
            if inp.ingredients_already_purchased
            else "pre_shop_recoverable"
        )
    )
    committed_loss = (
        quantize_inr(
            max(ZERO, quantize_inr(unit_cost * Decimal(inp.cancelled_orders)) - recoverable)
        )
        if inp.cancelled_orders > 0 and inp.ingredients_already_purchased
        else ZERO
    )

    wholesale_outlay = quantize_inr(unit_cost * Decimal(stocked_units))
    effective_wholesale = (
        quantize_inr(max(ZERO, wholesale_outlay - recoverable))
        if inp.cancelled_orders > 0 and inp.ingredients_already_purchased
        else wholesale_outlay
    )
    wastage_cost = quantize_inr(effective_wholesale * (wastage_pct / ONE_HUNDRED))
    total_operating_cost = quantize_inr(effective_wholesale + wastage_cost + fixed_overhead)
    actual_profit = quantize_inr(revenue - total_operating_cost)

    cash_from_sales = quantize_inr(revenue - credit_sales)
    cash_on_hand = quantize_inr(
        cash_from_sales + advances - total_operating_cost - owner_draw + supplier_credit
    )

    working_capital_needed = quantize_inr(
        max(ZERO, effective_wholesale + fixed_overhead - supplier_credit)
    )
    turnover_res = safe_divide(revenue, working_capital_needed)
    wc_turnover = turnover_res.value if not turnover_res.divided_by_zero else None

    shock_20_unit = quantize_inr(base_wholesale_cost * Decimal("1.20"))
    shock_20_outlay_raw = quantize_inr(shock_20_unit * Decimal(stocked_units))
    shock_20_outlay = (
        quantize_inr(max(ZERO, shock_20_outlay_raw - recoverable))
        if inp.cancelled_orders > 0 and inp.ingredients_already_purchased
        else shock_20_outlay_raw
    )
    shock_20_waste = quantize_inr(shock_20_outlay * (wastage_pct / ONE_HUNDRED))
    shock_20_profit = quantize_inr(revenue - (shock_20_outlay + shock_20_waste + fixed_overhead))

    return _build_common_output(
        inp=inp,
        archetype="buy_resell",
        price=price,
        base_unit_cost=base_wholesale_cost,
        unit_cost=unit_cost,
        fulfilled_units=fulfilled_units,
        revenue=revenue,
        effective_direct_cost=effective_wholesale,
        wastage_cost=wastage_cost,
        committed_loss=committed_loss,
        fixed_overhead=fixed_overhead,
        total_operating_cost=total_operating_cost,
        actual_profit=actual_profit,
        cash_on_hand=cash_on_hand,
        working_capital_needed=working_capital_needed,
        shock_20_unit=shock_20_unit,
        shock_20_profit=shock_20_profit,
        cancellation_mode=cancellation_mode,
        hours=hours,
        advances=advances,
        credit_sales=credit_sales,
        owner_draw=owner_draw,
        supplier_credit=supplier_credit,
        imputed_wage=imputed_wage,
        monthly_emi=monthly_emi,
        biz_limit=biz_limit,
        working_capital_turnover=wc_turnover,
        max_daily_units_by_hours=None,
        capacity_cap_exceeded=False,
    )


def calculate_service_time(inp: FinanceScenarioInput) -> FinanceScenarioOutput:
    """Archetype 3: Service & Time (Tuition, Care, Beauty, Repair, Custom).

    Strictly capped by daily hours (`hours / hours_per_unit`), foregrounding hourly pay.
    """
    hours = _validate_base_inputs(inp)
    price = quantize_inr(inp.selling_price_per_meal_inr)
    base_consumable_cost = quantize_inr(inp.ingredient_cost_per_meal_inr)
    shock_pct = to_decimal(inp.ingredient_cost_shock_percent)
    wastage_pct = to_decimal(inp.wastage_percent)
    fixed_overhead = quantize_inr(inp.fixed_daily_overhead_inr)
    advances = quantize_inr(inp.customer_advances_inr)
    credit_sales = quantize_inr(inp.credit_sales_unpaid_inr)
    owner_draw = quantize_inr(inp.owner_draw_inr)
    recoverable = quantize_inr(inp.recoverable_ingredient_value_inr)
    supplier_credit = quantize_inr(inp.supplier_credit_payable_inr)
    imputed_wage = quantize_inr(inp.imputed_founder_hourly_wage_inr)
    monthly_emi = quantize_inr(inp.proposed_monthly_emi_inr)
    biz_limit = quantize_inr(inp.business_limit_inr)
    hours_per_unit = to_decimal(inp.hours_per_unit)
    if not hours_per_unit.is_finite() or hours_per_unit <= ZERO:
        raise ValueError("hours_per_unit must be finite and positive for a time-based service.")

    # Zero available hours is a known zero capacity, not unrestricted capacity.
    requested_fulfilled = inp.daily_meals - inp.cancelled_orders
    max_units_cap = int(hours // hours_per_unit)
    capacity_exceeded = requested_fulfilled > max_units_cap
    fulfilled_units = min(requested_fulfilled, max_units_cap)

    shock_multiplier = Decimal("1") + (shock_pct / ONE_HUNDRED)
    unit_cost = quantize_inr(base_consumable_cost * shock_multiplier)
    revenue = quantize_inr(price * Decimal(fulfilled_units))

    billed_units = (
        inp.daily_meals
        if inp.cancelled_orders > 0 and inp.ingredients_already_purchased
        else fulfilled_units
    )
    cancellation_mode = (
        "none"
        if inp.cancelled_orders == 0
        else (
            "post_shop_committed"
            if inp.ingredients_already_purchased
            else "pre_shop_recoverable"
        )
    )
    committed_loss = (
        quantize_inr(
            max(ZERO, quantize_inr(unit_cost * Decimal(inp.cancelled_orders)) - recoverable)
        )
        if inp.cancelled_orders > 0 and inp.ingredients_already_purchased
        else ZERO
    )

    consumable_cost = quantize_inr(unit_cost * Decimal(billed_units))
    wastage_cost = quantize_inr(consumable_cost * (wastage_pct / ONE_HUNDRED))
    total_operating_cost = quantize_inr(consumable_cost + wastage_cost + fixed_overhead)
    actual_profit = quantize_inr(revenue - total_operating_cost)

    cash_from_sales = quantize_inr(revenue - credit_sales)
    cash_on_hand = quantize_inr(
        cash_from_sales + advances - total_operating_cost - owner_draw + supplier_credit
    )
    working_capital_needed = quantize_inr(
        max(ZERO, consumable_cost + fixed_overhead - supplier_credit)
    )

    shock_20_unit = quantize_inr(base_consumable_cost * Decimal("1.20"))
    shock_20_cons = quantize_inr(shock_20_unit * Decimal(billed_units))
    shock_20_waste = quantize_inr(shock_20_cons * (wastage_pct / ONE_HUNDRED))
    shock_20_profit = quantize_inr(revenue - (shock_20_cons + shock_20_waste + fixed_overhead))

    return _build_common_output(
        inp=inp,
        archetype="service_time",
        price=price,
        base_unit_cost=base_consumable_cost,
        unit_cost=unit_cost,
        fulfilled_units=fulfilled_units,
        revenue=revenue,
        effective_direct_cost=consumable_cost,
        wastage_cost=wastage_cost,
        committed_loss=committed_loss,
        fixed_overhead=fixed_overhead,
        total_operating_cost=total_operating_cost,
        actual_profit=actual_profit,
        cash_on_hand=cash_on_hand,
        working_capital_needed=working_capital_needed,
        shock_20_unit=shock_20_unit,
        shock_20_profit=shock_20_profit,
        cancellation_mode=cancellation_mode,
        hours=hours,
        advances=advances,
        credit_sales=credit_sales,
        owner_draw=owner_draw,
        supplier_credit=supplier_credit,
        imputed_wage=imputed_wage,
        monthly_emi=monthly_emi,
        biz_limit=biz_limit,
        working_capital_turnover=None,
        max_daily_units_by_hours=max_units_cap,
        capacity_cap_exceeded=capacity_exceeded,
    )


def calculate_financial_scenario(inp: FinanceScenarioInput) -> FinanceScenarioOutput:
    """Dispatch deterministically to the founder's active economic archetype."""
    archetype = (inp.economic_archetype or "make_to_order").strip().lower()
    if archetype == "buy_resell":
        return calculate_buy_resell(inp)
    if archetype == "service_time":
        return calculate_service_time(inp)
    return calculate_make_to_order(inp)
