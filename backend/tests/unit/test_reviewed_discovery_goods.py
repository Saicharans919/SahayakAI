"""Synthetic founder-reviewed goods alternatives through the actual registered versioned comparison."""
import itertools

import pytest
from test_reviewed_discovery_compare import app as app
from test_reviewed_discovery_compare import body as v1
from test_reviewed_discovery_compare import send
from test_reviewed_discovery_offer import packet as v2

from app.api.v1 import reviewed_discovery as entry
from app.core.config import Settings
from app.schemas.reviewed_discovery_goods import DiscoveryGoodsRequest
from app.services.cofounder.reviewed_discovery_goods import compare_goods

GROUP=(("can_make","make_materials","make_time","make_handover","make_buyer_reach"),
    ("resale_basis","resale_time","resale_handover","resale_buyer_reach"))
REACH=("requested_help","reachable_not_asked","no_one_reachable","unknown")
BASIS=("counted_matching_stock","matched_supplier_offer","supplier_lead","none","unknown")
def packet(l="en",**overrides):
    return dict(version="discovery_goods_v3",purpose="compare_goods_offer_hypotheses",confirmed=True,
        language=l,item_shape="tangible_item",can_make="yes",make_materials="yes",make_time="yes",make_handover="yes",
        make_buyer_reach="requested_help",resale_basis="counted_matching_stock",resale_time="yes",resale_handover="yes",
        resale_buyer_reach="reachable_not_asked")|overrides

def flags(a,first=True,second=True,third=True):
    a.dependency_overrides[entry.get_settings]=lambda:Settings.model_construct(
        cofounder_reviewed_discovery_compare_enabled=first,cofounder_reviewed_discovery_offers_enabled=second,
        cofounder_reviewed_discovery_goods_enabled=third)

def test_pure_all_report_combinations():
    domains=[("yes","no","unknown")]*6+[REACH,REACH,BASIS]
    keys=(*GROUP[0][:4],*GROUP[1][1:3],GROUP[0][-1],GROUP[1][-1],GROUP[1][0])
    count=0
    for values in itertools.product(*domains):
        changes=dict(zip(keys,values,strict=True))
        result=compare_goods(DiscoveryGoodsRequest(**packet(**changes)))
        assert result.evidence=="founder_report_only" and result.action_authorized is False
        ready=[];pending=[]
        for index,fields in enumerate(GROUP):
            row=result.options[index]
            no=tuple(k for k in fields if changes[k] in ("no","none","no_one_reachable"))
            missing=tuple(k for k in fields if changes[k]=="unknown")
            assert row.blocked_by==no and row.unknowns==missing
            if no:
                assert row.state=="blocked" and row.next_test is None
            elif missing:
                pending.append((len(missing),index,missing[0]))
                assert row.state=="unknown" and row.next_test is None
            else:
                asked=changes[fields[-1]]=="requested_help"
                ready.append(index)
                if index==1 and changes["resale_basis"]=="matched_supplier_offer":
                    expected=("verify_supplier","check_supplier_item_terms")
                elif index==1 and changes["resale_basis"]=="supplier_lead":
                    expected=("ask_supplier","ask_supplier_about_item")
                elif index==0:
                    expected=("scope_item","scope_one_made_item") if asked else ("ask_interest","ask_if_made_item_wanted")
                else:
                    expected=("scope_item","review_one_stock_item") if asked else ("ask_interest","ask_if_stock_item_wanted")
                assert (row.state,row.next_test)==expected
        assert result.question==(min(pending)[-1] if pending else None)
        assert result.next==("compare_goods" if len(ready)==2 else ("test_make","test_resale")[ready[0]] if ready
            else "clarify_constraints" if pending else "neither_now")
        count+=1
    assert count==58320

@pytest.mark.parametrize("lang",["en","te","hi"])
@pytest.mark.parametrize("changes,move,q,states",[
    ({},"compare_goods",None,["scope_item","ask_interest"]),
    ({"resale_basis":"matched_supplier_offer","resale_buyer_reach":"requested_help"},"compare_goods",None,["scope_item","verify_supplier"]),
    ({"resale_basis":"supplier_lead","resale_buyer_reach":"requested_help"},"compare_goods",None,["scope_item","ask_supplier"]),
    ({"make_time":"no","resale_basis":"matched_supplier_offer"},"test_resale",None,["blocked","verify_supplier"]),
    ({"make_materials":"no","resale_handover":"unknown"},"clarify_constraints","resale_handover",["blocked","unknown"]),
    ({"make_buyer_reach":"no_one_reachable","resale_basis":"supplier_lead","resale_buyer_reach":"unknown"},"clarify_constraints","resale_buyer_reach",["blocked","unknown"]),
    ({"resale_basis":"unknown","make_buyer_reach":"reachable_not_asked"},"test_make","resale_basis",["ask_interest","unknown"]),
    ({"resale_basis":"none"},"test_make",None,["scope_item","blocked"]),
    ({"resale_time":"no","make_handover":"unknown"},"clarify_constraints","make_handover",["unknown","blocked"]),
    ({"make_materials":"unknown","resale_buyer_reach":"unknown"},"clarify_constraints","make_materials",["unknown","unknown"]),
    ({"make_handover":"no","resale_basis":"none"},"neither_now",None,["blocked","blocked"]),
    ({"item_shape":"outside"},"outside_scope",None,[]),
    ({"item_shape":"unknown"},"clarify_shape","item_shape",[]),
])
def test_registered(app,lang,changes,move,q,states):
    flags(app);r=send(app,packet(lang,**changes))
    assert r.status_code==200 and r.headers["cache-control"]=="no-store"
    out=r.json(); assert out["language"]==lang and out["next"]==move and out["question"]==q
    assert out["action_authorized"] is False
    assert out["evidence"]=="founder_report_only"
    assert [o["state"] for o in out["options"]]==states

def test_default_off_isolated_flags(app):
    assert Settings.model_construct().cofounder_reviewed_discovery_goods_enabled is False
    for main,service,goods in itertools.product((False,True),repeat=3):
        flags(app,main,service,goods)
        assert send(app,v1()).status_code==(200 if main else 404)
        assert send(app,v2()).status_code==(200 if main and service else 404)
        assert send(app,packet()).status_code==(200 if main and goods else 404)
    flags(app);assert send(app,packet(),auth=False).status_code==401

@pytest.mark.parametrize("delta",[
    {"item":"private exact item"},{"quantity":1},{"address":"private address"},{"supplier_name":"private supplier"},
    {"buyer_id":"private buyer"},{"quote_inr":100},{"counted_matching_stock":1},
    {"confirmed":1},{"confirmed":False},{"confirmed":"true"},
    {"resale_basis":"stock_recommended"},{"resale_basis":"supplier_available"},{"can_make":True},
    {"make_buyer_reach":"sale_confirmed"},{"resale_buyer_reach":"paid"},{"item_shape":"service_task"},
    {"version":"discovery_offer_v2"},{"purpose":"compare_service_offer_hypotheses"},
])
def test_strict_redacted_reports(app,delta):
    flags(app);r=send(app,packet(**delta));assert r.status_code==422 and r.headers["cache-control"]=="no-store"
    assert "private" not in r.text
@pytest.mark.parametrize("field",tuple(packet()))
def test_no_unreported_values(app,field):
    flags(app);body=packet();del body[field];assert send(app,body).status_code==422
