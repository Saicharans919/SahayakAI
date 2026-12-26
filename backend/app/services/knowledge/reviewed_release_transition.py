"""Offline continuity check, not a publisher or proof of provenance.

The caller must obtain the three prior byte digests from its own approved
checkpoint. Self-computing all three pins from the proposed input proves no
history. Nothing here reads files, updates a registry or grants source rights.
"""
import json
import re
from dataclasses import dataclass
from datetime import date
from hashlib import sha256

from app.services.knowledge.reviewed_desk_evidence import ReleaseStatus, parse_release
from app.services.knowledge.reviewed_work_catalogue import CatalogueStatus, _decode


@dataclass(frozen=True, slots=True)
class TransitionReview:
    verdict: str
    reason: str
    # No source names, values, URLs, raw identifiers or prior/candidate payloads.
    catalogue_count: int = 0
    desk_claim_count: int = 0
    retired_count: int = 0
    catalogue_sha256: str | None = None
    desk_sha256: str | None = None
    continuity_sha256: str | None = None


class _Hold(Exception):
    pass


def require(ok, reason="malformed_continuity"):
    if not ok:
        raise _Hold(reason)


def digest(raw):
    return sha256(raw).hexdigest()


def pin(x):
    return type(x) is str and re.fullmatch("[a-f0-9]{64}", x) is not None


_K = r"[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*"


def key(x):
    return type(x) is str and len(x) <= 64 and re.fullmatch(_K, x) is not None


def pairs(items):
    result = {}
    for k, v in items:
        require(k not in result)
        result[k] = v
    return result


def obj(raw, limit):
    require(type(raw) is bytes and 0 < len(raw) <= limit)
    j = json.loads(raw.decode(), object_pairs_hook=pairs)
    require(type(j) is dict)
    return j


def ident(s):
    if type(s) is not str or len(s) > 135:
        return False
    group, delim, val = s.partition(":")
    parts = val.split("/")
    return bool(delim and ((group == "activity" and key(val)) or
                           (group == "area" and len(parts) == 2 and all(key(p) for p in parts))))


def _ids(items):
    require(type(items) is list and len(items) <= 4096 and all(ident(x) for x in items))
    require(items == sorted(set(items)))
    return set(items)


def _series(series, seq):
    require(type(series) is list and 1 <= len(series) <= min(seq + 1, 1024))
    seen_tags, seen_pins = set(), set()
    for pair in series:
        require(type(pair) is list and len(pair) == 2 and key(pair[0]) and pin(pair[1]))
        require(pair[0] not in seen_tags and pair[1] not in seen_pins)
        seen_tags.add(pair[0]); seen_pins.add(pair[1])


