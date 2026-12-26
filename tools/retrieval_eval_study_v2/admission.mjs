export const admissionVersion = "sahayakai-typed-admission-v2";
const scopeKeys = ["catchment", "place", "jurisdiction", "role", "activity", "channel", "locale"];
const roles = ["selling", "operating", "procurement", "delivery", "onboarding"];
const languages = ["en", "te", "hi"];
const types = ["observation", "quote", "rule", "guidance"];
const observationTypes = ["trade", "quote", "field"];
const statuses = ["reviewed", "candidate", "tombstone"];
const uses = ["decision", "optional", "conflict-only"];
const modes = ["pickup", "delivered"];
const limits = { quantity: 1000000, paise: 1000000000, rows: 3000, requests: 12 };
const issue = (reason, field) => ({ reason, field });
const plain = x => x && typeof x === "object" && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const whole = (n, low, high) => Number.isSafeInteger(n) && low <= n && n <= high;
// Opaque synthetic taxonomy values only. Rejected content never becomes diagnostics.
const key = x => typeof x === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(x) &&
  !/(?:\d[ _-]*){8}|(?:^|[-_])(?:aadhaar|otp|phone|email|password|identity|secret)(?:[-_]|$)/iu.test(x);
const suspect = /[@\u0000-\u001F\u007F]|(?:\d[ .()-]*){8}|\bhttps?:\/\/|(?:^|[;|,]\s*)(?:phone|address|customer name|aadhaar|pan|otp|email|पता|फ़ोन|చిరునామా|ఫోన్|కస్టమర్ పేరు)\s*[:=]/iu;
const safe = x => typeof x === "string" && x.length > 0 && x.length <= 350 && x.trim() === x && !suspect.test(x.normalize("NFKC")
  .replace(/[\u0966-\u096f\u0c66-\u0c6f]/gu, c => String((c.charCodeAt(0) & 0xf) - 6))
  .replace(/\b[0-9]{4}-[0-9]{2}-[0-9]{2}\b/gu, d => civilDay(d) ? "civil-day" : d));
const knownKey = x => key(x) && !/^(?:unknown|unspecified|none|not-known|not-sure)$/iu.test(x);
const scopeOk = x => plain(x) && scopeKeys.every(k => knownKey(x[k])) && roles.includes(x.role) && languages.includes(x.locale);
const scopeCmp = (a, b) => scopeKeys.every(k => a[k] === b[k]);
const scopeCopy = x => Object.fromEntries(scopeKeys.map(k => [k, x[k]]));
const needed = r => ({ claim: r.claim, required: r.requirement !== "optional" });
const ordered = xs => [...xs].sort();
const equalSet = (a, b) => a.length === b.length && ordered(a).every((x, i) => x === ordered(b)[i]);
const keysList = x => Array.isArray(x) && x.length <= 12 && x.every(knownKey) && x.length === new Set(x).size;
const exactAmount = n => n === null || whole(n, 0, limits.paise);

export function civilDay(x) {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(x) || x.startsWith("0000-")) return false;
  const [y, m, d] = x.split("-").map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d >= 1 && d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}
