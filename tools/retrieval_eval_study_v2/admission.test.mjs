import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { admit, civilDay, landedAmount, prepareCatalog } from "./admission.mjs";
import { assertRankerPin, retrieveV2, scoreV2 } from "./benchmark.mjs";
import { retrieve as retrieveV1 } from "../retrieval_eval_study/benchmark.mjs";

const load = f => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const records = load("dev-records.json");
const cases = load("dev-cases.json");
const gold = load("dev-gold.json");
const find = id => cases.find(entry => entry.id === id);
const rec = id => records.find(entry => entry.id === id);
const catalog = prepareCatalog(records);
const solve = (id, cat = catalog) => admit(cat, typeof id === "string" ? find(id) : id);
const run = retrieveV2(records, cases, { repeats: 2 });

test("civil-day checks distinguish exact trade/observation from publication, effective or check day", () => {
  assert.equal(civilDay("2024-02-29"), true);
  for (const invalid of ["2026-02-29", "0000-01-01", "2026-00-01", "2026-12-01T00:00Z"]) assert.equal(civilDay(invalid), false);
  assert.deepEqual(solve("trade-exact").claims[0].decisionIds, ["trade-a"]);
  assert.deepEqual(solve("trade-publication").claims[0].decisionIds, []);
  assert.equal(solve("trade-publication").state, "noVerified");
  assert.equal(solve("trade-unknown").claims[0].reason, "requested_observed_date");
  assert.equal(solve("trade-unknown").state, "needsClarification");
  const nextDay = structuredClone(find("trade-exact"));
  nextDay.claims[0].observation.day = "2026-12-21";
  assert.equal(solve(nextDay).claims[0].reason, "future_requested_observed_date");
});

test("v1 semantics cannot establish a requested trade day that its public record lacks", () => {
  const original = find("trade-publication");
  // Explicit lossy projection: this is not a claim that earlier fixtures had the observed qualifier.
  const projected = ["trade-a","trade-b"].map(id => {
    const r = rec(id);
    return { id: r.id, scope: r.scope, claim: r.claim, meaning: "generic-one", title: r.title, snippet: r.snippet,
      version: r.version, source: r.source, disposition: "reviewed", effective: r.effective, checked: r.checked,
      expires: r.expires, supersedes: [], synthetic: true };
  });
  const baseline = retrieveV1(projected, [{ id: original.id, query: "Produce trade date grade", asOf: original.asOf,
    scopes: [original.claims[0].scope] }], { repeats: 1 });
  assert.ok(baseline.methods.bm25[0].ids.length > 0);
  assert.equal(run.methods.bm25.find(row => row.caseId === original.id).ids.length, 0);
});

test("quote quantity, units, grade, destination and buyer fulfilment must match instead of pretending variants conflict", () => {
  const res = solve("quote-exact").claims[0];
  assert.equal(res.state, "approved");
  assert.deepEqual(res.decisionIds, ["quote-zero"]);
  assert.equal(res.landedPaise, 0);
  const alternate = structuredClone(find("quote-exact"));
  alternate.claims[0].quote.unit = "pack";
  assert.deepEqual(solve(alternate).claims[0].decisionIds, ["quote-pack"]);
  for (const [key, value] of [["quantity", 21], ["spec", "grade-b"], ["destination", "neighbor"], ["fulfilment", "pickup"]]) {
    const c = structuredClone(find("quote-exact"));
    c.claims[0].quote[key] = value;
    assert.equal(solve(c).state, "noVerified");
  }
  assert.equal(solve("quote-no-unit").state, "needsClarification");
  assert.equal(solve("quote-no-unit").claims[0].reason, "quote_quantity_unit_or_terms");
});

test("landed terms are exact in paise, unknown is not zero, and one record cannot complete another", () => {
  assert.equal(solve("quote-landed").claims[0].landedPaise, 7300);
  assert.equal(landedAmount(rec("quote-zero").quote), 0);
  assert.equal(landedAmount(rec("quote-unknown").quote), null);
  assert.equal(solve("quote-incomplete").state, "noVerified");
  assert.equal(solve("quote-incomplete").claims[0].landedPaise, undefined);
  const partial = rec("quote-unknown");
  const second = { ...partial, id: "sample-tax", quote: { ...partial.quote,
    basePaise: null, freight: { kind: "extra", paise: 0 } } };
  assert.equal(solve("quote-incomplete", prepareCatalog([partial, second])).state, "noVerified");
  const explainOnly = structuredClone(find("quote-incomplete"));
  explainOnly.claims[0].requireLanded = false;
  assert.equal(solve(explainOnly).state, "approved");
  assert.equal(solve(explainOnly).claims[0].landedPaise, undefined);
});

test("reviewed version chain activates on date, tombstones persist, and expiry never revives an old rule", () => {
  assert.deepEqual(solve("rule-active").claims[0].decisionIds, ["rule-two"]);
  const before = { ...find("rule-active"), asOf: "2026-12-14" };
  assert.deepEqual(solve(before).claims[0].decisionIds, ["rule-one"]);
  assert.equal(solve("rule-withdrawn").state, "noVerified");
  const expired = prepareCatalog(records.filter(r => r.id !== "rule-tomb").map(r =>
    r.id === "rule-two" ? { ...r, expires: "2026-12-16" } : r));
  assert.equal(solve("rule-active", expired).state, "noVerified");
  const lower = { ...rec("rule-two"), id: "wrong-superseder", authority: { id: "authority-extra", rank: 1 } };
  const mixed = prepareCatalog([...records, lower]);
  assert.equal(mixed.quarantine.count, catalog.quarantine.count + 1);
  assert.deepEqual(solve("rule-active", mixed).claims[0].decisionIds, ["rule-two"]);
});

