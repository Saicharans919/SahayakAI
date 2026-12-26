import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, currentDecisionBasis, emptyJourney, recoveryStamp } from "./model.ts";

const command = (state, type, props = {}) => ({ type, caseRevision: state.revision, outcomeRevision: state.outcomeRevision,
  displayRevision: state.displayRevision, ...props });
const run = (state, type, props) => advanceJourney(state, command(state, type, props));
const number = (state, field, text) => run(state, "number", { field, value: { text, locale: "en" } });
function draft({ cash = "estimate", quantity = "2", minutes = "60", resource = null } = {}) {
  let state = run(run(emptyJourney(), "adult"), "mode", { mode: "operate" });
  for (const [field, value] of Object.entries({ offer: "Fictional quote marker 731 for repair", unit: "strap",
    work: "Private work marker 583", sell: "Private sell marker 971", deliver: "Private delivery marker 357" }))
    state = run(state, "text", { field, value });
  state = number(state, "quantity", quantity);
  state = number(state, "availableMinutes", minutes);
  state = number(state, "minutesPerUnit", "20");
  state = run(state, "cash", { value: cash });
  if (cash === "estimate") {
    state = number(state, "unitCost", "95.17");
    state = number(state, "businessCash", "220.43");
    state = run(state, "terms", { value: "noOther" });
  }
  if (resource !== null) state = run(state, "resource", { value: resource });
  return state;
}
const review = state => run(state, "checkOffer");
function finish(practice, handover, payment) {
  let state = run(practice, "handover", { value: handover });
  if (payment) state = run(state, "payment", { value: payment });
  return run(state, "reviewResult");
}

test("review and its resulting receipt share grade and scope without disclosing numbers or references", () => {
  const raw = draft();
  assert.equal(currentDecisionBasis(raw), null);
  const reviewed = review(raw);
  const before = currentDecisionBasis(reviewed);
  assert.deepEqual(before, { version: "local-decision-basis-v1", caseRevision: reviewed.revision,
    displayRevision: reviewed.displayRevision, evidence: "noneAdmitted", phase: "review",
    quantity: "founderReviewed", cost: "assumption", condition: "buyerNeed", nextCheck: "rehearseBuyerHandover" });
  const practice = run(reviewed, "beginPractice");
  assert.equal(currentDecisionBasis(practice), null);
  const unpaid = finish(practice, "handedOver", "unpaid");
  assert.equal(unpaid.receipt.planned, reviewed.plan);
  const after = currentDecisionBasis(unpaid);
  assert.deepEqual(after, { ...before, phase: "receipt", outcomeRevision: unpaid.outcomeRevision, outcome: "unsettled", condition: "payment", nextCheck: "followCondition" });
  const paid = finish(practice, "handedOver", "digital");
  assert.equal(currentDecisionBasis(paid).outcome, "paidInPractice");
  const cancelled = finish(practice, "buyerCancelled");
  assert.deepEqual(currentDecisionBasis(cancelled), { ...before, phase: "receipt", outcomeRevision: cancelled.outcomeRevision,
    outcome: "cancelled", cost: "notApplied", condition: "freshPractice", nextCheck: "followCondition" });
  for (const marker of ["731", "583", "971", "357", "95.17", "220.43", "evidenceIds", "quote"])
    assert.equal(JSON.stringify([before, after]).includes(marker), false);
});

test("unadmitted or invented references are never admitted as verified source through the readout", () => {
  const state = review(draft());
  const injected = { ...state.plan.packet, sourceReferences: ["Private source marker 081"], verified: true };
  assert.deepEqual(currentDecisionBasis({ ...state, plan: { ...state.plan, packet: injected } }), currentDecisionBasis(state));
  assert.equal(currentDecisionBasis({ ...state, plan: { ...state.plan, packet: { ...injected, evidence: "verified" } } }), null);
  assert.equal(currentDecisionBasis({ ...state, plan: { ...state.plan, cash: { ...state.plan.cash, scopeRev: state.revision - 1 } } }), null);
  const receipt = finish(run(state, "beginPractice"), "handedOver", "unpaid");
  for (const forged of [
    { ...receipt, outcomeRevision: receipt.outcomeRevision + 1 },
    { ...receipt, handover: "buyerCancelled" },
    { ...receipt, payment: "cash" },
    { ...receipt, receipt: { ...receipt.receipt, planned: { ...receipt.plan } } },
    { ...receipt, receipt: { ...receipt.receipt, kind: "actual" } },
  ]) assert.equal(currentDecisionBasis(forged), null);
});

test("blocked, declined and unknown review states never manufacture an outcome grade or spend", () => {
  const unavailable = review(draft({ resource: "unavailable" }));
  assert.equal(currentDecisionBasis(unavailable).condition, "resource");
  assert.equal(run(unavailable, "beginPractice"), unavailable);
  const limited = review(draft({ minutes: "5" }));
  const declined = run(limited, "declineReview");
  assert.equal(declined.stage, "receipt");
  assert.equal(declined.receipt.handover, null);
  assert.equal(currentDecisionBasis(declined), null);
  const unknown = review(draft({ cash: "noSpend", quantity: "" }));
  const basis = currentDecisionBasis(unknown);
  assert.equal(basis.quantity, "unknown");
  assert.equal(basis.cost, "noSpend");
  assert.equal(basis.condition, "timeOrQuantity");
  assert.equal(Object.hasOwn(basis, "outcome"), false);
});

test("Hide, edit/undo and explicit recovery keep only the current scope and replace prior cost/outcome grades", () => {
  const before = review(draft());
  const practice = run(before, "beginPractice");
  const missed = finish(practice, "notHandedOver");
  assert.equal(currentDecisionBasis(missed).outcome, "missed");
  const hidden = run(missed, "hideAmounts");
  assert.equal(currentDecisionBasis(hidden), null);
  assert.equal(hidden.receipt.handover, "notHandedOver");
  const shown = run(hidden, "reviewAndShowAmounts");
  assert.notEqual(currentDecisionBasis(shown).displayRevision, currentDecisionBasis(missed).displayRevision);
  const draftAgain = run(shown, "editOffer");
  assert.equal(currentDecisionBasis(draftAgain), null);
  const undone = review(number(number(draftAgain, "quantity", "3"), "quantity", "2"));
  assert.notEqual(currentDecisionBasis(undone).caseRevision, currentDecisionBasis(missed).caseRevision);
  assert.equal(Object.hasOwn(currentDecisionBasis(undone), "outcome"), false);

  const recovery = (state, type, props) => run(state, type, { recoveryStamp: recoveryStamp(state), ...props });
  const recovered = recovery(recovery(recovery(shown, "openRecovery"), "selectRecovery", { cause: "timing" }), "startRecovery");
  assert.equal(recovered.stage, "practice");
  assert.equal(currentDecisionBasis(recovered), null);
  const newReceipt = currentDecisionBasis(finish(recovered, "handedOver", "unpaid"));
  assert.equal(newReceipt.outcome, "unsettled");
  assert.equal(newReceipt.cost, "noSpend");
  assert.notEqual(newReceipt.caseRevision, shown.revision);
});
