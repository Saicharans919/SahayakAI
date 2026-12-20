/* Isolated founder mock: no official prices, personal data, storage or requests. */
(function installFounderEstimate(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FounderEstimate = api;
})(globalThis, function makeFounderEstimate() {
  "use strict";

  const issuedEstimates = new WeakSet();
  const phases = Object.freeze(["startup", "recurring"]);
  const sourceTypes = new Set(["primary_quote", "authorized_quote"]);
  const refPattern = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,119}$/;
  const maxRows = 100;
  const maxQuotes = 50;
  const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const ref = (x) => typeof x === "string" && x === x.trim() && refPattern.test(x);
  const paise = (x) => Number.isSafeInteger(x) && x >= 0;
  const freeze = Object.freeze;

  function isoDate(x) {
    if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
    if (x.startsWith("0000")) return false;
    const date = new Date(x + "T00:00:00.000Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === x;
  }

  function scaled(amount, basis, units) {
    const product = amount * (basis === "per_unit" ? units : 1);
    return paise(product) ? (product === 0 ? 0 : product) : null;
  }

  function eligible(quote, row, localityId, asOf) {
    return object(quote)
      && quote.synthetic === true
      && quote.localityId === localityId
      && sourceTypes.has(quote.sourceType)
      && ref(quote.sourceRef)
      && isoDate(quote.asOf)
      && isoDate(quote.validThrough)
      && quote.asOf <= asOf
      && asOf <= quote.validThrough
      && quote.basis === row.basis
      && paise(quote.unitPaise);
  }

  function evaluateRow(row, localityId, units, asOf, counts) {
    const id = object(row) && ref(row.id) ? row.id : null;
    const phase = object(row) && phases.includes(row.phase) ? row.phase : null;
    const result = (status, reason, knownPaise = null, provenance = [], scenarioPaise = null) =>
      freeze({ id, phase, status, reason, knownPaise, provenance: freeze(provenance), scenarioPaise });

    if (!id || !phase || !["fixed", "per_unit"].includes(row.basis)
        || !Array.isArray(row.quotes) || row.quotes.length > maxQuotes) {
      return result("missing", "invalid_row");
    }
    if (counts.get(id) !== 1) return result("missing", "duplicate_row");

    const quotes = row.quotes.filter((quote) => eligible(quote, row, localityId, asOf));
    const unique = new Map();
    for (const q of quotes) {
      const key = [q.sourceRef, q.sourceType, q.asOf, q.validThrough, q.unitPaise].join("|");
      unique.set(key, freeze({
        localityId,
        sourceRef: q.sourceRef,
        sourceType: q.sourceType,
        asOf: q.asOf,
        validThrough: q.validThrough,
        unitPaise: q.unitPaise,
        basis: q.basis,
        synthetic: true,
      }));
    }
    const provenance = [...unique.keys()].sort().map((key) => unique.get(key));
    const rates = new Set(provenance.map((quote) => quote.unitPaise));
    const hasEdit = row.manualUnitPaise !== undefined && row.manualUnitPaise !== null;
    const manual = hasEdit && paise(row.manualUnitPaise)
      ? scaled(row.manualUnitPaise, row.basis, units)
      : null;
    if (rates.size > 1) return result("conflicting", "local_quotes_conflict", null, provenance, manual);
    if (hasEdit && manual === null) return result("missing", "invalid_manual_amount", null, provenance);
    if (hasEdit && (!rates.size || !rates.has(row.manualUnitPaise))) {
      return result("manual_only", "manual_assumption", null, provenance, manual);
    }
    if (!rates.size) return result("missing", "no_current_local_quote");
    const knownPaise = scaled(provenance[0].unitPaise, row.basis, units);
    if (knownPaise === null) return result("missing", "amount_out_of_range", null, provenance);
    return result("priced", "synthetic_quote", knownPaise, provenance, manual);
  }

  function estimate(input) {
    const ready = object(input) && ref(input.localityId) && paise(input.units) && input.units > 0
      && isoDate(input.asOf);
    const usableRows = ready && Array.isArray(input.rows) && input.rows.length <= maxRows;
    const rows = usableRows ? Array.from(input.rows) : [];
    const counts = new Map();
    for (const row of rows) {
      if (object(row) && ref(row.id)) counts.set(row.id, 1 + (counts.get(row.id) || 0));
    }
    const results = rows.map((row) => evaluateRow(row, input.localityId, input.units, input.asOf, counts));
    const known = { startup: null, recurring: null };
    const overflow = new Set();
    const seen = new Set();
    let missingCount = 0;
    for (const row of results) {
      if (row.phase !== null) seen.add(row.phase);
      if (row.status !== "priced") {
        missingCount++;
        continue;
      }
      if (overflow.has(row.phase)) continue;
      const sum = (known[row.phase] ?? 0) + row.knownPaise;
      if (paise(sum)) known[row.phase] = sum;
      else {
        known[row.phase] = null;
        overflow.add(row.phase);
      }
    }
    const missingPhases = phases.filter((phase) => !seen.has(phase));
    let reason = null;
    if (!ready) reason = "context_required";
    else if (!usableRows) reason = "invalid_rows";
    else if (overflow.size) reason = "amount_out_of_range";
    else if (missingCount) reason = "quotes_incomplete";
    else if (missingPhases.length) reason = "phase_required";
    const total = known.startup + known.recurring;
    if (reason === null && !paise(total)) reason = "amount_out_of_range";
    const result = freeze({
      status: reason === null ? "complete" : "incomplete",
      reason,
      synthetic: true,
      startupKnownPaise: known.startup,
      recurringKnownPaise: known.recurring,
      firstCyclePaise: reason === null ? total : null,
      missingCount,
      missingPhases: freeze(missingPhases),
      rows: freeze(results),
    });
    issuedEstimates.add(result);
    return result;
  }

  // Cash is the user's explicit business-only input. Never read, query,
  // infer, or deduct household money. The UI must discard estimates when
  // founder, locality, volume or rows change and offer this step only after
  // displaying the current complete estimate.
  function fundingGap(input) {
    if (!object(input) || input.optedIn !== true || !paise(input.cashPaise)) return null;
    const result = input.estimate;
    if (!issuedEstimates.has(result) || result.status !== "complete") return null;
    return Math.max(0, result.firstCyclePaise - input.cashPaise);
  }

  return freeze({ estimate, fundingGap });
});
