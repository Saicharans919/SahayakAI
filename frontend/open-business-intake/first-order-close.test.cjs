"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const filename = path.join(__dirname, "first-order-close.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const api = cjs.exports;
const choose = (fixtureId) => api.review({ fictional: true, selected: true, fixtureId });
const checkedFields = ["expectedCashPaise", "countedCashPaise", "differencePaise"];
const numbers = (record) => checkedFields.map((field) => record[field]);
const blank = (status, reason, nextCheck = null) => ({
  fictional: true, evidenceState: "not_verified", fixtureId: null, status, reason, nextCheck,
  fulfillment: null, payment: null, sampleTerms: null, tender: null, openingCashPaise: null,
  expectedCashPaise: null, countedCashPaise: null, differencePaise: null,
});

test("nothing is projected by default: only an explicit selection of a closed synthetic sample opens a result", () => {
  assert.deepEqual(Object.keys(api), ["fixtureIds", "review"]);
  assert.equal(api.fixtureIds.length, 19);
  assert.equal(new Set(api.fixtureIds).size, 19);
  assert.deepEqual(api.review(null), blank("unavailable", "unsupported_input"));
  assert.deepEqual(api.review(), blank("unavailable", "unsupported_input"));
  for (const flags of [{}, { fictional: true }, { fictional: true, selected: 1 },
    { fictional: "true", selected: true }, { fictional: false, selected: true }]) {
    assert.deepEqual(api.review({ fixtureId: "cash_matches", ...flags }),
      blank("unavailable", "explicit_fictional_selection_required"));
  }
  for (const fixture of ["unknown_sample", "__proto__", "toString", null, { id: "cash_matches" }]) {
    assert.deepEqual(choose(fixture), blank("unavailable", "fixture_not_available"));
  }
});

test("pending and cancelled pre-payment samples never create a completed sale, tender or balancing entry", () => {
  for (const [id, fulfillment, reason] of [
    ["pending_unpaid", "pending", "order_still_pending"],
    ["cancelled_unpaid", "cancelled", "order_cancelled"],
  ]) {
    const check = choose(id);
    assert.equal(check.fulfillment, fulfillment);
    assert.equal(check.payment, "unpaid");
    assert.deepEqual(check.sampleTerms, { quantity: 10, orderTotalPaise: 10000 });
    assert.equal(check.tender, null);
    assert.deepEqual(numbers(check), [1250, 1250, null]); // known opening only, not on an order
    assert.equal(check.status, "unknown");
    assert.equal(check.reason, reason);
    assert.equal(check.nextCheck, "leave_unrecorded");
  }
});

test("whole-order amount isn't multiplied by quantity, and split digital and unpaid portions are not physical cash", () => {
  const result = choose("split_count_matches");
  assert.deepEqual(result.sampleTerms, { quantity: 10, orderTotalPaise: 10000 });
  assert.deepEqual(result.tender, { cashPaise: 4000, digitalPaise: 3000, unpaidPaise: 3000 });
  assert.equal(result.openingCashPaise, 0);
  assert.deepEqual(numbers(result), [4000, 4000, 0]);
  assert.equal(result.fulfillment, "fulfilled");
  assert.equal(result.payment, "split");
  assert.equal(result.status, "match");
  assert.equal(result.reason, "physical_cash_matches");
  assert.equal(result.evidenceState, "not_verified");
  assert.equal(result.nextCheck, null);
});

test("unknown and explicitly zero counted cash are not conflated or overwritten by a price", () => {
  const checks = [
    ["split_count_unknown", null, null, "unknown", "cash_not_counted", "count_physical_cash"],
    ["split_count_zero", 0, -4000, "discrepancy", "physical_cash_short", "recount_physical_cash"],
    ["split_count_short", 3500, -500, "discrepancy", "physical_cash_short", "recount_physical_cash"],
    ["split_count_matches", 4000, 0, "match", "physical_cash_matches", null],
  ];
  for (const [fixtureId, counted, diff, status, reason, next] of checks) {
    const r = choose(fixtureId);
    assert.deepEqual(numbers(r), [4000, counted, diff], fixtureId);
    assert.equal(r.status, status);
    assert.equal(r.reason, reason);
    assert.equal(r.nextCheck, next);
    assert.deepEqual(r.tender, { cashPaise: 4000, digitalPaise: 3000, unpaidPaise: 3000 });
  }
});

test("mismatched tender stays unknown even when its cash component happens to match the count", () => {
  const r = choose("split_terms_mismatch");
  assert.deepEqual(r.sampleTerms, { quantity: 10, orderTotalPaise: 10000 });
  assert.equal(r.fulfillment, "fulfilled");
  assert.equal(r.status, "unknown");
  assert.equal(r.reason, "tender_does_not_match_order");
  assert.equal(r.nextCheck, "review_fictional_tender");
  assert.equal(r.tender, null);
  assert.deepEqual(numbers(r), [null, 4000, null]);
});

