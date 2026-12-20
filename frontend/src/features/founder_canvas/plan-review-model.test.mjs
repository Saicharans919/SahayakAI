import assert from "node:assert/strict";
import test from "node:test";
import { buildPlanReview } from "./plan-review-model.ts";
import { confirmCustomerPlan, editCustomerField, openCustomerDraft } from "./customer-model.ts";

const scope = { idea: "Make adjustable fabric straps", trial: "Show a reversible seam\nTry a spare piece", buyer: "Fictional repair learners" };
const reviewed = (() => {
  const draft = openCustomerDraft(scope, null);
  const draftWithSignal = editCustomerField(editCustomerField(draft, "watch", "Where hands pause"), "signal", "One visitor describes the seam");
  return confirmCustomerPlan(draftWithSignal).draft;
})();

test("keeps accepted wording, and distinguishes a reviewed signal from typed draft", () => {
  assert.deepEqual(buildPlanReview(scope, reviewed, "entered", false), {
    fields: { idea: scope.idea, trial: scope.trial, signal: "One visitor describes the seam" },
    reviewed: true, costs: "entered", next: "watchSignal",
  });
  const edited = editCustomerField(reviewed, "signal", "A different note not reviewed");
  assert.equal(buildPlanReview(scope, edited, "notStarted", false).fields.signal, null);
  assert.equal(buildPlanReview({ ...scope, buyer: "Other fictional buyers" }, reviewed, "notStarted", false).reviewed, false);
  assert.equal(buildPlanReview({ ...scope, trial: "New idea test" }, reviewed, "notStarted", false).reviewed, false);
});
test("skip is explicit, incomplete is not a total, and no review requires customer or cost work", () => {
  const unknown = { ...scope, buyer: "" };
  assert.equal(buildPlanReview(unknown, null, "notStarted", false).next, "pickBuyer");
  assert.equal(buildPlanReview(scope, null, "skipped", false).costs, "skipped");
  assert.equal(buildPlanReview(scope, reviewed, "incomplete", false).next, "checkCosts");
  assert.doesNotMatch(JSON.stringify(buildPlanReview(scope, reviewed, "incomplete", false)), /paise|amount|quote/i);
});
test("masked review has no free text data; invalid idea/step cannot be summarized", () => {
  const withAmount = { ...scope, idea: "Practice with a ₹99 note" };
  const masked = buildPlanReview(withAmount, null, "entered", true);
  assert.deepEqual(masked, { fields: null, reviewed: false, costs: "entered", next: "pickSignal" });
  assert.doesNotMatch(JSON.stringify(masked), /₹|99|Practice with/);
  assert.equal(buildPlanReview({ ...scope, trial: "" }, null, "notStarted", false), null);
  assert.equal(buildPlanReview({ ...scope, idea: "sample@example.invalid" }, reviewed, "entered", true), null);
});
