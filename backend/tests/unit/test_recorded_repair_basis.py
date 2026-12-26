"""Local deterministic generation and an actual read-only registered ASGI route, no database."""
import re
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
from app.services.compiler.plan_repair import (
    build_plan_repair_tasks,
    build_plan_repair_tasks_hi,
    historical_repair_titles,
)

PRE="order_cancellation_pre_shop"
POST="order_cancellation_post_shop"

def generated(event,ctx):
    p=build_plan_repair_tasks(event,ctx)
    return [tuple(row) for row in zip(*p)]+[tuple(build_plan_repair_tasks_hi(event,ctx))]


@pytest.mark.parametrize("event",[PRE,POST])
@pytest.mark.parametrize(("ctx","orders","money"), [
    ({},None,None),({"cancelled_orders":0,"loss_inr":0},"0","0.00"),
    ({"cancelled_orders":2,"loss_inr":"37"},"2","37.00"),({"cancelled_orders":2},"2",None),
    ({"loss_inr":Decimal("37.01")},None,"37.01"),({"cancelled_orders":False,"loss_inr":True},None,None),
    ({"cancelled_orders":3.5,"loss_inr":"0.001"},None,None),({"cancelled_orders":-4,"loss_inr":"-9"},None,None),
    ({"cancelled_orders":22,"loss_inr":"NaN","business_category":"food"},"22",None),
    ({"cancelled_orders":"2","loss_inr":"37.01"},"2","37.01"),({"loss_inr":10**5000},None,None),
    ({"loss_inr":"1e2","fallback_name":"PRIVATE LABEL"},None,None)])
def test_counts_and_amounts_are_separate_conditional_inputs(event,ctx,orders,money):
    languages=generated(event,ctx)
    for count,loss,next_check in languages:
        assert re.findall(r"[0-9]+",count)==([] if orders is None else [orders])
        assert re.findall(r"[0-9]+[.][0-9]{2}",loss)==([] if money is None else [money])
        assert not re.search("[0-9]",next_check) and "PRIVATE LABEL" not in repr((count,loss,next_check))
    te,en,hi=languages
    assert all(any("ఀ"<=c<="౿" for c in t) for t in te)
    assert all(any("ऀ"<=c<="ॿ" for c in t) for t in hi)
    if orders is not None: assert "orders" in en[0] and "item quantity" in en[0]
    if money is not None: assert "not money recovered or due" in en[1]
    else:assert "unknown" in en[1]


@pytest.mark.parametrize("event", [PRE,POST,"cost_shock_20","referral_unresolved","legacy_trigger"])
def test_unproved_contacts_demand_money_and_inventory_are_not_created(event):
    every=generated(event,{"fallback_name":"UNCONFIRMED PERSON","business_category":"tailoring"})
    assert all(not re.search("[0-9]",x) and "UNCONFIRMED" not in x for lang in every for x in lang)
    assert all(len(lang)==3 for lang in every)
    for rank in (1,2,3):
        for title in historical_repair_titles(event,rank):
            assert not re.search("[0-9]",title)


@pytest.mark.asyncio
async def test_existing_signed_read_uses_only_one_owner_scoped_select_and_no_historic_prose(monkeypatch):
    current_date=date(2026,12,20);owner=UUID(int=42);writes=[];selects=[]
    rows=[SimpleNamespace(id=UUID(int=i),action_date=current_date,rank=i,trigger_event=POST,status="pending") for i in (1,2,3)]
    # Even signed-in historic data cannot supply figures or permission on an unverified old hint/default.
    for r in rows: r.title_en="4 boxes cancelled, recover 100";r.title_te="LEGACY PRIVATE NAME"
    class FakeDb:
        async def execute(self,statement):
            assert statement.is_select
            sql=statement.compile(dialect=postgresql.dialect())
            assert owner in sql.params.values() and current_date in sql.params.values() and "replaced" in sql.params.values()
            assert set(c.key for c in statement.selected_columns)=={"id","action_date","rank","status","trigger_event"}
            selects.append(str(sql));return SimpleNamespace(all=lambda:rows)
        def add(self,obj):
            writes.append(obj);raise AssertionError("unexpected write")
    @asynccontextmanager
    async def tx(x):
        assert x==owner;yield FakeDb()
    async def forbidden(*a,**kw):raise AssertionError("not part of history read")
    monkeypatch.setattr(ops,"founder_rls_transaction",tx)
    monkeypatch.setattr(ops,"get_active_business_profile_in_tx",forbidden)
    monkeypatch.setattr(ops,"apply_plan_repair_in_tx",forbidden)
    f=FastAPI();f.include_router(ops.router,prefix="/v1");f.dependency_overrides[ops.get_current_founder_id]=lambda:owner
    from app.core.reviewed_transport import install_reviewed_transport
    install_reviewed_transport(f,["https://app.example.invalid"])
    async with AsyncClient(transport=ASGITransport(app=f),base_url="http://synthetic") as client:
        response=await client.get("/v1/ops/daily-actions",params={"action_date":current_date.isoformat()},headers={"Origin":"https://app.example.invalid"})
        assert response.headers["x-sahayak-daily-action-basis"]=="recorded-trigger-rank-only-v1"
        assert response.headers["cache-control"]=="private, no-store"
        allowed={w.strip().lower() for w in response.headers["access-control-expose-headers"].split(",")}
        assert allowed=={"x-sahayak-daily-action-basis","x-sahayak-display-day"}
        assert response.headers["access-control-allow-origin"]=="https://app.example.invalid"
        assert response.status_code==200,response.text;data=response.json()
        assert len(data)==3 and [x["rank"] for x in data]==[1,2,3] and len(selects)==1 and not writes
        for item,r in zip(data,rows):
            assert set(item)=={"id","action_date","rank","title_te","title_en","title_hi","trigger_event","status"}
            assert (item["title_te"],item["title_en"],item["title_hi"])==historical_repair_titles(POST,r.rank)
            assert "PRIVATE" not in str(item) and "boxes" not in str(item) and item["action_date"]==current_date.isoformat()
        untrusted=await client.get("/v1/ops/daily-actions",params={"action_date":current_date.isoformat()},headers={"Origin":"https://untrusted.example.invalid"})
        assert "access-control-allow-origin" not in untrusted.headers and "x-sahayak-daily-action-basis" not in untrusted.headers.get("access-control-expose-headers","").lower()
        del f.dependency_overrides[ops.get_current_founder_id]
        denied=await client.get("/v1/ops/daily-actions",headers={"Origin":"https://app.example.invalid"})
        assert denied.status_code==401 and len(selects)==2
        assert denied.headers["cache-control"]=="private, no-store" and "x-sahayak-daily-action-basis" not in denied.headers
