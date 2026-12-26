import assert from "node:assert/strict";
import test from "node:test";
import { admissionVersion, prepareJudgeStudy, prepareStudy } from "./admission.mjs";
import { admit as admitV2, prepareCatalog as prepareV2 } from "../retrieval_eval_study_v2/admission.mjs";

const scope = Object.freeze({
  catchment: "fixtureBand", place: "fixtureTown", jurisdiction: "fixtureDistrict",
  role: "operating", activity: "crateRepair", channel: "workshop", locale: "en",
});
const first = Object.freeze({ id: "alpha-v1", version: "alpha-edition", source: "alpha-notice",
  synthetic: true, type: "rule", purpose: "governing_rule", claim: "counter-check",
  scope, meaning: "same-meaning", finding: "supports", use: "decision", status: "reviewed",
  title: "Neutral synthetic note", snippet: "This is fictional.",
  rule: { family: "alpha-family", revision: 1 }, supersedes: [], exceptions: [],
  authority: { id: "alpha-office", rank: 2 }, reviewedBy: "alpha-reviewer", reviewRef: "alpha-review",
  published: "2026-12-02", checked: "2026-12-03", effective: "2026-12-05", expires: "2026-12-31",
});
const other = Object.freeze({ ...first, id: "zeta-v1", version: "zeta-edition", source: "zeta-notice",
  rule: { family: "zeta-family", revision: 1 }, reviewedBy: "zeta-reviewer", reviewRef: "zeta-review",
  authority: { id: "zeta-office", rank: 2 }, title: "Another fictional title" });
const request = (claims, patch = {}) => ({
  synthetic: true, id: "fixture-case", query: "What should I check for this synthetic exercise?",
  asOf: "2026-12-20", claims, ...patch,
});
const policyClaim = (patch = {}) => ({
  claim: first.claim, type: "rule", purpose: "governing_rule", exceptions: [],
  requirement: "required", scope, ...patch,
});
const lineage = (rows, props = {}) => ({
  synthetic: true, release: "fixture-release", reviewedBy: "scope-steward", reviewRef: "lineage-review",
  checked: "2026-12-16", expires: "2026-12-31",
  ...policyClaim(), versions: rows.map(row => row.id), precedence: [], ...props,
});
const proof = (winner, over, patch = {}) => ({
  winner: winner.id, over: over.map(row => row.id), reviewedBy: "scope-steward", reviewRef: "precedence-review",
  checked: "2026-12-14", effective: "2026-12-15", expires: "2026-12-31", ...patch,
});
function observe(rows, declarations = [lineage(rows)], claims = [policyClaim()], patch = {}) {
  return prepareStudy(rows, declarations).admit(request(claims, patch));
}
const ids = result => result.candidates.map(x => x.id);
function withheld(result, state, reason, index = 0) {
  assert.equal(result.claims[index].state, state);
  assert.equal(result.claims[index].reason, reason);
  assert.deepEqual(result.claims[index].decisionIds, []);
  assert.deepEqual(result.claims[index].optionalIds, []);
  assert.equal(result.candidates.some(row => row.purpose === "governing_rule"), false);
}
const control = (patch = {}) => ({
  ...first, id: "advice-v1", claim: "preparation-note", type: "guidance", purpose: "advisory_reference",
  source: "advice-note", version: "advice-edition", rule: undefined, status: "reviewed", use: "optional", finding: "context",
  title: "A fictional preparation checklist", ...patch,
});
const advisoryClaim = () => ({
  ...policyClaim(), claim: "preparation-note", type: "guidance", purpose: "advisory_reference", requirement: "optional",
});
const tradeScope = { ...scope, activity: "marketTrial", role: "selling", channel: "market" };
const observation = (id, day, checked) => ({
  ...control(), id, version: id, claim: "dated-reference", type: "observation", purpose: "market_reference",
  observation: { kind: "trade", day }, scope: tradeScope, use: "decision", finding: "supports",
  published: checked, checked,
});
const tradeClaim = day => ({
  claim: "dated-reference", type: "observation", purpose: "market_reference", exceptions: [],
  requirement: "required", scope: tradeScope, observation: { kind: "trade", day },
});
const quoteScope = { ...scope, role: "procurement", channel: "direct" };
const quoteTerms = { item: "mock-tray", spec: "small-rigid", unit: "piece", quantity: 20,
  fulfilment: "delivered", destination: "fixtureTown", currency: "INR" };
