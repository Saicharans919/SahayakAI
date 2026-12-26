"""Synthetic real registered F03 V2 route, owner witnesses, and non-authorizing candidate."""
import json
from contextlib import asynccontextmanager

import pytest
from test_signed_in_decision_context import ALT, OWNER, PROFILE, Reader, cap, check_success, profile
from test_signed_in_decision_context import payload as v1

from app.api.v1 import finance
from app.core.config import Settings

DAY="2032-02-29"
def packet(**overrides):
    return dict(version="lot_decision_v2",purpose="compare_reviewed_batch",confirmed=True,
        expected_profile_basis={"profile_id":str(PROFILE),"version":8},goal="compare",
        original={"mode":"actual","source":"quote_not_paid","paise":1500001,"due":DAY},
        alternative={"units":3,"original_units":5,"paise":1000000,"due":DAY,"same_scope":True,"fresh_quote":True},
        set_aside={"paise":1000000,"on":DAY,"for_original":False,"for_smaller":True,"affirmed":True,"mutually_exclusive":True},
        cash_basis="matched",constraints={"original":{"capacity":None,"margin":None},"alternative":None})|overrides

class LotReader(Reader):
    in_tx=False
    @asynccontextmanager
    async def with_owner(self,owner):
        assert not self.in_tx
        self.in_tx=True
        try:
            async with super().with_owner(owner):yield self
        finally:self.in_tx=False

def configured(mp,enabled=True):
    r=LotReader(mp)
    mp.setattr(finance,"get_settings",lambda:Settings.model_construct(finance_reviewed_lot_decision_enabled=enabled))
    mp.setattr(finance,"get_lot_decision_candidate",lambda:None)
    return r

@pytest.mark.asyncio
async def test_fresh_review_can_compare_smaller_independent_quote_without_confirming_cash_for_original(monkeypatch):
    r=configured(monkeypatch)
    async with r.client:
        a=await r.post(packet());assert a.status_code==200,a.text
        b=a.json();assert b["version"]=="lot_decision_v2" and b["action_authorized"] is False
        assert b["original"]["ceiling_relation"]=="above_owner_ceiling" and b["original"]["excess_above_ceiling_paise"]==1
        assert b["original"]["cash_relation"]=="unknown" and b["original"]["cash_gap_paise"] is None
        alt=b["alternative"]
        assert alt["source"]=="new_smaller_quote" and alt["units"]==3 and alt["original_units"]==5
        assert alt["ceiling_relation"]=="not_above_owner_ceiling_only" and alt["cash_gap_paise"]==0
        assert b["recommendation"]["next_check"]=="review_smaller_quote" and b["reasoning"]=="safe_deterministic"
        assert b["venture_headroom"]=="unknown_no_venture_attribution" and b["verified_market_evidence"]=="none_admitted"
        assert b["ceiling_basis"]["version"]==3 and b["ceiling_basis"]["review_ref"].startswith("ceiling_")
        assert "Private unit sentinel" not in a.text and "household_reserve" not in a.text and "cap_id" not in a.text
        assert len(r.reads)==len(r.transactions)==1 and not r.forbidden

@pytest.mark.asyncio
async def test_simultaneous_same_date_requires_explicit_either_scope_no_pooled_cash(monkeypatch):
    r=configured(monkeypatch)
    p=packet();p["original"]["paise"]=1200000;p["set_aside"]["paise"]=1100000
    async with r.client:
        p["set_aside"]["for_smaller"]=False;p["set_aside"]["for_original"]=True
        a=(await r.post(p)).json()
        assert a["original"]["cash_gap_paise"]==100000 and a["alternative"]["cash_gap_paise"] is None
        p["set_aside"]["for_smaller"]=True
        b=(await r.post(p)).json();assert b["original"]["cash_gap_paise"]==100000 and b["alternative"]["cash_gap_paise"]==0
        assert a["ceiling_basis"]["review_ref"]!=b["ceiling_basis"]["review_ref"]
        r.by_owner[OWNER][1]=cap(amount="10000.00")
        r.by_owner[OWNER][1].version=4;r.by_owner[OWNER][1].witness["version"]=4
        c=(await r.post(p)).json()
        assert c["ceiling_basis"]["version"]==4 and c["original"]["ceiling_relation"]=="above_owner_ceiling"

