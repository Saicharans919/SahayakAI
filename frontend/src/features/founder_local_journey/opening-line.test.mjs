import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, emptyJourney } from "./model.ts";

const cmd = (state, type, options = {}) => ({ type, caseRevision: state.revision, outcomeRevision: state.outcomeRevision,
  displayRevision: state.displayRevision, ...options });
const run = (state, type, options) => advanceJourney(state, cmd(state, type, options));
const ready = () => run(emptyJourney(), "adult");
const line = (state, value) => run(state, "editOpeningLine", { value });
const mixed = "Hyderabad lo పని; Warangal buyer issue undi. Loan vaddu!";

test("no opening line preserves the existing one-tap entry in all three modes", () => {
  for (const mode of ["critique", "discover", "operate"]) {
    const start = ready();
    const next = run(start, "mode", { mode });
    assert.equal(next.stage, "offer");
    assert.equal(next.mode, mode);
    assert.equal(next.revision, start.revision);
    assert.equal(next.fields.offer, "");
    assert.equal(next.fields.skill, "");
  }
});

test("Roman/mixed words retain their exact form but do not choose an intent or enter authored inputs", () => {
  const authored = line(ready(), mixed);
  assert.deepEqual(authored.openingLine, { text: mixed, selected: null, issue: false });
  assert.equal(authored.mode, null);
  assert.equal(authored.plan, null);
  assert.equal(authored.receipt, null);
  assert.equal(run(authored, "confirmOpeningMode"), authored);
  const pending = run(authored, "mode", { mode: "discover" });
  assert.equal(pending.mode, null);
  assert.equal(pending.stage, "mode");
  assert.equal(pending.openingLine.selected, "discover");
  assert.equal(pending.openingLine.text, mixed);
  const routed = run(pending, "confirmOpeningMode");
  assert.equal(routed.stage, "offer");
  assert.equal(routed.mode, "discover");
  assert.deepEqual(routed.openingLine, { text: "", selected: null, issue: false });
  assert.equal(routed.fields.offer, "");
  assert.equal(routed.fields.skill, "");
  assert.equal(routed.plan, null);
  assert.equal(routed.receipt, null);
  assert.doesNotMatch(JSON.stringify(routed), /Warangal|Hyderabad/);
});

test("edit and undo, changing choices, Hide and Skip retire old route controls", () => {
  const start = ready();
  const priorOneTap = cmd(start, "mode", { mode: "operate" });
  const note = line(start, mixed);
  assert.equal(advanceJourney(note, priorOneTap), note);
  const oldPending = run(note, "mode", { mode: "critique" });
  const oldConfirm = cmd(oldPending, "confirmOpeningMode");
  const oldLine = cmd(oldPending, "editOpeningLine", { value: "Retired note" });
  const edited = line(line(oldPending, "Customer issue undi"), mixed);
  assert.equal(edited.openingLine.selected, null);
  assert.equal(advanceJourney(edited, oldConfirm), edited);
  assert.equal(advanceJourney(edited, oldLine), edited);
  const selected = run(edited, "mode", { mode: "operate" });
  const hidden = run(selected, "hideAmounts");
  assert.equal(hidden.openingLine.selected, null);
  const shown = run(hidden, "reviewAndShowAmounts");
  assert.equal(shown.openingLine.text, mixed);
  assert.equal(advanceJourney(shown, cmd(selected, "confirmOpeningMode")), shown);
  const skipped = run(shown, "skipOpeningLine");
  assert.deepEqual(skipped.openingLine, { text: "", selected: null, issue: false });
  assert.equal(advanceJourney(skipped, priorOneTap), skipped);
  assert.equal(run(skipped, "mode", { mode: "operate" }).stage, "offer");
});

test("private, stale, and unbound opening text never persists; Clear forgets exact words and intent", () => {
  const note = line(ready(), "मुझे loan नहीं चाहिए; Kurnool customer का सवाल है।");
  const invalid = line(note, "Email: example@sample.invalid");
  assert.deepEqual(invalid.openingLine, { text: "", selected: null, issue: true });
  assert.doesNotMatch(JSON.stringify(invalid), /sample\.invalid|Kurnool/);
  assert.equal(advanceJourney(note, { ...cmd(note, "editOpeningLine", { value: "Unbound" }), displayRevision: undefined }), note);
  const older = cmd(note, "mode", { mode: "discover" });
  const cleared = run(note, "clear");
  const newAdult = run(cleared, "adult");
  assert.equal(newAdult.openingLine.text, "");
  assert.equal(advanceJourney(newAdult, older), newAdult);
});
