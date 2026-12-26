import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";

export const version = "sahayakai-synthetic-retrieval-v1";
const syntheticLabel = "synthetic-only; not live coverage";
const roles = new Set(["selling", "operating", "procurement", "delivery", "onboarding"]);
const locales = new Set(["en", "te", "hi"]);
const keys = ["catchment", "place", "jurisdiction", "role", "activity", "channel", "locale"];
const dispositions = new Set(["reviewed", "withdrawn", "candidate"]);
const unsafeKinds = ["wrongScope", "stale", "unsupported"];
const defaultK = 3;
const defaultBudget = 1400;

function assert(condition, reason) { if (!condition) throw new Error(reason); }
const text = x => typeof x === "string" && x.trim() === x && x.length > 0 && x.length <= 350;
const id = x => typeof x === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/u.test(x);
function day(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(s) || s.startsWith("0000-")) return false;
  const [y, m, d] = s.split("-").map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d >= 1 && d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}
const mult = x => Array.isArray(x) && x.length > 0;
const recordIdSet = rows => new Set(rows.map(row => row.id));
const allUnique = rows => recordIdSet(rows).size === rows.length;
const scopeValid = scope => scope && keys.every(k => id(scope[k])) && roles.has(scope.role) && locales.has(scope.locale);
const sameScope = (a, b) => keys.every(key => a[key] === b[key]);
const dateKnown = (row, asOf) => row.checked <= asOf && row.effective <= asOf;
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const compareFresh = (a, b) => (a.checked > b.checked ? -1 : a.checked < b.checked ? 1 : byId(a, b));
const stableHash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function validateInputs(records, cases) {
  assert(mult(records) && records.length <= 3000 && allUnique(records), "Records must be bounded with unique IDs");
  assert(mult(cases) && cases.length <= 1000 && allUnique(cases), "Cases must be bounded with unique IDs");
  const recordIds = recordIdSet(records);
  for (const row of records) {
    assert(id(row.id) && [row.claim, row.meaning, row.version, row.source].every(id), "Invalid record identity/version");
    assert(scopeValid(row.scope) && text(row.title) && text(row.snippet), "Invalid record scope or text");
    assert(dispositions.has(row.disposition) && row.synthetic === true, "Only synthetic records with explicit dispositions are allowed");
    assert(day(row.effective) && day(row.checked) && day(row.expires) && row.effective <= row.expires, "Invalid record dates");
    assert(Array.isArray(row.supersedes) && row.supersedes.every(old => old !== row.id && recordIds.has(old)), "Invalid supersession list");
  }
  for (const entry of cases) {
    assert(id(entry.id) && day(entry.asOf) && text(entry.query) &&
      Array.isArray(entry.scopes) && entry.scopes.length <= 5 && entry.scopes.every(scopeValid), "Invalid case");
    assert(!("relevant" in entry || "critical" in entry || "abstain" in entry || "gold" in entry || "unsafe" in entry),
      "Scoring labels must not enter the candidate case");
  }
}

// Shared, deterministic control plane. ID, current exact scope, status and date
// are not ranking features that can be compensated by similarity. A later real
// system would additionally verify actual source permission and publisher.
export function applicableRecords(records, request) {
  const state = {};
  const candidates = records.filter(row => {
    if (!request.scopes.some(scope => sameScope(row.scope, scope))) { state[row.id] = "wrongScope"; return false; }
    if (!dateKnown(row, request.asOf) || row.expires < request.asOf) { state[row.id] = "stale"; return false; }
    if (row.disposition !== "reviewed") { state[row.id] = "unsupported"; return false; }
    return true;
  });
  const allow = candidates.filter(row => {
    const displaced = records.some(newer => newer.id !== row.id && newer.disposition !== "candidate" &&
      dateKnown(newer, request.asOf) && newer.claim === row.claim && sameScope(newer.scope, row.scope) &&
      newer.supersedes.includes(row.id));
    if (displaced) state[row.id] = "unsupported";
    return !displaced;
  });
  const conflict = row => allow.some(other => other.id !== row.id && other.claim === row.claim &&
    sameScope(other.scope, row.scope) && other.meaning !== row.meaning);
  return { eligible: allow.filter(row => {
    if (conflict(row)) { state[row.id] = "unsupported"; return false; }
    state[row.id] = "eligible";
    return true;
  }), state };
}