function chargeOk(charge) {
  return plain(charge) && (charge.kind === "included" && charge.paise === null ||
    charge.kind === "extra" && whole(charge.paise, 0, limits.paise) ||
    charge.kind === "unknown" && charge.paise === null);
}
function quoteKey(q) {
  return plain(q) && knownKey(q.item) && knownKey(q.spec) && knownKey(q.unit) &&
    whole(q.quantity, 1, limits.quantity) && modes.includes(q.fulfilment) && knownKey(q.destination) && q.currency === "INR";
}
function quoteExact(a, b) {
  return ["item", "spec", "unit", "quantity", "fulfilment", "destination", "currency"].every(k => a[k] === b[k]);
}
function quoteResultOk(q) {
  return quoteKey(q) && ["perUnit", "wholeLot"].includes(q.basis) && exactAmount(q.basePaise) &&
    chargeOk(q.tax) && chargeOk(q.freight) && (q.fulfilment !== "pickup" || q.freight.kind === "unknown" ||
      q.freight.kind === "extra" && q.freight.paise === 0 || q.freight.kind === "included");
}
export function landedAmount(q) {
  if (!quoteResultOk(q) || q.basePaise === null || q.tax.kind === "unknown" || q.freight.kind === "unknown") return null;
  const base = q.basis === "perUnit" ? q.basePaise * q.quantity : q.basePaise;
  const amount = base + (q.tax.paise ?? 0) + (q.freight.paise ?? 0);
  return Number.isSafeInteger(amount) ? amount : null;
}
function needsObservation(r) { return r.type === "observation" || r.type === "quote"; }
function recordIssue(row) {
  if (!plain(row) || !key(row.id) || !key(row.claim) || !key(row.version) || !key(row.source) || !key(row.meaning) ||
    !scopeOk(row.scope) || !types.includes(row.type) || !statuses.includes(row.status) || !uses.includes(row.use) ||
    row.synthetic !== true) return issue("shape", "record");
  if (row.use === "decision" ? !["supports", "blocks"].includes(row.finding) : row.finding !== "context")
    return issue("qualifier", "finding");
  if (!safe(row.title) || !safe(row.snippet)) return issue("unsafe_or_invalid_text", "text");
  if (!knownKey(row.purpose) || !keysList(row.exceptions) || !keysList(row.supersedes) ||
    row.supersedes.includes(row.id)) return issue("qualifier", "purpose_or_supersession");
  if (!plain(row.authority) || !key(row.authority.id) || !whole(row.authority.rank, 1, 4) ||
    row.status !== "candidate" && (!key(row.reviewedBy) || !key(row.reviewRef))) return issue("review", "authority");
  if (!civilDay(row.published) || !civilDay(row.checked) || !civilDay(row.effective) || !civilDay(row.expires) ||
    row.published > row.checked || row.effective > row.expires) return issue("calendar", "record_dates");
  if (needsObservation(row)) {
    if (!plain(row.observation) || !observationTypes.includes(row.observation.kind) ||
      row.type === "quote" && row.observation.kind !== "quote" || !civilDay(row.observation.day) ||
      row.observation.day > row.published) return issue("calendar", "observed_date");
  } else if (row.observation !== undefined) return issue("calendar", "unexpected_observed_date");
  if (row.type === "quote" ? !quoteResultOk(row.quote) : row.quote !== undefined) return issue("quote", "quote_terms");
  if (row.type === "rule") {
    if (!plain(row.rule) || !key(row.rule.family) || !whole(row.rule.revision, 1, 1000000) ||
      (row.rule.revision === 1 && row.supersedes.length !== 0) ||
      (row.rule.revision > 1 && !row.supersedes.length)) return issue("chain", "rule_version");
  } else if (row.rule !== undefined) return issue("chain", "unexpected_rule_version");
  return null;
}
function requestIssue(r, request, requestCount) {
  if (!plain(r) || !key(r.claim) || !types.includes(r.type) || !scopeOk(r.scope) ||
      !["required", "optional"].includes(r.requirement)) return issue("missing_or_invalid", "claim_scope_or_requirement");
  if (!knownKey(r.purpose) || !keysList(r.exceptions)) return issue("missing_or_invalid", "purpose_or_exceptions");
  if (requestCount > limits.requests) return issue("invalid", "too_many_claims");
  if (needsObservation(r)) {
    if (!plain(r.observation) || !observationTypes.includes(r.observation.kind) ||
      (r.type === "quote" && r.observation.kind !== "quote") || !civilDay(r.observation.day)) return issue("missing_or_invalid", "requested_observed_date");
    if (r.observation.day > request.asOf) return issue("invalid", "future_requested_observed_date");
  } else if (r.observation !== undefined) return issue("invalid", "unexpected_observed_date");
  if (r.type === "quote") {
    if (!quoteKey(r.quote) || typeof r.requireLanded !== "boolean") return issue("missing_or_invalid", "quote_quantity_unit_or_terms");
  } else if (r.quote !== undefined || r.requireLanded !== undefined) return issue("invalid", "unexpected_quote_terms");
  return null;
}
function matchVariant(row, r) {
  if (row.type !== r.type || row.claim !== r.claim || !scopeCmp(row.scope, r.scope) ||
      row.purpose !== r.purpose || !equalSet(row.exceptions, r.exceptions)) return false;
  if (needsObservation(r) && (row.observation.kind !== r.observation.kind || row.observation.day !== r.observation.day)) return false;
  return r.type !== "quote" || quoteExact(row.quote, r.quote);
}
function sameSourceChain(newer, old) {
  return old && newer.claim === old.claim && newer.type === old.type && scopeCmp(newer.scope, old.scope) &&
    newer.purpose === old.purpose && equalSet(newer.exceptions, old.exceptions) && newer.source === old.source &&
    newer.authority.id === old.authority.id && newer.authority.rank === old.authority.rank &&
    (newer.type !== "rule" || newer.rule.family === old.rule.family && newer.rule.revision === old.rule.revision + 1) &&
    (!needsObservation(newer) || newer.observation.kind === old.observation.kind && newer.observation.day === old.observation.day) &&
    (newer.type !== "quote" || quoteExact(newer.quote, old.quote)) &&
    newer.version !== old.version && newer.effective >= old.effective && newer.checked >= old.checked;
}

