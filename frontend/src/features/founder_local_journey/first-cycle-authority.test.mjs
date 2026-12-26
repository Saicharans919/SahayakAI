import test from "node:test";
import assert from "node:assert/strict";
import { activeFirstCycleAuthority, advanceJourney, canBeginCurrentPractice, currentTrialCostBasis, emptyJourney,
  firstCycleDecision, firstCycleStamp, cashTimingStamp } from "./model.ts";
import { emptyCycle, reviewFirstCycleDecision } from "./first-cycle-estimate.ts";
import { emptyPurchase } from "./reviewed-cost-line.ts";

const num = text => ({ text, locale: "en" });
const stamped = (state, action) => ({ ...action, caseRevision: state.revision, displayRevision: state.displayRevision,
  outcomeRevision: state.outcomeRevision, estimateRevision: state.firstCycle?.revision, timingRevision: state.timingRevision });
const send = (state, action) => advanceJourney(state, stamped(state, action));
const cycleEvent = (state, authority) => ({ type: "reviewFirstCycle", firstCycleStamp: firstCycleStamp(state), authority });
const decide = (state, authority = null) => advanceJourney(state, cycleEvent(state, authority));
const numAction = (field, value) => ({ type: "number", field, value: num(value) });
function plan(mode = "operate") {
  return [
    { type: "adult" }, { type: "mode", mode }, { type: "text", field: "offer", value: "Fictional repairs" },
    { type: "text", field: "unit", value: "repair" }, { type: "asOf", value: "2031-05-04" },
    { type: "text", field: "work", value: "Fictional work area" }, { type: "text", field: "sell", value: "Fictional selling area" },
    numAction("quantity", "2"), numAction("availableMinutes", "60"), numAction("minutesPerUnit", "20"),
    { type: "cash", value: "estimate" }, numAction("unitCost", "95.25"), numAction("fixedCost", "25"),
    numAction("businessCash", "216"), { type: "terms", value: "complete" }, { type: "checkOffer" },
  ].reduce(send, emptyJourney());
}
function review(state, cap, cash, cost = { kind: "wholeCycle", amount: "259.50" }, sales) {
  const blank = emptyCycle();
  const rows = Object.fromEntries(Object.keys(blank.rows).map(key => [key, { kind: "notApplicable" }]));
  rows.paidWork = cost;
  return reviewFirstCycleDecision(currentTrialCostBasis(state), firstCycleStamp(state).estimateRevision,
    { ...blank, rows, cap, availableCash: cash, complete: true }, emptyPurchase, "en", null, undefined, null, sales).authority;
}

test("itemized negative and unknown are decision guards independent of a favorable old cash snapshot", () => {
  for (const [cap, cash, status] of [["250", "300", "overCap"], ["300", "250", "overCash"],
    ["0", "0", "overBoth"], ["", "", "needLimits"], ["", "300", "needLimits"]]) {
    const old = plan();
    assert.equal(old.plan.binding, "neither");
    const start = stamped(old, { type: "beginPractice" });
    const opened = decide(old);
    assert.equal(advanceJourney(opened, start), opened);
    const negative = decide(opened, review(opened, cap, cash));
    assert.equal(firstCycleDecision(negative), status);
    for (const type of ["beginPractice", "reduce", "declineReview", "reviewResult"])
      assert.equal(send(negative, { type }), negative);
    assert.equal(activeFirstCycleAuthority(negative).grade, status);
    const closed = decide(negative);
    assert.equal(firstCycleDecision(closed), "reviewRequired");
    assert.equal(send(closed, { type: "beginPractice" }), closed);
  }
  const open = decide(plan());
  const incomplete = decide(open, review(open, "300", "300", { kind: "unknown" }));
  assert.equal(firstCycleDecision(incomplete), "incomplete");
  assert.equal(send(incomplete, { type: "beginPractice" }), incomplete);
});

