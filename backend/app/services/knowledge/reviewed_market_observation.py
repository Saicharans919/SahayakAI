"""Fixed, stewarded historical market observations. The bundled v1 release is empty.

Nothing here discovers sources or verifies a publisher, legal grant, buyer,
current price, or willingness to sell. Only explicit reviewed release fields
can support an exact historical match for internal use. No route owns this API.
"""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date
from enum import StrEnum
from importlib import resources
from urllib.parse import urlsplit


_ASSET = "reviewed_market_observation.v1.json"
_FORMAT = "reviewed_market_observation_v1"
_MAX_BYTES = 512 * 1024
_MAX_ROWS = 512
_MAX_MEASURE = 500
_MAX_PAISE = 9_007_199_254_740_991
_KEY = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*", re.ASCII)
_DAY = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", re.ASCII)
_HASH = re.compile(r"[a-f0-9]{64}", re.ASCII)
_DOMAIN = re.compile(r"(?:[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}", re.ASCII)
_PATH = re.compile(r"/[A-Za-z0-9_./-]+", re.ASCII)
_RESERVED = {"unknown", "unresolved", "unspecified", "pending", "none", "any", "default", "not-applicable"}
_CONTACT = re.compile(
    r"\b(?:phone|whatsapp|e.?mail|contact|password|aadhaar|otp|my (?:address|name|home)|"
    r"call me|send me|you should)\b|फोन|मोबाइल|पता लिखें|ఫోన్|చిరునామా|వాట్సాప్", re.I
)
_STATS = ("minimum", "maximum", "modal")
_SCOPED_CODES = ("market", "selling_site", "channel", "commodity", "form", "variety", "grade")


class HoldReason(StrEnum):
    INVALID_RELEASE = "invalid_release"
    INVALID_REQUEST = "invalid_request"
    STALE_RELEASE_PIN = "stale_release_pin"
    EMPTY_RELEASE = "empty_release"
    RELEASE_NOT_CURRENT = "release_not_current"
    NOT_HISTORICAL = "not_historical"
    MISSING = "missing"
    CONFLICT = "conflict"
    UNRESOLVED = "unresolved"
    WITHDRAWN = "withdrawn"
    EXPIRED = "expired"
    REVIEW_NOT_CURRENT = "review_not_current"
    RIGHTS_NOT_CURRENT = "rights_not_current"


@dataclass(frozen=True, slots=True)
class ReleasePin:
    revision: str
    content_sha256: str


@dataclass(frozen=True, slots=True)
class Measure:
    quantity: int
    unit_code: str


@dataclass(frozen=True, slots=True)
class HistoricalSellingScope:
    role: str
    market: str
    selling_site: str
    channel: str
    commodity: str
    form: str
    variety: str
    grade: str
    trade_day: date
    statistic: str
    denominator: Measure
    applies_to: Measure
    currency: str


@dataclass(frozen=True, slots=True)
class MarketHold:
    reason: HoldReason
    state: str = field(default="unavailable", init=False)


@dataclass(frozen=True, slots=True, repr=False)
class PrimarySourceCell:
    publisher_ref: str
    publisher_label: str
    original_url: str
    document_ref: str
    document_version: str
    row_ref: str
    row_version: str
    statistic: str
    published_on: date
    reviewed_on: date

    @property
    def lineage(self) -> tuple[str, str, str]:
        return self.publisher_ref, self.document_ref, self.row_ref

    @property
    def binding(self) -> tuple[str, str, str, str, str, str]:
        return (self.publisher_ref, self.document_ref, self.document_version, self.row_ref, self.row_version, self.statistic)


@dataclass(frozen=True, slots=True, repr=False)
class HistoricalMarketMatch:
    """An internal historical cell, unscaled and not a current price quote."""
    release_pin: ReleasePin
    scope: HistoricalSellingScope
    observation_ref: str
    observation_revision: int
    source: PrimarySourceCell
    as_of: date
    reviewed_on: date
    steward_review_ref: str
    grant_ref: str
    amount_paise: int
    state: str = field(default="historical_match_only", init=False)


