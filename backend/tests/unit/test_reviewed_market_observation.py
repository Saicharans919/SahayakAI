"""Synthetic exact-match/hold probes only; no actual market, feed, account, or rights."""
import json
import unittest
from copy import deepcopy
from dataclasses import FrozenInstanceError, replace
from datetime import date, datetime
from io import BytesIO
from pathlib import Path
from unittest.mock import Mock, patch

from app.services.knowledge import reviewed_market_observation as market

REQUEST_DAY = date(2031, 6, 12)


def scope_fixture(**changes):
    return {
        "role": "sell",
        "market": "fixture-market-a",
        "selling_site": "fixture-counter-a",
        "channel": "wholesale-report",
        "commodity": "fixture-grain",
        "form": "dried",
        "variety": "fixture-variety",
        "grade": "fixture-grade",
        "trade_day": "2031-06-07",
        "statistic": "modal",
        "denominator": {"quantity": 1, "unit_code": "quintal"},
        "applies_to": {"quantity": 3, "unit_code": "quintal"},
        "currency": "INR",
        **changes,
    }


def source_fixture(scope, *, grant_state="granted", document_version="document-v1", row_version="row-v1",
                   publisher="fixture-market-publisher", cell="table-a-row-7"):
    binding = {
        "publisher_ref": publisher, "document_ref": "fixture-original-table",
        "document_version": document_version, "row_ref": cell, "row_version": row_version,
        "statistic": scope["statistic"],
    }
    return {
        **binding, "kind": "primary_original_public_document", "scope": deepcopy(scope), "publisher_label": "Fixture मंडी ప్రచురణ",
        "original_url": f"https://{publisher}.invalid/reports/fixture-{document_version}.pdf",
        "published_on": "2031-06-08", "reviewed_on": "2031-06-09",
        "grant": {
            **binding, "ref": f"grant-{publisher}-{row_version}-{scope['statistic']}", "state": grant_state,
            "use": "internal_historical_paise_only", "scope": deepcopy(scope), "valid_from": "2031-06-08", "valid_through": "2031-06-17",
            "reviewed_on": "2031-06-09", "review_by": "2031-06-16",
        },
    }


def row_fixture(*, scope=None, ref="observation-a", rev=1, amount=27123, state="reviewed", grant_state="granted",
                publisher="fixture-market-publisher", document_version="document-v1", row_version="row-v1"):
    scope = scope_fixture() if scope is None else scope
    return {
        "ref": ref, "revision": rev, "supersedes": rev - 1 if rev > 1 else None, "scope": scope, "state": state,
        "steward_review_ref": "fixture-steward-decision",
        "reviewed_on": "2031-06-09" if rev == 1 else "2031-06-10",
        "review_by": "2031-06-18", "expires_on": "2031-06-20",
        "source": source_fixture(scope, grant_state=grant_state, publisher=publisher,
                                 document_version=document_version, row_version=row_version),
        "amount_paise": amount if state == "reviewed" and grant_state == "granted" else None,
    }


def bundle_fixture(*rows, **changes):
    return {
        "format": "reviewed_market_observation_v1", "revision": "fixture-release-a",
        "state": "reviewed", "as_of": "2031-06-11", "published_on": "2031-06-10",
        "reviewed_on": "2031-06-10", "review_by": "2031-06-29", "expires_on": "2031-06-30",
        "observations": list(rows), **changes,
    }


def encoded(bundle):
    return json.dumps(bundle, ensure_ascii=False).encode("utf-8")


def release(*rows, **changes):
    return market._decode(encoded(bundle_fixture(*rows, **changes)), allow_fixture_hosts=True)


def query(**changes):
    s = scope_fixture()
    exact = market.HistoricalSellingScope(
        s["role"], s["market"], s["selling_site"], s["channel"], s["commodity"], s["form"], s["variety"], s["grade"],
        date.fromisoformat(s["trade_day"]), s["statistic"], market.Measure(**s["denominator"]),
        market.Measure(**s["applies_to"]), s["currency"]
    )
    return replace(exact, **changes)


