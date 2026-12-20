"use strict";

const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");
const { buildReport, readCopy } = require("./next-step-delta.cjs");

const report = buildReport();
const added = [
  "cueAskBuyer", "cueMissingCost", "cueNoSpend", "cueReview", "cueReviewed", "cue_buyerKey",
  "cue_offerKey", "cue_operatingKey", "cue_sellingKey", "estimateHint", "estimatePractice", "quoteTools",
];

test("exact pins: intake moves from 72 to 84 keys without changing or removing an existing literal", () => {
  assert.equal(report.baselineRevision, "e3db06e84173add4e729f2d411f8b1966588c01a");
  assert.equal(report.nextRevision, "34aa9ede99c0995cf18471111c4ddb78ca053a25");
  const intake = report.openIntake;
  assert.equal(intake.baselineKeyCount, 72);
  assert.equal(intake.integratedKeyCount, 84);
  assert.deepEqual(intake.added, added);
  assert.deepEqual(intake.removed, []);
  assert.deepEqual(intake.changed, []);
  assert.deepEqual(intake.englishTextReReview, added);
  assert.deepEqual(intake.newEnglishCopy.map(row => row.key), added);
  assert.match(intake.newEnglishCopy.find(row => row.key === "estimateHint").english, /None of your input is carried over/);
  assert.deepEqual(intake.htmlBindings, { baseline: 27, next: 29, added: ["cueReviewed", "quoteTools"], removed: [] });
});

test("unchanged text still has contextual review: acknowledgment, no-spend and isolated tool handoffs", () => {
  const rows = report.openIntake.contextualReReview;
  assert.equal(rows.length, 3);
  const acknowledgment = rows.find(row => row.keys.includes("cueReviewed"));
  const noSpend = rows.find(row => row.keys.includes("planningNote"));
  const links = rows.find(row => row.keys.includes("quoteNewTab"));
  assert.match(acknowledgment.concern, /not authorization/);
  assert.match(noSpend.concern, /hypothesis.+remain unverified.+not customer demand/);
  assert.match(links.concern, /blank estimate.+no transfers.+quote comparison.+first customer remains optional/);
  for (const row of rows) {
    assert.equal(row.at.file, "frontend/open-business-intake/app.js");
    assert.ok(Number.isInteger(row.at.line) && row.at.line > 1);
  }
});

test("new cost host/view inventory is separate from number support and companion surfaces", () => {
  const { cost, otherSurfaces } = report;
  assert.equal(cost.host.keyCount, 23);
  assert.equal(cost.view.keyCount, 88);
  assert.equal(cost.host.htmlBindings.length, 15);
  assert.deepEqual(cost.host.placeholderKeys, ["ideaHint"]);
  assert.equal(cost.host.noScriptPresent, true);
  assert.ok(cost.view.keys.includes("numberSwitch") && cost.view.keys.includes("fundsUnknown"));
  assert.equal(cost.activeLanguageEvidence, "not assessed");
  assert.deepEqual(cost.numeric.costCopyLocalesAtPin, ["te", "hi", "en"]);
  assert.deepEqual(cost.numeric.parserLocaleCodes, ["as", "bn", "en", "gu", "hi", "kn", "ml", "mr", "or", "pa", "ta", "te"]);
  assert.deepEqual(Object.keys(otherSurfaces).sort(), ["firstCustomer", "operations", "quote"]);
  for (const surface of Object.values(otherSurfaces)) {
    assert.equal(surface.sourceBlobsUnchanged, true);
    assert.match(surface.review, /Separate surface/);
  }
});

test("number review distinguishes input and output, no silently valid missing and focus-linked feedback", () => {
  const number = report.cost.numeric;
  assert.deepEqual(number.numberLabels.map(row => row.key), [
    "numberQuantityHint", "numberRupeesHint", "numberQuantity", "numberRupees", "numberSwitch",
    "numberPositive", "stale",
  ]);
  const review = number.reviewItems.map(row => row.concern).join("\n");
  assert.match(review, /whole numbers 1–500.+without suggesting mixed digits/);
  assert.match(review, /ASCII decimal dot.+999999\.99.+without grouping/);
  assert.match(review, /en-IN currency grouping.+forbids grouping and ₹/);
  assert.match(review, /Required blank.+invalid input.+optional blank remains unknown/);
  assert.match(review, /explicitly entered zero\/selected ₹0.+greater than zero/);
  assert.match(review, /preserves raw edit text and holds incompatible/);
  assert.match(review, /hint\/error, alert and first-invalid focus/);
  for (const row of number.reviewItems) assert.ok(row.at.line > 1);
});

test("earlier Malayalam, Kannada and Tamil intake drafts do not certify the latest package", () => {
  assert.deepEqual(Object.keys(report.earlierIntakeDrafts), ["kn", "ml", "ta"]);
  for (const { baseline, nextIntakeAndBundle: current } of Object.values(report.earlierIntakeDrafts)) {
    assert.equal(baseline.exactTargetKeyset, true);
    assert.equal(baseline.sameRevision, true);
    assert.equal(baseline.certifiesLatestBundle, false);
    assert.equal(current.exactTargetKeyset, false);
    assert.equal(current.sameRevision, false);
    assert.deepEqual(current.missingKeys, added);
    assert.ok(current.companionSurfaces.includes("cost-host"));
    assert.ok(current.companionSurfaces.includes("cost-view"));
    assert.ok(current.companionSurfaces.includes("local-quote-preview"));
    assert.equal(current.certifiesLatestBundle, false);
  }
});

test("static reader rejects expressions, duplicate keys and prototype names", () => {
  const obj = readCopy('const copy = Object.freeze({ a: ["x", "y", "z"] });\n');
  assert.deepEqual(obj.a, { te: "x", hi: "y", en: "z" });
  assert.throws(() => readCopy("const copy = { a: makeCopy() };"), /Unexpected static/);
  assert.throws(() => readCopy("const copy = { a: ['a','b','c'], a: ['x','y','z'] };"), /Unexpected static/);
  assert.throws(() => readCopy("const copy = { __proto__: ['a','b','c'] };"), /Unexpected static/);
  assert.throws(() => readCopy("const copy = { a: ['a','b'] };"), /Unexpected static/);
});

test("CLI output is deterministic, limited to the named Git blobs, and accepts no arbitrary paths or revisions", () => {
  const cli = path.join(__dirname, "next-step-delta.cjs");
  const opts = { cwd: __dirname, encoding: "utf8" };
  assert.equal(execFileSync(process.execPath, [cli], opts), JSON.stringify(report, null, 2) + "\n");
  assert.equal(report.status, "static_copy_delta_not_release_evidence");
  assert.equal(report.sourceScope.baseline.length, 11);
  assert.equal(report.sourceScope.next.length, 18);
  for (const file of Object.values(report.sourceScope).flat()) {
    assert.match(file, /^frontend\/(?:open-business-intake|first-customer-practice|local-quote-preview|business-cost-practice|locale-readiness)\//);
    assert.doesNotMatch(file, /(?:\.\.\/|\.env|profile)/i);
  }
  const rejected = spawnSync(process.execPath, [cli, "HEAD"], opts);
  assert.notEqual(rejected.status, 0);
  assert.equal(rejected.stdout, "");
  assert.match(rejected.stderr, /accepts no revisions, file names or arguments/);
});
