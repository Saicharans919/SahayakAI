"""Synthetic offline market continuity; never load a live source or publish a release."""
import json
from copy import deepcopy
from dataclasses import asdict
from datetime import date, datetime
from hashlib import sha256
from importlib.resources import files

import pytest
from test_reviewed_market_observation import bundle_fixture, row_fixture, scope_fixture

from app.services.knowledge import reviewed_market_observation as market
from app.services.knowledge.reviewed_market_transition import (
    _verify_market_transition,
    verify_market_transition,
)

D = date.fromisoformat
INITIAL_DAY = D("2031-06-08")
FIRST_DAY = D("2031-06-11")
SECOND_DAY = D("2031-06-13")
THIRD_DAY = D("2031-06-15")


def raw(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()


def digest(data):
    return sha256(data).hexdigest()


def pair(data):
    obj = json.loads(data)
    return [obj["revision"], digest(data), obj["state"]]


def anchor():
    data = files("app.services.knowledge").joinpath("reviewed_market_observation.v1.json").read_bytes()
    assert digest(data) == "350fd21ab65f9eefa33c72c3c22d13140ff9e2165738dc01325551d6b7f373ab"
    c = raw({"format": "reviewed_market_transition_v1", "sequence": 0, "previous": None,
             "as_of": INITIAL_DAY.isoformat(), "market": digest(data), "market_history": [pair(data)]})
    return data, c


def proposal(prior_continuity, data, day):
    p = json.loads(prior_continuity)
    return raw({"format": p["format"], "sequence": p["sequence"] + 1,
                "previous": digest(prior_continuity), "as_of": day.isoformat(), "market": digest(data),
                "market_history": p["market_history"] + [pair(data)]})


def verdict(previous, payload, day, *, public=False, candidate_continuity=None, **changes):
    p, c = previous
    n = proposal(c, payload, day) if candidate_continuity is None else candidate_continuity
    kwargs = {"prior_continuity": c, "candidate_continuity": n, "approved_prior_market": digest(p),
              "approved_prior_continuity": digest(c), "as_of": day, **changes}
    if public:
        return verify_market_transition(p, payload, **kwargs)
    return _verify_market_transition(p, payload, allow_fixture_hosts=True, **kwargs)


def hold(result, reason=None):
    assert result.verdict == "hold"
    if reason is not None:
        assert result.reason == reason
    assert result.observation_count == 0
    assert result.market_sha256 is None and result.continuity_sha256 is None
    assert set(asdict(result)) == {"verdict", "reason", "observation_count", "market_sha256", "continuity_sha256"}


def okay(result, payload, continuity, count):
    assert asdict(result) == {
        "verdict": "reviewable", "reason": "continuity_checks_passed", "observation_count": count,
        "market_sha256": digest(payload), "continuity_sha256": digest(continuity),
    }


def first(*rows):
    p = anchor()
    payload = raw(bundle_fixture(*(rows or (row_fixture(),))))
    receipt = proposal(p[1], payload, FIRST_DAY)
    okay(verdict(p, payload, FIRST_DAY), payload, receipt, len(json.loads(payload)["observations"]))
    return payload, receipt


def bundle(previous, *rows, day=SECOND_DAY, revision="fixture-release-b", **changes):
    obj = json.loads(previous[0])
    obj.update(as_of=day.isoformat(), published_on=day.isoformat(), reviewed_on=day.isoformat(),
               revision=revision, observations=list(rows), **changes)
    return raw(obj)


def fresh_row(*, reviewed_on=SECOND_DAY, **kwargs):
    event = row_fixture(**kwargs)
    event["reviewed_on"] = reviewed_on.isoformat()
    return event


def events(previous):
    return deepcopy(json.loads(previous[0])["observations"])


def test_empty_anchor_private_fictional_append_public_strict():
    original = anchor()
    payload = raw(bundle_fixture(row_fixture()))
    n = proposal(original[1], payload, FIRST_DAY)
    okay(verdict(original, payload, FIRST_DAY), payload, n, 1)
    hold(verdict(original, payload, FIRST_DAY, public=True), "invalid_candidate_market")
    assert market._decode(original[0])._state == "empty"


@pytest.mark.parametrize("field,value", [
    ("previous", "a"*64), ("sequence", 2), ("as_of", "2031-06-10"),
    ("market", "0"*64), ("format", "invented-format"),
])
def test_untrusted_manifest_held(field, value):
    prior = anchor()
    payload = raw(bundle_fixture(row_fixture()))
    m = json.loads(proposal(prior[1], payload, FIRST_DAY))
    m[field] = value
    hold(verdict(prior, payload, FIRST_DAY, candidate_continuity=raw(m)))


def test_prior_pins_and_duplicate_json_and_stale_check_held():
    p = anchor()
    payload = raw(bundle_fixture(row_fixture()))
    hold(verdict(p, payload, FIRST_DAY, approved_prior_market="a"*64), "prior_pin_mismatch")
    hold(verdict(p, payload, FIRST_DAY, approved_prior_continuity="0"*64), "prior_pin_mismatch")
    hold(verdict(p, payload, FIRST_DAY, approved_prior_market=""), "missing_prior_pins")
    n = proposal(p[1], payload, FIRST_DAY)
    hold(verdict(p, payload, FIRST_DAY, candidate_continuity=n[:-1]+b',"sequence":1}'),
         "malformed_continuity")
    hold(verdict(p, payload, FIRST_DAY, as_of=datetime(2031,6,11)), "invalid_check_date")


def test_new_cell_and_corrected_source_version_retains_every_old_row():
    p = first()
    old = events(p)[0]
    correction = fresh_row(rev=2, document_version="document-v2", row_version="row-v2", amount=28350)
    another = fresh_row(ref="observation-other", scope=scope_fixture(statistic="minimum"))
    n = bundle(p, correction, another, old)
    okay(verdict(p, n, SECOND_DAY), n, proposal(p[1], n, SECOND_DAY), 3)
    # It is the *real parser* that still determines an exact historical match.
    parsed = market._decode(n, allow_fixture_hosts=True)
    exact = parsed._exact(parsed._lineages[0][0].scope, as_of=SECOND_DAY, expect=parsed.pin)
    assert isinstance(exact, market.HistoricalMarketMatch) and exact.amount_paise == 28350


def test_distinct_statistics_same_original_row_allowed():
    p = first()
    old = events(p)[0]
    low = fresh_row(ref="observation-min", scope=scope_fixture(statistic="minimum"))
    high = fresh_row(ref="observation-max", scope=scope_fixture(statistic="maximum"))
    n = bundle(p, old, low, high)
    okay(verdict(p, n, SECOND_DAY), n, proposal(p[1], n, SECOND_DAY), 3)


@pytest.mark.parametrize("change", ["removed", "amount", "rights", "reviewer", "source"])
def test_prior_revision_immutable(change):
    p = first()
    old = events(p)[0]
    if change == "removed":
        rows = [fresh_row(ref="observation-min", scope=scope_fixture(statistic="minimum"))]
    else:
        if change == "amount": old["amount_paise"] += 1
        elif change == "rights": old["source"]["grant"]["review_by"] = "2031-06-17"
        elif change == "reviewer": old["steward_review_ref"] = "different-fixture-steward"
        elif change == "source": old["source"]["publisher_label"] = "Different Fictional Label"
        rows = [old]
    n = bundle(p, *rows)
    hold(verdict(p,n,SECOND_DAY), "market_history_missing" if change=="removed" else "market_revision_changed")


def test_old_source_lineage_cannot_be_reissued_even_as_conflict():
    p = first()
    old = events(p)[0]
    alias = fresh_row(ref="renamed-observation")
    n = bundle(p, old, alias)
    hold(verdict(p,n,SECOND_DAY),"market_source_reissued")
    alias = fresh_row(ref="renamed-observation", document_version="document-v2", row_version="row-v2")
    n = bundle(p, old, alias)
    hold(verdict(p,n,SECOND_DAY),"market_source_reissued")


def test_same_original_url_source_rename_held_but_independent_source_conflict_retained():
    p = first()
    old = events(p)[0]
    other = fresh_row(ref="observation-other", publisher="fixture-secondary-publisher")
    n = bundle(p, old, other)
    okay(verdict(p,n,SECOND_DAY),n,proposal(p[1],n,SECOND_DAY),2)
    parsed = market._decode(n, allow_fixture_hosts=True)
    assert parsed._exact(parsed._lineages[0][0].scope,as_of=SECOND_DAY,expect=parsed.pin).reason==market.HoldReason.CONFLICT
    alias = deepcopy(other)
    alias["source"]["original_url"] = old["source"]["original_url"]
    n = bundle(p,old,alias)
    hold(verdict(p,n,SECOND_DAY))


def test_reordered_or_renamed_release_and_date_only_extension_held():
    p = first(row_fixture(), row_fixture(ref="other-observation",scope=scope_fixture(statistic="minimum")))
    old = events(p)
    obj = json.loads(p[0]); obj["revision"]="fixture-release-b"; obj["observations"]=list(reversed(old))
    hold(verdict(p,raw(obj),SECOND_DAY),"renamed_release_only")
    n = bundle(p,*old)
    hold(verdict(p,n,SECOND_DAY),"release_window_extended_without_evidence")
    n = bundle(p,*old,review_by="2031-07-01",expires_on="2031-07-02")
    hold(verdict(p,n,SECOND_DAY),"release_window_extended_without_evidence")


def test_strictly_reduced_release_window_is_material():
    p=first()
    n=bundle(p,*events(p),review_by="2031-06-25",expires_on="2031-06-26")
    okay(verdict(p,n,SECOND_DAY),n,proposal(p[1],n,SECOND_DAY),1)


def test_naked_same_cell_review_renewal_and_grant_window_expansion_held():
    p=first()
    old=events(p)[0]
    renewed=fresh_row(rev=2); renewed["review_by"]="2031-07-01"; renewed["expires_on"]="2031-07-02"
    n=bundle(p,old,renewed)
    hold(verdict(p,n,SECOND_DAY),"market_source_reissued")
    renewed=fresh_row(rev=2); renewed["source"]["grant"]["valid_through"]="2031-07-01"
    n=bundle(p,old,renewed)
    hold(verdict(p,n,SECOND_DAY),"market_grant_rebound")


def test_old_review_and_same_day_trade_never_new_historical_authority():
    p=first()
    new=row_fixture(ref="new-observation",scope=scope_fixture(statistic="minimum"))
    n=bundle(p,*events(p),new)
    hold(verdict(p,n,SECOND_DAY),"market_review_predates_checkpoint")
    # The parser permits source observations dated on the release day; the
    # transition does not accept them as historical evidence on that day.
    new=fresh_row(ref="new-observation",document_version="document-v3",row_version="row-v3",scope=scope_fixture(statistic="minimum",trade_day=SECOND_DAY.isoformat()))
    s=new["source"]; s["published_on"]=s["reviewed_on"]=SECOND_DAY.isoformat()
    g=s["grant"]; g["valid_from"]=g["reviewed_on"]=SECOND_DAY.isoformat()
    n=bundle(p,*events(p),new)
    hold(verdict(p,n,SECOND_DAY),"candidate_not_historical")


def test_expired_prior_can_append_fresh_material_not_discard_history():
    p=first()
    day=D("2031-07-01")
    new=fresh_row(ref="observation-july",scope=scope_fixture(statistic="maximum"),reviewed_on=day)
    new["review_by"]="2031-07-10";new["expires_on"]="2031-07-11"
    g=new["source"]["grant"];g["reviewed_on"]="2031-07-01";g["valid_through"]="2031-07-10";g["review_by"]="2031-07-10"
    n=bundle(p,*events(p),new,day=day,review_by="2031-07-15",expires_on="2031-07-16")
    okay(verdict(p,n,day),n,proposal(p[1],n,day),2)
    hold(verdict(p,n,D("2031-07-20")),"candidate_release_inactive")


@pytest.mark.parametrize("state,grant_state",[("withdrawn","withdrawn"),("reviewed","withdrawn"),("conflict","granted")])
def test_material_row_holds_are_retained(state,grant_state):
    p=first()
    terminal=fresh_row(rev=2,state=state,grant_state=grant_state)
    n=bundle(p,*events(p),terminal)
    okay(verdict(p,n,SECOND_DAY),n,proposal(p[1],n,SECOND_DAY),2)
    candidate=(n,proposal(p[1],n,SECOND_DAY))
    fresh=fresh_row(ref="another-cell",scope=scope_fixture(statistic="maximum"),reviewed_on=THIRD_DAY)
    n2=bundle(candidate,events(candidate)[0],fresh,day=THIRD_DAY,revision="fixture-release-c")
    hold(verdict(candidate,n2,THIRD_DAY),"market_history_missing")


def test_distinct_later_grant_may_follow_withdrawn_grant_but_old_ref_cannot_return():
    p=first()
    withdrawn=fresh_row(rev=2,grant_state="withdrawn")
    n=bundle(p,*events(p),withdrawn)
    candidate=(n,proposal(p[1],n,SECOND_DAY))
    okay(verdict(p,n,SECOND_DAY),n,candidate[1],2)
    renewal=fresh_row(rev=3,reviewed_on=THIRD_DAY)
    g=renewal["source"]["grant"]
    g["ref"]="independent-new-fixture-grant";g["reviewed_on"]=THIRD_DAY.isoformat()
    renewal["review_by"]="2031-06-27";renewal["expires_on"]="2031-06-28"
    n2=bundle(candidate,*events(candidate),renewal,day=THIRD_DAY,revision="fixture-release-c")
    okay(verdict(candidate,n2,THIRD_DAY),n2,proposal(candidate[1],n2,THIRD_DAY),3)
    old_grant=fresh_row(rev=3,reviewed_on=THIRD_DAY)
    bad=bundle(candidate,*events(candidate),old_grant,day=THIRD_DAY,revision="fixture-release-c")
    hold(verdict(candidate,bad,THIRD_DAY),"invalid_candidate_market")


def test_terminal_whole_release_withdrawal_no_reset_or_successor():
    p=first()
    n=bundle(p,state="withdrawn")
    c=proposal(p[1],n,SECOND_DAY)
    okay(verdict(p,n,SECOND_DAY),n,c,0)
    prior=(n,c)
    restored=bundle(p,*events(p),day=THIRD_DAY,revision="fixture-release-c")
    hold(verdict(prior,restored,THIRD_DAY),"terminal_release_withdrawn")
    hold(verdict(prior,anchor()[0],THIRD_DAY),"terminal_release_withdrawn")


def test_active_candidate_date_nonregression_and_stale_tag():
    p=first(); rows=events(p)
    obj=json.loads(bundle(p,*rows));obj["reviewed_on"]="2031-06-09"
    hold(verdict(p,raw(obj),SECOND_DAY),"release_date_regressed")
    n=bundle(p,*rows,revision=json.loads(p[0])["revision"],review_by="2031-06-25")
    hold(verdict(p,n,SECOND_DAY))


def test_invalid_candidates_never_echo_or_fallback():
    p=first()
    obj=json.loads(bundle(p,*events(p)))
    obj["observations"][0]["source"]["original_url"]="https://fiction.invalid/report?query=unreviewed"
    n=raw(obj)
    hold(verdict(p,n,SECOND_DAY),"invalid_candidate_market")
    obj=json.loads(bundle(p,*events(p)))
    obj["observations"][0]["amount_paise"]=True
    hold(verdict(p,raw(obj),SECOND_DAY),"invalid_candidate_market")
