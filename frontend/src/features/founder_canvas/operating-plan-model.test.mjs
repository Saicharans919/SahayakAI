import assert from "node:assert/strict";
import test from "node:test";

import {
  clearOperatingPlan, editOperatingField, openOperatingPlan, operatingCapacityLimit, operatingFields, operatingLimits, readOperatingCapacity,
  reviewOperatingPlan, skipOperatingPlan,
} from "./operating-plan-model.ts";

const scope = {
  idea: "  Repair adjustable clip bags  ",
  trial: "Try one spare clip\r\nCheck whether the bag closes",
  revision: 1,
};
const n = (draft, field, text) => {
  const next = editOperatingField(draft, field, text);
  assert.equal(next.issue, null, field);
  return next.draft;
};
const seeded = (source = scope) => n(openOperatingPlan(source), "prepare", "Gather a spare clip.");
const reviewed = (draft, source = scope) => {
  const result = reviewOperatingPlan(source, draft);
  assert.equal(result.ok, true);
  return result.draft;
};

test("opening is optional; exact accepted context gives no proposed steps, areas or default industry", () => {
  const input = {
    ...scope, businessCategory: "food", sellingArea: "Example market", deliveryArea: "Practice lane",
    workArea: "Do not inherit this area either", handoverArea: "Do not inherit a site",
  };
  const draft = openOperatingPlan(input);
  assert.deepEqual(draft.scope, {
    idea: "  Repair adjustable clip bags  ", trial: "Try one spare clip\nCheck whether the bag closes",
    revision: 1,
  });
  input.idea = "Mutated caller object";
  assert.notEqual(draft.scope.idea, input.idea);
  assert.equal(draft.status, "unchecked");
  assert.equal(draft.review, null);
  assert.deepEqual(Object.keys(draft.fields), operatingFields);
  assert.ok(Object.values(draft.fields).every(field => field === ""));
  assert.equal(openOperatingPlan(scope, draft), draft);
  assert.equal(Object.isFrozen(draft), true);
  assert.equal(Object.isFrozen(draft.scope), true);
  assert.equal(Object.isFrozen(draft.fields), true);
  assert.doesNotMatch(JSON.stringify(draft), /Example market|Practice lane|inherit|businessCategory/u);
});

test("no rehearsal can open from missing, unaccepted, invalid or noncanonical revision context", () => {
  for (const input of [
    { ...scope, idea: " " }, { ...scope, trial: "" }, { ...scope, trial: "x".repeat(161) },
    { ...scope, idea: "Sample founder@example.invalid" },
    { ...scope, trial: "ask sample@\r\nexample.invalid" },
    { ...scope, revision: -1 }, { ...scope, revision: 1.2 },
    { ...scope, revision: Number.MAX_SAFE_INTEGER + 1 }, { ...scope, revision: "1" },
  ]) assert.equal(openOperatingPlan(input), null);
  assert.equal(openOperatingPlan(null), null);
});

test("one explicitly reviewed service step is enough; unprovided steps and handover remain unknown", () => {
  const service = { idea: "Explain how a spoked wheel is assembled", trial: "Show one animation draft", revision: 0 };
  const draft = openOperatingPlan(service);
  const blank = reviewOperatingPlan(service, draft);
  assert.equal(blank.ok, false);
  assert.deepEqual(blank.issue, { field: "prepare", reason: "missing_step" });
  const actual = n(n(draft, "do", "  Walk through the animation.\r\nLeave time for a question.  "),
    "workArea", "Practice town");
  assert.equal(actual.status, "unchecked");
  assert.equal(actual.review, null);
  const result = reviewed(actual, service);
  assert.equal(result.status, "self_reviewed");
  assert.deepEqual(result.review, {
    scope: service,
    steps: { prepare: null, do: "  Walk through the animation.\nLeave time for a question.  ", handover: null },
    areas: { work: "Practice town", handover: null },
    interruption: null,
  });
  assert.ok(Object.isFrozen(result.review) && Object.isFrozen(result.review.steps));
  assert.ok(Object.isFrozen(result.review.areas) && Object.isFrozen(result.review.scope));
  assert.ok(!Object.keys(result.review).some(key => /done|verified|actual|ledger|send|cost|customer|provider/u.test(key)));
});

