"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const file = path.join(__dirname, "evidence-record.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const api = cjs.exports;
const scope = Object.freeze({
  revision: 1, itemRef: "sample_item_a", specRef: "sample_spec_a", unit: "pack", quantity: 3,
  destinationRole: "delivery", destinationId: "sample_delivery", asOf: "2026-01-15",
});
const request = Object.freeze({ fictional: true, selected: true, fixtureId: api.fixtureIds[0], scope });
const review = (edits = {}) => api.review({ ...request, ...edits });
const reviewScope = (edits) => review({ scope: { ...scope, ...edits } });
const assertNoCard = (result, completeness, reason) => {
  assert.deepEqual(result, {
    status: "not_verified", fictional: true, completeness, reason, card: null, recheck: null,
  });
};

test("only an explicit choice of a built-in fictional candidate opens a record", () => {
  assert.deepEqual(api.fixtureIds, ["written_sample_a", "written_sample_b"]);
  for (const invalid of [{ fictional: false }, { fictional: "true" }, { selected: false }, { selected: 1 }]) {
    assertNoCard(review(invalid), "unavailable", "explicit_fictional_selection_required");
  }
  assertNoCard(review({ fixtureId: "other_sample" }), "unavailable", "fixture_not_available");
  assertNoCard(review({ fixtureId: "toString" }), "unavailable", "fixture_not_available");
  assertNoCard(api.review(Object.create(request)), "unavailable", "explicit_fictional_selection_required");
  assertNoCard(api.review(null), "unavailable", "unsupported_input");
  // Closing the evidence checklist doesn't constitute a choice or a quote.
  assertNoCard(api.review({ status: "unknown", reason: "no_evidence_checked", fictional: true }),
    "unavailable", "unsupported_input");
});

test("a complete local structure remains not verified and shows only fixture terms", () => {
  const record = review();
  assert.equal(record.status, "not_verified");
  assert.equal(record.completeness, "complete");
  assert.equal(record.reason, "structure_only");
  assert.equal(record.card.kind, "fictional_written_quote_review");
  assert.deepEqual(record.card.checks, {
    item: "match", specification: "match", unit: "match", quantity: "match",
    deliveryRole: "match", deliveryLocality: "match", dates: "current_in_rehearsal",
  });
  assert.deepEqual(Object.keys(record.card.candidate).sort(), [
    "destinationId", "fees", "itemRef", "observedOn", "originId", "quantity", "specRef", "unit", "validThrough",
  ]);
  assert.equal(record.card.candidate.originId, "sample_dispatch");
  assert.equal(record.card.candidate.destinationId, "sample_delivery");
  assert.equal(record.card.candidate.quantity, 3);
  assert.equal(record.card.asOf, "2026-01-15");
  assert.deepEqual(Object.keys(api), ["fixtureIds", "review"]);
  assert.doesNotMatch(JSON.stringify(record), /paise|amount|price|total|cash|estimate|eligibility|address|supplier/i);
});

test("an explicit written zero, inclusion and an unknown are three different fee states", () => {
  assert.deepEqual(review().card.candidate.fees, { tax: "included", transport: "quoted_zero" });
  const unknown = review({ fixtureId: api.fixtureIds[1] });
  assert.equal(unknown.status, "not_verified");
  assert.equal(unknown.completeness, "incomplete");
  assert.equal(unknown.reason, "fee_unspecified");
  assert.deepEqual(unknown.card.candidate.fees, { tax: "quoted_nonzero", transport: "unknown" });
  assert.equal(review({ fixtureId: api.fixtureIds[1] }).card.candidate.fees.transport, "unknown");
});

test("selling, operating and dispatch cannot stand in for exact delivery scope", () => {
  for (const role of ["selling", "operating"]) {
    const wrong = reviewScope({ destinationRole: role, destinationId: "sample_delivery" });
    assert.equal(wrong.reason, "scope_mismatch");
    assert.equal(wrong.card.checks.deliveryRole, "mismatch");
    assert.equal(wrong.card.checks.deliveryLocality, "not_checked");
  }
  for (const destinationId of ["sample_dispatch", "sample_operating"]) {
    const wrong = reviewScope({ destinationId });
    assert.equal(wrong.completeness, "incomplete");
    assert.equal(wrong.card.checks.deliveryRole, "match");
    assert.equal(wrong.card.checks.deliveryLocality, "mismatch");
  }
  for (const key of ["destinationRole", "destinationId"]) {
    const blank = reviewScope({ [key]: null });
    assert.equal(blank.completeness, "incomplete");
    assert.equal(blank.reason, "scope_incomplete");
  }
});

