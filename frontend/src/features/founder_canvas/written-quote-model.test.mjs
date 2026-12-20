import assert from "node:assert/strict";
import test from "node:test";
import { matchQuoteScopes, reviewQuoteRequest, reviewWrittenQuote } from "./written-quote-model.ts";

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