test("physical handover, operating and handover areas, and one optional interruption remain separate", () => {
  let draft = seeded();
  draft = n(draft, "do", "Fit the clip and see if the flap holds.");
  draft = n(draft, "handover", "If it closes, show one anonymous group how the latch moves.");
  draft = n(draft, "workArea", "కల్పిత ఊరు");
  draft = n(draft, "handoverArea", "Practice market");
  draft = n(draft, "interruption", "The spare clip does not fit.");
  assert.deepEqual(reviewed(draft).review.interruption,
    { what: "The spare clip does not fit.", response: null });
  draft = n(draft, "response", "Set the sample aside and try a different shape later.");
  const pinned = reviewed(draft);
  assert.deepEqual(pinned.review.areas, { work: "కల్పిత ఊరు", handover: "Practice market" });
  assert.deepEqual(pinned.review.interruption, {
    what: "The spare clip does not fit.", response: "Set the sample aside and try a different shape later.",
  });
  assert.ok(Object.isFrozen(pinned.review.interruption));
  const removed = n(pinned, "interruption", "");
  assert.equal(removed.review, null);
  const unpaired = reviewOperatingPlan(scope, removed);
  assert.equal(unpaired.ok, false);
  assert.deepEqual(unpaired.issue, { field: "interruption", reason: "interruption_needed" });
  assert.equal(reviewed(n(removed, "response", "")).review.interruption, null);
});

test("clear and skip discard entered and reviewed snapshots, without labelling skipped as completed", () => {
  const previous = reviewed(n(seeded(), "handoverArea", "Fictional street market"));
  const skipped = skipOperatingPlan(previous);
  assert.equal(skipped.status, "skipped");
  assert.equal(skipped.review, null);
  assert.ok(Object.values(skipped.fields).every(field => field === ""));
  assert.deepEqual(reviewOperatingPlan(scope, skipped).issue, { field: null, reason: "skipped" });
  const cleared = clearOperatingPlan(previous);
  assert.equal(cleared.status, "unchecked");
  assert.ok(Object.isFrozen(cleared.fields));
  assert.deepEqual(cleared.fields, skipped.fields);
  assert.equal(cleared.review, null);
  assert.equal(n(skipped, "prepare", "Check the sample").status, "unchecked");
});

test("source changes, edit/undo and stale entry points cannot resurrect a self-reviewed plan", () => {
  const justReviewed = reviewed(seeded());
  assert.equal(n(justReviewed, "prepare", justReviewed.fields.prepare), justReviewed);
  const undone = n(n(justReviewed, "prepare", "Use a spare latch."), "prepare", justReviewed.fields.prepare);
  assert.equal(undone.status, "unchecked");
  assert.equal(undone.review, null);
  const changed = { ...scope, trial: "Draw a latch on scrap paper.", revision: 2 };
  const rebased = reviewOperatingPlan(changed, justReviewed);
  assert.equal(rebased.ok, false);
  assert.deepEqual(rebased.issue, { field: null, reason: "scope_changed" });
  assert.equal(rebased.draft.status, "unchecked");
  assert.ok(Object.values(rebased.draft.fields).every(field => field === ""));
  assert.equal(rebased.draft.scope.trial, changed.trial);
  assert.equal(openOperatingPlan(scope, rebased.draft), null);
  assert.deepEqual(reviewOperatingPlan(scope, rebased.draft).issue, { field: null, reason: "scope_unavailable" });

  const reverted = openOperatingPlan({ ...scope, revision: 3 }, rebased.draft);
  assert.equal(reverted.review, null);
  assert.equal(reverted.status, "unchecked");
  assert.equal(reviewOperatingPlan({ ...scope, revision: 3 }, reverted).issue.reason, "missing_step");
  const editedWithoutRestart = openOperatingPlan({ ...scope, idea: "A different lawful idea" }, justReviewed);
  assert.equal(editedWithoutRestart.review, null);
  assert.equal(editedWithoutRestart.fields.prepare, "");
});

