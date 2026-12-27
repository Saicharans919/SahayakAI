"""Only synthetic row inputs and registered read-route in-process checks; never contact or update a debtor."""
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import ops
from app.core import security
from app.core.exceptions import register_exception_handlers
from app.core.reviewed_transport import install_reviewed_transport
from app.services.finance.credit_read_projection import (
    CreditBasisUnclear,
    credit_rows_statement,
    project_credit_rows,
)

uid=lambda n:UUID(int=n)
OWNER=uid(300)
NOW=datetime(2032,2,29,5,30,tzinfo=UTC)
def row(i,typ="udhaar_sale",n="500.00",**patch):
    d=dict(id=uid(i),founder_id=OWNER,operation_id="synthetic-credit-"+str(i),txn_type=typ,committed_status="committed",
        amount=Decimal(n),currency="INR",order_id=uid(50),is_udhaar=True,counterparty_label="Same synthetic name",
        udhaar_settled_for_txn_id=None,reverses_txn_id=None,created_at=NOW)
    d.update(patch);return SimpleNamespace(**d)
def pay(i=2,parent=1,n="120.00",**patch):
    return row(i,"udhaar_settlement",n,udhaar_settled_for_txn_id=uid(parent),**patch)
def undo(i=3,parent=2,n="120.00",**patch):
    d=dict(committed_status="reversed",is_udhaar=False,reverses_txn_id=uid(parent));d.update(patch)
    return row(i,"reversal",n,**d)
def render(rows):
    return {x.id:(a,b) for x,a,b in project_credit_rows(OWNER,rows)}
@pytest.mark.parametrize("records",[[row(1),pay(),undo()],[undo(),row(1),pay()],[pay(),undo(),row(1)]])
def test_void_receipt_not_deducted_even_with_normal_non_credit_reversal_flag(records):
    assert render(records)=={uid(1):(Decimal("0"),Decimal("500.00"))}
def test_same_looking_sales_do_not_share_a_payment_void_and_zero_keeps_identity():
    r=render([row(1),row(4),pay(),pay(6,4,"500"),undo(),row(9,n="0.01")])
    assert r=={uid(1):(0,500),uid(4):(500,0),uid(9):(0,Decimal("0.01"))}
def test_original_voided_sale_and_voided_attached_payment_do_not_remain_in_summary():
    assert render([row(1),undo(5,1,"500")])=={}
    assert render([undo(5,1,"500"),pay(),undo(),row(1),row(8,n="42")])=={uid(8):(0,42)}
def test_multiple_active_payments_and_identical_amount_are_not_deduplicated_without_a_link():
    assert render([row(1),pay(),pay(4),undo(),pay(5,n="50.01")])=={uid(1):(Decimal("170.01"),Decimal("329.99"))}
@pytest.mark.parametrize("rows",[
    [row(1),pay(n="500.01")],[row(1),pay(),undo(5,1,"500")],[row(1),pay(),undo(),undo(4)],
    [row(1),pay(parent=20)],[row(1),row(4,"udhaar_settlement","10")],[row(1),pay(),undo(n="119")],
    [row(1),pay(),undo(order_id=uid(99))],[row(1),pay(order_id=uid(99))],
    [row(1),pay(founder_id=uid(4))],[row(1),pay(),undo(committed_status="committed")],
    [row(1),pay(committed_status="recoverable")],[row(1,currency="USD")],
    [row(1,n="0.001")],[row(1,n="Infinity")],[row(1,n="NaN")],[row(1,n="0")],
    [row(1,is_udhaar=False)],[row(1),pay(),undo(),undo(8,3)],
    [row(1),pay(operation_id="synthetic-credit-1")],[row(1),row(1)],
    [row(1),undo(2,98,"500",is_udhaar=True)], [row(1,created_at=datetime(2032,2,29))],
    [row(1),pay(created_at=datetime(2031,2,28,tzinfo=UTC))],
    [row(1),pay(),undo(created_at=datetime(2031,2,28,tzinfo=UTC))],[row(1),pay(currency="USD")],[row(1),pay(),undo(founder_id=uid(2))],
    [row(1,udhaar_settled_for_txn_id=uid(8))],[row(1),pay(reverses_txn_id=uid(4))],
    [row(1),row(9,"expense","5",udhaar_settled_for_txn_id=uid(1))]])
def test_incomplete_or_contradictory_history_never_produces_positive_or_zero_due(rows):
    with pytest.raises(CreditBasisUnclear):render(rows)
def test_sql_statement_uses_owner_bound_ids_and_reversal_edges_not_notes_or_customer_names_to_join():
    q=str(credit_rows_statement(OWNER).compile(dialect=postgresql.dialect()))
    assert "owner_credit_candidates AS" in q and "owner_credit_edges AS" in q
    assert q.count("transactions.founder_id =")>=3 and q.count("transactions.reverses_txn_id IN")>=2
    assert "transactions.note" not in q and "counterparty_label =" not in q

