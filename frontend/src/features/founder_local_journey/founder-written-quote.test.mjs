import test from "node:test";
import assert from "node:assert/strict";
import { confirmPurchase } from "./reviewed-cost-line.ts";
import { founderQuoteIsCurrent, reviewFounderWrittenQuote } from "./founder-written-quote.ts";
import { emptyCycle, firstCycleSourceIsCurrent, replaceNamedFounderQuote, reviewFirstCycle, reviewFirstCycleDecision } from "./first-cycle-estimate.ts";

const basis = { intent: "operate", caseRevision: 14, displayRevision: 5, asOf: "2031-05-04", reviewIdentity: {},
  plannedQuantity: 2, capacity: 3, resourceHold: false, cash: { noSpend: false, assumedTotalPaise: null, reportedPaise: null } };
const purchase = { item: "Sample cord", spec: "Grade C", unit: "carton", quantity: "3", delivery: "Synthetic destination" };
const terms = { exactMatch: true, whollyDue: true, issued: "2031-05-03", validThrough: "2031-05-04", basis: "perUnit",
  price: "80", tax: "additional", taxAmount: "12", freight: "additional", freightAmount: "8" };
const request = confirmPurchase(basis, purchase, "en");
const known = overrides => reviewFounderWrittenQuote(basis, request, { ...terms, ...overrides }, "en");

test("only current founder-authored written money, exact scope and pre-payment lot terms can land", () => {
  const good = known();
  assert.deepEqual(good.preview.line, { provenance: "founderEnteredQuote", issued: "2031-05-03", validThrough: "2031-05-04",
    goodsPaise: 24000, taxPaise: 1200, freightPaise: 800, landedPaise: 26000 });
  assert.equal(founderQuoteIsCurrent(basis, good.preview), true);
  assert.equal(founderQuoteIsCurrent({ ...basis, reviewIdentity: {} }, good.preview), false);
  assert.equal(founderQuoteIsCurrent({ ...basis, asOf: "2031-05-05" }, good.preview), false);
  assert.equal(founderQuoteIsCurrent({ ...basis, displayRevision: 6 }, good.preview), false);
  assert.equal(founderQuoteIsCurrent(basis, { ...good.preview }), false);
  assert.equal(reviewFounderWrittenQuote(basis, { ...request }, terms, "en").issue, "scope");
  assert.equal(known({ basis: "wholeLot" }).preview.line.goodsPaise, 8000);
  assert.equal(known({ price: "0", tax: "included", taxAmount: "", freight: "additional", freightAmount: "0" }).preview.line.landedPaise, 0);
  assert.equal(known({ price: "" }).issue, "price");
});

test("does not accept expiry after as-of, split/unknown payment, hidden included additions, source metadata or accessors", () => {
  for (const [input, issue] of [
    [{ exactMatch: false }, "exactMatch"], [{ whollyDue: false }, "whollyDue"], [{ issued: "2031-05-05" }, "date"],
    [{ validThrough: "2031-05-03" }, "date"], [{ validThrough: "2031-02-29" }, "date"], [{ validThrough: "" }, "date"],
    [{ tax: "included" }, "tax"], [{ freight: "unknown" }, "freight"], [{ freightAmount: "8%" }, "freight"],
    [{ freightAmount: "" }, "freight"], [{ price: "80/carton" }, "price"], [{ sourceRef: "invented-ref" }, "invalid"],
  ]) {
    const result = known(input);
    assert.deepEqual(result, { status: "check", issue });
  }
  const hostile = { ...terms, get freightAmount() { throw new Error("must not read"); } };
  assert.deepEqual(reviewFounderWrittenQuote(basis, request, hostile, "en"), { status: "check", issue: "invalid" });
});

test("one issued founder quote replaces the exact named row, not manual charges or independent evidence", () => {
  const preview = known().preview;
  const chosen = replaceNamedFounderQuote(basis, preview);
  assert.equal(replaceNamedFounderQuote({ ...basis, caseRevision: 15 }, preview), null);
  const rows = Object.fromEntries(Object.keys(emptyCycle().rows).map(k => [k, { kind: "notApplicable" }]));
  const draft = { rows: { ...rows, namedPurchase: chosen }, cap: "250", availableCash: "300", complete: true };
  const review = (d = draft, p = purchase, founder = preview) =>
    reviewFirstCycle(basis, d, p, "en", null, () => { assert.fail("independent reader invoked"); }, founder);
  const quoted = review();
  assert.equal(quoted.lines[0].source, "founderEnteredQuote");
  assert.equal(quoted.totalPaise, 26000);
  assert.equal(quoted.next, "overCap");
  for (const key of Object.keys(purchase)) {
    const changed = { ...purchase, [key]: key === "quantity" ? "4" : purchase[key] + " changed" };
    assert.equal(review(draft, changed).issue, "quoteChanged");
  }
  assert.equal(review(draft, purchase, known().preview).issue, "quoteChanged");
  assert.equal(review({ ...draft, rows: { ...draft.rows, buyerSide: chosen } }).issue, "wrongBasis");
  assert.equal(review({ ...draft, rows: { ...draft.rows, otherUpfront: { kind: "wholeCycle", amount: "8" } } }).issue, "chargeScope");
  const separate = { ...draft, cap: "300", rows: { ...draft.rows,
    otherUpfront: { kind: "wholeCycle", amount: "8", charge: { role: "utilities" } } } };
  assert.equal(review(separate).totalPaise, 26800);
  const { result, authority } = reviewFirstCycleDecision(basis, 9, separate, purchase, "en", null, undefined, preview);
  assert.equal(result.next, "fitsThisCycle");
  assert.equal(firstCycleSourceIsCurrent(authority, () => { assert.fail("independent reader invoked"); }), true);
});
