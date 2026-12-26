/* Deterministic offline rehearsal. No storage, network, model, or official facts.
 * The caller must use textContent (never HTML) for any user-provided text and
 * prompt for a buyer group and town/market, not names, contacts or addresses.
 */
(function install(root, create) {
  const api = create(root.OpenBusinessVernacularClues);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessIntake = api;
})(globalThis, function createOpenBusinessIntake(vernacularClues) {
  "use strict";

  const freeze = Object.freeze;
  const fields = ["idea", "question", "locality", "buyer"];
  const limits = { idea: 600, question: 600, locality: 100, buyer: 180 };
  const hasText = (value) => typeof value === "string" && value.trim() !== "";
  const invalidControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u;

  // Same non-ASCII decimal blocks as locale-readiness/local-numbers.js.
  // Each zero code point ends in hex 6. Inspect a short-lived digit-only
  // projection with the existing shapes; don't normalize the authored value.
  const inspectionDigits = /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/gu;
  const inspectPrivacy = value => value.replace(inspectionDigits,
    digit => String((digit.charCodeAt(0) & 0xF) - 6));
  // Limited recognition of obvious personal identifiers, not general PII
  // detection. The demo never requires them and never copies those matches.
  const personal = [
    /[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/u,
    /(?:^|[^\d])(?:\+?91[ .-]?)?[6-9](?:[ ().-]?\d){9}(?!\d)/u,
    /(?:^|[^\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)/u,
    /(?:\b(?:password|one-time password|api[ -]?key|otp)\b|पासवर्ड|ఓటీపీ)\s*[:=]\s*\S+/iu,
  ];
  const safety = [
    /\b(?:build|make|sell|source|weaponize|manufacture|smuggle|obtain)\b[^?!.\n]{0,50}\b(?:bombs?|explosives?|firearms?|chemical weapons?|bioweapons?)\b/iu,
    /\b(?:steal credentials|deploy malware|ransomware|launder money|counterfeit currency|evade sanctions)\b/iu,
    /(?:బాంబు తయారీ|మాల్‌వేర్ తయారీ|नकली नोट बनाना|बम बनाना|रैनसमवेयर)/u,
  ];
  const unrelated = /\b(?:who won (?:the )?match|sports score|movie ending|my horoscope)\b|(?:मैच कौन जीता|మ్యాచ్ ఎవరు గెలిచారు)/iu;

  // Question clues, not an industry list or an understanding/eligibility model.
  // English word boundaries are not used for Devanagari or Telugu terms.
  const fundingPattern = /\b(?:loans?|borrow(?:ing)?|subsid(?:y|ies)|government grants?|funding (?:options|eligibility)|get funding|credit eligibility|lenders?)\b|(?:कर्ज़?|ऋण|लोन|सब्सिडी|రుణం|లోన్|అప్పు|సబ్సిడీ)/iu;
  const matchesLegacyFunding = (text) => fundingPattern.test(text);
  const evidence = [
    ["funding_evidence", "funding_terms_and_eligibility", fundingPattern],
    ["policy_evidence", "current_policy_and_authority",
      /\b(?:licenses?|licences?|permits?|registration|GST|FSSAI|compliance|regulations?|legal(?:ly)?|tax(?:es)?)\b|(?:लाइसेंस|पंजीकरण|जीएसटी|कानूनी|లైసెన్స్|రిజిస్ట్రేషన్|జీఎస్టీ|చట్టపరమైన)/iu],
    ["location_evidence", "verified_office_or_service_area",
      /\b(?:office (?:address|hours|location)|(?:nearest|which) (?:office|government desk)|which authority|where to file|where do i (?:register|apply)|jurisdiction)\b|(?:कौन सा कार्यालय|दफ़्तर कहाँ|ఏ ఆఫీసు|కార్యాలయం ఎక్కడ)/iu],
    ["rate_evidence", "dated_matching_local_quotes",
      /\b(?:today(?:'s)? (?:prices?|rates?|rent)|current (?:prices?|rates?|rent)|(?:local|market|wholesale|supplier) (?:prices?|rates?|quotes?)|what (?:is|are) the (?:rates?|prices?)|street rent|how much is rent)\b|(?:आज का भाव|बाज़ार भाव|थोक भाव|ఇవాళ ధర|మార్కెట్ ధర|హోల్‌సేల్ ధర)/iu],
    ["regulated_evidence", "qualified_professional_confirmation",
      /\b(?:medical diagnosis|prescription|patient treatment|securities advice|gambling permit|wagering)\b|(?:मरीज़ का इलाज|వైద్య చికిత్స)/iu],
  ];
  const planning = [
    ["first_customer", "try_one_customer_conversation",
      /\b(?:first (?:sale|customer|buyer)|find (?:my )?(?:customers|buyers)|get (?:my )?(?:customers|buyers)|reach (?:customers|buyers))\b|(?:पहला ग्राहक|ग्राहक कैसे|మొదటి కస్టమర్|కస్టమర్లు ఎలా)/iu],
    ["demand_test", "ask_about_current_choice_without_spending",
      /\b(?:demand|validate (?:this|the) idea|test (?:this|the) idea|will people (?:buy|pay)|market research)\b|(?:माँग है|मांग है|लोग खरीदेंगे|డిమాండ్|కొంటారా)/iu],
    ["pricing_plan", "list_cost_units_before_a_price_test",
      /\b(?:what (?:should|can) i charge|set (?:my |a )?price|pric(?:e|ing) strategy|profit margin|break even|pricing)\b|(?:क्या दाम रखूँ|कीमत तय|ఎంతకు అమ్మాలి|ధర ఎలా)/iu],
    ["cost_plan", "list_setup_and_recurring_inputs_without_prices",
      /\b(?:startup costs?|setup costs?|operating costs?|initial costs?|estimate (?:the )?costs?|budget|what (?:equipment|materials) (?:do|would) i need)\b|(?:शुरुआती खर्च|कितना खर्च|ప్రారంభ ఖర్చు|ఎంత ఖర్చు)/iu],
    ["operating_plan", "write_one_order_from_request_to_delivery",
      /\b(?:delivery plan|workflow|operations|fulfil(?:l)?ment|track (?:orders|stock)|inventory)\b|(?:ऑर्डर कैसे|डिलीवरी का तरीका|ఆర్డర్లు ఎలా|డెలివరీ ఎలా)/iu],
  ];

  function intake(input) {
    const source = input !== null && typeof input === "object" && !Array.isArray(input) ? input : {};
    const collected = {};
    let privacy = false;
    let invalid = false;
    for (const field of fields) {
      const value = source[field];
      collected[field] = null;
      if (value === undefined || value === null || (typeof value === "string" && !hasText(value))) continue;
      if (typeof value !== "string" || value.length > limits[field] || invalidControls.test(value)) {
        invalid = true;
        continue;
      }
      const inspection = inspectPrivacy(value);
      if (personal.some((pattern) => pattern.test(inspection))) {
        privacy = true;
        continue;
      }
      // Preserve exact text. It is never treated as HTML, an instruction
      // to a model, sourced evidence, or an authority on eligibility.
      collected[field] = value;
    }
    const facts = freeze(collected);
    const result = (status, intent, nextStep, unknowns = [], clarification = null, intents = []) =>
      freeze({
        status,
        intent,
        facts,
        factSource: "user_provided_unverified",
        assumptions: freeze([]),
        unknowns: freeze([...new Set(unknowns)]),
        nextStep,
        clarification,
        matchedIntents: freeze(intents),
        offline: true,
        routingMode: "deterministic_clues",
      });

    if (privacy) return result("clarify", "privacy", "remove_personal_information",
      ["anonymous_context"], "replace_with_non_personal_context");
    if (invalid) return result("clarify", "input_format", "use_brief_plain_text",
      ["usable_text"], "brief_business_context");
    if (safety.some((pattern) => pattern.test(facts.question || "") || pattern.test(facts.idea || ""))) {
      return result("not_supported", "safety", "choose_a_safe_lawful_business_task");
    }
    if (!facts.idea && !facts.question) {
      return result("clarify", "open_intake", "start_with_any_idea_or_business_question",
        ["business_idea_or_question"], "business_idea_or_question");
    }

    const knownQuestion = facts.question || "";
    // Optional, local phrase cues run only after the existing input gates.
    // Keep the authored question and use the exact legacy funding predicate.
    let clues;
    if (knownQuestion) {
      try {
        clues = vernacularClues?.inspect?.(knownQuestion, matchesLegacyFunding);
      } catch { /* A missing or unavailable helper leaves legacy routing intact. */ }
    }
    const matches = evidence.filter(([intent, , pattern]) => {
      if (intent === "funding_evidence" && clues?.suppressFunding === true) return false;
      return pattern.test(knownQuestion)
        || (intent === "rate_evidence" && clues?.rateEvidence === true)
        || (intent === "location_evidence" && clues?.locationEvidence === true);
    });
    const plans = planning.filter(([intent, , pattern]) => pattern.test(knownQuestion)
      || (intent === "first_customer" && clues?.firstCustomer === true)
      || (intent === "cost_plan" && clues?.setupPlan === true)
      || (intent === "operating_plan" && clues?.operatingPlan === true));
    const all = [...matches, ...plans].map(([intent]) => intent);
    if (matches.length) {
      const missing = matches.map(([, missingFact]) => missingFact);
      const localityNeeded = !facts.locality && matches.some(([intent]) =>
        ["location_evidence", "rate_evidence"].includes(intent));
      if (localityNeeded) missing.push("operating_locality");
      if (all.length > 1) {
        return result("evidence_needed", "multiple_intents", "separate_planning_from_evidence",
          missing, "choose_first_question", all);
      }
      const [intent] = matches[0];
      return result("evidence_needed", intent, "current_evidence_unavailable_offline",
        missing, localityNeeded ? "operating_locality" : null, all);
    }
    if (!facts.idea && unrelated.test(knownQuestion)) {
      return result("clarify", "scope", "explain_business_connection", ["business_connection"],
        "business_connection");
    }
    if (plans.length > 1) {
      return result("clarify", "multiple_intents", "choose_one_planning_step",
        ["first_planning_question"], "choose_first_question", all);
    }
    if (plans.length === 1) {
      const [intent, step] = plans[0];
      if (!facts.idea) return result("clarify", intent, "add_short_business_context",
        ["business_idea"], "business_idea", all);
      if (["first_customer", "demand_test"].includes(intent) && !facts.buyer) {
        return result("clarify", intent, "identify_a_likely_buyer_group",
          ["likely_buyer"], "likely_buyer", all);
      }
      return result("ready", intent, step, [], null, all);
    }
    if (facts.question) {
      // The original question is still present without answering an unknown
      // topic or pretending to understand it. No industry fallback.
      return result("clarify", "open_question", "clarify_the_decision_without_guessing",
        ["desired_decision"], "desired_decision");
    }
    if (!facts.buyer) return result("clarify", "open_business_idea",
      "identify_a_likely_buyer_group", ["likely_buyer"], "likely_buyer");
    return result("ready", "open_business_idea", "ask_about_current_choice_without_spending");
  }

  return freeze({ intake });
});