def _manifest(raw):
    m = obj(raw, 1_048_576)
    require(set(m) == set("format sequence previous as_of catalogue desk catalogue_history desk_history retired removed".split()))
    require(m["format"] == "reviewed_release_transition_v1")
    seq = m["sequence"]
    require(type(seq) is int and 0 <= seq <= 1000000)
    require(m["previous"] is None if seq == 0 else pin(m["previous"]))
    require(type(m["as_of"]) is str and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", m["as_of"]))
    date.fromisoformat(m["as_of"])
    for family in ("catalogue","desk"):
        require(pin(m[family]))
        history = m[family+"_history"]
        _series(history, seq)
        require(history[-1][1] == m[family])
    retired, removed = _ids(m["retired"]), _ids(m["removed"])
    require(removed <= retired and (seq != 0 or not retired))
    return m


def _vocab(c):
    out = {}
    docs = {d["id"]: d for d in c["documents"]}
    for row in c["entries"]:
        ref = row["scope"]
        k = ("area:"+ref["state_key"]+"/"+ref["civil_area_key"] if ref["purpose"] == "civil_work_area_names"
             else "activity:"+ref["activity_key"])
        out[k] = (row, docs[row["document_id"]])
    return out


def _cat_transition(before, after, prior, proposal):
    a, b = _vocab(before), _vocab(after)
    retired, now = set(prior["retired"]), set(proposal["retired"])
    removed = a.keys() - b.keys()
    require(not (retired & a.keys()), "prior_continuity_mismatch")
    require(not (b.keys() & retired), "retired_catalogue_identity")
    require(set(proposal["removed"]) == removed and now == retired | removed, "catalogue_removals_mismatch")
    for k in a.keys() & b.keys():
        # No source-bound identity exists below this exact combination. Changed
        # labels, grants or source windows need a separate steward review.
        require(a[k] == b[k], "catalogue_identity_changed")
    old_docs = {d["id"]: d for d in before["documents"]}
    for d in after["documents"]:
        require(d["id"] not in old_docs or old_docs[d["id"]] == d, "catalogue_source_rebound")
    return len(b)


def _desk_transition(before, after):
    docs_a = {d["id"]: d for d in before["documents"]}
    docs_b = {d["id"]: d for d in after["documents"]}
    a = {c["id"]: c for c in before["claims"]}
    b = {c["id"]: c for c in after["claims"]}
    require(docs_a.keys() <= docs_b.keys() and a.keys() <= b.keys(), "desk_history_missing")
    require(all(docs_b[k] == v for k,v in docs_a.items()), "desk_source_or_rights_changed")
    require(all(b[k] == v for k,v in a.items()), "desk_revision_changed")
    # An old original notice cannot acquire more authority by getting another
    # local document ID, later expiry, or different public locator.
    old_origins = {d["original_url"] for d in docs_a.values()}
    for key_ in docs_b.keys() - docs_a.keys():
        require(docs_b[key_]["original_url"] not in old_origins, "desk_source_reissued")

    def origins(docs):
        labels = {}
        for did, doc in docs.items():
            for g in doc["grants"]:
                s = tuple(sorted(g["scope"].items()))
                for name in g["public_desk_labels"]:
                    labels[did, s, name["ref"]] = (doc["authority_id"], doc["original_url"], s, name["title"])
        return labels

    def source_label(c, lookup):
        return lookup[c["document_id"], tuple(sorted(c["scope"].items())), c["public_label_ref"]]

    old_labels, new_labels = origins(docs_a), origins(docs_b)
    prior_subjects = {source_label(c, old_labels) for c in a.values()}
    newly_seen = set()
    for revision in sorted(b.keys()-a.keys()):
        c = b[revision]
        label = source_label(c, new_labels)
        if c["state"] == "reviewed":
            # Same known source and grant label with a fresh claim id/date is
            # not a fresh publication. Withdrawals retain their history.
            require(label not in prior_subjects and label not in newly_seen, "desk_claim_reissued")
            newly_seen.add(label)
    return len(b)


def _unordered_material(value):
    # These two reviewed formats contain sets of named records/grants/languages
    # and predecessor references, not ranked results. Array reordering must not
    # manufacture new material evidence under a fresh revision label.
    if isinstance(value, dict):
        return {k:_unordered_material(v) for k,v in sorted(value.items())}
    if isinstance(value, list):
        items = [_unordered_material(v) for v in value]
        return sorted(items,key=lambda v:json.dumps(v,sort_keys=True,ensure_ascii=True))
    return value


def _check_series(family, a, b, old, new, approved):
    h0, h1 = a[family+"_history"], b[family+"_history"]
    require(h0[-1] == [old["revision"], approved], "prior_continuity_mismatch")
    new_pair = [new["revision"], b[family]]
    if b[family] == approved:
        require(h1 == h0 and new_pair == h0[-1], "release_history_mismatch")
        return
    require(all(new_pair[0] != t and new_pair[1] != v for t,v in h0), "old_release_reused")
    require(h1 == h0+[new_pair], "release_history_mismatch")
    old_body = _unordered_material({k:v for k,v in old.items() if k != "revision"})
    new_body = _unordered_material({k:v for k,v in new.items() if k != "revision"})
    require(old_body != new_body, "renamed_release_only")
    if old["status"] != "empty" and new["status"] != "empty":
        k = "as_of" if family == "catalogue" else "issued"
        require(old[k] <= new[k], "release_date_regressed")
        # An administrative date bump alone is not new reviewed evidence.
        entries = "entries" if family == "catalogue" else "claims"
        if old_body["documents"] == new_body["documents"] and old_body[entries] == new_body[entries]:
            require(new["valid_through"] <= old["valid_through"], "release_window_extended_without_evidence")


def verify_transition(prior_catalogue: bytes, prior_desk: bytes, candidate_catalogue: bytes, candidate_desk: bytes,
                      *, prior_continuity: bytes, candidate_continuity: bytes, approved_prior_catalogue: str,
                      approved_prior_desk: str, approved_prior_continuity: str, as_of: date) -> TransitionReview:
    """Check an offline proposal against independently provided prior checkpoint pins.

    Sequence zero means an explicitly pinned pair of empty releases. Each
    subsequent manifest carries the prior manifest digest, exact pair digests,
    append-only tag/digest histories, cumulative retired vocabulary identities
    and the exact removals in this step. No signing, persistence, publication,
    prediction of alias meaning or fresh-install rollback guarantee.
    """
    try:
        require(type(as_of) is date, "invalid_check_date")
        pins = (approved_prior_catalogue, approved_prior_desk, approved_prior_continuity)
        require(all(pin(v) for v in pins), "missing_prior_pins")
        raws = (prior_catalogue, prior_desk, prior_continuity, candidate_catalogue, candidate_desk, candidate_continuity)
        require(all(type(x) is bytes and 0 < len(x) <= 1_048_576 for x in raws), "invalid_bounded_input")
        require(tuple(digest(x) for x in raws[:3]) == pins, "prior_pin_mismatch")
        p, n = _manifest(prior_continuity), _manifest(candidate_continuity)
        require((p["catalogue"],p["desk"]) == pins[:2], "prior_continuity_mismatch")
        require(n["previous"] == pins[2] and n["sequence"] == p["sequence"]+1, "wrong_predecessor")
        require(n["as_of"] == as_of.isoformat() and p["as_of"] <= n["as_of"], "invalid_check_date")
        nc, nd = digest(candidate_catalogue), digest(candidate_desk)
        require((n["catalogue"],n["desk"]) == (nc,nd), "candidate_pin_mismatch")
        require((nc,nd) != pins[:2], "unchanged_pair")
        pc_status = _decode(prior_catalogue).options(as_of, "en").status
        cc_status = _decode(candidate_catalogue).options(as_of, "en").status
        pd_status = parse_release(prior_desk,as_of=as_of).status
        cd_status = parse_release(candidate_desk,as_of=as_of).status
        require(CatalogueStatus.INVALID not in (pc_status,cc_status), "invalid_catalogue")
        require(ReleaseStatus.INVALID not in (pd_status,cd_status), "invalid_desk_evidence")
        require(p["sequence"] != 0 or (pc_status is CatalogueStatus.EMPTY and pd_status is ReleaseStatus.EMPTY),
                "unanchored_bootstrap")
        cat0,desk0,cat1,desk1 = (obj(v,1_048_576) for v in (prior_catalogue,prior_desk,candidate_catalogue,candidate_desk))
        _check_series("catalogue",p,n,cat0,cat1,pins[0]); _check_series("desk",p,n,desk0,desk1,pins[1])
        cat_count = _cat_transition(cat0,cat1,p,n)
        desk_count = _desk_transition(desk0,desk1)
        require(cc_status in (CatalogueStatus.READY,CatalogueStatus.EMPTY), "candidate_catalogue_inactive")
        require(cd_status in (ReleaseStatus.READY,ReleaseStatus.EMPTY), "desk_history_or_rights_inactive_manual_review")
        return TransitionReview("reviewable","continuity_checks_passed",cat_count,desk_count,len(n["retired"]),nc,nd,digest(candidate_continuity))
    except _Hold as e:
        return TransitionReview("hold",e.args[0])
    except (ValueError,UnicodeError,TypeError,KeyError,IndexError,OverflowError,RecursionError):
        return TransitionReview("hold","invalid_input")
