"use strict";

const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const test = require("node:test");
const path = require("node:path");

const { buildReport, compareCopy, reviewEarlierCopy } = require("./locale-delta.cjs");
const report = buildReport();
const expectedAdded = ["customerPractice", "operatingLocality", "operationsHint", "operationsOpen", "sellingLocality"];
const companions = ["first-customer-shell", "first-customer-widget", "local-quote-preview", "operating-rehearsal"];

test("only the five actual additions changed the pinned intake keyset; existing strings stayed literal", () => {
  const { intake } = report;
  assert.equal(report.baselineRevision, "c717468a817cc30026ba9c9a83124bbeaf43ac92");
  assert.equal(report.integratedRevision, "e3db06e84173add4e729f2d411f8b1966588c01a");
  assert.equal(intake.baselineKeyCount, 67);
  assert.equal(intake.integratedKeyCount, 72);
  assert.deepEqual(intake.added, expectedAdded);
  assert.deepEqual(intake.removed, []);
  assert.deepEqual(intake.changed, []);
  assert.deepEqual(intake.englishTextReReview, expectedAdded);
  assert.match(intake.addedEnglishWording.find(row => row.key === "operationsHint").english,
    /Nothing is ordered, handed over, or paid\./);
  assert.deepEqual(intake.markerKeys, { from: 23, to: 27, added: expectedAdded.slice(1), removed: [] });
  assert.deepEqual(intake.sampleChips, { baseline: 5, integrated: 5, same: true });
  assert.equal(intake.noScriptChanged, false);
});

test("static equality does not suppress reviewed differences in where an existing label appears", () => {
  const locality = report.intake.contextReview.find(row => row.keys.includes("locality"));
  assert.match(locality.change, /separate and optional/);
  assert.match(locality.change, /Do not imply home address, jurisdiction/);
  const tabs = report.intake.contextReview.find(row => row.keys.includes("quoteNewTab"));
  assert.match(tabs.change, /both optional tabs/);
  assert.match(tabs.change, /embedded operations rehearsal is not a tab/);
});

test("classification detects removals, English changes and changes only in another language", () => {
  const result = compareCopy(
    {
      disappear: { en: "Obsolete", hi: "पुराना" },
      edit: { en: "Send it", hi: "भेजे नहीं", te: "పంపొద్దు" },
      localEdit: { en: "Stop", hi: "रुको" },
      stable: { en: "Stop and clear" },
    },
    {
      stable: { en: "Stop and clear" },
      localEdit: { en: "Stop", hi: "रुकें" },
      edit: { en: "Preview only", hi: "न भेजें", te: "పంపొద్దు" },
      add: { en: "New prompt" },
    },
  );
  assert.deepEqual(result.removed, ["disappear"]);
  assert.deepEqual(result.changed, [
    { key: "edit", changedLocales: ["en", "hi"], englishLiteralChanged: true,
      beforeEnglish: "Send it", afterEnglish: "Preview only" },
    { key: "localEdit", changedLocales: ["hi"], englishLiteralChanged: false },
  ]);
  assert.deepEqual(result.englishTextReReview, ["add", "edit"]);
});

test("the pinned Tamil draft matches its earlier intake keyset but not the integrated bundle", () => {
  const draft = report.earlierTamilIntakeKeyset;
  assert.equal(draft.draftKeyCount, 67);
  assert.equal(draft.baseline.exactTargetKeyset, true);
  assert.equal(draft.baseline.sameRevision, true);
  assert.equal(draft.baseline.certifiesLatestBundle, false);
  assert.equal(draft.integratedBundle.exactTargetKeyset, false);
  assert.equal(draft.integratedBundle.sameRevision, false);
  assert.deepEqual(draft.integratedBundle.missingKeys, expectedAdded);
  assert.deepEqual(draft.integratedBundle.companionSurfaces, companions);
  assert.equal(draft.integratedBundle.certifiesLatestBundle, false);
  const evenIf = reviewEarlierCopy({ draftRevision: "candidate", draftKeys: ["a"] },
    "candidate", ["a"], ["quote"]);
  assert.equal(evenIf.exactTargetKeyset && evenIf.sameRevision, true);
  assert.equal(evenIf.certifiesLatestBundle, false);
  assert.equal(evenIf.result, "review_required");
});

test("surfaces remain independent translation-review inventory, even when quote source is unchanged", () => {
  const rows = report.otherSurfaces;
  assert.deepEqual(Object.keys(rows).sort(), companions);
  assert.equal(rows["first-customer-shell"].keyCount, 79);
  assert.equal(rows["first-customer-shell"].htmlBindingCount, 47);
  assert.equal(rows["first-customer-shell"].noScriptPresent, true);
  assert.deepEqual(rows["first-customer-shell"].fictionalSampleFieldsByLocale, { te: 8, hi: 8, en: 8 });
  assert.equal(rows["first-customer-widget"].keyCount, 54);
  assert.equal(rows["operating-rehearsal"].keyCount, 62);
  assert.equal(rows["local-quote-preview"].keyCount, 67);
  assert.equal(rows["local-quote-preview"].inputBlobsUnchanged, true);
  assert.equal(rows["local-quote-preview"].noScriptPresent, true);
  assert.equal(report.reviewStatus, "copy_inventory_only_unreviewed");
  for (const row of Object.values(rows)) {
    assert.ok(row.review.length > 40);
    for (const key of ["released", "translated", "voiceReady", "nativeReviewed"]) assert.equal(Object.hasOwn(row, key), false);
  }
});

test("CLI emits deterministic, fixed Git-blob scope and refuses arbitrary revision/file arguments", () => {
  const cli = path.join(__dirname, "locale-delta.cjs");
  const args = { cwd: __dirname, encoding: "utf8" };
  const actual = execFileSync(process.execPath, [cli], args);
  assert.equal(actual, JSON.stringify(report, null, 2) + "\n");
  assert.equal(execFileSync(process.execPath, [cli], args), actual);
  assert.equal(report.sourceScope.baseline.length, 5);
  assert.equal(report.sourceScope.integrated.length, 11);
  for (const file of Object.values(report.sourceScope).flat()) {
    assert.match(file, /^frontend\/(?:first-customer-practice|local-quote-preview|open-business-intake|locale-readiness\/drafts)\//);
    assert.doesNotMatch(file, /(?:\.\.\/|\.env|user|profile)/i);
  }
  const refused = spawnSync(process.execPath, [cli, "HEAD"], args);
  assert.notEqual(refused.status, 0);
  assert.equal(refused.stdout, "");
  assert.match(refused.stderr, /accepts no revisions, file names or other arguments/);
});
