/* Malayalam FIRST-CUSTOMER WIDGET COPY DRAFT ONLY. Not an active language pack.
 * Covers only the pinned reusable widget, not its separate host shell.
 * Independent native-language, rendered UI, device and speech review remain pending.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamFirstCustomerViewDraft = draft;
})(globalThis, function createMalayalamFirstCustomerViewDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "ആദ്യ ഉപഭോക്താവുമായി സംസാരിക്കാൻ പരിശീലിക്കാം",
    notice: "ഇത് സാങ്കൽപ്പിക പരിശീലനം മാത്രം. വിൽപ്പന നടന്നിട്ടില്ല. ആളുകൾ വാങ്ങുമെന്നതിന് ഇത് തെളിവല്ല.",
    start: "കഴിഞ്ഞ തവണ അവർ എന്താണ് ചെയ്തതെന്ന് ഓർക്കൂ. നൽകുന്ന സാധനമോ ജോലിയോ അതേപടി വച്ച് ഒരു കാര്യം മാത്രം മാറ്റൂ.",
    handover: "കൈമാറുന്ന സ്ഥലം",
    time: "സമയം",
    quantity: "അളവ്",
    channel: "കൈമാറുന്ന രീതി",
    price: "ഉദാഹരണത്തിലെ വില മാത്രം",
    comparison: "ഈ ഉദാഹരണത്തിൽ ഏത് വഴിയാണ് ചേരുന്നത്?",
    a: "വഴി A",
    b: "വഴി B",
    usual: "അവർ ചെയ്യാറുള്ള രീതി തുടരാം",
    neither: "രണ്ട് വഴിയും ചേരില്ല",
    unsure: "ഇനിയും അറിയില്ല",
    example: "സാങ്കൽപ്പിക ഉദാഹരണം പരീക്ഷിക്കാം",
    sample: "ഉദാഹരണം: ഒരു സാധനം, എടുക്കാൻ ഒരേ സ്ഥലം, രണ്ട് വ്യത്യസ്ത സമയങ്ങൾ. ഈ സാങ്കൽപ്പിക ഉപഭോക്താവിന് വൈകിട്ട് ആറുമണിക്ക് ശേഷമേ വരാൻ കഴിയൂ.",
    exception: "എന്ത് തടസ്സം വന്നേക്കാം?",
    missed_handover: "സാധനം എടുക്കാൻ അവർ സമയത്ത് വരുന്നില്ല",
    unavailable_item: "സാധനം ലഭ്യമല്ല",
    out_of_scope: "അവർ വേറൊരു ജോലി ആവശ്യപ്പെടുന്നു",
    cannot_finish: "സമയത്ത് തീർക്കാൻ എനിക്ക് കഴിയില്ല",
    refusal: "അവർ വേണ്ടെന്ന് പറയുന്നു",
    other: "മറ്റൊരു തടസ്സം",
    fallback: "പണം ചെലവാക്കാതെ എന്ത് ചെയ്യാനാകും?",
    stop_unavailable: "പരിശീലനം നിർത്തൂ",
    recheck_on_paper: "പേപ്പറിൽ പദ്ധതി ഒന്നുകൂടി നോക്കൂ",
    time_dry_run: "സങ്കൽപ്പിച്ച് നോക്കി എത്ര സമയം വേണമെന്ന് മനസ്സിലാക്കൂ",
    roleplay: "എന്ത് പറയുമെന്ന് പരിശീലിക്കൂ",
    sketch: "ഘട്ടങ്ങൾ വരച്ചുനോക്കൂ",
    compareAgain: "വീണ്ടും താരതമ്യം ചെയ്യൂ",
    stop: "നിർത്തി വിവരങ്ങൾ മായ്ക്കൂ",
    stopped: "പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ച്ചു. ഒന്നും സൂക്ഷിച്ചിട്ടില്ല.",
    practise: "ഈ ഉദാഹരണത്തിൽ ഈ വഴി ചേരും. യഥാർഥത്തിൽ ചെയ്യാതെ, പരിശീലിക്കുക മാത്രം.",
    revise: "ഒരു കാര്യം മാറ്റി വീണ്ടും താരതമ്യം ചെയ്യൂ.",
    pause: "ഇവിടെ നിർത്താം. ഒന്നും വാങ്ങുകയോ ഏർപ്പാടാക്കുകയോ വേണ്ട.",
    unknown: "ഇനിയും വേണ്ടത്ര വിവരം അറിയില്ല.",
    missing: "അറിയാത്ത ഒരു കാര്യം പരിശോധിക്കൂ, അല്ലെങ്കിൽ ഒരു സാങ്കൽപ്പിക ഉദാഹരണം പരീക്ഷിക്കാം.",
    noDetail: "പേരില്ലാത്ത ഉദാഹരണം ഉപയോഗിക്കൂ. ആരുടെയും സ്വകാര്യ വിവരങ്ങൾ എഴുതരുത്.",
    noAction: "ഇവിടെ പരിശീലനം മാത്രമാണ്. ഒന്നും അയയ്ക്കുകയോ ബുക്ക് ചെയ്യുകയോ പണം നൽകുകയോ ആരുമായും ബന്ധപ്പെടുകയോ ചെയ്യില്ല.",
    lead: "നേരത്തേ",
    later: "പിന്നീട്",
    smaller: "കുറഞ്ഞ അളവ്",
    larger: "കൂടിയ അളവ്",
    pointOne: "ഉദാഹരണത്തിലെ ആദ്യ സ്ഥലം",
    pointTwo: "ഉദാഹരണത്തിലെ രണ്ടാമത്തെ സ്ഥലം",
    pickup: "വാങ്ങുന്നയാൾ നേരിട്ട് വന്ന് എടുക്കുന്നു",
    counter: "കൗണ്ടറിൽനിന്ന് എടുക്കുന്നു",
    delivery: "സാങ്കൽപ്പിക ഡെലിവറി",
    buyer: "ഇത് ആർക്കാണ് വേണ്ടിവരാൻ സാധ്യത?",
    buyerNeed: "കഴിഞ്ഞ തവണ അവർക്ക് എന്താണ് വേണ്ടിവന്നത്?",
    sellingLocality: "ഏത് പ്രദേശത്താണ് നിങ്ങൾ അവർക്ക് ഇത് നൽകുക?",
    usualWay: "അവർ സാധാരണയായി എന്താണ് ചെയ്യുന്നത്?",
    offerUnit: "നൽകാനാവുന്ന ഏത് ചെറിയ ജോലിയോ സാധനമോ ആണ് താരതമ്യം ചെയ്യേണ്ടത്?",
    capacity: "നിങ്ങൾക്ക് എത്ര സമയമുണ്ട്? ഏതൊക്കെ ഉപകരണങ്ങൾ ഉപയോഗിക്കാനാവും?",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ml",
    localeName: "മലയാളം",
    surface: "first-customer-widget",
    sourceFile: "frontend/first-customer-practice/view.js",
    sourceRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
