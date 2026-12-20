import assert from "node:assert/strict";
import test from "node:test";
import { buildPlanReview } from "./plan-review-model.ts";
import { confirmCustomerPlan, editCustomerField, openCustomerDraft, recheckCustomerSellingArea,
  selectCustomerDecision } from "./customer-model.ts";

const scope = { idea: "Small tea counter sketch", trial: "Show a paper sign", buyer: "Fictional station visitors" };
const marker = "A fictional visitor describes the pickup point with the ₹47 label";
const absent = openCustomerDraft(scope, null);
const filled = editCustomerField(editCustomerField(absent, "watch", "Where they pause"), "signal", marker);
const checked = confirmCustomerPlan(filled).draft;
const view = (draft, hideAmounts = false, context = scope) => buildPlanReview(context, draft, "incomplete", hideAmounts);

test("absent and freshly drafted are not reviewed; only a retained scoped signal has the recheck status", () => {
  for (const draft of [null, absent, filled, { ...absent, reviewAgain: true }]) {
    const missing = view(draft);
    assert.equal(missing.signalNeedsReview, undefined);
    assert.equal(missing.reviewed, false);
    assert.equal(missing.fields.signal, null);
  }
  assert.equal(view(checked).signalNeedsReview, undefined);
  assert.equal(view(checked).reviewed, true);
  assert.equal(view(checked).fields.signal, marker);
  assert.equal(view(checked).next, "watchSignal");
  const retired = recheckCustomerSellingArea(checked);
  const stale = view(retired);
  assert.equal(stale.signalNeedsReview, true);
  assert.equal(stale.reviewed, false);
  assert.equal(stale.fields.signal, null);
  assert.equal(stale.costs, "incomplete");
  assert.doesNotMatch(JSON.stringify(stale), /₹47|pickup point/);
  assert.equal(retired.fields.signal, marker);
  assert.equal(view(retired, false, { ...scope, idea: "A different idea" }).signalNeedsReview, undefined);
});

test("Pause and Not sure remain separate; masking and invalid retained text never disclose a signal", () => {
  for (const choice of ["pause", "notSure"]) {
    const stale = recheckCustomerSellingArea(selectCustomerDecision(checked, choice));
    assert.equal(view(stale).next, choice);
    const masked = view(stale, true);
    assert.equal(masked.signalNeedsReview, undefined);
    assert.equal(masked.fields, null);
    assert.notEqual(masked.next, choice);
    assert.doesNotMatch(JSON.stringify(masked), /₹47|pickup point/);
    const rechecked = confirmCustomerPlan(stale).draft;
    assert.equal(view(rechecked).signalNeedsReview, undefined);
    assert.equal(view(rechecked).fields.signal, marker);
    assert.equal(view(rechecked).next, choice);
  }
  const retained = recheckCustomerSellingArea(checked);
  for (const invalid of ["", "  ", "sample@example.invalid", "two\nlines"]) {
    const changed = editCustomerField(retained, "signal", invalid);
    assert.equal(view(changed).signalNeedsReview, undefined);
    assert.equal(view(changed).fields.signal, null);
  }
});