@pytest.mark.asyncio
@pytest.mark.parametrize("mode,source,due",[("actual","already_paid",None),("hypothetical","estimate_only",None),("actual","unsure",None)])
async def test_nonpayables_never_create_future_cash_need(monkeypatch,mode,source,due):
    r=configured(monkeypatch);p=packet(original={"mode":mode,"source":source,"paise":1500001,"due":due},
        alternative=None,set_aside=None,cash_basis="not_confirmed")
    async with r.client:
        a=await r.post(p);assert a.status_code==200,a.text;b=a.json()
        assert b["original"]["cash_gap_paise"] is None
        if source=="already_paid":
            assert b["original"]["ceiling_relation"]=="not_applicable_paid" and b["original"]["cash_relation"]=="not_due_reported_paid"
            assert b["recommendation"]["next_check"]=="review_paid_record"
        else:
            assert b["original"]["cash_relation"]=="not_a_due_quote" and b["recommendation"]["next_check"]=="seek_current_terms"

@pytest.mark.asyncio
async def test_negative_margin_or_time_shortfall_can_make_lower_quote_unhelpful(monkeypatch):
    r=configured(monkeypatch);p=packet(goal="reduce_upfront")
    p["constraints"]["alternative"]={"capacity":{"required_minutes":75,"available_minutes":70},
        "margin":{"projected_gross_paise":900,"stated_direct_cost_paise":1000}}
    async with r.client:
        a=await r.post(p);assert a.status_code==200,a.text;b=a.json()
        assert b["alternative"]["time_relation"]=="short_reported_estimate" and b["alternative"]["margin_relation"]=="negative_reported_estimate"
        assert all(o["next_check"]!="review_smaller_quote" for o in [b["recommendation"],*b["alternatives"]])
        assert any(o["next_check"]=="check_capacity_or_margin" for o in [b["recommendation"],*b["alternatives"]])
        assert b["recommendation"]["question"] in b["unknowns"]

@pytest.mark.asyncio
async def test_v1_stays_exact_when_flag_off_and_v2_has_no_lookup(monkeypatch):
    r=configured(monkeypatch,False)
    monkeypatch.setattr(finance,"get_lot_decision_candidate",r.deny)
    async with r.client:
        a=await r.post(packet());assert a.status_code==404 and not r.reads
        b=v1(1500001);check_success(await r.post(b),b,"above_owner_ceiling",1)
        assert len(r.reads)==1 and not r.forbidden

@pytest.mark.asyncio
@pytest.mark.parametrize("invalid",[
    {"confirmed":1},{"version":"bad"},{"purpose":"invented"},{"founder_name":"SENTINEL private brand"},
    {"original":{"mode":"hypothetical","source":"quote_not_paid","paise":10,"due":DAY}},
    {"original":{"mode":"actual","source":"already_paid","paise":1500001,"due":None}},
    {"original":{"mode":"actual","source":"estimate_only","paise":1500001,"due":DAY}},
    {"alternative":{"units":5,"original_units":5,"paise":1000000,"due":DAY,"same_scope":True,"fresh_quote":True}},
    {"alternative":{"units":3,"original_units":5,"paise":1500001,"due":DAY,"same_scope":True,"fresh_quote":True}},
    {"alternative":{"units":3,"original_units":5,"paise":1000000,"due":DAY,"same_scope":False,"fresh_quote":True}},
    {"set_aside":{"paise":1000000,"on":"2032-02-28","for_original":False,"for_smaller":True,"affirmed":True,"mutually_exclusive":True}},
    {"set_aside":{"paise":1000000,"on":DAY,"for_original":False,"for_smaller":False,"affirmed":True,"mutually_exclusive":True}},
    {"set_aside":{"paise":1000000,"on":DAY,"for_original":False,"for_smaller":True,"affirmed":True,"mutually_exclusive":False}},
    {"set_aside":None},{"cash_basis":"not_confirmed"},
])
async def test_strict_unreported_or_conflicting_records_fail_before_witness(monkeypatch,invalid):
    r=configured(monkeypatch)
    async with r.client:
        resp=await r.post(packet(**invalid));assert resp.status_code==422 and "SENTINEL" not in resp.text
        assert not r.reads and not r.forbidden

