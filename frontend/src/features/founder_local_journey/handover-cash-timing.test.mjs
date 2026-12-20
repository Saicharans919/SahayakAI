import test from "node:test";
import assert from "node:assert/strict";
import { handoverCashTimingVersion, reviewHandoverCashTiming } from "./handover-cash-timing.ts";

const revision = Object.freeze({ caseRevision: 7, outcomeRevision: 3, timingRevision: 11 });
const nextDay = "2028-11-20";
const dueDay = "2028-11-21";
const amount = (text, locale = "en") => ({ text, locale });
const assumption = (paise = 55_000, scopeRev = revision.caseRevision) => ({ state: "assumption", paise, scopeRev });
const received = (text = "200", state = "availableByDay", day = nextDay, locale = "en") => ({
  state: "received", amount: amount(text, locale), availability: state === "unknown" ? { state } : { state, day },
});
const other = (text = "100", day = nextDay, locale = "en") => ({
  state: "confirmed", amount: amount(text, locale), day, basis: "excludesThisPaymentAndCommittedFunds",
});
const none = { state: "explicitlyNone" };
const unknown = { state: "unknown" };
const receipt = Object.freeze({ kind: "practiceOnly", caseRevision: revision.caseRevision, outcomeRevision: revision.outcomeRevision,
  handover: "handedOver", payment: "partial", upfront: assumption() });
const draft = Object.freeze({ review: revision, agreed: amount("500"), collection: received(), outstandingDueDay: dueDay,
  nextSpendDay: nextDay, otherFunds: other(), sameBatchUpfrontConfirmed: true });
const review = (patchDraft = {}, patchReceipt = {}, active = revision) =>
  reviewHandoverCashTiming(active, { ...receipt, ...patchReceipt }, { ...draft, ...patchDraft });
const noTotals = result => {
  for (const field of ["shortfallPaise","confirmedSpendablePaise","countedReceivedPaise","otherSpendablePaise"]) {
    assert.equal(Object.hasOwn(result, field), false, field);
  }
};
const checkMissing = (next, patchDraft = {}, patchReceipt = {}) => {
  const result = review(patchDraft, patchReceipt);
  assert.equal(result.state, "needsCheck", next);
  assert.equal(result.next, next);
  noTotals(result);
  return result;
};
const checkInvalid = (field, patchDraft = {}, patchReceipt = {}) => {
  const result = review(patchDraft, patchReceipt);
  assert.deepEqual(result, { state: "invalid", field });
  return result;
};

test("review binds exact case + handover + draft revisions and shows only the entered practice amounts", () => {
  const result = review();
  assert.deepEqual(result, {
    state: "reviewed", version: handoverCashTimingVersion, review: revision, nextSpendDay: nextDay,
    settlement: { agreedPaise: 50_000, receivedPaise: 20_000, outstandingPaise: 30_000, outstandingDueDay: dueDay },
    requiredPaise: 55_000, otherSpendablePaise: 10_000, countedReceivedPaise: 20_000, confirmedSpendablePaise: 30_000,
    shortfallPaise: 25_000, advice: "waitOrReduceBeforeSpending",
  });
  assert.notEqual(result.review, revision);
  assert.equal(review({ otherFunds: other("350") }).advice, "enoughForThisScenario");
});

test("outstanding is not spendable before, on, or after its expected due day", () => {
  for (const day of ["2028-11-19", nextDay, "2028-11-21", ""]) {
    const result = review({ outstandingDueDay: day });
    assert.equal(result.state, "reviewed", day);
    assert.equal(result.settlement.outstandingDueDay, day || null, day);
    assert.equal(result.settlement.outstandingPaise, 30_000, day);
    assert.equal(result.countedReceivedPaise, 20_000, day);
    assert.equal(result.shortfallPaise, 25_000, day);
  }
});

test("explicitly collected but unavailable by the date is excluded; unknown availability is not excluded as zero", () => {
  const result = review({ collection: received("200", "unavailableByDay") });
  assert.equal(result.settlement.receivedPaise, 20_000);
  assert.equal(result.countedReceivedPaise, 0);
  assert.equal(result.shortfallPaise, 45_000);
  checkMissing("confirmReceivedAvailabilityForDay", { collection: received("200", "unknown") });
  checkMissing("confirmReceivedAvailabilityForDay", { collection: received("200", "availableByDay", "2028-11-19") });
  checkMissing("confirmReceivedAvailabilityForDay", { collection: received("200", "unavailableByDay", "2028-11-19") });
});

