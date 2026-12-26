import test from "node:test";
import assert from "node:assert/strict";
import { checkReviewedPurchase, confirmPurchase } from "./reviewed-cost-line.ts";
import { emptyCycle, manualRow, replaceNamedCycleCost, reviewFirstCycle, safeCycleAmount } from "./first-cycle-estimate.ts";

const basis = { intent: "critique", caseRevision: 13, displayRevision: 1, asOf: "2031-05-04",
  plannedQuantity: 2, capacity: 3, resourceHold: false,
  cash: { reportedPaise: 21600, assumedTotalPaise: 21550, noSpend: false } };
const purchase = { item: "Fictional materials", spec: "Grade H", unit: "carton", quantity: "3", delivery: "Fictional receiving area" };
const num = text => ({ text, locale: "en" });
const source = request => ({
  state: "reviewed", permission: "approvedForReuse", role: "purchaseDelivery", request,
  sourceRef: "fixture-source", releaseRef: "fixture-release", recordRevision: 2,
  reviewedOn: "2031-05-02", reviewBy: "2031-05-15", asOf: "2031-05-04",
  quoteScope: request.scope,
  terms: { issued: "2031-05-01", validThrough: "2031-05-08", price: num("80"), basis: "perUnit",
    tax: { mode: "additional", amount: num("12") }, freight: { mode: "additional", amount: num("8") } },
});
function good(locale = "en") {
  const m = value => locale === "te" ? value.replace(/[0-9]/g, n => String.fromCharCode(0x0c66 + Number(n)))
    : locale === "hi" ? value.replace(/[0-9]/g, n => String.fromCharCode(0x0966 + Number(n))) : value;
  return {
    rows: {
      namedPurchase: { kind: "wholeCycle", amount: m("200") },
      otherInputs: { kind: "perOutput", amount: m("12.25") },
      paidWork: { kind: "wholeCycle", amount: m("25") },
      buyerSide: { kind: "wholeCycle", amount: m("10") },
      otherUpfront: { kind: "notApplicable" },
    },
    cap: m("300"), availableCash: m("300"), complete: true,
  };
}
const set = (d, field, row) => ({ ...d, rows: { ...d.rows, [field]: row } });
const outcome = (draft, p = purchase, b = basis) => reviewFirstCycle(b, draft, p, "en", null);
function authorized() {
  const request = confirmPurchase(basis, purchase, "en");
  const line = checkReviewedPurchase(request, source);
  return { request, line };
}

test("exact first-cycle totals remain founder estimates until costs are explicitly covered, independently of legacy cash", () => {
  for (const locale of ["en", "te", "hi"]) {
    const d = good(locale);
    const result = reviewFirstCycle(basis, d, purchase, locale, null);
    assert.equal(result.status, "complete");
    assert.equal(result.totalPaise, 25950);
    assert.equal(result.lines[1].paise, 2450);
    assert.equal(result.lines[4].paise, null);
    assert.equal(result.lines[4].source, "notApplicable");
    assert.equal(result.cap, "within");
    assert.equal(result.cash, "within");
    assert.equal(result.next, "fitsThisCycle");
    assert.equal(reviewFirstCycle(basis, { ...d, complete: false }, purchase, locale, null).issue, "coverage");
  }
  assert.equal(basis.cash.assumedTotalPaise, 21550);
  assert.equal(basis.cash.reportedPaise, 21600);
});

