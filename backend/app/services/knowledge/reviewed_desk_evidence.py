"""Load a packaged, steward-reviewed responsible-desk release. No external source lookup.

A release supplies evidence to the field reconciler, not an office directory or
permission to act. An invalid/expired package never falls back to a cached one.
A new process cannot detect replacement with an entire older valid package;
that requires separate trusted deployment history.
"""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from importlib.resources import files
from urllib.parse import urlsplit

from app.services.knowledge.blueprint_reconcile import (
    Claim,
    Document,
    Field,
    Review,
    Scope,
    SourceKind,
)


class ReleaseStatus(StrEnum):
    READY = "ready"
    EMPTY = "empty"
    INVALID = "invalid"
    INACTIVE = "inactive"


@dataclass(frozen=True, slots=True)
class DeskRelease:
    status: ReleaseStatus
    revision: str
    registry: tuple[Document, ...] = ()
    claims: tuple[Claim, ...] = ()
    displayable: frozenset[str] = frozenset()


_FORMAT = "reviewed_desk_evidence_v1_bound_labels"
_ASSET = "reviewed_desk_evidence.v1.json"
_RIGHT = "public_desk_attribution"
_EMPTY = DeskRelease(ReleaseStatus.INVALID, "invalid-desk-release")
_KEY = re.compile(r"[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*\Z", re.ASCII)
_HOST = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\Z", re.ASCII)
_PATH = re.compile(r"/[a-zA-Z0-9._/-]{1,160}\Z", re.ASCII)


class BadRelease(ValueError):
    pass


def need(condition):
    if not condition:
        raise BadRelease("Invalid desk release.")


def object_pairs(pairs):
    obj = {}
    for k, v in pairs:
        need(k not in obj)
        obj[k] = v
    return obj


def fields(obj, names):
    need(type(obj) is dict and obj.keys() == set(names.split()))


def sequence(value, limit=512):
    need(type(value) is list and len(value) <= limit)
    return value


def key(s):
    need(type(s) is str and len(s) <= 64 and _KEY.fullmatch(s) and not re.search(r"\d{7}", s))
    public_metadata(s)
    return s


