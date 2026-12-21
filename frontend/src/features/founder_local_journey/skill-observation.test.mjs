import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, canReviewSkillObservation, currentSkillObservation, emptyJourney, skillObservationStamp } from "./model.ts";

const command = (state, type, props = {}) => ({
  type, caseRevision: state.revision, displayRevision: state.displayRevision, outcomeRevision: state.outcomeRevision,
  skillObservationStamp: skillObservationStamp(state), ...props,
});
const run = (state, type, props) => advanceJourney(state, command(state, type, props));
const text = (state, field, value) => run(state, "text", { field, value });
const roman = "Nenu cycle puncture baaga chestanu";
function draft(mode = "discover") {
  return text(run(run(emptyJourney(), "adult"), "mode", { mode }), "skill", roman);
}

test("an undecided founder can review one paper check with the exact local skill and no offer, money, or receipt", () => {
  let state = draft();
  assert.equal(state.fields.skill, roman);
  assert.equal(canReviewSkillObservation(state), true);
  assert.equal(currentSkillObservation(state), null);
  state = run(state, "hypothesis", { value: "none" });
  const active = run(state, "reviewSkillObservation");
  assert.equal(active.stage, "observation");
  assert.equal(active.fields.skill, roman);
  assert.equal(active.fields.offer, "");
  assert.equal(active.plan, null);
  assert.equal(active.receipt, null);
  assert.equal(active.cashChoice, "unknown");
  assert.equal(currentSkillObservation(active).basis, "unknown");
  assert.doesNotMatch(JSON.stringify(currentSkillObservation(active)), /cycle|puncture|baaga/);
  const pause = command(active, "pauseSkillObservation");
  const author = command(active, "authorOwnOffer");
  const paused = advanceJourney(active, pause);
  assert.equal(currentSkillObservation(paused).paused, true);
  assert.equal(advanceJourney(paused, author), paused);
  assert.equal(advanceJourney(paused, pause), paused);
  const returned = run(paused, "authorOwnOffer");
  assert.equal(returned.stage, "offer");
  assert.equal(returned.fields.skill, roman);
  assert.equal(returned.fields.offer, "");
  assert.equal(returned.chosenHypothesis, null);
  assert.equal(returned.skillObservation, null);
  assert.equal(currentSkillObservation(returned), null);
});

test("the paper step follows only a matching reviewed buyer basis, not what the free text appears to say", () => {
  for (const [basis, expected] of [
    [{ state: "unknown" }, "unknown"], [{ state: "founderHypothesis" }, "hypothesis"],
    [{ state: "founderObserved", signal: "existingWorkaround" }, "reportedWorkaround"],
    [{ state: "founderObserved", signal: "repeatedQuestion" }, "reportedQuestion"],
    [{ state: "founderObserved", signal: "directFeedback" }, "reportedFeedback"],
  ]) {
    let state = run(draft(), "openBuyer");
    state = run(state, "selectBuyer", { basis });
    const unread = run(state, "reviewSkillObservation");
    assert.equal(currentSkillObservation(unread).basis, "unknown");
    state = run(state, "reviewBuyer");
    assert.equal(currentSkillObservation(run(state, "reviewSkillObservation")).basis, expected);
    const rejected = run(state, "hypothesis", { value: "none" });
    assert.equal(currentSkillObservation(run(rejected, "reviewSkillObservation")).basis, "unknown");
  }
  const freeText = text(draft(), "skill", "I repair straps and buyers say they need me");
  assert.equal(currentSkillObservation(run(freeText, "reviewSkillObservation")).basis, "unknown");
});

