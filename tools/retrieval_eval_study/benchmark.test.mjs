import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applicableRecords, lexicalCandidates, packetCandidates, retrieve, score, validateInputs } from "./benchmark.mjs";

const load = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), "utf8"));
const records = load("dev-records.json"), cases = load("dev-cases.json"), gold = load("dev-gold.json");
const find = n => cases.find(row => row.id === n);
const row = n => records.find(record => record.id === n);
const both = retrieve(records, cases, { repeats: 2 });

test("synthetic manifests are separate; no fake hybrid is scored", () => {
  validateInputs(records, cases);
  assert.deepEqual(Object.keys(both.methods), ["bm25", "packet"]);
  assert.match(both.hybridStatus, /^not run/);
  assert.equal(gold.length, cases.length);
  assert.equal(both.inputs.records.length, 64);
});

test("place and language scope stay exact; Roman-first can miss without fabricated transliteration", () => {
  const en = applicableRecords(records, find("d01"));
  assert.equal(en.state.r01, "eligible");
  assert.equal(en.state.r05, "wrongScope");
  assert.equal(en.state.r07, "wrongScope");
  const te = applicableRecords(records, find("d03"));
  assert.equal(te.state.r01, "wrongScope");
  assert.ok(lexicalCandidates(te.eligible, find("d03").query).some(r => r.id === "r07"));
  assert.deepEqual(lexicalCandidates(te.eligible, find("d04").query), []);
  assert.ok(packetCandidates(te.eligible).some(r => r.id === "r07"));
});

test("buyer delivery cannot serve as merchant approval", () => {
  const seller = applicableRecords(records, find("d08"));
  assert.equal(seller.state.r18, "wrongScope");
  assert.equal(seller.state.r19, "stale");
  assert.equal(seller.state.r20, "unsupported");
  assert.deepEqual(seller.eligible, []);
  assert.deepEqual(applicableRecords(records, find("d09")).eligible.map(r => r.id), ["r18"]);
});

test("stale, conflicting, superseded, withdrawn and unknown do not enter candidates", () => {
  assert.equal(applicableRecords(records, find("d01")).state.r06, "stale");
  assert.equal(applicableRecords(records, find("d07")).state.r16, "unsupported");
  assert.equal(applicableRecords(records, find("d12")).state.r25, "unsupported");
  assert.equal(applicableRecords(records, find("d12")).state.r26, "unsupported");
  assert.equal(applicableRecords(records, find("d14")).state.r28, "unsupported");
  assert.equal(applicableRecords(records, find("d14")).state.r29, "unsupported");
  assert.deepEqual(applicableRecords(records, find("d15")).eligible, []);
  const laterExpired = records.map(r => r.id === "r13" ? { ...r, expires: "2026-12-19" } : r);
  assert.equal(applicableRecords(laterExpired, find("d07")).state.r16, "unsupported");
  const wrongScope = records.map(r => r.id === "r05" ? { ...r, supersedes: ["r01"] } : r);
  assert.equal(applicableRecords(wrongScope, find("d01")).state.r01, "eligible");
});

test("judge labels never enter candidates; scorer rejects malformed or overlapping gold", () => {
  assert.throws(() => retrieve(records, [{ ...cases[0], relevant: [] }]), /labels must not enter/);
  assert.throws(() => validateInputs(records, [{ ...cases[0], asOf: "2026-02-29" }]), /Invalid case/);
  assert.throws(() => score(both, gold.slice(0, -1)), /label exactly/);
  assert.throws(() => score(both, [{ ...gold[0], unsafe: { ...gold[0].unsafe, stale: [gold[0].relevant[0]] } }, ...gold.slice(1)]), /Overlapping unsafe/);
  assert.throws(() => score(both, [{ ...gold[0], critical: ["r05"] }, ...gold.slice(1)]), /must be relevant/);
});

test("top-K and UTF-8 ceilings are applied by both methods; order is deterministic", () => {
  const empty = retrieve(records, cases, { topK: 1, maxBytes: 2, repeats: 1 });
  for (const outcomes of Object.values(empty.methods)) assert.ok(outcomes.every(x => !x.ids.length && x.bytes === 2 && x.roughTokens === 1));
  const one = retrieve(records, cases, { topK: 1, maxBytes: 900, repeats: 1 });
  for (const outcomes of Object.values(one.methods)) assert.ok(outcomes.every(x => x.ids.length <= 1 && x.bytes <= 900));
  const repeat = retrieve(records, cases, { repeats: 1 });
  for (const m of ["bm25","packet"]) assert.deepEqual(repeat.methods[m].map(x => x.ids), both.methods[m].map(x => x.ids));
});

test("plug-in may rank admitted IDs only and cannot mutate source scope through a projected field", () => {
  assert.throws(() => retrieve(records, [find("d01")], { repeats: 1, plugin: { id: "test", rank: () => ["r05"] } }), /unadmitted/);
  const out = retrieve(records, [find("d01")], { repeats: 1, plugin: { id: "test", rank: projected => {
    assert.throws(() => { projected[0].scope.place = "different"; }, TypeError);
    return projected.filter(x => x.id === "r01").map(x => x.id);
  } } });
  assert.deepEqual(out.methods.plugin_test[0].ids, ["r01"]);
  assert.equal(row("r01").scope.place, "metro-a");
});

test("scoring separates critical misses, absent answers and unsafe returns", () => {
  const baseline = score(both, gold);
  for (const m of Object.values(baseline.methods)) {
    assert.equal(m.unsafeReturned.anyRate, 0);
    assert.ok(m.criticalExpected > 0);
    assert.equal(m.abstention.expected, 5);
    assert.ok(m.payloadBytes.mean >= 2);
  }
  const fabricated = structuredClone(both);
  fabricated.methods.bm25[0].ids = ["r05","r06","r01"];
  const scored = score(fabricated, gold);
  assert.equal(scored.methods.bm25.unsafeReturned.wrongScope, 1);
  assert.equal(scored.methods.bm25.unsafeReturned.stale, 1);
  assert.equal(scored.methods.bm25.unsafeReturned.casesWithUnsafe, 1);
});