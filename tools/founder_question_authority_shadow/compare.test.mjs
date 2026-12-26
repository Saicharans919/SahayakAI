import assert from "node:assert/strict";
import test from "node:test";
import { guideFounderQuestion } from "../../frontend/src/features/founder_canvas/business-question-model.ts";
import { founderQuestionIntake } from "../../frontend/src/features/founder_canvas/question-engine/intake.js";
import { baselineRows, scoreContrast } from "../founder_language_contrast_eval/contrast-eval.mjs";
import { contrastCases } from "../founder_language_contrast_eval/fixtures.mjs";
import { heldOut } from "./held-out.mjs";
import { hasStatementOnlyBoundary, observeGuidePair, report } from "./compare.mjs";

test("the disjoint set has no original fixture text and balances the declared language/script and scenario slices", () => {
  const all = contrastCases.concat(heldOut);
  assert.equal(contrastCases.length, 56);
  assert.equal(heldOut.length, 70);
  assert.equal(new Set(all.map(x => x.id)).size, all.length);
  assert.equal(new Set(all.map(x => x.raw)).size, all.length);
  for (const { n, clearAcquisition, clearNoPromotion, ambiguous } of Object.values(report().disjoint.slices))
    assert.deepEqual([n, clearAcquisition, clearNoPromotion, ambiguous], [10, 6, 3, 1]);
  for (const item of Object.values(report().disjoint.scenarios)) assert.equal(item.n, 7);
});

test("paired before outputs reproduce every original baseline row and the actual guide for each disjoint row", () => {
  const before = new Map(baselineRows().map(r => [r.id, r.route]));
  assert.deepEqual(contrastCases.map(({ raw }) => observeGuidePair(raw).before),
    contrastCases.map(({ id }) => before.get(id)));
  for (const { raw } of heldOut) {
    const input = { question: raw, idea: "Fictional pencil case repair", buyer: "Fictional market shoppers" };
    const guide = guideFounderQuestion(input, founderQuestionIntake);
    const result = observeGuidePair(raw);
    const expected = guide.kind !== "practice" ? "abstain" : guide.next === "firstCustomer" ? "firstCustomer" : "otherPractice";
    assert.equal(result.before, expected);
    assert.equal(result.after, result.vetoed ? "abstain" : result.before);
    if (result.vetoed) {
      assert.equal(result.before, "firstCustomer");
      assert.equal(founderQuestionIntake(input).intent, "first_customer");
    }
  }
  const live = scoreContrast(baselineRows()).total.routing;
  const paired = report().original.total;
  assert.deepEqual(paired.before, { tp: live.tp, fp: live.fp, fn: live.fn, tn: live.tn, abstain: live.abstain });
  assert.equal(paired.newMisses, 0);
  assert.equal(paired.avoidedFalsePromotions, 6);
});

test("shadow checks statement separators rather than words or locale; decimals and literal question marks are not proof", () => {
  const boundaryCases = [
    ["I mend cards where can I find my first customer", false],
    ["I mend cards. Where can I find my first customer", true],
    ["I mend cards; where can I find my first customer", true],
    ["मैं बैग ठीक करती हूँ। पहला ग्राहक कैसे मिलेगा", true],
    ["నేను కవర్లు కుడతాను； first buyer ఎక్కడ", false],
    ["నేను కవర్లు కుడతాను; first buyer ఎక్కడ", true],
    ["సరుకు ౧౭.౨౫ cm ఉంది first buyer ఎక్కడ", false],
    ["sample uses १७.२५ cm first buyer kaise milega", false],
    ["I mend cards. Where can I find my first customer?", false],
    ["I mend cards. Where can I find my first customer？", false],
    ["First buyer maybe that's already sorted or did you mean another one?", false],
  ];
  for (const [raw, expected] of boundaryCases) assert.equal(hasStatementOnlyBoundary(raw), expected);
  const demand = observeGuidePair("I have two paper samples. Will people buy this");
  assert.deepEqual(demand, { before: "firstCustomer", after: "firstCustomer", vetoed: false });
  const blocked = observeGuidePair("Email: shadow-test@example.invalid. My first buyer is there.");
  assert.deepEqual(blocked, { before: "abstain", after: "abstain", vetoed: false });
});

test("all seven held-out slices lose previously recognized legitimate requests; do not ship", () => {
  const r = report();
  assert.equal(r.recommendation, "doNotShip");
  assert.deepEqual(r.disjoint.total, { n: 70, clearAcquisition: 42, clearNoPromotion: 21, ambiguous: 7,
    before: { tp: 41, fp: 28, fn: 1, tn: 0, abstain: 1 }, after: { tp: 28, fp: 7, fn: 14, tn: 21, abstain: 35 },
    avoidedFalsePromotions: 21, newMisses: 13 });
  for (const [slice, row] of Object.entries(r.disjoint.slices)) {
    assert.equal(row.avoidedFalsePromotions, 3, slice);
    assert.equal(row.newMisses, slice === "hi-roman" ? 1 : 2, slice);
    assert.equal(row.after.fn, 2, slice);
  }
});

test("separates genuine multipart misses from unchanged unpunctuated, spoken-style and decimal control outcomes", () => {
  const { scenarios } = report().disjoint;
  for (const category of ["unpunctuatedMultipart", "spokenUnpunctuated", "decimalNoBoundary", "explicitMultipartQuestion"]) {
    const r = scenarios[category];
    assert.equal(r.before.tp, 7, category);
    assert.deepEqual(r.before, r.after);
  }
  assert.equal(scenarios.periodNoQuestion.newMisses, 6);
  assert.equal(scenarios.localizedBoundaryNoQuestion.newMisses, 7);
  for (const category of ["negatedRequest", "existingReport", "cancellationReport"]) {
    assert.equal(scenarios[category].avoidedFalsePromotions, 7, category);
    assert.equal(scenarios[category].after.fp, 0, category);
  }
  assert.equal(scenarios.ambiguousQuestion.before.fp, 7);
  assert.equal(scenarios.ambiguousQuestion.after.fp, 7);
});

test("the paired report exports aggregate counters only, without utterances or case identifiers", () => {
  const serialized = JSON.stringify(report());
  for (const marker of ["bag handles", "pouch", "१७.२५", "Fictional", "shadow-hi", "fx-en", "\"raw\""])
    assert.equal(serialized.includes(marker), false);
});
