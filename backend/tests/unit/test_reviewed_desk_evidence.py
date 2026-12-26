"""Synthetic package evidence only. No official sources, contacts or actions."""
import copy
import json
from datetime import date, timedelta
from types import SimpleNamespace

import pytest

from app.services.knowledge import reviewed_desk_evidence as ev
from app.services.knowledge.blueprint_reconcile import (
    Field,
    Query,
    Review,
    Scope,
    Status,
    reconcile,
)

DAY = date.fromisoformat("2026-02-10")
SCOPE = {"field": "responsible_desk", "jurisdiction": "civil:fiction-state/fiction-body",
         "activity": "activity:repair-bags", "place_role": "work", "entity": "fiction-estate"}


def label(ref, title, doc="notice-a", lang="en"):
    return {"ref": ref, "title": title, "language": lang, "display_class": "public_office_desk_title",
            "review": "reviewed_for_public_display", "document_id": doc, "steward": "review-team",
            "checked": "2026-01-03", "effective": "2026-01-04", "expires": "2026-06-10"}


def fixture():
    doc = {"id": "notice-a", "kind": "official", "authority_id": "fiction-council",
           "authority_label": "Fictional Civic Council", "host": "notices.civic.invalid",
           "original_url": "https://notices.civic.invalid/bulletins/work", "locator": "Section 2",
           "language": "en", "published": "2026-01-01",
           "rights": {"reuse": "public_desk_attribution", "public_metadata_reviewed": True,
                      "steward": "review-team", "checked": "2026-01-03", "valid_from": "2026-01-01",
                      "valid_through": "2026-06-30"}, "grants": [{"scope": copy.deepcopy(SCOPE), "public_desk_labels": [label("desk-0001", "Fictional Repair Counter")]}]}
    c = {"id": "rev-a", "scope": copy.deepcopy(SCOPE), "document_id": doc["id"], "unit": "text",
         "public_label_ref": "desk-0001", "effective": "2026-01-04",
         "expires": "2026-06-10", "retrieved": "2026-01-02", "checked": "2026-01-03",
         "review_by": "2026-06-10", "state": "reviewed", "steward": "review-team", "supersedes": []}
    return {"format": "reviewed_desk_evidence_v1_bound_labels", "revision": "mock-r1", "status": "reviewed",
            "issued": "2026-02-01", "valid_through": "2026-06-30", "documents": [doc], "claims": [c]}


def binary(raw):
    return json.dumps(raw, ensure_ascii=False, sort_keys=True).encode()


def load(raw, day=DAY):
    return ev.parse_release(binary(raw), as_of=day)


def query(rel, *, civil=None, activity=None, role="work", day=DAY):
    scope = Scope(Field.RESPONSIBLE_DESK, civil or SCOPE["jurisdiction"], activity or SCOPE["activity"], role)
    return reconcile(Query(scope, None), rel.claims, rel.registry, as_of=day)


def child(raw, *, revision="rev-b", value="Fictional Craft Desk", state="reviewed", supersedes=("rev-a",)):
    c = copy.deepcopy(raw["claims"][0])
    ref = f"desk-{len(raw['claims']) + 1:04d}"
    raw["documents"][0]["grants"][0]["public_desk_labels"].append(label(ref, value))
    c.update(id=revision, public_label_ref=ref, state=state, effective="2026-02-01", supersedes=list(supersedes))
    raw["claims"].append(c)
    return c


def test_real_empty_has_no_reviewed_sources_or_choices():
    r = ev.load_desk_evidence(as_of=DAY)
    assert r.status is ev.ReleaseStatus.EMPTY and r.revision.startswith("empty-desk-evidence-v1:")
    assert r.claims == r.registry == () and query(r).value is None


