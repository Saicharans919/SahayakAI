/* Malayalam Wave 11 FIRST-ORDER CLOSE COPY DRAFT ONLY.
 * The intake handoff and the fictional cash-count view are separate.
 * No runtime activation or native, rendered, device, or voice proof.
 */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamFirstOrderCloseDraft = draft;
})(globalThis, function draftMalayalamFirstOrderClose() {
  "use strict";

  const hostCopy = Object.freeze({
    firstOrderOpen: "ഒരു സാങ്കൽപ്പിക ഓർഡറിന്റെ അവസാന കണക്ക് നോക്കാം",
    firstOrderClose: "ജോലി തീർക്കുന്ന ഘട്ടത്തിലേക്ക് മടങ്ങൂ",
    firstOrderUnavailable: "പരിശീലനം തുറന്നില്ല. ജോലി തീർക്കുന്ന ഘട്ടം ഇപ്പോഴും കാണാം.",
  });

  const viewCopy = Object.freeze({
    title: "ഒരു സാങ്കൽപ്പിക ഓർഡറിന്റെ അവസാന കണക്ക് നോക്കാം",
    boundary: "ഇത് സാങ്കൽപ്പിക പരിശീലനം മാത്രം. യഥാർഥത്തിൽ ഓർഡർ നൽകിയിട്ടില്ല, പണം കൊടുത്തിട്ടില്ല, ഒന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.",
    choose: "ഒന്ന് തിരഞ്ഞെടുക്കൂ",
    sample: "പരിശീലനത്തിനുള്ള ഉദാഹരണം",
    sample_order: "10 സാധനങ്ങൾ, ഓർഡറിന് ആകെ ₹100",
    shortOrder: "10 സാധനങ്ങൾ",
    use: "ഈ ഉദാഹരണം ഉപയോഗിക്കൂ",
    terms: "10 സാധനങ്ങൾക്കും കൂടി ₹100 ആണ്. ഒന്നിന് ₹100 അല്ല. സാധനങ്ങൾ കൈമാറിയ ഉദാഹരണത്തിൽ, തുടക്കത്തിൽ പണപ്പെട്ടി കാലിയായിരുന്നു.",
    handover: "വാങ്ങുന്നയാൾക്ക് സാധനങ്ങൾ കൈമാറിയോ?",
    pending: "ഇനിയും കൈമാറിയിട്ടില്ല",
    cancelled: "കൈമാറും മുമ്പേ റദ്ദാക്കി",
    fulfilled: "കൈമാറിക്കഴിഞ്ഞു",
    split: "ഉദാഹരണത്തിൽ തുക എങ്ങനെയാണ് വേർതിരിച്ചെഴുതിയിരിക്കുന്നത്?",
    split_valid: "₹40 + ₹30 + ₹30",
    split_mismatch: "തുകകൾ കൂട്ടിയാൽ ഓർഡറിന്റെ മൊത്തം തുകയാകുന്നില്ല",
    splitTerms: "തുക ഒത്തുവരുന്ന ഉദാഹരണം: നോട്ടായോ നാണയമായോ കിട്ടിയത് ₹40, ഡിജിറ്റലായി കിട്ടിയത് ₹30, ഇനിയും കിട്ടാനുള്ളത് ₹30.",
    count: "ഉദാഹരണത്തിൽ പെട്ടിയിൽ എണ്ണിയെടുത്ത പണം",
    count_blank: "ഇനിയും എണ്ണിയിട്ടില്ല",
    count_zero: "₹0",
    count_short: "₹35",
    count_matches: "₹40",
    review: "ഈ ഉദാഹരണത്തിന്റെ ഫലം നോക്കൂ",
    result: "ഈ ഉദാഹരണത്തിൽ എന്താണ് സംഭവിച്ചത്?",
    pending_note: "ഇനിയും കൈമാറിയിട്ടില്ല. വിൽപ്പനയോ പണം കിട്ടിയതിന്റെ രസീതോ കാണിക്കുന്നില്ല.",
    cancelled_note: "കൈമാറും മുമ്പേ ഓർഡർ റദ്ദാക്കി. വിൽപ്പനയോ പണം കിട്ടിയതിന്റെ രസീതോ കാണിക്കുന്നില്ല.",
    tender_note: "ഉദാഹരണത്തിൽ സാധനങ്ങൾ കൈമാറി. പക്ഷേ എഴുതിയ തുകകൾ കൂട്ടിയാൽ ഓർഡറിന്റെ മൊത്തം തുകയാകുന്നില്ല.",
    sale: "കൈമാറിയ ഓർഡറിന്റെ മൊത്തം തുക",
    received: "ആകെ കിട്ടിയ തുക",
    cash: "നോട്ടായോ നാണയമായോ കിട്ടിയത്",
    digital: "ഡിജിറ്റലായി കിട്ടിയത്",
    unpaid: "ഇനിയും കിട്ടാനുള്ള തുക",
    expected: "പെട്ടിയിൽ ഉണ്ടാകേണ്ട പണം",
    counted: "പെട്ടിയിൽ എണ്ണിയെടുത്ത പണം",
    difference: "എണ്ണിയെടുത്ത പണത്തിലെ വ്യത്യാസം",
    unknown: "ഇനിയും അറിയില്ല",
    nextHeading: "അടുത്തതായി നോക്കേണ്ട ഒരു കാര്യം",
    nextHandover: "ആദ്യം സാധനങ്ങൾ കൈമാറിയോ എന്ന് നോക്കൂ. വിൽപ്പന നടന്നെന്ന് കരുതരുത്.",
    nextCancelled: "റദ്ദാക്കിയ ഓർഡർ വിൽപ്പനയുടെ കണക്കിൽ ചേർക്കരുത്.",
    nextSplit: "നോട്ടായോ നാണയമായോ കിട്ടിയതും ഡിജിറ്റലായി കിട്ടിയതും ഇനിയും കിട്ടാനുള്ളതും കൂട്ടൂ. ധാരണയായ മൊത്തം തുകയുമായി ഒത്തുവരുന്നുണ്ടോ എന്ന് നോക്കൂ.",
    nextCount: "പെട്ടിയിലുള്ള നോട്ടും നാണയവും മാത്രം എണ്ണൂ. ഡിജിറ്റലായി കിട്ടിയതോ ഇനിയും കിട്ടാനുള്ളതോ ചേർക്കരുത്.",
    nextRecount: "കാരണം ഊഹിക്കുന്നതിന് മുമ്പ് പെട്ടിയിലെ പണം വീണ്ടും എണ്ണൂ. കണക്കൊപ്പിക്കാൻ ഇല്ലാത്ത വിൽപ്പന ചേർക്കരുത്.",
    noNext: "പെട്ടിയിൽ ഉണ്ടാകേണ്ട പണവും എണ്ണിയെടുത്ത പണവും ഒത്തുവരുന്നു. ഒന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.",
    unavailable: "ഈ ഉദാഹരണം പരിശോധിക്കാനായില്ല. ഒന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.",
    changed: "തിരഞ്ഞെടുപ്പ് മാറി. പുതിയ ഫലം കാണാൻ വീണ്ടും നോക്കൂ.",
    back: "ഉദാഹരണം തിരഞ്ഞെടുക്കാൻ മടങ്ങൂ",
    clear: "പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ക്കൂ",
    cleared: "പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ച്ചു. ഒന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    const copy = surface === "host" ? hostCopy : surface === "view" ? viewCopy : null;
    return copy !== null && typeof key === "string" && Object.hasOwn(copy, key)
      ? Object.freeze({ status: "draft_text", text: copy[key] }) : missing;
  }

  return Object.freeze({
    locale: "ml",
    localeName: "മലയാളം",
    surface: "open-business-first-order-close",
    scope: "wave11_first_order_close_copy_only",
    baselineRevision: "07a11d5846fc84f0ce618aecaad0daff34c0e202",
    sourceRevision: "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4",
    status: "unreviewed_copy_draft",
    hostCopy, viewCopy, lookup,
  });
});
