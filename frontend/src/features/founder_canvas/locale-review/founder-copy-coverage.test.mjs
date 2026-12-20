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

test("only Telugu, Hindi and English have internal active copy; all nine complete additional drafts stay inactive", () => {
  assert.deepEqual(report.rows.filter(row => row.copyClass === "internal_active_text").map(row => row.locale), ["en", "hi", "te"]);
  for (const {locale} of report.rows) {
    assert.equal(rows[locale].present, 196);
    assert.equal(rows[locale].missing, 0);
    assert.equal(rows[locale].recheck, 0);
  }
  for (const locale of ["as", "bn", "gu", "kn", "ml", "mr", "or", "pa", "ta"]) {
    assert.equal(rows[locale].copyClass, "unreviewed_inactive_draft");
  }
  assert.equal(rows.ta.copyClass, "unreviewed_inactive_draft");
  assert.equal(rows.kn.copyClass, "unreviewed_inactive_draft");
  assert.equal(rows.mr.copyClass, "unreviewed_inactive_draft");
  assert.equal(rows.bn.copyClass, "unreviewed_inactive_draft");
  assert.equal(rows.gu.copyClass, "unreviewed_inactive_draft");
  assert.deepEqual(Object.values(rows.gu.bySurface).map(item => item.present), [1, 57, 18, 44, 24, 23, 29]);
  assert.equal(rows.gu.nonCopyEvidence.routing, "not_established_here");
  assert.equal(rows.ml.draftSources[0].sourceRevision, "b5e3a8561b18b7064aa1bf115f09ca594ff4d826");
});

test("verified Tamil and Kannada deltas close the 29-key and 54-key gaps without altering other packs", () => {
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

  assert.deepEqual([rows.kn.present, rows.kn.missing, rows.kn.recheck], [196, 0, 0]);
  assert.deepEqual(Object.values(rows.kn.bySurface).map(item => item.present), [1, 57, 18, 44, 24, 23, 29]);
  assert.deepEqual(rows.kn.draftSources.map(source => source.sourceRevision.slice(0, 7)), ["207cadf", "709e9b8"]);
  const knAddition = rows.kn.draftSources[1];
  assert.match(knAddition.draft, /kn-question-operating\.mjs$/u);
  assert.match(knAddition.test, /kn-question-operating\.test\.mjs$/u);
  assert.deepEqual(Object.keys(knAddition.pairSha256), ["draft", "test"]);
  for (const hash of Object.values(knAddition.pairSha256)) assert.match(hash, /^[0-9a-f]{64}$/u);
  for (const locale of ["as", "or", "pa"]) {
    const [source] = rows[locale].draftSources;
    assert.equal(rows[locale].draftSources.length, 1);
    assert.equal(source.sourceRevision, report.sourcePin);
    assert.ok(source.draft.endsWith(`/${locale}.mjs`));
    assert.ok(source.test.endsWith(`/${locale}.test.mjs`));
  }
});

test("Marathi is a separately verified full copy pair, not a shared-script Hindi fallback", () => {
  assert.deepEqual([rows.mr.present, rows.mr.missing, rows.mr.recheck], [196, 0, 0]);
  assert.deepEqual(Object.values(rows.mr.bySurface).map(item => item.present), [1, 57, 18, 44, 24, 23, 29]);
  assert.equal(rows.mr.draftSources.length, 1);
  const source = rows.mr.draftSources[0];
  assert.equal(source.sourceRevision, report.sourcePin);
  assert.match(source.draft, /\/mr\.mjs$/u);
  assert.match(source.test, /\/mr\.test\.mjs$/u);
  assert.deepEqual(Object.keys(source.pairSha256), ["draft", "test"]);
  for (const hash of Object.values(source.pairSha256)) assert.match(hash, /^[0-9a-f]{64}$/u);
  assert.equal(rows.mr.nonCopyEvidence.routing, "not_established_here");
});

test("Bengali is its own full inactive draft; the shared Eastern Nagari digits do not substitute for Assamese copy", () => {
  assert.deepEqual([rows.bn.present, rows.bn.missing, rows.bn.recheck], [196, 0, 0]);
  assert.deepEqual(Object.values(rows.bn.bySurface).map(item => item.present), [1, 57, 18, 44, 24, 23, 29]);
  assert.equal(rows.bn.draftSources.length, 1);
  const source = rows.bn.draftSources[0];
  assert.equal(source.sourceRevision, report.sourcePin);
  assert.match(source.draft, /\/bn\.mjs$/u);
  assert.match(source.test, /\/bn\.test\.mjs$/u);
  assert.deepEqual(Object.keys(source.pairSha256), ["draft", "test"]);
  for (const hash of Object.values(source.pairSha256)) assert.match(hash, /^[0-9a-f]{64}$/u);
  assert.equal(rows.bn.nonCopyEvidence.routing, "not_established_here");
  assert.notEqual(rows.as.draftSources[0].draft, source.draft);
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