def test_match_is_only_a_citable_scoped_evidence_result():
    raw = fixture()
    r = load(raw)
    assert r.status is ev.ReleaseStatus.READY and r == load(copy.deepcopy(raw))
    q = query(r)
    assert q.status is Status.COMPATIBLE and q.value == "Fictional Repair Counter" and not q.usable_for_action
    assert q.citations[0].original_url == raw["documents"][0]["original_url"]
    assert q.citations[0].locator == "Section 2" and q.citations[0].verified == date(2026, 1, 3)
    assert all(query(r, **attr).value is None for attr in (
        {"civil": "civil:fiction-state/other"}, {"role": "delivery"}, {"activity": "activity:other"}))
    old = r.revision
    doc = raw["documents"][0]
    doc["language"] = "hi"
    doc["grants"][0]["public_desk_labels"][0].update(language="hi", title="दस्तकारी केंद्र")
    assert load(raw).revision != old and query(load(raw)).value == "दस्तकारी केंद्र"
    with pytest.raises((AttributeError, TypeError)):
        r.claims[0].value = "Other"


@pytest.mark.parametrize(("kind", "result"), [("active", "Fictional Craft Desk"), ("expired", None),
                           ("overdue", None), ("withdrawn", None)])
def test_supersession_is_not_a_delete_or_last_writer_wins(kind, result):
    raw = fixture()
    c = child(raw)
    if kind == "expired":
        c["expires"] = "2026-02-07"
    if kind == "overdue":
        c["review_by"] = "2026-02-07"
    if kind == "withdrawn":
        c["state"] = "withdrawn"
    raw["claims"].reverse()  # no array-order winner
    r = load(raw)
    assert r.status is ev.ReleaseStatus.READY and len(r.claims) == 2
    assert query(r).value == result
    assert (query(r).status is Status.COMPATIBLE) == (result is not None)


def test_chain_preserves_expired_replacement_and_withdrawn_tombstone():
    raw = fixture()
    b = child(raw)
    b["expires"] = "2026-02-02"
    c = child(raw, revision="rev-c", state="withdrawn", supersedes=("rev-b",))
    c["effective"] = "2026-02-03"
    raw["claims"] = [c, raw["claims"][0], b]
    r = load(raw)
    assert len(r.claims) == 3 and any(x.state is Review.WITHDRAWN for x in r.claims)
    assert query(r).value is None and not query(r).usable_for_action


def test_conflicting_independent_officials_retained_not_ranked():
    raw = fixture()
    doc = copy.deepcopy(raw["documents"][0])
    doc.update(id="notice-b", authority_id="other-office", authority_label="Other Fictional Authority",
               host="second.invalid", original_url="https://second.invalid/notice")
    raw["documents"].append(doc)
    child(raw, supersedes=())["document_id"] = doc["id"]
    doc["grants"] = copy.deepcopy(raw["documents"][0]["grants"])
    for item in doc["grants"][0]["public_desk_labels"]:
        item["document_id"] = doc["id"]
    r = load(raw)
    assert len(r.registry) == len(r.claims) == 2
    assert query(r).status is Status.CONFLICT and query(r).value is None


@pytest.mark.parametrize(("path", "value"), [
    ("doc.kind","listing"), ("doc.host","office.invalid"), ("doc.original_url","http://notices.civic.invalid/a"),
    ("doc.original_url","https://notices.civic.invalid/a?email=private"), ("doc.original_url","https://x@y.invalid/a"),
    ("doc.original_url","https://notices.civic.invalid/a/../hidden"), ("doc.locator","x@y.invalid"),
    ("doc.published","2026-01-04"), ("doc.language","any"), ("doc.authority_label","Call 9999999999"),
    ("rights.reuse","unknown"), ("rights.public_metadata_reviewed",False), ("rights.checked","2026-02-29"),
    ("rights.steward",""), ("grant.entity","another"), ("grant.place_role","sell"), ("grant.jurisdiction","postal:000000"),
    ("grant.activity","bogus"), ("grant.field","official_fee"), ("claim.unit","INR"), ("claim.document_id","missing"),
    ("claim.value","desk@example.invalid"), ("claim.value","Fictional mobile 123456789"), ("claim.state","pending"),
    ("claim.steward",""), ("claim.review_by","2026-01-01"), ("claim.checked","2026-07-01"), ("claim.expires",None),
    ("claim.supersedes", ["absent"]), ("claim.supersedes", ["rev-a"]), ("claim.supersedes", ["rev-a","rev-a"]),
    ("claim.unknown", True), ("release.valid_through","2026-01-01")])