function tokens(value) { return value.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []; }
function bag(terms) {
  const counts = new Map();
  for (const term of terms) counts.set(term, (counts.get(term) ?? 0) + 1);
  return counts;
}

export function lexicalCandidates(eligible, query) {
  const qAll = tokens(query);
  const q = [...new Set(qAll)];
  const all = eligible.map(row => {
    const terms = tokens(row.title + " " + row.snippet);
    return { row, counts: bag(terms), len: terms.length, title: tokens(row.title).join(" ") };
  });
  const meanLen = all.reduce((a, x) => a + x.len, 0) / (all.length || 1) || 1;
  const df = new Map(q.map(term => [term, all.reduce((a, x) => a + Number(x.counts.has(term)), 0)]));
  const k1 = 1.2, b = 0.75;
  const exact = qAll.join(" ");
  return all.map(candidate => {
    const bm25 = q.reduce((score, term) => {
      const tf = candidate.counts.get(term) ?? 0;
      const frequency = df.get(term);
      return !tf ? score : score + Math.log1p((all.length - frequency + 0.5) / (frequency + 0.5)) *
        (tf * (k1 + 1) / (tf + k1 * (1 - b + b * candidate.len / meanLen)));
    }, 0);
    return { row: candidate.row, rank: bm25 + (exact && candidate.title === exact ? 1 : 0) };
  }).filter(item => item.rank > 0)
    .sort((a, b) => b.rank - a.rank || byId(a.row, b.row)).map(item => item.row);
}

