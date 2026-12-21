import assert from "node:assert/strict";
import test from "node:test";
import { checkGeographyFixture as check } from "./geography-fixture-guard.ts";

// All names, dates and boundaries below are invented fixture labels.
const twinCity = "fixture-twin-town";
const west = Object.freeze({ kind: "canonical", stateKey: "fixture-west-state", cityKey: twinCity, localityKey: "fixture-river-ward" });
const east = Object.freeze({ ...west, stateKey: "fixture-east-state" });
const hill = Object.freeze({ ...west, localityKey: "fixture-hill-ward" });
const marketService = "fixture-market-service";
const alternateService = "fixture-alt-service";
const role = { civilJurisdiction: "work", postalRouting: "deliver", destinationServiceability: "deliver" };
const source = { civilJurisdiction: "fixtureCivilRegister", postalRouting: "fixturePostalDirectory",
  destinationServiceability: "fixtureDestinationMatrix" };
const boundary = { runtime: "disconnectedFixtureOnly", evidence: "noneAdmitted", eligibility: "notEvaluated" };
const request = (purpose, place = west, asOf = "2028-02-29") => ({
  mode: "fixtureOnly", purpose, role: role[purpose], place, asOf,
  ...(purpose === "destinationServiceability" ? { serviceKey: marketService } : {}),
});
const set = (purpose, rows) => ({ mode: "fixtureOnly", purpose, source: source[purpose], review: "fixtureReviewed", rows });
const row = (place, effectiveFrom, effectiveUntil, result) => ({ place, effectiveFrom, effectiveUntil, ...result });
const civil = set("civilJurisdiction", [
  row(west, "2028-02-01", "2028-02-29", { jurisdictionKey: "fixture-upper-district" }),
  row(west, "2028-02-29", "2028-04-01", { jurisdictionKey: "fixture-lower-district" }),
  row(east, "2028-02-01", "2028-04-01", { jurisdictionKey: "fixture-other-state-district" }),
  row(hill, "2028-02-01", "2028-04-01", { jurisdictionKey: "fixture-hill-district" }),
]);
const postal = set("postalRouting", [
  row(west, "2028-02-01", "2028-04-01", { routingKey: "fixture-river-postal-route" }),
  row(east, "2028-02-01", "2028-04-01", { routingKey: "fixture-river-postal-route" }),
]);
const service = set("destinationServiceability", [
  row(west, "2028-03-01", "2028-03-07", { serviceKey: marketService }),
  row(east, "2028-02-01", "2028-04-01", { serviceKey: marketService }),
  row(west, "2028-02-11", "2028-03-04", { serviceKey: alternateService }),
]);
const result = (purpose, only = {}) => ({ ...boundary, state: "syntheticMatch", purpose, ...only });
const absent = reason => ({ ...boundary, state: "unavailable", reason });

test("city-only Twin Town always asks for state and smaller locality and never consults the supplied set", () => {
  const choice = { kind: "cityOnly", cityKey: twinCity };
  const cannotRead = new Proxy({}, { ownKeys() { throw new Error("Do not probe this set"); } });
  for (const purpose of Object.keys(role)) {
    const asked = request(purpose, choice);
    const expected = { ...boundary, state: "clarifyPlace", askFor: "stateAndSmallerLocality" };
    assert.deepEqual(check(asked, cannotRead), expected);
    assert.deepEqual(check(asked, civil), expected);
    assert.deepEqual(check(asked, postal), expected);
    assert.deepEqual(check(asked, service), expected);
    assert.deepEqual(check({ ...asked, postalPin: "fixture-postal-code" }, postal), absent("invalidRequest"));
  }
  assert.deepEqual(check(request("civilJurisdiction", { ...west, stateKey: "fixture-no-such-state" }), civil),
    absent("noCurrentFixture"));
  assert.deepEqual(check(request("civilJurisdiction", { ...west, cityKey: "fixture-wrong-city" }), civil),
    absent("noCurrentFixture"));
  assert.deepEqual(check(request("civilJurisdiction", { ...west, localityKey: "fixture-wrong-ward" }), civil),
    absent("noCurrentFixture"));
  assert.deepEqual(check(request("civilJurisdiction", east), civil),
    result("civilJurisdiction", { jurisdictionKey: "fixture-other-state-district" }));
  assert.deepEqual(check(request("civilJurisdiction", hill), civil),
    result("civilJurisdiction", { jurisdictionKey: "fixture-hill-district" }));
});