def test_whole_release_is_withheld_even_for_one_bad_row(path, value):
    raw = fixture()
    doc, c = raw["documents"][0], raw["claims"][0]
    sub, name = path.split(".")
    {"doc": doc, "rights": doc["rights"], "grant": doc["grants"][0]["scope"], "claim": c, "release": raw}[sub][name] = value
    r = load(raw)
    assert r.status is ev.ReleaseStatus.INVALID and r.claims == r.registry == () and query(r).value is None


@pytest.mark.parametrize("kind", ["duplicate-doc","duplicate-claim","cycle","cross-scope","cross-entity",
                                 "cross-issuer","older-publication","duplicate-grant","bare-withdrawal",
                                 "different-issuer-same-label","document-id-as-claim"])
def test_lineage_and_grants_all_validate_atomically(kind):
    raw = fixture()
    d, a = raw["documents"][0], raw["claims"][0]
    b = child(raw)
    if kind == "duplicate-doc":
        raw["documents"].append(copy.deepcopy(d))
    elif kind == "duplicate-claim":
        raw["claims"].append(copy.deepcopy(a))
    elif kind == "cycle":
        a["supersedes"] = [b["id"]]
    elif kind in ("cross-scope","cross-entity"):
        b["scope"]["jurisdiction" if kind == "cross-scope" else "entity"] = (
            "civil:fiction-state/other" if kind == "cross-scope" else "other-entity")
        d["grants"].append({"scope":copy.deepcopy(b["scope"]), "public_desk_labels":copy.deepcopy(d["grants"][0]["public_desk_labels"])})
    elif kind in ("cross-issuer","older-publication","different-issuer-same-label"):
        other = copy.deepcopy(d)
        other.update(id="notice-b", original_url="https://notices.civic.invalid/other")
        if kind == "older-publication":
            other["published"] = "2025-12-31"
        else:
            other["authority_id"] = "another"
            if kind == "cross-issuer":
                other["authority_label"] = "Another Office"
        for item in other["grants"][0]["public_desk_labels"]:
            item["document_id"] = other["id"]
        raw["documents"].append(other)
        b["document_id"] = other["id"]
    elif kind == "bare-withdrawal":
        a["state"] = "withdrawn"
    elif kind == "document-id-as-claim":
        b["id"] = d["id"]
    else:
        d["grants"].append(copy.deepcopy(d["grants"][0]))
    r = load(raw)
    assert r.status is ev.ReleaseStatus.INVALID and not r.registry and not r.claims


def test_release_and_independent_rights_dates_both_control_visibility():
    raw = fixture()
    assert load(raw,date(2026,1,31)).status is ev.ReleaseStatus.INACTIVE
    assert load(raw,date(2026,7,1)).status is ev.ReleaseStatus.INACTIVE
    raw["documents"][0]["rights"]["valid_through"] = "2026-02-09"
    disabled = load(raw)
    assert disabled.status is ev.ReleaseStatus.INACTIVE and not disabled.registry and not disabled.claims
    assert load(raw, DAY-timedelta(days=1)).status is ev.ReleaseStatus.READY


def test_fixed_package_reloaded_failed_second_read_never_reuses_previous(monkeypatch):
    inputs = iter([binary(fixture()), b'{"format":1,"format":2}', FileNotFoundError()])
    def read_bytes():
        v = next(inputs)
        if isinstance(v, Exception):
            raise v
        return v
    def join(name):
        assert name == "reviewed_desk_evidence.v1.json"
        return SimpleNamespace(read_bytes=read_bytes)
    monkeypatch.setattr(ev, "files", lambda pkg: SimpleNamespace(joinpath=join))
    assert ev.load_desk_evidence(as_of=DAY).status is ev.ReleaseStatus.READY
    for _ in range(2):
        r = ev.load_desk_evidence(as_of=DAY)
        assert r.status is ev.ReleaseStatus.INVALID and r.claims == r.registry == ()