test("an unpaid answer does not manufacture explicit no collection or funds", () => {
  checkMissing("enterReceivedAmount", { collection: unknown, otherFunds: other("0") }, { payment: "unpaid" });
  checkMissing("confirmOtherFundsForDay", { collection: none, otherFunds: unknown }, { payment: "unpaid" });
  const result = review({ collection: none, otherFunds: other("0"), outstandingDueDay: nextDay }, { payment: "unpaid" });
  assert.equal(result.settlement.receivedPaise, 0);
  assert.equal(result.settlement.outstandingPaise, 50_000);
  assert.equal(result.countedReceivedPaise, 0);
  assert.equal(result.confirmedSpendablePaise, 0);
  assert.equal(result.shortfallPaise, 55_000);
});

test("paid cash or digital is only a consistency check, not a source of received amount or availability", () => {
  for (const payment of ["cash", "digital"]) {
    checkMissing("enterReceivedAmount", { collection: unknown, outstandingDueDay: "" }, { payment });
    checkMissing("enterReceivedAmount", { collection: received(""), outstandingDueDay: "" }, { payment });
    checkMissing("confirmReceivedAvailabilityForDay", { collection: received("500", "unknown"), outstandingDueDay: "" }, { payment });
    checkInvalid("collectionMismatch", { collection: received("499.99"), outstandingDueDay: "" }, { payment });
    const ready = review({ collection: received("500"), outstandingDueDay: "" }, { payment });
    assert.equal(ready.settlement.outstandingPaise, 0, payment);
    assert.equal(ready.confirmedSpendablePaise, 60_000, payment);
    assert.equal(ready.shortfallPaise, 0, payment);
  }
});

test("invalid, unclear, and unsettled practices do not create cash", () => {
  checkMissing("checkPaymentStatus", {}, { payment: "unknown" });
  checkMissing("enterAgreedAmount", { agreed: null });
  checkMissing("enterAgreedAmount", { agreed: amount("") });
  checkMissing("enterReceivedAmount", { collection: received("") });
  checkInvalid("collectionMismatch", { collection: received("500") });
  checkInvalid("collectionMismatch", { collection: received("500.01") });
  checkInvalid("collectionMismatch", { collection: none });
  checkInvalid("collectionMismatch", { collection: received("1") }, { payment: "unpaid" });
  checkInvalid("collectionMismatch", { agreed: amount("0"), collection: none }, { payment: "unpaid" });
  checkInvalid("collection", { collection: received("0") });
  checkInvalid("outstandingDueDay", { collection: received("500") }, { payment: "cash" });
  assert.deepEqual(review({}, { payment: null }), { state: "notEligible" });
  assert.deepEqual(review({}, { handover: "notHandedOver" }), { state: "notEligible" });
  assert.deepEqual(review({}, { handover: "unknown" }), { state: "notEligible" });
  assert.deepEqual(review({}, { kind: "actualOwnerEvent" }), { state: "notEligible" });
});

test("only the currently reviewed same-batch assumption may supply the upfront cost", () => {
  checkMissing("confirmSameBatchUpfront", { sameBatchUpfrontConfirmed: false });
  checkMissing("confirmSameBatchUpfront", { sameBatchUpfrontConfirmed: "true" });
  checkMissing("checkNextBatchCost", {}, { upfront: { state: "unknown" } });
  checkMissing("checkNextBatchCost", {}, { upfront: { state: "noSpend" } });
  const zero = review({ nextSpendDay: "", agreed: null, collection: unknown, otherFunds: unknown, outstandingDueDay: "" },
    { payment: "unknown", upfront: assumption(0) });
  assert.equal(zero.state, "noUpfrontCost");
  assert.equal(zero.requiredPaise, 0);
  assert.equal(zero.settlement, null);
  noTotals(zero);
  checkMissing("confirmSameBatchUpfront", { sameBatchUpfrontConfirmed: false }, { upfront: assumption(0) });
  for (const bad of [-1, NaN, 0.1, Infinity, 50_099_999_500, Number.MAX_SAFE_INTEGER + 1]) {
    checkInvalid("upfrontBasis", {}, { upfront: assumption(bad) });
  }
});

