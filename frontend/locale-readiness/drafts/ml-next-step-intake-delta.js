/* Malayalam COPY DELTA DRAFT ONLY: the 12 added Wave 8 intake strings.
 * The earlier 72-key draft stays separate. This is not an 84-key runtime
 * pack, newer evidence-checklist copy, or native/device/voice evidence.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamNextStepDeltaDraft = draft;
})(globalThis, function createMalayalamNextStepDeltaDraft() {
  "use strict";

  const copy = Object.freeze({
    cueAskBuyer: "വാങ്ങാൻ സാധ്യതയുള്ള ഒരുകൂട്ടം ആളുകളെക്കുറിച്ച് പറയൂ. ആരുടെയും പേര് വേണ്ട.",
    cueMissingCost: "ഒരു ചെലവ് തിരഞ്ഞെടുക്കൂ. വിലയുടെ യൂണിറ്റും അളവും എത്തിക്കേണ്ട പ്രദേശവും കൃത്യമാക്കി, നികുതിയും എത്തിക്കാനുള്ള ചെലവും ചേർത്താൽ എത്ര വരുമെന്ന് നോക്കൂ. ഇവിടെ ഒരു ക്വട്ടേഷനും പരിശോധിച്ച് ഉറപ്പാക്കിയിട്ടില്ല.",
    cueNoSpend: "സാങ്കൽപ്പികമായി ഒരാളെ വാങ്ങുന്നയാളായി കരുതി കടലാസിൽ ഒരുതവണ പരിശീലിക്കൂ. ഇതിനായി പണം മുടക്കരുത്.",
    cueReview: "പരിശീലനം തുടരുന്നതിനു മുമ്പ് എന്താണ് മാറിയതെന്ന് നോക്കൂ:",
    cueReviewed: "മാറ്റം നോക്കി",
    cue_buyerKey: "വാങ്ങാൻ സാധ്യതയുള്ളവർ",
    cue_offerKey: "ബിസിനസ് ആശയം",
    cue_operatingKey: "നിങ്ങൾ ജോലി ചെയ്യുന്ന പ്രദേശം",
    cue_sellingKey: "വിൽക്കുന്ന അല്ലെങ്കിൽ കൈമാറുന്ന പ്രദേശം",
    estimateHint: "ഒരു വിവരവും ചേർക്കാത്ത പരിശീലനം പുതിയ ടാബിൽ തുറക്കും. ഇവിടെ എഴുതിയതൊന്നും അവിടേക്ക് പോകില്ല. ഇത് സാങ്കൽപ്പിക പരിശീലനം മാത്രം.",
    estimatePractice: "ചെലവ് കണക്കാക്കി നോക്കൂ",
    quoteTools: "രണ്ട് സാങ്കൽപ്പിക ക്വട്ടേഷനുകൾ താരതമ്യം ചെയ്യൂ",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ml",
    localeName: "മലയാളം",
    surface: "open-business-intake",
    scope: "wave8_added_intake_copy_only",
    baselineRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    sourceRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    status: "unreviewed_copy_delta",
    copy,
    lookup,
  });
});