@dataclass(frozen=True, slots=True, repr=False)
class _Grant:
    ref: str
    state: str
    binding: tuple[str, str, str, str, str, str]
    scope: HistoricalSellingScope
    valid_from: date
    valid_through: date
    reviewed_on: date
    review_by: date

    def covers(self, as_of: date) -> bool:
        return self.state == "granted" and max(self.valid_from, self.reviewed_on) <= as_of <= min(
            self.valid_through, self.review_by
        )


@dataclass(frozen=True, slots=True, repr=False)
class _Observation:
    ref: str
    revision: int
    supersedes: int | None
    scope: HistoricalSellingScope
    state: str
    steward_review_ref: str
    reviewed_on: date
    review_by: date
    expires_on: date
    source: PrimarySourceCell
    grant: _Grant
    amount_paise: int | None


@dataclass(frozen=True, slots=True, repr=False)
class _Release:
    pin: ReleasePin | None
    _state: str = "invalid"
    _as_of: date | None = None
    _review_by: date | None = None
    _expires_on: date | None = None
    _lineages: tuple[tuple[_Observation, ...], ...] = ()

    def _exact(self, scope: HistoricalSellingScope, *, as_of: date, expect: ReleasePin) -> MarketHold | HistoricalMarketMatch:
        if not _scope_valid(scope) or type(as_of) is not date:
            return MarketHold(HoldReason.INVALID_REQUEST)
        if self.pin is None:
            return MarketHold(HoldReason.INVALID_RELEASE)
        if not _pin_valid(expect) or expect != self.pin:
            return MarketHold(HoldReason.STALE_RELEASE_PIN)
        if self._state == "empty":
            return MarketHold(HoldReason.EMPTY_RELEASE)
        if self._as_of is None or as_of < self._as_of:
            return MarketHold(HoldReason.RELEASE_NOT_CURRENT)
        if self._state == "withdrawn":
            return MarketHold(HoldReason.WITHDRAWN)
        if self._expires_on is None or as_of > self._expires_on:
            return MarketHold(HoldReason.EXPIRED)
        if self._review_by is None or as_of > self._review_by:
            return MarketHold(HoldReason.REVIEW_NOT_CURRENT)
        # The private paper check can ask about the same day, but this
        # released historical lookup must never match today or the future.
        if scope.trade_day >= as_of:
            return MarketHold(HoldReason.NOT_HISTORICAL)
        heads = [events[-1] for events in self._lineages if events[0].scope == scope]
        if not heads:
            return MarketHold(HoldReason.MISSING)
        if len(heads) != 1:
            # Do not pick one batch, prioritize a publisher, or fall back to
            # an older row even if a competing head has expired/withdrawn.
            return MarketHold(HoldReason.CONFLICT)
        row = heads[0]
        if row.state != "reviewed":
            return MarketHold({"withdrawn": HoldReason.WITHDRAWN, "conflict": HoldReason.CONFLICT,
                               "unresolved": HoldReason.UNRESOLVED}[row.state])
        if as_of > row.expires_on:
            return MarketHold(HoldReason.EXPIRED)
        if not (row.source.published_on <= row.source.reviewed_on <= row.reviewed_on <= as_of <= row.review_by):
            return MarketHold(HoldReason.REVIEW_NOT_CURRENT)
        if row.amount_paise is None or not row.grant.covers(as_of):
            return MarketHold(HoldReason.RIGHTS_NOT_CURRENT)
        return HistoricalMarketMatch(self.pin, scope, row.ref, row.revision, row.source, as_of, row.reviewed_on,
                                     row.steward_review_ref, row.grant.ref, row.amount_paise)


def _require(valid: bool) -> None:
    if not valid:
        raise ValueError("Invalid reviewed market release.")


def _object(value, *keys: str) -> dict:
    _require(type(value) is dict and set(value) == set(keys))
    return value


def _is_key(value: object) -> bool:
    return (type(value) is str and 1 <= len(value) <= 60 and _KEY.fullmatch(value) is not None and
            value not in _RESERVED and value.count("-") <= 8 and sum(c.isdecimal() for c in value) <= 8 and
            _CONTACT.search(value.replace("-", " ")) is None)


