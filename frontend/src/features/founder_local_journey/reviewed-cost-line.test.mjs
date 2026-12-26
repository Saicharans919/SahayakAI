import test from "node:test";
import assert from "node:assert/strict";
import { checkPurchaseText, checkReviewedPurchase, confirmPurchase, recommendTrialCost, sameCheckedLine } from "./reviewed-cost-line.ts";

const basis = { intent: "operate", caseRevision: 8, displayRevision: 0, asOf: "2031-05-04", plannedQuantity: 2, capacity: 3,
  resourceHold: false, cash: { reportedPaise: 21600, assumedTotalPaise: 21550, noSpend: false } };
const input = { item: "Fictional packing", spec: "Grade C", unit: "carton", quantity: "३", delivery: "Synthetic receiving area" };
const draft = text => ({ text, locale: "en" });
const req = () => confirmPurchase(basis, input, "hi");
const source = request => ({
  state: "reviewed", permission: "approvedForReuse", request, role: "purchaseDelivery", sourceRef: "fictional-doc",
  releaseRef: "fictional-release", recordRevision: 4, reviewedOn: "2031-05-03", reviewBy: "2031-05-14", asOf: "2031-05-04",
  quoteScope: { ...request.scope, quantity: draft("3") },
  terms: { issued: "2031-05-01", validThrough: "2031-05-10", basis: "perUnit", price: draft("80"),
    tax: { mode: "additional", amount: draft("12") }, freight: { mode: "additional", amount: draft("8") } },
});

test("the exact localized purchase lot gives one landed line, no whole-batch price", () => {
  const request = req();
  assert.equal(request.scope.quantity.text, "३");
  const line = checkReviewedPurchase(request, source);
  assert.equal(line.status, "comparable");
  assert.deepEqual([line.goodsPaise, line.taxPaise, line.freightPaise, line.landedPaise], [24000, 1200, 800, 26000]);
  assert.equal(Object.hasOwn(line, "batchTotal"), false);
  assert.equal(recommendTrialCost(basis, null), "needQuote");
  assert.equal(recommendTrialCost(basis, line), "lineExceedsCash");
  const lower = checkReviewedPurchase(request, r => {
    const s = source(r);
    return { ...s, terms: { ...s.terms, basis: "wholeLot", price: draft("140") } };
  });
  assert.equal(lower.landedPaise, 16000);
  assert.equal(recommendTrialCost(basis, lower), "checkRemainingCosts");
  assert.equal(recommendTrialCost({ ...basis, capacity: 1 }, line), "smallerBatch");
  assert.equal(recommendTrialCost({ ...basis, resourceHold: true }, line), "checkResource");
  const unknown = { ...basis, cash: { assumedTotalPaise: null, reportedPaise: null, noSpend: false } };
  assert.equal(recommendTrialCost(unknown, lower), "needCash");
  assert.equal(recommendTrialCost({ ...unknown, cash: { ...unknown.cash, noSpend: true } }, line), "noSpend");
});

test("no source, no approved review, stale or conflicting release and forged request all abstain", () => {
  const request = req();
  assert.equal(checkReviewedPurchase(request).reason, "noSource");
  assert.equal(checkReviewedPurchase({ ...request }, () => assert.fail("forged request shouldn't reach reader")).reason, "scope");
  for (const drift of [
    { state: "conflict" }, { state: "withdrawn" }, { permission: "pending" }, { request: req() }, { role: "sell" },
    { asOf: "2031-05-05" }, { reviewBy: "2031-05-01" }, { reviewedOn: "2031-05-05" }, { sourceRef: "" },
    { releaseRef: "https://outside.invalid" }, { recordRevision: 0 }, { unforeseen: true },
  ]) {
    const failed = checkReviewedPurchase(request, r => ({ ...source(r), ...drift }));
    assert.equal(failed.status, "unknown", JSON.stringify(drift));
    assert.equal(Object.hasOwn(failed, "landedPaise"), false);
  }
  let accessed = false;
  assert.equal(checkReviewedPurchase(request, r => Object.defineProperty(source(r), "terms", { get: () => { accessed = true; } })).status, "unknown");
  assert.equal(accessed, false);
});

test("wrong item/spec/unit/lot/delivery, invalid or expired date, and incomplete terms never add a partial price", () => {
  const request = req();
  const variants = [
    ...Object.entries({ item: "Other item", spec: "Grade Z", unit: "bag", quantity: draft("2"), delivery: "Wrong role: selling area" })
      .map(([field, value]) => r => ({ ...source(r), quoteScope: { ...source(r).quoteScope, [field]: value } })),
    ...[
      { issued: "2031-05-05" }, { validThrough: "2031-05-02" }, { price: draft("") },
      { tax: { mode: "unknown", amount: draft("") } }, { freight: { mode: "additional", amount: draft("") } },
      { tax: { mode: "included", amount: draft("50") } },
    ].map(changes => r => ({ ...source(r), terms: { ...source(r).terms, ...changes } })),
  ];
  for (const variant of variants) assert.deepEqual(checkReviewedPurchase(request, variant), { status: "unknown", reason: "notComparable" });
});

test("safe literal request, exact re-review, and no estimate from insufficient cost fields", () => {
  const request = req();
  assert.equal(checkPurchaseText("delivery", "Address: Fictional home marker"), null);
  assert.equal(checkPurchaseText("item", "https://example.invalid"), null);
  assert.equal(checkPurchaseText("quantity", "३౦"), "३౦");
  assert.equal(confirmPurchase(basis, { ...input, quantity: "३౦" }, "hi").reason, "scope");
  assert.equal(confirmPurchase(basis, { ...input, delivery: "" }, "hi").reason, "scope");
  assert.equal(confirmPurchase({ ...basis, asOf: null }, input, "hi").reason, "noDate");
  const before = checkReviewedPurchase(request, source);
  const changed = checkReviewedPurchase(request, r => ({ ...source(r), recordRevision: 5 }));
  assert.equal(sameCheckedLine(before, changed), false);
  const differentBasis = checkReviewedPurchase(request, r => {
    const s = source(r);
    return { ...s, terms: { ...s.terms, basis: "wholeLot", price: draft("240") } };
  });
  assert.equal(differentBasis.landedPaise, before.landedPaise);
  assert.equal(sameCheckedLine(before, differentBasis), false);
  assert.equal(sameCheckedLine(before, checkReviewedPurchase(request, source)), true);
});
