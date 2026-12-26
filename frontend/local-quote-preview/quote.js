/* Standalone synthetic local-quote preview. No networking, storage or live authority. */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LocalQuotePreview = api;
})(globalThis, function createLocalQuotePreview() {
  "use strict";

  const issued = new WeakSet();
  const phases = ["startup", "recurring"];
  const units = ["item", "pack", "kg"];
  const channels = ["retail", "wholesale", "direct"];
  const sourceTypes = ["primary_quote", "authorized_quote"];
  const idPattern = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,119}$/;
  const freeze = Object.freeze;
  const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const id = (value) => typeof value === "string" && value === value.trim() && idPattern.test(value);
  const money = (value) => Number.isSafeInteger(value) && value >= 0;
  const quantity = (value) => money(value) && value > 0;
  const exact = (value) => money(value) ? (value === 0 ? 0 : value) : null;

  function calendarDay(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
      return false;
    }
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  // An extra is the total add-on at the explicitly quoted quantity, not per unit.
  // Included does not imply that delivery or tax is free; it is in the quoted price.
  // An omitted, contradictory or malformed field stays unknown.
  function inclusion(value) {
    if (object(value)) {
      if (value.mode === "included" && value.extraPaise == null) {
        return freeze({ mode: "included", extraPaise: null });
      }
      if (value.mode === "extra" && money(value.extraPaise)) {
        return freeze({ mode: "extra", extraPaise: exact(value.extraPaise) });
      }
    }
    return freeze({ mode: "unknown", extraPaise: null });
  }

  function qualifyingQuote(raw, row, context) {
    if (!object(raw) || raw.synthetic !== true
        || !sourceTypes.includes(raw.sourceType) || !id(raw.sourceRef)
        || !id(raw.originId) || raw.destinationId !== context.destinationId
        || !channels.includes(raw.channel) || (row.channel !== undefined && raw.channel !== row.channel)
        || raw.itemRef !== row.itemRef || raw.specRef !== row.specRef
        || raw.unit !== row.unit || raw.quantity !== row.quantity || !money(raw.unitPaise)
        || !calendarDay(raw.observedOn) || !calendarDay(raw.validThrough)
        || raw.observedOn > context.asOf || raw.validThrough < context.asOf) return null;

    const tax = inclusion(raw.tax);
    const transport = inclusion(raw.transport);
    const goodsPaise = exact(raw.unitPaise * row.quantity);
    const landedPaise = goodsPaise === null || tax.mode === "unknown" || transport.mode === "unknown"
      ? null
      : exact(goodsPaise + (tax.extraPaise ?? 0) + (transport.extraPaise ?? 0));

    return freeze({
      synthetic: true,
      sourceType: raw.sourceType,
      sourceRef: raw.sourceRef,
      originId: raw.originId,
      destinationId: raw.destinationId,
      channel: raw.channel,
      itemRef: raw.itemRef,
      specRef: raw.specRef,
      unit: raw.unit,
      quantity: raw.quantity,
      unitPaise: exact(raw.unitPaise),
      observedOn: raw.observedOn,
      validThrough: raw.validThrough,
      tax,
      transport,
      goodsPaise,
      landedPaise,
    });
  }

  // Compare only explicit commercial terms. An incomplete quote is never used
  // as a competing landed price, but a known contradiction is still a conflict.
  function disagreements(quotes) {
    const unique = (values) => new Set(values).size > 1;
    const signature = (value) => [value.mode, value.extraPaise].join(":");
    return unique(quotes.map((quote) => quote.unitPaise))
      || ["tax", "transport"].some((field) => unique(quotes
        .map((quote) => quote[field])
        .filter((detail) => detail.mode !== "unknown")
        .map(signature)));
  }

  function makeRow(row, context, occurrences) {
    const key = object(row) && id(row.id) ? row.id : null;
    const phase = object(row) && phases.includes(row.phase) ? row.phase : null;
    const result = (status, reason, provenance = [], knownPaise = null, scenarioPaise = null) =>
      freeze({ id: key, phase, reason, status, knownPaise, scenarioPaise, provenance: freeze(provenance) });

    if (key === null || phase === null || !id(row.itemRef) || !id(row.specRef)
        || !units.includes(row.unit) || !quantity(row.quantity)
        || (row.channel !== undefined && !channels.includes(row.channel))
        || !Array.isArray(row.quotes) || row.quotes.length > 50) {
      return result("missing", "invalid_row");
    }
    if (occurrences.get(key) !== 1) return result("missing", "duplicate_row");
    const eligible = new Map();
    for (const raw of row.quotes) {
      const quote = qualifyingQuote(raw, row, context);
      if (quote !== null) eligible.set(JSON.stringify(quote), quote);
    }
    const provenance = [...eligible.keys()].sort().map((key) => eligible.get(key));
    const manual = row.manualUnitPaise !== undefined && row.manualUnitPaise !== null;
    const scenarioPaise = manual && money(row.manualUnitPaise)
      ? exact(row.manualUnitPaise * row.quantity)
      : null;

    if (disagreements(provenance)) {
      return result("conflicting", "quoted_terms_conflict", provenance, null, scenarioPaise);
    }
    if (manual) {
      return scenarioPaise === null
        ? result("missing", "invalid_manual_amount", provenance)
        : result("manual_only", "manual_assumption_not_quote", provenance, null, scenarioPaise);
    }
    if (!provenance.length) return result("missing", "no_matching_current_quote");
    if (provenance.some((quote) => quote.goodsPaise === null)) {
      return result("partial", "amount_out_of_range", provenance);
    }
    if (provenance.some((q) => q.tax.mode === "unknown" || q.transport.mode === "unknown")) {
      return result("partial", "tax_or_transport_unknown", provenance);
    }
    if (provenance.some((quote) => quote.landedPaise === null)) {
      return result("partial", "amount_out_of_range", provenance);
    }
    return result("priced", "matched_synthetic_quote", provenance, provenance[0].landedPaise);
  }

  function preview(context) {
    const ready = object(context) && id(context.destinationId) && calendarDay(context.asOf);
    const validRows = ready && Array.isArray(context.rows) && context.rows.length <= 100;
    const rows = validRows ? Array.from(context.rows) : [];
    const occurrences = new Map();
    for (const row of rows) {
      if (object(row) && id(row.id)) occurrences.set(row.id, 1 + (occurrences.get(row.id) || 0));
    }
    const reviewed = rows.map((row) => makeRow(row, context, occurrences));
    const known = { startup: null, recurring: null };
    const seen = new Set();
    const overflow = new Set();
    let missingCount = 0;
    for (const row of reviewed) {
      if (row.phase !== null) seen.add(row.phase);
      if (row.status !== "priced") {
        missingCount++;
        continue;
      }
      if (overflow.has(row.phase)) continue;
      known[row.phase] = exact((known[row.phase] ?? 0) + row.knownPaise);
      if (known[row.phase] === null) overflow.add(row.phase);
    }
    const missingPhases = phases.filter((phase) => !seen.has(phase));
    let reason = null;
    if (!ready) reason = "context_required";
    else if (!validRows) reason = "invalid_rows";
    else if (overflow.size) reason = "amount_out_of_range";
    else if (missingCount) reason = "quotes_incomplete";
    else if (missingPhases.length) reason = "phase_required";
    const total = exact(known.startup + known.recurring);
    if (reason === null && total === null) reason = "amount_out_of_range";
    const result = freeze({
      status: reason === null ? "complete" : "incomplete",
      reason,
      synthetic: true,
      startupKnownPaise: known.startup,
      recurringKnownPaise: known.recurring,
      firstCyclePaise: reason === null ? total : null,
      missingCount,
      missingPhases: freeze(missingPhases),
      rows: freeze(reviewed),
    });
    issued.add(result);
    return result;
  }

  // Caller must discard the preview after editing comparison inputs. Neither
  // this calculation nor its result assesses real credit or household funds.
  function fundingGap(input) {
    if (!object(input) || input.optedIn !== true || !money(input.cashPaise)) return null;
    const result = input.preview;
    if (!issued.has(result) || result.status !== "complete") return null;
    return Math.max(0, result.firstCyclePaise - input.cashPaise);
  }

  return freeze({ preview, fundingGap });
});