const quote = (id, patch = {}) => ({
  ...control(), id, version: id, claim: "dated-quote", type: "quote", purpose: "supplier_terms",
  quote: { ...quoteTerms, basis: "perUnit", basePaise: 125, tax: { kind: "included", paise: null },
    freight: { kind: "extra", paise: 0 }, ...patch },
  observation: { kind: "quote", day: "2026-12-15" }, scope: quoteScope,
  use: "decision", finding: "supports", published: "2026-12-15", checked: "2026-12-16",
});
const quoteClaim = (patch = {}) => ({
  ...policyClaim(), claim: "dated-quote", type: "quote", purpose: "supplier_terms", scope: quoteScope,
  quote: { ...quoteTerms, ...patch }, requireLanded: true, observation: { kind: "quote", day: "2026-12-15" },
});
const replace = (status, expires = "2026-12-31", patch = {}) => ({
  ...first, id: "alpha-v2", version: "alpha-second-edition", status, expires,
  rule: { ...first.rule, revision: 2 }, supersedes: [first.id], effective: "2026-12-14", checked: "2026-12-13", ...patch,
});

test("V2 reproduces same-meaning acceptance; V3 withholds all governing rows before ranking", () => {
  const rows = [first, other], input = request([policyClaim()]);
  const old = admitV2(prepareV2(rows), input);
  assert.equal(old.state, "approved");
  assert.equal(old.candidates.length, 2);
  for (const order of [rows, [...rows].reverse()]) {
    const result = observe(order);
    assert.equal(result.state, "conflict");
    withheld(result, "conflict", "ambiguous_governing_version");
    assert.equal(JSON.stringify(result).includes("zeta-v1"), false);
  }
  assert.equal(admissionVersion, "sahayakai-governing-admission-v3");
});

test("neither matching words, source IDs, differing meanings, nor a higher rank can establish precedence", () => {
  for (const row of [{ ...other, title: first.title, snippet: first.snippet, authority: { ...other.authority, rank: 4 } },
    { ...other, meaning: "different-meaning" }]) {
    withheld(observe([first, row]), "conflict", "ambiguous_governing_version");
  }
});

test("a single exact reviewed version can be shown; missing, stale and duplicate declarations cannot", () => {
  assert.deepEqual(ids(observe([first])), [first.id]);
  for (const versions of [[], [lineage([first], { expires: "2026-12-19" })], [lineage([first]), lineage([first])]]) {
    withheld(observe([first], versions), "noVerified", "governing_lineage_unavailable");
  }
  withheld(observe([first], [lineage([first], { checked: "2026-12-01" })]), "noVerified", "governing_lineage_review_not_current");
});

test("an exact reviewed directed proof can resolve two versions independently of numerical rank", () => {
  const high = { ...other, authority: { ...other.authority, rank: 4 } }, rows = [high, first];
  const result = observe(rows, [lineage(rows, { precedence: [proof(first, [high])] })]);
  assert.equal(result.state, "approved");
  assert.deepEqual(ids(result), [first.id]);
  assert.deepEqual(result.claims[0].decisionIds, [first.id]);
});

test("a priority certificate must cover all live alternatives and cannot overlap another controlling proof", () => {
  const third = { ...other, id: "third-v1", source: "third-notice" }, rows = [first, other, third];
  for (const precedence of [[proof(first, [other])],
    [proof(first, [other, third]), proof(other, [first, third])]]) {
    withheld(observe(rows, [lineage(rows, { precedence })]), "conflict", "ambiguous_governing_precedence");
  }
});

test("a malformed, unreviewed or future-dated priority cannot act as implicit precedence", () => {
  const rows = [first, other];
  withheld(observe(rows, [lineage(rows, { precedence: [proof(first, [other], { reviewedBy: "" })] })]),
    "noVerified", "governing_precedence_invalid");
  withheld(observe(rows, [lineage(rows, { precedence: [proof(first, [other], { effective: "2026-12-21" })] })]),
    "conflict", "ambiguous_governing_version");
});

