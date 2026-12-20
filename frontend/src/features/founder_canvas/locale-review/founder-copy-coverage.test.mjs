import assert from "node:assert/strict";
import test from "node:test";
import { buildFounderCopyCoverage, copyKeyStatus } from "./founder-copy-coverage.mjs";

const report = buildFounderCopyCoverage();
const rows = Object.fromEntries(report.rows.map(row => [row.locale, row]));
const surfaces = {
  host: 1, canvas: 57, firstCustomer: 18, writtenQuote: 44, planReview: 24, question: 23, operatingPlan: 29,
};

test("current pin reports 196 exact React bindings for each of the registered twelve codes", () => {
  assert.equal(report.sourcePin, "709e9b82f0bf94d13a692e7cbc2e90b7611f7347");
  assert.equal(report.scope, "react_founder_canvas_copy_audit_only");
  assert.equal(report.expectedPerLocale, 196);
  assert.deepEqual(Object.keys(rows), ["as", "bn", "en", "gu", "hi", "kn", "ml", "mr", "or", "pa", "ta", "te"]);
  for (const { bySurface, present, missing, recheck } of report.rows) {
    assert.deepEqual(Object.fromEntries(Object.entries(bySurface).map(([name, surface]) => [name, surface.expected])), surfaces);
    assert.equal(present + missing + recheck, 196);
    for (const scope of Object.values(bySurface)) {
      assert.equal(scope.present + scope.missing.length + scope.recheck.length, scope.expected);
      assert.equal(new Set([...scope.missing, ...scope.recheck]).size, scope.missing.length + scope.recheck.length);
    }
  }
});

test("only Telugu, Hindi and English have internal active copy; complete Tamil and Malayalam stay inactive", () => {
  assert.deepEqual(report.rows.filter(row => row.copyClass === "internal_active_text").map(row => row.locale), ["en", "hi", "te"]);
  for (const locale of ["en", "hi", "te", "ml", "ta"]) {
    assert.equal(rows[locale].present, 196);
    assert.equal(rows[locale].missing, 0);
    assert.equal(rows[locale].recheck, 0);
  }
  assert.equal(rows.ml.copyClass, "unreviewed_inactive_draft");
  assert.equal(rows.ta.copyClass, "unreviewed_inactive_draft");
  assert.equal(rows.ml.draftSources[0].sourceRevision, "b5e3a8561b18b7064aa1bf115f09ca594ff4d826");
});

test("verified Tamil Operating Plan closes its 29-key gap; Kannada retains its exact older gaps", () => {
  assert.deepEqual([rows.ta.present, rows.ta.missing, rows.ta.recheck], [196, 0, 0]);
  assert.deepEqual(rows.ta.bySurface.operatingPlan, { expected: 29, present: 29, missing: [], recheck: [] });
  assert.equal(rows.ta.draftSources.length, 4);
  assert.deepEqual(rows.ta.draftSources.map(source => source.sourceRevision.slice(0, 7)),
    ["998de7b", "666e01b", "1371c7f", "709e9b8"]);
  const addition = rows.ta.draftSources[3];
  assert.match(addition.draft, /ta-operating-plan\.mjs$/u);
  assert.match(addition.test, /ta-operating-plan\.test\.mjs$/u);
  assert.deepEqual(Object.keys(addition.pairSha256), ["draft", "test"]);
  for (const hash of Object.values(addition.pairSha256)) assert.match(hash, /^[0-9a-f]{64}$/u);

  assert.deepEqual([rows.kn.present, rows.kn.missing, rows.kn.recheck], [142, 54, 0]);
  assert.deepEqual(rows.kn.bySurface.canvas.missing, ["costRowFor"]);
  assert.deepEqual(rows.kn.bySurface.firstCustomer.missing, ["reviewAgain"]);
  assert.equal(rows.kn.bySurface.question.missing.length, 23);
  assert.equal(rows.kn.bySurface.operatingPlan.missing.length, 29);
  assert.equal(rows.kn.draftSources[0].sourceRevision.slice(0, 7), "207cadf");
  for (const locale of ["as", "bn", "gu", "mr", "or", "pa"]) {
    assert.equal(rows[locale].copyClass, "not_drafted");
    assert.deepEqual([rows[locale].present, rows[locale].missing, rows[locale].recheck], [0, 196, 0]);
    assert.deepEqual(rows[locale].draftSources, []);
  }
});

test("copy text, missing entries, stale source wording and broken interpolation cannot substitute for each other", () => {
  const source = { en: "Total for {n}", hi: "{n} का कुल", te: "{n} మొత్తం" };
  const sample = "ആകെ ({n} യൂണിറ്റിന്)";
  assert.equal(copyKeyStatus(undefined, source, source), "not_drafted");
  assert.equal(copyKeyStatus(sample, source, source), "inactive_draft");
  assert.equal(copyKeyStatus(source.en, undefined, source), "internal_active_text");
  assert.equal(copyKeyStatus(source.en, source, source), "needs_recheck");
  assert.equal(copyKeyStatus(sample, source, { ...source, te: "{n} కొత్త మొత్తం" }), "needs_recheck");
  for (const text of ["", null, "{count} ആകെ", "{n}{n} ആകെ", "{n ആകെ", "ആകെ"]) {
    assert.equal(copyKeyStatus(text, source, source), "needs_recheck");
  }
});

test("separate evidence checks remain unestablished even for complete copy; no readiness scoring", () => {
  for (const row of report.rows) {
    const { routing, ...otherEvidence } = row.nonCopyEvidence;
    assert.equal(routing, ["en", "hi", "te"].includes(row.locale)
      ? "limited_offline_synthetic_coverage" : "not_established_here");
    assert.deepEqual(Object.keys(otherEvidence).sort(),
      ["assistiveTechnology", "deviceIme", "nativeReview", "voicePlayback", "voiceRecognition"]);
    assert.ok(Object.values(otherEvidence).every(value => value === "not_established_here"));
  }
  assert.doesNotMatch(JSON.stringify(report), /"releaseReady"|"readinessPercent"|"score"|"fallbackLocale"/u);
});
