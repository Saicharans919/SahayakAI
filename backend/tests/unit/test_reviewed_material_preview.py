"""Selected material need, dimension checks and recorded-stock limitations. No database service."""
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import ops
from app.core.exceptions import register_exception_handlers
from app.core.reviewed_transport import install_reviewed_transport
from app.schemas.reviewed_material import ReviewedMaterialRequest
from app.services.compiler.reviewed_material import (
    MaterialHold,
    MaterialRow,
    OutputLine,
    reviewed_material,
)

O,S,F=(UUID(int=n) for n in (181,182,183))
DAY="2026-12-25"
def body():
    return {"basis":"reviewed_material_v1","order_id":str(O),"order_version":2,"line_index":3,"stock_id":str(S),
      "stock_version":7,"work_day":DAY,"recipe":{"output_quantity":"1","output_unit":"kg","material_quantity":"200",
      "material_unit":"g","confirmed_same_output_material_and_site":True}}

def check(qty="0.75",unit="kg",per="200",den="1",mat="g",recorded=Decimal("90"),source_unit=None):
    b=body();b["recipe"].update(output_unit=unit,material_unit=mat,material_quantity=per,output_quantity=den)
    return reviewed_material(ReviewedMaterialRequest.model_validate(b), OutputLine("Trial mixture",source_unit or unit,qty),MaterialRow("Grain",mat,recorded))

@pytest.mark.parametrize(("qty","per","den","stock","required","gap"),[
    ("0.75","200","1","90","150","60"),("0.75","200","1","150","150","0"),
    ("2.5","0.125","1","0.125","0.3125","0.1875"),("0.001","0.001","1","0","0.000001","0.000001"),
    ("1","100","2.5","32","40","8"),("1","0","1","0","0","0")])
def test_confirmed_ratio_exact_for_output_unit_against_historic_on_hand(qty,per,den,stock,required,gap):
    r=check(qty=qty,per=per,den=den,recorded=Decimal(stock))
    assert (r.required_material,r.conditional_shortfall)==(required,gap)
    assert r.recipe_material_quantity==per and r.recipe_output_quantity==den
    assert r.stock_basis=="last_recorded_not_a_physical_count" and r.scope_origin=="selected_owner_records_not_venture_verified"
    assert not r.action_authorized

@pytest.mark.parametrize(("args","code"),[
    ({"qty":None},"SHOPPING_OUTPUT_REVIEW"),({"qty":""},"SHOPPING_OUTPUT_REVIEW"),
    ({"qty":"1.0001"},"SHOPPING_OUTPUT_REVIEW"),({"qty":"0"},"SHOPPING_OUTPUT_ZERO"),
    ({"unit":"pieces","qty":"0.75"},"SHOPPING_RECIPE_UNIT_REVIEW"),({"source_unit":"L"},"SHOPPING_RECIPE_UNIT_REVIEW"),
    ({"per":"0.5","mat":"bolts"},"SHOPPING_RECIPE_UNIT_REVIEW"),({"qty":"1","den":"3","per":"1"},"SHOPPING_RECIPE_PRECISION"),
    ({"qty":"2","per":"1","den":"4","mat":"tins"},"SHOPPING_RECIPE_PRECISION"),
    ({"den":"0"},"SHOPPING_RECIPE_REVIEW")])
def test_hold_has_no_target_unit_guess_or_rounding_to_zero(args,code):
    with pytest.raises(MaterialHold,match=code):check(**args)

@pytest.mark.parametrize("stock",[None,Decimal("NaN"),Decimal("-1"),Decimal("0.0001")])
def test_missing_or_unsupported_stock_does_not_hide_required_amount_or_turn_into_zero(stock):
    r=check(recorded=stock);assert (r.required_material,r.stock_basis,r.last_recorded_on_hand,r.conditional_shortfall)==("150","unknown",None,None)


@pytest.mark.asyncio
async def test_registered_resource_does_not_cross_orders_or_units_and_never_reads_on_legacy_get(monkeypatch):
    calls=[]; live=SimpleNamespace(item="Trial mixture",output_unit="kg",qty="0.750",material_name="Grain",material_unit="g",stock_on_hand=Decimal("90"))
    class Fake:
        async def execute(self,q):
            assert q.is_select
            compiled=q.compile(dialect=postgresql.dialect());sql=str(compiled);params=compiled.params
            assert "orders.founder_id" in sql and "inventory_stock.founder_id" in sql and "orders.record_version" in sql
            assert "inventory_stock.record_version" in sql and "orders.scheduled_for" in sql and "orders.status" in sql
            assert "NOT (EXISTS" in sql and "order_ledger_events.order_id" in sql and "handover_settlement" in params.values()
            assert "per_meal_qty" not in sql and "customer" not in sql and "unit_cost" not in sql
            assert set(c.key for c in q.selected_columns)=={"item","output_unit","qty","material_name","material_unit","stock_on_hand"}
            assert set(("confirmed",F)).issubset(params.values());calls.append(q)
            return SimpleNamespace(one_or_none=lambda:live if all(v in params.values() for v in (2,3,7,S,O,date.fromisoformat(DAY))) else None)
    @asynccontextmanager
    async def tx(owner): assert owner==F; yield Fake()
    monkeypatch.setattr(ops,"founder_rls_transaction",tx)
    app=FastAPI();app.include_router(ops.router,prefix="/v1");register_exception_handlers(app);install_reviewed_transport(app,[])
    app.dependency_overrides[ops.get_current_founder_id]=lambda:F
    path="/v1/ops/shopping-list"
    async with AsyncClient(transport=ASGITransport(app=app),base_url="http://synthetic") as client:
        for params in ({},{"override_meals":"0"},{"override_meals":"50"}):
            held=await client.get(path,params=params)
            assert held.status_code==409 and held.json()["error"]["code"]=="SHOPPING_TARGET_AND_RECIPE_REQUIRED"
            assert held.headers["cache-control"]=="private, no-store" and not calls
        r=await client.post(path,json=body());assert r.status_code==200,r.text
        assert r.json()["required_material"]=="150" and r.json()["conditional_shortfall"]=="60"
        assert r.json()["action_authorized"] is False and r.headers["cache-control"]=="private, no-store"
        assert not any(k in r.json() for k in ("customer_label","confirmed_meals","items","unit_cost","to_buy_qty","available_cash"))
        for diff in ({"order_version":12},{"order_id":str(UUID(int=100))},{"stock_id":str(UUID(int=100))},{"stock_version":99},
                     {"work_day":"2026-12-26"},{"line_index":14}):
            b=body()|diff;r=await client.post(path,json=b)
            assert r.status_code==409 and r.json()["error"]["code"]=="SHOPPING_RECORDS_REVIEW_REQUIRED"
        count=len(calls)
        for key,value in (("confirmed_same_output_material_and_site",False),("confirmed_same_output_material_and_site",1),
                          ("output_quantity","1e3"),("material_quantity","0.0011"),("material_quantity",100)):
            b=body();b["recipe"][key]=value
            assert (await client.post(path,json=b)).status_code==422
        assert len(calls)==count
        del app.dependency_overrides[ops.get_current_founder_id]
        assert (await client.post(path,json=body())).status_code==401 and len(calls)==count