test("a new spending day needs fresh funds and received availability, with strict civil validation", () => {
  checkMissing("enterNextSpendDay", { nextSpendDay: "" });
  checkMissing("confirmOtherFundsForDay", { nextSpendDay: "2028-11-22" });
  checkMissing("confirmReceivedAvailabilityForDay", { nextSpendDay: "2028-11-22", otherFunds: other("100", "2028-11-22") });
  for (const bad of ["1900-02-29", "2027-04-31", "2028-2-29", "2028-02-29Z", "2028-02-29\n"]) {
    checkInvalid("nextSpendDay", { nextSpendDay: bad });
    checkInvalid("outstandingDueDay", { outstandingDueDay: bad });
  }
  const leap = "2028-02-29";
  assert.equal(review({ nextSpendDay: leap, otherFunds: other("100", leap),
    collection: received("200", "availableByDay", leap), outstandingDueDay: "" }).shortfallPaise, 25_000);
});

test("another cash balance is not used unless explicitly net of this receipt and existing commitments", () => {
  checkMissing("confirmOtherFundsForDay", { otherFunds: { ...other(), basis: "includesThisPayment" } });
  checkMissing("confirmOtherFundsForDay", { otherFunds: { ...other(), basis: undefined } });
  checkMissing("confirmOtherFundsForDay", { otherFunds: unknown });
  checkMissing("confirmOtherFundsForDay", { otherFunds: other("") });
  const labelledWrongContext = { ...assumption(), businessCash: 310_000, shortfall: 0 };
  assert.equal(review({ otherFunds: other("100") }, { upfront: labelledWrongContext }).shortfallPaise, 25_000);
});

test("exact local numerals, one-paise boundaries and maximums without a float or inferred minimum", () => {
  const result = review({ agreed: amount("११०", "hi"), collection: received("౧౧౦", "availableByDay", nextDay, "te"),
    otherFunds: other("90.00"), outstandingDueDay: "" }, { payment: "digital", upfront: assumption(20_001) });
  assert.equal(result.shortfallPaise, 1);
  assert.equal(result.advice, "waitOrReduceBeforeSpending");
  const maximum = review({ agreed: amount("999999.99"), collection: received("999999.99"), otherFunds: other("999999.99"),
    outstandingDueDay: "" }, { payment: "cash", upfront: assumption(50_099_999_499) });
  assert.equal(maximum.confirmedSpendablePaise, 199_999_998);
  assert.equal(maximum.shortfallPaise, 49_899_999_501);
  for (const bad of ["-1", "+1", "1e3", "1,000", ".2", "0.123", "1000000", "123.१", "Synthetic Address Marker"]) {
    checkInvalid("agreed", { agreed: amount(bad, "hi") });
    checkInvalid("collection", { collection: received(bad, "availableByDay", nextDay, "hi") });
    checkInvalid("otherFunds", { otherFunds: other(bad, nextDay, "hi") });
  }
});

test("old case, outcome, or timing draft cannot revive any displayed amounts or advice", () => {
  for (const active of [
    { ...revision, caseRevision: 8 },
    { ...revision, outcomeRevision: 4 },
    { ...revision, timingRevision: 12 },
    { ...revision, timingRevision: NaN },
    { ...revision, caseRevision: 0 },
  ]) assert.deepEqual(review({}, {}, active), { state: "stale" });
  assert.deepEqual(review({ review: { ...revision, timingRevision: 10 } }), { state: "stale" });
  assert.deepEqual(review({}, { outcomeRevision: 2 }), { state: "stale" });
  assert.deepEqual(review({}, { caseRevision: 6 }), { state: "stale" });
  assert.deepEqual(review({}, { upfront: assumption(55_000, 6) }), { state: "stale" });
  assert.deepEqual(review({ outstandingDueDay: "not a day" }, { upfront: assumption(55_000, 6) }), { state: "stale" });
  const revised = { ...revision, outcomeRevision: 4, timingRevision: 1 };
  const fresh = review({ review: revised }, { outcomeRevision: 4 }, revised);
  assert.equal(fresh.state, "reviewed");
  assert.deepEqual(fresh.review, revised);
});
