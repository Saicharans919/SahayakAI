/* Marathi REUSABLE FIRST-CUSTOMER VIEW COPY DRAFT ONLY, pinned to Wave 9.
 * The host's forms, example inputs and static HTML are a separate scope.
 * This is not an active locale or native, browser, device or speech evidence.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMarathiFirstCustomerViewDraft = draft;
})(globalThis, function createMarathiFirstCustomerViewDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "पहिल्या ग्राहकासाठी सराव",
    notice: "हा फक्त काल्पनिक सराव आहे. कोणतीही विक्री झालेली नाही. ग्राहकांकडून मागणी आहे याचाही हा पुरावा नाही.",
    start: "गेल्या वेळी त्यांनी काय केलं हे आठवा. वस्तू किंवा सेवा तीच ठेवा आणि एकच गोष्ट बदला.",
    handover: "वस्तू किंवा काम देण्याचं ठिकाण",
    time: "वेळ",
    quantity: "प्रमाण",
    channel: "ते त्यांच्यापर्यंत कसं पोचेल?",
    price: "फक्त उदाहरणापुरती किंमत",
    comparison: "या उदाहरणात कोणता पर्याय जुळतो?",
    a: "पर्याय A",
    b: "पर्याय B",
    usual: "नेहमीची पद्धत तशीच ठेवा",
    neither: "दोन्ही पर्याय जुळत नाहीत",
    unsure: "अजून खात्री नाही",
    example: "एक काल्पनिक उदाहरण वापरून पाहा",
    sample: "उदाहरण: एकच वस्तू, घेण्याचं एकच ठिकाण आणि दोन वेगवेगळ्या वेळा. काल्पनिक ग्राहक संध्याकाळी सहानंतरच येऊ शकतो.",
    exception: "काय अडचण येऊ शकते?",
    missed_handover: "ते वस्तू घ्यायला वेळेत आले नाहीत",
    unavailable_item: "वस्तू उपलब्ध नाही",
    out_of_scope: "त्यांनी वेगळं काम मागितलं",
    cannot_finish: "मला वेळेत पूर्ण करता येणार नाही",
    refusal: "त्यांनी नकार दिला",
    other: "दुसरी एखादी अडचण",
    fallback: "पैसे खर्च न करता काय करता येईल?",
    stop_unavailable: "हा सराव थांबवा",
    recheck_on_paper: "कागदावरची योजना एकदा तपासा",
    time_dry_run: "कल्पनेत एकदा करून पाहायला किती वेळ लागतो ते मोजा",
    roleplay: "काय म्हणाल ते बोलून पाहा",
    sketch: "पावलं चित्रात दाखवा",
    compareAgain: "पुन्हा तुलना करा",
    stop: "थांबा आणि तपशील मिटवा",
    stopped: "सरावातले तपशील मिटवले. काहीही जतन केलेलं नाही.",
    practise: "या काल्पनिक उदाहरणात पर्याय जुळतो. प्रत्यक्षात न करता फक्त सराव करून पाहा.",
    revise: "एक गोष्ट बदला आणि पुन्हा तुलना करा.",
    pause: "इथे थांबू शकता. काहीही विकत घेण्याची किंवा त्याची व्यवस्था करण्याची गरज नाही.",
    unknown: "अजून पुरेशी माहिती नाही.",
    missing: "माहीत नसलेली एक गोष्ट स्पष्ट करा, किंवा काल्पनिक उदाहरण वापरून पाहा.",
    noDetail: "नाव नसलेलं उदाहरण वापरा. कोणाचीही वैयक्तिक माहिती लिहू नका.",
    noAction: "इथे फक्त सराव करता येतो. काहीही पाठवलं किंवा बुक केलं जात नाही. कोणाशीही संपर्क साधला जात नाही आणि पैसेही दिले जात नाहीत.",
    lead: "लवकरची वेळ",
    later: "नंतरची वेळ",
    smaller: "कमी प्रमाण",
    larger: "जास्त प्रमाण",
    pointOne: "उदाहरणातलं पहिलं ठिकाण",
    pointTwo: "उदाहरणातलं दुसरं ठिकाण",
    pickup: "ग्राहक स्वतः घ्यायला येईल",
    counter: "काउंटरवरून घेतील",
    delivery: "पोचवण्याचा काल्पनिक सराव",
    buyer: "हे कोणाला लागेल असं वाटतं?",
    buyerNeed: "गेल्या वेळी त्यांना काय हवं होतं?",
    sellingLocality: "तुम्ही कोणत्या भागात वस्तू किंवा सेवा द्याल?",
    usualWay: "ते नेहमी काय करतात?",
    offerUnit: "तुलना करण्यासाठी कोणती एक छोटी वस्तू किंवा सेवा देता येईल?",
    capacity: "तुमच्याकडे किती वेळ आणि कोणती साधनं आहेत?",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "mr",
    localeName: "मराठी",
    surface: "first-customer-widget",
    scope: "wave9_first_customer_reusable_view_only",
    separateDraftScope: "first-customer-shell",
    sourceFile: "frontend/first-customer-practice/view.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
