import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, emptyJourney, recoveryContext, recoveryStamp } from "./model.ts";

const run = (state, type, props = {}) => advanceJourney(state, { type, caseRevision: state.revision, displayRevision: state.displayRevision, outcomeRevision: state.outcomeRevision, ...props });
const recovery = (state, type, props = {}) => run(state, type, { recoveryStamp: recoveryStamp(state), ...props });
const text = (state, field, value) => run(state, "text", { field, value });
const num = (state, field, value) => run(state, "number", { field, value: { text: value, locale: "en" } });
function setUp(mode, cashChoice = "estimate") {
  let state = run(run(emptyJourney(), "adult"), "mode", { mode });
  for (const [key, value] of Object.entries({
    offer: "Repair one fictional umbrella", unit: "repair", work: "Exercise work area",
    sell: "Exercise sale area", deliver: "Exercise delivery area",
  })) state = text(state, key, value);
  state = run(state, "placeState", { role: "source", value: "notApplicable" });
  state = run(state, "asOf", { value: "2026-01-10" });
  for (const [key, value] of Object.entries({ quantity: "2", availableMinutes: "60", minutesPerUnit: "20" }))
    state = num(state, key, value);
  state = run(state, "cash", { value: cashChoice });
  if (cashChoice === "estimate") {
    state = num(state, "unitCost", "5");
    state = num(state, "fixedCost", "7");
    state = num(state, "businessCash", "30");
    state = run(state, "terms", { value: "complete" });
  }
  return run(run(state, "checkOffer"), "beginPractice");
}
function finish(state, handover = "notHandedOver") {
  const outcome = run(state, "handover", { value: handover });
  return run(handover === "handedOver" ? run(outcome, "payment", { value: "unpaid" }) : outcome, "reviewResult");
}

test("only an explicit missed practice handover by an existing operator offers recovery", () => {
  const prior = finish(setUp("operate"));
  assert.equal(prior.receipt.reason, "handoverMissed");
  assert.equal(recoveryContext(prior), prior.receipt);
  for (const state of [emptyJourney(), setUp("operate"), finish(setUp("operate"), "unknown"),
    finish(setUp("operate"), "handedOver"), finish(setUp("discover")), finish(setUp("critique"))]) {
    assert.equal(recoveryContext(state), null);
    assert.equal(recovery(state, "openRecovery"), state);
  }
  assert.equal(recovery(prior, "startRecovery"), prior);
});

test("timing or instructions is authored; only Start clears tender/outcome and reuses the scope without a new expense", () => {
  for (const cause of ["timing", "instructions"]) {
    const prior = finish(setUp("operate"));
    const beforeReceipt = prior.receipt;
    const before = JSON.stringify(beforeReceipt);
    let state = recovery(prior, "openRecovery");
    assert.equal(state.recovery.cause, null);
    assert.equal(recovery(state, "startRecovery"), state);
    assert.equal(recovery(state, "selectRecovery", { cause: "auto" }), state);
    state = recovery(state, "selectRecovery", { cause });
    assert.equal(state.receipt, beforeReceipt);
    assert.equal(state.stage, "receipt");
    assert.equal(state.handover, "notHandedOver");
    const accepted = recoveryStamp(state);
    const retry = recovery(state, "startRecovery");
    assert.equal(retry.stage, "practice");
    assert.equal(retry.retryCue, cause);
    assert.equal(retry.receipt, null);
    assert.equal(retry.recovery, null);
    assert.equal(retry.handover, null);
    assert.equal(retry.payment, null);
    assert.equal(retry.revision, prior.revision + 1);
    assert.equal(retry.outcomeRevision, prior.outcomeRevision + 1);
    assert.equal(retry.plan.packet.caseRevision, retry.revision);
    assert.equal(retry.plan.packet.offer, beforeReceipt.planned.packet.offer);
    assert.deepEqual(retry.plan.packet.places, beforeReceipt.planned.packet.places);
    assert.deepEqual(retry.plan.packet.requested, beforeReceipt.planned.packet.requested);
    assert.deepEqual(retry.plan.packet.asOf, beforeReceipt.planned.packet.asOf);
    assert.equal(retry.plan.packet.evidence, "noneAdmitted");
    assert.equal(retry.fields, prior.fields);
    assert.equal(retry.numbers, prior.numbers);
    assert.equal(retry.cashChoice, "estimate", "old planning assumptions are still available if edited explicitly");
    assert.deepEqual(retry.plan.cash, { state: "noSpend", reason: "explicitNoSpendTest" });
    assert.deepEqual(retry.plan.packet.terms, { state: "noSpendRehearsal" });
    assert.equal(JSON.stringify(beforeReceipt), before);
    assert.equal(recovery(retry, "startRecovery", { recoveryStamp: accepted }), retry);
    assert.equal(run(retry, "handover", { caseRevision: prior.revision, value: "handedOver" }), retry);
    assert.equal(run(retry, "payment", { value: "digital" }), retry);
    assert.equal(run(retry, "reviewResult").issue, "chooseHandover");
    const newReceipt = finish(retry, "unknown");
    assert.equal(newReceipt.receipt.handover, "unknown");
    assert.equal(newReceipt.receipt.payment, null);
    assert.equal(newReceipt.receipt.kind, "practiceOnly");
    assert.equal(newReceipt.retryCue, null);
  }
});