test("item, specification, unit and quantity all require exact matching, not conversion", () => {
  const alternatives = [
    ["itemRef", "sample_item_b", "item"], ["specRef", "sample_spec_b", "specification"],
    ["unit", "kg", "unit"], ["unit", "item", "unit"], ["quantity", 4, "quantity"],
  ];
  for (const [key, value, check] of alternatives) {
    const mismatch = reviewScope({ [key]: value });
    assert.equal(mismatch.reason, "scope_mismatch");
    assert.equal(mismatch.card.checks[check], "mismatch");
    const blank = reviewScope({ [key]: null });
    assert.equal(blank.reason, "scope_incomplete");
    assert.equal(blank.card.checks[check], "unknown");
  }
  for (const quantity of [0, 1.5, -1, "3", Number.MAX_SAFE_INTEGER + 1]) {
    assertNoCard(reviewScope({ quantity }), "unavailable", "unsupported_scope");
  }
});

test("explicit as-of day must be within the written inclusive window", () => {
  for (const asOf of ["2026-01-10", "2026-01-31"]) {
    assert.equal(reviewScope({ asOf }).completeness, "complete");
  }
  for (const [asOf, reason] of [["2026-01-09", "not_yet_valid"], ["2026-02-01", "expired"], [null, "scope_incomplete"]]) {
    const record = reviewScope({ asOf });
    assert.equal(record.completeness, "incomplete");
    assert.equal(record.reason, reason);
    assert.equal(record.status, "not_verified");
  }
  for (const asOf of ["2026-02-29", "2026-01-00", "2026-01-32", "0000-01-15", "2026-1-15", "2026-01-15T00:00:00Z"]) {
    assertNoCard(reviewScope({ asOf }), "unavailable", "unsupported_scope");
  }
});

test("scope recheck drops a stale card without exposing its metadata, including edit/undo", () => {
  const record = review();
  assert.equal(record.recheck({ ...scope }), record);
  for (const edits of [
    { revision: 2 }, { itemRef: "sample_item_b" }, { specRef: "sample_spec_b" }, { unit: "kg" },
    { quantity: 2 }, { destinationRole: "operating" }, { destinationId: "sample_operating" },
    { asOf: "2026-01-16" }, { asOf: "2026-02-01" }, { revision: null },
  ]) {
    assertNoCard(record.recheck({ ...scope, ...edits }), "stale", "scope_changed");
  }
  const sameTermsNewRevision = reviewScope({ revision: 3 });
  assert.equal(sameTermsNewRevision.completeness, "complete");
  assertNoCard(record.recheck({ ...scope, revision: 3 }), "stale", "scope_changed");
  assert.equal(sameTermsNewRevision.recheck({ ...scope, revision: 3 }), sameTermsNewRevision);
  const incomplete = review({ fixtureId: api.fixtureIds[1] });
  assertNoCard(incomplete.recheck({ ...scope, quantity: 4 }), "stale", "scope_changed");
});

test("real identifiers, raw quote data and UI finance fields are neither taken nor echoed", () => {
  const fakeAddress = "NOT A REAL ADDRESS";
  for (const key of ["name", "supplier", "customer", "address", "sourceRef", "url", "cashPaise", "quote"]) {
    const rejected = review({ [key]: fakeAddress });
    assertNoCard(rejected, "unavailable", "unsupported_input");
    assert.doesNotMatch(JSON.stringify(rejected), /NOT A REAL ADDRESS/);
  }
  for (const key of ["destinationId", "itemRef", "specRef", "unit", "destinationRole"]) {
    assertNoCard(reviewScope({ [key]: fakeAddress }), "unavailable", "unsupported_scope");
  }
  assertNoCard(reviewScope({ address: fakeAddress }), "unavailable", "unsupported_scope");
  const bypass = { ...scope };
  let called = false;
  Object.defineProperty(bypass, "itemRef", { get() { called = true; throw new Error("not data"); } });
  assertNoCard(review({ scope: bypass }), "unavailable", "unsupported_scope");
  assert.equal(called, false);
});

test("records are immutable; the classic browser entry produces the same result without live dependencies", () => {
  const record = review();
  for (const value of [api, api.fixtureIds, record, record.card, record.card.checks,
    record.card.candidate, record.card.candidate.fees]) assert.ok(Object.isFrozen(value));
  assert.throws(() => { record.status = "verified"; }, TypeError);
  assert.throws(() => { record.card.candidate.fees.transport = "included"; }, TypeError);

  const forbidden = () => { throw new Error("unexpected live activity"); };
  const context = { fetch: forbidden, XMLHttpRequest: forbidden, setTimeout: forbidden };
  for (const key of ["localStorage", "sessionStorage", "navigator", "document"]) {
    Object.defineProperty(context, key, { get: forbidden });
  }
  vm.runInNewContext(source, context, { filename: file });
  const browserRecord = context.OpenBusinessEvidenceRecord.review(request);
  assert.equal(JSON.stringify(browserRecord), JSON.stringify(record));
  assert.equal(browserRecord.recheck(scope), browserRecord);
});