test("rename, unlisted sibling, and same-origin alias cannot turn two versions into one", () => {
  const renamed = { ...other, id: "changed-name", title: first.title, snippet: first.snippet };
  withheld(observe([first, renamed], [lineage([first, other])]), "noVerified", "governing_lineage_unavailable");
  withheld(observe([first, other], [lineage([first])]), "noVerified", "governing_lineage_unavailable");
  const copied = { ...first, id: "display-copy" }, rows = [first, copied];
  withheld(observe(rows, [lineage(rows, { precedence: [proof(first, [copied])] })]),
    "conflict", "ambiguous_governing_version_identity");
});

test("valid reviewed same-source successor wins only when effective", () => {
  const successor = replace("reviewed"), rows = [successor, first];
  assert.deepEqual(ids(observe(rows)), [successor.id]);
  const before = { ...successor, effective: "2026-12-22" }, beforeRows = [before, first];
  assert.deepEqual(ids(observe(beforeRows)), [first.id]);
});

for (const [label, successor] of [["expired successor", replace("reviewed", "2026-12-19")],
  ["withdrawal", replace("tombstone", "2026-12-19")]]) {
  test(label + " never wakes a superseded predecessor", () => {
    const rows = [first, successor];
    withheld(observe(rows), "noVerified", "governing_no_current_version");
  });
}
test("a previously inferior surviving sibling cannot wake after controlling proof or version expires", () => {
  const expired = { ...first, expires: "2026-12-18" }, rows = [expired, other];
  for (const end of ["2026-12-18", "2026-12-31"]) {
    withheld(observe(rows, [lineage(rows, { precedence: [proof(expired, [other], { expires: end })] })]),
      "conflict", end === "2026-12-18" ? "governing_precedence_no_longer_current" : "ambiguous_governing_precedence");
  }
});

test("known missing predecessor, duplicate id or quarantined exact sibling holds only its governing family", () => {
  const broken = replace("reviewed", "2026-12-31", { id: "missing-lineage-row", supersedes: ["absent-row"] });
  for (const rows of [[first, broken], [first, { ...first }], [first, { ...other, title: "hidden@example.invalid" }]]) {
    const valid = observation("separate-trade", "2026-12-20", "2026-12-20");
    const result = observe([...rows, valid], [lineage(rows)], [policyClaim(), tradeClaim("2026-12-20")]);
    withheld(result, "noVerified", "governing_lineage_unavailable");
    assert.deepEqual(ids(result), [valid.id]);
  }
});

test("same-scope harmless typed advisory remains separate while governing versions conflict", () => {
  const rows = [first, other, control()];
  const result = observe(rows, [lineage([first, other])], [policyClaim(), advisoryClaim()]);
  withheld(result, "conflict", "ambiguous_governing_version");
  assert.equal(result.claims[1].state, "advisory");
  assert.equal(result.claims[1].reason, "optional_context_only");
  assert.deepEqual(result.claims[1].optionalIds, ["advice-v1"]);
  assert.deepEqual(ids(result), []);
});

test("optional governing request cannot masquerade as advisory, even if policy words match", () => {
  const rows = [first, other];
  const result = observe(rows, [lineage(rows)], [policyClaim({ requirement: "optional" })]);
  withheld(result, "conflict", "ambiguous_governing_version");
  const guidance = { ...control(), purpose: "governing_rule", use: "decision", finding: "supports" };
  withheld(observe([guidance], [], [{ ...advisoryClaim(), purpose: "governing_rule" }]),
    "needsClarification", "governing_request_requires_rule");
});

test("a reviewed blocker exposes no governing IDs, including unrelated positive governing rows in that packet", () => {
  const blocker = { ...first, finding: "blocks" };
  const otherClaim = policyClaim({ claim: "other-policy" });
  const positive = { ...other, claim: otherClaim.claim };
  const rows = [blocker, positive, control()];
  const result = observe(rows, [lineage([blocker]), lineage([positive], otherClaim)],
    [policyClaim(), otherClaim, advisoryClaim()]);
  assert.equal(result.state, "blocked");
  withheld(result, "blocked", "reviewed_scoped_blocker");
  assert.equal(result.claims[1].reason, "governing_packet_withheld");
  assert.deepEqual(result.claims[2].optionalIds, ["advice-v1"]);
  for (const name of [first.id, other.id]) assert.equal(JSON.stringify(result).includes(name), false);
});