test("civil district changes on its effective leap day, but independent postal routing does not", () => {
  for (const [day, district] of [["2028-02-01", "fixture-upper-district"], ["2028-02-28", "fixture-upper-district"],
    ["2028-02-29", "fixture-lower-district"], ["2028-03-31", "fixture-lower-district"]]) {
    assert.deepEqual(check(request("civilJurisdiction", west, day), civil), result("civilJurisdiction", { jurisdictionKey: district }));
    assert.deepEqual(check(request("postalRouting", west, day), postal),
      result("postalRouting", { routingKey: "fixture-river-postal-route" }));
  }
  for (const day of ["2028-01-31", "2028-04-01"])
    assert.deepEqual(check(request("civilJurisdiction", west, day), civil), absent("noCurrentFixture"));
  assert.deepEqual(check(request("postalRouting", east), postal),
    result("postalRouting", { routingKey: "fixture-river-postal-route" }));
});

test("explicit real calendar as-of is required for every lane; no time zone, lexical normalization, fallback date or open-ended record", () => {
  for (const [purpose, entered] of [["civilJurisdiction", civil], ["postalRouting", postal], ["destinationServiceability", service]]) {
    const asked = request(purpose);
    assert.deepEqual(check({ ...asked, asOf: null }, entered), { ...boundary, state: "clarifyDate", askFor: "explicitCivilDay" });
    for (const asOf of ["", false, 20280229, "2027-02-29", "1900-02-29", "0000-02-29", "2028-04-31",
      "2028-2-29", "2028-02-29Z", " 2028-02-29 ", "2028-02-29\n", "2028-02-29\r\n", "2028-02-29T00:00:00+05:30"])
      assert.deepEqual(check({ ...asked, asOf }, entered), absent("invalidRequest"));
    for (const patch of [{ effectiveFrom: "2027-02-29" }, { effectiveUntil: "2028-00-12" }, { effectiveUntil: "2028-04-01\n" }, { effectiveUntil: null },
      { effectiveUntil: entered.rows[0].effectiveFrom }, { effectiveUntil: "2000-02-29" }])
      assert.deepEqual(check(asked, { ...entered, rows: [...entered.rows, { ...entered.rows[0], ...patch }] }),
        absent("invalidFixture"));
  }
  const century = { ...civil, rows: [row(west, "2000-02-29", "2000-03-01", { jurisdictionKey: "fixture-centenary-district" })] };
  assert.deepEqual(check(request("civilJurisdiction", west, "2000-02-29"), century),
    result("civilJurisdiction", { jurisdictionKey: "fixture-centenary-district" }));
});

test("overlapping same-scope rows abstain, even equal duplicates; other scopes do not create an overlap", () => {
  for (const [purpose, entered, day] of [["civilJurisdiction", civil, "2028-02-29"], ["postalRouting", postal, "2028-02-29"],
    ["destinationServiceability", service, "2028-03-01"]]) {
    const asked = request(purpose, west, day);
    const active = entered.rows[purpose === "civilJurisdiction" ? 1 : 0];
    assert.equal(check(asked, entered).state, "syntheticMatch");
    assert.deepEqual(check(asked, { ...entered, rows: [...entered.rows, { ...active }] }), absent("overlappingFixtures"));
    assert.deepEqual(check(asked, { ...entered, rows: [{ ...active }, ...entered.rows.slice().reverse()] }),
      absent("overlappingFixtures"));
  }
  const differing = row(west, "2028-02-15", "2028-03-02", { jurisdictionKey: "fixture-conflicting-district" });
  assert.deepEqual(check(request("civilJurisdiction"), { ...civil, rows: civil.rows.concat(differing) }), absent("overlappingFixtures"));
});

test("each role, source and result remains in its own lane; destination service is selected independently by exact service and date", () => {
  for (const [purpose, own] of [["civilJurisdiction", civil], ["postalRouting", postal], ["destinationServiceability", service]]) {
    for (const otherRole of ["work", "sell", "source", "deliver", "unknown"].filter(value => value !== role[purpose]))
      assert.deepEqual(check({ ...request(purpose), role: otherRole }, own), absent("invalidRequest"));
    for (const other of [civil, postal, service].filter(value => value !== own)) {
      assert.deepEqual(check(request(purpose), other), absent("invalidFixture"));
      assert.deepEqual(check(request(purpose), { ...other, purpose }), absent("invalidFixture"));
      assert.deepEqual(check(request(purpose), { ...own, rows: other.rows }), absent("invalidFixture"));
    }
  }
  const destination = request("destinationServiceability");
  assert.deepEqual(check(destination, service), absent("noCurrentFixture"));
  assert.deepEqual(check({ ...destination, place: east }, service), result("destinationServiceability"));
  assert.deepEqual(check({ ...destination, serviceKey: alternateService }, service), result("destinationServiceability"));
  assert.deepEqual(check({ ...destination, asOf: "2028-03-01" }, service), result("destinationServiceability"));
  assert.deepEqual(check({ ...destination, asOf: "2028-03-07" }, service), absent("noCurrentFixture"));
  for (const extra of [{ serviceKey: undefined }, { serviceKey: "" }, { channel: "marketplace" }, { serviceKey: "not-a-fixture" }])
    assert.deepEqual(check({ ...destination, ...extra }, service), absent("invalidRequest"));
  assert.deepEqual(check({ ...request("civilJurisdiction"), serviceKey: null }, civil), absent("invalidRequest"));
});

