import assert from "node:assert/strict";
import test from "node:test";
import { clearCustomerDecision, confirmCustomerPlan, customerDecision, editCustomerField, openCustomerDraft,
  recheckCustomerSellingArea, reopenCustomerPlan, selectCustomerDecision } from "./customer-model.ts";
import { buildPlanReview } from "./plan-review-model.ts";

const source = { idea: "Make adjustable cloth tabs", trial: "Show the fold\nUse a test swatch", buyer: "Fictional market visitors" };
const signals = input => editCustomerField(editCustomerField(input, "watch", "Where hands pause"), "signal", "One person explains the fold");

test("accepts arbitrary trial wording and pre-fills only supplied context", () => {
  const draft = openCustomerDraft(source, null);
  assert.deepEqual(draft.fields, { show: source.trial, buyer: source.buyer, watch: "", signal: "" });
  const absent = openCustomerDraft({ ...source, buyer: "" }, null);
  assert.equal(confirmCustomerPlan(absent).issue.field, "buyer");
  assert.equal(confirmCustomerPlan(draft).issue.field, "watch");
  const reviewed = confirmCustomerPlan(signals(draft));
  assert.equal(reviewed.ok, true);
  assert.equal(reviewed.draft.plan.signal, "One person explains the fold");
  assert.equal(draft.plan, null);
  assert.equal(openCustomerDraft(source, reviewed.draft), reviewed.draft);
});

test("clears a stale plan and reuses only editable independent wording", () => {
  const original = confirmCustomerPlan(signals(openCustomerDraft(source, null))).draft;
  assert.equal(editCustomerField(original, "signal", "Try a clearer fold").plan, null);
  const otherBuyers = openCustomerDraft({ ...source, buyer: "Fictional beginner makers" }, original);
  assert.equal(otherBuyers.fields.buyer, "Fictional beginner makers");
  assert.equal(otherBuyers.fields.show, source.trial);
  assert.equal(otherBuyers.fields.signal, original.fields.signal);
  assert.equal(otherBuyers.plan, null);
  assert.equal(otherBuyers.reviewAgain, true);
  assert.equal(confirmCustomerPlan(otherBuyers).draft.reviewAgain, false);
  const otherTrial = openCustomerDraft({ ...source, trial: "A drawing on scrap" }, original);
  assert.equal(otherTrial.fields.show, "A drawing on scrap");
  assert.equal(otherTrial.plan, null);
  assert.equal(otherTrial.reviewAgain, true);
  const otherIdea = openCustomerDraft({ ...source, idea: "Repair sample bag handles" }, original);
  assert.equal(otherIdea.fields.signal, "");
  assert.equal(otherIdea.plan, null);
});

test("revalidates inherited and local text without accepting private or unsupported fixtures", () => {
  assert.equal(openCustomerDraft({ ...source, buyer: "sample@example.invalid" }, null), null);
  const draft = signals(openCustomerDraft(source, null));
  const typed = confirmCustomerPlan(editCustomerField(draft, "show", "demo@\nexample.invalid"));
  assert.equal(typed.ok, false);
  assert.deepEqual(typed.issue, { field: "show", reason: "private" });
  assert.equal(typed.draft.fields.show, "");
  assert.equal(typed.draft.plan, null);
  assert.equal(typed.draft.fields.watch, draft.fields.watch);
  assert.equal(confirmCustomerPlan(editCustomerField(draft, "signal", "a\nb")).issue.reason, "format");
  assert.equal(confirmCustomerPlan(editCustomerField(draft, "show", "make\nfictional chemical weapons")).issue.reason, "unsupported");
});

