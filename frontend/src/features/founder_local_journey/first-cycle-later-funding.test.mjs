import test from "node:test";
import assert from "node:assert/strict";
import { checkReviewedPurchase, confirmPurchase } from "./reviewed-cost-line.ts";
import { firstCycleComparisonMetrics, firstCycleMatches, firstCycleScenarioCost, manualRow,
  replaceNamedCycleCost, replaceNamedFounderQuote, reviewFirstCycle, reviewFirstCycleDecision } from "./first-cycle-estimate.ts";

import { reviewFounderWrittenQuote } from "./founder-written-quote.ts";

const basis = {
  reviewIdentity: {}, intent: "critique", caseRevision: 13, displayRevision: 2,
  asOf: "2031-05-04", plannedQuantity: 2, capacity: 3, resourceHold: false,
  cash: { reportedPaise: 99999, assumedTotalPaise: 99999, noSpend: false },
};
const purchase = { item: "Fictional cloth", spec: "Grade H", unit: "carton", quantity: "2", delivery: "Example supply area" };
const na = { kind: "notApplicable" };
const fee = { kind: "laterCommitment", role: "paidHelp", label: "Finishing help", amount: "35", confirmed: true };
const paid = (unitPrice = "50") => ({ unitPrice, paidUnits: "2" });
const draft = (cap = "100", availableCash = "80") => ({
  rows: { namedPurchase: na, otherInputs: na, paidWork: fee, buyerSide: na,
    otherUpfront: { kind: "wholeCycle", amount: "80", charge: { role: "utilities" } } },
  cap, availableCash, complete: true,
});
const replace = (d, field, row) => ({ ...d, rows: { ...d.rows, [field]: row } });
const dates = { firstDay: "2031-05-04", laterDay: "2031-05-06", reserved: true };
const checked = (d, schedule = dates, sales, scoped = basis, locale = "en") =>
  reviewFirstCycleDecision(scoped, 8, d, purchase, locale, null, undefined, null, sales, schedule);

test("one explicitly held pool funds both dates once; projected sales are never money available", () => {
  const low = checked(draft("130", "80"), dates, paid("900"));
  assert.deepEqual(low.result.laterFunding, {
    state: "reviewed", firstDay: dates.firstDay, laterDay: dates.laterDay, firstGapPaise: 0, byLaterGapPaise: 3500,
  });
  assert.equal(low.result.cashGapPaise, 0); // Existing axis is only the upfront payment.
  assert.equal(low.authority.grade, "laterCashNeeded");
  const zero = checked(draft("130", "0"));
  assert.equal(zero.result.laterFunding.firstGapPaise, 8000);
  assert.equal(zero.result.laterFunding.byLaterGapPaise, 11500);
  assert.equal(zero.authority.grade, "overCash");
  const fit = checked(draft("115", "115"), dates, paid("60"));
  assert.deepEqual([fit.result.allCommittedPaise, fit.result.laterFunding.byLaterGapPaise], [11500, 0]);
  assert.equal(fit.authority.grade, "fitsThisCycle");
  assert.equal(firstCycleScenarioCost(fit.authority), null);
  assert.equal(firstCycleComparisonMetrics(fit.authority), null);
  assert.equal(firstCycleMatches(fit.authority, basis, 8, true), true);
  assert.equal(firstCycleMatches(fit.authority, { ...basis, reviewIdentity: {} }, 8, true), false);
  assert.equal(firstCycleMatches(fit.authority, basis, 9, true), false);
});

test("funding cannot rescue a cap, work capacity, resource, or recovery failure", () => {
  for (const [outcome, grade] of [
    [checked(draft("100", "115")), "overCap"],
    [checked(draft("", "115")), "needLimits"],
    [checked(draft("130", "115"), dates, paid("50")), "fullCannotCover"],
    [checked(draft("130", "115"), dates, { unitPrice: "60", paidUnits: "1" }), "paidUnitsShort"],
    [checked(draft("130", "115"), dates, { unitPrice: "60", paidUnits: "" }), "salesUnknown"],
    [checked(draft("130", "115"), dates, paid("60"), { ...basis, resourceHold: true }), "checkResource"],
    [checked(draft("130", "115"), dates, paid("60"), { ...basis, capacity: 1 }), "reduceForTime"],
    [checked(draft("130", "115"), dates, paid("60"), { ...basis, capacity: null }), "checkTime"],
  ]) {
    assert.equal(outcome.result.laterFunding.byLaterGapPaise, 0);
    assert.equal(outcome.authority.grade, grade);
  }
});

