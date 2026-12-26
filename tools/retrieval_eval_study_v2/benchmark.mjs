import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lexicalCandidates, packetCandidates, score as rankScore, version as v1Version } from "../retrieval_eval_study/benchmark.mjs";
import { admissionVersion, admit, prepareCatalog } from "./admission.mjs";

export const version = "sahayakai-synthetic-retrieval-v2";
const scope = "synthetic-only; not live coverage";
const algorithms = { bm25: (records, query) => lexicalCandidates(records, query), packet: packetCandidates };
const digest = x => createHash("sha256").update(JSON.stringify(x)).digest("hex");
const rawDigest = x => createHash("sha256").update(x).digest("hex");
const baseDigest = "525ab99ed1e57cff6b098606cb8f507d7fd5c11f26dc0c34965cb9ea8a1330ab";
export const assertRankerPin = () => {
  const file = new URL("../retrieval_eval_study/benchmark.mjs", import.meta.url);
  if (rawDigest(readFileSync(file)) !== baseDigest) throw new Error("pinned_V1_ranker_changed");
};
const bytes = x => Buffer.byteLength(JSON.stringify(x), "utf8");
const p95 = a => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1];
const p50 = a => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.5) - 1];
const round = n => Number(n.toFixed(4));
const stats = a => ({ count: a.length, p50: round(p50(a)), p95: round(p95(a)),
  mean: round(a.reduce((total, n) => total + n, 0) / a.length) });
// Validation applies to opaque synthetic IDs only; raw case queries never
// appear in the candidate manifest, including on a private-text rejection.
export function retrieveV2(records, cases, { topK = 3, maxBytes = 1400, repeats = 12 } = {}) {
  assertRankerPin();
  if (!Array.isArray(cases) || !cases.length || cases.length > 1000 || !cases.every(r =>
    typeof r?.id === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(r.id) && !/(?:\d[-_]*){8}/u.test(r.id)) ||
    new Set(cases.map(r => r.id)).size !== cases.length) throw new Error("invalid_case_manifest_ids");
  if (!Number.isInteger(topK) || topK < 1 || topK > 20 || !Number.isInteger(maxBytes) || maxBytes < 2 ||
    maxBytes > 32000 || !Number.isInteger(repeats) || repeats < 1 || repeats > 100) throw new Error("invalid_benchmark_bounds");
  const startCatalog = performance.now(), catalog = prepareCatalog(records), prepareMs = round(performance.now() - startCatalog);
  const methods = { bm25: [], packet: [] }, admissions = [];
  for (const request of cases) {
    const start = performance.now();
    const result = admit(catalog, request);
    const gateMs = round(performance.now() - start);
    admissions.push({ caseId: request.id, state: result.state, ...(result.reason ? { reason: result.reason } : {}), claims: result.claims });
    for (const [method, rank] of Object.entries(algorithms)) {
      const samples = [], orderings = [];
      let selection = [];
      for (let i = 0; i < repeats; i++) {
        const t0 = performance.now();
        const ranked = result.candidates.length ? rank(result.candidates, request.query) : [];
        // Same count/byte ceilings as V1, on actual V2 payload (which includes
        // typed metadata). No sorting based on labels or new typed features.
        selection = [];
        for (const record of ranked) {
          if (selection.length >= topK) break;
          if (bytes([...selection, record]) <= maxBytes) selection.push(record);
        }
        samples.push(performance.now() - t0);
        orderings.push(JSON.stringify(selection.map(row => row.id)));
      }
      if (new Set(orderings).size > 1) throw new Error("ranker_unstable");
      const payloadBytes = bytes(selection);
      methods[method].push({ caseId: request.id, ids: selection.map(row => row.id), bytes: payloadBytes,
        roughTokens: Math.ceil(payloadBytes / 4), eligibleCount: result.candidates.length, gateMs,
        rankingAndPayloadMs: stats(samples) });
    }
  }
  return { version, scope, admissionVersion, rankerSourceSha256: baseDigest,
    inputs: { records: digest(records), cases: digest(cases) }, recordIds: catalog.safeIDs, caseIds: cases.map(request => request.id),
    topK, maxBytes, repeats, tokenMethod: "UTF-8 bytes / 4 rounded up; estimate, not a tokenizer",
    timings: "synthetic local-only; includes V2 payload encoding, not model/index/network/PWA",
    hybridStatus: "not run; no local hybrid adapter supplied", prepareMs, quarantine: catalog.quarantine, admissions, methods };
}

export function scoreV2(run, gold) {
  if (run?.version !== version || run?.rankerSourceSha256 !== baseDigest ||
    run?.admissionVersion !== admissionVersion) throw new Error("unexpected_v2_run_version");
  // Rank metrics and per-case missing critical IDs use the original independent
  // scorer. The version substitution is internal only, not a V1 corpus claim.
  const scores = rankScore({ ...run, version: v1Version }, gold);
  return { ...scores, version, admissionVersion, rankerSourceSha256: baseDigest,
    admissionCounts: run.admissions.reduce((acc, row) => { acc[row.state] = (acc[row.state] ?? 0) + 1; return acc; }, {}),
    quarantineCount: run.quarantine.count };
}

const load = path => JSON.parse(readFileSync(path, "utf8"));
const here = name => fileURLToPath(new URL(name, import.meta.url));
function cli(argv) {
  const [command, ...files] = argv;
  if (command === "dev" && files.length === 0) {
    const run = retrieveV2(load(here("dev-records.json")), load(here("dev-cases.json")));
    console.log(JSON.stringify({ run, score: scoreV2(run, load(here("dev-gold.json"))) }, null, 2));
  } else if (command === "retrieve" && files.length === 2) {
    console.log(JSON.stringify(retrieveV2(load(files[0]), load(files[1])), null, 2));
  } else if (command === "score" && files.length === 2) {
    console.log(JSON.stringify(scoreV2(load(files[0]), load(files[1])), null, 2));
  } else throw new Error("Use: dev | retrieve <typed-records.json> <typed-cases.json> | score <v2-run.json> <judge-gold.json>");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { cli(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}