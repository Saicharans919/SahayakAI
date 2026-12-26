/* Optional fictional first-customer rehearsal. No contact, payment, data
 * persistence, promotion of simulated interest, or verified market evidence.
 * Use textContent for authored fields. Do not collect names or exact addresses.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FirstCustomerPractice = api;
})(globalThis, function createFirstCustomerPractice() {
  "use strict";

  const freeze = Object.freeze;
  const bases = new WeakMap();
  const textFields = [
    "idea", "question", "sellingLocality", "buyer", "buyerNeed", "usualWay",
    "offerUnit", "channel", "capacity",
  ];
  const variables = ["time", "handover", "quantity", "channel", "price"];
  const fitValues = ["fits", "mismatch", "unknown"];
  const exceptions = ["missed_handover", "unavailable_item", "out_of_scope", "cannot_finish",
    "refusal", "other"];
  const safeStops = ["stop_unavailable", "recheck_on_paper", "time_dry_run", "roleplay", "sketch"];
  const control = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u;
  const privatePattern = /[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|(?:^|[^\d])(?:\+?91[ .-]?)?[6-9](?:[ ().-]?\d){9}(?!\d)|(?:^|[^\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)/u;
  const unknownText = new Set(["not sure", "unknown", "not observed", "?", "-", "पता नहीं", "తెలియదు"]);
  const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

  function canonical(text) {
    return text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
  }

  function readText(raw, limit, errors) {
    if (raw == null || (typeof raw === "string" && (raw.trim() === "" || unknownText.has(canonical(raw))))) {
      return null;
    }
    if (typeof raw !== "string" || raw.length > limit || control.test(raw)) {
      errors.bad = true;
      return null;
    }
    if (privatePattern.test(raw)) {
      errors.private = true;
      return null;
    }
    return raw;
  }

  function readTerms(raw, errors) {
    if (!object(raw) || Object.keys(raw).some((name) => !variables.includes(name))) return null;
    return Object.fromEntries(variables.map((name) => [name, readText(raw[name], 100, errors)]));
  }

  function fitFor(raw) {
    const normalize = (value) => fitValues.includes(value) ? value : "unknown";
    return object(raw)
      ? { buyer: normalize(raw.buyer), capacity: normalize(raw.capacity) }
      : { buyer: "unknown", capacity: "unknown" };
  }

  function plan(raw) {
    const input = object(raw) ? raw : {};
    let facts = null;
    let comparison = null;
    let basis = null;
    let selected = null;
    const result = (status, reason, nextStep, clarification = null) => {
      const outcome = freeze({
        status, reason, nextStep, clarification, facts, comparison, selected,
        fictional: true, evidence: "none",
      });
      if (basis !== null) bases.set(outcome, basis);
      return outcome;
    };

    // Stop clears before reading text or evaluating anything. The UI is
    // responsible for clearing the inputs/back-navigation and browser state.
    if (input.choice === "stop") return result("pause", "cleared", "none");
    if (input.fictional !== true) {
      return result("pause", "practice_only", "continue_only_as_fictional_practice");
    }
    if (input.safety === "prohibited" || input.fallback === "prohibited") {
      return result("pause", "prohibited_action", "make_no_contact_payment_or_commitment");
    }

    const errors = { bad: false, private: false };
    const collected = {};
    for (const field of textFields) {
      collected[field] = readText(input[field], ["idea", "question"].includes(field) ? 450 : 180, errors);
    }
    const a = object(input.options) ? readTerms(input.options.a, errors) : null;
    const b = object(input.options) ? readTerms(input.options.b, errors) : null;
    if (errors.private) {
      return result("unknown", "personal_detail_not_used", "use_anonymous_example",
        "non_personal_context");
    }
    if (errors.bad) return result("unknown", "invalid_text", "use_short_plain_text", "brief_context");
    facts = freeze(collected);

    // A negative or 'keep the usual' response does not need to be justified.
    if (input.choice === "usual" || input.choice === "neither") {
      selected = input.choice;
      return result("pause", "keep_usual_or_neither", "stop_without_spending");
    }

    const need = (reason, clarification) => result("unknown", reason, "clarify_one_fact", clarification);
    if (!facts.idea && !facts.question) return need("idea_or_question_missing", "idea_or_question");
    for (const field of ["sellingLocality", "buyer", "buyerNeed", "usualWay", "offerUnit", "channel",
      "capacity"]) {
      if (!facts[field]) return need("essential_context_missing", field);
    }
    if (!variables.includes(input.variable)) return need("choose_one_variable", "variable");
    if (!a || !b) return need("two_options_required", "two_options");

    const comparable = (value) => value === null ? null : canonical(value);
    const different = variables.filter((variable) => comparable(a[variable]) !== comparable(b[variable]));
    if (different.length > 1) return need("multiple_terms_changed", "change_only_one_term");
    if (!different.length) return need("options_equal", "different_option_values");
    if (different[0] !== input.variable) return need("different_term_than_selected", "selected_variable");
    if (!a[input.variable] || !b[input.variable]) return need("option_value_missing", "two_option_values");

    const usual = canonical(facts.usualWay);
    if ([a[input.variable], b[input.variable]].some((value) => canonical(value) === usual)) {
      return need("usual_way_not_distinct", "distinct_usual_way");
    }
    comparison = freeze({
      variable: input.variable,
      a: a[input.variable],
      b: b[input.variable],
      usualWay: facts.usualWay,
    });
    // For optional back-navigation/edit validation. This is a private process
    // comparison, not a saved identifier or confirmation. Changing unrelated
    // wording in the optional question does not invalidate the actual offer.
    basis = JSON.stringify([
      textFields.filter((field) => field !== "question").map((field) => facts[field]),
      input.variable, a, b,
    ]);
    if (input.previous != null && bases.get(input.previous) !== basis) {
      // Do not use the invalidated response as proof the new comparison was
      // opened. A fresh plan starts without the old response/fallback.
      basis = null;
      return result("unknown", "comparison_changed", "clear_previous_response_and_fallback",
        "fresh_mock_response");
    }

    if (["mixed", "hesitation", "not_sure"].includes(input.choice)) {
      selected = input.choice;
      return result("unknown", input.choice, "do_not_count_as_interest", "one_unsure_condition");
    }
    if (input.choice !== "a" && input.choice !== "b") {
      return result("unknown", "no_mock_response", "show_both_options_and_usual_way",
        "mock_response");
    }
    selected = input.choice;
    const aFit = fitFor(object(input.fit) ? input.fit.a : undefined);
    const bFit = fitFor(object(input.fit) ? input.fit.b : undefined);
    const selectedFit = selected === "a" ? aFit : bFit;
    const fails = (fit) => fit.buyer === "mismatch" || fit.capacity === "mismatch";
    if (selectedFit.buyer === "unknown") return need("buyer_fit_unknown", "fictional_buyer_fit");
    if (selectedFit.capacity === "unknown") return need("capacity_fit_unknown", "fictional_capacity_fit");
    if (fails(aFit) && fails(bFit)) {
      return result("pause", "both_options_fail", "stop_without_spending");
    }
    if (fails(selectedFit)) {
      return input.repairable === true
        ? result("revise", "chosen_option_mismatch", "change_one_term_and_recompare")
        : result("pause", "chosen_option_mismatch", "stop_without_spending");
    }
    if (!exceptions.includes(input.exception) || !safeStops.includes(input.fallback)) {
      return result("revise", "safe_exception_answer_missing", "choose_a_no_purchase_fallback",
        "safe_exception_answer");
    }
    return result("practise", "fictional_example_fits", "dry_run_only_no_sale");
  }

  return freeze({ plan });
});
