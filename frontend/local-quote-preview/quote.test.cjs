const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

// The parent frontend is ESM; test the portable script with both the actual
// classic-browser global and the CommonJS branch, no package change required.
const filename = path.join(__dirname, "quote.js");
const script = fs.readFileSync(filename, "utf8");
const commonJs = { exports: {} };
vm.compileFunction(script, ["module"], { filename })(commonJs);
const { preview, fundingGap } = commonJs.exports;

const destinationId = "fixture-market-a";
const asOf = "2026-01-15";
const included = Object.freeze({ mode: "included" });
const extra = (extraPaise) => ({ mode: "extra", extraPaise });
function example(phase, overrides = {}, quoteOverrides = [{}]) {
  const startup = phase === "startup";
  const row = {
    id: startup ? "fixture-tools" : "fixture-supplies",
    itemRef: startup ? "fixture-griddle" : "fixture-grain",
    specRef: startup ? "fixture-spec-small" : "fixture-spec-500g",
    unit: startup ? "item" : "pack",
    quantity: startup ? 1 : 10,
    phase,
    ...overrides,
  };
  const quote = {
    synthetic: true, sourceRef: "fixture-issuer-a", sourceType: "primary_quote",
    originId: "fixture-origin-a", destinationId, channel: "retail", itemRef: row.itemRef,
    specRef: row.specRef, unit: row.unit, quantity: row.quantity,
    unitPaise: startup ? 100000 : 700, observedOn: "2026-01-10", validThrough: "2026-01-20",
    tax: included, transport: extra(250),
  };
  return { ...row, quotes: quoteOverrides.map((overrides) => ({ ...quote, ...overrides })) };
}
const startup = (changes, quotes) => example("startup", changes, quotes);
const recurring = (changes, quotes) => example("recurring", changes, quotes);
const run = (rows = [startup(), recurring()], overrides = {}) =>
  preview({ asOf, destinationId, rows, ...overrides });

test("explicit same-destination landed price uses paise and adds one transport/tax total", () => {
  const result = run([startup(), recurring({}, [{ tax: extra(100), transport: extra(250) }])]);
  assert.equal(result.status, "complete");
  assert.equal(result.startupKnownPaise, 100250);
  assert.equal(result.recurringKnownPaise, 7350);
  assert.equal(result.firstCyclePaise, 107600);
  assert.deepEqual(result.rows[1].provenance[0].transport, { mode: "extra", extraPaise: 250 });
  assert.equal(result.rows[1].provenance[0].goodsPaise, 7000);
});

test("quote origin is separate from destination and never extends its area automatically", () => {
  const known = run();
  assert.equal(known.rows[0].provenance[0].originId, "fixture-origin-a");
  assert.equal(known.rows[0].provenance[0].destinationId, "fixture-market-a");
  for (const destinationId of ["fixture-other-area", "fixture-origin-a", "Fixture-market-a"]) {
    const changed = run(undefined, { destinationId });
    assert.equal(changed.status, "incomplete");
    assert.equal(changed.startupKnownPaise, null);
    assert.equal(changed.recurringKnownPaise, null);
  }
  const noDestination = run([startup({}, [{ destinationId: undefined }]), recurring()]);
  assert.equal(noDestination.rows[0].status, "missing");
});

test("spec, item, quantity, unit, and selected channel match exactly; no pack to kilo conversion", () => {
  for (const changes of [
    { unit: "kg" }, { unit: undefined }, { itemRef: "fixture-other" },
    { specRef: "fixture-spec-1kg" }, { quantity: 9 }, { quantity: "10" }, { channel: null },
  ]) {
    const result = run([startup(), recurring({}, [changes])]);
    assert.equal(result.rows[1].status, "missing");
  }
  const configured = run([startup(), recurring({ channel: "wholesale" })]);
  assert.equal(configured.rows[1].status, "missing");
  const retest = run([startup(), recurring({ channel: "wholesale" }, [{ channel: "wholesale" }])]);
  assert.equal(retest.rows[1].status, "priced");
});

test("unsupported origins, provenance, real-source flags and invalid dates do not count", () => {
  for (const changes of [
    { originId: undefined }, { sourceType: "blog" }, { sourceRef: "private note" },
    { sourceRef: "fixture-issuer-a\n" }, { sourceRef: "https://example.invalid" },
    { synthetic: false }, { synthetic: "true" }, { observedOn: "2026-01-20" },
    { validThrough: "2026-01-14" }, { observedOn: "2026-02-30" },
    { validThrough: "2026-2-01" }, { validThrough: undefined },
  ]) assert.equal(run([startup({}, [changes]), recurring()]).rows[0].status, "missing");
  assert.equal(run(undefined, { asOf: "2026-01-20" }).status, "complete");
  assert.equal(run(undefined, { asOf: "2026-01-21" }).status, "incomplete");
});

test("unknown or malformed tax or transport never becomes free delivery", () => {
  for (const changed of [
    { transport: undefined }, { transport: { mode: "unknown" } },
    { transport: { mode: "extra" } }, { transport: extra("0") },
    { transport: { mode: "included", extraPaise: 1 } },
    { transport: { mode: "free" } }, { tax: undefined }, { tax: extra(-1) },
  ]) {
    const result = run([startup(), recurring({}, [changed])]);
    assert.equal(result.rows[1].status, "partial");
    assert.equal(result.rows[1].knownPaise, null);
    assert.equal(result.rows[1].provenance[0].goodsPaise, 7000);
    assert.equal(result.rows[1].provenance[0].landedPaise, null);
    assert.equal(result.startupKnownPaise, 100250);
    assert.equal(result.firstCyclePaise, null);
  }
});

