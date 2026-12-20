import assert from "node:assert/strict";
import test from "node:test";
import { editOperatingField, openOperatingPlan, reviewOperatingPlan, skipOperatingPlan } from "./operating-plan-model.ts";

const scope = { idea: "Sell maize cobs from a small farm", trial: "Rehearse pickup with an empty basket",
  revision: 1, capacityNote: "I can sort cobs. A helper is available after noon." };
const interruption = "A pickup comes before the helper arrives";
const response = "Walk through the pickup alone using an empty basket";
const start = () => openOperatingPlan(scope);
const edit = (draft, field, value) => {
  const next = editOperatingField(draft, field, value);
  assert.equal(next.issue, null);
  return next.draft;
};
const pair = () => edit(edit(start(), "interruption", interruption), "response", response);
const check = draft => reviewOperatingPlan(scope, draft);

test("an intentional fallback is a reviewable practice action with the main flow and places unknown", () => {
  const draft = pair();
  assert.equal(draft.status, "unchecked");
  assert.equal(draft.review, null);
  const checked = check(draft);
  assert.equal(checked.ok, true);
  assert.equal(checked.draft.status, "self_reviewed");
  assert.deepEqual(checked.draft.review.steps, { prepare: null, do: null, handover: null });
  assert.deepEqual(checked.draft.review.areas, { work: null, handover: null });
  assert.deepEqual(checked.draft.review.interruption, { what: interruption, response });
  assert.equal(checked.draft.review.scope.capacityNote, scope.capacityNote);
  assert.ok(Object.isFrozen(checked.draft.review.interruption));
  assert.doesNotMatch(JSON.stringify(checked.draft.review), /completed|payment|funding|buyer/i);
});

test("a note, area, interruption alone, private content or whitespace is not an action", () => {
  const issue = edit(start(), "interruption", interruption);
  const unpaired = edit(start(), "response", response);
  assert.deepEqual(check(unpaired).issue, { field: "interruption", reason: "interruption_needed" });
  for (const draft of [start(), issue, edit(issue, "response", "  \n "), edit(start(), "workArea", "Fictional farm market")]) {
    const result = check(draft);
    assert.deepEqual(result.issue, { field: "prepare", reason: "missing_step" });
    assert.equal(result.draft.review, null);
  }
  const blocked = editOperatingField(issue, "response", "Message sample@\nexample.invalid");
  assert.deepEqual(blocked.issue, { field: "response", reason: "private" });
  assert.equal(blocked.draft.fields.response, "");
  assert.equal(check(blocked.draft).ok, false);
  assert.doesNotMatch(JSON.stringify(blocked), /example\.invalid/);
});

test("normal one-step reviews are unchanged and a fallback cannot revive on stale scope or Skip", () => {
  const ordinary = check(edit(start(), "prepare", "Put the empty basket aside"));
  assert.equal(ordinary.ok, true);
  assert.equal(ordinary.draft.review.steps.prepare, "Put the empty basket aside");
  assert.equal(ordinary.draft.review.interruption, null);
  const prior = check(pair()).draft;
  const changed = { ...scope, revision: 2, capacityNote: "I can sort cobs, but there is no helper this trial." };
  const stale = reviewOperatingPlan(changed, prior);
  assert.equal(stale.ok, false);
  assert.deepEqual(stale.issue, { field: null, reason: "scope_changed" });
  assert.equal(stale.draft.review, null);
  assert.equal(stale.draft.fields.response, response);
  const again = openOperatingPlan({ ...scope, revision: 3 }, stale.draft);
  assert.equal(again.status, "unchecked");
  assert.equal(again.review, null);
  assert.equal(check(skipOperatingPlan(prior)).issue.reason, "skipped");
});