def day(x):
    need(type(x) is str and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", x))
    return date.fromisoformat(x)


def public_label(value, *, locator=False):
    # Fixed packaged public labels and short page/section locators only; never free notes,
    # contacts, addresses, query strings, opaque file locations or form data.
    need(type(value) is str and 1 <= len(value) <= 96 and value.strip() == value)
    need(unicodedata.normalize("NFC", value) == value and "  " not in value)
    need(value[0].isalpha() and len(value.split()) <= 10)
    public_metadata(value)
    for c in value:
        need(unicodedata.category(c)[0] in ("L", "M") or c in " -" or
             (locator and (c.isascii() and c.isdecimal() or c in ".:")))
    need(not re.search(r"\d{5,}", value))
    if locator:
        need(value.casefold().split()[0] in {"page", "section", "table", "paragraph", "annex", "annexure",
                                             "पृष्ठ", "धारा", "खंड", "अनुभाग", "పేజీ", "పేజి", "విభాగం", "సెక్షన్"})
    return value


def citation(url, host):
    need(type(host) is str and _HOST.fullmatch(host) and len(host) <= 100)
    need(host.rsplit(".", 1)[-1] not in {"local", "localhost", "internal", "test", "lan"})
    need(type(url) is str and url.isascii() and len(url) <= 280)
    u = urlsplit(url)
    need(u.scheme == "https" and u.netloc == host and u.hostname == host and not u.query and not u.fragment)
    need(_PATH.fullmatch(u.path) and not ({"", ".", ".."} & set(u.path[1:].split("/"))))
    need(not re.search(r"\d{7}", u.path) and url == f"https://{host}{u.path}")
    public_metadata(host + " " + u.path)
    return url


def scope(raw):
    fields(raw, "field jurisdiction activity place_role entity")
    need(raw["field"] == "responsible_desk" and raw["place_role"] == "work")
    jur, activity = raw["jurisdiction"], raw["activity"]
    need(type(jur) is str and jur.startswith("civil:") and type(activity) is str and activity.startswith("activity:"))
    parts = jur.removeprefix("civil:").split("/")
    need(len(parts) == 2)
    key(parts[0]); key(parts[1]); key(activity.removeprefix("activity:"))
    return key(raw["entity"]), Scope(Field.RESPONSIBLE_DESK, jur, activity, "work")


# Narrow screening for obvious private/contact prose in explicitly steward-reviewed
# public metadata. It is not a classifier for personal information.
_PRIVATE = frozenset("""
i me my mine our his her your email whatsapp mobile phone address residential
residence contact password account aadhaar pan call lives live is am are please
मेरा मेरी मेरे मुझे मेरा हमारी हमारा उनका उनका निजी पता मोबाइल फोन ईमेल व्हाट्सऐप
मुझसे करें करिए हूँ हूं रहता रहती है हैं
నా నాది మా మీ నాకు ఇంటి చిరునామా ఫోన్ ఫోను మొబైల్ ఇమెయిల్ ఈమెయిల్ వాట్సాప్ నివసిస్తాను సంప్రదించండి
""".split())
_PRIVATE_PHRASES = (
    "home address", "home is", "i live", "contact me", "call me", "naam hai",
    "mera ghar", "meri gali", "naa illu", "naa peru", "మా ఇల్లు", "నా ఇల్లు",
    "मेरे घर", "घर का पता", "संपर्क करें", "ఇంటి అడ్రస్",
)
_DESK_WORDS = frozenset("""
desk counter office cell bureau reception centre center department section branch registry
डेस्क काउंटर कार्यालय केंद्र केन्द्र कक्ष विभाग शाखा प्रकोष्ठ पटल
డెస్క్ కౌంటర్ కార్యాలయం కేంద్రం కేంద్ర కార్యాలయము విభాగం శాఖ
""".split())


def public_metadata(s):
    phrase = re.sub(r"[-_./:]+", " ", unicodedata.normalize("NFKC", s)).casefold()
    words = phrase.split()
    need(not (_PRIVATE & set(words)) and not any(term in phrase for term in _PRIVATE_PHRASES))


def label_ref(value):
    # Only grant-local opaque references, never private text or a global desk key.
    need(type(value) is str and re.fullmatch(r"desk-[0-9]{4}", value))
    return value


def reviewed_title(s, language):
    s = public_label(s)
    words = s.casefold().replace("-", " ").split()
    need(bool(_DESK_WORDS.intersection(words)))
    chars = [c for c in s if c.isalpha()]
    if language == "en":
        need(all(c.isascii() for c in chars))
    elif language == "te":
        need(all("\u0c00" <= c <= "\u0c7f" for c in chars))
    else:
        need(all("\u0900" <= c <= "\u097f" for c in chars))
    return s


@dataclass(frozen=True, slots=True)
class PublicDeskName:
    title: str
    from_day: date
    through_day: date
    checked: date


def reviewed_grants(raw, *, did, published, language, issued):
    names = {}
    scopes = set()
    for grant in sequence(raw, 128):
        fields(grant, "scope public_desk_labels")
        subject = scope(grant["scope"])
        need(subject not in scopes)
        scopes.add(subject)
        labels = sequence(grant["public_desk_labels"], 32)
        need(bool(labels))
        for item in labels:
            fields(item, "ref language title display_class review document_id steward checked effective expires")
            need(item["document_id"] == did and item["display_class"] == "public_office_desk_title")
            need(item["review"] == "reviewed_for_public_display" and item["language"] == language)
            key(item["steward"])
            ident = (*subject, label_ref(item["ref"]))
            checked, start, end = (day(item[k]) for k in ("checked", "effective", "expires"))
            need(ident not in names and published <= checked <= issued and start <= end and checked <= end)
            names[ident] = PublicDeskName(reviewed_title(item["title"], language), start, end, checked)
    need(bool(scopes))
    return frozenset(scopes), names


def document(raw, issued):
    fields(raw, "id kind authority_id authority_label host original_url locator language published rights grants")
    need(raw["kind"] == "official" and raw["language"] in ("en", "te", "hi"))
    auth = key(raw["authority_id"])
    label = public_label(raw["authority_label"])
    url, locator = citation(raw["original_url"], raw["host"]), public_label(raw["locator"], locator=True)
    published = day(raw["published"])
    rights = raw["rights"]
    fields(rights, "reuse public_metadata_reviewed steward checked valid_from valid_through")
    need(rights["reuse"] == _RIGHT and rights["public_metadata_reviewed"] is True)
    key(rights["steward"])
    checked, start, end = (day(rights[n]) for n in ("checked", "valid_from", "valid_through"))
    need(published <= checked <= issued and start <= end and checked <= end)
    grants, names = reviewed_grants(raw["grants"], did=key(raw["id"]), published=published,
                                    language=raw["language"], issued=issued)
    doc = Document(key(raw["id"]), label, SourceKind.OFFICIAL, url, locator, raw["language"],
                   published, _RIGHT, frozenset(grants))
    return doc, (auth, label, raw["host"]), (start, end), names


def claim(raw, docs, titles, issued):
    fields(raw, "id scope document_id public_label_ref unit effective expires retrieved checked review_by state steward supersedes")
    ent, s = scope(raw["scope"])
    did = key(raw["document_id"])
    need(did in docs and (ent, s) in docs[did].grants)
    need(raw["unit"] == "text" and raw["state"] in ("reviewed", "withdrawn"))
    effective, expires, retrieved, checked, review_by = (day(raw[n]) for n in
        ("effective", "expires", "retrieved", "checked", "review_by"))
    need(docs[did].published <= retrieved <= checked <= issued and checked <= review_by and effective <= expires)
    # A claim cannot introduce a display string: use only this exact grant's
    # public title on this originating document, entity, field and work scope.
    name = titles[did].get((ent, s, label_ref(raw["public_label_ref"])))
    need(name is not None and name.from_day <= effective <= expires <= name.through_day
         and name.checked <= checked)
    ids = tuple(key(i) for i in sequence(raw["supersedes"], 128))
    need(len(set(ids)) == len(ids) and (raw["state"] != "withdrawn" or bool(ids)))
    return Claim(key(raw["id"]), ent, s, did, name.title, "text", effective, expires,
                 retrieved, checked, review_by, Review(raw["state"]), key(raw["steward"]), ids)


def _displayable(rows, docs, windows, display_names, today: date) -> frozenset[str]:
    """Historical reconciliation runs first. Denied names must not be selected as fallbacks."""
    # Never revive a withdrawn original as a renamed revision on the same document.
    # Scope and originating issuer/document are part of the key: independent desks
    # in different places are not tainted by matching human-readable labels.
    def subject(c):
        doc = docs[c.document_id]
        return (doc.authority, doc.original_url, doc.published, c.entity, c.scope, c.unit)
    denied = {c.id for c in rows.values() if c.state is Review.WITHDRAWN and c.effective <= today}
    todo = list(denied)
    while todo:
        for ancestor in rows[todo.pop()].supersedes:
            if ancestor not in denied:
                denied.add(ancestor)
                todo.append(ancestor)
    # A withdrawal is durable after its own expiry or review deadline. A revived
    # ID/dated copy of the same withdrawn source text is still not a new source.
    # Take the full closure over same-original display subjects AND descendants
    # of denied rows. A one-pass date sort is insufficient: a later descendant
    # can expose that an earlier, otherwise indistinguishable alias was denied.
    copies, successors = {}, {}
    for c in rows.values():
        copies.setdefault(subject(c), []).append(c.id)
        for predecessor in c.supersedes:
            successors.setdefault(predecessor, []).append(c.id)
    todo = list(denied)
    while todo:
        ident = todo.pop()
        for related in (*copies.pop(subject(rows[ident]), ()), *successors.get(ident, ())):
            if related not in denied:
                denied.add(related)
                todo.append(related)
    return frozenset(c.id for c in rows.values() if c.id not in denied and c.state is Review.REVIEWED
                     and c.checked <= today <= c.review_by
                     and windows[c.document_id][0] <= today <= windows[c.document_id][1]
                     and display_names[c.id].checked <= today <= display_names[c.id].through_day
                     and today >= display_names[c.id].from_day)


def _parse(raw: bytes, as_of: date, display_on: date | None) -> DeskRelease:
    today = as_of if display_on is None else display_on
    need(type(today) is date)
    need(type(as_of) is date and type(raw) is bytes and 0 < len(raw) <= 1_000_000)
    release = json.loads(raw.decode("utf-8"), object_pairs_hook=object_pairs)
    fields(release, "format revision status issued valid_through documents claims")
    need(release["format"] == _FORMAT)
    tag = key(release["revision"])
    need(len(tag) <= 36)  # opaque revision <= 101 chars in the existing F05 response
    rev = tag + ":" + hashlib.sha256(raw).hexdigest()
    docs_in, claims_in = sequence(release["documents"]), sequence(release["claims"])
    if release["status"] == "empty":
        need(not docs_in and not claims_in and release["issued"] is None and release["valid_through"] is None)
        return DeskRelease(ReleaseStatus.EMPTY, rev)
    need(release["status"] == "reviewed" and docs_in and claims_in)
    issued, until = day(release["issued"]), day(release["valid_through"])
    need(issued <= until)
    docs, issuers, namespaces, names, originals, windows = {}, {}, {}, {}, {}, {}
    titles = {}
    for entry in docs_in:
        d, authority, window, reviewed_names = document(entry, issued)
        titles[d.id] = reviewed_names
        aid, label, host = authority
        need(d.id not in docs and namespaces.setdefault(aid, (label, host)) == (label, host))
        # Reconciler uses its public authority label for revision lineage; do not
        # allow two independent authority IDs to impersonate that same public key.
        need(names.setdefault(label.casefold(), aid) == aid)
        need(originals.setdefault(d.original_url, (aid, d.published)) == (aid, d.published))
        docs[d.id], issuers[d.id] = d, aid
        windows[d.id] = window
    rows, display_names = {}, {}
    for entry in claims_in:
        c = claim(entry, docs, titles, issued)
        need(c.id not in rows and c.id not in docs)
        rows[c.id] = c
        display_names[c.id] = titles[c.document_id][(c.entity, c.scope, entry["public_label_ref"])]
    need(set(docs) == {c.document_id for c in rows.values()})
    for c in rows.values():
        for predecessor in c.supersedes:
            old = rows.get(predecessor)
            need(old is not None and old.scope == c.scope and old.entity == c.entity)
            need(issuers[old.document_id] == issuers[c.document_id])
            # Strictly increasing effective dates make any cycle (including a
            # self edge) impossible, irrespective of package ordering.
            need(old.effective < c.effective and docs[old.document_id].published <= docs[c.document_id].published)
    if (not issued <= today <= until or not any(lo <= today <= hi for lo, hi in windows.values())
            or (display_on is None and not all(lo <= today <= hi for lo, hi in windows.values()))):
        return DeskRelease(ReleaseStatus.INACTIVE, rev)
    # Never discard a stale/replaced/withdrawn row here: the reconciler uses
    # its identity after expiry so an older desk cannot accidentally reappear.
    return DeskRelease(ReleaseStatus.READY, rev, tuple(docs.values()), tuple(rows.values()),
                       _displayable(rows, docs, windows, display_names, today))


def parse_release(raw: bytes, *, as_of: date, display_on: date | None = None) -> DeskRelease:
    """Pure package-decoding seam, not an intake/registration API."""
    try:
        return _parse(raw, as_of, display_on)
    except (ValueError, TypeError, KeyError, OverflowError, RecursionError):
        return _EMPTY


def load_desk_evidence(*, as_of: date, display_on: date | None = None) -> DeskRelease:
    """Read only the fixed package resource. Never reuse a prior success."""
    try:
        raw = files(__package__).joinpath(_ASSET).read_bytes()
    except (OSError, ModuleNotFoundError):
        return _EMPTY
    return parse_release(raw, as_of=as_of, display_on=display_on)
