/* Malayalam COPY DRAFT ONLY. Not a release manifest or active language pack.
 * Scope: pinned integrated intake shell only, not operating rehearsal, first-
 * customer practice, or quote-preview copy. No independent native, render or voice review.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamDraft = draft;
})(globalThis, function createMalayalamDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ഭാഷ",
    kicker: "ബിസിനസ് പരിശീലനം",
    hero: "നിങ്ങളുടെ ആശയത്തിൽനിന്ന് തുടങ്ങാം.",
    heroText: "വലിയൊരു പദ്ധതി വേണമെന്നില്ല. നിങ്ങൾ ആലോചിക്കുന്ന കാര്യം സ്വന്തം വാക്കുകളിൽ പറയൂ.",
    demo: "ഇന്റർനെറ്റ് വേണ്ടാത്ത പരിശീലനം",
    businessTitle: "എന്ത് ബിസിനസാണ് നിങ്ങൾ ആലോചിക്കുന്നത്?",
    businessHelp: "ഒരു വാചകം മതി. ഉദാഹരണങ്ങളിൽനിന്ന് ഒന്നും തിരഞ്ഞെടുക്കണമെന്നില്ല.",
    businessPlaceholder: "ഉദാ: നാട്ടിൽ ഒരു ചെറിയ ചായക്കട തുടങ്ങണം",
    askBusiness: "നിങ്ങളുടെ ബിസിനസിനെക്കുറിച്ച് ചോദിക്കൂ",
    optionalDetails: "ചോദ്യം, പ്രദേശങ്ങൾ, വാങ്ങാൻ സാധ്യതയുള്ളവർ എന്നിവയെക്കുറിച്ച് പറയാം; നിർബന്ധമില്ല",
    locality: "ഈ ചോദ്യം ഏത് പ്രദേശത്തെക്കുറിച്ചാണ്?",
    localityPlaceholder: "ബന്ധപ്പെട്ട ഊരിന്റെയോ ചന്തയുടെയോ പേര് മതി",
    sellingLocality: "വിൽക്കുന്ന അല്ലെങ്കിൽ കൈമാറുന്ന പ്രദേശം (അറിയാമെങ്കിൽ)",
    operatingLocality: "നിങ്ങൾ ജോലി ചെയ്യുന്ന പ്രദേശം (അറിയാമെങ്കിൽ)",
    operationsOpen: "ബിസിനസ് എങ്ങനെ നടത്താമെന്ന് പരിശീലിക്കാം",
    operationsHint: "ഇത് പരിശീലനം മാത്രമാണ്. ഓർഡർ നൽകിയിട്ടില്ല, ഒന്നും കൈമാറിയിട്ടില്ല, പണം അടച്ചിട്ടില്ല.",
    customerPractice: "ആദ്യ ഉപഭോക്താവിനെ സമീപിക്കുന്നത് പരിശീലിക്കൂ",
    buyer: "ആരാണ് വാങ്ങാൻ സാധ്യത?",
    buyerPlaceholder: "ഏതുതരം ആളുകളെന്ന് മാത്രം; ആരുടെയും പേര് വേണ്ട",
    initialQuestion: "ഇപ്പോൾ എന്താണ് അറിയേണ്ടത്?",
    examples: "ഉദാഹരണങ്ങൾ കാണുക",
    yourWords: "നിങ്ങൾ പറഞ്ഞത്",
    yourQuestion: "നിങ്ങളുടെ ചോദ്യം",
    practiceReply: "പരിശീലനത്തിന് മാത്രം",
    nextAction: "ഇനി പരീക്ഷിക്കാവുന്ന ഒരു ചെറിയ കാര്യം",
    useAnswer: "ഈ മറുപടി ഉപയോഗിക്കൂ",
    askFollowup: "നിങ്ങളുടെ ചോദ്യം ചോദിക്കൂ",
    skip: "ഇപ്പോൾ വിട്ടേക്കാം",
    reset: "വീണ്ടും തുടങ്ങാം",
    privacy: "പരിശീലനത്തിന് സാങ്കൽപ്പിക ഉദാഹരണങ്ങൾ മാത്രം ഉപയോഗിക്കൂ. പേരോ ഫോൺ നമ്പറോ പൂർണ്ണ വിലാസമോ എഴുതരുത്.",
    boundary: "ഈ പേജ് ഇന്റർനെറ്റിലേക്ക് ഒന്നും അയയ്ക്കില്ല. ഇത് പരിശീലനം മാത്രമാണ്; തത്സമയ ഉപദേശമല്ല. പേജ് അടയ്ക്കുകയോ പുതുക്കുകയോ ചെയ്താൽ നിങ്ങൾ എഴുതിയത് മായും.",
    typeIdea: "ബിസിനസ് ആശയമോ ചോദ്യമോ എഴുതൂ.",
    typeFollowup: "മറുപടിയോ സ്വന്തം ചോദ്യമോ എഴുതൂ.",
    alreadyTyped: "നിങ്ങളുടെ ആശയം അവിടെയുണ്ട്. മാറ്റണമെങ്കിൽ അതേ ഇടത്ത് തിരുത്തൂ.",
    idleReady: "ആദ്യം ഒരു ചെറിയ കാര്യം പരീക്ഷിക്കാം",
    clarifyTitle: "ഒരു കാര്യം ആദ്യം വ്യക്തമാക്കാം",
    evidenceTitle: "ഈ പരിശീലനത്തിന് പുറത്ത് പരിശോധിക്കേണ്ട കാര്യം",
    scopeTitle: "ഈ ചോദ്യത്തിന് ഇവിടെ മറുപടി നൽകാനാവില്ല",
    unavailableTitle: "പരിശീലനം തുറക്കാനായില്ല",
    unavailableBody: "ഫയലുകൾ പുറത്തെടുത്ത ഫോൾഡറിൽ എല്ലാം ഒരുമിച്ച് വെച്ച് പേജ് വീണ്ടും തുറക്കൂ.",
    planningNote: "ഇത് ഇന്റർനെറ്റ് ഉപയോഗിക്കാത്ത പരിശീലനം മാത്രമാണ്. ആളുകൾ വാങ്ങുമെന്നതിന് ഇത് തെളിവല്ല.",
    evidenceNote: "ഇപ്പോഴത്തെ വില, ബന്ധപ്പെട്ട ഓഫീസ്, നിയമങ്ങൾ, അർഹത എന്നിവ ഈ പേജിൽ പരിശോധിക്കാനാവില്ല.",
    scopeNote: "ബിസിനസിനെക്കുറിച്ച് സുരക്ഷിതമായ മറ്റൊരു സാധാരണ ചോദ്യം ചോദിക്കൂ.",
    privacyNote: "സ്വകാര്യ വിവരങ്ങൾ എഴുതിയ ഭാഗം മായ്ച്ചു. ഏതുതരം ആളുകളെന്നോ ഏത് പ്രദേശമെന്നോ പറഞ്ഞാൽ മതി.",
    clarifyFollowup: "ഇവിടെ മറുപടി എഴുതൂ, അല്ലെങ്കിൽ സ്വന്തം ചോദ്യം ചോദിക്കൂ",
    askMore: "ഇനി എന്താണ് അറിയേണ്ടത്?",
    skipped: "ആ വിവരം ഇപ്പോൾ വിട്ടേക്കാം. അറിയാത്തത് ഊഹിക്കില്ല.",
    brainstorm: "പണം മുടക്കും മുമ്പ് ഏതുതരം ആളുകൾ വാങ്ങുമെന്ന് കരുതുന്നുവോ, അവർ ഇപ്പോൾ എന്താണ് ഉപയോഗിക്കുന്നതെന്ന് ചോദിക്കൂ.",
    noInfo: "ഈ തവണ നിങ്ങൾ എഴുതിയത് ഇവിടെ കാണിക്കുന്നില്ല.",
    quotePractice: "വിലവിവരങ്ങൾ താരതമ്യം ചെയ്യുന്ന പരിശീലനം തുറക്കൂ",
    quoteNewTab: "പരിശീലനം പുതിയ ടാബിൽ തുറക്കും. ഇവിടെ എഴുതിയതൊന്നും അവിടേക്ക് അയയ്ക്കില്ല.",
    useAsNewQuestion: "ഇത് പുതിയ ചോദ്യമായി ചോദിക്കൂ",
    needsFacts: "ഈ പരിശീലനത്തിന് പുറത്ത് ഇനിയും പരിശോധിക്കേണ്ടത്:",
    evidence_dated_matching_local_quotes: "അതേ സാധനം, അതേ അളവിന്റെ യൂണിറ്റ്, അതേ പ്രദേശം എന്നിവയ്ക്കുള്ള തീയതി രേഖപ്പെടുത്തിയ വിലവിവരം",
    evidence_current_policy_and_authority: "ഇപ്പോൾ ബാധകമായ ചട്ടവും അതിന് ചുമതലയുള്ള വകുപ്പോ സ്ഥാപനമോ",
    evidence_verified_office_or_service_area: "സ്ഥിരീകരിച്ച ഓഫീസ് അല്ലെങ്കിൽ അത് സേവനം നൽകുന്ന പ്രദേശം",
    evidence_funding_terms_and_eligibility: "വായ്പയോ ധനസഹായമോ നൽകുന്ന സ്ഥാപനത്തിന്റെ ഇപ്പോഴത്തെ വ്യവസ്ഥകളും അർഹതയും",
    evidence_qualified_professional_confirmation: "യോഗ്യതയുള്ള വിദഗ്ധന്റെ സ്ഥിരീകരണം",
    ask_business_idea_or_question: "ഏത് ആശയത്തിൽനിന്നോ ചോദ്യത്തിൽനിന്നോ തുടങ്ങണം?",
    ask_business_idea: "ഇത് ഏത് ബിസിനസിനെക്കുറിച്ചാണ്?",
    ask_likely_buyer: "ആദ്യം ആരാണ് വാങ്ങാൻ സാധ്യതയെന്ന് നിങ്ങൾ കരുതുന്നു?",
    ask_operating_locality: "ഈ ചോദ്യത്തിന് ബന്ധപ്പെട്ട ഊരോ ചന്തയോ ഏതാണ്?",
    ask_choose_first_question: "ഏത് ചോദ്യം ആദ്യം എടുക്കാം?",
    ask_desired_decision: "ഇപ്പോൾ എന്താണ് തീരുമാനിക്കാനുള്ളത്?",
    ask_business_connection: "ഈ ചോദ്യത്തിന് നിങ്ങളുടെ ബിസിനസുമായി എന്ത് ബന്ധമാണ്?",
    ask_replace_with_non_personal_context: "സ്വകാര്യ വിവരങ്ങൾ ഒഴിവാക്കി വീണ്ടും പറയാമോ?",
    ask_brief_business_context: "ലളിതമായ വാക്കുകളിൽ ഒരു ചെറിയ വാചകം എഴുതാമോ?",
    step_try_one_customer_conversation: "ആ കൂട്ടത്തിൽ ഒരാളോട് ഇപ്പോൾ എന്താണ് വാങ്ങുന്നതെന്നും അത് എപ്പോഴാണ് വേണ്ടതെന്നും ചോദിക്കൂ. ഇപ്പോൾ വിൽക്കേണ്ടതില്ല.",
    step_ask_about_current_choice_without_spending: "പണം മുടക്കും മുമ്പ്, വാങ്ങാൻ സാധ്യതയുള്ള ഒരാളോട് ഇപ്പോൾ അവർ എന്താണ് തിരഞ്ഞെടുക്കുന്നതെന്ന് ചോദിക്കൂ. അവർ പറഞ്ഞതും നിങ്ങളുടെ ഊഹവും വേർതിരിച്ചുവയ്ക്കൂ.",
    step_list_cost_units_before_a_price_test: "ഒരു വിൽപ്പനയ്ക്ക് എന്തൊക്കെ വേണം, ഓരോന്നും എത്ര വേണം, ഏത് അളവിലാണ് എന്നിവ എഴുതൂ. വിൽപ്പനവില പരീക്ഷിക്കും മുമ്പ് യഥാർഥ ചെലവ് മനസ്സിലാക്കൂ.",
    step_list_setup_and_recurring_inputs_without_prices: "തുടങ്ങാൻ ഒരിക്കൽ വേണ്ടതും ഓരോ വിൽപ്പനയ്ക്കും വീണ്ടും വേണ്ടതും വേർതിരിച്ച് എഴുതൂ. അറിയാത്ത വിലകൾ ഒഴിച്ചിടൂ.",
    step_write_one_order_from_request_to_delivery: "ഒരു സാങ്കൽപ്പിക ഓർഡർ എടുക്കൂ. ആവശ്യപ്പെട്ടതു മുതൽ കൈമാറുന്നതുവരെയുള്ള ഓരോ ഘട്ടവും എഴുതൂ. എവിടെ വൈകാൻ സാധ്യതയുണ്ടെന്ന് നോക്കൂ.",
  });

  const examples = Object.freeze([
    "ഒരു ചെറിയ കഫേ",
    "ഒരു ചായക്കട",
    "പച്ചക്കറി വിൽപ്പന",
    "കർഷകരിൽനിന്ന് നേരിട്ട് സാധനങ്ങൾ വാങ്ങി വിൽക്കുക",
    "വീടുകളിൽ ചെന്നുള്ള തയ്യൽ ജോലി",
  ]);

  const staticCopy = Object.freeze({
    noScript: "ഈ പരിശീലനം ഉപയോഗിക്കാൻ JavaScript വേണം.",
  });

  // Review tooling uses a strict lookup; unknown keys never fall back to
  // another language or display an internal identifier.
  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ml",
    localeName: "മലയാളം",
    surface: "open-business-intake",
    sourceRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    status: "unreviewed_copy_draft",
    copy, examples, staticCopy, lookup,
  });
});
