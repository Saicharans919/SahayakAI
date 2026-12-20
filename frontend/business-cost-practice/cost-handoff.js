/* In-memory fictional cost practice. No network, provider, expense ledger,
 * purchase, recording, identity or action. UI must use plain text and clear
 * any displayed cash difference whenever the returned draft changes.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BusinessCostHandoff = api;
})(globalThis, function createBusinessCostHandoff() {
  "use strict";

  const freeze = Object.freeze;
  const phases = ["startup", "recurring"];
  const channels = ["retail", "wholesale", "direct"];
  const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const ref = (x) => typeof x === "string" && x === x.trim() && /^[A-Za-z0-9][A-Za-z0-9:._-]{0,119}$/.test(x);
  const money = (x) => Number.isSafeInteger(x) && x >= 0;
  const exact = (x) => money(x) ? (x === 0 ? 0 : x) : null;
  const validQuantity = (x) => money(x) && x > 0;
  const personal = /[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|(?:^|[^\d])(?:\+?91[ .-]?)?[6-9](?:[ ().-]?\d){9}(?!\d)|(?:^|[^\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)/u;
  const text = (x, limit) => typeof x === "string" && x.trim() !== "" && x.length <= limit
    && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(x) ? x : null;

  function date(x) {
    if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x) || x.startsWith("0000")) return false;
    const day = new Date(x + "T00:00:00Z");
    return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === x;
  }

  function rowInput(raw) {
    if (!object(raw) || !ref(raw.id) || !phases.includes(raw.phase)) return null;
    return {
      id: raw.id,
      phase: raw.phase,
      itemRef: ref(raw.itemRef) ? raw.itemRef : null,
      specRef: ref(raw.specRef) ? raw.specRef : null,
      unit: text(raw.unit, 40),
      quantity: validQuantity(raw.quantity) ? raw.quantity : null,
      channel: channels.includes(raw.channel) ? raw.channel : null,
      label: text(raw.label, 150),
      hypotheticalTotalPaise: exact(raw.hypotheticalTotalPaise),
    };
  }

  const rowIdentity = (row) => JSON.stringify([
    row.id, row.phase, row.itemRef, row.specRef, row.unit, row.quantity, row.channel,
  ]);

  function outputRow(row, selection = null, cleared = false) {
    return freeze({
      ...row,
      kind: "draft_cost",
      status: selection !== null ? "selected_fictional_quote" : cleared ? "needs_review" : "unpriced",
      rehearsalCostPaise: selection?.landedPaise ?? null,
      selectedEvidence: selection,
      actualExpensePaise: null,
    });
  }

  function snapshot(context, rows) {
    const known = { startup: null, recurring: null };
    const overflow = new Set();
    const missing = [];
    const present = new Set();
    for (const row of rows) {
      present.add(row.phase);
      if (row.rehearsalCostPaise === null) {
        missing.push(row.id);
      } else if (!overflow.has(row.phase)) {
        known[row.phase] = exact((known[row.phase] ?? 0) + row.rehearsalCostPaise);
        if (known[row.phase] === null) overflow.add(row.phase);
      }
    }
    let reason = null;
    if (context.idea === null || context.destinationId === null || context.asOf === null) reason = "context_missing";
    else if (overflow.size) reason = "amount_out_of_range";
    else if (missing.length) reason = "unpriced_rows";
    else if (phases.some((phase) => !present.has(phase))) reason = "missing_phase";
    const firstCycle = exact(known.startup + known.recurring);
    if (reason === null && firstCycle === null) reason = "amount_out_of_range";
    return freeze({
      status: reason === null ? "complete" : "incomplete",
      reason, fictional: true, ...context, rows: freeze(rows),
      startupKnownPaise: known.startup, recurringKnownPaise: known.recurring,
      firstCyclePaise: reason === null ? firstCycle : null,
      missingRowIds: freeze(missing), actualExpensePaise: null,
    });
  }

  function create(quoteApi) {
    // Only the reviewed bundled checker is trusted at this boundary. Nothing
    // returned by a model or supplied as a UI result can become a capability.
    const quotePreview = object(quoteApi) && typeof quoteApi.preview === "function" ? quoteApi.preview : null;
    let active = null;
    const assessed = new WeakMap();
    const used = new WeakSet();
    const presented = (reason) => freeze({ status: "unavailable", reason, fictional: true });

    function invalidate(reason) {
      active = null;
      return presented(reason);
    }

    function clear() {
      return invalidate("cleared");
    }

    function draft(input) {
      if (!object(input) || input.fictional !== true) {
        return invalidate("fictional_only");
      }
      if (input.previous != null && input.previous !== active) {
        return presented("stale_draft");
      }
      const prior = input.previous ?? null;
      const context = {
        idea: text(input.idea, 450),
        destinationId: ref(input.destinationId) ? input.destinationId : null,
        asOf: date(input.asOf) ? input.asOf : null,
      };
      if (!Array.isArray(input.rows) || input.rows.length > 50) {
        return invalidate("invalid_rows");
      }
      const inputs = Array.from(input.rows, rowInput);
      if (inputs.includes(null) || new Set(inputs.map((row) => row.id)).size !== inputs.length) {
        return invalidate("invalid_rows");
      }
      const authored = [context.idea, context.destinationId, ...inputs.flatMap((r) =>
        [r.id, r.itemRef, r.specRef, r.label, r.unit])];
      if (authored.some((x) => x !== null && personal.test(x))) {
        return invalidate("anonymous_context_required");
      }
      const oldRows = new Map((prior?.rows ?? []).map((row) => [row.id, row]));
      const sameContext = prior !== null && prior.idea === context.idea
        && prior.destinationId === context.destinationId && prior.asOf === context.asOf;
      const rows = inputs.map((row) => {
        const before = oldRows.get(row.id);
        const same = sameContext && before !== undefined && rowIdentity(before) === rowIdentity(row);
        return outputRow(row, same ? before.selectedEvidence : null,
          before !== undefined && (before.status === "needs_review" || (!same && before.selectedEvidence !== null)));
      });
      active = snapshot(context, rows);
      return active;
    }

    function reviseSelection(base, rowId, selectedEvidence) {
      const rows = base.rows.map((row) => row.id === rowId
        ? outputRow(row, selectedEvidence, selectedEvidence === null)
        : row);
      active = snapshot({ idea: base.idea, destinationId: base.destinationId, asOf: base.asOf }, rows);
      return active;
    }

    function checkQuote(input) {
      let base = object(input) ? input.draft : null;
      const decline = (reason) => freeze({
        status: "review_required", reason, choices: freeze([]), draft: base === active ? active : null,
      });
      if (base == null || base !== active) return decline("stale_draft");
      let row = base.rows.find((r) => r.id === input.rowId);
      if (row === undefined) return decline("unknown_row");

      // Opening a new evidence review withdraws the old selection for this row.
      // Only another explicit selection can restore a rehearsal amount.
      if (row.selectedEvidence !== null) {
        base = reviseSelection(base, row.id, null);
        row = base.rows.find((r) => r.id === input.rowId);
      }
      if (quotePreview === null) return decline("quote_checker_unavailable");
      if (base.reason === "context_missing") return decline("context_missing");
      if (!Array.isArray(input.quotes) || input.quotes.length < 1 || input.quotes.length > 20) {
        return decline("source_evidence_missing");
      }
      const quotes = Array.from(input.quotes);
      if (!quotes.every((q) => object(q) && q.synthetic === true
          && ![q.sourceRef, q.originId, q.destinationId, q.itemRef, q.specRef]
            .some((x) => typeof x === "string" && personal.test(x)))) {
        return decline("unsupported_or_mixed_evidence");
      }

      function checked(sourceQuotes) {
        const result = quotePreview({
          asOf: base.asOf, destinationId: base.destinationId,
          rows: [{
            id: row.id, phase: row.phase, itemRef: row.itemRef, specRef: row.specRef,
            unit: row.unit, quantity: row.quantity, channel: row.channel ?? undefined,
            quotes: sourceQuotes,
          }],
        });
        const parsed = result?.rows?.[0];
        const scoped = (q) => object(q) && q.synthetic === true && ref(q.sourceRef) && ref(q.originId)
          && ["primary_quote", "authorized_quote"].includes(q.sourceType)
          && q.destinationId === base.destinationId && q.itemRef === row.itemRef && q.specRef === row.specRef
          && q.unit === row.unit && q.quantity === row.quantity && channels.includes(q.channel)
          && (row.channel === null || q.channel === row.channel)
          && date(q.observedOn) && q.observedOn <= base.asOf && date(q.validThrough)
          && base.asOf <= q.validThrough && q.landedPaise === parsed.knownPaise
          && [q.tax, q.transport].every((x) => object(x) && (
            (x.mode === "included" && x.extraPaise === null)
            || (x.mode === "extra" && money(x.extraPaise))
          ));
        return parsed?.status === "priced" && parsed.id === row.id && parsed.phase === row.phase
          && money(parsed.knownPaise) && Array.isArray(parsed.provenance)
          && parsed.provenance.length > 0 && Array.from(parsed.provenance).every(scoped)
          ? parsed : null;
      }

      let matched;
      try {
        // A single eligible offer must not hide an incompatible or unfinished
        // companion submitted for the same comparison. Then jointly check any
        // disagreement among compatible offers using the shared checker.
        if (quotes.some((quote) => checked([quote]) === null)) {
          return decline("unsupported_or_mixed_evidence");
        }
        matched = checked(quotes);
      } catch {
        return decline("quote_checker_unavailable");
      }
      if (matched === null) return decline("conflicting_or_incomplete_quotes");

      const choices = freeze(matched.provenance.map((quote, i) => freeze({
        choiceId: "quote-" + (i + 1),
        evidenceKind: "scoped_fictional_quote",
        synthetic: true,
        sourceRef: quote.sourceRef, sourceType: quote.sourceType, originId: quote.originId,
        destinationId: quote.destinationId, itemRef: quote.itemRef, specRef: quote.specRef,
        unit: quote.unit, quantity: quote.quantity, channel: quote.channel,
        observedOn: quote.observedOn, validThrough: quote.validThrough,
        taxMode: quote.tax.mode, taxExtraPaise: quote.tax.extraPaise,
        transportMode: quote.transport.mode, transportExtraPaise: quote.transport.extraPaise,
        landedPaise: quote.landedPaise,
      })));
      const assessment = freeze({ status: "match_for_selection", reason: null, choices, draft: base });
      assessed.set(assessment, { base, rowId: row.id, choices });
      return assessment;
    }

    function selectQuote(input) {
      const reject = (reason) => freeze({
        status: "review_required", reason, draft: object(input) && input.draft === active ? active : null,
      });
      if (!object(input) || input.selected !== true) return reject("explicit_selection_required");
      const assessment = assessed.get(input.assessment);
      if (assessment === undefined || used.has(input.assessment)) return reject("unchecked_or_reused_result");
      if (active == null || input.draft !== active || assessment.base !== active) return reject("stale_draft");
      const chosen = input.choiceId === undefined && assessment.choices.length === 1
        ? assessment.choices[0]
        : assessment.choices.find((choice) => choice.choiceId === input.choiceId);
      if (!chosen) return reject("specific_quote_required");
      used.add(input.assessment);
      return freeze({
        status: "selected_for_rehearsal", reason: null,
        draft: reviseSelection(active, assessment.rowId, freeze({ ...chosen, evidenceKind: "selected_fictional_quote" })),
      });
    }

    function compareBusinessCash(input) {
      if (!object(input) || input.optedIn !== true || !money(input.cashPaise)
          || active === null || input.draft !== active || active.status !== "complete") return null;
      return Math.max(0, active.firstCyclePaise - input.cashPaise);
    }

    return freeze({ draft, checkQuote, selectQuote, compareBusinessCash, clear });
  }

  return freeze({ create });
});
