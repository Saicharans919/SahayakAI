import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, currentPrivateTrialReview, emptyJourney } from "./model.ts";
import { checkSyntheticTrialProposal, deterministicTrialRationale, makePrivateTrialReview, trialProposalVersion } from "./private-trial-rationale.ts";

const cmd = (state, type, extra = {}) => ({ type, caseRevision: state.revision, displayRevision: state.displayRevision,
  outcomeRevision: state.outcomeRevision, ...extra });
const run = (state, type, extra) => advanceJourney(state, cmd(state, type, extra));
const proposal = (review, next, extras = {}) => ({ version: trialProposalVersion, reviewToken: review.token, next, ...extras });

function fixture(tool = "available", includeBuyer = true) {
  let state = run(run(emptyJourney(), "adult"), "mode", { mode: "operate" });
  for (const [field, value] of Object.entries({ offer: "Fictional repair marker 821", unit: "latch", work: "Private work marker 571",
    sell: "Private sell marker 939", deliver: "Private delivery marker 317" })) state = run(state, "text", { field, value });
  for (const [field, text] of Object.entries({ quantity: "2", availableMinutes: "60", minutesPerUnit: "15" }))
    state = run(state, "number", { field, value: { text, locale: "en" } });
  state = run(state, "cash", { value: "estimate" });
  state = run(state, "number", { field: "unitCost", value: { text: "73.25", locale: "en" } });
  state = run(state, "number", { field: "businessCash", value: { text: "151.57", locale: "en" } });
  state = run(state, "terms", { value: "noOther" });
  if (tool !== null) state = run(state, "resource", { value: tool });
  if (includeBuyer) {
    state = run(state, "openBuyer");
    state = run(state, "selectBuyer", { basis: { state: "founderObserved", signal: "existingWorkaround" } });
    state = run(state, "reviewBuyer");
  }
  return state;
}

test("active review projection is a minimal, local constraint snapshot and never enlarges the accepted plan", () => {
  const state = fixture();
  assert.equal(currentPrivateTrialReview(state), null);
  const accepted = run(state, "checkOffer");
  const review = currentPrivateTrialReview(accepted);
  assert.ok(review);
  assert.deepEqual(Object.keys(review), ["token", "scope", "inputs"]);
  assert.deepEqual(review.scope, { caseRevision: accepted.revision, displayRevision: accepted.displayRevision });
  assert.deepEqual(review.inputs, { tool: "available", buyer: "observedWorkaround" });
  const encoded = JSON.stringify(review);
  for (const marker of ["821", "571", "939", "317", "73.25", "151.57", "offer", "payment"]) assert.equal(encoded.includes(marker), false);
  assert.deepEqual(deterministicTrialRationale(review), { reason: "availableWithWorkaround", next: "compareWorkaround" });
  const approved = checkSyntheticTrialProposal(review, proposal(review, "writeOneQuestion"));
  assert.deepEqual(approved, { state: "accepted", rationale: { reason: "availableWithWorkaround", next: "writeOneQuestion" } });
  assert.equal(accepted.plan.cash.paise, 14_650);
  assert.equal(accepted.buyerCheck.sourceStatus, "notDemandEvidence");
  assert.equal(currentPrivateTrialReview(run(accepted, "beginPractice")), null);
});

test("tool uncertainty and unavailability override every unrelated schema-valid paper step", () => {
  for (const [tool, reason] of [["unavailable", "toolUnavailable"], ["unsure", "toolUnsure"]]) {
    const current = currentPrivateTrialReview(run(fixture(tool), "checkOffer"));
    assert.equal(current.inputs.buyer, "observedWorkaround");
    assert.deepEqual(deterministicTrialRationale(current), { reason, next: "planWithoutTool" });
    for (const next of ["compareWorkaround", "writeOneQuestion", "nameOneMissingFact"])
      assert.deepEqual(checkSyntheticTrialProposal(current, proposal(current, next)), { state: "notAllowed" });
    assert.deepEqual(checkSyntheticTrialProposal(current, proposal(current, "planWithoutTool")), {
      state: "accepted", rationale: { reason, next: "planWithoutTool" },
    });
  }
});

test("synthetic envelope accepts only its own typed fields, never a claim/source/private marker or accessor", () => {
  const review = makePrivateTrialReview({ caseRevision: 1, displayRevision: 0 }, { tool: "notReported", buyer: "hypothesis" });
  assert.deepEqual(deterministicTrialRationale(review), { reason: "buyerHypothesis", next: "writeOneQuestion" });
  const valid = proposal(review, "writeOneQuestion");
  for (const addition of [{ source: "Private marker 883" }, { amount: 1 }, { fact: true }, { action: "send" },
    { permit: "Invented permit" }, { claims: [] }, { [Symbol("extra")]: true }]) {
    assert.deepEqual(checkSyntheticTrialProposal(review, { ...valid, ...addition }), { state: "invalid" });
  }
  for (const payload of [[], Object.create(valid), { ...valid, next: "continueAsIfPaid" }, { ...valid, version: "old" },
    { ...valid, reviewToken: "caller-string" }, Object.defineProperty({ ...valid }, "next", { get: () => { throw Error("unsafe getter"); } })])
    assert.deepEqual(checkSyntheticTrialProposal(review, payload), { state: "invalid" });
});

test("Hide, edit/undo, and another session cannot reuse an old token even if counters or words match", () => {
  const accepted = run(fixture(), "checkOffer");
  const previous = currentPrivateTrialReview(accepted);
  const retained = proposal(previous, "compareWorkaround");
  const otherSession = currentPrivateTrialReview(run(fixture(), "checkOffer"));
  assert.deepEqual(otherSession.scope, previous.scope);
  assert.deepEqual(checkSyntheticTrialProposal(otherSession, retained), { state: "stale" });
  const hidden = run(accepted, "hideAmounts");
  assert.equal(currentPrivateTrialReview(hidden), null);
  const shown = currentPrivateTrialReview(run(hidden, "reviewAndShowAmounts"));
  assert.deepEqual(checkSyntheticTrialProposal(shown, retained), { state: "stale" });
  const editing = run(accepted, "editOffer");
  assert.equal(currentPrivateTrialReview(editing), null);
  const revised = run(run(run(editing, "resource", { value: "unavailable" }), "resource", { value: "available" }), "reviewBuyer");
  const revisedReview = currentPrivateTrialReview(run(revised, "checkOffer"));
  assert.deepEqual(deterministicTrialRationale(revisedReview), deterministicTrialRationale(previous));
  assert.deepEqual(checkSyntheticTrialProposal(revisedReview, retained), { state: "stale" });
  assert.equal(currentPrivateTrialReview(run(fixture(null, false), "checkOffer")), null);
});