test("issuance binds to the exact current estimate revision; replay or relabeling cannot restore fit", () => {
  const neverOpened = plan();
  assert.equal(decide(neverOpened, review(neverOpened, "259.50", "259.50")), neverOpened);
  const open = decide(neverOpened);
  const fit = review(open, "259.50", "259.50");
  const anotherCase = decide(plan());
  assert.deepEqual(firstCycleStamp(open), firstCycleStamp(anotherCase));
  assert.equal(decide(anotherCase, fit), anotherCase);
  assert.equal(decide(open, { grade: "fitsThisCycle" }), open);
  const command = cycleEvent(open, fit);
  const accepted = advanceJourney(open, command);
  assert.equal(canBeginCurrentPractice(accepted), true);
  const oldStart = stamped(accepted, { type: "beginPractice" });
  const dirty = decide(accepted);
  assert.equal(advanceJourney(dirty, command), dirty);
  assert.equal(decide(dirty, fit), dirty);
  assert.equal(advanceJourney(dirty, oldStart), dirty);
  const fresh = decide(dirty, review(dirty, "259.50", "259.50"));
  assert.equal(advanceJourney(fresh, oldStart), fresh);
  const edited = [ { type: "editOffer" }, numAction("quantity", "1"), { type: "checkOffer" } ].reduce(send, fresh);
  assert.equal(firstCycleDecision(edited), "reviewRequired");
  assert.equal(decide(edited, fit), edited);
  assert.equal(send(edited, { type: "beginPractice" }), edited);
});

test("a current fit allows only scoped fictional receipt choices; Hide retires it and old timing is unusable", () => {
  const opened = decide(plan());
  const accepted = decide(opened, review(opened, "259.50", "259.50"));
  const receipt = [
    { type: "beginPractice" }, { type: "handover", value: "handedOver" }, { type: "payment", value: "cash" }, { type: "reviewResult" },
  ].reduce(send, accepted);
  assert.equal(receipt.receipt.suggested, "keepRunning");
  assert.equal(send(receipt, { type: "openTiming", timingStamp: cashTimingStamp(receipt) }), receipt);
  const button = stamped(receipt, { type: "choice", value: "keepRunning" });
  const chosen = advanceJourney(receipt, button);
  const revealed = [{ type: "hideAmounts" }, { type: "reviewAndShowAmounts" }].reduce(send, chosen);
  assert.equal(firstCycleDecision(revealed), "reviewRequired");
  assert.equal(revealed.receipt.handover, "handedOver");
  assert.equal(revealed.receipt.payment, "cash");
  assert.equal(revealed.receipt.chosen, null);
  assert.equal(advanceJourney(revealed, button), revealed);
  for (const value of ["try", "keepRunning"]) assert.equal(send(revealed, { type: "choice", value }), revealed);
  assert.equal(send(revealed, { type: "choice", value: "pause" }).receipt.chosen, "pause");
  assert.equal(send(revealed, { type: "choice", value: "revise" }).receipt.chosen, "revise");
});

