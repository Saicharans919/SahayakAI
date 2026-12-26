import test from "node:test";
import assert from "node:assert/strict";
import { reviewSmallerAlternative as review } from "./smaller-batch-alternative.ts";

const stamp = { caseRevision: 5, outcomeRevision: 3, timingRevision: 12, alternativeRevision: 8 };
const previous = { state: "reviewed", review: { caseRevision: 5, outcomeRevision: 3, timingRevision: 12 },
  requiredPaise: 21550, confirmedSpendablePaise: 15000, shortfallPaise: 6550, nextSpendDay: "2028-07-20",
  otherSpendablePaise: 5000, countedReceivedPaise: 10000,
  settlement: { outstandingPaise: 20000, outstandingDueDay: "2028-07-19", agreedPaise: 30000, receivedPaise: 10000 } };
const amount = (text, locale = "en") => ({ text, locale });
const draft = { quantity: amount("1"), availableMinutes: amount("48"), minutesPerUnit: amount("20"),
  lotUpfront: amount("139.75"), confirmLotUpfront: true, confirmSameDaySpendable: true };
const run = (patch = {}, basis = {}, submitted = stamp) => review({ current: stamp, originalQuantity: 2, timing: previous, ...basis }, submitted, { ...draft, ...patch });

test("uses only the explicitly typed full lot cost, not a proportion of the original, and rechecks productive capacity", () => {
  const result = run();
  assert.deepEqual(result, { state: "reviewed", stamp, quantity: 1, capacity: 2, lotUpfrontPaise: 13975,
    confirmedSpendablePaise: 15000, shortfallPaise: 0, spendingDay: "2028-07-20", binding: "neither" });
  assert.notEqual(result.lotUpfrontPaise, previous.requiredPaise / 2);
  assert.notEqual(result.stamp, stamp);
});

test("a cash gap remains even if amounts owed arrive earlier on paper; one paise is not rounded away", () => {
  for (const outstandingDueDay of ["2028-07-19", "2028-07-20", "2028-07-21", null]) {
    const r = run({ lotUpfront: amount("150.01") }, { timing: { ...previous, settlement: { ...previous.settlement, outstandingDueDay } } });
    assert.equal(r.state, "reviewed");
    assert.equal(r.binding, "cash");
    assert.equal(r.shortfallPaise, 1);
    assert.equal(r.confirmedSpendablePaise, 15000);
    assert.equal(Object.hasOwn(r, "settlement"), false);
  }
});

test("whole smaller accepted quantity and actual available minutes may bind independently or together", () => {
  assert.equal(run({ availableMinutes: amount("0") }).binding, "time");
  assert.equal(run({ availableMinutes: amount("19"), lotUpfront: amount("151") }).binding, "both");
  assert.equal(run({ quantity: amount("2"), availableMinutes: amount("40") }, { originalQuantity: 3 }).binding, "neither");
  for (const value of ["0","2","3","1.5","-1","1e0"]) assert.deepEqual(run({ quantity: amount(value) }), { state: "invalid", field: "quantity" });
  for (const value of ["0","1.2","10081","1e2"]) assert.deepEqual(run({ minutesPerUnit: amount(value) }), { state: "invalid", field: "minutesPerUnit" });
});

test("unknown is not zero; explicit zero upfront doesn't need a numeric balance for this rehearsal", () => {
  for (const [field, value] of [
    ["quantity", null], ["availableMinutes", amount("")], ["minutesPerUnit", null], ["lotUpfront", null],
    ["confirmLotUpfront", false], ["confirmSameDaySpendable", false],
  ]) assert.deepEqual(run({ [field]: value }), { state: "needsCheck", field });
  const r = run({ lotUpfront: amount("०", "hi"), quantity: amount("౧", "te"), confirmSameDaySpendable: false });
  assert.equal(r.state, "reviewed");
  assert.equal(r.binding, "neither");
  assert.equal(r.lotUpfrontPaise, 0);
  assert.equal(r.confirmedSpendablePaise, null);
  assert.equal(r.shortfallPaise, null);
  assert.deepEqual(run({ lotUpfront: amount("0"), confirmLotUpfront: false }), { state: "needsCheck", field: "confirmLotUpfront" });
  for (const value of ["0.001","-1","00000.123","A private marker"]) assert.deepEqual(run({ lotUpfront: amount(value) }), { state: "invalid", field: "lotUpfront" });
});

test("no available cash does not make a positive smaller lot fit", () => {
  const timing = { ...previous, confirmedSpendablePaise: 0, shortfallPaise: previous.requiredPaise };
  const review = run({ lotUpfront: amount("0.01") }, { timing });
  assert.equal(review.binding, "cash");
  assert.equal(review.shortfallPaise, 1);
  assert.equal(review.confirmedSpendablePaise, 0);
});

test("requires active case, outcome, timing and draft revisions and an actual prior shortfall", () => {
  for (const field of ["caseRevision", "outcomeRevision", "timingRevision", "alternativeRevision"])
    assert.deepEqual(run({}, {}, { ...stamp, [field]: stamp[field] - 1 }), { state: "stale" });
  for (const field of ["caseRevision", "outcomeRevision", "timingRevision"]) {
    const timing = { ...previous, review: { ...previous.review, [field]: 0 } };
    assert.deepEqual(run({}, { timing }), { state: "stale" });
  }
  for (const timing of [null, { state: "needsCheck" }, { ...previous, nextSpendDay: "1900-02-29" },
    { ...previous, shortfallPaise: 0 }, { ...previous, requiredPaise: 21551 }, { ...previous, confirmedSpendablePaise: -1 }])
    assert.deepEqual(run({}, { timing }), { state: "notEligible" });
  assert.deepEqual(run({}, { originalQuantity: 1 }), { state: "notEligible" });
});
