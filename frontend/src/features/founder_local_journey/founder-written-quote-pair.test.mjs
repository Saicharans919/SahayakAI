import test from "node:test";
import assert from "node:assert/strict";
import { confirmPurchase } from "./reviewed-cost-line.ts";
import { chooseFounderWrittenQuote, compareFounderWrittenQuotes, reviewFounderWrittenQuote } from "./founder-written-quote.ts";

const basis = { intent: "operate", caseRevision: 14, displayRevision: 5, asOf: "2031-05-04", reviewIdentity: {},
  plannedQuantity: 2, capacity: 3, resourceHold: false, cash: { noSpend: false, assumedTotalPaise: null, reportedPaise: null } };
const purchase = { item: "Sample cord", spec: "Grade C", unit: "carton", quantity: "3", delivery: "Synthetic destination" };
const terms = { exactMatch: true, whollyDue: true, issued: "2031-05-03", validThrough: "2031-05-04", basis: "perUnit",
  price: "80", tax: "additional", taxAmount: "12", freight: "additional", freightAmount: "8" };
const request = confirmPurchase(basis, purchase, "en");
const quoteA = { ...terms, price: "83.40", taxAmount: "13" };
const quoteB = { ...terms, basis: "wholeLot", price: "260", tax: "included", taxAmount: "", freightAmount: "7.50" };
const review = (terms, scope = request, current = basis) => reviewFounderWrittenQuote(current, scope, terms, "en");

test("two current matching unverified written totals compare exactly; selection is explicit and returns only the requested original", () => {
  const a = review(quoteA).preview, b = review(quoteB).preview;
  const pair = compareFounderWrittenQuotes(basis, a, b);
  assert.deepEqual(pair, { aTotalPaise: 27120, bTotalPaise: 26750, differencePaise: 370, equal: false });
  assert.equal(chooseFounderWrittenQuote(basis, pair, "a"), a);
  assert.equal(chooseFounderWrittenQuote(basis, pair, "b"), b);
  assert.equal(chooseFounderWrittenQuote(basis, pair, "automatic"), null);
  assert.equal(chooseFounderWrittenQuote(basis, { ...pair }, "b"), null);
  assert.equal(compareFounderWrittenQuotes(basis, a, a), null);
  assert.equal(a.line.provenance, "founderEnteredQuote");
  assert.equal(b.line.provenance, "founderEnteredQuote");
});

test("different purchase role, literal item/spec/unit/quantity/delivery or review versions cannot complete the pair", () => {
  const a = review(quoteA).preview;
  for (const key of ["item","spec","unit","quantity","delivery"]) {
    const next = { ...purchase, [key]: key === "quantity" ? "4" : purchase[key] + " changed" };
    const b = review(quoteB, confirmPurchase(basis,next,"en")).preview;
    assert.ok(b);
    assert.equal(compareFounderWrittenQuotes(basis,a,b),null,key);
  }
  const changed = { ...basis, asOf: "2031-05-05" };
  const checked = review({ ...quoteB, validThrough: "2031-05-06" }, confirmPurchase(changed,purchase,"en"), changed).preview;
  const b = review(quoteB).preview;
  const compared = compareFounderWrittenQuotes(basis,a,b);
  for (const scoped of [changed, { ...basis, reviewIdentity: {} }, { ...basis, caseRevision: 15 },
    { ...basis, displayRevision: 6 }, { ...basis, intent: "critique" }]) {
    assert.equal(compareFounderWrittenQuotes(scoped,a,b),null);
    assert.equal(chooseFounderWrittenQuote(scoped,compared,"b"),null);
  }
  assert.equal(compareFounderWrittenQuotes(basis,a,checked),null);
  assert.equal(compareFounderWrittenQuotes(basis,a,{ ...b, request: { ...b.request, role: "deliver" } }),null);
  assert.equal(compareFounderWrittenQuotes(basis,{ ...a },b),null);
});

test("tie has no winner; incomplete date, taxes, fees, attestation or payment scope never yield a second handle", () => {
  const a = review(quoteA).preview, equalToA = review(quoteA).preview;
  const tie = compareFounderWrittenQuotes(basis,a,equalToA);
  assert.deepEqual(tie,{aTotalPaise:27120,bTotalPaise:27120,differencePaise:0,equal:true});
  assert.equal(chooseFounderWrittenQuote(basis,tie,"a"),a);
  assert.equal(chooseFounderWrittenQuote(basis,tie,"b"),equalToA);
  for (const patch of [{ issued:"2031-05-05" },{ validThrough:"2031-05-03" },{ freight:"unknown" },
    { freightAmount:"" },{ tax:"unknown" },{ exactMatch:false },{ whollyDue:false }]) {
    const fail=review({...quoteB,...patch});
    assert.equal(fail.status,"check");
    assert.equal(compareFounderWrittenQuotes(basis,a,fail),null);
  }
});