test("cash expected is opening plus this receipt; discrepancies aren't converted to extra or invented sales", () => {
  const cases = [["cash_matches", 5750, 0, "physical_cash_matches"], ["cash_short", 5500, -250, "physical_cash_short"],
    ["cash_over", 5800, 50, "physical_cash_over"], ["empty_count", 0, -5750, "physical_cash_short"]];
  for (const [fixture, counted, diff, reason] of cases) {
    const r = choose(fixture);
    assert.equal(r.openingCashPaise, 1250);
    assert.equal(r.sampleTerms.orderTotalPaise, 4500);
    assert.deepEqual(r.tender, { cashPaise: 4500, digitalPaise: 0, unpaidPaise: 0 });
    assert.deepEqual(numbers(r), [5750, counted, diff]);
    assert.equal(r.reason, reason);
    assert.doesNotMatch(JSON.stringify(r), /balancedSale|adjustedCash|transactionId|verified_receipt|journal/i);
  }
  const blankCount = choose("count_not_taken");
  assert.deepEqual(numbers(blankCount), [5750, null, null]);
  assert.equal(blankCount.nextCheck, "count_physical_cash");
});

test("fulfilled digital and unpaid orders leave the physical opening cash unchanged", () => {
  for (const [fixture, payment, tender] of [
    ["digital_only", "digital_received", { cashPaise: 0, digitalPaise: 4500, unpaidPaise: 0 }],
    ["fulfilled_unpaid", "unpaid", { cashPaise: 0, digitalPaise: 0, unpaidPaise: 4500 }],
  ]) {
    const r = choose(fixture);
    assert.equal(r.fulfillment, "fulfilled");
    assert.equal(r.payment, payment);
    assert.deepEqual(r.tender, tender);
    assert.deepEqual(numbers(r), [1250, 1250, 0]);
  }
  const knownZero = choose("known_zero");
  assert.equal(knownZero.payment, "digital_received");
  assert.deepEqual(numbers(knownZero), [0, 0, 0]);
  assert.equal(knownZero.status, "match");
});

test("the observed count cannot stand in for unknown opening cash, payment mode or confirmation", () => {
  const payment = choose("payment_unknown");
  assert.deepEqual(numbers(payment), [null, 5750, null]);
  assert.equal(payment.status, "unknown");
  assert.equal(payment.payment, "unknown");
  assert.equal(payment.tender, null);
  assert.equal(payment.nextCheck, "check_payment_mode");
  const opening = choose("opening_cash_unknown");
  assert.deepEqual(numbers(opening), [null, 0, null]);
  assert.equal(opening.openingCashPaise, null);
  assert.equal(opening.status, "unknown");
  assert.equal(opening.nextCheck, "check_opening_cash");
});

test("uses safe integer paise even at the wire limit and does not round through an overflow", () => {
  const max = Number.MAX_SAFE_INTEGER;
  const limit = choose("cash_at_limit");
  assert.deepEqual(numbers(limit), [max, max, 0]);
  assert.equal(limit.openingCashPaise, max - 1);
  const overflow = choose("cash_sum_out_of_range");
  assert.deepEqual(numbers(overflow), [null, max, null]);
  assert.equal(overflow.openingCashPaise, max);
  assert.equal(overflow.status, "unknown");
  assert.equal(overflow.reason, "cash_out_of_range");
  for (const id of api.fixtureIds) {
    const r = choose(id);
    for (const value of [r.openingCashPaise, ...numbers(r)]) {
      assert.ok(value === null || Number.isSafeInteger(value));
    }
    assert.equal(r.evidenceState, "not_verified");
  }
});

test("no arbitrary cash or personal data is accepted, read via accessors or echoed", () => {
  const request = { fictional: true, selected: true, fixtureId: "cash_matches" };
  for (const key of ["customer", "address", "url", "countedCashPaise", "order", "record", "receivedPaise", "metadata"]) {
    const error = api.review({ ...request, [key]: "DO NOT ECHO" });
    assert.deepEqual(error, blank("unavailable", "unsupported_input"));
    assert.doesNotMatch(JSON.stringify(error), /DO NOT ECHO/);
  }
  assert.deepEqual(api.review(Object.create(request)), blank("unavailable", "explicit_fictional_selection_required"));
  let called = false;
  const lazy = { ...request, get selected() { called = true; return true; } };
  assert.deepEqual(api.review(lazy), blank("unavailable", "unsupported_input"));
  assert.equal(called, false);
});

test("outcomes are immutable and stateless; the classic browser global requires no live capabilities", () => {
  const first = choose("split_count_short");
  for (const value of [api, api.fixtureIds, first, first.sampleTerms, first.tender]) assert.ok(Object.isFrozen(value));
  assert.throws(() => { first.tender.cashPaise = 3500; }, TypeError);
  choose("split_count_matches");
  assert.deepEqual(choose("split_count_short"), first);
  assert.notEqual(first, choose("split_count_short"));
  const locked = {};
  for (const key of ["fetch", "XMLHttpRequest", "document", "localStorage", "sessionStorage", "indexedDB", "setTimeout"]) {
    Object.defineProperty(locked, key, { get() { throw new Error("unexpected side effect on " + key); } });
  }
  vm.runInNewContext(source, locked, { filename });
  assert.deepEqual(Object.keys(locked), ["OpenBusinessFirstOrderClose"]);
  assert.equal(JSON.stringify(locked.OpenBusinessFirstOrderClose.review({
    fictional: true, selected: true, fixtureId: "split_count_short",
  })), JSON.stringify(first));
});
