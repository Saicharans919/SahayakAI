"""Exact ratio for one explicitly matched material; no account-wide recipe or purchase authority."""
import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal
from fractions import Fraction

from app.schemas.reviewed_material import ReviewedMaterialRequest, ReviewedMaterialResponse


class MaterialHold(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class OutputLine:
    name: str|None
    unit: str|None
    qty: str|None


@dataclass(frozen=True, slots=True)
class MaterialRow:
    name: str|None
    unit: str|None
    recorded: Decimal|None


_AMOUNT = re.compile(r"(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,3})?",re.ASCII)
# Only explicitly specified physical measurement units admit a fractional amount.
# No conversion or semantic match (including between weight and volume).
_MEASURED = frozenset({"kg","g","L","mL","ml","m","cm","m²"})


def literal(s,limit):
    return isinstance(s,str) and 0<len(s)<=limit and s==s.strip() and all(unicodedata.category(c) not in {"Cc","Cf","Cs"} for c in s)


def amount(s):
    if not isinstance(s,str) or not _AMOUNT.fullmatch(s):return None
    return Fraction(s)


def display(v:Fraction) -> str:
    # A residual below the display precision must never be rounded into 'enough'.
    scaled=v*1000000
    if scaled.denominator!=1:raise MaterialHold("SHOPPING_RECIPE_PRECISION")
    units,tail=divmod(scaled.numerator,1000000)
    return (str(units)+"."+str(tail).zfill(6)).rstrip("0").rstrip(".")


def reviewed_material(req:ReviewedMaterialRequest, line:OutputLine, stock:MaterialRow)->ReviewedMaterialResponse:
    recipe=req.recipe
    if not literal(line.name,160) or not literal(line.unit,30):raise MaterialHold("SHOPPING_OUTPUT_REVIEW")
    if not literal(stock.name,120) or not literal(stock.unit,30):raise MaterialHold("SHOPPING_MATERIAL_REVIEW")
    if recipe.output_unit!=line.unit or recipe.material_unit!=stock.unit:raise MaterialHold("SHOPPING_RECIPE_UNIT_REVIEW")
    qty=amount(line.qty)
    if qty is None:raise MaterialHold("SHOPPING_OUTPUT_REVIEW")
    if qty==0:raise MaterialHold("SHOPPING_OUTPUT_ZERO")
    per=amount(recipe.material_quantity); unit_basis=amount(recipe.output_quantity)
    if unit_basis is None or unit_basis<=0 or per is None:raise MaterialHold("SHOPPING_RECIPE_REVIEW")
    if (line.unit not in _MEASURED and (qty.denominator!=1 or unit_basis.denominator!=1)) or (
            stock.unit not in _MEASURED and per.denominator!=1):
        raise MaterialHold("SHOPPING_RECIPE_UNIT_REVIEW")
    required=qty*per/unit_basis
    if stock.unit not in _MEASURED and required.denominator!=1:raise MaterialHold("SHOPPING_RECIPE_PRECISION")
    total=display(required)
    on_hand=amount(str(stock.recorded)) if type(stock.recorded) is Decimal else None
    if on_hand is not None and stock.unit not in _MEASURED and on_hand.denominator!=1:on_hand=None
    return ReviewedMaterialResponse(order_id=req.order_id,order_version=req.order_version,line_index=req.line_index,
        stock_id=req.stock_id,stock_version=req.stock_version,work_day=req.work_day,output_item=line.name,output_unit=line.unit,
        output_quantity=display(qty),material=stock.name,material_unit=stock.unit,recipe_material_quantity=display(per),
        recipe_output_quantity=display(unit_basis),required_material=total,last_recorded_on_hand=display(on_hand) if on_hand is not None else None,
        conditional_shortfall=display(max(Fraction(0),required-on_hand)) if on_hand is not None else None,
        stock_basis="last_recorded_not_a_physical_count" if on_hand is not None else "unknown")
