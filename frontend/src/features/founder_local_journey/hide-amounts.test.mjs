import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, alternativeStamp, cashTimingStamp, emptyJourney } from "./model.ts";

const cmd = (state, type, opts = {}) => ({
  type, caseRevision: state.revision, displayRevision: state.displayRevision, outcomeRevision: state.outcomeRevision, ...opts,
});
const run = (state, type, opts) => advanceJourney(state, cmd(state, type, opts));
const input = text => ({ text, locale: "en" });
const cashTiming = (state, type, opts) => run(state, type, { timingStamp: cashTimingStamp(state), ...opts });
const timeEdit = (state, field, value, locale) => cashTiming(state, "editTiming", { edit: { field, value, locale } });
const smaller = (state, type, opts) => run(state, type, { alternativeStamp: alternativeStamp(state), ...opts });

function offer(cash = "estimate") {
  let s = run(run(emptyJourney(), "adult"), "mode", { mode: "operate" });
  for (const [field, value] of Object.entries({
    offer: "Fictional tool repair ₹784.25", unit: "adjust", work: "Work area 326",
    sell: "Selling area 487", deliver: "Delivery area 593",
  })) s = run(s, "text", { field, value });
  s = run(s, "placeState", { role: "source", value: "notApplicable" });
  for (const [field, raw] of Object.entries({ quantity: "2", availableMinutes: "60", minutesPerUnit: "20" }))
    s = run(s, "number", { field, value: input(raw) });
  s = run(s, "cash", { value: cash });
  if (cash === "estimate") {
    for (const [field, raw] of Object.entries({ unitCost: "95.25", fixedCost: "25.00", businessCash: "216.00" }))
      s = run(s, "number", { field, value: input(raw) });
    s = run(s, "terms", { value: "complete" });
  }
  return s;
}

function reviewedShortfall() {
  let s = run(run(offer(), "checkOffer"), "beginPractice");
  s = run(s, "handover", { value: "handedOver" });
  s = run(s, "payment", { value: "partial" });
  s = cashTiming(run(s, "reviewResult"), "openTiming");
  s = timeEdit(s, "agreed", input("300"));
  s = timeEdit(s, "collection", "received", "en");
  s = timeEdit(s, "received", input("100"));
  s = timeEdit(s, "nextSpendDay", "2028-07-20");
  s = timeEdit(s, "outstandingDueDay", "2028-07-21");
  s = timeEdit(s, "availability", "availableByDay");
  s = timeEdit(s, "confirmOther", true, "en");
  s = timeEdit(s, "other", input("50"));
  s = timeEdit(s, "sameBatch", true);
  return cashTiming(s, "reviewTiming");
}

function offerSmaller(state) {
  let s = smaller(state, "openAlternative");
  for (const [field, raw] of Object.entries({ quantity: "1", availableMinutes: "40", minutesPerUnit: "20", lotUpfront: "139.75" }))
    s = smaller(s, "editAlternative", { edit: { field, value: input(raw) } });
  for (const field of ["confirmLotUpfront", "confirmSameDaySpendable"])
    s = smaller(s, "editAlternative", { edit: { field, value: true } });
  return smaller(s, "reviewAlternative");
}

test("display mask retains exact draft; stale money edit and check cannot operate while hidden or after show", () => {
  const before = offer();
  const previousEdit = cmd(before, "number", { field: "businessCash", value: input("990.48") });
  const previousCheck = cmd(before, "checkOffer");
  const hidden = run(before, "hideAmounts");
  assert.equal(hidden.amountsHidden, true);
  assert.equal(hidden.numbers, before.numbers);
  assert.equal(hidden.fields, before.fields);
  assert.equal(hidden.places, before.places);
  assert.equal(run(hidden, "checkOffer"), hidden);
  assert.equal(advanceJourney(hidden, previousEdit), hidden);
  const showCommand = cmd(hidden, "reviewAndShowAmounts");
  const resumed = advanceJourney(hidden, showCommand);
  assert.equal(resumed.stage, "offer");
  assert.equal(resumed.amountsHidden, false);
  assert.equal(resumed.numbers.businessCash.text, "216.00");
  assert.equal(advanceJourney(resumed, previousEdit), resumed);
  assert.equal(advanceJourney(resumed, previousCheck), resumed);
  assert.equal(advanceJourney(resumed, { type: "number", field: "unitCost", value: input("990.48") }), resumed);
  const reviewed = run(resumed, "checkOffer");
  assert.equal(reviewed.plan.cash.paise, 21550);
  const secondHide = run(reviewed, "hideAmounts");
  assert.equal(advanceJourney(secondHide, showCommand), secondHide);
  const reopened = run(secondHide, "reviewAndShowAmounts");
  assert.notEqual(reopened.plan, reviewed.plan);
  assert.deepEqual(reopened.plan, reviewed.plan);
});

