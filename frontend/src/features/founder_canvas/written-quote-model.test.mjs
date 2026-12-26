import assert from "node:assert/strict";
import test from "node:test";
import { matchQuoteScopes, reviewQuoteRequest, reviewWrittenQuote, reviewWrittenQuotePair } from "./written-quote-model.ts";

const n = (text, locale = "en") => ({ text, locale });
const request = { item: "Fictional liner", spec: "Green, 20 cm", unit: "pack", quantity: n("౩", "te"), delivery: "Paper Market" };
const offer = { ...request, quantity: n("३", "hi") };
const base = {
  asOf: "2026-06-20", issued: "2026-06-19", validThrough: "2026-06-20",
  basis: "perUnit", price: n("१००.०५", "hi"),
  tax: { mode: "included", amount: n("") },
  freight: { mode: "additional", amount: n("10.01") },
};
function check(offered, terms) { return reviewWrittenQuote(request, offered, terms); }

test("requires complete independent scope and only compares exact matching stated terms", () => {
  assert.deepEqual(matchQuoteScopes(request, offer), { state: "match", quantity: 3 });
  for (const [field, value] of [
    ["item", "Different liner"], ["spec", "Green, 25 cm"], ["unit", "box"],
    ["quantity", n("4")], ["delivery", "Ink Market"],
  ]) {
    assert.deepEqual(check({ ...offer, [field]: value }, base), {
      state: "check", section: "offer", field, reason: "mismatch",
    });
  }
  assert.equal(check({ ...offer, delivery: "" }, base).reason, "missing");
  assert.equal(check({ ...offer, quantity: n("३3", "hi") }, base).reason, "invalidQuantity");
  assert.equal(reviewQuoteRequest({ ...request, delivery: "12 Example Road" }).reason, "private");
  assert.equal(reviewQuoteRequest({ ...request, item: "sample@example.invalid" }).reason, "private");
});

test("rejects missing, expired, future and impossible dates, but valid-through is inclusive", () => {
  for (const [patch, reason] of [
    [{ asOf: "" }, "dateNeeded"], [{ asOf: "2026-02-29" }, "dateInvalid"],
    [{ asOf: "2026-06-21" }, "expired"], [{ asOf: "2026-06-18" }, "dateFuture"],
    [{ validThrough: "2026-06-18" }, "dateOrder"],
  ]) assert.equal(check(offer, { ...base, ...patch }).reason, reason);
  assert.equal(check(offer, base).state, "ready");
  assert.equal(check(offer, { ...base, asOf: "2024-02-29", issued: "2024-02-28", validThrough: "2024-02-29" }).state, "ready");
});

test("multiplies only the per-unit basis, adding only stated whole-lot charges", () => {
  assert.deepEqual(check(offer, base), {
    state: "ready", goodsPaise: 30015, taxAddedPaise: 0, freightAddedPaise: 1001, totalPaise: 31016,
  });
  const lot = { ...base, basis: "wholeLot", tax: { mode: "additional", amount: n("0") } };
  assert.equal(check(offer, lot).totalPaise, 11006);
  assert.equal(check(offer, { ...lot, basis: "" }).reason, "basisNeeded");
  assert.equal(check(offer, { ...lot, price: n("०0", "hi") }).reason, "amountInvalid");
  assert.equal(check(offer, { ...lot, tax: { mode: "unknown", amount: n("0") } }).reason, "chargeNeeded");
  assert.equal(check(offer, { ...lot, tax: { mode: "additional", amount: n("") } }).reason, "amountNeeded");
  assert.equal(check(offer, { ...lot, freight: { mode: "included", amount: n("1000") } }).totalPaise, 10005);
});

const { asOf, ...termsA } = base;
const practiceA = { scope: offer, terms: termsA };
const practiceB = {
  scope: { ...request, quantity: n("3") },
  terms: { ...termsA, issued: "2026-06-18", basis: "wholeLot", price: n("310.16"),
    tax: { mode: "additional", amount: n("౦", "te") }, freight: { mode: "included", amount: n("") } },
};
const pair = (a = practiceA, b = practiceB, commonDate = asOf, intended = request) =>
  reviewWrittenQuotePair(intended, commonDate, a, b);

test("two individually ready offers share one exact scope and check date; compare only whole totals and equality", () => {
  assert.deepEqual(pair(), { state: "ready", aTotalPaise: 31016, bTotalPaise: 31016, equal: true });
  const onePaise = { ...practiceB, terms: { ...practiceB.terms, price: n("३१०.१७", "hi") } };
  assert.deepEqual(pair(practiceA, onePaise), { state: "ready", aTotalPaise: 31016, bTotalPaise: 31017, equal: false });
  assert.deepEqual(pair(onePaise, practiceA), { state: "ready", aTotalPaise: 31017, bTotalPaise: 31016, equal: false });
  const zero = { ...practiceB, terms: { ...practiceB.terms, price: n("0") } };
  assert.deepEqual(pair(zero, zero), { state: "ready", aTotalPaise: 0, bTotalPaise: 0, equal: true });
  // A stray per-offer date cannot change the explicitly shared review day.
  assert.deepEqual(pair(practiceA, { ...practiceB, terms: { ...practiceB.terms, asOf: "2026-06-21" } }), pair());
});

test("a single unmatched item/spec/unit/quantity or delivery scope hides both totals", () => {
  for (const [field, value] of [
    ["item", "Another fictional liner"], ["spec", "Green, 21 cm"], ["unit", "box"],
    ["quantity", n("4")], ["delivery", "Different Fictional Market"],
  ]) {
    const wrong = { ...practiceB, scope: { ...practiceB.scope, [field]: value } };
    assert.deepEqual(pair(practiceA, wrong), { state: "check", side: "b",
      issue: { state: "check", section: "offer", field, reason: "mismatch" } });
    assert.deepEqual(pair(wrong, practiceA), { state: "check", side: "a",
      issue: { state: "check", section: "offer", field, reason: "mismatch" } });
  }
  const badScope = { ...request, delivery: "" };
  assert.deepEqual(pair(practiceA, practiceB, asOf, badScope), { state: "check", side: "common",
    issue: { state: "check", section: "request", field: "delivery", reason: "missing" } });
});

test("an expired, empty, invalid or unknown fee on either side yields no partial total", () => {
  for (const [patch, field, reason] of [
    [{ validThrough: "2026-06-19" }, "validThrough", "expired"],
    [{ validThrough: "" }, "validThrough", "dateNeeded"],
    [{ issued: "2026-06-21", validThrough: "2026-06-22" }, "issued", "dateFuture"],
    [{ basis: "" }, "basis", "basisNeeded"],
    [{ price: n("") }, "price", "amountNeeded"],
    [{ price: n("०0", "hi") }, "price", "amountInvalid"],
    [{ freight: { mode: "unknown", amount: n("0") } }, "freight", "chargeNeeded"],
    [{ tax: { mode: "additional", amount: n("") } }, "taxAmount", "amountNeeded"],
  ]) {
    const blocked = { ...practiceB, terms: { ...practiceB.terms, ...patch } };
    const issue = { state: "check", section: "terms", field, reason };
    assert.deepEqual(pair(practiceA, blocked), { state: "check", side: "b", issue });
    assert.deepEqual(pair(blocked, practiceA), { state: "check", side: "a", issue });
  }
  assert.deepEqual(pair(practiceA, practiceB, "2026-02-29"), { state: "check", side: "common",
    issue: { state: "check", section: "terms", field: "asOf", reason: "dateInvalid" } });
});
