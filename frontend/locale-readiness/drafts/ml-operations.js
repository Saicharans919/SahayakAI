/* Malayalam OPERATIONS COPY DRAFT ONLY. Not an active pack or readiness flag.
 * Covers only the pinned embedded operations view, not intake, quote or buyer practice.
 * Independent native-language, browser, device and voice verification remain pending.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamOperationsDraft = draft;
})(globalThis, function createMalayalamOperationsDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "ബിസിനസ് എങ്ങനെ നടത്താമെന്ന് പരിശീലിക്കാം",
    intro: "ഇത് പരിശീലനമാണ്. ഇതിലൂടെ ഓർഡർ നൽകുകയോ ഡെലിവറി ഏർപ്പാടാക്കുകയോ പണമിടപാട് രേഖപ്പെടുത്തുകയോ ചെയ്യില്ല.",
    privacy: "സാങ്കൽപ്പിക പ്രദേശവും ഉപഭോക്താക്കളുടെ തരവും മാത്രം എഴുതൂ. പേരോ ഫോൺ നമ്പറോ വിലാസമോ അക്കൗണ്ട് വിവരങ്ങളോ എഴുതരുത്.",
    begin: "വിവരങ്ങളൊന്നും ചേർക്കാതെ പരിശീലനം തുടങ്ങൂ",
    confirmed: "നിങ്ങൾ പറഞ്ഞത് (പരിശോധിച്ചിട്ടില്ല)",
    contextNote: "ഇത് നിങ്ങൾ പറഞ്ഞ വിവരങ്ങളാണ്. മറ്റൊരു ഉറവിടത്തിൽനിന്ന് ഇവ സ്ഥിരീകരിച്ചിട്ടില്ല.",
    unknown: "ഇനിയും അറിയില്ല",
    unknowns: "ഇനിയും അറിയാത്ത കാര്യങ്ങൾ",
    noOtherUnknowns: "പരിശീലനത്തിന് വേണ്ട വിവരങ്ങൾ നൽകിയിട്ടുണ്ട്. യഥാർഥ സാഹചര്യം ഇനിയും പരിശോധിക്കണം.",
    nextUnknown: "ആദ്യം ഈ കാര്യം വ്യക്തമാക്കൂ:",
    idea: "നിങ്ങളുടെ ബിസിനസ് ആശയം",
    buyer: "വാങ്ങാൻ സാധ്യതയുള്ളവർ",
    sellingLocality: "വിൽക്കുന്ന അല്ലെങ്കിൽ കൈമാറുന്ന പ്രദേശം",
    operatingLocality: "നിങ്ങൾ ജോലി ചെയ്യുന്ന പ്രദേശം",
    question: "നിങ്ങളുടെ ചോദ്യം",
    editContext: "പരിശീലനത്തിലെ വിവരങ്ങൾ മാറ്റൂ",
    saveContext: "തിരുത്തലുകൾ ചേർക്കൂ",
    steps: "പരിശീലിക്കാനുള്ള ഘട്ടങ്ങൾ",
    nextReview: "ആദ്യം ഈ ഘട്ടം വീണ്ടും നോക്കൂ:",
    goReview: "ഈ ഘട്ടത്തിലേക്ക് പോകൂ",
    stepsHint: "ഇവ ചെയ്യാൻ നിർദേശിക്കുന്ന ഘട്ടങ്ങളാണ്; ഇതൊന്നും ചെയ്തുകഴിഞ്ഞിട്ടില്ല. നിങ്ങളുടെ ബിസിനസിന് ചേരുന്ന തരത്തിൽ ഇവ മാറ്റാം.",
    proposal: "തുടങ്ങാനുള്ള മാതൃക",
    authored: "നിങ്ങൾ തയ്യാറാക്കിയ ഘട്ടം",
    request: "എന്താണ് ആവശ്യപ്പെട്ടതെന്ന് വ്യക്തമാക്കൂ",
    requestHint: "ഒരാൾക്ക് എന്താണ് വേണ്ടത്, എത്ര വേണം, എപ്പോഴേക്കാണ് വേണ്ടത് എന്നൊക്കെ ചോദിക്കുന്നത് പരിശീലിക്കൂ.",
    prepare: "തയ്യാറാക്കുകയോ ജോലി ചെയ്യുകയോ ചെയ്യേണ്ട വിധം കുറിച്ചിടൂ",
    prepareHint: "നിങ്ങൾ ജോലി ചെയ്യുന്ന സ്ഥലത്ത് ഒരു ചെറിയ പരീക്ഷണത്തിന് എത്ര സമയം വേണം, എന്തൊക്കെ സാമഗ്രികൾ വേണം എന്നു എഴുതൂ. ഈ പരിശീലനത്തിനായി ഒന്നും വാങ്ങരുത്.",
    finish: "ജോലി പൂർത്തിയായെന്ന് എങ്ങനെ ഉറപ്പാക്കും?",
    finishHint: "കൈമാറ്റമോ ജോലിയോ പൂർത്തിയായി എന്ന് എങ്ങനെ തിരിച്ചറിയാമെന്ന് പരിശീലിക്കൂ. ഊഹിച്ച് പൂർത്തിയായെന്ന് രേഖപ്പെടുത്തരുത്.",
    needs_context: "ഇനിയും ചില വിവരങ്ങൾ വേണം",
    needs_review: "തിരുത്തിയതിനുശേഷം ഈ ഘട്ടം വീണ്ടും നോക്കൂ",
    proposed: "പരിശീലിക്കാൻ തയ്യാർ; ഇതുവരെ ചെയ്തിട്ടില്ല",
    reviewed: "ഈ ഘട്ടം നിങ്ങൾ വീണ്ടും നോക്കി",
    didReview: "ഞാൻ ഈ ഘട്ടം വീണ്ടും നോക്കി",
    depends: "ഈ ഘട്ടത്തിന് വേണ്ട വിവരങ്ങൾ",
    editStage: "ഈ ഘട്ടം തിരുത്തൂ",
    stageLabel: "ഘട്ടത്തിന്റെ പേര്",
    stageNote: "എന്ത് പരീക്ഷിക്കുമെന്ന് എഴുതാം; നിർബന്ധമില്ല",
    saveStage: "ഘട്ടത്തിലെ തിരുത്തൽ ചേർക്കൂ",
    restore: "ആദ്യത്തെ മാതൃകയിലേക്ക് മടങ്ങൂ",
    exceptionTitle: "കരുതിയതുപോലെ നടന്നില്ലെങ്കിലോ?",
    exceptionType: "പരിശീലിക്കാൻ ഒരു സാഹചര്യം തിരഞ്ഞെടുക്കൂ",
    exceptionNote: "സാങ്കൽപ്പിക സാഹചര്യം കുറിക്കാം; നിർബന്ധമില്ല",
    choose: "ഒന്ന് തിരഞ്ഞെടുക്കൂ",
    order: "എന്താണ് ആവശ്യപ്പെട്ടതെന്ന് വ്യക്തമല്ല",
    delivery: "കൈമാറിയോ എന്ന് ഉറപ്പില്ല",
    payment: "പണം കിട്ടിയോ എന്ന് ഉറപ്പില്ല",
    ask_which_request_detail_is_missing: "വേണ്ടത് എന്ത്, എത്ര, എപ്പോഴേക്ക് എന്നിവയിൽ വ്യക്തമല്ലാത്ത ഒരു കാര്യം ചോദിക്കൂ. ഇത് ഓർഡറായി കണക്കാക്കരുത്.",
    do_not_mark_handover_complete_when_unclear: "കൈമാറിയതായി രേഖപ്പെടുത്തരുത്. പരിശീലനത്തിൽ ആരു വാങ്ങിക്കൊണ്ടുപോകും, എവിടെനിന്ന്, എപ്പോൾ എന്നു ചോദിക്കൂ.",
    do_not_mark_payment_received_when_unconfirmed: "പണം കിട്ടിയതായി രേഖപ്പെടുത്തരുത്. ഇനിയും ഉറപ്പായിട്ടില്ലെന്ന് വയ്ക്കൂ. ഈ പരിശീലനത്തിലൂടെ പണം സ്വീകരിക്കാനോ അയയ്ക്കാനോ പണമിടപാട് രേഖപ്പെടുത്താനോ കഴിയില്ല.",
    play: "ഈ സാഹചര്യം പരിശീലനത്തിൽ കാണൂ",
    rehearse_only: "പരിശീലനം മാത്രമാണ്",
    evidence: "യഥാർഥ സാഹചര്യത്തിൽ പരിശോധിക്കേണ്ട കാര്യങ്ങൾ",
    actual_buyer_requirements_unverified: "വാങ്ങുന്നവർക്ക് ശരിക്കും എന്താണ് വേണ്ടതെന്ന് സ്ഥിരീകരിച്ചിട്ടില്ല.",
    actual_service_or_handover_conditions_unverified: "ജോലി ചെയ്യുന്ന സ്ഥലത്തെയും കൈമാറുന്ന സ്ഥലത്തെയും സാഹചര്യം പരിശോധിച്ചിട്ടില്ല.",
    capacity_and_safety_not_verified: "സമയവും ചെയ്യാനുള്ള ശേഷിയും സുരക്ഷയും ഇനിയും പരിശോധിക്കണം.",
    personal_detail_not_used: "സ്വകാര്യ വിവരങ്ങൾ ഉപയോഗിച്ചിട്ടില്ല. സാങ്കൽപ്പിക പ്രദേശമോ ഉപഭോക്താക്കളുടെ തരമോ മാത്രം എഴുതൂ.",
    invalid_short_text_or_stage: "ചുരുക്കി എഴുതൂ. ഘട്ടത്തിന് ഒരു പേര് നൽകൂ.",
    invalid: "ഈ വിവരങ്ങൾ പരിശീലനത്തിൽ ഉപയോഗിക്കാനായില്ല.",
    unavailable: "പരിശീലനം തുറക്കാനായില്ല.",
    stop: "പരിശീലനം നിർത്തി വിവരങ്ങൾ മായ്ക്കൂ",
    stopped: "പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ച്ചു. ഒന്നും സൂക്ഷിച്ചിട്ടില്ല.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ml",
    localeName: "മലയാളം",
    surface: "open-business-operations",
    sourceFile: "frontend/open-business-intake/operations-view.js",
    sourceRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
