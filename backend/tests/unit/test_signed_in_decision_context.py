"""Registered read-only decision-context route with synthetic owners and no database."""
from contextlib import asynccontextmanager
from copy import deepcopy
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.v1 import finance
from app.core.exceptions import register_exception_handlers

ROUTE = "/v1/finance/decision-context/preview"
OWNER, OTHER, PROFILE, ALT, CAP, OTHER_PROFILE = (UUID(int=n) for n in range(701,707))


def row(owner, pk, name, version, **kwargs):
    return SimpleNamespace(id=pk, founder_id=owner, fact_key=name, superseded_by=None,
        status="confirmed",version=version,witness={"fact_key":name,"version":version},**kwargs)


def profile(owner=OWNER, pk=PROFILE, version=8):
    return row(owner,pk,"business_profile",version,business_category="custom",unit_label="Private unit sentinel",
        economic_archetype="make_to_order",fact_value=None)


def cap(owner=OWNER, amount="15000.00"):
    return row(owner,CAP,"capital_firewall",3,business_category=None,unit_label=None,economic_archetype=None,
        fact_value={"total_savings_inr":amount,"household_reserve_inr":"0.00","business_limit_inr":amount})


def payload(amount=1500001, ref=PROFILE, revision=8):
    return {"expected_profile_basis":{"profile_id":str(ref),"version":revision},
            "proposed_first_lot_upfront_paise":amount}


class Reader:
    def __init__(self, mp):
        self.owner=OWNER
        self.by_owner={OWNER:[profile(),cap()],OTHER:[profile(OTHER,OTHER_PROFILE),cap(OTHER,"0.00")]}
        self.reads=[];self.transactions=[];self.forbidden=[]
        # These owner-level rows deliberately have NO profile/venture attribution.
        self.other_activity_expenses=[{"founder_id":OWNER,"amount":"9000.00"},
                                      {"founder_id":OWNER,"amount":"123.00"}]
        self.app=FastAPI();register_exception_handlers(self.app);self.app.include_router(finance.router,prefix="/v1")
        self.app.dependency_overrides[finance.get_current_founder_id]=lambda:self.owner
        self.app.dependency_overrides[finance.resolve_model_selection]=self.deny
        for name in ("record_pipeline_trace","_project","ensure_founder_exists_in_tx","get_domain_pack","render_prompt"):
            mp.setattr(finance,name,self.deny)
        mp.setattr(finance,"founder_rls_transaction",self.with_owner)
        self.client=AsyncClient(transport=ASGITransport(app=self.app),base_url="http://synthetic")

    def deny(self,*a,**kw):
        self.forbidden.append(True)
        raise AssertionError("No writes, trace, model, scenario, ledger or other reads.")

    add=flush=commit=delete=deny

    @asynccontextmanager
    async def with_owner(self,owner):
        assert owner==self.owner
        self.transactions.append(owner)
        yield self

    async def execute(self,stmt):
        assert stmt.is_select
        cols=[c.key for c in stmt.selected_columns]
        assert cols==["id","founder_id","fact_key","superseded_by","status","version","business_category",
                      "economic_archetype","unit_label","fact_value","witness"]
        dialect=stmt.compile(dialect=postgresql.dialect())
        sql=" ".join(str(dialect).lower().split());params=list(dialect.params.values())
        assert self.owner in params and {"total_savings_inr","household_reserve_inr","business_limit_inr"}<=set(
            x for x in params if isinstance(x,str))
        assert finance.TYPED_CAP_REVIEW_EVENT in params and "business_profile" in params
        assert "left outer join audit_events" in sql and "founder_context.superseded_by is null" in sql
        assert "audit_events.founder_id = founder_context.founder_id" in sql and "audit_events.entity_id = cast(founder_context.id as" in sql
        assert "case when" in sql and "jsonb_build_object" in sql and sql.count("founder_context.fact_value[")==3
        assert "founder_context.fact_value," not in sql and "founder_context.fact_value as" not in sql
        assert all(name not in sql for name in ("transactions","orders","ledger","skills","equipment","offering_name",
                                               "financial_scenarios","contact","for update"))
        self.reads.append((self.owner,sql))
        return SimpleNamespace(all=lambda:list(self.by_owner[self.owner]))

    async def post(self,b):
        return await self.client.post(ROUTE,json=b)


EXPECTED={"profile_basis","proposed_first_lot_upfront_paise","comparison_basis","ceiling_relation",
          "excess_above_ceiling_paise","venture_headroom","available_cash","verified_market_evidence","next_check",
          "action_authorized"}


def check_success(resp,b,relation,excess):
    assert resp.status_code==200,resp.text
    result=resp.json()
    assert set(result)==EXPECTED and result["profile_basis"]==b["expected_profile_basis"]
    assert result["proposed_first_lot_upfront_paise"]==b["proposed_first_lot_upfront_paise"]
    assert result["comparison_basis"]=="owner_business_spending_ceiling_before_expenses_or_allocation"
    assert result["ceiling_relation"]==relation and result["excess_above_ceiling_paise"]==excess
    assert result["venture_headroom"]=="unknown_no_venture_attribution" and result["available_cash"]=="unknown"
    assert result["verified_market_evidence"]=="none_admitted" and result["action_authorized"] is False
    assert result["next_check"]==("check_a_smaller_or_no_spend_first_lot" if excess is not None else "check_funds_set_aside_for_this_venture")
    assert all(x not in resp.text for x in ("Private unit sentinel","household_reserve","total_savings","15000.00",
                                            "unit_label","receipt_id","scenario_id","remaining","fits"))
    return result


