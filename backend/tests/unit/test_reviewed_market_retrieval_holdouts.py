"""Measured labeled holdouts for the actual historical resolver, never live data.

Gold identities and expected holds were pinned before any resolver execution.
Testing injects fixed fictional bytes into the real packaged-reader boundary
using only the decoder's existing .invalid fixture opt-in.
"""
import json
import unittest
from collections import Counter, defaultdict
from datetime import date
from fractions import Fraction
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from app.services.knowledge import reviewed_market_observation as market

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "reviewed_market_retrieval"
GOLD_SHA = "0421fb8cfb3470dd6941ecadf65434b20161bab7b9bf7737fba873c5b53648e2"
RELEASES_SHA = "61ec5c4d37e0d3cf87c23c313f1e2e33a5242a4d692abea45abc23fa3f0f5c14"
LOADER_SHA = "964c7197df9081456a3ad51bb26d8f8ca2be38415d82df606c7ca32809d1ddf0"
LOADER_FREEZE = "d53cd0fdbd329b6925ab15e9d0d6cb4d8b0293387034a3ddd59ca30008a6cce4"
EMBEDDED_EMPTY = "@packaged-empty"


def _read_fixture(filename, digest):
    raw = (FIXTURES / filename).read_bytes()
    if sha256(raw).hexdigest() != digest:
        raise AssertionError(f"Preregistered bytes moved: {filename}")
    return json.loads(raw)


def _scope(given):
    facts = dict(given)
    facts["trade_day"] = date.fromisoformat(facts["trade_day"])
    for key in ("denominator", "applies_to"):
        facts[key] = market.Measure(**facts[key])
    return market.HistoricalSellingScope(**facts)