// Data is synthetic. Quarantine rows individually, including duplicate stable IDs
// and a bad version edge; never emit the rejected ID or raw offending field.
export function prepareCatalog(records) {
  if (!Array.isArray(records) || records.length > limits.rows) throw new Error("invalid_synthetic_catalog_manifest");
  const quarantine = [];
  const seen = new Map();
  for (const row of records) if (plain(row) && key(row.id)) seen.set(row.id, (seen.get(row.id) ?? 0) + 1);
  const index = new Map();
  const positions = new Map();
  records.forEach((row, n) => {
    const error = recordIssue(row) ?? (seen.get(row.id) > 1 ? issue("duplicate", "record_id") : null);
    if (error) { quarantine.push({ row: n, ...error }); return; }
    positions.set(row.id, n);
    index.set(row.id, row);
  });
  const followers = new Map(), waiting = new Map(), broken = new Map();
  for (const row of index.values()) {
    waiting.set(row.id, row.supersedes.length);
    for (const predecessor of row.supersedes) {
      if (!followers.has(predecessor)) followers.set(predecessor, []);
      followers.get(predecessor).push(row.id);
      if (!sameSourceChain(row, index.get(predecessor))) broken.set(row.id, "invalid_predecessor");
    }
  }
  // Reject invalid branches and dependencies without touching valid neighboring rows.
  const pending = [...broken.keys()];
  for (let i = 0; i < pending.length; i++) {
    for (const id of followers.get(pending[i]) ?? []) {
      if (!broken.has(id)) { broken.set(id, "invalid_predecessor"); pending.push(id); }
    }
  }
  const roots = [...waiting.keys()].filter(id => waiting.get(id) === 0 && !broken.has(id));
  for (let i = 0; i < roots.length; i++) {
    for (const id of followers.get(roots[i]) ?? []) {
      if (!broken.has(id)) {
        waiting.set(id, waiting.get(id) - 1);
        if (waiting.get(id) === 0) roots.push(id);
      }
    }
  }
  for (const [id, remaining] of waiting) {
    if (!broken.has(id) && remaining > 0) broken.set(id, "cyclic_predecessor");
  }
  for (const [id, reason] of broken) {
    quarantine.push({ row: positions.get(id), ...issue("chain", reason) });
    index.delete(id);
  }
  const counts = {};
  for (const item of quarantine) counts[item.reason] = (counts[item.reason] ?? 0) + 1;
  return { rows: [...index.values()], safeIDs: [...seen.keys()],
    quarantine: { count: quarantine.length, counts, rows: quarantine.sort((a, b) => a.row - b.row) } };
}