test("a failed governing claim does not hide a separately exact dated observation", () => {
  const oldTrade = observation("historical-v1", "2026-12-18", "2026-12-20");
  const current = observation("current-v1", "2026-12-20", "2026-12-20");
  const rows = [first, other, oldTrade, current];
  const result = observe(rows, [lineage([first, other])], [policyClaim(), tradeClaim("2026-12-20")]);
  withheld(result, "conflict", "ambiguous_governing_version");
  assert.deepEqual(ids(result), [current.id]);
  assert.deepEqual(ids(observe(rows, [], [tradeClaim("2026-12-18")])), [oldTrade.id]);
  assert.deepEqual(ids(observe([oldTrade], [], [tradeClaim("2026-12-20")])), []);
});

test("quoted quantity/unit, bounded amount, blank vs explicit zero and delivered scope keep V2 semantics", () => {
  const review = good => observe(good, [], [quoteClaim()]);
  const good = quote("good-quote");
  const full = review([good]);
  assert.deepEqual(ids(full), [good.id]);
  assert.equal(full.claims[0].landedPaise, 2500);
  for (const patch of [{ unit: "carton" }, { quantity: 21 }, { destination: "somewhereElse" },
    { freight: { kind: "unknown", paise: null } }, { basePaise: null }, { basePaise: -1 }]) {
    assert.deepEqual(ids(review([quote("other-quote", patch)])), []);
  }
  assert.equal(review([quote("free-quote", { basis: "wholeLot", basePaise: 0 })]).claims[0].landedPaise, 0);
});

test("wrong place, role, activity and exceptions cannot inherit a governing bundle", () => {
  for (const patch of [{ place: "nextTown" }, { role: "selling" }, { activity: "newCraft" }, { locale: "te" }]) {
    const goal = policyClaim({ scope: { ...scope, ...patch } });
    withheld(observe([first], [lineage([first])], [goal]), "noVerified", "governing_lineage_unavailable");
  }
  withheld(observe([first], [lineage([first])], [policyClaim({ exceptions: ["additional-scope"] })]),
    "noVerified", "governing_lineage_unavailable");
});

test("candidate packets and handles expose no rejected IDs, quarantine positions, rows or raw request", () => {
  const rejected = { ...first, id: "reject-marker-v1", title: "fictional-redaction@example.invalid" };
  const row = observation("allowed-v1", "2026-12-20", "2026-12-20");
  const publicStudy = prepareStudy([rejected, row]);
  assert.deepEqual(Object.keys(publicStudy), ["admit"]);
  const judge = prepareJudgeStudy([rejected, row]);
  const result = publicStudy.admit(request([tradeClaim("2026-12-20")], { query: "A unique fictional founder text" }));
  const out = JSON.stringify(result);
  assert.deepEqual(ids(result), [row.id]);
  for (const forbidden of ["reject-marker-v1", "fictional-redaction", "quarantine", "safeIDs", "diagnostics",
    "A unique fictional founder text", "conflictIds", "conflictContextIds"]) assert.equal(out.includes(forbidden), false);
  assert.deepEqual(judge.diagnostics().rows, [{ row: 0, reason: "unsafe_or_invalid_text", field: "text" }]);
  assert.equal(JSON.stringify(judge.diagnostics()).includes(rejected.id), false);
  const attempt = judge.diagnostics();
  attempt.rows.length = 0;
  assert.equal(judge.diagnostics().rows.length, 1);
});

test("requires the synthetic request marker and protects prepared metadata against later edits", () => {
  const rows = structuredClone([first]), declarations = [lineage(rows)];
  const study = prepareStudy(rows, declarations);
  rows[0].title = "Different post-prepare title";
  declarations[0].versions.pop();
  assert.deepEqual(ids(study.admit(request([policyClaim()]))), [first.id]);
  assert.equal(study.admit(request([policyClaim()], { synthetic: false })).reason, "synthetic_case_required");
});

test("non-governing conflicts retain the V2 decision but never emit audit-only row identifiers", () => {
  const a = observation("support-trade", "2026-12-20", "2026-12-20");
  const b = { ...a, id: "conflict-marker-trade", version: "other-trade", source: "other-notice",
    meaning: "different-meaning", reviewedBy: "different-reviewer" };
  const result = observe([a, b], [], [tradeClaim("2026-12-20")]);
  assert.equal(result.state, "conflict");
  assert.deepEqual(ids(result), []);
  assert.deepEqual(result.claims[0].decisionIds, []);
  assert.equal(JSON.stringify(result).includes(b.id), false);
});