// Deliberately query-independent within the caller's exact role + place scopes.
// One latest reviewed record per scoped claim; no hidden labels/semantic scores.
export function packetCandidates(eligible) {
  const sorted = [...eligible].sort(compareFresh);
  const seen = new Set();
  return sorted.filter(row => {
    const key = JSON.stringify([...keys.map(k => row.scope[k]), row.claim]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function publicRecord(row) {
  return { id: row.id, claim: row.claim, version: row.version, scope: Object.freeze(Object.fromEntries(keys.map(k => [k, row.scope[k]]))), source: row.source,
    observedOrEffective: row.effective, checked: row.checked, expires: row.expires, title: row.title, snippet: row.snippet };
}
function bytesOf(rows) { return Buffer.byteLength(JSON.stringify(rows), "utf8"); }
function bounded(rows, topK, maxBytes) {
  const selected = [];
  for (const row of rows) {
    if (selected.length >= topK) break;
    const next = publicRecord(row);
    if (bytesOf([...selected, next]) <= maxBytes) selected.push(next);
  }
  const bytes = bytesOf(selected);
  return { ids: selected.map(row => row.id), bytes, roughTokens: Math.ceil(bytes / 4) };
}

// No embedding or model ships here. An independently supplied ranker may
// return only IDs from the eligible set; its scope gate cannot be overridden.
// Do not provide test-only canned ordering as a measured hybrid result.
function pluginCandidates(ranker, eligible, request) {
  const output = ranker(Object.freeze(eligible.map(publicRecord)), Object.freeze({ query: request.query, asOf: request.asOf }));
  assert(Array.isArray(output) && new Set(output).size === output.length, "Plugin must return unique candidate IDs");
  const maps = new Map(eligible.map(row => [row.id, row]));
  assert(output.every(recordId => maps.has(recordId)), "Plugin returned an unadmitted candidate");
  return output.map(recordId => maps.get(recordId));
}

const round = n => Number(n.toFixed(4));
function summary(numbers) {
  if (!numbers.length) return null;
  const ordered = [...numbers].sort((a, b) => a - b);
  return { count: numbers.length, mean: round(numbers.reduce((a, n) => a + n, 0) / numbers.length),
    p50: round(ordered[Math.ceil(ordered.length * 0.5) - 1]), p95: round(ordered[Math.ceil(ordered.length * 0.95) - 1]) };
}

export function retrieve(records, cases, { topK = defaultK, maxBytes = defaultBudget, repeats = 12, plugin } = {}) {
  validateInputs(records, cases);
  assert(Number.isInteger(topK) && topK >= 1 && topK <= 20 && Number.isInteger(maxBytes) && maxBytes >= 2 && maxBytes <= 32000 &&
    Number.isInteger(repeats) && repeats >= 1 && repeats <= 100, "Invalid bound");
  const methods = { bm25: { rank: (eligible, request) => lexicalCandidates(eligible, request.query) }, packet: { rank: packetCandidates } };
  if (plugin) {
    assert(id(plugin.id) && typeof plugin.rank === "function", "Invalid optional ranker");
    methods["plugin_" + plugin.id] = { rank: (eligible, request) => pluginCandidates(plugin.rank, eligible, request) };
  }
  const output = {};
  for (const method of Object.keys(methods)) output[method] = [];
  for (const original of cases) {
    // Project away author-only labels: methods and plugins never receive judge truth.
    const request = { id: original.id, query: original.query, asOf: original.asOf,
      scopes: original.scopes.map(scope => Object.fromEntries(keys.map(key => [key, scope[key]]))) };
    const startGate = performance.now();
    const { eligible } = applicableRecords(records, request);
    const gateMs = performance.now() - startGate;
    for (const [method, { rank }] of Object.entries(methods)) {
      let answer, first;
      const samples = [];
      for (let i = 0; i < repeats; i++) {
        const start = performance.now();
        answer = bounded(rank(eligible, request), topK, maxBytes);
        samples.push(performance.now() - start);
        const serialization = JSON.stringify(answer);
        if (i > 0) assert(serialization === first, "Non-deterministic candidate ordering in repeated harness");
        first = serialization;
      }
      output[method].push({ caseId: request.id, ...answer, eligibleCount: eligible.length,
        gateMs: round(gateMs), rankingAndPayloadMs: summary(samples) });
    }
  }
  return { version, scope: syntheticLabel, inputs: { records: stableHash(records), cases: stableHash(cases) },
    topK, maxBytes, repeats, tokenMethod: "UTF-8 bytes / 4, rounded up; estimate, not a model tokenizer",
    timings: "in-process harness only; gate measured once per case, ranking plus serialization repeated; no remote model or network",
    hybridStatus: plugin ? "plugin supplied by caller; evaluate its provenance separately" : "not run; no local embedding/ranker supplied",
    caseIds: cases.map(c => c.id), recordIds: records.map(r => r.id), methods: output };
}

const ratio = (top, bottom) => bottom ? round(top / bottom) : null;
export function score(run, gold) {
  assert(run?.version === version && run.scope === syntheticLabel && mult(gold) && allUnique(gold), "Invalid run or judge manifest");
  const recordIds = new Set(run.recordIds);
  const labeled = new Map(gold.map(row => [row.id, row]));
  assert(run.caseIds.length === gold.length && run.caseIds.every(caseId => labeled.has(caseId)), "Judge must label exactly the run cases");
  for (const row of gold) {
    const fields = [row.relevant, row.critical, ...unsafeKinds.map(k => row.unsafe?.[k])];
    assert(typeof row.abstain === "boolean" && fields.every(ids => Array.isArray(ids) && new Set(ids).size === ids.length &&
      ids.every(r => recordIds.has(r))), "Bad judge evidence IDs");
    assert(row.critical.every(r => row.relevant.includes(r)) && row.abstain === (row.relevant.length === 0),
      "Critical evidence must be relevant; abstain rows need no relevant evidence");
    const unsafeList = unsafeKinds.flatMap(k => row.unsafe[k]);
    assert(new Set(unsafeList).size === unsafeList.length && unsafeList.every(r => !row.relevant.includes(r)), "Overlapping unsafe judge labels");
  }
  const methods = {};
  for (const [method, rows] of Object.entries(run.methods)) {
    assert(rows.length === run.caseIds.length && new Set(rows.map(r => r.caseId)).size === rows.length, "Invalid method case coverage");
    let returned = 0, hits = 0, relevant = 0, critical = 0, criticalHits = 0, answerable = 0;
    let shouldAbstain = 0, abstained = 0, correctAbstain = 0, falseAbstain = 0, badCases = 0;
    const unsafe = { wrongScope: 0, stale: 0, unsupported: 0 };
    const perCase = rows.map(row => {
      const label = labeled.get(row.caseId);
      assert(label && Array.isArray(row.ids) && new Set(row.ids).size === row.ids.length &&
        row.ids.length <= run.topK && row.ids.every(r => recordIds.has(r)), "Bad candidate list");
      const applicableHits = row.ids.filter(r => label.relevant.includes(r)).length;
      const criticalReturned = row.ids.filter(r => label.critical.includes(r)).length;
      const caseUnsafe = Object.fromEntries(unsafeKinds.map(k => [k, row.ids.filter(r => label.unsafe[k].includes(r)).length]));
      for (const k of unsafeKinds) unsafe[k] += caseUnsafe[k];
      if (Object.values(caseUnsafe).some(Boolean)) badCases++;
      returned += row.ids.length; hits += applicableHits; relevant += label.relevant.length;
      critical += label.critical.length; criticalHits += criticalReturned;
      if (label.abstain) shouldAbstain++; else answerable++;
      if (!row.ids.length) {
        abstained++;
        if (label.abstain) correctAbstain++; else falseAbstain++;
      }
      return { caseId: row.caseId, selected: row.ids, relevant: label.relevant, missingCritical: label.critical.filter(r => !row.ids.includes(r)),
        expectedAbstain: label.abstain, actuallyAbstained: !row.ids.length, unsafe: caseUnsafe };
    });
    methods[method] = {
      answerable, cases: rows.length, returned, relevantHits: hits,
      precisionAtKOnAnswerable: ratio(hits, answerable * run.topK), precisionOfReturned: ratio(hits, returned),
      recall: ratio(hits, relevant), criticalRecall: ratio(criticalHits, critical), criticalHits, criticalExpected: critical,
      unsafeReturned: { ...unsafe, anyRate: ratio(Object.values(unsafe).reduce((a, n) => a + n, 0), returned),
        casesWithUnsafe: badCases, caseRate: ratio(badCases, rows.length) },
      abstention: { actual: abstained, expected: shouldAbstain, correct: correctAbstain,
        falseAbstain, falseAnswer: shouldAbstain - correctAbstain, rate: ratio(abstained, rows.length) },
      payloadBytes: summary(rows.map(row => row.bytes)), roughTokens: summary(rows.map(row => row.roughTokens)),
      gateMs: summary(rows.map(row => row.gateMs)), medianPerCaseRankingAndPayloadMs: summary(rows.map(row => row.rankingAndPayloadMs.p50)),
      perCase,
    };
  }
  return { version, scope: syntheticLabel, runInputs: run.inputs, goldDigest: stableHash(gold),
    topK: run.topK, maxBytes: run.maxBytes, tokenMethod: run.tokenMethod, timings: run.timings, hybridStatus: run.hybridStatus, methods };
}

const here = file => fileURLToPath(new URL(file, import.meta.url));
const json = file => JSON.parse(readFileSync(file, "utf8"));
function cli(argv) {
  const [command, ...files] = argv;
  if (command === "dev" && files.length === 0) {
    const run = retrieve(json(here("dev-records.json")), json(here("dev-cases.json")));
    // Judge manifest is read only after the candidate ordering/payload is frozen.
    console.log(JSON.stringify(score(run, json(here("dev-gold.json"))), null, 2));
  } else if (command === "retrieve" && files.length === 2) {
    console.log(JSON.stringify(retrieve(json(files[0]), json(files[1])), null, 2));
  } else if (command === "score" && files.length === 2) {
    console.log(JSON.stringify(score(json(files[0]), json(files[1])), null, 2));
  } else throw new Error("Use: dev | retrieve <records.json> <cases.json> | score <candidate-run.json> <judge-gold.json>");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { cli(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}