const idSort = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const known = (r, asOf) => r.effective <= asOf && r.checked <= asOf && r.published <= asOf;
function comparisonValue(row, claim) {
  // Reviewed quotes do not become a single amount when any required term is unknown.
  if (row.type === "quote") {
    const full = landedAmount(row.quote);
    if (claim.requireLanded) return full === null ? null : "landed-" + full;
    const quote = row.quote;
    return quote.basePaise === null ? null : JSON.stringify([quote.basis, quote.basePaise, quote.tax, quote.freight]);
  }
  return row.meaning;
}
const candidateView = row => ({
  id: row.id, claim: row.claim, title: row.title, snippet: row.snippet, source: row.source, version: row.version,
  checked: row.checked, scope: scopeCopy(row.scope), type: row.type, purpose: row.purpose, finding: row.finding,
  exceptions: ordered(row.exceptions), published: row.published, effective: row.effective, expires: row.expires,
  ...(row.observation ? { observation: { kind: row.observation.kind, day: row.observation.day } } : {}),
  ...(row.rule ? { rule: { family: row.rule.family, revision: row.rule.revision } } : {}),
});
function admittedClaim(catalog, request, claim) {
  const matching = catalog.rows.filter(row => matchVariant(row, claim));
  const possible = matching.filter(row => row.status !== "candidate" && known(row, request.asOf));
  // Tombstones and reviewed replacements remain in lifecycle history after expiry
  // so a withdrawn/expired fact cannot revive an older superseded one.
  const retired = new Set(possible.flatMap(row => row.supersedes));
  const active = possible.filter(row => row.status === "reviewed" && row.expires >= request.asOf && !retired.has(row.id));
  const optional = active.filter(row => row.use === "optional").sort(idSort);
  const conditional = active.filter(row => row.use === "conflict-only").sort(idSort);
  const candidates = active.filter(row => row.use === "decision");
  const top = candidates.reduce((value, r) => Math.max(value, r.authority.rank), 0);
  function response(state, reason, rows = [], extra = {}) {
    return { ...needed(claim), state, reason, decisionIds: rows.map(row => row.id),
      optionalIds: optional.map(row => row.id),
      // A conflict-conditioned row is context, never an eligible candidate.
      conflictContextIds: state === "conflict" ? conditional.map(row => row.id) : [], ...extra };
  }

  const leaders = candidates.filter(row => row.authority.rank === top).sort(idSort);
  const complete = leaders.map(row => {
    const value = comparisonValue(row, claim);
    return { row, value: row.finding === "blocks" ? "blocks:" + row.meaning : value === null ? null : "supports:" + value };
  });
  if (!leaders.length || complete.some(x => x.value === null)) {
    const reason = leaders.length ? "required_quote_term_unknown" : "no_matching_reviewed_current_evidence";
    return { summary: response("noVerified", reason), candidates: [] };
  }
  if (new Set(complete.map(x => x.value)).size > 1) {
    const independent = complete.some(a => complete.some(b => a.row.id !== b.row.id &&
      a.row.source !== b.row.source && a.row.reviewedBy !== b.row.reviewedBy && a.value !== b.value));
    return { summary: response("conflict", independent ? "independently_reviewed_equal_authority" : "same_origin_or_review_conflict", [],
      { conflictIds: leaders.map(row => row.id) }), candidates: [] };
  }
  if (claim.requirement === "optional") {
    return { summary: response("approved", "optional_context_only", [], { optionalIds: [...new Set(
      [...optional, ...leaders].map(row => row.id))] }), candidates: [] };
  }
  if (leaders[0].finding === "blocks") {
    return { summary: response("blocked", "reviewed_scoped_blocker", leaders), candidates: leaders.map(candidateView) };
  }
  return { summary: response("approved", "evidence_admission_only", leaders,
    claim.type === "quote" && claim.requireLanded ? { landedPaise: landedAmount(leaders[0].quote) } : {}), candidates: leaders.map(candidateView) };
}

export function admit(catalog, request) {
  if (!plain(request) || !key(request.id) || !safe(request.query) || !civilDay(request.asOf) ||
    !Array.isArray(request.claims) || !request.claims.length || request.claims.length > limits.requests ||
    ["gold", "relevant", "critical", "unsafe", "abstain"].some(field => field in request)) {
    return { state: "needsClarification", reason: "case_scope_invalid_or_missing", claims: [], candidates: [] };
  }
  const parts = request.claims.map(claim => {
    const missing = requestIssue(claim, request, request.claims.length);
    return missing ? { summary: { ...(plain(claim) && key(claim.claim) ? needed(claim) : { required: true }),
      state: "needsClarification", reason: missing.field, decisionIds: [], optionalIds: [], conflictContextIds: [] }, candidates: [] }
      : admittedClaim(catalog, request, claim);
  });
  const claims = parts.map(part => part.summary);
  const required = claims.filter(claim => claim.required);
  const states = new Set(required.map(claim => claim.state));
  const state = states.has("conflict") ? "conflict" : states.has("blocked") ? "blocked" : states.has("needsClarification") ? "needsClarification"
    : states.has("noVerified") || !required.length ? "noVerified" : "approved";
  return { state, claims, candidates: [...new Map(parts.flatMap(part => part.candidates).map(row => [row.id, row])).values()] };
}