test("current itemized scope checks only cash the founder set aside for an explicitly reviewed date", () => {
  const opened = decide(plan());
  const accepted = decide(opened, review(opened, "259.50", "259.50"));
  let state = [
    { type: "beginPractice" }, { type: "handover", value: "handedOver" }, { type: "payment", value: "cash" }, { type: "reviewResult" },
  ].reduce(send, accepted);
  const retainedKeep = stamped(state, { type: "choice", value: "keepRunning" });
  const timing = action => send(state, { ...action, timingStamp: cashTimingStamp(state), datedCycleAuthority: activeFirstCycleAuthority(state) });
  const set = (field, value) => { state = timing({ type: "editTiming", edit: { field, value, locale: "en" } }); };
  state = timing({ type: "openTiming" });
  set("sameBatch", true);
  set("nextSpendDay", "2031-05-04");
  state = timing({ type: "reviewTiming" });
  assert.deepEqual(state.receiptTiming.result, { state: "invalid", field: "nextSpendDay" });
  set("nextSpendDay", "2031-05-05");
  set("confirmOther", true);
  state = timing({ type: "reviewTiming" });
  assert.equal(state.receiptTiming.result.next, "enterSpendable");
  set("other", num("0"));
  state = timing({ type: "reviewTiming" });
  assert.equal(state.receiptTiming.result.shortfallPaise, 25950);
  assert.equal(state.receipt.payment, "cash");
  state = timing({ type: "closeTiming" });
  assert.equal(send(state, { type: "choice", value: "keepRunning" }), state);
  state = timing({ type: "openTiming" });
  set("sameBatch", true);
  set("nextSpendDay", "2031-05-05");
  set("confirmOther", true);
  set("other", num("259.50"));
  state = timing({ type: "reviewTiming" });
  assert.equal(state.receiptTiming.result.shortfallPaise, 0);
  assert.equal(advanceJourney(state, retainedKeep), state);
  assert.equal(send(state, { type: "choice", value: "keepRunning" }).receipt.chosen, "keepRunning");
  state = send(state, { type: "hideAmounts" });
  assert.equal(state.receiptTiming, null);
});

test("an intentional paper-only route, not any under-specified paid estimate, can avoid the paid-cycle gate", () => {
  const open = decide(plan());
  const held = decide(open, review(open, "", ""));
  const paper = [{ type: "switchToNoSpend" }, { type: "checkOffer" }, { type: "beginPractice" }].reduce(send, held);
  assert.equal(paper.stage, "practice");
  assert.equal(paper.plan.cash.state, "noSpend");
  assert.equal(send(paper, { type: "handover", value: "handedOver" }), paper);
  assert.equal(send(paper, { type: "reviewResult" }), paper);
  assert.equal(send(paper, { type: "pauseFirstCyclePaper" }).firstCyclePaperPaused, true);
  assert.equal(send(paper, { type: "clear" }).firstCycle, null);
});

test("sales opt-in persists across re-review and cannot accept an affordability-only fit as recovery", () => {
  const open = decide(plan());
  const affordabilityOnly = decide(open, review(open, "300", "300"));
  const oldStart = stamped(affordabilityOnly, { type: "beginPractice" });
  const selected = advanceJourney(affordabilityOnly, {
    type: "selectFirstCycleSales", firstCycleStamp: firstCycleStamp(affordabilityOnly), authority: null });
  assert.equal(advanceJourney(selected, oldStart), selected);
  assert.equal(decide(selected, review(selected, "300", "300")), selected);
  const loss = decide(selected, review(selected, "300", "300", undefined, { unitPrice: "120", paidUnits: "2" }));
  assert.equal(firstCycleDecision(loss), "fullCannotCover");
  assert.equal(send(loss, { type: "beginPractice" }), loss);
  const nothingPaid = decide(loss, review(loss, "300", "300", undefined, { unitPrice: "130", paidUnits: "0" }));
  assert.equal(firstCycleDecision(nothingPaid), "paidUnitsShort");
  const unknown = decide(nothingPaid, review(nothingPaid, "300", "300", undefined, { unitPrice: "130", paidUnits: "" }));
  assert.equal(firstCycleDecision(unknown), "salesUnknown");
  const fit = decide(unknown, review(unknown, "300", "300", undefined, { unitPrice: "130", paidUnits: "2" }));
  assert.equal(canBeginCurrentPractice(fit), true);
  const moreSalesCannotFundFirst = decide(fit, review(fit, "260", "20", undefined, { unitPrice: "130", paidUnits: "2" }));
  assert.equal(firstCycleDecision(moreSalesCannotFundFirst), "overCash");
  const reopened = [ { type: "hideAmounts" }, { type: "reviewAndShowAmounts" } ].reduce(send, fit);
  assert.equal(firstCycleDecision(reopened), "reviewRequired");
  assert.equal(decide(reopened, review(reopened, "300", "300")), reopened);
});
