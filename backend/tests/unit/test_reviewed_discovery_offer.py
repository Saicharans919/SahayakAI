"""Counterfactual earning options through the existing versioned comparison capability."""
import itertools

import pytest
from test_reviewed_discovery_compare import app as app
from test_reviewed_discovery_compare import body as old
from test_reviewed_discovery_compare import send

from app.api.v1 import reviewed_discovery as entry
from app.core.config import Settings
from app.schemas.reviewed_discovery_offer import DiscoveryOfferRequest
from app.services.cofounder.reviewed_discovery_offer import compare_offers

GROUP=(("can_deliver","delivery_time","delivery_assets","buyer_reach"),("can_guide","guidance_time","guidance_assets","learner_reach"))
def packet(l="en",**overrides):
    return dict(version="discovery_offer_v2",purpose="compare_service_offer_hypotheses",confirmed=True,language=l,task_shape="service_task",
        can_deliver="yes",delivery_time="yes",delivery_assets="yes",buyer_reach="requested_help",
        can_guide="yes",guidance_time="yes",guidance_assets="yes",learner_reach="reachable_not_asked")|overrides

def flags(a,first=True,second=True):
    a.dependency_overrides[entry.get_settings]=lambda:Settings.model_construct(
        cofounder_reviewed_discovery_compare_enabled=first,cofounder_reviewed_discovery_offers_enabled=second)

def test_pure_exhaustive():
    count=0
    for bits in itertools.product(("yes","no","unknown"),repeat=6):
        for reach in itertools.product(("requested_help","reachable_not_asked","no_one_reachable","unknown"),repeat=2):
            changes=dict(zip((*GROUP[0][:3],*GROUP[1][:3]),bits,strict=True))|dict(zip((GROUP[0][-1],GROUP[1][-1]),reach,strict=True))
            out=compare_offers(DiscoveryOfferRequest(**packet(**changes)))
            assert out.evidence=="founder_report_only" and out.action_authorized is False
            accepted=[];unresolved=[]
            for j,(route,keys) in enumerate(zip(out.options,GROUP,strict=True)):
                blocked=tuple(k for k in keys if changes[k] in ("no","no_one_reachable"))
                missing=tuple(k for k in keys if changes[k]=="unknown")
                assert route.blocked_by==blocked and route.unknowns==missing
                if blocked:assert route.state=="blocked" and route.next_test is None
                elif missing:
                    assert route.state=="unknown" and route.next_test is None
                    unresolved.append((len(missing),j,missing[0]))
                else:
                    asked=changes[keys[-1]]=="requested_help"
                    assert route.state==("scope_offer" if asked else "ask_interest")
                    assert route.next_test==(("scope_one_deliverable","scope_one_guided_step")[j] if asked
                        else ("ask_if_task_help_wanted","ask_if_guidance_wanted")[j])
                    accepted.append(j)
            q=min(unresolved)[-1] if unresolved else None
            assert out.question==q
            assert out.next==("compare_offers" if len(accepted)==2 else ("test_delivery","test_guidance")[accepted[0]]
                if accepted else "clarify_constraints" if unresolved else "neither_now")
            count+=1
    assert count==11664

@pytest.mark.parametrize("lang",["en","te","hi"])
@pytest.mark.parametrize("changes,expected,q",[
    ({},"compare_offers",None),
    ({"delivery_assets":"no"},"test_guidance",None),
    ({"learner_reach":"no_one_reachable","buyer_reach":"reachable_not_asked"},"test_delivery",None),
    ({"can_guide":"unknown","guidance_assets":"unknown"},"test_delivery","can_guide"),
    ({"delivery_assets":"unknown","can_guide":"unknown","guidance_time":"unknown"},"clarify_constraints","delivery_assets"),
    ({"can_guide":"unknown","can_deliver":"unknown"},"clarify_constraints","can_deliver"),
    ({"delivery_assets":"no","can_deliver":"unknown","learner_reach":"no_one_reachable"},"neither_now",None),
    ({"task_shape":"outside"},"outside_scope",None),({"task_shape":"unknown"},"clarify_shape","task_shape"),
])
def test_registered(app,lang,changes,expected,q):
    flags(app);r=send(app,packet(lang,**changes));assert r.status_code==200 and r.headers["cache-control"]=="no-store"
    d=r.json();assert d["language"]==lang and d["next"]==expected and d["question"]==q and not d["action_authorized"]
    if expected in ("outside_scope","clarify_shape"):assert d["options"]==[]
    else:assert [o["route"] for o in d["options"]]==["deliver_task","guide_one_step"]

def test_default_off_no_cross_effect(app):
    assert Settings.model_construct().cofounder_reviewed_discovery_offers_enabled is False
    for a,b in ((False,False),(False,True),(True,False)):
        flags(app,a,b);assert send(app,packet()).status_code==404
        assert send(app,old()).status_code==(200 if a else 404)
    flags(app);assert send(app,packet(),auth=False).status_code==401

@pytest.mark.parametrize("delta",[
    {"task":"private exact skill"},{"location":"private route"},{"profile_id":"private profile"},
    {"confirmed":"true"},{"confirmed":1},{"confirmed":False},{"can_guide":True},
    {"can_deliver":"trained"},{"buyer_reach":"yes"},{"learner_reach":"asked_to_buy"},
    {"purpose":"compare_no_spend_trials"},{"version":"discovery_compare_v1"},
])
def test_no_raw_promotion_or_version_coercion(app,delta):
    flags(app);r=send(app,packet()|delta);assert r.status_code==422 and r.headers["cache-control"]=="no-store"
    assert "private" not in r.text
@pytest.mark.parametrize("field",tuple(packet().keys()))
def test_no_implicit_attestation(app,field):
    flags(app);q=packet();del q[field];assert send(app,q).status_code==422
