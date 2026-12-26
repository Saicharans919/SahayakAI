const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
// The existing frontend package marks .js as ESM. Exercise this portable
// classic asset with CommonJS globals without changing that package boundary.
const filename = path.join(__dirname, "estimate.js");
const script = fs.readFileSync(filename, "utf8");
const commonJs = { exports: {} };
vm.compileFunction(script, ["module"], { filename })(commonJs);
const { estimate, fundingGap } = commonJs.exports;

const localityId = "fixture-markapur";
const asOf = "2026-01-15";
const quote = (unitPaise, tweaks = {}) => ({
  localityId, sourceRef: "fixture-supplier-a", sourceType: "primary_quote", asOf,
  validThrough: "2026-01-21", unitPaise, basis: "fixed", synthetic: true, ...tweaks,
});
const cycleQuote = (unitPaise, tweaks = {}) => quote(unitPaise, { basis: "per_unit", ...tweaks });
const startup = (quotes = [quote(100000)]) => ({
  id: "fixture-steamer", phase: "startup", basis: "fixed", quotes,
});
const recurring = (quotes = [cycleQuote(600)]) => ({
  id: "fixture-ingredients", phase: "recurring", basis: "per_unit", quotes,
});
const run = (rows = [startup(), recurring()], opts = {}) =>
  estimate({ localityId, units: 40, asOf, rows, ...opts });

test("prices a local synthetic startup and first cycle using exact paise", () => {
  const result = run([
    startup([quote(100000, { sourceType: "authorized_quote" })]),
    recurring([cycleQuote(601)]),
  ]);
  assert.equal(result.status, "complete");
  assert.equal(result.synthetic, true);
  assert.equal(result.startupKnownPaise, 100000);
  assert.equal(result.recurringKnownPaise, 24040);
  assert.equal(result.firstCyclePaise, 124040);
  assert.equal(result.rows[0].provenance[0].sourceType, "authorized_quote");
  assert.equal(result.rows[1].provenance[0].asOf, asOf);
  assert.equal(result.rows[1].provenance[0].basis, "per_unit");
});

test("locality is exact and never borrows an amount from a neighbouring place", () => {
  const countries = ["fixture-mangalagiri", "Fixture-markapur", "fixture-markapur-nearby"];
  for (const different of countries) {
    const result = run([startup([quote(12300, { localityId: different })]), recurring()]);
    assert.equal(result.status, "incomplete");
    assert.equal(result.startupKnownPaise, null);
    assert.equal(result.recurringKnownPaise, 24000);
    assert.equal(result.firstCyclePaise, null);
    assert.equal(result.rows[0].reason, "no_current_local_quote");
  }
});

test("future, expired, impossible or missing calendar dates cannot qualify", () => {
  for (const dates of [
    { asOf: "2026-01-16" },
    { validThrough: "2026-01-14" },
    { asOf: "2025-02-29" },
    { validThrough: "2026-02-30" },
    { validThrough: null },
    { asOf: "2026-1-15" },
  ]) {
    const result = run([startup([quote(1, dates)]), recurring()]);
    assert.equal(result.rows[0].status, "missing");
  }
  assert.equal(run([startup(), recurring()], { asOf: "2026-01-21" }).status, "complete");
  assert.equal(run([startup(), recurring()], { asOf: "2026-01-22" }).status, "incomplete");
});

test("invalid sources, non-synthetic values and mismatched unit basis are rejected", () => {
  for (const fields of [
    { sourceType: "forum" }, { sourceRef: "" }, { sourceRef: "https://example.invalid" },
    { sourceRef: "fixture-supplier-a\n" },
    { synthetic: false }, { synthetic: undefined }, { basis: "per_unit" }, { basis: undefined },
  ]) {
    assert.equal(run([startup([quote(0, fields)]), recurring()]).rows[0].status, "missing");
  }
});

test("different current local quotes remain unresolved, regardless of copy or recency", () => {
  const examples = [
    quote(1000, { asOf: "2026-01-14" }),
    quote(2000, { sourceRef: "fixture-supplier-b" }),
    quote(1000, { asOf: "2026-01-14" }),
  ];
  const row = startup(examples);
  const result = run([{ ...row, manualUnitPaise: 1000 }, recurring()]);
  assert.equal(result.missingCount, 1);
  assert.equal(result.rows[0].status, "conflicting");
  assert.equal(result.rows[0].knownPaise, null);
  assert.equal(result.rows[0].scenarioPaise, 1000);
  assert.equal(result.rows[0].provenance.length, 2);
  assert.equal(result.startupKnownPaise, null);
  assert.equal(result.recurringKnownPaise, 24000);
  assert.deepEqual(run([startup(examples.reverse()), recurring()]).rows[0].provenance,
    result.rows[0].provenance);
});

test("identical current local prices may share provenance without duplicating amount", () => {
  const result = run([startup([quote(99), quote(99), quote(99, {
    sourceRef: "fixture-supplier-b",
  })]), recurring()]);
  assert.equal(result.status, "complete");
  assert.equal(result.rows[0].provenance.length, 2);
  assert.equal(result.rows[0].knownPaise, 99);
});

