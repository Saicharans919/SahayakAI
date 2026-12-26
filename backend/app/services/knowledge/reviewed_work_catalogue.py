"""Offline reviewed public names only. No geographic resolver, desk, policy or serviceability claims.

Only the fixed packaged release can be loaded by application code. Its vocabulary is
steward-reviewed, not self-certifying: syntax checks cannot establish actual public
rights or identify every personal name. The initial release deliberately has no names.
"""
import hashlib
import json
import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from importlib import resources
from urllib.parse import urlsplit

_LOCALES = ("en", "te", "hi")
_ASSET = "reviewed_work_catalogue.v1.json"
_KEY = re.compile(r"[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*")
_MAX = 1024 * 1024


class CatalogueStatus(StrEnum):
    READY = "ready"
    EMPTY = "empty"
    INVALID = "invalid"
    EXPIRED = "expired"
    NOT_EFFECTIVE = "not_effective"


@dataclass(frozen=True)
class AreaKey:
    state_key: str
    civil_area_key: str


@dataclass(frozen=True)
class WorkArea:
    key: AreaKey
    state_label: str
    civil_area_label: str


@dataclass(frozen=True)
class Activity:
    key: str
    label: str


@dataclass(frozen=True)
class CatalogueOptions:
    status: CatalogueStatus
    release_revision: str | None
    as_of: date | None
    locale: str | None
    areas: tuple[WorkArea, ...] = ()
    activities: tuple[Activity, ...] = ()


@dataclass(frozen=True)
class ReviewedSelection:
    """Two independent reviewed *vocabulary choices*, not evidence the activity is offered here."""
    release_revision: str
    as_of: date
    locale: str
    area: WorkArea
    activity: Activity


@dataclass(frozen=True)
class _Entry:
    key: AreaKey | str
    # Locale order is fixed. Area entries carry (state label, civil area label), activity (label,).
    labels: tuple[tuple[str, ...], ...]
    first: date
    last: date
    display_first: date
    display_last: date


@dataclass(frozen=True)
class Catalogue:
    _revision: str | None
    _first: date | None = None
    _last: date | None = None
    _entries: tuple[_Entry, ...] = ()

    def options(self, as_of: date, locale: str, *, display_on: date | None = None) -> CatalogueOptions:
        # Historical label applicability and current authority to reproduce it are separate.
        today = as_of if display_on is None else display_on
        if type(as_of) is not date or type(today) is not date or locale not in _LOCALES or self._revision is None:
            return CatalogueOptions(CatalogueStatus.INVALID, None, as_of if type(as_of) is date else None,
                                    locale if locale in _LOCALES else None)
        def hold(status):
            return CatalogueOptions(status, self._revision, as_of, locale)
        if not self._entries:
            return hold(CatalogueStatus.EMPTY)
        if self._last is None or today > self._last:
            return hold(CatalogueStatus.EXPIRED)
        if self._first is None or today < self._first:
            return hold(CatalogueStatus.NOT_EFFECTIVE)
        rows = tuple(e for e in self._entries if e.first <= as_of <= e.last
                     and e.display_first <= today <= e.display_last)
        # Preserve an independently usable pair; don't leak one side of a pair
        # where the other has lost its applicable name or display authority.
        for cls in (AreaKey, str):
            group = [e for e in self._entries if isinstance(e.key, cls)]
            if group and not any(isinstance(e.key, cls) for e in rows):
                return hold(CatalogueStatus.EXPIRED if any(as_of > e.last or today > e.display_last for e in group)
                            else CatalogueStatus.NOT_EFFECTIVE)
        i = _LOCALES.index(locale)
        areas = tuple(WorkArea(e.key, *e.labels[i]) for e in rows if isinstance(e.key, AreaKey))
        activities = tuple(Activity(e.key, e.labels[i][0]) for e in rows if isinstance(e.key, str))
        return CatalogueOptions(CatalogueStatus.READY, self._revision, as_of, locale, areas, activities)

    def select(self, release_revision: str, area_key: AreaKey, activity_key: str, *,
               as_of: date, locale: str, display_on: date | None = None) -> ReviewedSelection | None:
        options = self.options(as_of, locale, display_on=display_on)
        if options.status != CatalogueStatus.READY or options.release_revision != release_revision:
            return None
        area = next((item for item in options.areas if item.key == area_key), None)
        activity = next((item for item in options.activities if item.key == activity_key), None)
        return ReviewedSelection(release_revision, as_of, locale, area, activity) if area and activity else None


