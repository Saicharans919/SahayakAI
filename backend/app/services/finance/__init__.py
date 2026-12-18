"""PURE Python Decimal finance engine.

HARD BOUNDARY RULE (enforced by automated AST CI test):
Zero LLM SDKs, zero network clients, zero gateways imports, and zero floating-point
currency arithmetic are permitted anywhere inside `app.services.finance`.
"""

from app.services.finance.decimal_utils import (
    ONE_HUNDRED,
    ZERO,
    CapitalReserveImpact,
    SafeDivisionResult,
    check_capital_reserve_impact,
    compute_business_limit,
    quantize_inr,
    safe_divide,
    to_decimal,
)
from app.services.finance.engine import (
    FinanceScenarioInput,
    FinanceScenarioOutput,
    calculate_financial_scenario,
)
from app.services.finance.guard import (
    build_bilingual_finance_explanation,
    guard_narrative_against_llm_math,
)

__all__ = [
    "CapitalReserveImpact",
    "FinanceScenarioInput",
    "FinanceScenarioOutput",
    "ONE_HUNDRED",
    "SafeDivisionResult",
    "ZERO",
    "build_bilingual_finance_explanation",
    "calculate_financial_scenario",
    "check_capital_reserve_impact",
    "compute_business_limit",
    "guard_narrative_against_llm_math",
    "quantize_inr",
    "safe_divide",
    "to_decimal",
]
