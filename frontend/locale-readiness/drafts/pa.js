/* Punjabi INTAKE HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Gurmukhi copy for the host, including evidence handoff, not the checklist
 * view or the other companions. No active locale or independent review proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessPunjabiDraft = draft;
})(globalThis, function createPunjabiDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ਭਾਸ਼ਾ",
    kicker: "ਕਾਰੋਬਾਰ ਦਾ ਅਭਿਆਸ",
    hero: "ਆਪਣੇ ਵਿਚਾਰ ਤੋਂ ਸ਼ੁਰੂ ਕਰੋ।",
    heroText: "ਪੂਰੀ ਯੋਜਨਾ ਪਹਿਲਾਂ ਤੋਂ ਬਣਾਉਣ ਦੀ ਲੋੜ ਨਹੀਂ। ਤੁਸੀਂ ਕੀ ਕਰਨਾ ਚਾਹੁੰਦੇ ਹੋ, ਆਪਣੇ ਸ਼ਬਦਾਂ ਵਿੱਚ ਦੱਸੋ।",
    demo: "ਇੰਟਰਨੈੱਟ ਤੋਂ ਬਿਨਾਂ ਅਭਿਆਸ",
    businessTitle: "ਕਿਹੜਾ ਕਾਰੋਬਾਰ ਕਰਨ ਦਾ ਵਿਚਾਰ ਹੈ?",
    businessHelp: "ਇੱਕ ਵਾਕ ਕਾਫ਼ੀ ਹੈ। ਦਿੱਤੀਆਂ ਮਿਸਾਲਾਂ ਵਿੱਚੋਂ ਹੀ ਚੁਣਨਾ ਜ਼ਰੂਰੀ ਨਹੀਂ।",
    businessPlaceholder: "ਮਿਸਾਲ: ਆਪਣੇ ਇਲਾਕੇ ਵਿੱਚ ਚਾਹ ਦਾ ਛੋਟਾ ਸਟਾਲ ਲਾਉਣਾ ਹੈ",
    askBusiness: "ਆਪਣੇ ਕਾਰੋਬਾਰ ਬਾਰੇ ਪੁੱਛੋ",
    optionalDetails: "ਜੇ ਚਾਹੋ ਤਾਂ ਆਪਣਾ ਸਵਾਲ, ਇਲਾਕਾ ਜਾਂ ਕਿਹੋ ਜਿਹੇ ਲੋਕ ਖਰੀਦ ਸਕਦੇ ਹਨ, ਦੱਸੋ",
    locality: "ਸਵਾਲ ਕਿਹੜੇ ਇਲਾਕੇ ਬਾਰੇ ਹੈ?",
    localityPlaceholder: "ਸਿਰਫ਼ ਪਿੰਡ, ਸ਼ਹਿਰ ਜਾਂ ਬਾਜ਼ਾਰ ਦਾ ਨਾਂ ਕਾਫ਼ੀ ਹੈ",
    sellingLocality: "ਵੇਚਣ ਜਾਂ ਗਾਹਕ ਨੂੰ ਸਾਮਾਨ ਦੇਣ ਦਾ ਇਲਾਕਾ (ਜੇ ਪਤਾ ਹੋਵੇ)",
    operatingLocality: "ਕੰਮ ਕਰਨ ਦਾ ਇਲਾਕਾ (ਜੇ ਪਤਾ ਹੋਵੇ)",
    operationsOpen: "ਕਾਰੋਬਾਰ ਕਿਵੇਂ ਚੱਲੇਗਾ, ਇਸ ਦਾ ਅਭਿਆਸ ਕਰੋ",
    operationsHint: "ਇਹ ਸਿਰਫ਼ ਅਭਿਆਸ ਹੈ। ਇੱਥੇ ਆਰਡਰ ਨਹੀਂ ਦਿੱਤਾ ਜਾਂਦਾ, ਸਾਮਾਨ ਨਹੀਂ ਸੌਂਪਿਆ ਜਾਂਦਾ ਅਤੇ ਪੈਸੇ ਨਹੀਂ ਦਿੱਤੇ ਜਾਂਦੇ।",
    customerPractice: "ਪਹਿਲੇ ਗਾਹਕ ਲਈ ਅਭਿਆਸ ਖੋਲ੍ਹੋ",
    buyer: "ਕੌਣ ਖਰੀਦ ਸਕਦਾ ਹੈ?",
    buyerPlaceholder: "ਕਿਹੋ ਜਿਹੇ ਗਾਹਕ, ਇਹ ਦੱਸੋ; ਕਿਸੇ ਦਾ ਨਾਂ ਨਹੀਂ",
    initialQuestion: "ਹੁਣ ਕੀ ਪੁੱਛਣਾ ਚਾਹੁੰਦੇ ਹੋ?",
    examples: "ਮਿਸਾਲਾਂ ਵੇਖੋ",
    yourWords: "ਤੁਹਾਡਾ ਲਿਖਿਆ ਹੋਇਆ",
    yourQuestion: "ਤੁਹਾਡਾ ਸਵਾਲ",
    practiceReply: "ਅਭਿਆਸ ਲਈ",
    nextAction: "ਹੁਣ ਅਜ਼ਮਾਉਣ ਲਈ ਇੱਕ ਛੋਟਾ ਕਦਮ",
    useAnswer: "ਇਹ ਜਵਾਬ ਵਰਤੋ",
    askFollowup: "ਆਪਣਾ ਸਵਾਲ ਪੁੱਛੋ",
    skip: "ਹਾਲੇ ਰਹਿਣ ਦਿਓ",
    reset: "ਮੁੜ ਸ਼ੁਰੂ ਕਰੋ",
    privacy: "ਅਭਿਆਸ ਲਈ ਸਿਰਫ਼ ਕਲਪਿਤ ਮਿਸਾਲਾਂ ਵਰਤੋ। ਨਾਂ, ਫ਼ੋਨ ਨੰਬਰ ਜਾਂ ਪੂਰਾ ਪਤਾ ਨਾ ਲਿਖੋ।",
    boundary: "ਇਹ ਪੰਨਾ ਇੰਟਰਨੈੱਟ ਉੱਤੇ ਕੁਝ ਨਹੀਂ ਭੇਜਦਾ। ਇਹ ਅਸਲ ਹਾਲਾਤ ਲਈ ਸਲਾਹ ਨਹੀਂ ਹੈ। ਪੰਨਾ ਬੰਦ ਕਰਨ ਜਾਂ ਰਿਫ਼ਰੈਸ਼ ਕਰਨ ਨਾਲ ਲਿਖਿਆ ਮਿਟ ਜਾਵੇਗਾ।",
    typeIdea: "ਕਾਰੋਬਾਰ ਦਾ ਵਿਚਾਰ ਜਾਂ ਸਵਾਲ ਲਿਖੋ।",
    typeFollowup: "ਜਵਾਬ ਲਿਖੋ ਜਾਂ ਆਪਣਾ ਸਵਾਲ ਪੁੱਛੋ।",
    alreadyTyped: "ਤੁਹਾਡਾ ਵਿਚਾਰ ਉੱਥੇ ਹੀ ਲਿਖਿਆ ਹੈ। ਬਦਲਣਾ ਹੋਵੇ ਤਾਂ ਉਸੇ ਥਾਂ ਬਦਲੋ।",
    idleReady: "ਇੱਕ ਛੋਟਾ ਕਦਮ ਅਜ਼ਮਾਓ",
    clarifyTitle: "ਪਹਿਲਾਂ ਇੱਕ ਗੱਲ ਸਾਫ਼ ਕਰ ਲਈਏ",
    evidenceTitle: "ਇਸ ਗੱਲ ਲਈ ਅਭਿਆਸ ਤੋਂ ਬਾਹਰ ਦੀ ਜਾਣਕਾਰੀ ਜਾਂਚਣੀ ਪਵੇਗੀ",
    scopeTitle: "ਇਸ ਸਵਾਲ ਵਿੱਚ ਇਹ ਅਭਿਆਸ ਮਦਦ ਨਹੀਂ ਕਰ ਸਕਦਾ",
    unavailableTitle: "ਅਭਿਆਸ ਨਹੀਂ ਖੁੱਲ੍ਹਿਆ",
    unavailableBody: "ਜ਼ਿਪ ਵਿੱਚੋਂ ਕੱਢੀਆਂ ਸਾਰੀਆਂ ਫ਼ਾਈਲਾਂ ਇੱਕੋ ਫੋਲਡਰ ਵਿੱਚ ਰੱਖੋ ਅਤੇ ਪੰਨਾ ਮੁੜ ਖੋਲ੍ਹੋ।",
    planningNote: "ਇਹ ਇੰਟਰਨੈੱਟ ਤੋਂ ਬਿਨਾਂ ਕੀਤਾ ਜਾਣ ਵਾਲਾ ਅਭਿਆਸ ਹੈ। ਇਹ ਸਬੂਤ ਨਹੀਂ ਕਿ ਗਾਹਕ ਖਰੀਦਣਗੇ।",
    evidenceNote: "ਇਸ ਪੰਨੇ ਉੱਤੇ ਹੁਣ ਦੇ ਭਾਅ, ਦਫ਼ਤਰ, ਨਿਯਮ ਜਾਂ ਯੋਗਤਾ ਦੀ ਜਾਂਚ ਨਹੀਂ ਹੁੰਦੀ।",
    scopeNote: "ਕਾਰੋਬਾਰ ਬਾਰੇ ਕੋਈ ਹੋਰ ਸੌਖਾ ਤੇ ਸੁਰੱਖਿਅਤ ਸਵਾਲ ਪੁੱਛ ਕੇ ਵੇਖੋ।",
    privacyNote: "ਜਿਸ ਖਾਨੇ ਵਿੱਚ ਨਿੱਜੀ ਜਾਣਕਾਰੀ ਸੀ, ਉਹ ਖਾਲੀ ਕਰ ਦਿੱਤਾ ਹੈ। ਗਾਹਕਾਂ ਦੀ ਕਿਸਮ ਜਾਂ ਇਲਾਕਾ ਦੱਸਣਾ ਕਾਫ਼ੀ ਹੈ।",
    clarifyFollowup: "ਇੱਥੇ ਜਵਾਬ ਲਿਖੋ ਜਾਂ ਆਪਣਾ ਸਵਾਲ ਪੁੱਛੋ",
    askMore: "ਹੋਰ ਕੀ ਪੁੱਛਣਾ ਚਾਹੁੰਦੇ ਹੋ?",
    skipped: "ਉਹ ਗੱਲ ਹਾਲੇ ਰਹਿਣ ਦਿਓ। ਜੋ ਨਹੀਂ ਪਤਾ, ਉਸ ਦਾ ਅੰਦਾਜ਼ਾ ਨਹੀਂ ਲਾਵਾਂਗੇ।",
    brainstorm: "ਪੈਸੇ ਖਰਚਣ ਤੋਂ ਪਹਿਲਾਂ ਇੱਕ ਕਿਸਮ ਦੇ ਗਾਹਕ ਚੁਣੋ ਅਤੇ ਪੁੱਛੋ ਕਿ ਉਹ ਹੁਣ ਕੀ ਵਰਤਦੇ ਹਨ।",
    noInfo: "ਇਸ ਵਾਰ ਤੁਹਾਡਾ ਲਿਖਿਆ ਇੱਥੇ ਨਹੀਂ ਦਿਖਾਇਆ ਗਿਆ।",
    cueAskBuyer: "ਅਜਿਹੇ ਇੱਕ ਗਾਹਕ ਸਮੂਹ ਬਾਰੇ ਦੱਸੋ ਜੋ ਖਰੀਦ ਸਕਦਾ ਹੋਵੇ। ਕਿਸੇ ਦਾ ਨਾਂ ਦੇਣ ਦੀ ਲੋੜ ਨਹੀਂ।",
    cueNoSpend: "ਇੱਕ ਕਲਪਿਤ ਗਾਹਕ ਮੰਨ ਕੇ ਕਾਗਜ਼ ਉੱਤੇ ਇੱਕ ਵਾਰ ਅਭਿਆਸ ਕਰੋ। ਇਸ ਲਈ ਪੈਸੇ ਨਾ ਖਰਚੋ।",
    cueMissingCost: "ਇੱਕ ਖਰਚਾ ਚੁਣੋ। ਮਾਪ ਦੀ ਇਕਾਈ, ਮਾਤਰਾ ਤੇ ਸਾਮਾਨ ਪਹੁੰਚਾਉਣ ਦਾ ਇਲਾਕਾ ਪੱਕਾ ਕਰ ਲਓ। ਕਰ ਅਤੇ ਪਹੁੰਚਾਉਣ ਦਾ ਖਰਚਾ ਵੀ ਜਾਂਚੋ। ਇੱਥੇ ਕਿਸੇ ਲਿਖਤੀ ਭਾਅ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋਈ।",
    cueReview: "ਅਭਿਆਸ ਅੱਗੇ ਵਧਾਉਣ ਤੋਂ ਪਹਿਲਾਂ ਵੇਖੋ ਕਿ ਕੀ ਬਦਲਿਆ ਹੈ:",
    cueReviewed: "ਮੈਂ ਬਦਲਾਅ ਵੇਖ ਲਿਆ",
    cue_offerKey: "ਕਾਰੋਬਾਰ ਦਾ ਵਿਚਾਰ",
    cue_buyerKey: "ਜੋ ਖਰੀਦ ਸਕਦੇ ਹਨ",
    cue_sellingKey: "ਵੇਚਣ ਜਾਂ ਗਾਹਕ ਨੂੰ ਦੇਣ ਦਾ ਇਲਾਕਾ",
    cue_operatingKey: "ਕੰਮ ਕਰਨ ਦਾ ਇਲਾਕਾ",
    estimatePractice: "ਖਰਚੇ ਦਾ ਅੰਦਾਜ਼ਾ ਲਾ ਕੇ ਵੇਖੋ",
    estimateHint: "ਖਾਲੀ ਅਭਿਆਸ ਨਵੀਂ ਟੈਬ ਵਿੱਚ ਖੁੱਲ੍ਹੇਗਾ। ਇੱਥੇ ਲਿਖਿਆ ਕੁਝ ਵੀ ਉੱਥੇ ਨਹੀਂ ਜਾਵੇਗਾ। ਇਹ ਕਲਪਿਤ ਅਭਿਆਸ ਹੈ।",
    quoteTools: "ਦੋ ਕਲਪਿਤ ਲਿਖਤੀ ਭਾਅ ਮਿਲਾ ਕੇ ਵੇਖੋ",
    quotePractice: "ਲਿਖਤੀ ਭਾਅ ਦੀ ਤੁਲਨਾ ਦਾ ਅਭਿਆਸ ਖੋਲ੍ਹੋ",
    quoteNewTab: "ਅਭਿਆਸ ਨਵੀਂ ਟੈਬ ਵਿੱਚ ਖੁੱਲ੍ਹੇਗਾ। ਇੱਥੇ ਲਿਖਿਆ ਕੁਝ ਵੀ ਉੱਥੇ ਨਹੀਂ ਜਾਵੇਗਾ।",
    useAsNewQuestion: "ਇਸ ਨੂੰ ਨਵੇਂ ਸਵਾਲ ਵਜੋਂ ਪੁੱਛੋ",
    evidenceOpen: "ਕੀ ਜਾਂਚਣਾ ਹੈ, ਵੇਖੋ",
    evidenceHint: "ਇੱਕ ਵਿਸ਼ਾ ਚੁਣੋ। ਕੀ ਜਾਂਚਣਾ ਹੈ, ਇਹ ਅਭਿਆਸ ਦੱਸਦਾ ਹੈ। ਇੱਥੇ ਜਾਣਕਾਰੀ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੁੰਦੀ।",
    evidenceCleared: "ਜਾਂਚ ਵਾਲੀ ਸੂਚੀ ਖਾਲੀ ਕਰ ਦਿੱਤੀ ਹੈ। ਕਿਸੇ ਜਾਣਕਾਰੀ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋਈ।",
    evidenceUnavailable: "ਜਾਂਚ ਵਾਲੀ ਸੂਚੀ ਨਹੀਂ ਖੁੱਲ੍ਹੀ। ਉੱਪਰਲਾ ਜਵਾਬ ਹਾਲੇ ਵੀ ਵੇਖ ਸਕਦੇ ਹੋ।",
    needsFacts: "ਇਸ ਅਭਿਆਸ ਤੋਂ ਬਾਹਰ ਹਾਲੇ ਇਹ ਜਾਂਚੋ:",
    evidence_dated_matching_local_quotes: "ਉਸੇ ਚੀਜ਼, ਮਾਪ ਦੀ ਇਕਾਈ ਅਤੇ ਇਲਾਕੇ ਲਈ ਤਾਰੀਖ ਵਾਲਾ ਲਿਖਤੀ ਭਾਅ",
    evidence_current_policy_and_authority: "ਮੌਜੂਦਾ ਨਿਯਮ ਅਤੇ ਉਸ ਲਈ ਜ਼ਿੰਮੇਵਾਰ ਦਫ਼ਤਰ ਜਾਂ ਸੰਸਥਾ",
    evidence_verified_office_or_service_area: "ਦਫ਼ਤਰ ਜਾਂ ਉਸ ਦੇ ਸੇਵਾ ਵਾਲੇ ਇਲਾਕੇ ਦੀ ਪੱਕੀ ਜਾਣਕਾਰੀ",
    evidence_funding_terms_and_eligibility: "ਕਰਜ਼ਾ ਜਾਂ ਮਾਲੀ ਮਦਦ ਦੇਣ ਵਾਲੀ ਸੰਸਥਾ ਤੋਂ ਮੌਜੂਦਾ ਸ਼ਰਤਾਂ ਅਤੇ ਕੌਣ ਯੋਗ ਹੈ, ਇਸ ਬਾਰੇ ਜਾਣਕਾਰੀ",
    evidence_qualified_professional_confirmation: "ਯੋਗ ਮਾਹਰ ਤੋਂ ਪੁਸ਼ਟੀ",
    ask_business_idea_or_question: "ਕਿਹੜੇ ਵਿਚਾਰ ਜਾਂ ਸਵਾਲ ਤੋਂ ਸ਼ੁਰੂ ਕਰੀਏ?",
    ask_business_idea: "ਇਹ ਕਿਹੜੇ ਕਾਰੋਬਾਰ ਬਾਰੇ ਹੈ?",
    ask_likely_buyer: "ਤੁਹਾਨੂੰ ਕੀ ਲੱਗਦਾ ਹੈ, ਪਹਿਲਾਂ ਕੌਣ ਖਰੀਦ ਸਕਦਾ ਹੈ?",
    ask_operating_locality: "ਕਿਹੜੇ ਪਿੰਡ, ਸ਼ਹਿਰ ਜਾਂ ਬਾਜ਼ਾਰ ਬਾਰੇ ਪੁੱਛ ਰਹੇ ਹੋ?",
    ask_choose_first_question: "ਪਹਿਲਾਂ ਕਿਹੜਾ ਸਵਾਲ ਲਈਏ?",
    ask_desired_decision: "ਹੁਣ ਤੁਸੀਂ ਕੀ ਤੈਅ ਕਰਨਾ ਚਾਹੁੰਦੇ ਹੋ?",
    ask_business_connection: "ਇਸ ਸਵਾਲ ਦਾ ਤੁਹਾਡੇ ਕਾਰੋਬਾਰ ਨਾਲ ਕੀ ਸਬੰਧ ਹੈ?",
    ask_replace_with_non_personal_context: "ਨਿੱਜੀ ਜਾਣਕਾਰੀ ਤੋਂ ਬਿਨਾਂ ਮੁੜ ਦੱਸੋਗੇ?",
    ask_brief_business_context: "ਸੌਖੇ ਸ਼ਬਦਾਂ ਵਿੱਚ ਇੱਕ ਛੋਟਾ ਵਾਕ ਲਿਖੋਗੇ?",
    step_try_one_customer_conversation: "ਉਸ ਸਮੂਹ ਵਿੱਚੋਂ ਕਿਸੇ ਇੱਕ ਨੂੰ ਪੁੱਛੋ ਕਿ ਉਹ ਹੁਣ ਕੀ ਖਰੀਦਦੇ ਹਨ ਤੇ ਉਹ ਕਦੋਂ ਚਾਹੀਦਾ ਹੁੰਦਾ ਹੈ। ਹੁਣੇ ਵੇਚਣ ਦੀ ਲੋੜ ਨਹੀਂ।",
    step_ask_about_current_choice_without_spending: "ਖਰਚਾ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਕਿਸੇ ਇੱਕ ਸੰਭਾਵੀ ਗਾਹਕ ਨੂੰ ਪੁੱਛੋ ਕਿ ਉਹ ਹੁਣ ਕੀ ਚੁਣਦੇ ਹਨ। ਉਨ੍ਹਾਂ ਦੀ ਗੱਲ ਅਤੇ ਆਪਣਾ ਅੰਦਾਜ਼ਾ ਵੱਖ ਰੱਖੋ।",
    step_list_cost_units_before_a_price_test: "ਇੱਕ ਵਾਰ ਵੇਚਣ ਲਈ ਕੀ ਕੁਝ ਚਾਹੀਦਾ ਹੈ ਅਤੇ ਕਿਹੜੀ ਇਕਾਈ ਵਿੱਚ ਕਿੰਨਾ ਚਾਹੀਦਾ ਹੈ, ਲਿਖੋ। ਵੇਚਣ ਦਾ ਭਾਅ ਅਜ਼ਮਾਉਣ ਤੋਂ ਪਹਿਲਾਂ ਅਸਲ ਖਰਚਾ ਪਤਾ ਕਰੋ।",
    step_list_setup_and_recurring_inputs_without_prices: "ਸ਼ੁਰੂ ਵਿੱਚ ਇੱਕ ਵਾਰ ਚਾਹੀਦੀਆਂ ਚੀਜ਼ਾਂ ਅਤੇ ਹਰ ਵਿਕਰੀ ਵੇਲੇ ਚਾਹੀਦੀਆਂ ਚੀਜ਼ਾਂ ਵੱਖਰੀਆਂ ਲਿਖੋ। ਜਿਨ੍ਹਾਂ ਦੇ ਭਾਅ ਨਹੀਂ ਪਤਾ, ਉਹ ਖਾਲੀ ਛੱਡੋ।",
    step_write_one_order_from_request_to_delivery: "ਇੱਕ ਕਲਪਿਤ ਆਰਡਰ ਲਓ। ਮੰਗ ਆਉਣ ਤੋਂ ਗਾਹਕ ਨੂੰ ਸਾਮਾਨ ਦੇਣ ਤੱਕ ਦੇ ਕਦਮ ਲਿਖੋ। ਜਿੱਥੇ ਦੇਰ ਹੋ ਸਕਦੀ ਹੈ, ਉਹ ਨੋਟ ਕਰੋ।",
  });

  const examples = Object.freeze([
    "ਇੱਕ ਛੋਟਾ ਕੈਫ਼ੇ",
    "ਚਾਹ ਦਾ ਸਟਾਲ",
    "ਸਬਜ਼ੀਆਂ ਵੇਚਣੀਆਂ",
    "ਕਿਸਾਨਾਂ ਤੋਂ ਸਿੱਧਾ ਖਰੀਦ ਕੇ ਵੇਚਣਾ",
    "ਲੋਕਾਂ ਦੇ ਘਰ ਜਾ ਕੇ ਸਿਲਾਈ ਕਰਨੀ",
  ]);

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | ਕਾਰੋਬਾਰ ਦਾ ਅਭਿਆਸ",
    noScript: "ਇਸ ਅਭਿਆਸ ਲਈ JavaScript ਚਾਲੂ ਹੋਣੀ ਚਾਹੀਦੀ ਹੈ।",
  });

  const separateDraftScopes = Object.freeze([
    "evidence-checklist-view",
    "operating-rehearsal-view",
    "first-customer-shell",
    "first-customer-view",
    "local-quote-preview",
    "business-cost-shell",
    "business-cost-view",
  ]);
  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "pa",
    localeName: "ਪੰਜਾਬੀ",
    surface: "open-business-intake",
    scope: "wave9_intake_host_only",
    sourceFile: "frontend/open-business-intake/app.js",
    markupFile: "frontend/open-business-intake/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, examples, staticCopy, separateDraftScopes, lookup,
  });
});
