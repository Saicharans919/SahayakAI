"""Offline market release continuity, not a source verifier or publisher.

The two approved prior digests must come from an independent trusted
checkpoint. An accepted prior release must remain archived at that digest.
Neither this checker nor the existing market parser establishes actual source
identity, rights, genuine version labels, or approval to use a historical cell.
"""
import json
import re
from dataclasses import dataclass
from datetime import date
from hashlib import sha256

from app.services.knowledge import reviewed_market_observation as market

_FORMAT = "reviewed_market_transition_v1"
_MAX_MANIFEST = 512 * 1024
_MAX_HISTORY = 1024


@dataclass(frozen=True, slots=True)
class MarketTransitionReview:
    verdict: str
    reason: str
    observation_count: int = 0
    market_sha256: str | None = None
    continuity_sha256: str | None = None


class _Hold(Exception):
    pass


def _require(ok, reason="malformed_continuity"):
    if not ok:
        raise _Hold(reason)


def _digest(raw):
    return sha256(raw).hexdigest()


def _pin(value):
    return type(value) is str and re.fullmatch(r"[a-f0-9]{64}", value) is not None


def _pairs(items):
    result = {}
    for key, value in items:
        _require(key not in result)
        result[key] = value
    return result


def _constant(_):
    raise _Hold("malformed_continuity")