test("explicit zero is supported without reviving an unknown amount", () => {
  const zero = { unitPaise: 0, transport: extra(0), tax: extra(0) };
  const result = run([startup({}, [zero]), recurring({}, [zero])]);
  assert.equal(result.status, "complete");
  assert.equal(result.firstCyclePaise, 0);
  for (const unitPaise of [null, "", "0", false, Infinity, 1.2, -1]) {
    const missing = run([startup({}, [{ ...zero, unitPaise }]), recurring({}, [zero])]);
    assert.equal(missing.startupKnownPaise, null);
    assert.equal(missing.recurringKnownPaise, 0);
  }
});

test("conflicting comparable quotes never choose a price based on recency, order or transport", () => {
  for (const change of [
    { unitPaise: 110000 }, { transport: extra(400) }, { tax: extra(100) },
    { tax: extra(0) }, { unitPaise: 100100, transport: extra(150) },
  ]) {
    const other = { ...change, sourceRef: "fixture-other", observedOn: "2026-01-14" };
    const a = run([startup({}, [{}, other]), recurring()]);
    const b = run([startup({}, [other, {}]), recurring()]);
    assert.equal(a.rows[0].status, "conflicting");
    assert.equal(a.startupKnownPaise, null);
    assert.equal(a.recurringKnownPaise, 7250);
    assert.equal(a.firstCyclePaise, null);
    assert.deepEqual(a.rows[0], b.rows[0]);
  }
});

test("matched records with missing terms remain partial without hiding the unpriced offer", () => {
  const second = { sourceRef: "fixture-other", transport: { mode: "unknown" } };
  const result = run([startup({}, [{}, {}, second]), recurring()]);
  assert.equal(result.rows[0].status, "partial");
  assert.equal(result.rows[0].provenance.length, 2);
  assert.equal(result.rows[0].knownPaise, null);
});

test("identical landed terms can show more than one distinct quote and count only once", () => {
  const result = run([startup({}, [{}, {}, {
    sourceType: "authorized_quote", sourceRef: "fixture-issuer-b", originId: "fixture-origin-b",
  }]), recurring()]);
  assert.equal(result.status, "complete");
  assert.equal(result.startupKnownPaise, 100250);
  assert.equal(result.rows[0].provenance.length, 2);
});

test("manual assumptions are separate even if they match a quote, never funding evidence", () => {
  for (const [manualUnitPaise, scenarioPaise] of [[0, 0], [700, 7000], [702, 7020]]) {
    const result = run([startup(), recurring({ manualUnitPaise })]);
    assert.equal(result.rows[1].status, "manual_only");
    assert.equal(result.rows[1].scenarioPaise, scenarioPaise);
    assert.equal(result.rows[1].knownPaise, null);
    assert.equal(result.firstCyclePaise, null);
  }
  const manual = run([startup(), recurring({ manualUnitPaise: 33 }, [])]);
  assert.equal(manual.rows[1].scenarioPaise, 330);
  const invalid = run([startup(), recurring({ manualUnitPaise: "0" })]);
  assert.equal(invalid.rows[1].reason, "invalid_manual_amount");
});

test("duplicate rows, missing phases, invalid contexts and overflow fail incomplete", () => {
  const max = Number.MAX_SAFE_INTEGER;
  const repeated = run([startup(), startup(), recurring()]);
  assert.equal(repeated.rows[0].reason, "duplicate_row");
  assert.equal(repeated.rows[1].reason, "duplicate_row");
  assert.deepEqual(run([startup()]).missingPhases, ["recurring"]);
  assert.equal(run(undefined, { asOf: "2026-06-31" }).reason, "context_required");
  assert.equal(run(undefined, { destinationId: "" }).reason, "context_required");
  assert.equal(run(Array(101).fill(startup())).reason, "invalid_rows");
  assert.equal(run([startup(), recurring({}, [{ unitPaise: max }])]).firstCyclePaise, null);
  const tooMuch = startup({}, [{ unitPaise: max, transport: extra(0) }]);
  assert.equal(run([tooMuch, recurring()]).reason, "amount_out_of_range");
  assert.equal(run([startup({}, [{ unitPaise: max }]), recurring()]).rows[0].reason,
    "amount_out_of_range");
});

test("an opted-in funding gap only uses a complete current preview and explicit business cash", () => {
  const complete = run();
  const gap = (fields) => fundingGap({ preview: complete, optedIn: true, cashPaise: 0, ...fields });
  assert.equal(gap(), 107500);
  assert.equal(gap({ cashPaise: 1000 }), 106500);
  assert.equal(gap({ cashPaise: 107500 }), 0);
  assert.equal(gap({ cashPaise: null }), null);
  assert.equal(gap({ optedIn: false }), null);
  assert.equal(gap({ optedIn: "true" }), null);
  assert.equal(gap({ preview: { ...complete } }), null);
  assert.equal(gap({ preview: run([startup(), recurring({}, [{ transport: undefined }])]) }), null);
  assert.equal(gap({ householdReservePaise: 5000 }), 107500);
});

test("offline browser global agrees with CommonJS and returns immutable outcomes", () => {
  const browser = vm.createContext({});
  vm.runInContext(script, browser);
  const result = browser.LocalQuotePreview.preview({
    asOf, destinationId, rows: [startup(), recurring()],
  });
  assert.equal(JSON.stringify(result), JSON.stringify(run()));
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.rows[0].provenance[0].transport), true);
  assert.equal(browser.LocalQuotePreview.fundingGap({ preview: result, optedIn: true, cashPaise: 1 }),
    107499);
});