test("unknown can only pause; closing and declining keep the original outcome", () => {
  const prior = finish(setUp("operate"));
  const open = recovery(prior, "openRecovery");
  const unknown = recovery(open, "selectRecovery", { cause: "unknown" });
  assert.equal(recovery(unknown, "startRecovery"), unknown);
  const paused = recovery(unknown, "pauseRecovery");
  assert.equal(paused.stage, "receipt");
  assert.equal(paused.receipt.chosen, "pause");
  assert.equal(paused.receipt.handover, "notHandedOver");
  assert.equal(paused.receipt.outcomeRevision, prior.outcomeRevision);
  assert.equal(recoveryContext(paused), null);
  assert.equal(recovery(open, "closeRecovery").receipt, prior.receipt);
  const selected = recovery(open, "selectRecovery", { cause: "timing" });
  const staleStart = recoveryStamp(selected);
  const declined = run(selected, "choice", { value: "decline" });
  assert.equal(declined.receipt.chosen, "decline");
  assert.equal(declined.receipt.handover, "notHandedOver");
  assert.equal(recovery(declined, "startRecovery", { recoveryStamp: staleStart }), declined);
});

test("case edit/undo, cause edit/undo, close/reopen and clear retire prior Start controls", () => {
  const prior = finish(setUp("operate", "noSpend"));
  const open = recovery(prior, "openRecovery");
  const timing = recovery(open, "selectRecovery", { cause: "timing" });
  const held = recoveryStamp(timing);
  const instructions = recovery(timing, "selectRecovery", { cause: "instructions" });
  const undone = recovery(instructions, "selectRecovery", { cause: "timing" });
  assert.equal(recovery(undone, "startRecovery", { recoveryStamp: held }), undone);
  const reopened = recovery(recovery(undone, "closeRecovery"), "openRecovery");
  assert.equal(reopened.recovery.cause, null);
  assert.equal(recovery(reopened, "startRecovery", { recoveryStamp: held }), reopened);
  let edited = run(undone, "editOffer");
  edited = text(text(edited, "sell", "Another exercise sale area"), "sell", prior.places.sell.label);
  const fresh = finish(run(run(edited, "checkOffer"), "beginPractice"));
  assert.equal(recoveryContext(fresh), fresh.receipt);
  const freshPanel = recovery(recovery(fresh, "openRecovery"), "selectRecovery", { cause: "timing" });
  assert.equal(recovery(freshPanel, "startRecovery", { recoveryStamp: held }), freshPanel);
  const cleared = run(freshPanel, "clear");
  assert.equal(cleared.receipt, null);
  assert.equal(cleared.recovery, null);
  assert.equal(cleared.retryCue, null);
  assert.equal(recovery(cleared, "startRecovery", { recoveryStamp: held }), cleared);
});