test("a masked shortfall never grants Repeat, and both cash timing and the smaller lot need fresh review", () => {
  const before = offerSmaller(reviewedShortfall());
  assert.equal(before.receiptTiming.result.shortfallPaise, 6550);
  assert.equal(before.alternative.result.binding, "neither");
  const oldTimingReview = cmd(before, "reviewTiming", { timingStamp: cashTimingStamp(before) });
  const oldStart = cmd(before, "startAlternative", { alternativeStamp: alternativeStamp(before) });
  const hidden = run(before, "hideAmounts");
  assert.equal(hidden.receipt, before.receipt);
  assert.equal(hidden.receiptTiming.draft, before.receiptTiming.draft);
  assert.equal(hidden.alternative.draft.lotUpfront.text, "139.75");
  assert.equal(hidden.receiptTiming.result, null);
  assert.equal(hidden.alternative.result, null);
  assert.equal(advanceJourney(hidden, oldTimingReview), hidden);
  const shown = run(hidden, "reviewAndShowAmounts");
  assert.equal(shown.receipt, before.receipt);
  assert.equal(shown.timingReviewRequired, true);
  assert.equal(run(shown, "choice", { value: "keepRunning" }), shown);
  assert.equal(advanceJourney(shown, oldStart), shown);
  assert.equal(advanceJourney(shown, oldTimingReview), shown);
  const closed = cashTiming(shown, "closeTiming");
  assert.equal(run(closed, "choice", { value: "try" }), closed);
  assert.equal(run(closed, "choice", { value: "pause" }).receipt.chosen, "pause");

  const timingReviewed = cashTiming(shown, "reviewTiming");
  assert.equal(timingReviewed.receiptTiming.result.shortfallPaise, 6550);
  assert.equal(timingReviewed.alternative.result, null);
  assert.equal(timingReviewed.alternative.draft.confirmLotUpfront, false);
  assert.equal(timingReviewed.alternative.draft.confirmSameDaySpendable, false);
  assert.equal(smaller(timingReviewed, "startAlternative"), timingReviewed);
  assert.equal(advanceJourney(timingReviewed, oldStart), timingReviewed);
  let fresh = timingReviewed;
  for (const field of ["confirmLotUpfront", "confirmSameDaySpendable"])
    fresh = smaller(fresh, "editAlternative", { edit: { field, value: true } });
  const next = smaller(smaller(fresh, "reviewAlternative"), "startAlternative");
  assert.equal(next.stage, "practice");
  assert.equal(next.plan.cash.paise, 13975);
  assert.equal(next.handover, null);
  assert.equal(next.payment, null);
});

test("clear forgets exactly; audience and unknown/no-spend remain explicit", () => {
  const blank = emptyJourney();
  assert.equal(run(blank, "hideAmounts"), blank);
  const unknown = run(offer("unknown"), "checkOffer");
  const shown = run(run(unknown, "hideAmounts"), "reviewAndShowAmounts");
  assert.equal(shown.plan.cash.state, "unknown");
  assert.equal(Object.hasOwn(shown.plan.cash, "paise"), false);
  const noSpend = run(run(offer("noSpend"), "checkOffer"), "beginPractice");
  const hidden = run(noSpend, "hideAmounts");
  const shownNoSpend = run(hidden, "reviewAndShowAmounts");
  assert.equal(shownNoSpend.stage, "practice");
  assert.equal(shownNoSpend.plan.cash.state, "noSpend");
  assert.equal(run(shownNoSpend, "handover", { value: "unknown" }).handover, "unknown");
  const cleared = advanceJourney(hidden, { type: "clear" });
  assert.equal(cleared.fields.offer, "");
  assert.equal(cleared.numbers.businessCash, null);
  assert.equal(cleared.receipt, null);
  assert.equal(cleared.amountsHidden, false);
  assert.equal(advanceJourney(cleared, cmd(hidden, "reviewAndShowAmounts")), cleared);
});