test("retired callbacks stay inert through skill edits, undo, Hide, Clear, and a fresh authoring loop", () => {
  const input = draft();
  const previousOpen = command(input, "reviewSkillObservation");
  const previousSkill = command(input, "text", { field: "skill", value: "Stale changed ability" });
  const previousOffer = command(input, "text", { field: "offer", value: "Stale generated-looking offer" });
  const undo = text(text(input, "skill", "I can mend a zip"), "skill", roman);
  assert.equal(advanceJourney(undo, previousOpen), undo);
  const first = run(undo, "reviewSkillObservation");
  const oldPause = command(first, "pauseSkillObservation");
  const oldAuthor = command(first, "authorOwnOffer");
  const hidden = run(first, "hideAmounts");
  assert.equal(currentSkillObservation(hidden), null);
  assert.equal(hidden.fields.skill, roman);
  assert.equal(advanceJourney(hidden, oldAuthor), hidden);
  const shown = run(hidden, "reviewAndShowAmounts");
  assert.equal(shown.stage, "offer");
  assert.equal(shown.skillObservation, null);
  assert.equal(advanceJourney(shown, oldPause), shown);
  const fresh = run(shown, "reviewSkillObservation");
  assert.equal(advanceJourney(fresh, oldAuthor), fresh);
  const returned = run(fresh, "authorOwnOffer");
  assert.equal(advanceJourney(returned, previousSkill), returned);
  assert.equal(advanceJourney(returned, previousOffer), returned);
  const cleared = run(fresh, "clear");
  assert.equal(cleared.fields.skill, "");
  assert.equal(cleared.skillObservation, null);
  assert.equal(advanceJourney(cleared, oldAuthor), cleared);
});

test("discovery with an authored offer, other modes and blocked private skill text do not get this path", () => {
  const offered = text(draft(), "offer", "I will check a bicycle tyre on paper");
  assert.equal(canReviewSkillObservation(offered), false);
  assert.equal(run(offered, "reviewSkillObservation"), offered);
  assert.equal(run(offered, "checkOffer").stage, "review");
  for (const mode of ["critique", "operate"]) {
    const started = draft(mode);
    assert.equal(canReviewSkillObservation(started), false);
    assert.equal(run(started, "reviewSkillObservation"), started);
  }
  const privateDraft = text(draft(), "skill", "Email: founder@example.invalid");
  assert.equal(privateDraft.fields.skill, "");
  assert.equal(run(privateDraft, "reviewSkillObservation"), privateDraft);
});

test("returning from observation revokes every old scope and capacity input; the exact new form can still edit", () => {
  let old = text(draft(), "sell", "Initial fictional selling area");
  old = text(old, "unit", "strap");
  old = run(old, "asOf", { value: "2028-09-14" });
  old = run(old, "number", { field: "availableMinutes", value: { text: "60", locale: "en" } });
  const stale = [
    command(old, "text", { field: "sell", value: "From the retired form" }),
    command(old, "placeState", { role: "source", value: "notApplicable" }),
    command(old, "asOf", { value: "2028-10-01" }),
    command(old, "text", { field: "unit", value: "wrong unit" }),
    command(old, "number", { field: "quantity", value: { text: "50", locale: "en" } }),
    command(old, "number", { field: "availableMinutes", value: { text: "180", locale: "en" } }),
    command(old, "number", { field: "minutesPerUnit", value: { text: "999", locale: "en" } }),
  ];
  const fresh = run(run(old, "reviewSkillObservation"), "authorOwnOffer");
  assert.equal(fresh.fields.offer, "");
  for (const action of stale) {
    assert.equal(advanceJourney(fresh, action), fresh);
    assert.equal(advanceJourney(fresh, { ...action, caseRevision: fresh.revision, displayRevision: undefined }), fresh);
    assert.equal(advanceJourney(fresh, { ...action, caseRevision: fresh.revision, displayRevision: fresh.displayRevision + 1 }), fresh);
    assert.notEqual(advanceJourney(fresh, { ...action, caseRevision: fresh.revision, displayRevision: fresh.displayRevision }), fresh);
  }
  assert.equal(fresh.places.sell.label, "Initial fictional selling area");
  assert.equal(fresh.fields.unit, "strap");
  assert.equal(fresh.asOf, "2028-09-14");
  assert.equal(fresh.numbers.availableMinutes.text, "60");
});