test("no default; only an explicit unsure or pause against this exact reviewed plan counts", () => {
  const drafted = signals(openCustomerDraft(source, null));
  const reviewed = confirmCustomerPlan(drafted).draft;
  assert.equal(customerDecision(reviewed), null);
  assert.equal(selectCustomerDecision(drafted, "pause"), drafted);
  for (const invalid of ["changed", "passed", "confirmed", true, null]) {
    assert.equal(selectCustomerDecision(reviewed, invalid), reviewed);
  }
  const unsure = selectCustomerDecision(reviewed, "notSure");
  const pause = selectCustomerDecision(unsure, "pause");
  assert.equal(customerDecision(unsure), "notSure");
  assert.equal(customerDecision(pause), "pause");
  assert.equal(customerDecision(reviewed), null);
  assert.equal(pause.plan, reviewed.plan);
  assert.equal(pause.source, reviewed.source);
  assert.equal(openCustomerDraft(source, pause), pause);
  assert.equal(customerDecision({ ...pause, plan: { ...pause.plan } }), null);
  assert.equal(customerDecision({ ...pause, source: { ...pause.source } }), null);
});

test("reopen, re-review, edit and undo, or source change cannot revive a decision", () => {
  const reviewed = confirmCustomerPlan(signals(openCustomerDraft(source, null))).draft;
  const paused = selectCustomerDecision(reviewed, "pause");
  assert.equal(customerDecision(reopenCustomerPlan(paused)), null);
  assert.equal(customerDecision(confirmCustomerPlan(paused).draft), null);
  for (const field of ["show", "buyer", "watch", "signal"]) {
    const dirty = editCustomerField(paused, field, "Another fictional description");
    assert.equal(customerDecision(dirty), null);
    const undo = editCustomerField(dirty, field, paused.fields[field]);
    assert.equal(customerDecision(confirmCustomerPlan(undo).draft), null);
  }
  for (const key of ["idea", "trial", "buyer"]) {
    const changed = openCustomerDraft({ ...source, [key]: "Different fictional context" }, paused);
    assert.equal(customerDecision(changed), null);
    assert.equal(customerDecision(openCustomerDraft(source, changed)), null);
  }
  const masked = clearCustomerDecision(paused);
  assert.equal(customerDecision(masked), null);
  assert.equal(masked.plan, reviewed.plan);
  assert.deepEqual(masked.fields, reviewed.fields);
  assert.equal(clearCustomerDecision(null), null);
});

test("a place recheck separates the authored signal from review and retains only an existing untouched off-ramp", () => {
  const checked = confirmCustomerPlan(signals(openCustomerDraft(source, null))).draft;
  assert.equal(recheckCustomerSellingArea(null), null);
  assert.equal(customerDecision(recheckCustomerSellingArea(checked)), null);
  for (const choice of ["pause", "notSure"]) {
    const edited = recheckCustomerSellingArea(selectCustomerDecision(checked, choice));
    assert.equal(edited.fields, checked.fields);
    assert.equal(edited.plan, null);
    assert.equal(edited.reviewAgain, true);
    assert.equal(customerDecision(edited), choice);
    assert.equal(recheckCustomerSellingArea(edited), edited);
    assert.equal(customerDecision({ ...edited, fields: { ...edited.fields } }), null);
    assert.equal(customerDecision({ ...edited, source: { ...edited.source } }), null);
    const view = buildPlanReview(source, edited, "incomplete", false);
    assert.equal(view.next, choice);
    assert.equal(view.reviewed, false);
    assert.equal(view.fields.signal, null);
    assert.equal(view.costs, "incomplete");
    const masked = clearCustomerDecision(edited);
    assert.equal(buildPlanReview(source, edited, "incomplete", true).next, "pickSignal");
    assert.equal(customerDecision(confirmCustomerPlan(masked).draft), null);
    assert.equal(customerDecision(editCustomerField(edited, "signal", "Something else")), null);
    assert.equal(customerDecision(openCustomerDraft({ ...source, buyer: "Different fictional buyers" }, edited)), null);
    const rechecked = confirmCustomerPlan(edited);
    assert.equal(rechecked.ok, true);
    assert.equal(rechecked.draft.reviewAgain, false);
    assert.equal(customerDecision(rechecked.draft), choice);
    assert.equal(rechecked.draft.plan.signal, checked.plan.signal);
  }
});