@pytest.mark.asyncio
async def test_raw_duplicate_float_or_query_is_redacted(monkeypatch):
    r=configured(monkeypatch);body=json.dumps(packet())
    async with r.client:
        for raw in [body.replace('"confirmed": true','"confirmed": false,"confirmed": true'),
            body.replace('"paise": 1500001','"paise": 1500001.0')]:
            a=await r.client.post("/v1/finance/decision-context/preview",content=raw,headers={"content-type":"application/json"})
            assert a.status_code==422 and not r.reads
        a=await r.client.post("/v1/finance/decision-context/preview?private=SECRET",json=packet())
        assert a.status_code==422 and "SECRET" not in a.text and not r.reads

@pytest.mark.asyncio
async def test_candidate_after_transaction_and_only_exact_issued_refs_can_change_safe_priority(monkeypatch):
    r=configured(monkeypatch);calls=[]
    async def choose(packet):
        assert not r.in_tx and len(r.transactions)==1
        calls.append(packet)
        assert set(packet.__slots__)=={"version","goal","options"}
        # No numeric amount, owner, profile, title, date or free text in packet; categorical labels and opaque random refs only.
        assert "1500001" not in repr(packet) and str(PROFILE) not in repr(packet) and DAY not in repr(packet) and "Private unit" not in repr(packet)
        pick=next(o for o in packet.options if o.next_check=="pause_no_spend")
        return json.dumps(dict(priority_ref=pick.ref,counterargument_ref=pick.counterargument_ref,unknown_ref=pick.question_ref)).encode()
    monkeypatch.setattr(finance,"get_lot_decision_candidate",lambda:choose)
    async with r.client:
        a=await r.post(packet());assert a.status_code==200,a.text;b=a.json()
        assert b["reasoning"]=="injected_candidate" and b["recommendation"]["next_check"]=="pause_no_spend"
        assert len(calls)==1 and not r.forbidden

@pytest.mark.asyncio
@pytest.mark.parametrize("bad",["extra","mixedrefs","stale","exception","prose","duplicate","empty"])
async def test_invalid_candidate_falls_back_without_authority(monkeypatch,bad):
    r=configured(monkeypatch)
    async def inject(p):
        assert not r.in_tx
        a,b=p.options[:2]
        raw=dict(priority_ref=a.ref,counterargument_ref=a.counterargument_ref,unknown_ref=a.question_ref)
        if bad=="extra":raw["confidence"]=100
        elif bad=="mixedrefs":raw["counterargument_ref"]=b.counterargument_ref
        elif bad=="stale":raw["priority_ref"]="ref_stale"
        elif bad=="exception":raise RuntimeError("candidate private sentinel")
        elif bad=="prose":return b"Here is a nice suggestion"
        elif bad=="duplicate":return json.dumps(raw).replace("{","{\"priority_ref\":\"bad\",",1).encode()
        elif bad=="empty":return b""
        return json.dumps(raw).encode()
    monkeypatch.setattr(finance,"get_lot_decision_candidate",lambda:inject)
    async with r.client:
        a=await r.post(packet());assert a.status_code==200,a.text;b=a.json()
        assert b["reasoning"]=="safe_deterministic" and b["recommendation"]["next_check"]=="review_smaller_quote"
        assert b["action_authorized"] is False and "private sentinel" not in a.text

@pytest.mark.asyncio
async def test_avoid_spend_and_stale_profile_hold_never_call_candidate(monkeypatch):
    r=configured(monkeypatch);monkeypatch.setattr(finance,"get_lot_decision_candidate",lambda:r.deny)
    async with r.client:
        a=await r.post(packet(goal="avoid_spend"));assert a.status_code==200 and a.json()["recommendation"]["next_check"]=="pause_no_spend"
        r.by_owner[OWNER][0]=profile(OWNER,ALT,9)
        a=await r.post(packet());assert a.status_code==409
    assert not r.forbidden
