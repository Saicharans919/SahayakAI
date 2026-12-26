import { admit as admitV2, civilDay, prepareCatalog } from "../retrieval_eval_study_v2/admission.mjs";

export const admissionVersion = "sahayakai-governing-admission-v3";
const governing = "governing_rule";
const scopeKeys = ["catchment", "place", "jurisdiction", "role", "activity", "channel", "locale"];
const plain = x => x !== null && typeof x === "object" &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const opaque = x => typeof x === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(x);
const list = (xs, max) => Array.isArray(xs) && xs.length <= max &&
  xs.every(opaque) && new Set(xs).size === xs.length;
const familyKey = x => plain(x) && x.type === "rule" && x.purpose === governing &&
  opaque(x.claim) && plain(x.scope) && scopeKeys.every(k => opaque(x.scope[k])) && list(x.exceptions, 12)
  ? JSON.stringify([x.claim, ...scopeKeys.map(k => x.scope[k]), [...x.exceptions].sort()])
  : null;
const knownAt = (x, d) => x.published <= d && x.checked <= d && x.effective <= d;

function hold(claim, state, reason) {
  return { summary: { claim: claim.claim, required: claim.requirement !== "optional", state, reason,
    decisionIds: [], optionalIds: [] }, candidates: [] };
}

function reviewedAt(x, d) {
  return civilDay(x.checked) && civilDay(x.effective) && civilDay(x.expires) &&
    x.checked <= x.expires && x.effective <= x.expires && x.checked <= d && x.effective <= d;
}

function inventory(request, register, key) {
  const declarations = register.lineages.get(key) ?? [];
  if (declarations.length !== 1) return null;
  const lineage = declarations[0], d = request.asOf;
  if (lineage.synthetic !== true || !opaque(lineage.release) || !opaque(lineage.reviewedBy) ||
      !opaque(lineage.reviewRef) || !civilDay(lineage.checked) || !civilDay(lineage.expires) ||
      lineage.checked > d || d > lineage.expires || !list(lineage.versions, 3000) ||
      !lineage.versions.length || !Array.isArray(lineage.precedence) || lineage.precedence.length > 3000) return null;

  // Compare the steward inventory against raw matching rows as well as V2's
  // clean rows. Quarantining one exact sibling may not silently create a winner.
  const raw = register.rawFamilies.get(key) ?? [];
  const declared = new Set(lineage.versions);
  if (raw.length !== declared.size || raw.some(row => !declared.has(row.id))) return null;
  const rows = lineage.versions.map(id => register.byId.get(id));
  if (rows.some(row => row === undefined || familyKey(row) !== key)) return null;
  return { rows, precedence: lineage.precedence, checked: lineage.checked };
}