def _key(value: object) -> str:
    _require(_is_key(value))
    return value


def _choice(value: object, *choices: str) -> str:
    _require(type(value) is str and value in choices)
    return value


def _pin_valid(value: object) -> bool:
    return (type(value) is ReleasePin and _is_key(value.revision) and type(value.content_sha256) is str and
            _HASH.fullmatch(value.content_sha256) is not None)


def _day(value: object) -> date:
    _require(type(value) is str and _DAY.fullmatch(value) is not None)
    return date.fromisoformat(value)


def _bounded_integer(value: object, low: int, high: int) -> int:
    _require(type(value) is int and low <= value <= high)
    return value


def _label(value: object) -> str:
    _require(type(value) is str and 1 <= len(value) <= 72 and value == value.strip() and "  " not in value and
             len(value.split()) <= 8 and sum(c.isdecimal() for c in value) <= 3 and
             any(unicodedata.category(c).startswith("L") for c in value) and
             all(unicodedata.category(c)[0] in "LM" or c.isdecimal() or c in " -()" for c in value))
    _require(_CONTACT.search(unicodedata.normalize("NFKC", value)) is None)
    return value


def _original_url(value: object, allow_fixture_hosts: bool) -> str:
    _require(type(value) is str and 1 <= len(value) <= 260 and all(33 <= ord(c) <= 126 for c in value))
    url = urlsplit(value)
    _require(value.startswith("https://") and url.scheme == "https" and url.hostname is not None and
             _DOMAIN.fullmatch(url.hostname) is not None and not url.query and not url.fragment and
             url.netloc == url.hostname and _PATH.fullmatch(url.path) is not None)
    # No encoded redirects/query, identifiers, contact paths or dot traversal.
    _require(all(segment not in ("", ".", "..") for segment in url.path.split("/")[1:]) and
             not re.search(r"[0-9](?:[()/._-]*[0-9]){9}", url.path) and
             _CONTACT.search(re.sub(r"[-_/.]", " ", url.path)) is None)
    reserved_domains = ("example.com", "example.net", "example.org")
    fixture = url.hostname.endswith((".invalid", ".test", ".localhost", ".example", ".local", ".internal",
                                     ".onion", ".lan", ".home", ".corp", ".private")) or any(
        url.hostname == domain or url.hostname.endswith("." + domain) for domain in reserved_domains
    )
    _require(not fixture or allow_fixture_hosts and url.hostname.endswith(".invalid"))
    return value


def _measure_valid(value: object) -> bool:
    return (type(value) is Measure and type(value.quantity) is int and 1 <= value.quantity <= _MAX_MEASURE and
            _is_key(value.unit_code))


def _scope_valid(value: object) -> bool:
    return (type(value) is HistoricalSellingScope and type(value.role) is str and value.role == "sell" and
            all(_is_key(getattr(value, key)) for key in _SCOPED_CODES) and
            type(value.trade_day) is date and type(value.statistic) is str and value.statistic in _STATS and
            _measure_valid(value.denominator) and _measure_valid(value.applies_to) and
            value.denominator.unit_code == value.applies_to.unit_code and
            type(value.currency) is str and value.currency == "INR")


def _measure(value: object) -> Measure:
    raw = _object(value, "quantity", "unit_code")
    return Measure(_bounded_integer(raw["quantity"], 1, _MAX_MEASURE), _key(raw["unit_code"]))


def _scope(value: object) -> HistoricalSellingScope:
    raw = _object(value, "role", *_SCOPED_CODES, "trade_day", "statistic", "denominator", "applies_to", "currency")
    scope = HistoricalSellingScope(
        _choice(raw["role"], "sell"), *(_key(raw[key]) for key in _SCOPED_CODES), _day(raw["trade_day"]),
        _choice(raw["statistic"], *_STATS), _measure(raw["denominator"]), _measure(raw["applies_to"]),
        _choice(raw["currency"], "INR")
    )
    _require(_scope_valid(scope))
    return scope


_CELL_KEYS = ("publisher_ref", "document_ref", "document_version", "row_ref", "row_version", "statistic")