test("missing, deferred, absent row, mixed basis, named per-output, and invalid limits never expose a total", () => {
  const d = good();
  for (const [candidate, expected] of [
    [emptyCycle(), "unknownRow"],
    [set(d, "paidWork", { kind: "deferred" }), "deferredRow"],
    [set(d, "paidWork", { kind: "wholeCycle", amount: "" }), "invalidRow"],
    [set(d, "paidWork", { kind: "wholeCycle", amount: "20", perUnit: "9" }), "wrongBasis"],
    [set(d, "namedPurchase", { kind: "perOutput", amount: "3" }), "wrongBasis"],
    [{ ...d, rows: { ...d.rows, supplierFreight: { kind: "wholeCycle", amount: "8" } } }, "invalidRow"],
    [{ ...d, rows: { ...d.rows, paidWork: undefined } }, "invalidRow"],
    [{ ...d, cap: "-1" }, "invalidCap"],
    [{ ...d, availableCash: "10.." }, "invalidCash"],
  ]) {
    const result = outcome(candidate);
    assert.equal(result.status, "incomplete");
    assert.equal(result.issue, expected);
    assert.equal(Object.hasOwn(result, "totalPaise"), false);
  }
  assert.equal(outcome(d, { ...purchase, delivery: "" }).issue, "purchaseScope");
  assert.equal(outcome(d, purchase, { ...basis, asOf: null }).issue, "scope");
  assert.equal(outcome(d, purchase, { ...basis, plannedQuantity: null }).issue, "scope");
  assert.equal(safeCycleAmount("5,50"), false);
  assert.deepEqual(manualRow("namedPurchase", "perOutput"), { kind: "unknown" });
});

test("zero differs from unknown independently for cap and cash; exact total equality fits only the scoped cycle", () => {
  assert.equal(outcome({ ...good(), cap: "", availableCash: "" }).next, "needLimits");
  const zeroCap = outcome({ ...good(), cap: "0", availableCash: "" });
  assert.deepEqual([zeroCap.cap, zeroCap.cash, zeroCap.capPaise, zeroCap.availableCashPaise, zeroCap.next],
    ["above", "unknown", 0, null, "overCap"]);
  const zeroCash = outcome({ ...good(), cap: "", availableCash: "0" });
  assert.deepEqual([zeroCash.cap, zeroCash.cash, zeroCash.capPaise, zeroCash.availableCashPaise, zeroCash.next],
    ["unknown", "above", null, 0, "overCash"]);
  assert.equal(outcome({ ...good(), cap: "259.50", availableCash: "259.50" }).next, "fitsThisCycle");
  assert.equal(outcome({ ...good(), cap: "259.50", availableCash: "259.50" }, purchase, { ...basis, capacity: null }).next, "checkTime");
  assert.equal(outcome(good(), purchase, { ...basis, capacity: 1 }).next, "reduceForTime");
  const free = { ...emptyCycle(), complete: true, cap: "0", availableCash: "0",
    rows: Object.fromEntries(Object.keys(emptyCycle().rows).map(k => [k, { kind: "notApplicable" }])) };
  assert.equal(outcome(free).totalPaise, 0);
  assert.equal(outcome(free).lines[0].paise, null);
  free.rows.paidWork = { kind: "wholeCycle", amount: "0" };
  assert.equal(outcome(free).lines[2].paise, 0);
});

test("an explicitly accepted comparable quote replaces only its named lot and is reread at review", () => {
  const accepted = authorized();
  assert.equal(accepted.line.landedPaise, 26000);
  assert.equal(outcome(good()).totalPaise, 25950);
  const replace = replaceNamedCycleCost(basis, accepted, source);
  assert.ok(replace);
  let withQuote = set(good(), "namedPurchase", replace);
  withQuote = set(withQuote, "otherInputs", { ...withQuote.rows.otherInputs,
    charge: { role: "additionalGoods", item: "Paper sleeves", spec: "Type F" } });
  withQuote = set(withQuote, "paidWork", { ...withQuote.rows.paidWork, charge: { role: "paidHelp" } });
  withQuote = set(withQuote, "buyerSide", { ...withQuote.rows.buyerSide, charge: { role: "buyerDelivery" } });
  const result = reviewFirstCycle(basis, withQuote, purchase, "en", accepted, source);
  assert.equal(result.totalPaise, 31950);
  assert.equal(result.lines[0].source, "oneReviewedQuote");
  assert.deepEqual(result.lines.slice(1).map(line => line.paise), [2450, 2500, 1000, null]);
  assert.equal(result.next, "overBoth");
  for (const wrong of [
    reviewFirstCycle(basis, set(withQuote, "buyerSide", replace), purchase, "en", accepted, source),
    reviewFirstCycle(basis, withQuote, { ...purchase, spec: "Different grade" }, "en", accepted, source),
    reviewFirstCycle({ ...basis, displayRevision: 2 }, withQuote, purchase, "en", accepted, source),
    reviewFirstCycle(basis, withQuote, purchase, "en", authorized(), source),
    reviewFirstCycle(basis, withQuote, purchase, "en", accepted, request => ({ ...source(request), state: "withdrawn" })),
  ]) assert.equal(wrong.status, "incomplete");
  assert.equal(replaceNamedCycleCost({ ...basis, displayRevision: 2 }, accepted, source), null);
  assert.equal(replaceNamedCycleCost(basis, accepted, req => ({ ...source(req), recordRevision: 3 })), null);
});


