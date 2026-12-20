"""Pure policy tests; direct execution needs no app settings, database or network."""

from __future__ import annotations

import csv
import json
import sys
import unittest
from copy import deepcopy
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path

# Also runnable via python -I -B <this file>, without loading the legacy conftest.
BACKEND = Path(__file__).resolve().parents[2]
if __name__ == "__main__":
    sys.path.insert(0, str(BACKEND))

from app.services.blueprint.feature_policy import (  # noqa: E402
    FIXTURE_LOCALES,
    PRODUCT_LOCALES,
    PRODUCT_STATES,
    SAFEGUARDS,
    Catalog,
    Desired,
    EvaluationContext,
    FeaturePolicy,
    Preset,
    ReleaseSnapshot,
    fixture_evidence,
    load_catalog,
)

ROOT = BACKEND.parent
MODULE = BACKEND / "app/services/blueprint/feature_register.v1.json"
REGISTER = ROOT / "docs/blueprint-v3/reference/SahayakAI_Features.csv"
FIXTURE = ROOT / "contracts/blueprint-v3/fixtures/home_idli.v1.json"

T = datetime(2026, 1, 15, 12, tzinfo=UTC)
LATER = T + timedelta(hours=1)
KEY = "enable_spending_scenarios"
SCRIPT = "enable_counter_script"
CHILD = "enable_child_lessons"
SUPPORTED = frozenset({
    KEY, SCRIPT, CHILD, "enable_postal_resolver", "enable_office_finder",
    *(f"enable_locale_{lc}" for lc in FIXTURE_LOCALES),
})


def make_snapshot(keys=SUPPORTED):
    return ReleaseSnapshot(
        revision=1, issued_at=T, expires_at=LATER, preset=Preset.HACKATHON,
        environment="local_fixture", bindings=tuple((k, fixture_evidence(k)) for k in sorted(keys)),
    )


def context(**changes):
    base = EvaluationContext(
        environment="local_fixture", surface="fixture_journey", audience="adult_guest",
        actor="human", locale="te", session_epoch="local-1", expires_at=LATER,
        permissions=SUPPORTED - {CHILD}, healthy_guards=SAFEGUARDS, privacy_locked=False,
    )
    return replace(base, **changes)


class RegisterTest(unittest.TestCase):
    def test_exact_register_and_preset_values(self):
        document = json.loads(MODULE.read_text(encoding="utf-8"))
        with REGISTER.open(encoding="utf-8-sig", newline="") as f:
            csv_rows = list(csv.reader(f))
        self.assertEqual([document["columns"], *document["rows"]], csv_rows)
        catalog = load_catalog()
        self.assertEqual(sum(f.kind == "product" for f in catalog.entries.values()), 123)
        for kind, labels in (("locale", PRODUCT_LOCALES), ("state", PRODUCT_STATES)):
            expected = {f"enable_{kind}_{name}" for name in labels}
            self.assertEqual({k for k, f in catalog.entries.items() if f.kind == kind}, expected)
        self.assertEqual(len(catalog.entries), 144)
        self.assertEqual(len(Preset), 4)
        self.assertEqual(set(catalog.preview_preset(Preset.PRODUCTION).values()), {Desired.OFF})
        for row in csv.DictReader(csv_rows_to_lines(REGISTER)):
            entry = catalog.entries[row["key"]]
            for p in Preset:
                self.assertEqual(entry.desired[p], row[p.value])
            self.assertEqual(entry.requires_all, tuple(row["requires_all"].split()))

    def test_fixture_bindings_only_point_into_the_canonical_synthetic_example(self):
        f = json.loads(FIXTURE.read_text(encoding="utf-8"))
        self.assertEqual(f["provenance"]["kind"], "synthetic_fixture")
        self.assertEqual(f["provenance"]["authority"], "none")
        keys = {k for k in load_catalog().entries if fixture_evidence(k) is not None}
        self.assertEqual(keys, SUPPORTED)
        for key in keys:
            fixture_id, pointer = fixture_evidence(key).split("#/", 1)
            self.assertEqual(fixture_id, f["id"])
            node = f
            for part in pointer.split("/"):
                node = node[part]
            self.assertTrue(node)

    def test_corrupt_inventory_preset_missing_edges_and_cycles_are_rejected(self):
        original = json.loads(MODULE.read_text(encoding="utf-8"))
        i = original["columns"].index("requires_all")
        cases = {
            "duplicate": lambda rows: rows.__setitem__(0, rows[1]),
            "unknown_enum": lambda rows: rows[0].__setitem__(10, "grant_all"),
            "missing": lambda rows: rows[0].__setitem__(i, "enable_missing"),
            "self": lambda rows: rows[0].__setitem__(i, rows[0][0]),
            "duplicate_edge": lambda rows: rows[0].__setitem__(i, "enable_orders enable_orders"),
            "indirect_cycle": lambda rows: (
                rows[0].__setitem__(i, rows[1][0]), rows[1].__setitem__(i, rows[0][0]),
            ),
            "lost_feature": lambda rows: rows.pop(),
            "substitute_state": lambda rows: rows[-1].__setitem__(0, "enable_state_not_registered"),
        }
        for name, corrupt in cases.items():
            with self.subTest(name=name):
                doc = deepcopy(original)
                corrupt(doc["rows"])
                with self.assertRaises(ValueError):
                    Catalog.from_document(doc)

    def test_immutable_catalog(self):
        catalog = load_catalog()
        with self.assertRaises(TypeError):
            catalog.entries[KEY] = catalog.entries[KEY]
        with self.assertRaises(TypeError):
            catalog.entries[KEY].desired[Preset.PRODUCTION] = Desired.FIXTURE