test("missing inputs stay unknown, dates are calendar-valid and ordered, and no other pool is accepted", () => {
  for (const [patch, state, reason] of [
    [{ firstDay: "" }, "needsCheck", "firstDay"],
    [{ laterDay: "" }, "needsCheck", "laterDay"],
    [{ reserved: false }, "needsCheck", "reserved"],
    [{ reserved: "yes" }, "invalid", "invalidDates"],
    [{ firstDay: "2031-05-03" }, "invalid", "invalidDates"],
    [{ laterDay: dates.firstDay }, "invalid", "invalidDates"],
    [{ laterDay: "2031-02-29" }, "invalid", "invalidDates"],
    [{ laterDay: "2031-05-06T10:00" }, "invalid", "invalidDates"],
    [{ otherAvailable: "35" }, "invalid", "invalidDates"],
    [{ buyerReceipts: "35" }, "invalid", "invalidDates"],
  ]) {
    const outcome = checked(draft("130", "115"), { ...dates, ...patch });
    assert.deepEqual(outcome.result.laterFunding, { state, reason });
    assert.equal(outcome.authority.grade, "laterCashNeeded");
  }
  assert.deepEqual(checked(draft("130", "")).result.laterFunding, { state: "needsCheck", reason: "heldCash" });
  const noUpfront = replace(draft("130", "115"), "otherUpfront", na);
  assert.deepEqual(checked(noUpfront).result.laterFunding, { state: "invalid", reason: "invalidAmounts" });
  assert.equal(checked(noUpfront).authority.grade, "laterCashNeeded");
  assert.equal(checked(replace(draft(), "paidWork", { ...fee, amount: "0" })).result.issue, "laterAmount");
  assert.equal(checked(replace(draft(), "paidWork", { kind: "deferred" })).result.issue, "deferredRow");
  const leap = checked(draft("130", "115"), { firstDay: "2032-02-28", laterDay: "2032-02-29", reserved: true },
    undefined, { ...basis, asOf: "2032-02-28" });
  assert.equal(leap.authority.grade, "fitsThisCycle");
});

test("exact native paise preserve the two-day boundary, and ordinary no-fee review keeps prior scope", () => {
  for (const [locale, zero] of [["te", 0x0c66], ["hi", 0x0966]]) {
    const num = text => text.replace(/[0-9]/g, n => String.fromCharCode(zero + Number(n)));
    let d = draft(num("116"), num("115"));
    d = replace(d, "paidWork", { ...fee, amount: num("35.01") });
    d = replace(d, "otherUpfront", { kind: "wholeCycle", amount: num("80"), charge: { role: "utilities" } });
    assert.equal(checked(d, dates, undefined, basis, locale).result.laterFunding.byLaterGapPaise, 1);
    assert.equal(checked({ ...d, availableCash: num("115.01") }, dates, undefined, basis, locale).authority.grade, "fitsThisCycle");
  }
  const simple = checked(replace(draft("80","80"), "paidWork", na));
  assert.equal(simple.result.laterFunding, null);
  assert.deepEqual(firstCycleScenarioCost(simple.authority), { upfrontPaise: 8000, asOf: basis.asOf });
});

test("selected quote must cover D1 without carrying its line into a new batch or accepting a retired source", () => {
  const request = confirmPurchase(basis,purchase,"en");
  const number = text => ({text,locale:"en"});
  const reader = req => ({state:"reviewed",permission:"approvedForReuse",role:"purchaseDelivery",request:req,
    sourceRef:"synthetic-source",releaseRef:"synthetic-release",recordRevision:1,asOf:basis.asOf,
    reviewedOn:"2031-05-03",reviewBy:"2031-05-05",quoteScope:req.scope,
    terms:{issued:"2031-05-01",validThrough:"2031-05-09",price:number("80"),basis:"wholeLot",
      tax:{mode:"included",amount:number("")},freight:{mode:"included",amount:number("")}}});
  const accepted = { request, line: checkReviewedPurchase(request, reader) };
  const quoted = replaceNamedCycleCost(basis, accepted, reader);
  assert.ok(quoted);
  const d = replace(replace(draft("115","115"), "namedPurchase", quoted), "otherUpfront", na);
  const fromQuote = schedule => reviewFirstCycleDecision(basis, 8, d, purchase, "en", accepted, reader, null, undefined, schedule);
  assert.equal(fromQuote({ ...dates, firstDay: "2031-05-05" }).authority.grade, "fitsThisCycle");
  assert.deepEqual(fromQuote({ ...dates, firstDay: "2031-05-06", laterDay: "2031-05-07" }).result.laterFunding,
    { state: "invalid", reason: "quoteDate" });
  assert.equal(reviewFirstCycle(basis, d, purchase, "en", accepted, () => null, null, dates).issue, "quoteChanged");
  const founder = reviewFounderWrittenQuote(basis, request, { issued: "2031-05-01", validThrough: "2031-05-05",
    basis: "wholeLot", price: "80", tax: "included", taxAmount: "", freight: "included", freightAmount: "",
    exactMatch: true, whollyDue: true }, "en");
  assert.equal(founder.status, "ready");
  const founderRow = replaceNamedFounderQuote(basis, founder.preview);
  const founderDraft = replace(d, "namedPurchase", founderRow);
  const fromFounder = schedule => reviewFirstCycleDecision(basis, 8, founderDraft, purchase, "en",
    null, undefined, founder.preview, undefined, schedule);
  assert.equal(fromFounder({ ...dates, firstDay: "2031-05-05" }).authority.grade, "fitsThisCycle");
  assert.deepEqual(fromFounder({ ...dates, firstDay: "2031-05-06", laterDay: "2031-05-07" }).result.laterFunding,
    { state: "invalid", reason: "quoteDate" });
});