def _manifest(raw):
    obj = json.loads(raw.decode("utf-8"), object_pairs_hook=_pairs, parse_constant=_constant)
    _require(type(obj) is dict and set(obj) == {
        "format", "sequence", "previous", "as_of", "market", "market_history"
    })
    _require(obj["format"] == _FORMAT and _pin(obj["market"]))
    seq = obj["sequence"]
    _require(type(seq) is int and 0 <= seq < _MAX_HISTORY)
    _require(obj["previous"] is None if seq == 0 else _pin(obj["previous"]))
    day = obj["as_of"]
    _require(type(day) is str and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", day) is not None)
    date.fromisoformat(day)
    history = obj["market_history"]
    _require(type(history) is list and len(history) == seq + 1)
    tags, pins = set(), set()
    for i, item in enumerate(history):
        _require(type(item) is list and len(item) == 3)
        tag, digest, state = item
        _require(market._is_key(tag) and _pin(digest) and type(state) is str)
        _require(tag not in tags and digest not in pins)
        allowed = ("empty",) if i == 0 else (
            ("reviewed", "withdrawn") if i == seq else ("reviewed",)
        )
        _require(state in allowed)
        tags.add(tag)
        pins.add(digest)
    _require(history[-1][1] == obj["market"])
    return obj


def _rows(bundle):
    return {(row["ref"], row["revision"]): row for row in bundle["observations"]}


def _bind(index, key, value, reason):
    _require(index.setdefault(key, value) == value, reason)


def _window(grant):
    return grant.valid_from, grant.valid_through, grant.review_by


def _no_extension(old, new):
    return (old.valid_from <= new.valid_from and
            new.valid_through <= old.valid_through and new.review_by <= old.review_by)


def _review_no_extension(old, new):
    return new.review_by <= old.review_by and new.expires_on <= old.expires_on


def _check_cell_history(release, added, prior_day, check_day):
    # Exact represented identities only. A different statistic is a different
    # source cell. No fuzzy mirror, publisher or geographical inference.
    lineage_refs, cell_refs, url_docs, url_versions = {}, {}, {}, {}
    for events in release._lineages:
        seen_bindings, grants = set(), {}
        previous = None
        for event in events:
            s, g = event.source, event.grant
            new = (event.ref, event.revision) in added
            _bind(lineage_refs, (*s.lineage, s.statistic), event.ref, "market_source_reissued")
            _bind(cell_refs, (s.original_url, s.document_version, s.row_ref, s.row_version, s.statistic),
                  event.ref, "market_source_reissued")
            _bind(url_docs, s.original_url, (s.publisher_ref, s.document_ref), "market_source_rebound")
            _bind(url_versions, (s.original_url, s.published_on), s.document_version,
                  "market_source_rebound")
            if new:
                _require(event.reviewed_on >= prior_day, "market_review_predates_checkpoint")
                if event.amount_paise is not None:
                    _require(event.scope.trade_day < check_day, "candidate_not_historical")

            old_grant = grants.get(g.ref)
            if old_grant is not None:
                _require(_no_extension(old_grant, g) and g.reviewed_on >= old_grant.reviewed_on,
                          "market_grant_rebound")
                if g.state == "granted":
                    _require(old_grant.state == "granted" and previous is not None and
                              previous.grant.ref == g.ref, "market_grant_reissued")
            if previous is not None:
                old_s, old_g = previous.source, previous.grant
                same_cell = s.binding == old_s.binding
                _require(s.published_on >= old_s.published_on, "market_source_reissued")
                if not same_cell:
                    # A correction cannot return to a superseded binding.
                    _require(s.binding not in seen_bindings, "market_source_reissued")
                else:
                    _require(s.reviewed_on >= old_s.reviewed_on, "market_source_reissued")
                    same_state = (event.state, event.amount_paise, g.state) == (
                        previous.state, previous.amount_paise, old_g.state
                    )
                    same_grant = g.ref == old_g.ref
                    distinct_grant = not same_grant and g.state == "granted"
                    if distinct_grant:
                        # Independent new grants may follow withholding or
                        # withdrawal, not merely rename old authorization.
                        _require(old_grant is None and g.reviewed_on >= previous.reviewed_on and
                                  (not new or g.reviewed_on >= prior_day), "market_grant_reissued")
                        _require(old_g.state != "granted" or _window(g) != _window(old_g),
                                  "market_grant_reissued")
                    if same_state and not distinct_grant:
                        # Same represented cell, result and authority can only
                        # be restricted, not freshly dated into validity.
                        _require(_review_no_extension(previous, event) and
                                  _no_extension(old_g, g), "market_source_reissued")
                        restricted = (_window(g) != _window(old_g) or
                                      event.review_by < previous.review_by or
                                      event.expires_on < previous.expires_on)
                        _require(restricted, "market_source_reissued")
            grants[g.ref] = g
            seen_bindings.add(s.binding)
            previous = event


def _verify_market_transition(prior_market: bytes, candidate_market: bytes, *,
                              prior_continuity: bytes, candidate_continuity: bytes,
                              approved_prior_market: str, approved_prior_continuity: str,
                              as_of: date, allow_fixture_hosts: bool = False) -> MarketTransitionReview:
    """Private unit-test seam; only the public wrapper is the real policy."""
    try:
        _require(type(as_of) is date, "invalid_check_date")
        pins = (approved_prior_market, approved_prior_continuity)
        _require(all(_pin(p) for p in pins), "missing_prior_pins")
        _require(all(type(b) is bytes and 0 < len(b) <= market._MAX_BYTES
                     for b in (prior_market, candidate_market)) and
                 all(type(b) is bytes and 0 < len(b) <= _MAX_MANIFEST
                     for b in (prior_continuity, candidate_continuity)), "invalid_bounded_input")
        _require((_digest(prior_market), _digest(prior_continuity)) == pins, "prior_pin_mismatch")
        prior = _manifest(prior_continuity)
        _require(prior["market"] == pins[0], "prior_continuity_mismatch")
        old = market._decode(prior_market, allow_fixture_hosts=allow_fixture_hosts)
        _require(old.pin is not None, "invalid_prior_market")
        _require(prior["market_history"][-1] == [old.pin.revision, pins[0], old._state],
                  "prior_continuity_mismatch")
        _require(prior["sequence"] != 0 or old._state == "empty", "unanchored_bootstrap")
        _require(old._state != "withdrawn", "terminal_release_withdrawn")
        proposal = _manifest(candidate_continuity)
        prior_day = date.fromisoformat(prior["as_of"])
        _require(proposal["previous"] == pins[1] and proposal["sequence"] == prior["sequence"] + 1,
                  "wrong_predecessor")
        _require(proposal["as_of"] == as_of.isoformat() and prior_day <= as_of, "invalid_check_date")
        candidate_pin = _digest(candidate_market)
        _require(proposal["market"] == candidate_pin, "candidate_pin_mismatch")
        new = market._decode(candidate_market, allow_fixture_hosts=allow_fixture_hosts)
        _require(new.pin is not None, "invalid_candidate_market")
        pair = [new.pin.revision, candidate_pin, new._state]
        _require(candidate_pin != pins[0], "unchanged_release")
        _require(all(pair[0] != item[0] and pair[1] != item[1]
                     for item in prior["market_history"]), "old_release_reused")
        _require(proposal["market_history"] == prior["market_history"] + [pair],
                  "release_history_mismatch")
        _require(new._state != "empty", "market_reset")
        _require(new._as_of <= as_of, "candidate_release_inactive")
        before, after = json.loads(prior_market), json.loads(candidate_market)
        if old._state == "reviewed":
            # Earlier acceptance was on its own check date, not today.
            _require(old._as_of <= prior_day <= min(old._review_by, old._expires_on),
                      "prior_continuity_mismatch")
            _require(all(before[k] <= after[k] for k in ("as_of", "published_on", "reviewed_on")),
                      "release_date_regressed")
        if new._state == "withdrawn":
            # The real parser has no rows in a wholly withdrawn bundle. The
            # pinned predecessor archive and terminal history are mandatory;
            # no subsequent verification can reopen or reset this chain.
            _require(old._state == "reviewed", "unanchored_bootstrap")
        else:
            _require(as_of <= min(new._review_by, new._expires_on), "candidate_release_inactive")
            older, newer = _rows(before), _rows(after)
            _require(older.keys() <= newer.keys(), "market_history_missing")
            _require(all(newer[k] == value for k, value in older.items()), "market_revision_changed")
            added = newer.keys() - older.keys()
            if not added:
                dates = ("as_of", "published_on", "reviewed_on", "review_by", "expires_on")
                _require(any(before[k] != after[k] for k in dates), "renamed_release_only")
                # Date-only reissue cannot extend either release window.
                _require(after["review_by"] <= before["review_by"] and
                          after["expires_on"] <= before["expires_on"] and
                          (after["review_by"] < before["review_by"] or
                           after["expires_on"] < before["expires_on"]),
                          "release_window_extended_without_evidence")
            _check_cell_history(new, added, prior_day, as_of)
        return MarketTransitionReview("reviewable", "continuity_checks_passed",
                                      len(after["observations"]), candidate_pin, _digest(candidate_continuity))
    except _Hold as exc:
        return MarketTransitionReview("hold", exc.args[0])
    except (ValueError, TypeError, KeyError, IndexError, OverflowError, RecursionError):
        return MarketTransitionReview("hold", "invalid_input")


def verify_market_transition(prior_market: bytes, candidate_market: bytes, *,
                             prior_continuity: bytes, candidate_continuity: bytes,
                             approved_prior_market: str, approved_prior_continuity: str,
                             as_of: date) -> MarketTransitionReview:
    """Review an offline proposal, never install or publish a release.

    The production parser is strict. Byte pins and append-only history cannot
    prove external provenance or a fresh installation's rollback history.
    """
    return _verify_market_transition(
        prior_market, candidate_market, prior_continuity=prior_continuity,
        candidate_continuity=candidate_continuity, approved_prior_market=approved_prior_market,
        approved_prior_continuity=approved_prior_continuity, as_of=as_of, allow_fixture_hosts=False
    )