test("manual changes remain practice assumptions and cannot fill a local evidence gap", () => {
  for (const quotes of [[quote(500)], []]) {
    const result = run([startup(), { ...recurring(quotes), manualUnitPaise: 0 }]);
    assert.equal(result.status, "incomplete");
    assert.equal(result.rows[1].status, "manual_only");
    assert.equal(result.rows[1].scenarioPaise, 0);
    assert.equal(result.recurringKnownPaise, null);
    assert.equal(result.firstCyclePaise, null);
  }
  assert.equal(run([startup(), { ...recurring(), manualUnitPaise: 600 }]).status, "complete");
  assert.equal(run([startup(), { ...recurring(), manualUnitPaise: null }]).status, "complete");
});

test("explicit zero is evidence, while absent, null and string zero are not", () => {
  const zero = run([startup([quote(0)]), recurring([cycleQuote(0)])]);
  assert.equal(zero.status, "complete");
  assert.equal(zero.firstCyclePaise, 0);
  for (const amount of [null, undefined, "0", true, Infinity, -1, 0.5]) {
    const result = run([startup([quote(amount)]), recurring([cycleQuote(0)])]);
    assert.equal(result.startupKnownPaise, null);
    assert.equal(result.recurringKnownPaise, 0);
    assert.equal(result.status, "incomplete");
  }
});

test("a partial phase subtotal includes only eligible costs without implying completeness", () => {
  const result = run([startup(), { ...startup([]), id: "fixture-missing-stove" }, recurring()]);
  assert.equal(result.startupKnownPaise, 100000);
  assert.equal(result.recurringKnownPaise, 24000);
  assert.equal(result.firstCyclePaise, null);
  assert.equal(result.missingCount, 1);
  assert.equal(result.status, "incomplete");
});

test("no estimates without valid operating place, positive units and as-of date", () => {
  for (const opts of [
    { localityId: "" }, { localityId: null }, { units: 0 }, { units: "40" },
    { units: -1 }, { units: 1.5 }, { asOf: "2026-06-31" },
  ]) {
    assert.deepEqual(run(undefined, opts).rows, []);
    assert.equal(run(undefined, opts).reason, "context_required");
  }
  for (const invalid of [null, undefined, {}, []]) {
    assert.equal(estimate(invalid).reason, "context_required");
  }
});

test("omitting a cost phase requires an explicit no-cost item rather than assuming zero", () => {
  const result = run([recurring()]);
  assert.deepEqual(result.missingPhases, ["startup"]);
  assert.equal(result.startupKnownPaise, null);
  assert.equal(result.status, "incomplete");
  assert.equal(result.firstCyclePaise, null);
});

test("overflow, invalid rows and duplicated IDs cannot fabricate totals", () => {
  const max = Number.MAX_SAFE_INTEGER;
  const product = run([startup(), recurring([cycleQuote(max)])]);
  assert.equal(product.rows[1].reason, "amount_out_of_range");
  const phase = run([startup([quote(max)]), {
    ...startup([quote(1)]), id: "fixture-second-startup",
  }, recurring()]);
  assert.equal(phase.startupKnownPaise, null);
  assert.equal(phase.reason, "amount_out_of_range");
  assert.equal(run([startup([quote(max)]), recurring([cycleQuote(1)])]).firstCyclePaise, null);

  const duplicated = run([startup(), startup(), recurring()]);
  assert.equal(duplicated.startupKnownPaise, null);
  assert.equal(duplicated.rows[0].reason, "duplicate_row");
  assert.equal(duplicated.rows[1].reason, "duplicate_row");
  assert.equal(run([undefined, recurring()]).status, "incomplete");
  assert.equal(run(Array(101).fill(startup())).reason, "invalid_rows");
});

test("funding requires opt-in, a current computed complete estimate and explicit business cash", () => {
  const result = run();
  const cash = (cashPaise, fields = {}) =>
    fundingGap({ estimate: result, optedIn: true, cashPaise, ...fields });
  assert.equal(cash(0), 124000);
  assert.equal(cash(10000), 114000);
  assert.equal(cash(124000), 0);
  assert.equal(cash(200000), 0);
  assert.equal(cash(10000, { optedIn: false }), null);
  assert.equal(cash(10000, { optedIn: "yes" }), null);
  assert.equal(cash(10000, { estimate: { ...result } }), null);
  assert.equal(cash(10000, { estimate: run([startup([]), recurring()]) }), null);
  assert.equal(cash(null), null);
  assert.equal(cash("10000"), null);
  assert.equal(cash(-1), null);
  assert.equal(fundingGap(null), null);
  assert.equal(fundingGap({ optedIn: true, cashPaise: 0 }), null);
  const zero = run([startup([quote(0)]), recurring([cycleQuote(0)])]);
  assert.equal(cash(0, { estimate: zero }), 0);
  assert.equal(cash(10000, { householdReservePaise: 5000 }), 114000);
});

test("browser global and CommonJS use the same offline entry and return immutable evidence", () => {
  const context = vm.createContext({});
  vm.runInContext(script, context);
  const browser = context.FounderEstimate;
  const result = browser.estimate({ localityId, units: 40, asOf, rows: [startup(), recurring()] });
  assert.equal(JSON.stringify(result), JSON.stringify(run()));
  assert.equal(browser.fundingGap({ estimate: result, optedIn: true, cashPaise: 1 }), 123999);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.rows), true);
  assert.equal(Object.isFrozen(result.rows[0].provenance[0]), true);
});