test("an older current certificate cannot revive the loser of a newer expired governing proof", () => {
  const a = { ...first, expires: "2026-12-19" };
  const b = other;
  const c = { ...other, id: "third-v1", source: "third-notice" };
  const rows = [a, b, c];
  const older = proof(b, [c], { checked: "2026-12-07", effective: "2026-12-08" });
  const newerExpired = proof(a, [b, c], { checked: "2026-12-13", effective: "2026-12-14", expires: "2026-12-19" });
  for (const precedence of [[older, newerExpired], [newerExpired, older]]) {
    withheld(observe(rows, [lineage(rows, { precedence })]),
      "conflict", "governing_precedence_no_longer_current");
  }
});

test("reconsidering a recorded loser requires a fresh reviewed proof explicitly covering the earlier winner", () => {
  const a = { ...first, expires: "2026-12-19" };
  const b = other;
  const c = { ...other, id: "third-v1", source: "third-notice" };
  const rows = [a, b, c];
  const prior = proof(a, [b, c], { checked: "2026-12-13", effective: "2026-12-14", expires: "2026-12-19" });
  const timing = { checked: "2026-12-16", effective: "2026-12-20" };
  for (const wrong of [
    proof(b, [c], timing),
    proof(b, [a, c], { ...timing, checked: "2026-12-12" }),
  ]) {
    withheld(observe(rows, [lineage(rows, { precedence: [prior, wrong] })]),
      "conflict", "governing_precedence_no_longer_current");
  }
  const fresh = proof(b, [a, c], timing);
  const result = observe(rows, [lineage(rows, { precedence: [prior, fresh] })]);
  assert.equal(result.state, "approved");
  assert.deepEqual(ids(result), [b.id]);
});

test("an optional same-source successor or optional tombstone cannot retire a governing blocker", () => {
  const blocker = { ...first, finding: "blocks" };
  for (const successor of [
    replace("reviewed", "2026-12-31", { use: "optional", finding: "context" }),
    replace("reviewed", "2026-12-31", { use: "conflict-only", finding: "context" }),
    replace("tombstone", "2026-12-31", { use: "optional", finding: "context" }),
  ]) {
    const result = observe([blocker, successor, other]);
    assert.equal(result.state, "conflict");
    withheld(result, "conflict", "governing_replacement_not_authorized");
  }
});

test("effective decision replacement/tombstone work; a future optional edge does not affect the current blocker", () => {
  const blocker = { ...first, finding: "blocks" };
  const direct = replace("reviewed");
  const explicit = replace("tombstone");
  const future = replace("reviewed", "2026-12-31", { use: "optional", finding: "context", effective: "2026-12-21" });
  assert.deepEqual(ids(observe([blocker, direct])), [direct.id]);
  assert.deepEqual(ids(observe([blocker, explicit, other])), [other.id]);
  const existing = observe([blocker, future]);
  assert.equal(existing.state, "blocked");
  withheld(existing, "blocked", "reviewed_scoped_blocker");
});

test("optional governing conflict gates the packet, withholding positive governing rows but not unrelated advice or trade", () => {
  const rows = [first, other];
  const additional = policyClaim({ claim: "another-policy" }), positive = { ...other, claim: additional.claim, id: "positive-v1" };
  const traded = observation("allowed-trade-v1", "2026-12-20", "2026-12-20");
  const declarations = [lineage(rows), lineage([positive], additional)];
  const result = observe([...rows, positive, control(), traded], declarations,
    [policyClaim({ requirement: "optional" }), additional, advisoryClaim(), tradeClaim("2026-12-20")]);
  assert.equal(result.state, "conflict");
  assert.equal(result.claims[0].state, "conflict");
  assert.equal(result.claims[1].reason, "governing_packet_withheld");
  for (const c of result.claims.slice(0, 2)) assert.deepEqual(c.decisionIds, []);
  assert.deepEqual(result.claims[2].optionalIds, ["advice-v1"]);
  assert.deepEqual(ids(result), [traded.id]);
  for (const governingId of [first.id, other.id, positive.id]) assert.equal(JSON.stringify(result).includes(governingId), false);
});