def _source(value: object, scope: HistoricalSellingScope, allow_fixture_hosts: bool) -> tuple[PrimarySourceCell, _Grant]:
    raw = _object(value, *_CELL_KEYS, "kind", "scope", "publisher_label", "original_url", "published_on", "reviewed_on", "grant")
    # A reviewed source cell's report scope cannot silently inherit the
    # outer row's author-supplied scopes; the grant must match both.
    _require(raw["kind"] == "primary_original_public_document" and _scope(raw["scope"]) == scope)
    source = PrimarySourceCell(
        _key(raw["publisher_ref"]), _label(raw["publisher_label"]), _original_url(raw["original_url"], allow_fixture_hosts),
        *(_key(raw[key]) for key in _CELL_KEYS[1:-1]), _choice(raw["statistic"], *_STATS),
        _day(raw["published_on"]), _day(raw["reviewed_on"])
    )
    g = _object(raw["grant"], *_CELL_KEYS, "ref", "state", "use", "scope", "valid_from", "valid_through",
                "reviewed_on", "review_by")
    _require(g["use"] == "internal_historical_paise_only")
    grant = _Grant(_key(g["ref"]), _choice(g["state"], "granted", "withheld", "withdrawn"),
                   (*(_key(g[key]) for key in _CELL_KEYS[:-1]), _choice(g["statistic"], *_STATS)),
                   _scope(g["scope"]), *(_day(g[key]) for key in ("valid_from", "valid_through", "reviewed_on", "review_by")))
    _require(grant.binding == source.binding and grant.scope == scope and source.published_on <= source.reviewed_on and
             source.published_on <= grant.reviewed_on <= grant.review_by and
             grant.valid_from <= grant.valid_through and (grant.state != "granted" or
             max(grant.valid_from, grant.reviewed_on) <= min(grant.valid_through, grant.review_by)))
    return source, grant


def _observation(value: object, *, release_reviewed: date, fixture: bool) -> _Observation:
    raw = _object(value, "ref", "revision", "supersedes", "scope", "state", "steward_review_ref",
                  "reviewed_on", "review_by", "expires_on", "source", "amount_paise")
    steward = _key(raw["steward_review_ref"])
    revision = _bounded_integer(raw["revision"], 1, _MAX_ROWS)
    prior = raw["supersedes"]
    _require(prior is None if revision == 1 else type(prior) is int and prior == revision - 1)
    scope = _scope(raw["scope"])
    source, grant = _source(raw["source"], scope, fixture)
    state = _choice(raw["state"], "reviewed", "unresolved", "conflict", "withdrawn")
    reviewed, review_by, expires = (_day(raw[key]) for key in ("reviewed_on", "review_by", "expires_on"))
    _require(scope.statistic == source.statistic and scope.trade_day <= source.published_on and
             max(source.reviewed_on, grant.reviewed_on) <= reviewed <= min(release_reviewed, review_by, expires))
    amount = raw["amount_paise"]
    if state == "reviewed" and grant.state == "granted":
        _bounded_integer(amount, 0, _MAX_PAISE)
    else:
        _require(amount is None)
    return _Observation(_key(raw["ref"]), revision, prior, scope, state, steward, reviewed, review_by, expires,
                        source, grant, amount)


