/* Odia INTAKE HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Includes evidence handoff prompts and notices, not the standalone checklist
 * or companions. No runtime locale or independent native/device/voice proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessOdiaDraft = draft;
})(globalThis, function createOdiaDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ଭାଷା",
    kicker: "ବ୍ୟବସାୟ ଅଭ୍ୟାସ",
    hero: "ଆପଣଙ୍କ ଭାବନାରୁ ଆରମ୍ଭ କରନ୍ତୁ।",
    heroText: "ପୂରା ଯୋଜନା ଦରକାର ନାହିଁ। କଣ କରିବାକୁ ଭାବୁଛନ୍ତି, ନିଜ କଥାରେ କହନ୍ତୁ।",
    demo: "ଇଣ୍ଟରନେଟ୍ ବିନା ଅଭ୍ୟାସ",
    businessTitle: "କେଉଁ ବ୍ୟବସାୟ କରିବାକୁ ଭାବୁଛନ୍ତି?",
    businessHelp: "ଗୋଟିଏ ବାକ୍ୟ ଯଥେଷ୍ଟ। ଦିଆଯାଇଥିବା ଉଦାହରଣରୁ ହିଁ ବାଛିବା ଦରକାର ନାହିଁ।",
    businessPlaceholder: "ଉଦାହରଣ: ମୋ ଅଞ୍ଚଳରେ ଗୋଟେ ଛୋଟ ଚା ଦୋକାନ ଖୋଲିବାକୁ ଚାହୁଁଛି",
    askBusiness: "ନିଜ ବ୍ୟବସାୟ ବିଷୟରେ ପଚାରନ୍ତୁ",
    optionalDetails: "ଚାହିଁଲେ ନିଜ ପ୍ରଶ୍ନ, ଅଞ୍ଚଳ ବା କେଉଁ ପ୍ରକାର ଲୋକ କିଣିପାରନ୍ତି, ତାହା କହନ୍ତୁ",
    locality: "ପ୍ରଶ୍ନଟି କେଉଁ ଅଞ୍ଚଳ ବିଷୟରେ?",
    localityPlaceholder: "କେବଳ ଗାଁ, ସହର ବା ବଜାରର ନାଁ ଦିଅନ୍ତୁ",
    sellingLocality: "ବିକିବା ବା ଗ୍ରାହକଙ୍କୁ ଦେବାର ଅଞ୍ଚଳ (ଜାଣିଥିଲେ)",
    operatingLocality: "ଯେଉଁ ଅଞ୍ଚଳରେ କାମ କରିବେ (ଜାଣିଥିଲେ)",
    operationsOpen: "ବ୍ୟବସାୟ କେମିତି ଚାଲିବ, ତାହା ଅଭ୍ୟାସ କରନ୍ତୁ",
    operationsHint: "ଏହା କେବଳ ଅଭ୍ୟାସ। ଏଠାରେ ଅର୍ଡର ଦିଆଯାଏ ନାହିଁ, କାହାକୁ ଜିନିଷ ଦିଆଯାଏ ନାହିଁ ଓ ଟଙ୍କା ଦିଆଯାଏ ନାହିଁ।",
    customerPractice: "ପ୍ରଥମ ଗ୍ରାହକଙ୍କ ସହ କଥା ହେବାର ଅଭ୍ୟାସ ଖୋଲନ୍ତୁ",
    buyer: "କିଏ କିଣିପାରନ୍ତି?",
    buyerPlaceholder: "କେଉଁ ପ୍ରକାର ଗ୍ରାହକ, ତାହା କହନ୍ତୁ; କାହାର ନାଁ ଦରକାର ନାହିଁ",
    initialQuestion: "ଏବେ କଣ ପଚାରିବାକୁ ଚାହୁଁଛନ୍ତି?",
    examples: "ଉଦାହରଣ ଦେଖନ୍ତୁ",
    yourWords: "ଆପଣ ଯାହା ଲେଖିଛନ୍ତି",
    yourQuestion: "ଆପଣଙ୍କ ପ୍ରଶ୍ନ",
    practiceReply: "ଅଭ୍ୟାସ ପାଇଁ",
    nextAction: "ଏବେ କରିଦେଖିବା ପାଇଁ ଗୋଟେ ଛୋଟ କାମ",
    useAnswer: "ଏହି ଉତ୍ତର ବ୍ୟବହାର କରନ୍ତୁ",
    askFollowup: "ନିଜ ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ",
    skip: "ଏବେ ପାଇଁ ଛାଡ଼ିଦିଅନ୍ତୁ",
    reset: "ପୁଣି ଆରମ୍ଭ କରନ୍ତୁ",
    privacy: "ଅଭ୍ୟାସ ପାଇଁ କେବଳ କଳ୍ପିତ ଉଦାହରଣ ନିଅନ୍ତୁ। ନାଁ, ଫୋନ୍ ନମ୍ବର ବା ପୂରା ଠିକଣା ଲେଖନ୍ତୁ ନାହିଁ।",
    boundary: "ଏହି ପୃଷ୍ଠା ଇଣ୍ଟରନେଟ୍‌ରେ କିଛି ପଠାଏ ନାହିଁ। ଏହା ବାସ୍ତବ ପରିସ୍ଥିତି ପାଇଁ ପରାମର୍ଶ ନୁହେଁ। ପୃଷ୍ଠା ବନ୍ଦ କଲେ ବା ପୁଣି ଲୋଡ୍ କଲେ ଲେଖା ଲିଭିଯିବ।",
    typeIdea: "ବ୍ୟବସାୟର ଭାବନା ବା ପ୍ରଶ୍ନ ଲେଖନ୍ତୁ।",
    typeFollowup: "ଉତ୍ତର ଲେଖନ୍ତୁ ବା ନିଜ ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ।",
    alreadyTyped: "ଆପଣଙ୍କ ଭାବନା ସେଇଠି ଲେଖାଅଛି। ବଦଳାଇବାକୁ ଚାହିଁଲେ ସେଇ ଜାଗାରେ ବଦଳାନ୍ତୁ।",
    idleReady: "ଗୋଟେ ଛୋଟ କାମ କରିଦେଖନ୍ତୁ",
    clarifyTitle: "ଆଗେ ଗୋଟେ କଥା ସ୍ପଷ୍ଟ କରିବା",
    evidenceTitle: "ଏ କଥା ପାଇଁ ଅଭ୍ୟାସ ବାହାରେ ତଥ୍ୟ ଯାଞ୍ଚ କରିବାକୁ ପଡ଼ିବ",
    scopeTitle: "ଏ ପ୍ରଶ୍ନରେ ଏହି ଅଭ୍ୟାସ ସାହାଯ୍ୟ କରିପାରିବ ନାହିଁ",
    unavailableTitle: "ଅଭ୍ୟାସ ଖୋଲିଲା ନାହିଁ",
    unavailableBody: "ଜିପ୍‌ରୁ ବାହାର କରିଥିବା ସବୁ ଫାଇଲ୍ ଗୋଟିଏ ଫୋଲ୍ଡର୍‌ରେ ରଖି ପୃଷ୍ଠାଟି ପୁଣି ଖୋଲନ୍ତୁ।",
    planningNote: "ଏହା ଇଣ୍ଟରନେଟ୍ ବିନା ଗୋଟେ ଅଭ୍ୟାସ ମାତ୍ର। ଗ୍ରାହକ ସତରେ କିଣିବେ, ଏହା ତାହାର ପ୍ରମାଣ ନୁହେଁ।",
    evidenceNote: "ଏ ପୃଷ୍ଠାରେ ଚାଲୁଥିବା ଦର, କାର୍ଯ୍ୟାଳୟ, ନିୟମ ବା ଯୋଗ୍ୟତା ଯାଞ୍ଚ କରିହେବ ନାହିଁ।",
    scopeNote: "ବ୍ୟବସାୟ ବିଷୟରେ ଆଉ ଗୋଟେ ସରଳ, ସୁରକ୍ଷିତ ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ।",
    privacyNote: "ବ୍ୟକ୍ତିଗତ ତଥ୍ୟ ଥିବା ଘରଟି ଖାଲି କରିଦେଇଛୁ। କେଉଁ ପ୍ରକାର ଗ୍ରାହକ ବା କେଉଁ ଅଞ୍ଚଳ, ଏତିକି କହିଲେ ହେବ।",
    clarifyFollowup: "ଏଠି ଉତ୍ତର ଲେଖନ୍ତୁ ବା ନିଜ ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ",
    askMore: "ଆଉ କଣ ପଚାରିବାକୁ ଚାହୁଁଛନ୍ତି?",
    skipped: "ସେ କଥା ଏବେ ପାଇଁ ରହୁ। ଯାହା ଜଣା ନାହିଁ, ତାହା ଅନୁମାନ କରିବୁ ନାହିଁ।",
    brainstorm: "ଟଙ୍କା ଖର୍ଚ୍ଚ କରିବା ଆଗରୁ ଗୋଟିଏ ପ୍ରକାର ଗ୍ରାହକ ବାଛନ୍ତୁ ଆଉ ସେମାନେ ଏବେ କଣ ବ୍ୟବହାର କରନ୍ତି, ପଚାରନ୍ତୁ।",
    noInfo: "ଏଥର ଆପଣଙ୍କ ଲେଖା ଏଠି ଦେଖାଯାଉ ନାହିଁ।",
    cueAskBuyer: "କିଣିପାରିବେ ବୋଲି ଭାବୁଥିବା ଗୋଟିଏ ପ୍ରକାର ଗ୍ରାହକ କହନ୍ତୁ। କାହାର ନାଁ ଦେବା ଦରକାର ନାହିଁ।",
    cueNoSpend: "ଜଣେ କଳ୍ପିତ ଗ୍ରାହକ ଧରି କାଗଜରେ ଥରେ ଅଭ୍ୟାସ କରନ୍ତୁ। ଏଥିପାଇଁ ଟଙ୍କା ଖର୍ଚ୍ଚ କରନ୍ତୁ ନାହିଁ।",
    cueMissingCost: "ଗୋଟେ ଖର୍ଚ୍ଚ ବାଛନ୍ତୁ। ମାପର ଏକକ, ପରିମାଣ ଓ ଜିନିଷ କେଉଁ ଅଞ୍ଚଳକୁ ପହଞ୍ଚିବ, ତାହା ଠିକ୍ କରନ୍ତୁ। କର ଓ ପହଞ୍ଚାଇବା ଖର୍ଚ୍ଚ ମଧ୍ୟ ଦେଖନ୍ତୁ। ଏଠି କୌଣସି ଲିଖିତ ଦର ଯାଞ୍ଚ ହୋଇନି।",
    cueReview: "ଅଭ୍ୟାସ ଆଗକୁ ନେବା ଆଗରୁ କଣ ବଦଳିଛି ଦେଖନ୍ତୁ:",
    cueReviewed: "ମୁଁ ପରିବର୍ତ୍ତନଟା ଦେଖିଲି",
    cue_offerKey: "ବ୍ୟବସାୟର ଭାବନା",
    cue_buyerKey: "କିଣିପାରନ୍ତି ଏମିତି ଲୋକ",
    cue_sellingKey: "ବିକିବା ବା ଗ୍ରାହକଙ୍କୁ ଦେବାର ଅଞ୍ଚଳ",
    cue_operatingKey: "କାମ କରିବାର ଅଞ୍ଚଳ",
    estimatePractice: "ଖର୍ଚ୍ଚର ଆନୁମାନିକ ହିସାବ କରିଦେଖନ୍ତୁ",
    estimateHint: "ନୂଆ ଟ୍ୟାବ୍‌ରେ ଖାଲି ଅଭ୍ୟାସ ଖୋଲିବ। ଏଠି ଲେଖା କିଛି ସେଠାକୁ ଯିବ ନାହିଁ। ଏହା କଳ୍ପିତ ଅଭ୍ୟାସ।",
    quoteTools: "ଦୁଇଟି କଳ୍ପିତ ଲିଖିତ ଦର ତୁଳନା କରନ୍ତୁ",
    quotePractice: "ଲିଖିତ ଦର ତୁଳନାର ଅଭ୍ୟାସ ଖୋଲନ୍ତୁ",
    quoteNewTab: "ଅଭ୍ୟାସ ନୂଆ ଟ୍ୟାବ୍‌ରେ ଖୋଲିବ। ଏଠି ଲେଖା କିଛି ସେଠାକୁ ଯିବ ନାହିଁ।",
    useAsNewQuestion: "ଏହାକୁ ନୂଆ ପ୍ରଶ୍ନ ଭାବେ ପଚାରନ୍ତୁ",
    evidenceOpen: "କଣ ଯାଞ୍ଚ କରିବେ, ଦେଖନ୍ତୁ",
    evidenceHint: "ଗୋଟିଏ ବିଷୟ ବାଛନ୍ତୁ। କଣ ଯାଞ୍ଚ କରିବେ ଏଠି ଦେଖିପାରିବେ; ତଥ୍ୟଟି ଏଠି ଯାଞ୍ଚ ହୁଏ ନାହିଁ।",
    evidenceCleared: "ଯାଞ୍ଚ ତାଲିକା ହଟାଇଦେଲୁ। କୌଣସି ତଥ୍ୟ ଯାଞ୍ଚ ହୋଇନି।",
    evidenceUnavailable: "ଯାଞ୍ଚ ତାଲିକା ଖୋଲିଲା ନାହିଁ। ଉପରର ଉତ୍ତର ଏବେ ବି ଦେଖିପାରିବେ।",
    needsFacts: "ଏ ଅଭ୍ୟାସ ବାହାରେ ଏସବୁ ଯାଞ୍ଚ କରନ୍ତୁ:",
    evidence_dated_matching_local_quotes: "ସେଇ ଜିନିଷ, ମାପର ଏକକ ଓ ଅଞ୍ଚଳ ପାଇଁ ତାରିଖ ଦିଆଯାଇଥିବା ଲିଖିତ ଦର",
    evidence_current_policy_and_authority: "ଏବେ ଲାଗୁ ହେଉଥିବା ନିୟମ ଓ ସେଥିପାଇଁ ଦାୟୀ କାର୍ଯ୍ୟାଳୟ ବା ସଂସ୍ଥା",
    evidence_verified_office_or_service_area: "କାର୍ଯ୍ୟାଳୟ ବା ସେବା ଯୋଗାଉଥିବା ଅଞ୍ଚଳ ବିଷୟରେ ଯାଞ୍ଚ କରାଯାଇଥିବା ତଥ୍ୟ",
    evidence_funding_terms_and_eligibility: "ଋଣ ବା ଆର୍ଥିକ ସହାୟତା ଦେଉଥିବା ସଂସ୍ଥାଠାରୁ ଏବେର ସର୍ତ୍ତ ଓ କିଏ ଯୋଗ୍ୟ, ସେ ବିଷୟରେ ତଥ୍ୟ",
    evidence_qualified_professional_confirmation: "ଯୋଗ୍ୟ ବିଶେଷଜ୍ଞଙ୍କଠାରୁ ନିଶ୍ଚିତ ତଥ୍ୟ",
    ask_business_idea_or_question: "କେଉଁ ଭାବନା ବା ପ୍ରଶ୍ନରୁ ଆରମ୍ଭ କରିବା?",
    ask_business_idea: "ଏ କଥା କେଉଁ ବ୍ୟବସାୟ ବିଷୟରେ?",
    ask_likely_buyer: "ଆପଣଙ୍କୁ କଣ ଲାଗୁଛି, ପ୍ରଥମେ କିଏ କିଣିପାରନ୍ତି?",
    ask_operating_locality: "କେଉଁ ଗାଁ, ସହର ବା ବଜାର ବିଷୟରେ ପଚାରୁଛନ୍ତି?",
    ask_choose_first_question: "କେଉଁ ପ୍ରଶ୍ନଟା ଆଗେ ନେବା?",
    ask_desired_decision: "ଏବେ କଣ ଠିକ୍ କରିବାକୁ ଚାହୁଁଛନ୍ତି?",
    ask_business_connection: "ଏ ପ୍ରଶ୍ନ ସହ ଆପଣଙ୍କ ବ୍ୟବସାୟର କଣ ସମ୍ପର୍କ ଅଛି?",
    ask_replace_with_non_personal_context: "ବ୍ୟକ୍ତିଗତ ତଥ୍ୟ ଛାଡ଼ି ପୁଣିଥରେ କହିବେ କି?",
    ask_brief_business_context: "ସରଳ କଥାରେ ଗୋଟେ ଛୋଟ ବାକ୍ୟ ଲେଖିବେ କି?",
    step_try_one_customer_conversation: "ସେହି ପ୍ରକାରର ଜଣେ ଗ୍ରାହକଙ୍କୁ ପଚାରନ୍ତୁ, ଏବେ କଣ କିଣୁଛନ୍ତି ଓ କେତେବେଳେ ଦରକାର ପଡ଼େ। ଏବେ କିଛି ବିକିବା ଦରକାର ନାହିଁ।",
    step_ask_about_current_choice_without_spending: "ଖର୍ଚ୍ଚ କରିବା ଆଗରୁ କିଣିପାରନ୍ତି ଏମିତି ଜଣେ ଗ୍ରାହକଙ୍କୁ ପଚାରନ୍ତୁ, ଏବେ କଣ ବାଛୁଛନ୍ତି। ସେମାନଙ୍କ କଥା ଓ ଆପଣଙ୍କ ଅନୁମାନ ଅଲଗା ରଖନ୍ତୁ।",
    step_list_cost_units_before_a_price_test: "ଥରେ ବିକିବା ପାଇଁ କଣ କଣ ଦରକାର ଓ କେଉଁ ମାପରେ କେତେ ଲାଗିବ, ଲେଖନ୍ତୁ। ବିକ୍ରି ଦର ପରଖିବା ଆଗରୁ ପ୍ରକୃତ ଖର୍ଚ୍ଚ ଜାଣନ୍ତୁ।",
    step_list_setup_and_recurring_inputs_without_prices: "ଆରମ୍ଭରେ ଥରେ ଦରକାର ହେଉଥିବା ଜିନିଷ ଓ ପ୍ରତି ବିକ୍ରିରେ ଲାଗୁଥିବା ଜିନିଷ ଅଲଗା ଲେଖନ୍ତୁ। ଯେଉଁ ଦର ଜଣା ନାହିଁ, ସେ ସ୍ଥାନ ଖାଲି ରଖନ୍ତୁ।",
    step_write_one_order_from_request_to_delivery: "ଗୋଟେ କଳ୍ପିତ ଅର୍ଡର ନିଅନ୍ତୁ। ଗ୍ରାହକ କହିବାଠାରୁ ଜିନିଷ ଦେବା ପର୍ଯ୍ୟନ୍ତ ପଦକ୍ଷେପ ଲେଖନ୍ତୁ। କେଉଁଠି ଡେରି ହୋଇପାରେ ଦେଖନ୍ତୁ।",
  });

  const examples = Object.freeze([
    "ଗୋଟେ ଛୋଟ କାଫେ",
    "ଚା ଦୋକାନ",
    "ପରିବା ବିକ୍ରି",
    "ଚାଷୀଙ୍କଠାରୁ ସିଧା କିଣି ବିକିବା",
    "ଲୋକଙ୍କ ଘରକୁ ଯାଇ ସିଲାଇ କରିବା",
  ]);

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | ବ୍ୟବସାୟ ଅଭ୍ୟାସ",
    noScript: "ଏହି ଅଭ୍ୟାସ ପାଇଁ JavaScript ଚାଲୁ ଥିବା ଦରକାର।",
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
    locale: "or",
    localeName: "ଓଡ଼ିଆ",
    surface: "open-business-intake",
    scope: "wave9_intake_host_only",
    sourceFile: "frontend/open-business-intake/app.js",
    markupFile: "frontend/open-business-intake/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, examples, staticCopy, separateDraftScopes, lookup,
  });
});