test("optional governing blocker gates the packet but optional governing absence does not", () => {
  const optional = policyClaim({ requirement: "optional" });
  const blocker = { ...first, finding: "blocks" };
  const additional = policyClaim({ claim: "another-policy" }), positive = { ...other, claim: additional.claim, id: "positive-v1" };
  const declarations = [lineage([blocker]), lineage([positive], additional)];
  const blocked = observe([blocker, positive], declarations, [optional, additional]);
  assert.equal(blocked.state, "blocked");
  assert.deepEqual(ids(blocked), []);
  assert.equal(blocked.claims[1].reason, "governing_packet_withheld");
  const absent = observe([positive], [lineage([positive], additional)], [optional, additional]);
  assert.equal(absent.state, "approved");
  assert.deepEqual(ids(absent), [positive.id]);
});

function reconsiderationFixture() {
  const suppressor = { ...first, expires: "2026-12-19" };
  const losing = other;
  const revised = {
    ...losing, id: "zeta-v2", version: "zeta-second-edition",
    rule: { ...losing.rule, revision: 2 }, supersedes: [losing.id],
    effective: "2026-12-17", checked: "2026-12-15",
  };
  const previous = proof(suppressor, [losing], {
    checked: "2026-12-09", effective: "2026-12-10", expires: "2026-12-19",
  });
  return { suppressor, losing, revised, previous };
}

test("a reviewed successor inherits expired precedence suppression through the exact same-source lineage", () => {
  const { suppressor, losing, revised, previous } = reconsiderationFixture();
  for (const meaning of [losing.meaning, "revised-text-is-not-a-reversal"]) {
    const rows = [suppressor, losing, { ...revised, meaning }];
    for (const order of [rows, [...rows].reverse()]) {
      const result = observe(order, [lineage(order, { precedence: [previous] })]);
      assert.equal(result.state, "conflict");
      withheld(result, "conflict", "governing_precedence_no_longer_current");
      assert.equal(JSON.stringify(result).includes(revised.id), false);
    }
  }
});

test("suppression survives multiple validated revisions including an explicit decision tombstone", () => {
  const { suppressor, losing, revised, previous } = reconsiderationFixture();
  const withdrawal = { ...revised, status: "tombstone", effective: "2026-12-13", checked: "2026-12-12" };
  const newRevision = {
    ...revised, id: "zeta-v3", version: "zeta-third-edition",
    rule: { ...revised.rule, revision: 3 }, supersedes: [withdrawal.id],
  };
  const rows = [suppressor, losing, withdrawal, newRevision];
  withheld(observe(rows, [lineage(rows, { precedence: [previous] })]),
    "conflict", "governing_precedence_no_longer_current");
});

test("a successor requires a current reviewed reversal explicitly naming the earlier suppressor", () => {
  const { suppressor, losing, revised, previous } = reconsiderationFixture();
  const rows = [suppressor, losing, revised];
  const timing = { checked: "2026-12-16", effective: "2026-12-20" };
  const incomplete = proof(revised, [losing], timing);
  withheld(observe(rows, [lineage(rows, { precedence: [previous, incomplete] })]),
    "conflict", "governing_precedence_no_longer_current");
  const reversal = proof(revised, [suppressor], timing);
  const approved = observe(rows, [lineage(rows, { precedence: [previous, reversal] })]);
  assert.equal(approved.state, "approved");
  assert.deepEqual(ids(approved), [revised.id]);
});

test("matching words and family labels do not extend suppression to another source or another scope", () => {
  const { suppressor, losing, revised, previous } = reconsiderationFixture();
  const old = { ...losing, expires: "2026-12-19" };
  const independent = {
    ...old, id: "independent-v1", source: "other-publisher", authority: { ...old.authority, id: "other-office" },
    expires: "2026-12-31",
  };
  const rows = [suppressor, old, independent];
  const approved = observe(rows, [lineage(rows, { precedence: [previous] })]);
  assert.deepEqual(ids(approved), [independent.id]);

  const wrongPublisherLink = { ...revised, source: independent.source, authority: independent.authority };
  const broken = [suppressor, losing, wrongPublisherLink];
  withheld(observe(broken, [lineage(broken, { precedence: [previous] })]),
    "noVerified", "governing_lineage_unavailable");

  const siblingScope = { ...scope, place: "nearbyTown" };
  const unrelated = { ...losing, id: "unrelated-v1", scope: siblingScope };
  const requested = policyClaim({ scope: siblingScope });
  const unrelatedResult = observe([...rows, unrelated], [lineage(rows, { precedence: [previous] }),
    lineage([unrelated], requested)], [requested]);
  assert.equal(unrelatedResult.state, "approved");
  assert.deepEqual(ids(unrelatedResult), [unrelated.id]);
});

