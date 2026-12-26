"""Entirely fictional offline transition inputs; no source access or publication."""
import json
from copy import deepcopy
from dataclasses import asdict
from datetime import date
from hashlib import sha256
from importlib.resources import files

import pytest
from test_reviewed_desk_evidence import fixture as notice
from test_reviewed_work_catalogue import fixture as names

from app.services.knowledge.reviewed_release_transition import verify_transition

DAY = date(2026, 2, 10)
HEX = "0"*64


def raw(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()


def h(value):
    return sha256(value).hexdigest()


def initial():
    # These are the two real EMPTY packaged files, not synthetic copies.
    pkg = files("app.services.knowledge")
    c = pkg.joinpath("reviewed_work_catalogue.v1.json").read_bytes()
    d = pkg.joinpath("reviewed_desk_evidence.v1.json").read_bytes()
    m = {"format":"reviewed_release_transition_v1","sequence":0,"previous":None,"as_of":DAY.isoformat(),
         "catalogue":h(c),"desk":h(d),"retired":[],"removed":[]}
    for name, data in (("catalogue",c),("desk",d)):
        m[name+"_history"] = [[json.loads(data)["revision"],h(data)]]
    return c,d,raw(m)


def propose(old, cat=None, desk=None, removals=(), day=DAY):
    c,d,manifest=old
    m=json.loads(manifest)
    nc,nd=(raw(cat) if cat is not None else c),(raw(desk) if desk is not None else d)
    m["sequence"]+=1;m["previous"]=h(manifest);m["as_of"]=day.isoformat()
    m["removed"]=sorted(removals);m["retired"]=sorted(set(m["retired"])|set(removals))
    for name, b in (("catalogue",nc),("desk",nd)):
        if m[name]!=h(b):
            m[name]=h(b);m[name+"_history"].append([json.loads(b)["revision"],h(b)])
    return nc,nd,raw(m)


def check(a,b, day=DAY, **overrides):
    kw = dict(prior_continuity=a[2], candidate_continuity=b[2], as_of=day, approved_prior_catalogue=h(a[0]),
              approved_prior_desk=h(a[1]), approved_prior_continuity=h(a[2]))
    return verify_transition(a[0],a[1],b[0],b[1],**(kw|overrides))


def loaded():
    a=initial();b=propose(a,names(),notice())
    assert check(a,b).verdict=="reviewable"
    return b


def changed(obj):
    b=deepcopy(obj);b["revision"] += "-new"
    return b


def amendment(desk,state="reviewed"):
    d=changed(desk)
    # A changed desk needs its own distinct source notice. Do not append more
    # label grants to an old document to make the successor appear authorized.
    doc=deepcopy(d["documents"][0])
    doc["id"]="amendment";doc["original_url"]="https://notices.civic.invalid/second"
    g=doc["grants"][0];lab=g["public_desk_labels"][0]
    lab.update(document_id="amendment",title="Fictional Craft Desk",ref="desk-0002")
    d["documents"].append(doc)
    c=deepcopy(d["claims"][0])
    c.update(id="amendment-b",document_id="amendment",public_label_ref="desk-0002",state=state,
             effective="2026-02-01",supersedes=[d["claims"][0]["id"]])
    d["claims"].append(c)
    return d


def test_genuine_empty_pair_then_add_public_vocabulary_and_evidence_no_output_data():
    a=initial();b=propose(a,names(),notice());r=check(a,b)
    assert r.verdict=="reviewable" and r.reason=="continuity_checks_passed"
    assert (r.catalogue_count,r.desk_claim_count,r.retired_count)==(2,1,0)
    assert (r.catalogue_sha256,r.desk_sha256,r.continuity_sha256)==tuple(h(x) for x in b)
    line=repr(asdict(r)).lower()
    assert not any(s in line for s in ("fiction","notice-a","repair-bags","section","https","publish","approved"))


@pytest.mark.parametrize("bad", ["approved_prior_catalogue","approved_prior_desk","approved_prior_continuity"])
def test_independent_prior_pins_not_accepted_from_proposal(bad):
    a=initial();b=propose(a,names(),notice());r=check(a,b,**{bad:HEX})
    assert r.reason=="prior_pin_mismatch" and r.catalogue_sha256 is None


@pytest.mark.parametrize("edit",["sequence","previous","as_of","candidate_pin","history","extra","bad_removed","wildcard","duplicate","boolseq"])
def test_unbound_or_unparseable_transition_never_starts_an_ancestry(edit):
    a=initial();b=propose(a,names(),notice());m=json.loads(b[2])
    if edit=="sequence":m["sequence"]=7
    if edit=="previous":m["previous"]=HEX
    if edit=="as_of":m["as_of"]="2026-02-09"
    if edit=="candidate_pin":m["desk"]=m["desk_history"][-1][1]=HEX
    if edit=="history":m["catalogue_history"].pop(0)
    if edit=="extra":m["admit"]=True
    if edit=="bad_removed":m["removed"]=m["retired"]=["area:a/b"]
    if edit=="wildcard":m["removed"]=m["retired"]=["area:fiction-state/*"]
    if edit=="boolseq":m["sequence"]=True
    new=raw(m)
    if edit=="duplicate":new=new[:-1]+b',"sequence":1}'
    assert check(a,(b[0],b[1],new)).verdict=="hold"


def test_explicit_catalogue_removal_carries_exact_retirement_and_no_reentry_on_later_successor():
    b=loaded();c=changed(names());c["documents"].pop();c["entries"].pop()
    k="activity:repair-bags"
    assert check(b,propose(b,c)).reason=="catalogue_removals_mismatch"
    step=propose(b,c,removals=[k]);review=check(b,step)
    assert review.verdict=="reviewable" and (review.catalogue_count,review.retired_count)==(1,1)
    reappear=names();reappear["revision"]="fresh-c"
    assert check(step,propose(step,reappear)).reason=="retired_catalogue_identity"
    next_desk=amendment(notice())
    m=json.loads(propose(step,desk=next_desk)[2]);m["retired"]=[]
    assert check(step,(step[0],raw(next_desk),raw(m))).reason=="catalogue_removals_mismatch"
    assert check(step,propose(step,desk=next_desk)).verdict=="reviewable"


def test_literal_ids_and_source_cannot_be_rebound_on_area_and_activity():
    b=loaded();c=changed(names());c["entries"][0]["translations"]["en"]["area_label"]="Different District Workspace"
    assert check(b,propose(b,c)).reason=="catalogue_identity_changed"
    c=changed(names());c["entries"][1]["scope"]["activity_key"]="different"
    c["documents"][1]["scope"]["activity_key"]="different"
    assert check(b,propose(b,c,removals=["activity:repair-bags"])).reason=="catalogue_source_rebound"
    c=changed(names());c["entries"].pop(0);c["documents"].pop(0)
    k="area:fiction-state/fiction-body";s=propose(b,c,removals=[k])
    assert check(b,s).verdict=="reviewable"
    t=names();t["revision"]="return-c"
    assert check(s,propose(s,t)).reason=="retired_catalogue_identity"


def test_separately_pinned_checked_day_does_not_make_expired_prior_history_disappear():
    b=loaded(); later=date(2026,7,10)
    # remove expired public vocab; previous desk rights have also expired. We cannot
    # drop or silently renew the old desk history to turn this into a ready release.
    c=json.loads(initial()[0]);c["revision"]="empty-retirement"
    rem=["area:fiction-state/fiction-body","activity:repair-bags"]
    z=propose(b,c,removals=rem,day=later)
    assert check(b,z,day=later).reason=="desk_history_or_rights_inactive_manual_review"
    changed_rights=changed(notice());changed_rights["valid_through"]="2026-12-31"
    changed_rights["documents"][0]["rights"]["valid_through"]="2026-12-31"
    assert check(b,propose(b,c,changed_rights,rem,later),day=later).reason=="desk_source_or_rights_changed"
    empty=json.loads(initial()[1]);empty["revision"]="no-history"
    assert check(b,propose(b,c,empty,rem,later),day=later).reason=="desk_history_missing"


@pytest.mark.parametrize("kind",["claim_change","erase_amendment","widen_rights","shorten_rights","source_alias","revision_alias","unsafe"])
def test_retained_withdrawal_history_never_rewritten_or_reactivated(kind):
    b=loaded();withdraw=amendment(notice(),state="withdrawn");w=propose(b,desk=withdraw)
    assert check(b,w).verdict=="reviewable"
    z=changed(withdraw)
    if kind=="claim_change":z["claims"][1]["state"]="reviewed"
    if kind=="erase_amendment":z["claims"].pop();z["documents"].pop()
    if kind=="widen_rights":z["documents"][0]["rights"]["valid_through"]="2027-12-31"
    if kind=="shorten_rights":z["documents"][0]["rights"]["valid_through"]="2026-02-03"
    if kind in ("source_alias","revision_alias"):
        new=deepcopy(z["claims"][0]);new.update(id="renamed-old",effective="2026-02-06",supersedes=[])
        if kind=="source_alias":
            doc=deepcopy(z["documents"][0]);doc["id"]="renamed-source";doc["grants"][0]["public_desk_labels"][0]["document_id"]=doc["id"]
            z["documents"].append(doc);new["document_id"]=doc["id"]
        z["claims"].append(new)
    if kind=="unsafe":z["documents"][0]["grants"][0]["public_desk_labels"][0]["title"]="My home address is Fictional Lane"
    r=check(w,propose(w,desk=z));assert r.verdict=="hold"
    assert r.reason in ("desk_revision_changed","desk_history_missing","desk_source_or_rights_changed",
                        "desk_source_reissued","desk_claim_reissued","invalid_desk_evidence")
    assert r.desk_claim_count==0 and "fiction" not in repr(r).lower()


def test_unchanged_or_old_release_relabelled_does_not_become_new_evidence():
    a=initial();b=loaded()
    assert check(b,propose(b)).reason=="unchanged_pair"
    assert check(b,propose(b,desk=changed(notice()))).reason=="renamed_release_only"
    extended=changed(notice());extended["valid_through"]="2030-01-01"
    assert check(b,propose(b,desk=extended)).reason=="release_window_extended_without_evidence"
    # An exact stale historical pair given a later sequence/predecessor is not a successor.
    stale=propose(b);m=json.loads(stale[2]);m.update(catalogue=h(a[0]),desk=h(a[1]))
    assert check(b,(a[0],a[1],raw(m))).verdict=="hold"


def test_expired_catalogue_can_be_explicitly_retired_without_dropping_an_active_desk():
    b=loaded();later=date(2026,3,22)
    c=json.loads(initial()[0]);c["revision"]="empty-march"
    z=propose(b,c,removals=["area:fiction-state/fiction-body","activity:repair-bags"],day=later)
    assert check(b,z,day=later).verdict=="reviewable"


def test_proposed_nonempty_stale_or_malformed_assets_are_not_reviewable():
    a=initial();c=names();c["valid_through"]="2026-02-09"
    assert check(a,propose(a,c,notice())).reason=="candidate_catalogue_inactive"
    d=notice();d["claims"][0]["supersedes"]=["missing"]
    assert check(a,propose(a,names(),d)).reason=="invalid_desk_evidence"
    c=names();c["entries"][0]["translations"].pop("hi")
    assert check(a,propose(a,c,notice())).reason=="invalid_catalogue"


def test_steward_digest_is_an_out_of_band_boundary_not_fresh_process_rollback_proof():
    a=initial();b=loaded();z=propose(b,desk=amendment(notice()))
    # A caller that pins only the current legitimately accepted checkpoint cannot replace it with A.
    assert check(a,z,approved_prior_catalogue=h(b[0]),approved_prior_desk=h(b[1]),approved_prior_continuity=h(b[2])).reason=="prior_pin_mismatch"
    assert check(b,z).verdict=="reviewable"



def test_reordering_source_lists_cannot_make_a_new_release_or_freshness_window():
    b=loaded();c=changed(names());c["documents"].reverse();c["entries"].reverse()
    assert check(b,propose(b,c)).reason=="renamed_release_only"
    c["valid_through"]="2027-12-22"
    assert check(b,propose(b,c)).reason=="release_window_extended_without_evidence"


def test_known_expired_replacement_and_withdrawn_predecessor_stay_intact():
    b=loaded()
    d=amendment(notice());d["claims"][1]["expires"]="2026-02-05"
    expired=propose(b,desk=d);assert check(b,expired).verdict=="reviewable"
    restored=changed(d);restored["claims"].pop();restored["documents"].pop()
    assert check(expired,propose(expired,desk=restored)).reason=="desk_history_missing"
    # This is a continuity check rather than a desk-value selector. Nothing
    # here chooses a winner between conflicting currently reviewed sources.
    distinct=amendment(notice());distinct["claims"][1]["supersedes"]=[]
    result=check(b,propose(b,desk=distinct));assert result.verdict=="reviewable" and result.desk_claim_count==2
    assert not hasattr(result,"desk_label")


def test_manifest_fields_are_bounded_and_cannot_echo_a_private_blob():
    a=initial();b=propose(a,names(),notice())
    wrong=json.loads(b[2]);wrong["retired"]=["fictional private words"]
    for m in (raw(wrong), b"x" * 1_048_577):
        result=check(a,(b[0],b[1],m))
        assert result.verdict=="hold" and result.continuity_sha256 is None
        assert "private" not in repr(result)