class MarketObservationTest(unittest.TestCase):
    def held(self, result, reason):
        self.assertIsInstance(result, market.MarketHold)
        self.assertEqual(result.reason, reason)
        self.assertEqual(result.state, "unavailable")
        self.assertFalse(hasattr(result, "amount_paise"))
        self.assertFalse(hasattr(result, "source"))

    def test_bundled_release_has_no_observations_and_is_not_a_feed(self):
        path = Path(market.__file__).with_name("reviewed_market_observation.v1.json")
        raw = json.loads(path.read_bytes())
        self.assertEqual(raw["state"], "empty")
        self.assertEqual(raw["observations"], [])
        self.assertTrue(all(raw[key] is None for key in ("as_of", "reviewed_on", "review_by", "expires_on", "published_on")))
        loaded = market.load_reviewed_market_observations()
        self.assertIsInstance(loaded.pin, market.ReleasePin)
        self.held(market.resolve_reviewed_market_observation(query(), as_of=REQUEST_DAY, expect=loaded.pin),
                  market.HoldReason.EMPTY_RELEASE)
        bad = replace(loaded.pin, revision="stale-fixture-release")
        self.held(market.resolve_reviewed_market_observation(query(), as_of=REQUEST_DAY, expect=bad),
                  market.HoldReason.STALE_RELEASE_PIN)

    def test_labeled_two_exact_hits_and_sixteen_one_field_nonmatches(self):
        # Synthetic label denominator only: two approved exact cells (one
        # row, distinct statistics) and sixteen intentionally unmatched keys.
        data = release(row_fixture(), row_fixture(scope=scope_fixture(statistic="minimum"), ref="observation-min", amount=0))
        self.assertIsNotNone(data.pin)
        positives = [(query(), 27123), (query(statistic="minimum"), 0)]
        negatives = [
            ("role", query(role="buy")), ("market", query(market="fixture-market-b")),
            ("selling_site", query(selling_site="fixture-counter-b")), ("channel", query(channel="direct")),
            ("commodity", query(commodity="fixture-other-grain")), ("form", query(form="fresh")),
            ("variety", query(variety="fixture-other-variety")), ("grade", query(grade="fixture-other-grade")),
            ("trade_day_adjacent", query(trade_day=date(2031, 6, 6))), ("statistic", query(statistic="maximum")),
            ("denominator", query(denominator=market.Measure(2, "quintal"))),
            ("applicability", query(applies_to=market.Measure(2, "quintal"))),
            ("denominator_unit", query(denominator=market.Measure(1, "kg"))),
            ("applicability_unit", query(applies_to=market.Measure(3, "kg"))),
            ("currency", query(currency="USD")), ("same_day", query(trade_day=REQUEST_DAY)),
        ]
        self.assertEqual(len(negatives), 16)
        for wanted, exact_paise in positives:
            hit = data._exact(wanted, as_of=REQUEST_DAY, expect=data.pin)
            self.assertIsInstance(hit, market.HistoricalMarketMatch)
            self.assertEqual((hit.amount_paise, hit.scope, hit.state), (exact_paise, wanted, "historical_match_only"))
            self.assertEqual(hit.source.statistic, wanted.statistic)
            self.assertEqual(hit.source.row_ref, "table-a-row-7")
            self.assertTrue(hit.source.original_url.endswith(".pdf"))
            self.assertEqual(hit.steward_review_ref, "fixture-steward-decision")
            self.assertNotEqual(hit.amount_paise, 2712300)
            with self.assertRaises(FrozenInstanceError):
                hit.amount_paise = 100
        for label, wanted in negatives:
            with self.subTest(label=label):
                why = (market.HoldReason.NOT_HISTORICAL if label == "same_day" else market.HoldReason.INVALID_REQUEST
                       if label in {"role", "denominator_unit", "applicability_unit", "currency"} else market.HoldReason.MISSING)
                self.held(data._exact(wanted, as_of=REQUEST_DAY, expect=data.pin), why)
        alternate = query(denominator=market.Measure(100, "kg"), applies_to=market.Measure(300, "kg"))
        self.held(data._exact(alternate, as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.MISSING)

    def test_no_same_day_today_current_quote_and_no_hidden_clock(self):
        row = row_fixture(scope=scope_fixture(trade_day="2031-06-08"))
        raw = bundle_fixture(row, as_of="2031-06-10")
        data = market._decode(encoded(raw), allow_fixture_hosts=True)
        self.assertIsNotNone(data.pin)
        wanted = query(trade_day=date(2031, 6, 8))
        self.held(data._exact(wanted, as_of=date(2031, 6, 8), expect=data.pin), market.HoldReason.RELEASE_NOT_CURRENT)
        self.held(data._exact(query(trade_day=REQUEST_DAY), as_of=REQUEST_DAY, expect=data.pin),
                  market.HoldReason.NOT_HISTORICAL)
        self.held(data._exact(query(trade_day=date(2099, 1, 12)), as_of=REQUEST_DAY, expect=data.pin),
                  market.HoldReason.NOT_HISTORICAL)
        self.held(data._exact(wanted, as_of=datetime(2031, 6, 12), expect=data.pin), market.HoldReason.INVALID_REQUEST)

    def test_release_and_row_review_expiry_and_current_source_rights_hold_without_numeric_data(self):
        for changes, as_of, why in [
            ({"as_of": "2031-06-14"}, REQUEST_DAY, market.HoldReason.RELEASE_NOT_CURRENT),
            ({"review_by": "2031-06-11"}, REQUEST_DAY, market.HoldReason.REVIEW_NOT_CURRENT),
            ({"expires_on": "2031-06-11"}, REQUEST_DAY, market.HoldReason.EXPIRED),
        ]:
            data = release(row_fixture(), **changes)
            self.assertIsNotNone(data.pin)
            self.held(data._exact(query(), as_of=as_of, expect=data.pin), why)
        for field_name, boundary_value, why in [
            ("review_by", "2031-06-11", market.HoldReason.REVIEW_NOT_CURRENT),
            ("expires_on", "2031-06-11", market.HoldReason.EXPIRED),
        ]:
            row = row_fixture()
            row[field_name] = boundary_value
            data = release(row)
            self.assertIsNotNone(data.pin)
            self.held(data._exact(query(), as_of=REQUEST_DAY, expect=data.pin), why)
        for grant_change in [
            {"review_by": "2031-06-11"}, {"valid_through": "2031-06-11"}, {"valid_from": "2031-06-13"},
        ]:
            row = row_fixture()
            row["source"]["grant"].update(grant_change)
            data = release(row)
            self.assertIsNotNone(data.pin)
            self.held(data._exact(query(), as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.RIGHTS_NOT_CURRENT)
        for withheld in ("withheld", "withdrawn"):
            data = release(row_fixture(grant_state=withheld))
            self.assertIsNotNone(data.pin)
            self.held(data._exact(query(), as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.RIGHTS_NOT_CURRENT)
        boundary = release(row_fixture())
        self.assertIsInstance(boundary._exact(query(), as_of=date(2031, 6, 16), expect=boundary.pin),
                              market.HistoricalMarketMatch)
        self.held(boundary._exact(query(), as_of=date(2031, 6, 17), expect=boundary.pin), market.HoldReason.RIGHTS_NOT_CURRENT)

    def test_exact_lineage_can_correct_one_cell_but_never_falls_back(self):
        preceding = row_fixture()
        revised = row_fixture(rev=2, amount=28350, document_version="document-v2", row_version="row-v2")
        fresh = release(revised, preceding)  # file order never chooses the value
        self.assertIsNotNone(fresh.pin)
        result = fresh._exact(query(), as_of=REQUEST_DAY, expect=fresh.pin)
        self.assertEqual((result.amount_paise, result.observation_revision), (28350, 2))
        for state, reason in [
            ("withdrawn", market.HoldReason.WITHDRAWN),
            ("unresolved", market.HoldReason.UNRESOLVED), ("conflict", market.HoldReason.CONFLICT),
        ]:
            terminal = row_fixture(rev=2, state=state, grant_state="withdrawn" if state == "withdrawn" else "granted")
            data = release(preceding, terminal)
            self.assertIsNotNone(data.pin)
            self.held(data._exact(query(), as_of=REQUEST_DAY, expect=data.pin), reason)
        expired = deepcopy(revised)
        expired["expires_on"] = "2031-06-11"
        data = release(preceding, expired)
        self.held(data._exact(query(), as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.EXPIRED)
        withdrawn_release = release(state="withdrawn")
        self.held(withdrawn_release._exact(query(), as_of=REQUEST_DAY, expect=withdrawn_release.pin), market.HoldReason.WITHDRAWN)

    def test_competing_current_lineages_absence_and_incompatible_lineage(self):
        one = row_fixture()
        two = row_fixture(ref="observation-b", publisher="fixture-secondary-publisher", amount=27123)
        data = release(one, two)
        self.assertIsNotNone(data.pin)
        self.held(data._exact(query(), as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.CONFLICT)
        # A same-scope duplicate never becomes corroboration, even at equal values.
        repeat = row_fixture(ref="observation-copy")
        data = release(one, repeat)
        self.held(data._exact(query(), as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.CONFLICT)
        single = release(one)
        self.held(single._exact(query(market="fixture-market-c"), as_of=REQUEST_DAY, expect=single.pin),
                  market.HoldReason.MISSING)
        no_value_history = row_fixture(rev=2, state="withdrawn", grant_state="withdrawn")
        for rows in [
            [one, one], [row_fixture(rev=2)], [one, row_fixture(rev=3)],
            [one, row_fixture(rev=2, scope=scope_fixture(market="fixture-market-b"))],
            [one, row_fixture(rev=2, publisher="fixture-foreign-publisher")],
            [one, row_fixture(rev=2, amount=999)],
            [one, no_value_history, row_fixture(rev=3, document_version="document-v3", row_version="row-v3")],
        ]:
            self.assertIsNone(release(*rows).pin)
        grant_tombstone = row_fixture(rev=2, grant_state="withdrawn")
        stale_grant = row_fixture(rev=3)
        self.assertIsNone(release(one, grant_tombstone, stale_grant).pin)

    def test_withdrawn_exact_grant_never_returns_after_an_independent_grant(self):
        # All events describe the same immutable source cell and scope. The
        # value remains unchanged so the test isolates grant authority.
        granted_a = row_fixture(amount=12235)
        withdrawal_a = row_fixture(rev=2, grant_state="withdrawn")
        granted_b = row_fixture(rev=3, amount=12235)
        granted_b["source"]["grant"]["ref"] = "fixture-independent-grant-b"
        restored_a = row_fixture(rev=4, amount=12235)

        prior_history = release(granted_a)
        earlier = prior_history._exact(query(), as_of=REQUEST_DAY, expect=prior_history.pin)
        self.assertIsInstance(earlier, market.HistoricalMarketMatch)
        self.assertEqual(earlier.amount_paise, 12235)
        self.assertNotEqual(earlier.grant_ref, "fixture-independent-grant-b")

        after_withdrawal = release(granted_a, withdrawal_a)
        self.held(after_withdrawal._exact(query(), as_of=REQUEST_DAY, expect=after_withdrawal.pin),
                  market.HoldReason.RIGHTS_NOT_CURRENT)
        for events in ((granted_a, withdrawal_a, granted_b), (granted_b, granted_a, withdrawal_a)):
            independent = release(*events)
            result_b = independent._exact(query(), as_of=REQUEST_DAY, expect=independent.pin)
            self.assertIsInstance(result_b, market.HistoricalMarketMatch)
            self.assertEqual((result_b.grant_ref, result_b.amount_paise), ("fixture-independent-grant-b", 12235))

        for name, events in (
            ("ordered", (granted_a, withdrawal_a, granted_b, restored_a)),
            ("shuffled", (restored_a, granted_a, granted_b, withdrawal_a)),
            ("other-lineage-same-grant", (granted_a, withdrawal_a, granted_b,
                                          row_fixture(ref="observation-copy", amount=12235))),
        ):
            with self.subTest(history=name):
                bad = release(*events)
                self.held(bad._exact(query(), as_of=REQUEST_DAY, expect=bad.pin), market.HoldReason.INVALID_RELEASE)
                self.assertIsNone(bad.pin)

    def test_source_cell_grant_contract_rejects_no_grant_alias_prose_ambiguous_or_non_primary(self):
        mutations = [
            ("kind", "syndicated_copy"), ("publisher_label", "Call me about this price"),
            ("publisher_label", "Fixture 9876543210"), ("publisher_label", "fixture@example.invalid"),
            ("publisher_ref", "fixture-contact-me"), ("row_ref", "fixture.1"), ("row_version", "unknown"),
            ("published_on", "2031-06-03"), ("reviewed_on", "2031-06-13"), ("statistic", "maximum"),
            ("original_url", "http://fixture.invalid/source.pdf"),
            ("original_url", "https://editor@fixture.invalid/source.pdf"),
            ("original_url", "https://fixture.invalid/source.pdf?token=private"),
            ("original_url", "https://fixture.invalid/../source.pdf"),
            ("original_url", "https://fixture.invalid/%2e/encoded.pdf"),
            ("original_url", "https://127.0.0.1/source.pdf"),
        ]
        for key, value in mutations:
            with self.subTest(key=key, value=value):
                record = row_fixture()
                record["source"][key] = value
                self.assertIsNone(release(record).pin)
        for key, value in [
            ("use", "public_price_and_sales"), ("publisher_ref", "fixture-other-publisher"),
            ("document_version", "document-v2"), ("row_ref", "table-a-row-8"),
            ("row_version", "row-v2"), ("statistic", "maximum"), ("reviewed_on", "2031-06-10"),
        ]:
            record = row_fixture()
            record["source"]["grant"][key] = value
            self.assertIsNone(release(record).pin)
        no_grant = row_fixture()
        del no_grant["source"]["grant"]
        self.assertIsNone(release(no_grant).pin)
        record = row_fixture(grant_state="withdrawn")
        record["amount_paise"] = 27123
        self.assertIsNone(release(record).pin)

    def test_a_source_or_grant_cannot_be_relabelled_to_another_scope(self):
        for changed_part in ("scope", "source-scope", "grant-scope"):
            for key, value in [("market", "fixture-other-market"), ("form", "fresh"), ("grade", "other-grade"),
                               ("applies_to", {"quantity": 1, "unit_code": "quintal"})]:
                candidate = row_fixture()
                target = (candidate["scope"] if changed_part == "scope" else candidate["source"]["scope"]
                          if changed_part == "source-scope" else candidate["source"]["grant"]["scope"])
                target[key] = value
                self.assertIsNone(release(candidate).pin, (changed_part, key))
        shared_grant = row_fixture(scope=scope_fixture(form="fresh"), ref="observation-b")
        # Having the same exact source cell and grant binding for a different
        # market form in another valid-looking row invalidates the bundle.
        self.assertIsNone(release(row_fixture(), shared_grant).pin)

    def test_malformed_release_and_requests_never_supply_partial_values(self):
        examples = [
            b'{"state":"empty","state":"reviewed"}', b"not JSON", b"\xff", b'{"observations":[NaN]}',
            b" " * (market._MAX_BYTES + 1),
        ]
        one = row_fixture()
        for field, value in [("amount_paise", True), ("amount_paise", "27123"), ("amount_paise", 1.5),
                            ("amount_paise", -1), ("amount_paise", None), ("amount_paise", 9_007_199_254_740_992),
                            ("supersedes", False), ("market_label", "extra raw field")]:
            changed = {**one, field: value}
            examples.append(encoded(bundle_fixture(changed)))
        data = release(one)
        for raw in examples:
            parsed = market._decode(raw, allow_fixture_hosts=True)
            self.assertIsNone(parsed.pin)
            self.held(parsed._exact(query(), as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.INVALID_RELEASE)
        for invalid in ({"market": "fixture-market-a"}, query(market="unknown"), query(form="we need a quote"),
                        query(grade="fixture-1234567890"), query(denominator=market.Measure(True, "quintal"))):
            self.held(data._exact(invalid, as_of=REQUEST_DAY, expect=data.pin), market.HoldReason.INVALID_REQUEST)
        self.assertIsNone(release(row_fixture(scope=scope_fixture(trade_day="2031-02-29"))).pin)

    def test_release_pin_is_content_bound_and_current_reader_has_no_last_good_fallback(self):
        fixture = encoded(bundle_fixture(row_fixture()))
        fixture_decoded = market._decode(fixture, allow_fixture_hosts=True)
        reencoded = market._decode(fixture + b"\n", allow_fixture_hosts=True)
        self.assertNotEqual(fixture_decoded.pin.content_sha256, reencoded.pin.content_sha256)
        self.assertEqual(fixture_decoded.pin.revision, reencoded.pin.revision)
        self.held(reencoded._exact(query(), as_of=REQUEST_DAY, expect=fixture_decoded.pin), market.HoldReason.STALE_RELEASE_PIN)
        self.assertIsNone(market._decode(fixture).pin)  # fixture domains cannot be admitted by the runtime reader

        handle = Mock()
        handle.joinpath.return_value.open.side_effect = [BytesIO(fixture), OSError("simulated package failure"),
                                                       BytesIO(b"{invalid"), BytesIO(fixture + b"\n")]
        test_decoder = market._decode
        with patch.object(market.resources, "files", return_value=handle), patch.object(
            market, "_decode", side_effect=lambda raw: test_decoder(raw, allow_fixture_hosts=True)
        ):
            args = dict(as_of=REQUEST_DAY, expect=fixture_decoded.pin)
            self.assertIsInstance(market.resolve_reviewed_market_observation(query(), **args), market.HistoricalMarketMatch)
            self.held(market.resolve_reviewed_market_observation(query(), **args), market.HoldReason.INVALID_RELEASE)
            self.held(market.resolve_reviewed_market_observation(query(), **args), market.HoldReason.INVALID_RELEASE)
            self.held(market.resolve_reviewed_market_observation(query(), **args), market.HoldReason.STALE_RELEASE_PIN)
        self.assertEqual(handle.joinpath.call_count, 4)
        self.assertTrue(all(args == ("reviewed_market_observation.v1.json",) for args, _ in handle.joinpath.call_args_list))


if __name__ == "__main__":
    unittest.main()
