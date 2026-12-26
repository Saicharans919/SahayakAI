"""Synthetic critique checks, registered text route and independent candidate misuse cases."""
import itertools
import json

import pytest
from test_reviewed_intent_stream import post, registered

from app.schemas.domain import CoFounderTextStreamWithCritiqueV2, ReviewedCritiqueBasisV2
from app.services.cofounder.reviewed_intent_decision import (
    BUYER,
    PROCESS,
    Fact,
    Proposal,
    ProposedCheck,
    decide,
    reference,
)


def packet(friction="founder_reported_current", conv="yes", obs="yes"):
    return dict(version=2, intent="critique", friction=friction, buyer_conversation=conv,
                observe_current_process=obs, mode="no_spend_only")


def body(**kw):
    return {"reviewed_intent": packet(**kw), "language_code": "en", "hide_amounts": False}


def frame(res):
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/event-stream")
    assert res.headers["cache-control"] == "no-store"
    head, tail = res.text.split("\n\n")
    assert tail == ""
    ident, event, data = head.splitlines()
    out = json.loads(data.removeprefix("data: "))
    CoFounderTextStreamWithCritiqueV2.model_validate_json(data.removeprefix("data: "))
    assert out["version"] == out["seq"] == 1 and event == "event: final_turn"
    assert ident == "id: " + out["turn_id"] + ":1"
    value = out["payload"]["reviewed_intent_result"]
    assert value["intent"] == "critique" and value["version"] == 2
    assert value["evidence"] == "noneAdmitted" and value["action_authorized"] is False
    return value


@pytest.mark.parametrize("conv,obs", itertools.product(("yes","no","unknown"), repeat=2))
@pytest.mark.parametrize("lang", ["en", "te", "hi"])
def test_reported_friction_registered_route(monkeypatch, conv, obs, lang):
    r = frame(post(registered(monkeypatch), {**body(conv=conv, obs=obs), "language_code": lang}))
    if conv == obs == "yes":
        assert r["status"] == "compare_two" and [i["route"] for i in r["options"]] == [BUYER, PROCESS]
        assert r["options"][0]["learns"] == "what_buyer_says_they_do_now"
        assert r["options"][0]["limitation"] == "answer_is_not_observed_behavior"
        assert r["options"][1]["limitation"] == "observation_does_not_explain_buyer_preference"
        assert r["question"] == "which_uncertainty_matters_alternative_or_process"
    elif conv == "yes":
        assert r["status"] == "conversation_only" and r["option"]["route"] == BUYER
        assert r["held_prerequisite"] == ("observation_feasibility_unknown" if obs=="unknown" else "observation_reported_unavailable")
    elif obs == "yes":
        assert r["status"] == "observation_only" and r["option"]["route"] == PROCESS
        assert r["held_prerequisite"] == ("conversation_feasibility_unknown" if conv=="unknown" else "conversation_reported_unavailable")
    else:
        assert r["status"] == "needs_clarification" and not {"option","options","held_prerequisite"} & set(r)
        assert r["question"] == ("is_buyer_conversation_feasible" if conv=="unknown"
            else "is_process_observation_feasible" if obs=="unknown" else "is_either_no_spend_check_possible_later")


@pytest.mark.parametrize("friction,q", [("unknown","is_friction_reported_or_assumed"),("hypothesis","has_friction_been_observed")])
def test_hypothesis_or_unknown_not_external_evidence(monkeypatch, friction, q):
    r=frame(post(registered(monkeypatch), body(friction=friction)))
    assert r["status"] == "needs_clarification" and r["question"] == q and "options" not in r


def test_strict_auth_and_off(monkeypatch):
    a = registered(monkeypatch, enabled=False)
    assert post(a,body()).status_code == 404 and post(a,body(),auth=False).status_code == 401


@pytest.mark.parametrize("level,changes", [
    ("packet", {"version": 2.0}), ("packet", {"version": True}), ("packet", {"intent":"operate"}),
    ("packet", {"buyer_conversation": True}), ("packet", {"observe_current_process": None}),
    ("packet", {"basis":"buyer_signal_reported"}), ("packet", {"mode":"spend"}),
    ("packet", {"amount":"PrivateSample"}), ("outer", {"message":"PrivateSample"}),
    ("outer", {"hide_amounts":0}), ("outer",{"hide_amounts":True}), ("outer", {"language_code":"PrivateSample"}),
])
def test_v2_non_echo_and_no_cross_version_coercion(monkeypatch, level, changes):
    value=body(); (value if level=="outer" else value["reviewed_intent"]).update(changes)
    res=post(registered(monkeypatch),value)
    assert res.status_code == 422 and "PrivateSample" not in res.text


@pytest.mark.parametrize("key", list(packet()))
def test_no_omitted_or_inferred_fact(monkeypatch,key):
    v=body();del v["reviewed_intent"][key]
    assert post(registered(monkeypatch),v).status_code==422


def test_guard_valid_reordering_has_closed_independent_tradeoffs():
    out=decide(ReviewedCritiqueBasisV2(**packet()), lambda p: Proposal(reference(p).checks[::-1]))
    a,b=out.reviewed_intent_result.options
    assert a.route == PROCESS and b.route == BUYER and a.support=="observation_reported_feasible"


@pytest.mark.parametrize("mode", ["stale","forged","swapped","duplicate","omit","invent","extra","raw","exception","mutate","extra_on_one"])
def test_guard_refuses_fabrication_and_omission(mode):
    seed=ReviewedCritiqueBasisV2(**packet(obs="no" if mode=="extra_on_one" else "yes"))
    old=[]
    decide(seed, lambda p: old.append(reference(p)) or old[0])
    def propose(p):
        a=ProposedCheck(BUYER,p.friction,p.conversation)
        b=ProposedCheck(PROCESS,p.friction,p.observation)
        if mode=="stale":return old[0]
        if mode=="forged":return Proposal((ProposedCheck(BUYER,Fact("friction",p.friction.value),p.conversation),b))
        if mode=="swapped":return Proposal((ProposedCheck(BUYER,p.friction,p.observation),b))
        if mode=="duplicate":return Proposal((a,a))
        if mode=="omit":return Proposal((a,))
        if mode=="invent":return Proposal((ProposedCheck("PrivateSample",p.friction,p.conversation),b))
        if mode=="extra":return {"checks": (a,b), "text":"PrivateSample"}
        if mode=="raw":return "PrivateSample"
        if mode=="exception":raise RuntimeError("PrivateSample")
        if mode=="mutate":object.__setattr__(p.conversation,"value","no");return Proposal((b,))
        return Proposal((a,b))
    out=decide(seed,propose)
    assert out.reviewed_intent_result.status == "needs_clarification" and out.reviewed_intent_result.question=="recheck_reviewed_basis"
    assert "PrivateSample" not in out.model_dump_json()