def csv_rows_to_lines(path):
    return path.read_text(encoding="utf-8-sig").splitlines(keepends=True)


class DecisionTest(unittest.TestCase):
    def setUp(self):
        self.snapshot = make_snapshot()

    def result(self, key=KEY, *, snap=None, ctx=None, at=T, preview=None):
        return FeaturePolicy(snapshot=snap or self.snapshot).decide(
            key, context=context() if ctx is None else ctx, now=at, preview_revision=preview,
        )

    def test_no_snapshot_empty_bindings_and_no_session_are_not_authority(self):
        self.assertEqual(FeaturePolicy().decide(KEY, context=context(), now=T).reason, "unreleased")
        self.assertEqual(self.result(snap=make_snapshot([])).reason, "evidence_missing")
        self.assertFalse(self.result(ctx=EvaluationContext()).allowed)
        self.assertFalse(self.result(ctx={"audience": "adult_owner", "allow": True}).allowed)

    def test_explicit_immutable_snapshot_pins_named_local_view(self):
        for audience in ("adult_guest", "adult_owner"):
            for locale in FIXTURE_LOCALES:
                d = self.result(SCRIPT, ctx=context(audience=audience, locale=locale))
                self.assertTrue(d.allowed)
                self.assertEqual(d.mode, "fixture_view")
                self.assertEqual(d.evidence_ref, "home_idli.v1#/office/script")
                self.assertTrue(d.catalog_revision.startswith("register-v1:"))
                self.assertEqual(d, self.result(
                    SCRIPT, ctx=context(audience=audience, locale=locale),
                    preview=d.decision_revision,
                ))

    def test_recheck_after_switch_kill_expiry_and_rollback(self):
        d = self.result()
        self.assertTrue(d.allowed)
        switch_off = replace(self.snapshot, revision=2, denied=frozenset({KEY}))
        self.assertEqual(self.result(snap=switch_off, preview=d.decision_revision).reason,
                         "explicit_deny")
        self.assertEqual(self.result(snap=replace(self.snapshot, killed=True)).reason,
                         "explicit_deny")
        back_on = replace(self.snapshot, revision=3)
        self.assertEqual(self.result(snap=back_on, preview=d.decision_revision).reason,
                         "preview_stale")
        self.assertTrue(self.result(snap=back_on).allowed)
        self.assertFalse(self.result(at=LATER, preview=d.decision_revision).allowed)
        # Bad operator reuse of the version, but different data: stale nonetheless.
        no_script = make_snapshot(SUPPORTED - {SCRIPT})
        self.assertEqual(self.result(snap=no_script, preview=d.decision_revision).reason,
                         "preview_stale")

    def test_scope_and_decision_are_bound_to_key_locale_session_and_permissions(self):
        revision = self.result().decision_revision
        closed = [
            self.result(SCRIPT, preview=revision),
            self.result(ctx=context(session_epoch="next-owner"), preview=revision),
            self.result(ctx=context(locale="hi"), preview=revision),
            self.result(ctx=context(permissions=SUPPORTED - {KEY}), preview=revision),
            self.result(ctx=context(permissions=SUPPORTED - {CHILD, SCRIPT}), preview=revision),
            self.result(ctx=context(privacy_locked=True), preview=revision),
        ]
        self.assertTrue(all(not d.allowed and d.evidence_ref is None for d in closed))

    def test_no_release_for_production_pilot_or_internal_or_client_mismatch(self):
        for env in ("production", "pilot", "internal"):
            s = replace(self.snapshot, environment=env)
            for p in Preset:
                self.assertFalse(self.result(snap=replace(s, preset=p),
                                             ctx=context(environment=env)).allowed)
            self.assertFalse(self.result(snap=s).allowed)
            self.assertFalse(self.result(ctx=context(environment=env)).allowed)
        for p in set(Preset) - {Preset.HACKATHON}:
            self.assertFalse(self.result(snap=replace(self.snapshot, preset=p)).allowed)

    def test_denied_unknown_and_proposed_tools_never_return_capabilities(self):
        policy = FeaturePolicy(snapshot=self.snapshot)
        for key in (
            "submit", "enable_account_aggregator", "enable_voice_input", "enable_daily_ledger",
            "enable_bilingual_pdf", "enable_helper_view", "enable_outreach", "enable_locale_as",
            "enable_state_telangana", "enable_scam_practice", "enable_diagnostic_metrics",
        ):
            with self.subTest(key=key):
                d = policy.decide(key, context=context(permissions=SUPPORTED | {key}), now=T)
                self.assertFalse(d.allowed)
                self.assertEqual(d.mode, "closed")
                self.assertIsNone(d.evidence_ref)
        denied = replace(self.snapshot, denied=frozenset({KEY}))
        unknown = policy.decide("forged", context=context(), now=T)
        self.assertEqual(unknown.reason, "unknown_feature")
        self.assertEqual(self.result(snap=denied, ctx=EvaluationContext()).reason, "explicit_deny")

    def test_deep_dependency_locale_and_explicit_deny_enforced(self):
        for dependency in ("enable_office_finder", "enable_postal_resolver", "enable_locale_te"):
            for d in (
                self.result(SCRIPT, snap=make_snapshot(SUPPORTED - {dependency})),
                self.result(SCRIPT, ctx=context(permissions=SUPPORTED - {dependency})),
                self.result(SCRIPT, snap=replace(self.snapshot, denied=frozenset({dependency}))),
                self.result(SCRIPT, ctx=context(preferences_off=frozenset({dependency}))),
            ):
                self.assertEqual(d.reason, "dependency_closed")
        self.assertEqual(self.result(ctx=context(preferences_off=frozenset({KEY}))).reason,
                         "preference_disabled")
        self.assertFalse(self.result("enable_locale_hi", ctx=context(locale="te")).allowed)

    def test_child_and_unresolved_are_sealed_even_with_all_general_permissions(self):
        for audience in ("child", "unresolved"):
            c = context(audience=audience, surface="isolated_local_lesson", permissions=SUPPORTED,
                        lesson_opted_in=True)
            self.assertTrue(self.result(CHILD, ctx=c).allowed)
            self.assertEqual(self.result(CHILD, ctx=c).evidence_ref, "home_idli.v1#/child_learning")
            self.assertFalse(self.result(CHILD, ctx=replace(c, lesson_opted_in=False)).allowed)
            self.assertFalse(self.result(CHILD, ctx=replace(c, surface="fixture_journey")).allowed)
            self.assertFalse(self.result(CHILD, ctx=replace(c, actor="model")).allowed)
            for key in set(load_catalog().entries) - {CHILD}:
                self.assertFalse(self.result(key, ctx=c).allowed)
            off = replace(self.snapshot, denied=frozenset({CHILD}))
            self.assertFalse(self.result(CHILD, snap=off, ctx=c).allowed)
            self.assertFalse(self.result(KEY, snap=off, ctx=c).allowed)
        self.assertFalse(self.result(CHILD, ctx=context(permissions=SUPPORTED)).allowed)

    def test_malformed_scopes_nonhuman_and_missing_guards_are_closed(self):
        for c in (
            context(actor="worker"), context(actor="model"), context(actor="unknown"),
            context(audience="helper"), context(audience="unknown"), context(surface="closed"),
            context(permissions=frozenset({"*"})), context(permissions="*"),
            context(locale="kn"), context(session_epoch=""), context(lesson_opted_in="yes"),
            context(expires_at=T), context(expires_at=T.replace(tzinfo=None)),
        ):
            self.assertFalse(self.result(ctx=c).allowed)
        for missing in SAFEGUARDS:
            c = context(healthy_guards=SAFEGUARDS - {missing})
            self.assertFalse(self.result(ctx=c).allowed)

    def test_malformed_release_unknown_binding_and_rollback_revision_cannot_open_live(self):
        for values in (
            {"revision": False}, {"revision": 0}, {"expires_at": T},
            {"preset": "fake"}, {"environment": "unknown"}, {"issued_at": T.replace(tzinfo=None)},
            {"bindings": ((KEY, "live-authority"),)}, {"bindings": (("*", "all"),)},
            {"bindings": ((KEY, fixture_evidence(KEY)), (KEY, fixture_evidence(KEY)))},
            {"denied": {*SUPPORTED}}, {"killed": "false"},
        ):
            with self.assertRaises(ValueError):
                replace(self.snapshot, **values)
        self.assertFalse(self.result(at=T.replace(tzinfo=None)).allowed)
        self.assertFalse(self.result(at=T - timedelta(seconds=1)).allowed)
        farther_scope = context(expires_at=LATER + timedelta(hours=1))
        self.assertEqual(self.result(ctx=farther_scope, at=LATER).reason, "release_inactive")


if __name__ == "__main__":
    unittest.main()