@pytest.mark.parametrize(("lang","marker"), [
    ("en","My home address is Fictional Lane"),
    ("hi","मेरा घर काल्पनिक गली में है"),
    ("te","నా ఇంటి చిరునామా ఊహా వీధి"),
])
@pytest.mark.parametrize("where", ["claim-value", "claim-ref", "name-ref", "title", "authority", "locator"])
def test_private_sentence_never_becomes_a_desk_or_source(lang, marker, where):
    raw = fixture()
    doc, c = raw["documents"][0], raw["claims"][0]
    doc["language"] = lang
    name = doc["grants"][0]["public_desk_labels"][0]
    healthy = {"en": "Municipal Registration Desk", "hi": "नगर पंजीकरण कक्ष", "te": "నగర నమోదు కేంద్రం"}
    name.update(language=lang, title=healthy[lang])
    assert query(load(raw)).value == healthy[lang]
    if where == "claim-value":
        c["value"] = marker
    elif where == "claim-ref":
        c["public_label_ref"] = marker
    elif where == "name-ref":
        c["public_label_ref"] = name["ref"] = marker
    elif where == "title":
        name["title"] = marker + " " + healthy[lang].split()[-1]
    elif where == "authority":
        doc["authority_label"] = marker
    elif where == "locator":
        doc["locator"] = "Section " + marker
    r = load(raw)
    assert r.status is ev.ReleaseStatus.INVALID and r.claims == r.registry == ()


@pytest.mark.parametrize(("key","value"), [
    ("title","Fictional Lane"), ("title","Please Call The Office"), ("title","Person is at the Desk"),
    ("title","Phone Number Desk"), ("title","-Fictional Counter"), ("title","Visitor's Desk"),
    ("review","pending"), ("display_class","private_name"), ("language","hi"), ("document_id","notice-other"),
    ("checked","2026-01-07"), ("effective","2026-01-05"), ("expires","2026-06-09"),
    ("steward",""), ("ref","desk-XXXX"),
])
def test_unusable_name_never_resolves_to_a_scope(key, value):
    raw = fixture()
    raw["documents"][0]["grants"][0]["public_desk_labels"][0][key] = value
    assert load(raw).status is ev.ReleaseStatus.INVALID


def test_exact_ref_is_not_global_or_transferable_between_target_grants():
    raw = fixture()
    doc, c = raw["documents"][0], raw["claims"][0]
    grant = copy.deepcopy(doc["grants"][0])
    grant["scope"]["entity"] = "second-institution"
    grant["public_desk_labels"][0].update(ref="desk-9999", title="Another Office")
    doc["grants"].append(grant)
    c["public_label_ref"] = "desk-9999"
    assert load(raw).status is ev.ReleaseStatus.INVALID
    c["scope"]["entity"] = "second-institution"
    assert query(load(raw)).value == "Another Office"
    dup = copy.deepcopy(grant["public_desk_labels"][0])
    dup["title"] = "Different Office"
    grant["public_desk_labels"].append(dup)
    assert load(raw).status is ev.ReleaseStatus.INVALID


def test_citation_path_or_projected_identifiers_cannot_encode_obvious_private_sentence():
    for where in ("url", "doc-id", "claim-id", "revision", "authority-id"):
        raw = fixture()
        words = "my-home-address-is-fictional-lane"
        d = raw["documents"][0]
        if where == "url":
            d["original_url"] = "https://notices.civic.invalid/" + words
        elif where == "doc-id":
            d["id"] = raw["claims"][0]["document_id"] = d["grants"][0]["public_desk_labels"][0]["document_id"] = words
        elif where == "claim-id":
            raw["claims"][0]["id"] = words
        elif where == "authority-id":
            d["authority_id"] = words
        else:
            raw["revision"] = words
        assert load(raw).status is ev.ReleaseStatus.INVALID


def test_release_identity_and_positive_label_fit_existing_wire_bounds_exactly():
    raw = fixture()
    raw["revision"] = "r"*36
    label_value = raw["documents"][0]["grants"][0]["public_desk_labels"][0]["title"]
    r = load(raw)
    assert len(r.revision) == 101 and query(r).value == label_value
    raw["revision"] += "r"
    assert load(raw).status is ev.ReleaseStatus.INVALID