test("reject risky or malformed field input without echo; the closed field names exclude finance and outreach", () => {
  const good = reviewed(seeded());
  for (const [field, raw, reason] of [
    ["prepare", "sample@\r\nexample.invalid", "private"],
    ["handoverArea", "12 Example Road", "private"],
    ["workArea", "Market 500081", "format"],
    ["workArea", "Market\ncrossing", "format"],
    ["handoverArea", "https://example.invalid", "format"],
    ["response", "counterfeit currency", "unsupported"],
    ["do", "x".repeat(operatingLimits.do + 1), "format"],
    ["interruption", "bad\u202evalue", "format"],
    ["handover", 22, "format"],
  ]) {
    const edited = editOperatingField(good, field, raw);
    assert.deepEqual(edited.issue, { field, reason });
    assert.equal(edited.draft.status, "unchecked");
    assert.equal(edited.draft.review, null);
    assert.equal(edited.draft.fields[field], "");
    if (typeof raw === "string") assert.ok(!JSON.stringify(edited).includes(raw));
    assert.ok(Object.isFrozen(edited.issue));
  }
  for (const field of ["buyer", "sellingArea", "deliveryArea", "funding", "receipt", "completed", "__proto__"]) {
    const result = editOperatingField(good, field, "ignored");
    assert.deepEqual(result.issue, { field: null, reason: "unknown_field" });
    assert.equal(result.draft, good);
    assert.equal(Object.hasOwn(result.draft.fields, field), false);
  }
});

test("an optional exact capacity note supplements Prepare without setting a step, a place or an amount", () => {
  const capacityNote = "  A small cutter is available.\r\nOnly a short window.  ";
  const input = { ...scope, capacityNote, buyer: "Ignored group", sellingArea: "Ignored area", amount: 900 };
  const draft = openOperatingPlan(input);
  assert.equal(draft.scope.capacityNote, capacityNote.replace("\r\n", "\n"));
  assert.equal(draft.fields.prepare, "");
  assert.equal(draft.fields.workArea, "");
  assert.equal(reviewOperatingPlan(input, draft).issue.reason, "missing_step");
  const completedReview = reviewed(n(draft, "prepare", "Get the cutter ready."), input);
  assert.equal(completedReview.review.scope.capacityNote, draft.scope.capacityNote);
  assert.doesNotMatch(JSON.stringify(completedReview), /ignored|amount|900/iu);
  for (const raw of ["", "  ", "sample@\nexample.invalid", "x".repeat(operatingCapacityLimit + 1)]) {
    const optional = openOperatingPlan({ ...scope, capacityNote: raw });
    assert.equal(optional.status, "unchecked");
    assert.ok(!Object.hasOwn(optional.scope, "capacityNote"));
    assert.ok(!Object.hasOwn(readyScope(optional), "capacityNote"));
  }
  assert.equal(readOperatingCapacity("sample@\nexample.invalid").issue, "private");
  function readyScope(optional) {
    return reviewed(n(optional, "prepare", "Find a spare cutter."), scope).review.scope;
  }
});

test("capacity edit and undo retire self-review, but same-trial steps are still the founder's draft", () => {
  const firstScope = { ...scope, capacityNote: "A short evening window." };
  const original = reviewed(seeded(firstScope), firstScope);
  const edited = { ...firstScope, capacityNote: "No tools yet.", revision: 2 };
  const next = reviewOperatingPlan(edited, original);
  assert.equal(next.ok, false);
  assert.equal(next.issue.reason, "scope_changed");
  assert.equal(next.draft.status, "unchecked");
  assert.equal(next.draft.fields.prepare, original.fields.prepare);
  assert.equal(next.draft.scope.capacityNote, edited.capacityNote);
  assert.equal(next.draft.review, null);
  assert.equal(openOperatingPlan(firstScope, next.draft), null);

  const sameWordsAgain = { ...firstScope, revision: 3 };
  const undone = openOperatingPlan(sameWordsAgain, original);
  assert.equal(undone.status, "unchecked");
  assert.equal(undone.review, null);
  assert.equal(undone.fields.prepare, original.fields.prepare);
  assert.equal(reviewed(undone, sameWordsAgain).review.scope.revision, 3);
  const anotherTrial = openOperatingPlan({ ...sameWordsAgain, trial: "A different experiment.", revision: 4 }, undone);
  assert.equal(anotherTrial.fields.prepare, "");
});
