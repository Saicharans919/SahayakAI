import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { currentDeltaSouth } from "../../src/features/founder_canvas/locale-review/current-delta-south.mjs";
import { noviceDeltaSouth } from "../../src/features/founder_canvas/locale-review/novice-delta-south.mjs";
import { recapNextStepDelta } from "../../src/features/founder_canvas/locale-review/recap-next-step-delta.mjs";
import { marathiFounderCanvasDraft } from "../../src/features/founder_canvas/locale-review/mr.mjs";
import { resolveMarathiPlanReviewLabels } from "./labels.mjs";

const read = name => readFileSync(new URL("../../src/features/founder_canvas/" + name, import.meta.url), "utf8");
const edit = (file, from, to) => name => {
  const source = read(name);
  if (name !== file) return source;
  assert.ok(source.includes(from));
  return source.replace(from, to);
};

test("review resolves only complete Marathi maps and the exact committed overlays", () => {
  const labels = resolveMarathiPlanReviewLabels();
  assert.deepEqual(Object.keys(labels), ["planReview", "operatingPlan", "decisionLabels"]);
  assert.ok(Object.isFrozen(labels) && Object.values(labels).every(Object.isFrozen));
  assert.equal(Object.keys(labels.planReview).length, 24);
  assert.equal(Object.keys(labels.operatingPlan).length, 29);
  assert.equal(labels.planReview.entry, noviceDeltaSouth.mr.planReview.entry);
  assert.equal(labels.planReview.pickBuyer, recapNextStepDelta.mr.planReview.pickBuyer);
  assert.equal(labels.planReview.pickSignal, recapNextStepDelta.mr.planReview.pickSignal);
  assert.equal(labels.planReview.note, marathiFounderCanvasDraft.copies.planReview.note);
  assert.notEqual(labels.planReview.pickBuyer, marathiFounderCanvasDraft.copies.planReview.pickBuyer);
  assert.notEqual(labels.planReview.pickSignal, marathiFounderCanvasDraft.copies.planReview.pickSignal);
  assert.deepEqual(labels.decisionLabels, { notSure: currentDeltaSouth.mr.firstCustomer.notSureNext,
    pause: currentDeltaSouth.mr.firstCustomer.pauseNext });
});

test("changed Marathi review dependency fails closed; unrelated Customer copy is not pinned", () => {
  assert.throws(() => resolveMarathiPlanReviewLabels(edit("plan-review-copy.ts", "Review this trial", "Look over the trial")),
    /planReviewCopy changed since 21da493/u);
  assert.throws(() => resolveMarathiPlanReviewLabels(edit("plan-review-copy.ts", "    title:", "    extraLabel: \"New\",\n    title:")),
    /planReviewCopy changed since 21da493/u);
  assert.throws(() => resolveMarathiPlanReviewLabels(edit("operating-plan-copy.ts", "    statusLabel:", "    statusLabel: \"Changed\",\n    alternateStatus:")),
    /operatingPlanCopy changed since b5e3a85/u);
  assert.throws(() => resolveMarathiPlanReviewLabels(edit("customer-copy.ts", "    pauseNext:", "    pauseNext: \"Changed\",\n    alternatePause:")),
    /firstCustomerCopy changed since 2521033/u);
  assert.deepEqual(resolveMarathiPlanReviewLabels(edit("customer-copy.ts", "    decisionPrompt:", "    decisionPrompt: \"Changed\",\n    alternatePrompt:")),
    resolveMarathiPlanReviewLabels());
});