def _require(condition):
    if not condition:
        raise ValueError("Invalid work catalogue.")


def _object(value, *keys):
    _require(type(value) is dict and set(value) == set(keys))
    return value


def _key(value):
    _require(type(value) is str and len(value) <= 64 and _KEY.fullmatch(value) is not None)
    return value


def _day(value):
    _require(type(value) is str and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value) is not None)
    return date.fromisoformat(value)


def _label(value, locale=None):
    _require(type(value) is str and 1 <= len(value) <= 96 and value == value.strip() and "  " not in value)
    # Bounded public labels, never prose, URLs, instructions, phone/ID numbers or an uploaded address.
    _require(all(unicodedata.category(c)[0] in "LM" or c.isdecimal() or c in " -()" for c in value))
    _require(sum(c.isdecimal() for c in value) <= 3)
    phrase = unicodedata.normalize("NFKC", value).casefold()
    # Clear personal/contact prose cannot be used as a short public catalogue name.
    private = ("call me", "my phone", "my home", "contact me", "my address", "my name",
               "phone number", "whatsapp", "నా ఫోన్", "నన్ను సంప్రదించ", "నా చిరునామా",
               "నా పేరు", "मेरा फोन", "मेरा फ़ोन", "मेरा पता", "मेरा नाम", "मुझसे संपर्क")
    _require(not any(word in phrase for word in private))
    letters = [c for c in value if unicodedata.category(c).startswith("L")]
    _require(bool(letters))
    if locale:
        script = {"en": "LATIN", "te": "TELUGU", "hi": "DEVANAGARI"}[locale]
        _require(any(script in unicodedata.name(c, "") for c in letters))
    return value


def _fold(label):
    # This is a collision check, not translation or a fuzzy route for selection.
    return unicodedata.normalize("NFKC", label).casefold()


def _pairs(values):
    result = {}
    for k, v in values:
        _require(k not in result)
        result[k] = v
    return result


def _scope(value):
    _require(type(value) is dict)
    if value.get("purpose") == "civil_work_area_names":
        _object(value, "purpose", "place_role", "state_key", "civil_area_key")
        _require(value["place_role"] == "work")
        return AreaKey(_key(value["state_key"]), _key(value["civil_area_key"]))
    _object(value, "purpose", "activity_key")
    _require(value["purpose"] == "activity_vocabulary_only")
    return _key(value["activity_key"])


def _dates(row):
    effective, expires, checked, due = (_day(row[k]) for k in ("effective", "expires", "verified", "review_by"))
    _require(effective <= expires and checked <= due and max(effective, checked) <= min(expires, due))
    return max(effective, checked), min(expires, due), checked


def _doc(row):
    _object(row, "id", "authority", "original_url", "locator", "published", "status", "scope", "reuse",
            "languages", "effective", "expires", "verified", "review_by")
    ident, scope = _key(row["id"]), _scope(row["scope"])
    _require(row["status"] == "reviewed" and row["reuse"] == "display_public_catalogue_names_only")
    _require(type(row["languages"]) is list and len(row["languages"]) == 3 and set(row["languages"]) == set(_LOCALES))
    _label(row["authority"]); _label(row["locator"])
    url = row["original_url"]
    _require(type(url) is str and 1 <= len(url) <= 320 and not any(c.isspace() or ord(c) < 32 for c in url))
    parsed = urlsplit(url)
    _require(parsed.scheme == "https" and bool(parsed.hostname) and parsed.username is None and
             parsed.password is None and parsed.port in (None, 443) and not parsed.query and not parsed.fragment and "\\" not in url)
    first, last, verified = _dates(row)
    published = _day(row["published"])
    _require(published <= verified)
    return ident, (scope, first, last, published, verified)