@pytest.mark.asyncio
@pytest.mark.parametrize(("amount","relation","excess"),[
    (1500001,"above_owner_ceiling",1),(1500000,"not_above_owner_ceiling_only",None),
    (1499999,"not_above_owner_ceiling_only",None),(0,"not_above_owner_ceiling_only",None),
    (9007199254740991,"above_owner_ceiling",9007199253240991)])
async def test_one_select_nonallocating_owner_ceiling(mp_guard,amount,relation,excess):
    r=mp_guard;b=payload(amount)
    async with r.client:
        check_success(await r.post(b),b,relation,excess)
        assert len(r.reads)==len(r.transactions)==1 and not r.forbidden


@pytest.fixture
def mp_guard(monkeypatch):
    return Reader(monkeypatch)


@pytest.mark.asyncio
async def test_two_ventures_over_time_and_unassigned_owner_spend_no_borrowed_headroom(mp_guard):
    r=mp_guard
    async with r.client:
        b=payload(1450000)
        first=check_success(await r.post(b),b,"not_above_owner_ceiling_only",None)
        # Same owner reviews a different profile. Existing owner-only expenses have not
        # acquired a venture ID, so neither venture gets a fabricated remaining amount.
        r.by_owner[OWNER][0]=profile(OWNER,ALT,9)
        hold=await r.post(b);assert hold.status_code==409 and hold.json()["error"]["code"]=="DECISION_CONTEXT_REVIEW_REQUIRED"
        r.other_activity_expenses.append({"founder_id":OWNER,"amount":"8000.00"})
        b=payload(1450000,ALT,9)
        second=check_success(await r.post(b),b,"not_above_owner_ceiling_only",None)
        assert {k:v for k,v in first.items() if k!="profile_basis"}=={k:v for k,v in second.items() if k!="profile_basis"}
        r.owner=OTHER
        assert (await r.post(b)).status_code==409
        b=payload(1,OTHER_PROFILE)
        check_success(await r.post(b),b,"above_owner_ceiling",1)
        b=payload(0,OTHER_PROFILE)
        check_success(await r.post(b),b,"not_above_owner_ceiling_only",None)
        assert [o for o,_ in r.reads]==[OWNER]*3+[OTHER]*3 and not r.forbidden


@pytest.mark.asyncio
@pytest.mark.parametrize("flaw",["no-profile","no-cap","two-profiles","two-caps","old-profile","profile-marker",
    "cap-marker","cap-marker-extra","foreign-profile","foreign-cap","profile-superseded","cap-superseded","cap-unconfirmed",
    "cap-arithmetic","cap-rounded","cap-subpaise","profile-version","invalid-profile-category","missing-raw-amount"])
async def test_unknown_or_ambiguous_always_the_same_private_hold(mp_guard,flaw):
    r=mp_guard;rows=r.by_owner[OWNER];p,c=rows
    if flaw=="no-profile":rows.pop(0)
    elif flaw=="no-cap":rows.pop(1)
    elif flaw=="two-profiles":rows.append(profile(OWNER,ALT,9))
    elif flaw=="two-caps":rows.append(deepcopy(c))
    elif flaw=="old-profile":p.version=9;p.witness["version"]=9
    elif flaw=="profile-marker":p.witness=None
    elif flaw=="cap-marker":c.witness=None
    elif flaw=="cap-marker-extra":c.witness["private"]="sentinel"
    elif flaw=="foreign-profile":p.founder_id=OTHER
    elif flaw=="foreign-cap":c.founder_id=OTHER
    elif flaw=="profile-superseded":p.superseded_by=ALT
    elif flaw=="cap-superseded":c.superseded_by=ALT
    elif flaw=="cap-unconfirmed":c.status="inferred"
    elif flaw=="cap-arithmetic":c.fact_value["business_limit_inr"]="14999.99"
    elif flaw=="cap-rounded":c.fact_value["business_limit_inr"]=15000
    elif flaw=="cap-subpaise":c.fact_value["total_savings_inr"]="15000.001"
    elif flaw=="profile-version":p.version=True
    elif flaw=="invalid-profile-category":p.business_category="unknown"
    elif flaw=="missing-raw-amount":c.fact_value.clear()
    async with r.client:
        resp=await r.post(payload());assert resp.status_code==409
        assert resp.json()["error"]["code"]=="DECISION_CONTEXT_REVIEW_REQUIRED" and resp.json()["error"]["details"]=={}
        assert all(x not in resp.text for x in (str(OTHER),str(PROFILE),str(CAP),"sentinel","15000"))
        assert len(r.reads)==1 and not r.forbidden


@pytest.mark.asyncio
@pytest.mark.parametrize("bad",[{"proposed_first_lot_upfront_paise":x} for x in (
    None,True,-1,1.5,"1",9007199254740992)]+[{"private_note":"SHOULD_NOT_BE_ECHOED"},
    {"founder_id":"SHOULD_NOT_BE_ECHOED"},{"expected_profile_basis":{"profile_id":"SHOULD_NOT_BE_ECHOED","version":8}}])
async def test_bad_input_cannot_read_or_echo_extra_private_content(mp_guard,bad):
    r=mp_guard
    async with r.client:
        resp=await r.post(payload()|bad)
        assert resp.status_code==422 and resp.json()["error"]["code"]=="DECISION_CONTEXT_INVALID_INPUT"
        assert "SHOULD_NOT_BE_ECHOED" not in resp.text and not r.transactions and not r.reads and not r.forbidden


@pytest.mark.asyncio
async def test_no_auth_and_empty_body_do_not_open_owner_scope(mp_guard):
    r=mp_guard
    async with r.client:
        assert (await r.post({})).status_code==422 and not r.reads
        del r.app.dependency_overrides[finance.get_current_founder_id]
        assert (await r.post(payload())).status_code==401 and not r.transactions
