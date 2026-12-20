/* Malayalam Wave 12–14 COPY DELTAS ONLY. These scopes do not enable
 * Malayalam input, typed-clear recognition, or the delivery view.
 * Not a complete pack or native wording, render, device, or voice proof.
 */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamLatePreviewDraft = draft;
})(globalThis, function draftMalayalamLatePreview() {
  "use strict";

  const firstCustomerNumbers = Object.freeze({
    timeExample: "24 മണിക്കൂർ രീതിയിൽ ഒരു സമയം മാത്രം എഴുതൂ. ഉദാ: 17:00 അല്ലെങ്കിൽ ൧൭:൦൦. നടുവിൽ : ചിഹ്നം വേണം. ഒരേ തരത്തിലുള്ള അക്കങ്ങൾ മാത്രം ഉപയോഗിക്കൂ.",
    quantityExample: "1 മുതൽ 999 വരെയുള്ള ഒരു പൂർണ്ണസംഖ്യ എഴുതൂ. ഉദാ: 3 അല്ലെങ്കിൽ ൩. ഒരേ തരത്തിലുള്ള അക്കങ്ങൾ മാത്രം ഉപയോഗിക്കൂ.",
    asciiTime: "24 മണിക്കൂർ രീതിയിൽ 0–9 അക്കങ്ങൾ ഉപയോഗിച്ച് ഒരു സമയം എഴുതൂ. ഉദാ: 17:00.",
    asciiQuantity: "1 മുതൽ 999 വരെയുള്ള ഒരു പൂർണ്ണസംഖ്യ എഴുതൂ. 0–9 അക്കങ്ങൾ മാത്രം ഉപയോഗിക്കൂ.",
    mixedDigits: "ഓരോ വഴിയിലും ഒരേ തരത്തിലുള്ള അക്കങ്ങൾ മാത്രം ഉപയോഗിക്കൂ. ൦–൯ അക്കങ്ങളും 0–9 അക്കങ്ങളും കലർത്തരുത്.",
    unsupportedDigits: "൦–൯ അല്ലെങ്കിൽ 0–9 അക്കങ്ങൾ മാത്രം ഉപയോഗിക്കൂ. സ്പേസ് ഉപയോഗിക്കരുത്.",
    editNumber: "ഭാഷ മാറിയാലും നിങ്ങൾ എഴുതിയത് അതേപടി തന്നെയാണ്. ഈ വിവരം ഇപ്പോഴും ശരിയല്ല. താരതമ്യം ചെയ്യുന്നതിന് മുമ്പ് തിരുത്തൂ.",
  });

  const typedClearHost = Object.freeze({
    typedClearTitle: "ഈ പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ക്കണോ?",
    typedClearHelp: "ഈ പേജിൽ നിങ്ങൾ എഴുതിയതും കിട്ടിയ മറുപടിയും തുറന്ന പരിശീലനങ്ങളും മായും. മറ്റു പേജുകളിൽ ഒന്നും മാറില്ല.",
    typedClearUnavailable: "മായ്ക്കണോ എന്ന് ചോദിക്കുന്ന ഭാഗം തുറന്നില്ല. വേണമെങ്കിൽ ഈ പേജിലെ «വീണ്ടും തുടങ്ങാം» അമർത്തൂ.",
    typedClearKeep: "മായ്ക്കേണ്ട",
    typedClearConfirm: "ഈ പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ക്കൂ",
  });

  const evidenceDeliveryView = Object.freeze({
    deliveryLabel: "സാധനങ്ങൾ എത്തേണ്ട പട്ടണമോ ചന്തയുള്ള പ്രദേശമോ",
    deliveryHelp: "സാങ്കൽപ്പികമായ ഒരു പട്ടണമോ ചന്തയുള്ള പ്രദേശമോ മാത്രം എഴുതൂ. സാധനങ്ങൾ എവിടെനിന്ന് വരുന്നു എന്നോ എവിടെ വിൽക്കുന്നു എന്നോ ഇവിടെ എഴുതേണ്ട. കൃത്യമായ വിലാസവും വേണ്ട.",
    deliveryInvalid: "പട്ടണത്തിന്റെയോ ചന്തയുള്ള പ്രദേശത്തിന്റെയോ പേര് മാത്രം എഴുതൂ. അക്കങ്ങളോ ആളുകളുടെ പേരുകളോ വിലാസമോ വേണ്ട.",
    useDelivery: "സാധനങ്ങൾ എത്തേണ്ട ഈ പ്രദേശം ഉപയോഗിക്കൂ",
    editDelivery: "സാധനങ്ങൾ എത്തേണ്ട പ്രദേശം മാറ്റൂ",
    addDelivery: "സാധനങ്ങൾ എത്തേണ്ട പ്രദേശം ചേർക്കൂ",
    deliverySupplied: "സാധനങ്ങൾ എത്തേണ്ട പ്രദേശം നിങ്ങൾ നൽകി. അത് ഇനിയും സ്ഥിരീകരിച്ചിട്ടില്ല.",
    changeRole: "വേറൊരു തരം പ്രദേശം തിരഞ്ഞെടുക്കൂ",
  });

  const copies = Object.freeze({
    "first-customer-numbers": firstCustomerNumbers,
    "intake-typed-clear": typedClearHost,
    "evidence-delivery": evidenceDeliveryView,
  });
  const pins = Object.freeze({
    "first-customer-numbers": Object.freeze({
      baseline: "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4",
      source: "68fcabb72cbfb26ded3a01990109492d746d1ddc",
      file: "frontend/first-customer-practice/app.js",
    }),
    "intake-typed-clear": Object.freeze({
      baseline: "68fcabb72cbfb26ded3a01990109492d746d1ddc",
      source: "c104febd479990a16d25a9970d32abeb57e92ed8",
      file: "frontend/open-business-intake/app.js",
    }),
    "evidence-delivery": Object.freeze({
      baseline: "c104febd479990a16d25a9970d32abeb57e92ed8",
      source: "bd62b44d7a232f7539b861c1bdc6fadc90ade955",
      file: "frontend/open-business-intake/evidence-view.js",
    }),
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    if (typeof surface !== "string" || !Object.hasOwn(copies, surface)) return missing;
    const copy = copies[surface];
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ml",
    localeName: "മലയാളം",
    scope: "wave12_to_wave14_copy_deltas_only",
    status: "unreviewed_copy_delta",
    pins, copies, lookup,
  });
});