@pytest.mark.asyncio
async def test_registered_get_locked_fields_headers_rejection_and_existing_scope(monkeypatch):
    app=FastAPI();app.include_router(ops.router,prefix="/v1");register_exception_handlers(app)
    origin="http://approved.example";install_reviewed_transport(app,[origin])
    rows=[row(1),pay(),undo(),row(4),pay(6,4,"120")];reads=[]
    @asynccontextmanager
    async def tx(founder):
        assert founder==OWNER
        class Session:
            async def execute(self,statement):
                reads.append(str(statement));return SimpleNamespace(all=lambda:rows.copy())
        yield Session()
    async def founder(s,owner):
        assert owner==OWNER;return SimpleNamespace(preferred_language="en")
    monkeypatch.setattr(ops,"founder_rls_transaction",tx);monkeypatch.setattr(ops,"ensure_founder_exists_in_tx",founder)
    monkeypatch.setattr(ops,"require_feature",lambda k: None)
    app.dependency_overrides[ops.get_current_founder_id]=lambda: OWNER
    async with AsyncClient(transport=ASGITransport(app=app),base_url="http://in-process.test") as client:
        path="/v1/ops/udhaar";headers={"Origin":origin}
        r=await client.get(path,headers=headers);assert r.status_code==200, r.text
        assert r.headers["cache-control"]=="private, no-store" and r.headers["x-sahayak-credit-basis"]=="owner-linked-reversals-v1"
        assert "x-sahayak-credit-basis" in r.headers["access-control-expose-headers"].lower()
        a=r.json();assert set(a)=={"total_owed_to_me_inr","open_accounts_count","entries"} and Decimal(a["total_owed_to_me_inr"])==880
        assert a["open_accounts_count"]==2 and len(a["entries"])==2
        assert {e["txn_id"]:Decimal(e["outstanding_inr"]) for e in a["entries"]}=={str(uid(1)):500,str(uid(4)):380}
        assert all(e["needs_review"] is False and Decimal(e["over_settled_discrepancy_inr"])==0 and e["whatsapp_reminder_text"]=="" for e in a["entries"])
        assert not any(name in r.text for name in ("synthetic-credit-","committed_status","reverses_txn_id"))
        rows[:]=[row(1),pay(n="500"),row(8,n="12",counterparty_label=None)]
        r=await client.get(path);assert r.status_code==200;assert r.json()["open_accounts_count"]==1
        assert all(e["whatsapp_reminder_text"]=="" for e in r.json()["entries"])
        rows[:]=[row(1),row(4),pay(),pay(6,4,"120")];r=await client.get(path)
        assert r.json()["open_accounts_count"]==2 and Decimal(r.json()["total_owed_to_me_inr"])==760
        rows[:]=[row(1),pay(n="530")];r=await client.get(path,headers=headers)
        assert r.status_code==409 and "UDHAAR_BALANCE_REVIEW_REQUIRED" in r.text and "x-sahayak-credit-basis" not in r.headers
        assert r.headers["cache-control"]=="private, no-store" and "entries" not in r.json() and "whatsapp" not in r.text
        rows.clear();r=await client.get(path,headers={"Origin":"http://elsewhere.example"})
        assert r.status_code==200 and not r.headers.get("access-control-allow-origin")
        assert r.json()["open_accounts_count"]==0 and Decimal(r.json()["total_owed_to_me_inr"])==0
        count=len(reads);app.dependency_overrides.pop(ops.get_current_founder_id)
        r=await client.get(path);assert r.status_code==401 and len(reads)==count and r.headers["cache-control"]=="private, no-store"
        # Exercise the existing dependency's cookie-only selection on the registered route;
        # only the cookie authenticator is synthetic, never a real session or database.
        monkeypatch.setattr(security,"get_settings",lambda:SimpleNamespace(require_cookie_session_auth=True, revocation_barrier_required=False))
        cookies=[]
        async def authenticate_cookie(request,token):
            cookies.append(token);assert token=="fictional-cookie";return OWNER
        monkeypatch.setattr(security,"_authenticate_cookie_session",authenticate_cookie)
        r=await client.get(path,headers={"Cookie":f"{security.SESSION_COOKIE_NAME}=fictional-cookie"})
        assert r.status_code==200 and cookies==["fictional-cookie"] and len(reads)==count+1
        assert r.headers["x-sahayak-credit-basis"]=="owner-linked-reversals-v1"
        r=await client.get(path,headers={"Authorization":"Bearer fictional-bearer"})
        assert r.status_code==401 and len(reads)==count+1
