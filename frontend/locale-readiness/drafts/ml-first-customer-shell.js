/* Malayalam FIRST-CUSTOMER HOST COPY DRAFT ONLY. Not an active pack.
 * Covers only the pinned host app/index and its fictional sample, not widget
 * copy or an actual device, native-language, browser layout or voice review.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamFirstCustomerShellDraft = draft;
})(globalThis, function createMalayalamFirstCustomerShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ഭാഷ",
    stop: "നിർത്തി വിവരങ്ങൾ മായ്ക്കൂ",
    kicker: "ചെറു ബിസിനസ് പരിശീലനം",
    heading: "ആദ്യ ഉപഭോക്താവിനെ എങ്ങനെ സമീപിക്കാം?",
    simulation: "ഇത് സാങ്കൽപ്പിക പരിശീലനമാണ്. യഥാർഥ വിൽപ്പന നടന്നിട്ടില്ല. ആളുകൾ വാങ്ങുമെന്നതിന് ഇത് തെളിവല്ല.",
    progress: "ഘട്ടങ്ങൾ",
    stepIdea: "ആശയം",
    stepContext: "ആര്, എവിടെ?",
    stepCompare: "രണ്ട് വഴികൾ",
    stepResponse: "പരിശീലനത്തിന്റെ ഫലം",
    local: "ഇന്റർനെറ്റ് വേണ്ട",
    ideaLabel: "ആദ്യ ഉപഭോക്താവുമായി എന്താണ് പരീക്ഷിക്കാൻ ആലോചിക്കുന്നത്?",
    ideaHelp: "ഏത് ബിസിനസായാലും മതി. സ്വന്തം ആശയമോ ചോദ്യമോ ഒരു വാചകത്തിൽ എഴുതൂ.",
    ideaHint: "ഉദാ: ഒരു സൈക്കിൾ പഞ്ചർ ശരിയാക്കുന്ന പണി എപ്പോൾ ഏറ്റെടുക്കാം?",
    start: "എന്റെ ആശയത്തിൽനിന്ന് തുടങ്ങാം",
    sample: "സാങ്കൽപ്പിക ഉദാഹരണം പരീക്ഷിക്കാം",
    contextTitle: "ആരാണ് വാങ്ങാൻ സാധ്യത?",
    contextHelp: "സാങ്കൽപ്പിക വിവരങ്ങൾ മാത്രം ഉപയോഗിക്കൂ. അറിയാത്തത് ഒഴിച്ചിടാം.",
    sellingLocality: "എവിടെ വിൽക്കാനാണ് ആലോചിക്കുന്നത്?",
    buyer: "ആരാണ് വാങ്ങാൻ സാധ്യത?",
    buyerNeed: "കഴിഞ്ഞ തവണ അവർക്ക് എന്താണ് വേണ്ടിവന്നത്?",
    usualWay: "അവർ സാധാരണയായി എന്താണ് ചെയ്യുന്നത്?",
    back: "തിരികെ",
    continueKnown: "അറിയാവുന്ന വിവരങ്ങളുമായി തുടരാം",
    variantsTitle: "രണ്ട് വഴികളിൽ ഒരു കാര്യം മാത്രം മാറ്റൂ",
    variantsHelp: "ഒരേ ചെറിയ ജോലിയോ സാധനമോ നിലനിർത്തൂ. ഒരു കാര്യം മാത്രം മാറ്റൂ. അറിയാത്തത് ഒഴിച്ചിടാം.",
    offerUnit: "ഒരു ചെറിയ വിൽപ്പനയിലോ ജോലിയിലോ എന്താണ് നൽകുക?",
    channel: "അവർക്ക് അത് എങ്ങനെ കിട്ടും?",
    capacity: "നിങ്ങൾക്ക് എത്ര സമയമുണ്ട്? ഏതൊക്കെ ഉപകരണങ്ങൾ ഉപയോഗിക്കാനാവും?",
    variable: "ഏത് ഒരു കാര്യമാണ് മാറ്റേണ്ടത്?",
    unknown: "ഇനിയും അറിയില്ല",
    time: "സമയം",
    handover: "കൈമാറുന്ന സ്ഥലം",
    quantity: "അളവ്",
    how: "കൈമാറുന്ന രീതി",
    optionA: "വഴി A",
    optionB: "വഴി B",
    fitTitle: "ഈ സാങ്കൽപ്പിക വഴികൾ ചേരുമോ? (നിർബന്ധമില്ല)",
    fitHelp: "ഇത് ചേരുമെന്ന് മുൻകൂട്ടി കരുതരുത്. അറിയില്ലെങ്കിൽ അതുപോലെ വയ്ക്കൂ.",
    aBuyer: "A: വാങ്ങുന്നയാളുടെ ആവശ്യത്തിന് ചേരുമോ?",
    aCapacity: "A: കൈയിലുള്ള സമയവും ഉപകരണങ്ങളും കൊണ്ട് ചെയ്യാനാകുമോ?",
    bBuyer: "B: വാങ്ങുന്നയാളുടെ ആവശ്യത്തിന് ചേരുമോ?",
    bCapacity: "B: കൈയിലുള്ള സമയവും ഉപകരണങ്ങളും കൊണ്ട് ചെയ്യാനാകുമോ?",
    fits: "ചേരും",
    mismatch: "ചേരില്ല",
    repairable: "ചേരില്ലെങ്കിൽ പണം ചെലവാക്കാതെ ഒരു കാര്യം മാറ്റാനാവും.",
    sampleLoaded: "ഇവ സാങ്കൽപ്പിക ഉദാഹരണത്തിലെ വിവരങ്ങളാണ്. വേണമെങ്കിൽ തിരുത്താം.",
    compare: "രണ്ട് വഴികളും താരതമ്യം ചെയ്യൂ",
    outcomeTitle: "ഈ പരിശീലനത്തിൽ ഏത് വഴിയാണ് ചേരുന്നത്?",
    only: "സാങ്കൽപ്പിക പരിശീലനം മാത്രം",
    usualChoice: "അവർ ചെയ്തുപോരുന്ന രീതി",
    sharedOffer: "രണ്ട് വഴിയിലും കൊടുക്കുന്നത് ഒരേ കാര്യം:",
    changedOne: "മാറ്റിയ ഒരേയൊരു കാര്യം:",
    mockNeed: "സാങ്കൽപ്പിക ഉപഭോക്താവിന്റെ ആവശ്യം:",
    mockCapacity: "ഈ പരിശീലനത്തിൽ നിങ്ങൾക്കുള്ള പരിധി:",
    nextStep: "പണം ചെലവാക്കാതെ ഇനി ചെയ്യാവുന്ന ഒരു കാര്യം",
    edit: "പരിശീലനത്തിലെ വിവരങ്ങൾ മാറ്റൂ",
    privacy: "പേരോ ഫോൺ നമ്പറോ പൂർണ്ണ വിലാസമോ യഥാർഥ ഓർഡറോ എഴുതരുത്. നിങ്ങൾ എഴുതിയത് ഈ പേജ് സൂക്ഷിക്കുകയോ അയയ്ക്കുകയോ ചെയ്യില്ല.",
    scope: "ഈ പേജിലൂടെ വാങ്ങാനോ പണം നൽകാനോ അപേക്ഷിക്കാനോ യഥാർഥ ഉപഭോക്താവുമായി ബന്ധപ്പെടാനോ കഴിയില്ല.",
    cleared: "പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ച്ചു. ഒന്നും സൂക്ഷിച്ചിട്ടില്ല.",
    notReady: "പരിശീലനത്തിനുള്ള ഫയലുകളെല്ലാം ഒരേ ഫോൾഡറിൽ വെച്ച് ഈ പേജ് വീണ്ടും തുറക്കൂ.",
    writeIdea: "നിങ്ങളുടെ ആശയമോ ചോദ്യമോ എഴുതൂ. വേണമെങ്കിൽ ഒരു ഉദാഹരണം പരീക്ഷിക്കാം.",
    timeHint: "ഒരൊറ്റ സമയം മാത്രം. ഉദാ: 17:00",
    quantityHint: "ഒരു പൂർണ്ണസംഖ്യ മാത്രം. ഉദാ: 3",
    oneTerm: "മാറുന്ന ഒരു കാര്യം മാത്രം എഴുതൂ.",
    badTime: "ഓരോ വഴിയിലും 24 മണിക്കൂർ രീതിയിൽ ഒരു സമയം മാത്രം എഴുതൂ. ഉദാ: 17:00.",
    badQuantity: "ഓരോ വഴിയിലും 1 മുതൽ 999 വരെയുള്ള ഒരു പൂർണ്ണസംഖ്യ എഴുതൂ.",
    omitted: "ചില വിവരങ്ങൾ സുരക്ഷിതമായി ഉപയോഗിക്കാൻ കഴിഞ്ഞില്ല. അവ മായ്ച്ചു. സ്വകാര്യ വിവരങ്ങളില്ലാത്ത ഒരു സാങ്കൽപ്പിക ഉദാഹരണവുമായി വീണ്ടും ശ്രമിക്കൂ.",
    missingAxis: "മാറ്റാനുള്ള ഒരു കാര്യം മാത്രം തിരഞ്ഞെടുക്കൂ.",
    missingOptions: "A, B എന്നീ വഴികൾക്ക് രണ്ടുതരം മൂല്യങ്ങൾ എഴുതൂ.",
    missingUsual: "അവർ ചെയ്യാറുള്ളത് A, B വഴികളിൽനിന്ന് വേർതിരിച്ച് എഴുതൂ.",
    unknownStep: "അറിയാത്ത ഒരു കാര്യം കുറിച്ചിടൂ. അത് ഉപഭോക്താവിന് താൽപര്യമുണ്ടെന്നതിന് തെളിവല്ല.",
    pauseStep: "ഇവിടെ നിർത്തൂ. ഒന്നും ബുക്ക് ചെയ്യുകയോ വാങ്ങുകയോ വേണ്ട.",
    reviseStep: "ഒരു മാറ്റം പേപ്പറിൽ കുറിച്ച് വീണ്ടും താരതമ്യം ചെയ്യൂ.",
    practiseStep: "പുതിയതൊന്നും വാങ്ങാതെ കൈവശമുള്ളത് കൊണ്ട് കൈമാറ്റം എങ്ങനെ നടക്കുമെന്ന് ഒരുതവണ സങ്കൽപ്പിച്ച് നോക്കൂ.",
    recheck: "കൈയിലുള്ള പേപ്പറിൽ ഓരോ ഘട്ടവും ഒന്നുകൂടി നോക്കൂ.",
    dry: "പുറത്തുപോകാതെ, വീട്ടിലിരുന്ന് കൈമാറ്റം സങ്കൽപ്പിച്ച് അതിന് എത്ര സമയം വേണമെന്ന് നോക്കൂ.",
    role: "ആരെയും ബന്ധപ്പെടാതെ, പറയാനുള്ള ഒരു വാചകം സ്വയം പറഞ്ഞ് പരിശീലിക്കൂ.",
    draw: "കൈവശമുള്ള പേപ്പറിൽ സ്വീകരിക്കുന്നതുമുതൽ കൈമാറുന്നതുവരെയുള്ള ഘട്ടങ്ങൾ വരയ്ക്കൂ.",
  });

  // Order and names correspond to the host's eight fictional fact slots.
  const sample = Object.freeze({
    idea: "ഒരു സൈക്കിൾ പഞ്ചർ ശരിയാക്കുന്ന ജോലി",
    sellingLocality: "ഒരു സാങ്കൽപ്പിക ചന്തയുള്ള പ്രദേശം",
    buyer: "ജോലി കഴിഞ്ഞ് മടങ്ങുന്നവർ",
    buyerNeed: "വൈകിട്ട് 18:00 കഴിഞ്ഞാൽ മാത്രമേ അവർക്ക് വരാൻ കഴിയൂ",
    usualWay: "അവർ പതിവായി പോകുന്ന സൈക്കിൾ അറ്റകുറ്റപ്പണിക്കടയിലേക്ക് പോകും",
    offerUnit: "ഒരു സൈക്കിൾ പഞ്ചർ ശരിയാക്കുന്ന ജോലി",
    channel: "അതേ സാങ്കൽപ്പിക സ്ഥലത്ത് സ്വീകരിക്കുകയും കൈമാറുകയും ചെയ്യുക",
    capacity: "സാങ്കൽപ്പികമായ രണ്ട് സമയങ്ങളിൽ ഏതെങ്കിലുമൊന്നിൽ ഒരു ജോലി ചെയ്യാം",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | പരിശീലനത്തിന്റെ ഫലം",
    noScript: "ഈ പരിശീലനം ഉപയോഗിക്കാൻ JavaScript വേണം.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ml",
    localeName: "മലയാളം",
    surface: "first-customer-shell",
    sourceFile: "frontend/first-customer-practice/app.js",
    markupFile: "frontend/first-customer-practice/index.html",
    sourceRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    status: "unreviewed_copy_draft",
    copy, sample, staticCopy, lookup,
  });
});