function chooseGoverning(request, claim, register) {
  if (claim.type !== "rule") return hold(claim, "needsClarification", "governing_request_requires_rule");
  const data = inventory(request, register, familyKey(claim));
  if (!data) return hold(claim, "noVerified", "governing_lineage_unavailable");
  const { rows, precedence, checked } = data, d = request.asOf;
  if (rows.some(row => row.checked > checked)) {
    return hold(claim, "noVerified", "governing_lineage_review_not_current");
  }

  const revisionAliases = new Set(), versionAliases = new Set();
  for (const row of rows) {
    const origin = [row.authority.id, row.source, row.rule.family];
    const revision = JSON.stringify([...origin, row.rule.revision]);
    const version = JSON.stringify([...origin, row.version]);
    if (revisionAliases.has(revision) || versionAliases.has(version)) {
      return hold(claim, "conflict", "ambiguous_governing_version_identity");
    }
    revisionAliases.add(revision);
    versionAliases.add(version);
  }

  const ruleRows = new Map(rows.filter(row => row.use === "decision" && row.status === "reviewed")
    .map(row => [row.id, row]));
  function proofOk(p) {
    const win = plain(p) ? ruleRows.get(p.winner) : null;
    return !!win && opaque(p.reviewedBy) && opaque(p.reviewRef) &&
      list(p.over, 3000) && p.over.length > 0 && p.over.every(id => id !== p.winner && ruleRows.has(id)) &&
      civilDay(p.checked) && civilDay(p.effective) && civilDay(p.expires) &&
      p.effective <= p.expires && p.checked <= p.expires && p.checked <= checked &&
      [win, ...p.over.map(id => ruleRows.get(id))].every(row => row.checked <= p.checked);
  }
  if (precedence.some(p => !proofOk(p))) return hold(claim, "noVerified", "governing_precedence_invalid");

  const history = rows.filter(row => row.status !== "candidate" && knownAt(row, d));
  const knownIds = new Set(history.map(row => row.id));
  // V2 validates same-source lineage, not the governing capability of an edge.
  // Replacing or withdrawing a reviewed governing version must itself be a
  // reviewed decision edge (a decision tombstone is an explicit withdrawal).
  if (history.some(row => row.use !== "decision" && row.supersedes.some(id => ruleRows.has(id)))) {
    return hold(claim, "conflict", "governing_replacement_not_authorized");
  }
  const retired = new Set(history.flatMap(row => row.supersedes));
  const live = history.filter(row => row.status === "reviewed" && row.use === "decision" &&
    d <= row.expires && !retired.has(row.id));
  if (!live.length) return hold(claim, "noVerified", "governing_no_current_version");

  const knownProofs = precedence.filter(p => p.checked <= d && p.effective <= d && knownIds.has(p.winner));
  const current = knownProofs.filter(p => reviewedAt(p, d) && d <= p.expires);
  const eligible = current.filter(p => live.some(r => r.id === p.winner));
  const proof = eligible.length === 1 ? eligible[0] : null;
  // Multiple concurrent certificates or a certificate naming an unavailable
  // version cannot authorize an unmentioned survivor.
  if (current.length && (current.length !== 1 || !proof ||
      live.some(r => r.id !== proof.winner && !proof.over.includes(r.id)))) {
    return hold(claim, "conflict", "ambiguous_governing_precedence");
  }
  if (!proof && live.length > 1) return hold(claim, "conflict", "ambiguous_governing_version");
  const winner = proof ? live.find(r => r.id === proof.winner) : live[0];
  // V2 validates the shape and same-source links. The selected governing
  // version still needs a continuous reviewed decision lineage. A candidate
  // intermediate cannot be skipped, even when independent precedence exists.
  const governingHistory = new Map(history.filter(row => row.use === "decision").map(row => [row.id, row]));
  const predecessorIds = new Set([winner.id]), lineage = [winner];
  for (let i = 0; i < lineage.length; i++) {
    for (const id of lineage[i].supersedes) {
      if (predecessorIds.has(id)) continue;
      const predecessor = governingHistory.get(id);
      if (!predecessor) return hold(claim, "conflict", "governing_lineage_incomplete");
      predecessorIds.add(id);
      lineage.push(predecessor);
    }
  }
  // An older still-live certificate cannot revive a loser, directly or by
  // revision. A current reversal must explicitly name the earlier winner.
  if (knownProofs.some(prior => prior.over.some(id => predecessorIds.has(id)) &&
      !(proof && proof.over.includes(prior.winner) &&
        proof.effective > prior.effective && proof.checked >= prior.checked))) {
    return hold(claim, "conflict", "governing_precedence_no_longer_current");
  }

  // Delegate the public view and existing rule semantics to V2 only after
  // resolving the complete family. The winner is not permission to act.
  const result = admitV2({ rows: [winner] }, { ...request, claims: [{ ...claim, requirement: "required" }] });
  const selected = result.claims[0];
  if (selected.state === "blocked") return hold(claim, "blocked", selected.reason);
  if (claim.requirement === "optional") return hold(claim, selected.state, "optional_governing_reference_only");
  return { summary: publicClaim(selected), candidates: result.candidates };
}

function publicClaim(x) {
  return { ...(typeof x.claim === "string" ? { claim: x.claim } : {}), required: x.required,
    state: x.state, reason: x.reason, decisionIds: [...x.decisionIds], optionalIds: [...x.optionalIds],
    ...(Number.isSafeInteger(x.landedPaise) ? { landedPaise: x.landedPaise } : {}) };
}