def _lineages(rows: list[_Observation]) -> tuple[tuple[_Observation, ...], ...]:
    grouped: dict[str, dict[int, _Observation]] = {}
    docs: dict[tuple, tuple] = {}
    cells: dict[tuple, HistoricalSellingScope] = {}
    cell_values: dict[tuple, int] = {}
    grants: dict[str, tuple] = {}
    grant_lineages: dict[str, set[str]] = {}
    withdrawn_refs: set[str] = set()
    for row in rows:
        entries = grouped.setdefault(row.ref, {})
        _require(row.revision not in entries)
        entries[row.revision] = row
        s = row.source
        doc = (s.publisher_ref, s.document_ref, s.document_version)
        document = (s.original_url, s.published_on, s.publisher_label)
        _require(docs.setdefault(doc, document) == document and cells.setdefault(s.binding, row.scope) == row.scope and
                 grants.setdefault(row.grant.ref, (s.binding, row.scope)) == (s.binding, row.scope))
        # The grant map above makes a ref unambiguous to its exact cell and
        # scope. A withdrawal shared across independent lineages has no
        # trusted revision order; withhold the release rather than guess.
        grant_lineages.setdefault(row.grant.ref, set()).add(row.ref)
        if row.grant.state == "withdrawn":
            withdrawn_refs.add(row.grant.ref)
        if row.amount_paise is not None:
            _require(cell_values.setdefault(s.binding, row.amount_paise) == row.amount_paise)
    _require(all(len(grant_lineages[ref]) == 1 for ref in withdrawn_refs))
    lineages = []
    for keyed in grouped.values():
        events = tuple(keyed[rev] for rev in sorted(keyed))
        _require(events[0].revision == 1 and events[0].state != "withdrawn")
        for previous, current in zip(events, events[1:]):
            _require(current.revision == previous.revision + 1 and current.supersedes == previous.revision and
                     current.scope == previous.scope and current.source.lineage == previous.source.lineage and
                     previous.reviewed_on <= current.reviewed_on and previous.state != "withdrawn")
        # A distinct later grant can be used, but cannot clear the tombstone
        # of an older grant anywhere in this validated, ordered history.
        retired: set[str] = set()
        for event in events:
            grant = event.grant
            if grant.state == "withdrawn":
                retired.add(grant.ref)
            elif grant.state == "granted":
                _require(grant.ref not in retired)
        lineages.append(events)
    return tuple(lineages)


def _pairs(items: list[tuple]) -> dict:
    result = {}
    for key, value in items:
        _require(key not in result)
        result[key] = value
    return result


def _constant(_: str):
    raise ValueError("Non-JSON numeric constant")


def _decode(raw: bytes, *, allow_fixture_hosts: bool = False) -> _Release:
    """Private strict parser; .invalid fixtures are only enabled by unit tests."""
    try:
        _require(type(raw) is bytes and 0 < len(raw) <= _MAX_BYTES)
        bundle = _object(json.loads(raw.decode("utf-8"), object_pairs_hook=_pairs, parse_constant=_constant),
                         "format", "revision", "state", "as_of", "published_on", "reviewed_on", "review_by", "expires_on",
                         "observations")
        _require(bundle["format"] == _FORMAT)
        pin = ReleasePin(_key(bundle["revision"]), hashlib.sha256(raw).hexdigest())
        state = _choice(bundle["state"], "empty", "reviewed", "withdrawn")
        rows = bundle["observations"]
        _require(type(rows) is list and len(rows) <= _MAX_ROWS)
        dates = ("as_of", "published_on", "reviewed_on", "review_by", "expires_on")
        if state == "empty":
            _require(not rows and all(bundle[key] is None for key in dates))
            return _Release(pin, "empty")
        as_of, published, reviewed, review_by, expires = (_day(bundle[key]) for key in dates)
        _require(reviewed <= published <= as_of <= min(review_by, expires))
        _require(bool(rows) == (state == "reviewed"))
        lines = _lineages([_observation(row, release_reviewed=reviewed, fixture=allow_fixture_hosts) for row in rows])
        return _Release(pin, state, as_of, review_by, expires, lines)
    except (ValueError, TypeError, RecursionError, OverflowError):
        return _Release(None)


def load_reviewed_market_observations() -> _Release:
    """Read the one packaged release afresh; never consult a previous valid value."""
    try:
        asset = resources.files(__package__).joinpath(_ASSET)
        with asset.open("rb") as stream:
            return _decode(stream.read(_MAX_BYTES + 1))
    except (OSError, ValueError, TypeError, ImportError):
        return _Release(None)


def resolve_reviewed_market_observation(scope: HistoricalSellingScope, *, as_of: date,
                                        expect: ReleasePin) -> MarketHold | HistoricalMarketMatch:
    """Internal-only exact read against the currently bundled release pin."""
    return load_reviewed_market_observations()._exact(scope, as_of=as_of, expect=expect)
