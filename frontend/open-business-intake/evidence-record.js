/* Pure, self-contained review of one built-in fictional written quote.
 * This step does not import a checklist result as evidence, take real quote
 * data, compute a cost or make a candidate eligible for spending. */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessEvidenceRecord = api;
})(globalThis, function createEvidenceRecord() {
  "use strict";

  const freeze = Object.freeze;
  const ids = freeze(["written_sample_a", "written_sample_b"]);
  const itemRefs = ["sample_item_a", "sample_item_b"];
  const specRefs = ["sample_spec_a", "sample_spec_b"];
  const units = ["item", "pack", "kg"];
  const places = ["sample_dispatch", "sample_delivery", "sample_operating"];
  const roles = ["delivery", "operating", "selling"];
  const scopeKeys = ["revision", "itemRef", "specRef", "unit", "quantity", "destinationRole", "destinationId", "asOf"];
  const inputKeys = ["fictional", "selected", "fixtureId", "scope"];

  const writtenSample = (tax, transport) => freeze({
    itemRef: "sample_item_a", specRef: "sample_spec_a", unit: "pack", quantity: 3,
    originId: "sample_dispatch", destinationId: "sample_delivery",
    observedOn: "2026-01-10", validThrough: "2026-01-31",
    fees: freeze({ tax, transport }),
  });
  // Only fee disclosures, never amounts. Included is not the same as free.
  const fixtures = freeze({
    written_sample_a: writtenSample("included", "quoted_zero"),
    written_sample_b: writtenSample("quoted_nonzero", "unknown"),
  });

  // Closed data fields only. In particular, don't accept or run a free-text
  // identity/source field, and don't invoke getters even on known fields.
  function data(raw, allowed) {
    if (raw === null || typeof raw !== "object") return null;
    const out = Object.create(null);
    try {
      if (Array.isArray(raw)) return null;
      for (const key of Reflect.ownKeys(raw)) {
        if (!allowed.includes(key)) return null;
        const prop = Object.getOwnPropertyDescriptor(raw, key);
        if (!prop || !Object.hasOwn(prop, "value")) return null;
        out[key] = prop.value;
      }
    } catch {
      return null;
    }
    return out;
  }

  function calendarDay(value) {
    if (typeof value !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)
        || value.startsWith("0000")) return false;
    const day = new Date(value + "T00:00:00Z");
    return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
  }

  function readScope(raw) {
    const supplied = data(raw, scopeKeys);
    if (supplied === null || !Number.isSafeInteger(supplied.revision) || supplied.revision < 0) return null;
    const checked = Object.fromEntries(scopeKeys.map((key) => [key, supplied[key] ?? null]));
    const allowed = (key, values) => checked[key] === null || values.includes(checked[key]);
    if (!allowed("itemRef", itemRefs) || !allowed("specRef", specRefs) || !allowed("unit", units)
        || !allowed("destinationRole", roles) || !allowed("destinationId", places)) return null;
    if (checked.quantity !== null && (!Number.isSafeInteger(checked.quantity)
        || checked.quantity < 1 || checked.quantity > 500)) return null;
    if (checked.asOf !== null && !calendarDay(checked.asOf)) return null;
    return freeze(checked);
  }

  const answer = (completeness, reason, card = null, recheck = null) => freeze({
    status: "not_verified", fictional: true, completeness, reason, card, recheck,
  });

  function review(raw) {
    const input = data(raw, inputKeys);
    if (input === null) return answer("unavailable", "unsupported_input");
    if (input.fictional !== true || input.selected !== true) {
      return answer("unavailable", "explicit_fictional_selection_required");
    }
    const id = input.fixtureId;
    if (!ids.includes(id)) return answer("unavailable", "fixture_not_available");
    const scope = readScope(input.scope);
    if (scope === null) return answer("unavailable", "unsupported_scope");
    const quote = fixtures[id];

    const compare = (given, stated) => given === null ? "unknown" : given === stated ? "match" : "mismatch";
    const dates = scope.asOf === null ? "unknown"
      : scope.asOf < quote.observedOn ? "not_yet_valid"
      : scope.asOf > quote.validThrough ? "expired"
      : "current_in_rehearsal";
    const checks = freeze({
      item: compare(scope.itemRef, quote.itemRef),
      specification: compare(scope.specRef, quote.specRef),
      unit: compare(scope.unit, quote.unit),
      quantity: compare(scope.quantity, quote.quantity),
      deliveryRole: compare(scope.destinationRole, "delivery"),
      deliveryLocality: scope.destinationRole === "delivery"
        ? compare(scope.destinationId, quote.destinationId) : "not_checked",
      dates,
    });
    const states = Object.values(checks);
    let reason = "structure_only";
    if (states.includes("mismatch")) reason = "scope_mismatch";
    else if (states.includes("unknown")) reason = "scope_incomplete";
    else if (dates === "expired" || dates === "not_yet_valid") reason = dates;
    else if (quote.fees.tax === "unknown" || quote.fees.transport === "unknown") reason = "fee_unspecified";

    const card = freeze({
      kind: "fictional_written_quote_review", fixtureId: id,
      candidate: quote, asOf: scope.asOf, checks,
    });
    // The caller advances revision on each scope edit (including edit/undo).
    // Compare the actual inputs as well, so changing a single value without
    // advancing the revision still invalidates. No module-wide active state.
    const current = answer(reason === "structure_only" ? "complete" : "incomplete", reason, card, (latest) => {
      const next = readScope(latest);
      return next !== null && scopeKeys.every((key) => next[key] === scope[key])
        ? current : answer("stale", "scope_changed");
    });
    return current;
  }

  return freeze({ fixtureIds: ids, review });
});