function aggregate(parts) {
  const required = parts.filter(x => x.summary.required);
  const states = new Set(required.map(x => x.summary.state));
  for (const { control, summary } of parts) {
    // Optionality permits absence, not an unresolved claim of governing force.
    if (control && (summary.state === "blocked" || summary.state === "conflict")) states.add(summary.state);
  }
  return states.has("conflict") ? "conflict" : states.has("blocked") ? "blocked"
    : states.has("needsClarification") ? "needsClarification"
    : states.has("noVerified") || !required.length ? "noVerified" : "approved";
}

function publicAdmission(register, request) {
  if (!plain(request) || request.synthetic !== true) {
    return { state: "needsClarification", reason: "synthetic_case_required", claims: [], candidates: [] };
  }
  const validation = admitV2({ rows: [] }, request);
  if (!validation.claims.length) {
    return { state: validation.state, reason: validation.reason, claims: [], candidates: [] };
  }
  const parts = validation.claims.map((shape, i) => {
    const claim = request.claims[i];
    const control = plain(claim) && claim.purpose === governing;
    if (shape.state === "needsClarification") return { control, summary: publicClaim(shape), candidates: [] };
    if (control) return { control, ...chooseGoverning(request, claim, register) };
    const result = admitV2(register.catalog, { ...request, claims: [claim] });
    const summary = publicClaim(result.claims[0]);
    // V2 retains exact optional row IDs even when there is no required evidence.
    // Expose their intended status, without ranking or any governing meaning.
    if (claim.type === "guidance" && claim.purpose === "advisory_reference" &&
        claim.requirement === "optional" && summary.optionalIds.length && !result.candidates.length &&
        (summary.reason === "optional_context_only" || summary.reason === "no_matching_reviewed_current_evidence")) {
      summary.state = "advisory";
      summary.reason = "optional_context_only";
    }
    return { control, summary, candidates: result.candidates };
  });
  const state = aggregate(parts);
  if (state === "blocked" || state === "conflict") {
    for (const part of parts) if (part.control && part.summary.state === "approved") {
      part.summary = { ...part.summary, state: "noVerified", reason: "governing_packet_withheld",
        decisionIds: [], optionalIds: [] };
      part.candidates = [];
    }
  }
  return { state, claims: parts.map(x => x.summary),
    candidates: [...new Map(parts.flatMap(x => x.candidates).map(row => [row.id, row])).values()] };
}

function build(records, declarations) {
  if (!Array.isArray(records) || records.length > 3000 ||
      !Array.isArray(declarations) || declarations.length > 3000) throw new Error("invalid_synthetic_study_manifest");
  // The benchmark harness supplies JSON-like synthetic material; never expose
  // records or V2's catalog object from the public study handle.
  const raw = structuredClone(records), declarationsCopy = structuredClone(declarations);
  const catalog = prepareCatalog(raw), byId = new Map(catalog.rows.map(row => [row.id, row]));
  const rawFamilies = new Map(), lineages = new Map();
  const add = (map, record) => {
    const key = familyKey(record);
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(record);
  };
  raw.forEach(row => add(rawFamilies, row));
  declarationsCopy.forEach(row => add(lineages, row));
  const register = { catalog, byId, rawFamilies, lineages };
  return {
    admit: request => publicAdmission(register, request),
    // Judge-only, ordinal/reason/field, not V2's safeIDs or rejected payload.
    diagnostics: () => structuredClone(catalog.quarantine),
  };
}

export function prepareStudy(records, reviewedLineages = []) {
  const { admit } = build(records, reviewedLineages);
  return Object.freeze({ admit });
}

// Local evaluator entry, not an authentication boundary. Never use as a
// production endpoint or hand this handle to a candidate or language model.
export function prepareJudgeStudy(records, reviewedLineages = []) {
  const { admit, diagnostics } = build(records, reviewedLineages);
  return Object.freeze({ admit, diagnostics });
}
