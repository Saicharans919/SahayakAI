/* Marathi FIRST-CUSTOMER HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Covers the host's forms, example and outcomes, not the reusable widget.
 * No active locale integration or independent native/device/voice proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMarathiFirstCustomerShellDraft = draft;
})(globalThis, function createMarathiFirstCustomerShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "भाषा",
    stop: "थांबा आणि तपशील मिटवा",
    kicker: "छोट्या व्यवसायाचा सराव",
    heading: "पहिल्या ग्राहकापर्यंत कसं पोचाल?",
    simulation: "हा काल्पनिक सराव आहे. कोणतीही विक्री झालेली नाही. ग्राहकांकडून मागणी आहे याचाही हा पुरावा नाही.",
    progress: "पावलं",
    stepIdea: "कल्पना",
    stepContext: "ग्राहक आणि ठिकाण",
    stepCompare: "दोन पर्याय",
    stepResponse: "सरावाचा निकाल",
    local: "इंटरनेटशिवाय",
    ideaLabel: "पहिल्या ग्राहकासाठी काय करून पाहायचं आहे?",
    ideaHelp: "कोणतीही व्यवसायाची कल्पना किंवा तुमचा स्वतःचा प्रश्न चालेल. एक वाक्य पुरे.",
    ideaHint: "उदा. सायकलचं एक पंक्चर काढायचं काम मी कधी घेऊ शकेन?",
    start: "माझ्या कल्पनेपासून सुरुवात करा",
    sample: "एक काल्पनिक उदाहरण वापरून पाहा",
    contextTitle: "कोण विकत घेऊ शकेल?",
    contextHelp: "फक्त काल्पनिक तपशील लिहा. जे माहीत नाही ते रिकामं ठेवू शकता.",
    sellingLocality: "कुठे विकायचा विचार आहे?",
    buyer: "कोण विकत घेऊ शकेल?",
    buyerNeed: "गेल्या वेळी त्यांना काय हवं होतं?",
    usualWay: "ते नेहमी काय करतात?",
    back: "मागे जा",
    continueKnown: "माहीत आहे तेवढ्यावर पुढे जा",
    variantsTitle: "दोन पर्यायांत एकच गोष्ट बदला",
    variantsHelp: "दोन्ही पर्यायांत तीच छोटी वस्तू किंवा सेवा ठेवा. एकच गोष्ट बदला. जे माहीत नाही ते रिकामं राहू द्या.",
    offerUnit: "एकदा विकत घेतल्यावर काय मिळेल?",
    channel: "ते त्यांच्यापर्यंत कसं पोचेल?",
    capacity: "तुमच्याकडे किती वेळ आणि कोणती साधनं आहेत?",
    variable: "कोणती एक गोष्ट बदलायची?",
    unknown: "माहीत नाही",
    time: "वेळ",
    handover: "वस्तू किंवा काम देण्याचं ठिकाण",
    quantity: "प्रमाण",
    how: "देण्याची पद्धत",
    optionA: "पर्याय A",
    optionB: "पर्याय B",
    fitTitle: "काल्पनिक पर्याय जुळतात का ते पाहा (हवं असल्यास)",
    fitHelp: "पर्याय जुळतो असं आधीच धरू नका. माहीत नसेल तर तसंच ठेवा.",
    aBuyer: "A: ग्राहकाच्या गरजेला जुळतो का?",
    aCapacity: "A: तुमच्या वेळेत आणि साधनांनी जमेल का?",
    bBuyer: "B: ग्राहकाच्या गरजेला जुळतो का?",
    bCapacity: "B: तुमच्या वेळेत आणि साधनांनी जमेल का?",
    fits: "जुळतो",
    mismatch: "जुळत नाही",
    repairable: "जुळत नसेल तर पैसे खर्च न करता एक गोष्ट बदलू शकेन.",
    sampleLoaded: "हे काल्पनिक उदाहरणातले तपशील आहेत. हवे तसे बदलू शकता.",
    compare: "दोन्ही पर्यायांची तुलना करा",
    outcomeTitle: "या सरावात काय जुळतं?",
    only: "फक्त काल्पनिक सराव",
    usualChoice: "त्यांची नेहमीची पद्धत",
    sharedOffer: "दोन्हींत तीच वस्तू किंवा सेवा:",
    changedOne: "फक्त ही गोष्ट बदलली:",
    mockNeed: "काल्पनिक ग्राहकाची गरज:",
    mockCapacity: "सरावात गृहीत धरलेली मर्यादा:",
    nextStep: "पैसे खर्च न करता पुढचं एक पाऊल",
    edit: "सरावातले तपशील बदला",
    privacy: "नाव, फोन नंबर, पूर्ण पत्ता किंवा खरी ऑर्डर लिहू नका. हे पान तुम्ही लिहिलेलं जतन करत नाही किंवा कुठे पाठवत नाही.",
    scope: "इथून खरेदी, पैसे देणं, अर्ज करणं किंवा खऱ्या ग्राहकाशी संपर्क साधणं शक्य नाही.",
    cleared: "सरावातले तपशील मिटवले. काहीही जतन केलेलं नाही.",
    notReady: "सरावाच्या सगळ्या फाइल्स एकाच फोल्डरमध्ये ठेवा आणि हे पान पुन्हा उघडा.",
    writeIdea: "एखादी कल्पना किंवा प्रश्न लिहा. हवं असल्यास उदाहरण वापरा.",
    timeHint: "एकच वेळ लिहा. उदा. 17:00",
    quantityHint: "एकच पूर्ण संख्या लिहा. उदा. 3",
    oneTerm: "फक्त बदलणारी एक गोष्ट लिहा.",
    badTime: "प्रत्येक पर्यायासाठी 24 तासांच्या पद्धतीत एकच वेळ लिहा. उदा. 17:00",
    badQuantity: "प्रत्येक पर्यायासाठी 1 ते 999 मधली एक पूर्ण संख्या लिहा.",
    omitted: "काही तपशील सुरक्षितपणे वापरता आले नाहीत, म्हणून ते मिटवले. वैयक्तिक माहिती न देता काल्पनिक उदाहरणाने पुन्हा प्रयत्न करा.",
    missingAxis: "बदलायची एकच गोष्ट निवडा.",
    missingOptions: "पर्याय A आणि B साठी वेगवेगळे तपशील लिहा.",
    missingUsual: "पर्याय A आणि B पेक्षा वेगळी नेहमीची पद्धत लिहा.",
    unknownStep: "माहीत नसलेली ती एक गोष्ट लिहून ठेवा. ग्राहकाला रस आहे असं यावरून समजू नका.",
    pauseStep: "इथेच थांबा. कशाचंही बुकिंग करू नका, काहीही विकत घेऊ नका.",
    reviseStep: "एक बदल कागदावर लिहा आणि पुन्हा तुलना करा.",
    practiseStep: "तुमच्याकडे जे आहे तेवढंच वापरून, वस्तू किंवा काम देण्याची पावलं एकदा मनात करून पाहा.",
    recheck: "तुमच्याकडे आधीपासून असलेल्या कागदावर पावलं एकदा तपासा.",
    dry: "घरच्या घरी वस्तू दिल्याचा सराव करून वेळ मोजा. त्यासाठी कुठे जाऊ नका.",
    role: "कोणाशीही संपर्क न साधता आपण काय म्हणाल ते एक वाक्य बोलून पाहा.",
    draw: "तुमच्याकडे असलेल्या कागदावर घेण्यापासून देण्यापर्यंतची पावलं चित्रात दाखवा.",
  });

  const sample = Object.freeze({
    idea: "सायकलचं एक पंक्चर काढणं",
    sellingLocality: "काल्पनिक बाजारपेठेचा परिसर",
    buyer: "संध्याकाळी कामावरून परतणारे लोक",
    buyerNeed: "त्यांना 18:00 नंतरच येता येतं",
    usualWay: "ते नेहमीच्या दुरुस्तीच्या दुकानात जातात",
    offerUnit: "सायकलचं एक पंक्चर काढणं",
    channel: "त्याच काल्पनिक ठिकाणी सायकल घेणं आणि परत देणं",
    capacity: "दोन्ही काल्पनिक वेळांपैकी कोणत्याही वेळी एक काम करू शकतो",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | सरावाचा निकाल",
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
    surface: "first-customer-shell",
    scope: "wave9_first_customer_host_only",
    separateDraftScope: "first-customer-reusable-view",
    sourceFile: "frontend/first-customer-practice/app.js",
    markupFile: "frontend/first-customer-practice/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, sample, staticCopy, lookup,
  });
});
