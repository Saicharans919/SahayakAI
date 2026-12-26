import assert from "node:assert/strict";
import test from "node:test";
import { buildPlanReview } from "./plan-review-model.ts";
import { clearCustomerDecision, confirmCustomerPlan, editCustomerField, openCustomerDraft,
  selectCustomerDecision } from "./customer-model.ts";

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
test("customer next steps stay first across optional cost statuses; incomplete is not a total", () => {
  const unknown = { ...scope, buyer: "" };
  const draft = editCustomerField(openCustomerDraft(unknown, null), "buyer", "Unreviewed buyer wording");
  for (const costs of ["notStarted", "incomplete", "entered", "skipped"]) {
    const missingBuyer = buildPlanReview(unknown, draft, costs, false);
    assert.equal(missingBuyer.next, "pickBuyer");
    assert.equal(missingBuyer.costs, costs);
    assert.equal(buildPlanReview(scope, null, costs, false).next, "pickSignal");
    assert.equal(buildPlanReview(scope, reviewed, costs, false).next, "watchSignal");
    assert.equal(buildPlanReview(unknown, reviewed, costs, false).next, "pickBuyer");
  }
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

test("explicit unsure or pause changes only the next recommendation, not the estimate status or reviewed wording", () => {
  for (const costs of ["notStarted", "incomplete", "entered", "skipped"]) {
    for (const decision of ["notSure", "pause"]) {
      const chosen = selectCustomerDecision(reviewed, decision);
      const baseline = buildPlanReview(scope, reviewed, costs, false);
      assert.deepEqual(buildPlanReview(scope, chosen, costs, false), { ...baseline, next: decision });
      assert.deepEqual(buildPlanReview(scope, clearCustomerDecision(chosen), costs, false), baseline);
      assert.deepEqual(buildPlanReview(scope, chosen, costs, true), buildPlanReview(scope, reviewed, costs, true));
      const stale = buildPlanReview({ ...scope, buyer: "Different fictional buyers" }, chosen, costs, false);
      assert.equal(stale.reviewed, false);
      assert.notEqual(stale.next, decision);
    }
  }
});