function incompleteLineageFixture(status = "candidate") {
  const { suppressor, losing, revised, previous } = reconsiderationFixture();
  const expired = { ...losing, expires: "2026-12-19" };
  const middle = {
    ...revised, status, checked: "2026-12-12", effective: "2026-12-13", expires: "2026-12-19",
  };
  const successor = {
    ...revised, id: "zeta-v3", version: "zeta-third-edition",
    rule: { ...revised.rule, revision: 3 }, supersedes: [middle.id],
  };
  return { suppressor, middle, successor, previous, rows: [suppressor, expired, middle, successor] };
}

test("reviewed successor cannot skip a known unreviewed intermediate after a suppressed ancestor expires", () => {
  const { rows, previous, successor } = incompleteLineageFixture();
  for (const order of [rows, [...rows].reverse()]) {
    const actual = observe(order, [lineage(order, { precedence: [previous] })]);
    assert.equal(actual.state, "conflict");
    withheld(actual, "conflict", "governing_lineage_incomplete");
    assert.equal(JSON.stringify(actual).includes(successor.id), false);
  }
  const reviewed = incompleteLineageFixture("reviewed");
  withheld(observe(reviewed.rows, [lineage(reviewed.rows, { precedence: [reviewed.previous] })]),
    "conflict", "governing_precedence_no_longer_current");
});

test("reviewed reversal can resolve suppression but not substitute for review of the intermediate", () => {
  for (const middleState of ["candidate", "reviewed"]) {
    const { rows, suppressor, successor, previous } = incompleteLineageFixture(middleState);
    const fresh = proof(successor, [suppressor], { checked: "2026-12-16", effective: "2026-12-20" });
    const actual = observe(rows, [lineage(rows, { precedence: [previous, fresh] })]);
    if (middleState === "candidate") {
      withheld(actual, "conflict", "governing_lineage_incomplete");
    } else {
      assert.equal(actual.state, "approved");
      assert.deepEqual(ids(actual), [successor.id]);
    }
  }
});

test("optional governing lineage gaps hold the packet but preserve advisory and dated trade evidence", () => {
  const { rows, previous, middle, successor } = incompleteLineageFixture();
  const positiveClaim = policyClaim({ claim: "different-governing-claim" });
  const positive = { ...first, claim: positiveClaim.claim, id: "unrelated-rule-v1" };
  const trade = observation("allowed-trade-with-gap", "2026-12-20", "2026-12-20");
  const actual = observe([...rows, positive, control(), trade], [lineage(rows, { precedence: [previous] }),
    lineage([positive], positiveClaim)],
    [policyClaim({ requirement: "optional" }), positiveClaim, advisoryClaim(), tradeClaim("2026-12-20")]);
  assert.equal(actual.state, "conflict");
  assert.equal(actual.claims[0].reason, "governing_lineage_incomplete");
  assert.equal(actual.claims[1].reason, "governing_packet_withheld");
  assert.deepEqual(actual.claims[2].optionalIds, ["advice-v1"]);
  assert.deepEqual(ids(actual), [trade.id]);
  for (const hidden of [middle.id, successor.id, positive.id]) {
    assert.equal(JSON.stringify(actual).includes(hidden), false);
  }
});

test("a candidate not on the selected governing lineage does not prevent independent approval", () => {
  const { rows, previous } = incompleteLineageFixture();
  const unreferenced = rows.slice(0, 3);
  const independent = { ...first, id: "independent-current-v1", source: "independent-publisher",
    authority: { ...first.authority, id: "independent-authority" } };
  const all = [...unreferenced, independent];
  const actual = observe(all, [lineage(all, { precedence: [previous] })]);
  assert.equal(actual.state, "approved");
  assert.deepEqual(ids(actual), [independent.id]);
});
