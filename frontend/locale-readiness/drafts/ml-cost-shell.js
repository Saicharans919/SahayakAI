/* Malayalam COST HOST COPY DRAFT ONLY. Not an active language pack.
 * Covers the pinned cost entry shell and example, not the editable estimate,
 * quote, optional cash, or numeric views. Native, device and voice reviews pending.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMalayalamCostShellDraft = draft;
})(globalThis, function createMalayalamCostShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ഭാഷ",
    reset: "നിർത്തി വിവരങ്ങൾ മായ്ക്കൂ",
    tag: "ചെലവ് കണക്കാക്കാനുള്ള പരിശീലനം",
    title: "ചെറിയൊരു ശ്രമത്തിന് എത്ര ചെലവ് വരും?",
    notice: "ഇത് സാങ്കൽപ്പിക പരിശീലനം മാത്രം. ഇവ യഥാർഥ വിലയോ ചെലവോ ബില്ലോ അല്ല.",
    offline: "ഇന്റർനെറ്റ് വേണ്ട",
    idea: "ഏത് ബിസിനസിന്റെ ചെലവാണ് കണക്കാക്കി നോക്കേണ്ടത്?",
    ideaHelp: "നിങ്ങളുടെ ആശയം സ്വന്തം വാക്കുകളിൽ എഴുതൂ. ഏത് സാങ്കൽപ്പിക ബിസിനസായാലും മതി.",
    ideaHint: "ഉദാ: പരിപാടികൾക്ക് ബോർഡുകൾ വാടകയ്ക്ക് നൽകുക",
    start: "എന്റെ ചെലവ് കണക്കാക്കി നോക്കാം",
    example: "ഒരു സാങ്കൽപ്പിക ഉദാഹരണം പരീക്ഷിക്കാം",
    workTitle: "ഈ പരിശീലനത്തിലെ ചെലവുകൾ",
    edit: "ആശയം തിരുത്തൂ",
    workHint: "വില അറിയില്ലെങ്കിൽ ഒഴിച്ചിടൂ. അറിയില്ലെന്നത് പൂജ്യമെന്നല്ല.",
    privacy: "സാങ്കൽപ്പിക വിവരങ്ങൾ മാത്രം ഉപയോഗിക്കൂ. പേരോ ഫോൺ നമ്പറോ പൂർണ്ണ വിലാസമോ അക്കൗണ്ട് വിവരമോ എഴുതരുത്.",
    limits: "ഒന്നും സൂക്ഷിക്കുകയോ അയയ്ക്കുകയോ പണം നൽകുകയോ ചെയ്യില്ല. പേജ് അടയ്ക്കുകയോ പുതുക്കുകയോ ചെയ്താൽ പരിശീലനത്തിലെ വിവരങ്ങൾ മായും.",
    needed: "ഒരു സാങ്കൽപ്പിക ആശയം എഴുതൂ, അല്ലെങ്കിൽ വേണമെങ്കിൽ ഉദാഹരണം പരീക്ഷിക്കാം.",
    private: "ആ വിവരം മായ്ച്ചു. പേരോ ബന്ധപ്പെടാനുള്ള വിവരമോ അക്കൗണ്ട് വിവരമോ ഇല്ലാതെ വീണ്ടും ശ്രമിക്കൂ.",
    invalid: "ലളിതമായ വാക്കുകളിൽ ഒരു ചെറിയ വാചകം എഴുതൂ.",
    notLoaded: "പരിശീലനത്തിന്റെ ഫയലുകൾ യഥാസ്ഥാനത്ത് വെച്ച് ഈ പേജ് വീണ്ടും തുറക്കൂ.",
    cleared: "പരിശീലനത്തിലെ വിവരങ്ങൾ മായ്ച്ചു. ഒന്നും സൂക്ഷിച്ചിട്ടില്ല.",
    edited: "മുമ്പത്തെ പരിശീലനത്തിലെ ചെലവ് വിവരങ്ങൾ മായ്ച്ചു.",
    exampleIdea: "ചെറിയ പരിപാടികൾക്ക് പ്രദർശന ബോർഡുകൾ വാടകയ്ക്ക് നൽകുക",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | ചെലവ് കണക്കാക്കാനുള്ള പരിശീലനം",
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
    surface: "business-cost-shell",
    sourceFile: "frontend/business-cost-practice/app.js",
    markupFile: "frontend/business-cost-practice/index.html",
    sourceRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
