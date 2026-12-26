"""Transient, explicitly reviewed material recipe for one selected order line, not an inventory write."""
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Closed(BaseModel):
    model_config=ConfigDict(extra="forbid",frozen=True)


Amount = Annotated[str,Field(strict=True,min_length=1,max_length=13,pattern=r"^(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,3})?$")]
Unit = Annotated[str,Field(strict=True,min_length=1,max_length=30)]
Version=Annotated[int,Field(strict=True,ge=1,le=2147483647)]


class SelectedMaterialRecipe(Closed):
    output_quantity: Amount
    output_unit: Unit
    material_quantity: Amount
    material_unit: Unit
    confirmed_same_output_material_and_site: Literal[True]

    @field_validator("confirmed_same_output_material_and_site",mode="before")
    @classmethod
    def explicit_confirmation(cls,value):
        if value is not True:raise ValueError("Explicit review required.")
        return value


class ReviewedMaterialRequest(Closed):
    basis: Literal["reviewed_material_v1"]
    order_id: UUID
    order_version: Version
    line_index: Annotated[int,Field(strict=True,ge=0,le=499)]
    stock_id: UUID
    stock_version: Version
    work_day: date
    recipe: SelectedMaterialRecipe

    @field_validator("work_day",mode="before")
    @classmethod
    def civil_date(cls,value):
        if type(value) is not str or len(value)!=10 or date.fromisoformat(value).isoformat()!=value:
            raise ValueError("An exact business date is required.")
        return value


class ReviewedMaterialResponse(Closed):
    basis: Literal["reviewed_material_v1"] = "reviewed_material_v1"
    order_id: UUID
    order_version: int
    line_index: int
    stock_id: UUID
    stock_version: int
    work_day: date
    output_item: str
    output_unit: str
    output_quantity: str
    material: str
    material_unit: str
    recipe_material_quantity: str
    recipe_output_quantity: str
    required_material: str
    last_recorded_on_hand: str | None
    conditional_shortfall: str | None
    source: Literal["founder_confirmed_recipe_for_selected_line"]="founder_confirmed_recipe_for_selected_line"
    scope_origin: Literal["selected_owner_records_not_venture_verified"]="selected_owner_records_not_venture_verified"
    stock_basis: Literal["last_recorded_not_a_physical_count","unknown"]
    action_authorized: Literal[False] = False