test("rejects unsupported sources, admission markers, actual-input fields and non-plain fixture data without asserting eligibility", () => {
  const asked = request("civilJurisdiction");
  for (const patch of [{ mode: "runtime" }, { review: "pending" }, { review: "verified" }, { review: false },
    { source: "postal" }, { source: "fixtureDestinationMatrix" }, { publisher: "fixture-fake-publisher" },
    { evidence: "noneAdmitted" }, { portal: "fixture-fake-url" }, { rows: new Array(33).fill(civil.rows[0]) }])
    assert.deepEqual(check(asked, { ...civil, ...patch }), absent("invalidFixture"));
  for (const patch of [{ jurisdictionKey: "arbitrary-code" }, { jurisdictionKey: "fixture / path" }, { jurisdictionKey: "fixture-code\n" }, { jurisdictionKey: "fixture-" },
    { jurisdictionKey: "fixture-" + "a".repeat(60) }, { eligibility: true }, { coverage: true }, { postCode: "fixture-a" },
    { place: { ...west, localityKey: "arbitrary-real-name" } }, { [Symbol("extra")]: "fixture-marker" }])
    assert.deepEqual(check(asked, { ...civil, rows: [{ ...civil.rows[1], ...patch }] }), absent("invalidFixture"));
  const withExtra = [...civil.rows];
  withExtra.extra = true;
  for (const malformed of [new Array(1), withExtra, Object.create(civil.rows), [{ ...civil.rows[0] }, undefined]])
    assert.deepEqual(check(asked, { ...civil, rows: malformed }), absent("invalidFixture"));
  assert.deepEqual(check(asked, { ...civil, rows: [] }), absent("noCurrentFixture"));
  assert.deepEqual(check({ ...asked, purpose: "__proto__" }, civil), absent("invalidRequest"));
  assert.deepEqual(check({ ...asked, role: undefined }, civil), absent("invalidRequest"));
  assert.deepEqual(check(Object.create(asked), civil), absent("invalidRequest"));
  const unreadable = new Proxy({}, { getPrototypeOf() { throw new Error("Unreadable test input"); } });
  assert.deepEqual(check(unreadable, civil), absent("invalidRequest"));
  assert.deepEqual(check(asked, unreadable), absent("invalidFixture"));
  assert.deepEqual(check(asked, Object.create(civil)), absent("invalidFixture"));
});

test("accessors never run; even an accepted test result is immutable and contains no input/authority or direct service flag", () => {
  let called = 0;
  const accessor = (object, key, value) => Object.defineProperty(object, key, { enumerable: true, get() { called++; return value; } });
  const asked = request("civilJurisdiction");
  assert.deepEqual(check(accessor({ ...asked }, "role", "work"), civil), absent("invalidRequest"));
  assert.deepEqual(check(asked, accessor({ ...civil }, "rows", civil.rows)), absent("invalidFixture"));
  assert.deepEqual(check(asked, { ...civil, rows: [accessor({ ...civil.rows[1] }, "place", west)] }), absent("invalidFixture"));
  assert.deepEqual(check(asked, { ...civil, rows: accessor([...civil.rows], "0", civil.rows[0]) }), absent("invalidFixture"));
  assert.deepEqual(check(asked, { ...civil, rows: [accessor({ ...civil.rows[1] }, "jurisdictionKey", "fixture-wrong")] }),
    absent("invalidFixture"));
  assert.equal(called, 0);
  const fixtureResult = check(request("destinationServiceability", west, "2028-03-01"), service);
  assert.deepEqual(fixtureResult, result("destinationServiceability"));
  assert.equal(Object.isFrozen(fixtureResult), true);
  for (const token of ["fixture", "coverage", "serviceable", "authority", "owner", "asOf", "address"])
    assert.equal(Object.hasOwn(fixtureResult, token), false);
});
