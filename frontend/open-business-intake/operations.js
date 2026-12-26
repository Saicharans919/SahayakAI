/* Open operating rehearsal: no records, orders, writes, contacts or market facts.
 * Render authored strings as plain text. Use sample area/buyer-group labels,
 * not addresses, account details, identities or contact information.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessOperations = api;
})(globalThis, function createOpenBusinessOperations() {
  "use strict";

  const freeze = Object.freeze;
  const state = new WeakMap();
  const fields = ["idea", "sellingLocality", "operatingLocality", "buyer"];
  const templates = [
    ["request", "check_what_is_being_requested", ["idea", "buyer", "sellingLocality"]],
    ["prepare", "outline_how_to_prepare_or_perform_it", ["idea", "operatingLocality"]],
    ["finish", "define_how_to_confirm_completion", ["idea", "buyer", "sellingLocality", "operatingLocality"]],
  ];
  const rehearsals = {
    order: ["ask_which_request_detail_is_missing", ["idea", "buyer", "sellingLocality"]],
    delivery: ["do_not_mark_handover_complete_when_unclear", ["buyer", "sellingLocality", "operatingLocality"]],
    payment: ["do_not_mark_payment_received_when_unconfirmed", ["buyer", "sellingLocality"]],
  };
  const controls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u;
  // Same non-ASCII decimal blocks as locale-readiness/local-numbers.js.
  // Each zero code point ends in hex 6. Inspect a short-lived digit-only
  // projection with the existing shapes; don't normalize the authored value.
  const inspectionDigits = /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/gu;
  const inspectPrivacy = value => value.replace(inspectionDigits,
    digit => String((digit.charCodeAt(0) & 0xF) - 6));
  const privateText = /[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|(?:^|[^\d])(?:\+?91[ .-]?)?[6-9](?:[ ().-]?\d){9}(?!\d)|(?:^|[^\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)|\b(?:OTP|account number|api key|password)\s*[:=]\s*\S+/iu;
  const noFact = new Set(["not sure", "unknown", "not observed", "-", "?", "पता नहीं", "తెలియదు"]);
  const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const id = (x) => typeof x === "string" && x === x.trim() && /^[a-z][a-z0-9_-]{0,39}$/.test(x);

  function text(value, limit, errors) {
    if (value == null) return null;
    if (typeof value !== "string" || value.length > limit || controls.test(value)) {
      errors.invalid = true;
      return null;
    }
    if (value.trim() === "" || noFact.has(value.trim().toLowerCase())) return null;
    if (privateText.test(inspectPrivacy(value))) {
      errors.private = true;
      return null;
    }
    return value;
  }

  function steps(input, errors) {
    if (input.stages === undefined) {
      return templates.map(([id, prompt, dependsOn]) => ({ id, prompt, dependsOn, source: "template" }));
    }
    if (!Array.isArray(input.stages) || input.stages.length > 12) {
      errors.invalid = true;
      return [];
    }
    const seen = new Set();
    const output = [];
    for (const stage of input.stages) {
      if (!object(stage) || !id(stage.id) || seen.has(stage.id)) {
        errors.invalid = true;
        continue;
      }
      seen.add(stage.id);
      const label = text(stage.label, 150, errors);
      const notes = text(stage.notes, 280, errors);
      const selectedFields = stage.dependsOn === undefined ? fields : stage.dependsOn;
      if (!label || !Array.isArray(selectedFields) || selectedFields.length > fields.length
          || Array.from(selectedFields).some((field) => !fields.includes(field))
          || new Set(selectedFields).size !== selectedFields.length) {
        errors.invalid = true;
        continue;
      }
      // Every stage describes this offer; the founder may narrow the locality
      // and buyer dependencies, but never opt out of changes to the offer itself.
      const dependsOn = fields.filter((field) => field === "idea" || selectedFields.includes(field));
      output.push({ id: stage.id, label, notes, dependsOn, source: "user_authored" });
    }
    return output;
  }

  function exceptionInput(raw, errors) {
    if (raw == null) return null;
    if (!object(raw) || typeof raw.kind !== "string" || !Object.hasOwn(rehearsals, raw.kind)) {
      errors.invalid = true;
      return null;
    }
    const [prompt, dependsOn] = rehearsals[raw.kind];
    return {
      kind: raw.kind,
      detail: text(raw.detail, 280, errors),
      prompt,
      dependsOn,
    };
  }

  function plan(raw) {
    const input = object(raw) ? raw : {};
    const result = (status, reason, clarification, other = {}) => freeze({
      status, reason, clarification, facts: null, question: null, factSource: "user_provided_unverified",
      assumptions: freeze([]), unknowns: freeze([]), changedFacts: freeze([]), proposals: freeze([]),
      evidenceNeeded: freeze([]), exception: null, fictional: true, evidence: "none",
      ...other,
    });

    // Stop returns no authored context and invalidates a provided previous
    // result. Calling UI must clear its own form values and not persist any.
    if (input.stop === true) {
      if (object(input.previous)) state.delete(input.previous);
      return result("stopped", "cleared", null);
    }
    if (input.fictional !== true) return result("stopped", "practice_only", null);

    const errors = { private: false, invalid: false };
    const facts = freeze(Object.fromEntries(fields.map((field) =>
      [field, text(input[field], field === "idea" ? 450 : 180, errors)])));
    const question = text(input.question, 450, errors);
    const authored = steps(input, errors);
    const requestedException = exceptionInput(input.exception, errors);
    if (errors.private) return result("clarify", "personal_detail_not_used", "anonymous_context");
    if (errors.invalid) return result("clarify", "invalid_short_text_or_stage", "operating_plan_inputs");

    const prior = object(input.previous) ? state.get(input.previous) : undefined;
    const priorMissing = input.previous != null && prior === undefined;
    const changedFacts = prior ? fields.filter((field) => prior.facts[field] !== facts[field]) : [];
    const unknowns = fields.filter((field) => facts[field] === null);
    const pending = new Map();
    const proposals = authored.map((stage) => {
      const fingerprint = JSON.stringify(stage);
      const unknownInputs = stage.dependsOn.filter((f) => facts[f] === null);
      const changedInputs = stage.dependsOn.filter((f) => changedFacts.includes(f));
      const needsReview = priorMissing || changedInputs.length > 0
        || (prior && prior.pending.get(stage.id) === fingerprint);
      if (needsReview) pending.set(stage.id, fingerprint);
      return freeze({
        ...stage,
        status: needsReview ? "needs_review" : unknownInputs.length ? "needs_context" : "proposed",
        dependsOn: freeze([...stage.dependsOn]),
        unknownInputs: freeze(unknownInputs),
        changedInputs: freeze(changedInputs),
        editable: true,
      });
    });

    const evidenceNeeded = [];
    if (facts.buyer !== null) evidenceNeeded.push("actual_buyer_requirements_unverified");
    if (facts.sellingLocality !== null && facts.operatingLocality !== null) {
      evidenceNeeded.push("actual_service_or_handover_conditions_unverified");
    }
    if (authored.length > 0) evidenceNeeded.push("capacity_and_safety_not_verified");

    let rehearsed = null;
    let pendingException = null;
    if (requestedException !== null) {
      const fingerprint = JSON.stringify(requestedException);
      const unknownInputs = requestedException.dependsOn.filter((f) => facts[f] === null);
      const requireReview = priorMissing || requestedException.dependsOn.some((f) => changedFacts.includes(f))
        || (prior && prior.pendingException === fingerprint);
      if (requireReview) pendingException = fingerprint;
      rehearsed = freeze({
        kind: requestedException.kind,
        detail: requestedException.detail,
        prompt: requestedException.prompt,
        status: requireReview ? "needs_review" : unknownInputs.length ? "needs_context" : "rehearse_only",
        unknownInputs: freeze(unknownInputs),
        fictional: true,
      });
    }
    const clarification = unknowns[0] ?? null;
    const out = result(
      clarification === null ? "draft" : "clarify",
      clarification === null ? "operating_rehearsal_only" : "one_missing_context_fact",
      clarification,
      {
        facts,
        question,
        unknowns: freeze(unknowns),
        changedFacts: freeze(changedFacts),
        proposals: freeze(proposals),
        evidenceNeeded: freeze(evidenceNeeded),
        exception: rehearsed,
      },
    );
    state.set(out, { facts, pending, pendingException });
    return out;
  }

  return freeze({ plan });
});