test("landed supplier freight cannot be added again as unclassified Other, while equal disjoint charges remain legal", () => {
  const freightSource = request => {
    const s = source(request);
    return { ...s, terms: { ...s.terms,
      tax: { mode: "additional", amount: num("20") }, freight: { mode: "additional", amount: num("20") } } };
  };
  const request = confirmPurchase(basis, purchase, "en");
  const accepted = { request, line: checkReviewedPurchase(request, freightSource) };
  const row = replaceNamedCycleCost(basis, accepted, freightSource);
  const d = {
    rows: { namedPurchase: row, otherInputs: { kind: "notApplicable" },
      paidWork: { kind: "wholeCycle", amount: "20", charge: { role: "paidHelp" } },
      buyerSide: { kind: "notApplicable" }, otherUpfront: { kind: "notApplicable" } },
    cap: "300", availableCash: "290", complete: true,
  };
  const review = (state, read = freightSource) => reviewFirstCycle(basis, state, purchase, "en", accepted, read);
  assert.equal(accepted.line.freightPaise, 2000);
  const correct = review(d);
  assert.equal(correct.totalPaise, 30000);
  assert.equal(correct.capOveragePaise, 0);
  assert.equal(correct.cashGapPaise, 1000);
  for (const [field, attempted] of [
    ["otherUpfront", { kind: "wholeCycle", amount: "20" }],
    ["otherUpfront", { kind: "wholeCycle", amount: "20", charge: { role: "supplierFreight" } }],
    ["otherUpfront", { kind: "wholeCycle", amount: "20", charge: { role: "buyerDelivery" } }],
    ["otherUpfront", { kind: "wholeCycle", amount: "20", charge: { role: "utilities", alternate: "supplierFreight" } }],
    ["buyerSide", { kind: "wholeCycle", amount: "20", charge: { role: "supplierTax" } }],
    ["otherInputs", { kind: "wholeCycle", amount: "20", charge: { role: "additionalGoods" } }],
    ["otherInputs", { kind: "wholeCycle", amount: "40", charge: { role: "additionalGoods",
      item: "  FICTIonal MATERIALS ", spec: "Different grade" } }],
  ]) {
    const blocked = review(set(d, field, attempted));
    assert.deepEqual(blocked, { status: "incomplete", issue: "chargeScope", row: field });
  }
  const utilities = review(set(d, "otherUpfront", { kind: "wholeCycle", amount: "20", charge: { role: "utilities" } }));
  assert.equal(utilities.totalPaise, 32000);
  assert.equal(utilities.capOveragePaise, 2000);
  assert.equal(utilities.cashGapPaise, 3000);
  assert.equal(utilities.next, "overBoth");
  const withoutLimits = review({ ...d, cap: "", availableCash: "" });
  assert.equal(withoutLimits.capOveragePaise, null);
  assert.equal(withoutLimits.cashGapPaise, null);
});
