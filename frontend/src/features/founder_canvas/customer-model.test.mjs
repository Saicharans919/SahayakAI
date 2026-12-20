import assert from "node:assert/strict";
import test from "node:test";
import { confirmCustomerPlan, editCustomerField, openCustomerDraft } from "./customer-model.ts";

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