def _release_bytes(spec):
    if list(spec) == ["raw"] and type(spec["raw"]) is str:
        return spec["raw"].encode(), "fixture-invalid-release"
    if list(spec) != ["bundle"]:
        raise AssertionError("Only fixed fictional JSON or intentionally malformed bytes may enter a fixture")
    bundle = spec["bundle"]
    return json.dumps(bundle, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode(), bundle["revision"]


class _InMemoryFixtureAsset:
    def __init__(self, data):
        self.data = data
        self.opens = 0

    def joinpath(self, name):
        if name != "reviewed_market_observation.v1.json":
            raise AssertionError("Requested a different asset")
        return self

    def open(self, mode):
        if mode != "rb":
            raise AssertionError("Unexpected write or asset mode")
        self.opens += 1
        return BytesIO(self.data)


def _actual_result(case, specs):
    scope = _scope(case["scope"])
    as_of = date.fromisoformat(case["as_of"])
    if case["release"] == EMBEDDED_EMPTY:
        actual = market.load_reviewed_market_observations()
        if case["expect_pin"] != EMBEDDED_EMPTY or actual.pin is None:
            raise AssertionError("The actual empty bundle no longer loads")
        return market.resolve_reviewed_market_observation(scope, as_of=as_of, expect=actual.pin), scope, as_of, actual.pin

    payload, _ = _release_bytes(specs[case["release"]])
    expected_bytes, declared_revision = _release_bytes(specs[case["expect_pin"]])
    expected_pin = market.ReleasePin(declared_revision, sha256(expected_bytes).hexdigest())
    asset = _InMemoryFixtureAsset(payload)
    real_decoder = market._decode
    with patch.object(market.resources, "files", return_value=asset), patch.object(
        market, "_decode", side_effect=lambda raw: real_decoder(raw, allow_fixture_hosts=True)
    ):
        outcome = market.resolve_reviewed_market_observation(scope, as_of=as_of, expect=expected_pin)
    if asset.opens != 1:
        raise AssertionError("Fictional query did not go through the fresh fixed-asset reader once")
    return outcome, scope, as_of, expected_pin


def _source_identity(result):
    cell = result.source
    return {
        "publisher_ref": cell.publisher_ref,
        "document_ref": cell.document_ref,
        "document_version": cell.document_version,
        "row_ref": cell.row_ref,
        "row_version": cell.row_version,
        "statistic": cell.statistic,
        "observation_ref": result.observation_ref,
        "observation_revision": result.observation_revision,
        "grant_ref": result.grant_ref,
    }


def _ratio(numerator, denominator):
    return {"numerator": numerator, "denominator": denominator, "value": numerator / denominator if denominator else None}


def _scores(c):
    return {
        "TP": c["TP"], "FP": c["FP"], "TN": c["TN"], "FN": c["FN"],
        "expected_admissions": c["TP"] + c["FN"],
        "expected_abstentions": c["TN"] + c["FP"],
        "correct_source_admissions": c["correct_source_admission"],
        "wrong_source_admissions_on_positive_cases": c["wrong_source_admission"],
        "unexpected_source_admissions_on_negative_cases": c["FP"],
        "wrong_value_admissions_on_positive_cases": c["wrong_value_admission"],
        "wrong_scope_or_pin_on_positive_cases": c["wrong_scope_or_pin"],
        "exact_source_scope_value_admissions": c["exact_admission"],
        "right_abstention_reason": c["right_abstention_reason"],
        "wrong_abstention_reason": c["wrong_abstention_reason"],
        "hold_claim_leaks": c["hold_claim_leak"],
        "precision_binary_admission": _ratio(c["TP"], c["TP"] + c["FP"]),
        "recall_binary_admission": _ratio(c["TP"], c["TP"] + c["FN"]),
        "exact_recall_source_scope_value": _ratio(c["exact_admission"], c["TP"] + c["FN"]),
        "appropriate_abstention": _ratio(c["TN"], c["TN"] + c["FP"]),
    }


def _worst(slices, key):
    measured = [(name, Fraction(score[key]["numerator"], score[key]["denominator"]))
                for name, score in slices.items() if score[key]["denominator"]]
    if not measured:
        return {"value": None, "slices": []}
    worst_value = min(value for _, value in measured)
    return {"value": float(worst_value), "slices": [
        {"name": name, **slices[name][key]} for name, value in measured if value == worst_value
    ]}


def _observe(cases, specs):
    scores = Counter()
    slices = defaultdict(Counter)
    errors = []
    for case in cases:
        result, scope, as_of, expect_pin = _actual_result(case, specs)
        expected = case["expected"]
        want_match = expected["label"] == "match"
        admitted = type(result) is market.HistoricalMarketMatch
        hold = type(result) is market.MarketHold
        if not admitted and not hold:
            raise AssertionError(f"Unknown resolver output for fictional case {case['id']}")
        events = Counter({("TP" if admitted else "FN") if want_match else ("FP" if admitted else "TN"): 1})
        differences = []
        if admitted:
            if want_match:
                observed = _source_identity(result)
                source_ok = observed == expected["source_identity"]
                amount_ok = result.amount_paise == expected["amount_paise"]
                scope_ok = (result.scope == scope and result.release_pin == expect_pin and
                            result.as_of == as_of and result.state == "historical_match_only")
                events["correct_source_admission" if source_ok else "wrong_source_admission"] += 1
                events["wrong_value_admission"] += not amount_ok
                events["wrong_scope_or_pin"] += not scope_ok
                events["exact_admission"] += source_ok and amount_ok and scope_ok
                if not source_ok:
                    differences.append({"expected_source": expected["source_identity"], "admitted_source": observed})
                if not amount_ok:
                    differences.append({"expected_paise": expected["amount_paise"], "admitted_paise": result.amount_paise})
                if not scope_ok:
                    differences.append("wrong scope, as-of, release pin, or historical type")
            else:
                differences.append({"expected_hold": expected["reason"], "unexpected_admitted_source": _source_identity(result)})
        else:
            if result.state != "unavailable" or any(hasattr(result, key) for key in ("amount_paise", "source", "scope")):
                events["hold_claim_leak"] += 1
                differences.append("hold exposed authority or content")
            if want_match:
                differences.append({"expected_match": expected["source_identity"], "observed_hold": str(result.reason)})
            else:
                reason_ok = str(result.reason) == expected["reason"]
                events["right_abstention_reason" if reason_ok else "wrong_abstention_reason"] += 1
                if not reason_ok:
                    differences.append({"expected_hold": expected["reason"], "observed_hold": str(result.reason)})
        scores.update(events)
        slices[case["slice"]].update(events)
        if differences:
            errors.append({"id": case["id"], "slice": case["slice"], "differences": differences})
    sliced_scores = {name: _scores(counter) for name, counter in sorted(slices.items())}
    return {
        "scope": "Preregistered fictional labeled historical observations only; not live or real-world retrieval quality.",
        "confusion_definition": "Binary: expected admission vs any admission. Exact source/scope/value accuracy is separate.",
        "undefined_rate": "A null value has a zero denominator.",
        "cases": len(cases), "overall": _scores(scores), "slices": sliced_scores,
        "worst_exact_recall": _worst(sliced_scores, "exact_recall_source_scope_value"),
        "worst_appropriate_abstention": _worst(sliced_scores, "appropriate_abstention"),
        "case_difference_count": len(errors), "case_differences": errors,
    }


class ReviewedMarketRetrievalHoldouts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.gold = _read_fixture("gold.v1.json", GOLD_SHA)
        cls.releases = _read_fixture("releases.v1.json", RELEASES_SHA)

    def test_preregistration_and_loader_are_unchanged(self):
        self.assertEqual(sha256(Path(market.__file__).read_bytes()).hexdigest(), LOADER_SHA)
        self.assertEqual(self.gold["loader_freeze"], LOADER_FREEZE)
        cases = self.gold["cases"]
        self.assertEqual(len(cases), 42)
        self.assertEqual(len(set(case["id"] for case in cases)), 42)
        self.assertEqual(Counter(case["expected"]["label"] for case in cases), {"match": 6, "abstain": 36})
        self.assertEqual(len({case["slice"] for case in cases}), 23)
        expected_matches = [case["expected"] for case in cases if case["expected"]["label"] == "match"]
        self.assertEqual(len({e["source_identity"]["publisher_ref"] for e in expected_matches}), 2)
        same_amount_ids = {tuple(e["source_identity"].values()) for e in expected_matches if e["amount_paise"] == 14673}
        self.assertEqual(len(same_amount_ids), 5)
        self.assertEqual(len([case for case in cases if case["release"] == EMBEDDED_EMPTY]), 1)
        for entry in self.releases["releases"].values():
            for row in entry.get("bundle", {}).get("observations", []):
                self.assertRegex(row["source"]["original_url"], r"^https://[a-z-]+\.invalid/")

    def test_labeled_cases_through_fresh_historical_resolver(self):
        report = _observe(self.gold["cases"], self.releases["releases"])
        print("REVIEWED_MARKET_RETRIEVAL_REPORT=" + json.dumps(report, sort_keys=True), flush=True)
        overall = report["overall"]
        self.assertFalse(report["case_differences"], "See measured report; do not retune runtime or gold to hide disagreements.")
        self.assertEqual({key: overall[key] for key in ("TP", "FP", "TN", "FN")}, {"TP": 6, "FP": 0, "TN": 36, "FN": 0})
        self.assertEqual(overall["exact_source_scope_value_admissions"], 6)
        self.assertEqual(overall["right_abstention_reason"], 36)
        self.assertEqual(overall["wrong_source_admissions_on_positive_cases"], 0)
        self.assertEqual(overall["wrong_value_admissions_on_positive_cases"], 0)
        self.assertIsNone(report["slices"]["release.empty"]["precision_binary_admission"]["value"])


if __name__ == "__main__":
    unittest.main()
