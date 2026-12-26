/* Reference-type checklist for in-scope FICTIONAL intake only. No facts
 * found, searches, links, real evidence ingestion, network or persistence.
 * The host supplies the reviewed bundled intake code, never a provider or
 * a caller-added result. Returned keys are closed enums for local UI copy.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessEvidenceChecklist = api;
})(globalThis, function createEvidenceChecklist() {
  "use strict";

  const freeze = Object.freeze;
  const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const own = (x, key) => object(x) && Object.hasOwn(x, key) ? x[key] : undefined;
  const handle = (x) => typeof x === "string" && x === x.trim() && /^[a-z][a-z0-9_-]{0,39}$/.test(x);
  const paise = (x) => Number.isSafeInteger(x) && x >= 0;
  const placeKeys = freeze({ selling: "sellingKey", operating: "operatingKey", delivery: "deliveryKey" });

  const marketRoles = freeze(["selling", "operating", "delivery"]);
  const jurisdictionRoles = freeze(["selling", "operating"]);
  const define = (unknownKey, referenceType, localityRoles, localityRequired, checks) => freeze({
    unknownKey, referenceType, localityRoles, localityRequired, checks: freeze(checks),
  });
  const topics = freeze({
    rate_evidence: define("dated_matching_local_quotes", "dated_local_quote", marketRoles, true, [
      "match_exact_item_spec_unit_and_quantity",
      "match_quote_to_the_selected_place_role",
      "check_quote_issue_date_and_valid_through",
      "check_all_charges_and_explicit_zero_separately",
    ]),
    policy_evidence: define("current_policy_and_authority", "current_competent_authority_publication",
      jurisdictionRoles, true, [
        "match_activity_and_governing_area",
        "check_rule_effective_date_and_responsible_authority",
        "confirm_published_requirements_without_inferring_eligibility",
      ]),
    location_evidence: define("verified_office_or_service_area", "official_service_area_reference",
      jurisdictionRoles, true, [
        "match_activity_and_responsible_service_area",
        "check_the_current_official_reference_date",
        "do_not_infer_branch_or_jurisdiction_from_postal_area",
      ]),
    funding_evidence: define("funding_terms_and_eligibility", "current_provider_terms_disclosure",
      jurisdictionRoles, false, [
        "identify_published_scheme_scope_without_selecting_a_provider",
        "check_effective_dates_and_full_terms_without_assessing_affordability",
        "keep_stated_criteria_separate_from_eligibility_and_approval",
      ]),
  });
  const topicIds = freeze(Object.keys(topics));
  const recognized = new Set([...topicIds, "regulated_evidence", "first_customer", "demand_test",
    "pricing_plan", "cost_plan", "operating_plan"]);
  const recognizedUnknowns = new Set([
    ...Object.values(topics).map((item) => item.unknownKey),
    "qualified_professional_confirmation", "operating_locality",
  ]);

  function chosenScope(raw) {
    if (raw == null) return freeze({});
    if (!object(raw)) return null;
    const scope = {};
    for (const key of Object.values(placeKeys)) {
      const value = own(raw, key);
      if (value != null && !handle(value)) return null;
      scope[key] = value ?? null;
    }
    return freeze(scope);
  }

  function acceptedTopicIds(result) {
    if (result?.status !== "evidence_needed" || result.offline !== true
        || result.routingMode !== "deterministic_clues" || result.factSource !== "user_provided_unverified"
        || !Array.isArray(result.assumptions) || result.assumptions.length !== 0
        || !Array.isArray(result.matchedIntents) || result.matchedIntents.length > recognized.size
        || !Array.isArray(result.unknowns) || result.unknowns.length > recognizedUnknowns.size) return null;
    const matched = Array.from(result.matchedIntents);
    const unknowns = Array.from(result.unknowns);
    if (!matched.length || !matched.every((key) => recognized.has(key))
        || new Set(matched).size !== matched.length || !unknowns.every((key) => recognizedUnknowns.has(key))) return null;
    if (result.intent === "multiple_intents") {
      if (matched.length < 2 || result.nextStep !== "separate_planning_from_evidence") return null;
    } else if (matched.length !== 1 || matched[0] !== result.intent
        || result.nextStep !== "current_evidence_unavailable_offline") return null;
    if (topicIds.some((topic) => matched.includes(topic) !== unknowns.includes(topics[topic].unknownKey))) return null;
    return freeze(matched.filter((topic) => topicIds.includes(topic)));
  }

  // A number here is an optional fictional practice annotation. It is not
  // part of eligibility, a submitted evidence record, a quote or a real fact.
  function practiceAmount(raw) {
    if (raw == null) return "unknown";
    if (!object(raw) || own(raw, "basis") !== "fictional_rehearsal") return null;
    const amount = own(raw, "paise");
    switch (own(raw, "state")) {
      case "unknown": return amount == null ? "unknown" : null;
      case "zero": return paise(amount) && amount === 0 ? "explicit_fictional_zero" : null;
      case "positive": return paise(amount) && amount > 0 ? "explicit_fictional_nonzero" : null;
      default: return null;
    }
  }

  function create(intakeApi) {
    const intake = typeof own(intakeApi, "intake") === "function" ? intakeApi.intake : null;
    let active = null;
    let selection = null;
    let currentStep = null;
    const answer = (status, reason, details = {}) => freeze({
      status, reason, draft: null, topics: freeze([]), topic: null, localityRole: null,
      referenceType: null, check: null, clarification: null, practiceAmountState: "unknown",
      fictional: true, evidenceState: "not_verified", value: null,
      ...details,
    });
    const resetSelection = () => { selection = null; currentStep = null; };
    function clear() {
      active = null;
      resetSelection();
      return answer("unknown", "cleared");
    }

    function begin(input) {
      clear();
      if (own(input, "fictional") !== true) return answer("unknown", "fictional_only");
      if (intake === null) return answer("unknown", "intake_unavailable");
      const scope = chosenScope(own(input, "scope"));
      const context = own(input, "context");
      if (scope === null || !object(context)) return answer("unknown", "malformed_context");
      let result, allowed;
      try {
        result = intake(Object.fromEntries(["idea", "question", "locality", "buyer"].map((key) =>
          [key, own(context, key)])));
        allowed = acceptedTopicIds(result);
      } catch {
        return answer("unknown", "intake_unavailable");
      }
      if (["privacy", "input_format"].includes(result?.intent) || result?.status === "not_supported") {
        return answer("unknown", "private_unsafe_or_unusable");
      }
      if (allowed === null || !allowed.length) return answer("unknown", "no_supported_evidence_question");
      const draft = freeze({ kind: "fictional_evidence_checklist_draft", fictional: true });
      active = { draft, scope, allowed };
      // Only routed topic codes. Nothing here is a verified fact or a finding.
      return answer("choose_topic", "select_one_routed_topic", { draft, topics: allowed });
    }

    function beginSelectedRate(input) {
      clear();
      if (own(input, "fictional") !== true || own(input, "selected") !== true) {
        return answer("unknown", "explicit_rate_practice_required");
      }
      if (intake === null) return answer("unknown", "intake_unavailable");
      const scope = chosenScope(own(input, "scope"));
      const context = own(input, "context");
      if (scope === null || !object(context)) return answer("unknown", "malformed_context");
      const request = Object.fromEntries(["idea", "question", "locality", "buyer"].map(key => [key, own(context, key)]));
      function isUnroutedDecision(result) {
        return result?.status === "clarify" && result.intent === "open_question"
          && result.clarification === "desired_decision" && result.nextStep === "clarify_the_decision_without_guessing"
          && result.offline === true && result.routingMode === "deterministic_clues"
          && result.factSource === "user_provided_unverified"
          && Array.isArray(result.matchedIntents) && result.matchedIntents.length === 0
          && Array.isArray(result.assumptions) && result.assumptions.length === 0
          && Array.isArray(result.unknowns) && result.unknowns.length === 1 && result.unknowns[0] === "desired_decision"
          && result.facts?.question === request.question;
      }
      try {
        if (typeof request.idea !== "string" || !request.idea.trim() ||
            typeof request.question !== "string" || !request.question.trim()) {
          return answer("unknown", "no_open_decision_for_rate_practice");
        }
        const result = intake(request);
        const alone = intake({question:request.question});
        if (!isUnroutedDecision(result) || !isUnroutedDecision(alone) ||
            Object.keys(request).some(key => result.facts[key] !== (request[key] || null))) {
          return answer("unknown", "no_open_decision_for_rate_practice");
        }
      } catch { return answer("unknown", "intake_unavailable"); }
      const allowed = freeze(["rate_evidence"]);
      const draft = freeze({ kind: "fictional_evidence_checklist_draft", fictional: true });
      // The topic came from a choice, not from a classified or amended answer.
      active = { draft, scope, allowed };
      return answer("choose_topic", "select_one_explicit_practice_topic", { draft, topics: allowed });
    }

    function showStep() {
      const { topic, localityRole, practiceAmountState, index } = selection;
      const definition = topics[topic];
      const fields = { draft: active.draft, topic, localityRole, practiceAmountState };
      if (index >= definition.checks.length) {
        resetSelection();
        return answer("unknown", "no_evidence_checked", fields);
      }
      currentStep = answer("check", "fictional_checklist_not_a_finding", {
        ...fields, referenceType: definition.referenceType, check: definition.checks[index],
      });
      return currentStep;
    }

    function select(input) {
      if (active === null || own(input, "draft") !== active.draft) return answer("unknown", "stale_draft");
      resetSelection();
      const topic = own(input, "topic");
      if (own(input, "selected") !== true) return answer("choose_topic", "explicit_topic_selection_required",
        { draft: active.draft, topics: active.allowed });
      if (!active.allowed.includes(topic)) return answer("unknown", "topic_not_routed");
      const definition = topics[topic];
      const role = own(input, "localityRole") ?? null;
      const common = { draft: active.draft, topic };
      if (role === null && definition.localityRequired) {
        return answer("clarify", "place_role_required", { ...common, clarification: "choose_place_role" });
      }
      if (role !== null && !definition.localityRoles.includes(role)) {
        return answer("clarify", "unsupported_place_role", { ...common, clarification: "choose_place_role" });
      }
      if (role !== null && !active.scope[placeKeys[role]]) {
        return answer("clarify", "place_missing", { ...common, localityRole: role,
          clarification: "supply_selected_place_only" });
      }
      const rawSample = own(input, "sampleCharge");
      const practiceAmountState = rawSample != null && !["rate_evidence", "funding_evidence"].includes(topic)
        ? null : practiceAmount(rawSample);
      if (practiceAmountState === null) return answer("unknown", "unsupported_practice_input");
      selection = { topic, localityRole: role, practiceAmountState, index: 0 };
      return showStep();
    }

    function next(input) {
      if (active === null || own(input, "draft") !== active.draft) return answer("unknown", "stale_draft");
      if (selection === null || currentStep === null || own(input, "previous") !== currentStep) {
        return answer("unknown", "stale_or_unopened_check");
      }
      if (own(input, "continue") !== true) return answer("unknown", "explicit_continue_required");
      selection.index += 1;
      return showStep();
    }

    return freeze({ begin, beginSelectedRate, select, next, clear });
  }

  return freeze({ create, topicIds });
});