def _decode(raw: bytes) -> Catalogue:
    """Private parser used only by the fixed packaged loader and fictional tests; not HTTP input."""
    try:
        _require(type(raw) is bytes and 0 < len(raw) <= _MAX)
        data = _object(json.loads(raw.decode("utf-8"), object_pairs_hook=_pairs),
                       "format", "revision", "status", "as_of", "valid_through", "documents", "entries")
        _require(data["format"] == "reviewed_work_catalogue_v1")
        rev = _key(data["revision"]) + ":" + hashlib.sha256(raw).hexdigest()
        _require(all(type(data[k]) is list and len(data[k]) <= 1024 for k in ("documents", "entries")))
        if data["status"] == "empty":
            _require(data["as_of"] is None and data["valid_through"] is None and not data["documents"] and not data["entries"])
            return Catalogue(rev)
        _require(data["status"] == "reviewed" and bool(data["documents"]) and bool(data["entries"]))
        start, end = _day(data["as_of"]), _day(data["valid_through"])
        _require(start <= end)
        documents = {}
        for raw_doc in data["documents"]:
            key, rights = _doc(raw_doc)
            _require(key not in documents and rights[4] <= start)
            documents[key] = rights
        entries, scopes, seen_docs = [], set(), set()
        state_spellings, localized = {}, {}
        def unique(k, v):
            previous = localized.setdefault(k, v)
            _require(previous == v)
        for row in data["entries"]:
            _object(row, "scope", "document_id", "status", "public_name_class", "translations",
                    "effective", "expires", "verified", "review_by")
            scope, doc = _scope(row["scope"]), _key(row["document_id"])
            _require(scope not in scopes and row["status"] == "reviewed" and doc in documents)
            _require(row["public_name_class"] == "public_catalogue_label" and documents[doc][0] == scope)
            scopes.add(scope); seen_docs.add(doc)
            first, last, checked = _dates(row)
            _require(documents[doc][3] <= checked <= start)
            first, last = max(first, documents[doc][1]), min(last, documents[doc][2])
            display_first, display_last = max(checked, documents[doc][1]), min(_day(row["review_by"]), documents[doc][2])
            labels = []
            trans = _object(row["translations"], *_LOCALES)
            for lang in _LOCALES:
                is_area = isinstance(scope, AreaKey)
                label_keys = ("state_label", "area_label") if is_area else ("activity_label",)
                t = _object(trans[lang], "review", "document_id", "verified", "review_by", *label_keys)
                _require(t["review"] == "reviewed_for_public_display" and t["document_id"] == doc)
                verified, due = _day(t["verified"]), _day(t["review_by"])
                _require(documents[doc][3] <= verified <= start and verified <= due)
                first, last = max(first, verified), min(last, due)
                display_first, display_last = max(display_first, verified), min(display_last, due)
                values = tuple(_label(t[k], lang) for k in label_keys)
                labels.append(values)
                if is_area:
                    _require(state_spellings.setdefault((lang, scope.state_key), values[0]) == values[0])
                    unique(("state", lang, _fold(values[0])), scope.state_key)
                    unique(("area", lang, scope.state_key, _fold(values[1])), scope)
                else:
                    unique(("activity", lang, _fold(values[0])), scope)
            _require(first <= last)
            entries.append(_Entry(scope, tuple(labels), first, last, display_first, display_last))
        _require(seen_docs == set(documents))
        return Catalogue(rev, start, end, tuple(entries))
    except (UnicodeError, ValueError, TypeError, KeyError, RecursionError, OverflowError):
        return Catalogue(None)


def load_catalogue() -> Catalogue:
    """Reload this install\u0027s fixed asset for every options/selection request, never a last-good cache."""
    try:
        with resources.files(__package__).joinpath(_ASSET).open("rb") as stream:
            return _decode(stream.read(_MAX + 1))
    except (OSError, UnicodeError):
        return Catalogue(None)
