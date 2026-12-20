/* Marathi COST HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Only the entry shell and optional example are covered. Quote matching,
 * calculation, number handling, and optional cash belong to the cost view.
 * No active locale or independent native, rendered, device or speech proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMarathiCostShellDraft = draft;
})(globalThis, function createMarathiCostShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "भाषा",
    reset: "थांबा आणि तपशील मिटवा",
    tag: "खर्च मोजण्याचा सराव",
    title: "एका छोट्या प्रयत्नाला किती खर्च येईल?",
    notice: "हा फक्त काल्पनिक सराव आहे. हे खरे दर, झालेले खर्च किंवा बिलं नाहीत.",
    offline: "इंटरनेटची गरज नाही",
    idea: "कोणत्या व्यवसायाचा खर्च काढून पाहायचा आहे?",
    ideaHelp: "तुमची कल्पना तुमच्या शब्दांत लिहा. कोणताही काल्पनिक व्यवसाय चालेल.",
    ideaHint: "उदा. छोट्या कार्यक्रमांसाठी फलक भाड्याने देणं",
    start: "माझ्या कल्पनेचा खर्च काढून पाहा",
    example: "खर्चाचं एक काल्पनिक उदाहरण वापरून पाहा",
    workTitle: "या सरावातले खर्च",
    edit: "कल्पना बदला",
    workHint: "दर माहीत नसेल तर रकाना रिकामा ठेवा. रिकामा म्हणजे शून्य नाही. वस्तू, मापाचं एकक, प्रमाण आणि माल पोचवायचा भाग जुळत असलेलं काल्पनिक दरपत्रकच खर्चात धरा.",
    privacy: "फक्त काल्पनिक तपशील वापरा. नाव, फोन नंबर, पूर्ण पत्ता किंवा खात्याची माहिती लिहू नका.",
    limits: "इथे काहीही जतन केलं जात नाही किंवा पाठवलं जात नाही, आणि पैसेही दिले जात नाहीत. पान बंद केलं किंवा रिफ्रेश केलं की सरावातले तपशील मिटतात.",
    needed: "सरावासाठी काल्पनिक व्यवसायाची कल्पना लिहा किंवा हवं असल्यास उदाहरण वापरा.",
    private: "तो तपशील मिटवला. नाव, संपर्काची माहिती किंवा खात्याचा तपशील न देता पुन्हा प्रयत्न करा.",
    invalid: "सोप्या शब्दांत एक छोटं वाक्य लिहा.",
    notLoaded: "सरावाच्या फाइल्स त्यांच्या मूळ फोल्डरमध्ये ठेवा आणि हे पान पुन्हा उघडा.",
    cleared: "सरावातले तपशील मिटवले. काहीही जतन केलेलं नाही.",
    edited: "आधीच्या सरावातले खर्च मिटवले.",
    exampleIdea: "छोट्या कार्यक्रमांसाठी प्रदर्शनाचे फलक भाड्याने देणं",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | खर्च मोजण्याचा सराव",
    noScript: "या सरावासाठी JavaScript चालू असणं गरजेचं आहे.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "mr",
    localeName: "मराठी",
    surface: "business-cost-shell",
    scope: "wave9_business_cost_host_only",
    separateDraftScope: "business-cost-view",
    sourceFile: "frontend/business-cost-practice/app.js",
    markupFile: "frontend/business-cost-practice/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
