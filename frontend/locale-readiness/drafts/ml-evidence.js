/* Malayalam copy draft only for the pinned Wave 9 evidence handoff and view.
 * Host announcements and view labels are separate. No runtime activation,
 * verification or native language review is implied by this copy. */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamEvidenceDraft = draft;
})(globalThis, function draftEvidence() {
  "use strict";

  const hostCopy = Object.freeze({
    evidenceOpen: "എന്താണ് പരിശോധിക്കേണ്ടതെന്ന് നോക്കൂ",
    evidenceHint: "ഒരു കാര്യം തിരഞ്ഞെടുക്കൂ. എന്ത് പരിശോധിക്കണമെന്നും ഏത് രേഖ നോക്കണമെന്നും ഈ പരിശീലനം കാണിക്കും. ഇവിടെ ഒന്നും സ്ഥിരീകരിക്കുന്നില്ല.",
    evidenceCleared: "പരിശോധനാപ്പട്ടിക നീക്കി. ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല.",
    evidenceUnavailable: "പരിശോധനാപ്പട്ടിക തുറന്നില്ല. മുകളിലെ മറുപടി ഇപ്പോഴും കാണാം.",
  });

  const viewCopy = Object.freeze({
    title: "പരിശോധിക്കേണ്ട ഒരു കാര്യം",
    boundary: "ഇത് പരിശീലനം മാത്രമാണ്. യഥാർഥ വില, ചട്ടം, ഓഫീസ്, അർഹത എന്നിവയൊന്നും ഇവിടെ സ്ഥിരീകരിക്കുന്നില്ല.",
    chooseTopic: "ആദ്യം ഒരു കാര്യം തിരഞ്ഞെടുക്കൂ",
    topicField: "പരിശോധിക്കേണ്ട കാര്യം",
    roleField: "പ്രദേശം എന്തിനുള്ളതാണ്?",
    missingTitle: "പ്രദേശം ഇനിയും അറിയില്ല",
    chooseOne: "ഒന്ന് തിരഞ്ഞെടുക്കൂ",
    rate_evidence: "ഉദ്ദേശിക്കുന്ന പ്രദേശത്തിനുള്ള വില",
    policy_evidence: "ഇപ്പോൾ പ്രാബല്യത്തിലുള്ള ചട്ടം",
    location_evidence: "ഏത് പ്രദേശത്ത് സേവനം കിട്ടും?",
    funding_evidence: "ധനസഹായ പദ്ധതിയുടെ പ്രസിദ്ധീകരിച്ച വ്യവസ്ഥകൾ",
    topicAction: "എന്താണ് നോക്കേണ്ടതെന്ന് കാണിക്കൂ",
    roleTitle: "ഈ പരിശോധന ഏത് പ്രദേശത്തെക്കുറിച്ചാണ്?",
    roleHelp: "വിൽക്കുന്ന സ്ഥലം, ജോലി ചെയ്യുന്ന സ്ഥലം, സാധനങ്ങൾ എത്തേണ്ട സ്ഥലം ഇവ മൂന്നും ഒന്നാണെന്ന് കരുതരുത്.",
    selling: "വിൽക്കുന്ന അല്ലെങ്കിൽ കൈമാറുന്ന പ്രദേശം",
    operating: "ജോലി ചെയ്യുന്ന പ്രദേശം",
    delivery: "സാധനങ്ങൾ എത്തേണ്ട പ്രദേശം",
    roleAction: "ഈ പ്രദേശം അടിസ്ഥാനമാക്കി നോക്കൂ",
    missing_selling: "എവിടെയാണ് വിൽക്കുകയോ കൈമാറുകയോ ചെയ്യുക? ആ പട്ടണമോ ചന്തയുള്ള പ്രദേശമോ മാത്രം കണ്ടെത്തൂ.",
    missing_operating: "ഏത് പട്ടണത്തിലോ ചന്തയുള്ള പ്രദേശത്തോ ആണ് ജോലി ചെയ്യുക? ജോലി നടക്കുന്ന പ്രദേശം മാത്രം കണ്ടെത്തൂ.",
    missing_delivery: "സാധനങ്ങൾ ഏത് പട്ടണത്തിലോ ചന്തയുള്ള പ്രദേശത്തോ എത്തണം? അത് വിൽക്കുന്ന പ്രദേശം തന്നെയാണെന്ന് കരുതരുത്.",
    leave: "അറിയില്ലെങ്കിൽ തൽക്കാലം അങ്ങനെ തന്നെ വിടൂ",
    roleUnknown: "പ്രദേശം ഇനിയും അറിയില്ല. ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല.",
    change: "വേറൊരു കാര്യം തിരഞ്ഞെടുക്കൂ",
    clear: "പരിശോധനാപ്പട്ടിക നീക്കൂ",
    cleared: "പരിശോധനാപ്പട്ടിക നീക്കി. ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല.",
    unchecked: "സ്ഥിരീകരിച്ചിട്ടില്ല",
    sourceLabel: "നോക്കേണ്ട രേഖയുടെ തരം",
    validityLabel: "നോക്കേണ്ട വിവരങ്ങൾ",
    designated: "ഈ പരിശോധനയ്ക്ക് തിരഞ്ഞെടുത്ത പ്രദേശത്തിന്റെ തരം",
    generic: "പ്രദേശം തിരഞ്ഞെടുത്തിട്ടില്ല. ഇത് പൊതുവായ ഒരു പരിശോധനാസൂചനയാണ്.",
    dated_local_quote: "ഓരോ സാധനത്തിന്റെയും ജോലിയുടെയും വില വേർതിരിച്ച് കാണിക്കുന്ന, തീയതി രേഖപ്പെടുത്തിയ പ്രാദേശിക വിലവിവരം",
    current_competent_authority_publication: "ചുമതലയുള്ള ഔദ്യോഗിക സ്ഥാപനം പ്രസിദ്ധീകരിച്ച ഇപ്പോഴത്തെ രേഖ",
    official_service_area_reference: "ഏതൊക്കെ പ്രദേശങ്ങളിൽ സേവനം കിട്ടുമെന്ന് പറയുന്ന ഔദ്യോഗിക രേഖ",
    current_provider_terms_disclosure: "പദ്ധതിയുടെ ഇപ്പോഴത്തെ വ്യവസ്ഥകൾ പ്രസിദ്ധീകരിച്ച രേഖ",
    match_exact_item_spec_unit_and_quantity: "നിങ്ങൾക്ക് വേണ്ട അതേ സാധനമോ ജോലിയോ, അതിന്റെ കൃത്യമായ തരം, അളവിന്റെ യൂണിറ്റ്, വേണ്ട അളവ് എന്നിവ വിലവിവരത്തിൽ ഉണ്ടോ എന്ന് നോക്കൂ.",
    match_activity_and_governing_area: "നിങ്ങൾ ചെയ്യുന്ന ജോലിയും അത് നടക്കുന്ന പ്രദേശവും പ്രസിദ്ധീകരിച്ച രേഖയിൽ ഉൾപ്പെട്ടിട്ടുണ്ടോ എന്ന് നോക്കൂ. ഈ പരിശീലനം കണ്ടിട്ട് ചട്ടം നിങ്ങൾക്ക് ബാധകമാണെന്ന് കരുതരുത്.",
    match_activity_and_responsible_service_area: "ഔദ്യോഗിക രേഖയിൽ അതേ ജോലിയും അതിന് ചുമതലയുള്ള സേവനപ്രദേശവും ഉണ്ടോ എന്ന് നോക്കൂ.",
    identify_published_scheme_scope_without_selecting_a_provider: "പദ്ധതിയുടെ പ്രസിദ്ധീകരിച്ച വ്യവസ്ഥകളിൽ ഏത് തരത്തിലുള്ള ജോലിയാണ് ഉൾപ്പെടുന്നതെന്ന് നോക്കൂ. ഇത് ഒരു സ്ഥാപനത്തെ തിരഞ്ഞെടുക്കലോ അപേക്ഷ നൽകലോ അല്ല.",
    rateDetails: "വിലവിവരം നൽകിയ തീയതി, ഏത് തീയതി വരെ അത് സാധുവാണ്, അളവിന്റെ യൂണിറ്റ്, വേണ്ട അളവ്, സാധനങ്ങൾ എത്തേണ്ട സ്ഥലം, നികുതി, എത്തിക്കാനുള്ള ചെലവ് എന്നിവ നോക്കൂ. ചെലവ് എഴുതിയിട്ടില്ലെങ്കിൽ അത് പൂജ്യമാണെന്ന് കരുതരുത്.",
    policyDetails: "ചട്ടം പ്രാബല്യത്തിൽ വരുന്ന തീയതി, ചുമതലയുള്ള ഔദ്യോഗിക സ്ഥാപനം, ജോലി, പ്രദേശം എന്നിവ നോക്കൂ. അർഹതയോ അനുമതിയോ ഇവിടെ തീരുമാനിക്കുന്നില്ല.",
    locationDetails: "രേഖയുടെ തീയതി, സേവനത്തിന്റെ തരം, സേവനം ലഭിക്കുന്ന പ്രദേശം എന്നിവ നോക്കൂ. പിൻ കോഡ് മാത്രം നോക്കി ആർക്കാണ് ചുമതലയെന്ന് തീരുമാനിക്കരുത്.",
    fundingDetails: "പ്രാബല്യത്തിൽ വരുന്ന തീയതി, രേഖപ്പെടുത്തിയ വ്യവസ്ഥകൾ, പദ്ധതി എന്തിനൊക്കെ ബാധകമാണ്, പ്രസിദ്ധീകരിച്ചിട്ടുള്ള ഫീസുകൾ എന്നിവ നോക്കൂ. അംഗീകാരമോ അർഹതയോ ഇവിടെ വിലയിരുത്തുന്നില്ല.",
  });

  const unavailable = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    const copy = surface === "host" ? hostCopy : surface === "view" ? viewCopy : null;
    return copy !== null && typeof key === "string" && Object.hasOwn(copy, key)
      ? Object.freeze({ status: "draft_text", text: copy[key] }) : unavailable;
  }

  return Object.freeze({
    locale: "ml", surface: "open-business-evidence", scope: "wave9_evidence_copy_only",
    baselineRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft", hostCopy, viewCopy, lookup,
  });
});
