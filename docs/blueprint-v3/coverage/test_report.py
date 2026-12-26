"""Tests for the read-only coverage report: no browser, real data, or writes."""
from __future__ import annotations

from copy import deepcopy
from hashlib import sha256
import json
import unittest

import report


def fake_record() -> tuple[dict, dict[str, bytes]]:
    # Valid-shaped synthetic test data, not a browser result.
    assets = {name: (name + "\n").encode("utf-8") for name in report.WEB_ASSETS}
    return {
        "result": "passed",
        "browser": "Chrome synthetic-test-only",
        "runs": [{"language": "te", "width": 360, "height": 800}],
        "covered": sorted({t for tags, _, _ in report.WEB_OBSERVATIONS.values() for t in tags}),
        "web_sha256": {name: sha256(b).hexdigest() for name, b in assets.items()},
    }, assets


class CoverageReportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.rows = report.csv_rows(report.REGISTER, report.COLUMNS)
        cls.roles = {r["agent_id"] for r in report.csv_rows(report.TEAM)}

    def make(self, evidence: dict | None = None) -> dict:
        return report.make_report(
            self.rows, self.roles,
            evidence if evidence is not None else report.check_web(None, lambda _: b""),
        )

    def test_all_features_and_dependencies_are_preserved(self) -> None:
        result = self.make()
        self.assertEqual(result["totals"]["switches"], 144)
        self.assertEqual(result["totals"]["full_implementation_status"], {"proposed": 144})
        self.assertEqual(len(result["next_gates"]), 8)
        for source, row in zip(sorted(self.rows, key=lambda r: r["key"]), result["features"], strict=True):
            self.assertEqual(row["key"], source["key"])
            self.assertEqual(row["owner"], source["owner"])
            self.assertEqual(row["reviewers"], [source["reviewer_1"], source["reviewer_2"]])
            self.assertEqual(row["requires_all"], sorted(source["requires_all"].split()))
            self.assertEqual(row["desired_presets"], {p: source[p] for p in report.PRESETS})

    def test_declared_presets_do_not_activate_anything(self) -> None:
        planned = [f for f in self.make()["features"] if f["desired_presets"]["hackathon_focus"] == "fixture"]
        self.assertGreater(len(planned), 0)
        for f in planned:
            self.assertEqual(f["fixture_status"], "not_evidenced")
            self.assertEqual(f["readiness_by_preset"]["hackathon_focus"], "not_verified")
            self.assertEqual(f["readiness_by_preset"]["production"], "not_authorized")
            self.assertEqual(f["effective_access"], "not_evaluated")

    def test_matching_proof_is_scoped_by_assertion_and_exercised_language(self) -> None:
        proof, assets = fake_record()
        proof["covered"].remove("separate child entry and replay")
        result = self.make(report.check_web(proof, assets.__getitem__))
        f = {row["key"]: row for row in result["features"]}
        self.assertEqual(f["enable_spending_scenarios"]["fixture_status"], "web_fixture_verified")
        self.assertEqual(f["enable_spending_scenarios"]["readiness_by_preset"]["hackathon_focus"], "offline_web_fixture_only")
        self.assertEqual(f["enable_locale_te"]["full_implementation_status"], "in_progress")
        for key in (
            "enable_locale_hi", "enable_child_lessons", "enable_bilingual_pdf",
            "enable_live_public_search", "enable_offline_sync", "enable_state_telangana",
        ):
            self.assertEqual(f[key]["fixture_status"], "not_evidenced")
        for row in f.values():
            self.assertEqual(row["readiness_by_preset"]["field_pilot"], "not_verified")
            self.assertEqual(row["readiness_by_preset"]["production"], "not_authorized")

    def test_asset_drift_demotes_all_cached_evidence(self) -> None:
        proof, assets = fake_record()
        assets["welcome.js"] += b"changed"
        web = report.check_web(proof, assets.__getitem__)
        result = self.make(web)
        self.assertEqual(web["status"], "stale")
        self.assertEqual(result["totals"]["full_implementation_status"], {"proposed": 144})
        self.assertNotIn("web_fixture_verified", result["totals"]["fixture_status"])

    def test_crlf_only_does_not_change_the_canonical_web_bytes(self) -> None:
        proof, assets = fake_record()
        assets["welcome.js"] = assets["welcome.js"].replace(b"\n", b"\r\n")
        self.assertEqual(report.check_web(proof, assets.__getitem__)["status"], "matched")

    def test_failed_malformed_and_path_injection_proof_not_read(self) -> None:
        proof, assets = fake_record()
        samples = [
            False,
            {**proof, "result": "failed"},
            {**proof, "runs": [{"language": ["te"], "width": 360, "height": 800}]},
            {**proof, "web_sha256": {**proof["web_sha256"], "../other.js": "0" * 64}},
        ]
        visited: list[str] = []
        for p in samples:
            with self.subTest():
                self.assertEqual(report.check_web(p, visited.append)["status"], "invalid")
        self.assertEqual(visited, [])

    def test_dependency_errors_fail_closed(self) -> None:
        for dependency in ("enable_missing", self.rows[0]["key"]):
            with self.subTest(dependency=dependency):
                rows = deepcopy(self.rows)
                rows[0]["requires_all"] = dependency
                with self.assertRaisesRegex(ValueError, "dependency"):
                    report.validate(rows, self.roles)

    def test_deterministic_machine_readable_report(self) -> None:
        run = lambda: json.dumps(self.make(), sort_keys=True, indent=2)
        self.assertEqual(run(), run())
        self.assertEqual(len(json.loads(run())["features"]), 144)


if __name__ == "__main__":
    unittest.main()