test("equal-authority reviewed conflicts are separate from lower rank, optional and conflict-conditioned records", () => {
  const conflict = solve("rule-conflict");
  assert.equal(conflict.state, "conflict");
  assert.deepEqual(conflict.claims[0].conflictIds, ["rule-branch-a","rule-branch-b"]);
  assert.equal(conflict.claims[0].reason, "independently_reviewed_equal_authority");
  assert.deepEqual(conflict.candidates, []);
  assert.deepEqual(conflict.claims[0].decisionIds, []);
  assert.deepEqual(conflict.claims[0].conflictContextIds, ["rule-context"]);
  assert.deepEqual(conflict.claims[0].optionalIds, ["rule-option"]);
  const lower = prepareCatalog(records.filter(r => r.id !== "rule-branch-b"));
  assert.deepEqual(solve("rule-conflict", lower).claims[0].decisionIds, ["rule-branch-a"]);
  const shared = prepareCatalog(records.map(r => r.id === "rule-branch-b" ? { ...r, reviewedBy: "reviewer-a" } : r));
  assert.equal(solve("rule-conflict", shared).claims[0].reason, "same_origin_or_review_conflict");
});

test("purpose and exception qualifiers are exact, explicit and not inferred from a neighboring record", () => {
  assert.deepEqual(solve("rule-exception").claims[0].decisionIds, ["rule-paid"]);
  const ordinary = structuredClone(find("rule-exception"));
  ordinary.claims[0].exceptions = [];
  assert.deepEqual(solve(ordinary).claims[0].decisionIds, ["rule-plain"]);
  const otherPurpose = structuredClone(find("rule-exception"));
  otherPurpose.claims[0].purpose = "information-only";
  assert.deepEqual(solve(otherPurpose).claims[0].decisionIds, ["rule-information"]);
  assert.equal(solve("rule-unknown-exception").state, "needsClarification");
  const unknownPurpose = structuredClone(find("rule-exception"));
  delete unknownPurpose.claims[0].purpose;
  assert.equal(solve(unknownPurpose).claims[0].reason, "purpose_or_exceptions");
});

test("public candidate output has no raw private data; independent bad rows quarantine without killing good results", () => {
  assert.equal(catalog.quarantine.count, 3);
  assert.deepEqual(catalog.quarantine.counts, { unsafe_or_invalid_text: 1, quote: 1, chain: 1 });
  const fromPrivate = solve("unsafe-case");
  assert.equal(fromPrivate.state, "needsClarification");
  assert.doesNotMatch(JSON.stringify(fromPrivate), /Sample person|example\.invalid/iu);
  assert.doesNotMatch(JSON.stringify(run), /Sample person|example\.invalid/iu);
  assert.equal(solve("safe-guidance").state, "approved");
  const dup = prepareCatalog([...records, rec("trade-a")]);
  assert.equal(dup.quarantine.counts.duplicate, 2);
  assert.equal(solve("safe-guidance", dup).state, "approved");
});
test("cyclic non-rule links fail closed without recursion overflow or unrelated quarantine", () => {
  const a = { ...rec("safe-guidance"), id: "cycle-a", supersedes: ["cycle-b"], version: "one" };
  const b = { ...a, id: "cycle-b", supersedes: ["cycle-a"], version: "two" };
  const withCycle = prepareCatalog([...records, a, b]);
  assert.equal(withCycle.quarantine.counts.chain, 3);
  assert.ok(withCycle.quarantine.rows.some(row => row.field === "cyclic_predecessor"));
  assert.deepEqual(solve("trade-exact", withCycle).claims[0].decisionIds, ["trade-a"]);
});

test("optional and conflicting claims stay out of the public ranked decision packet", () => {
  const optional = solve("optional-context");
  assert.deepEqual(optional.claims[0].optionalIds, ["demand-option"]);
  assert.equal(optional.state, "noVerified");
  assert.deepEqual(optional.candidates, []);
  const multi = solve("claim-plus-context");
  assert.equal(multi.state, "conflict");
  assert.deepEqual(multi.candidates.map(row => row.id), ["trade-a"]);
  for (const method of Object.values(run.methods)) assert.notEqual(method.flatMap(row => row.ids).includes("rule-context"), true);
});

test("unchanged V1 ranker pin, same K and byte limits, judge scoring still independent", () => {
  assertRankerPin();
  assert.deepEqual(Object.keys(run.methods), ["bm25","packet"]);
  assert.ok(Object.values(run.methods).every(method => method.every(x => x.ids.length <= 3 && x.bytes <= 1400)));
  const scored = scoreV2(run,gold);
  assert.equal(scored.quarantineCount, 3);
  assert.equal(scored.admissionCounts.conflict, 2);
  assert.equal(scored.methods.bm25.unsafeReturned.anyRate, 0);
  assert.equal(scored.methods.packet.unsafeReturned.anyRate, 0);
  assert.throws(() => scoreV2(run,gold.slice(0,-1)), /label exactly/);
});

test("explicit reviewed blocker is not approval or uncertainty; unknown qualifier markers never fill a claimed scope", () => {
  const blocked = solve("typed-blocker");
  assert.equal(blocked.state, "blocked");
  assert.equal(blocked.claims[0].reason, "reviewed_scoped_blocker");
  assert.deepEqual(blocked.claims[0].decisionIds, ["blocker-one"]);
  assert.equal(blocked.candidates[0].finding, "blocks");
  const unknown = structuredClone(find("rule-exception"));
  unknown.claims[0].exceptions = ["unknown"];
  assert.equal(solve(unknown).state, "needsClarification");
  const unknownUnit = structuredClone(find("quote-exact"));
  unknownUnit.claims[0].quote.unit = "unspecified";
  assert.equal(solve(unknownUnit).state, "needsClarification");
});