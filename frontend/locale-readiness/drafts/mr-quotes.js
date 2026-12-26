/* Marathi QUOTE COMPARISON COPY DRAFT ONLY, pinned to Wave 9.
 * Includes fictional option labels, number hints, and all rejection reasons.
 * No active picker integration or native, rendered, device or speech proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMarathiQuotesDraft = draft;
})(globalThis, function createMarathiQuotesDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "दोन दरपत्रकं, एकाच निकषावर",
    lead: "वस्तू, प्रमाण आणि पोचवायचं ठिकाण सारखं असेल तरच एकूण रकमेची तुलना करा. आधी कर आणि वाहतुकीचा खर्च तपासा.",
    demo: "काल्पनिक दरपत्रकं · फक्त सरावासाठी",
    lang: "भाषा",
    intro: "कशाची तुलना करायची?",
    introHelp: "वस्तू, तिचं प्रमाण आणि ती कुठे पोचवायची ते आधी ठरवा. दोन्ही दरपत्रकं या अटींना जुळली पाहिजेत.",
    destination: "माल पोचवायचा भाग",
    origin: "माल जिथून निघेल तो भाग",
    market: "खरेदीची पद्धत",
    retail: "किरकोळ",
    wholesale: "घाऊक",
    direct: "बनवणाऱ्याकडून थेट",
    contextDate: "कोणत्या तारखेच्या हिशेबाने तुलना करायची?",
    observed: "दर सांगितल्याची तारीख",
    valid: "दर लागू असण्याची शेवटची तारीख",
    spec: "वस्तूचा नेमका तपशील",
    container250: "झाकण असलेला साधा 250 मि.ली.चा डबा",
    container500: "झाकण असलेला साधा 500 मि.ली.चा डबा",
    label40: "40 मि.मी.चं साधं पांढरं कागदी लेबल",
    unit: "कशासाठी दर सांगितला आहे?",
    item: "एक वस्तू",
    pack: "25 वस्तूंचा पॅक",
    quantity: "किती नग किंवा पॅक?",
    price: "एका नगाची किंवा पॅकची किंमत (₹)",
    tax: "कर",
    transport: "वाहतुकीचा खर्च",
    included: "किमतीत धरलं आहे",
    extra: "वेगळं जोडा",
    unknown: "अजून माहीत नाही",
    choose: "निवडा",
    gachibowli: "गच्चीबौली",
    markapur: "मार्कापूर",
    taxAdd: "या पूर्ण प्रमाणासाठी एकूण कर (₹)",
    transportAdd: "या पूर्ण प्रमाणासाठी वाहतुकीचा एकूण खर्च (₹)",
    charges: "वेगळे शुल्क असल्यास एका नगासाठी नव्हे, तर दरपत्रकातल्या पूर्ण प्रमाणासाठी रक्कम लिहा. रक्कम नक्की शून्य असेल तरच 0 लिहा. रक्कम माहीत नसेल तर तशीच राहू द्या.",
    venueA: "पहिलं दरपत्रक",
    venueB: "दुसरं दरपत्रक",
    sample: "काल्पनिक दरपत्रकं भरा",
    reset: "भरलेले तपशील मिटवा",
    compare: "दरपत्रकांची तुलना करा",
    output: "तुलनेचा निकाल",
    empty: "दोन दरपत्रकं भरून तुलना करा. तोपर्यंत कोणतीही एकूण रक्कम दिसणार नाही.",
    matched: "सारख्याच अटींवरच्या एकूण रकमा",
    matchedHelp: "या रकमांमध्ये कर आणि वाहतुकीचा खर्च धरला आहे. एखादी रक्कम कमी दिसली तरी खरेदी करण्याची ही शिफारस नाही.",
    blocked: "सध्या तुलना करता येत नाही",
    notCurrent: "तपशील बदलले आहेत. पुन्हा तुलना करा.",
    quantityHint: "1 ते 500 पर्यंतची पूर्ण संख्या लिहा. 0–9 किंवा ०–९ वापरा; दोन्ही प्रकार मिसळू नका.",
    moneyHint: "12.50 किंवा १२.५० प्रमाणे दशांशासाठी बिंदू वापरा. एकाच प्रकारचे अंक लिहा. मध्ये जागा, स्वल्पविराम, + किंवा − नको.",
    numberQuantity: "1 ते 500 पर्यंतची एक पूर्ण संख्या, एकाच प्रकारच्या अंकांत लिहा.",
    numberRupees: "999999.99 पर्यंतची रक्कम लिहा. बिंदूनंतर जास्तीत जास्त दोन अंक चालतील.",
    numberSwitch: "भाषा बदलली. तुम्ही टाकलेली संख्या तशीच आहे. ती दुरुस्त करून पुन्हा तुलना करा.",
    invalidContext: "तुलनेची तारीख आणि प्रमाण लिहा. प्रमाण 1 ते 500 मधली पूर्ण संख्या असावी.",
    unavailable: "गणना उघडली नाही. हे पान आणि त्यासोबतच्या फाइल्स एकाच फोल्डरमध्ये ठेवा.",
    noMatch: "भरलेले तपशील पुन्हा पाहा. पूर्ण खर्च माहीत नसताना कमी रकमेचं दरपत्रक दाखवलं जाणार नाही.",
    verify: "आधी कशाची खात्री करायची?",
    confirm: "हे प्रमाण याच ठिकाणी पोचवण्याची एकूण किंमत किती? त्यात कर आणि वाहतुकीचा खर्च धरला आहे का? हा दर कोणत्या तारखेपर्यंत लागू आहे?",
    policy: "हे खरे बाजारभाव नाहीत. नाव किंवा संपर्काची माहिती घेतली जात नाही. काहीही पाठवलं किंवा विकत घेतलं जात नाही, आणि पैसेही दिले जात नाहीत. पान रिफ्रेश केल्यावर भरलेले तपशील मिटतात.",
    f_destination: "माल पोचवायचा भाग जुळत नाही.",
    f_origin: "माल कुठून निघेल तो भाग निवडा.",
    f_spec: "वस्तूचा तपशील जुळत नाही.",
    f_unit: "किमतीचं माप जुळत नाही: नग आहे की पॅक, ते पाहा.",
    f_quantity: "ज्या प्रमाणासाठी दर सांगितला आहे ते जुळत नाही.",
    f_channel: "खरेदीची पद्धत जुळत नाही.",
    f_expired: "तुलनेच्या तारखेआधी या दराची मुदत संपली.",
    f_date: "दर सांगितल्याची तारीख आणि शेवटची तारीख तपासा. शेवटची तारीख पहिल्या तारखेआधी नसावी.",
    f_future: "हा दर तुलनेच्या तारखेनंतर सांगितला आहे.",
    f_price: "एका नगाची किंवा पॅकची योग्य किंमत लिहा.",
    f_tax: "कर किमतीत धरला आहे का ते तपासा. वेगळा असेल तर पूर्ण प्रमाणासाठी किती कर आहे ते लिहा.",
    f_transport: "वाहतुकीचा खर्च किमतीत धरला आहे का ते तपासा. वेगळा असेल तर पूर्ण प्रमाणासाठी किती खर्च आहे ते लिहा.",
    f_unavailable: "हे दरपत्रक हिशेबासाठी आवश्यक अटींना जुळलं नाही.",
    qtyLine: "तुलना केलेलं प्रमाण",
    difference: "एकूण रकमांमधला फरक",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | स्थानिक दरपत्रकांची तुलना करण्याचा सराव",
    brand: "SahayakAI",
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
    surface: "local-quote-preview",
    scope: "wave9_standalone_quote_copy_only",
    sourceFile: "frontend/local-quote-preview/app.js",
    markupFile: "frontend/local-quote-preview/index.html",
    parserFile: "frontend/locale-readiness/local-numbers.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
