/* Marathi EVIDENCE VIEW COPY DRAFT ONLY, pinned to Wave 9.
 * The four evidence handoff labels already belong to the intake host draft.
 * This checklist does not verify anything, and this draft is not an active locale.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMarathiEvidenceViewDraft = draft;
})(globalThis, function createMarathiEvidenceViewDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "तपासून पाहण्यासारखी एक गोष्ट",
    boundary: "प्रत्यक्ष दर, नियम, कार्यालय किंवा पात्रता यांपैकी कशाचीही खात्री या सरावात केली जात नाही.",
    chooseTopic: "आधी एक विषय निवडा",
    topicField: "काय तपासायचं?",
    roleField: "ठिकाण कशासाठी आहे?",
    missingTitle: "हा भाग अजून माहीत नाही",
    chooseOne: "एक निवडा",
    rate_evidence: "नेमक्या भागातला दर",
    policy_evidence: "सध्या लागू असलेला नियम",
    location_evidence: "सेवा कोणत्या भागात मिळते?",
    funding_evidence: "कर्ज किंवा आर्थिक मदतीच्या जाहीर अटी",
    topicAction: "काय तपासायचं ते दाखवा",
    roleTitle: "हे कोणत्या ठिकाणासाठी तपासायचं?",
    roleHelp: "ही तिन्ही ठिकाणं एकच आहेत असं गृहीत धरू नका.",
    selling: "विक्री किंवा वस्तू देण्याचा भाग",
    operating: "जिथे काम कराल तो भाग",
    delivery: "जिथे सामान पोचवायचं तो भाग",
    roleAction: "निवडलेल्या प्रकारानुसार पाहा",
    missing_selling: "कुठे विक्री कराल किंवा वस्तू द्याल? फक्त ते गाव किंवा बाजाराचा भाग ठरवा.",
    missing_operating: "कोणत्या गावात किंवा बाजाराच्या भागात काम कराल? फक्त जिथे काम होईल तो भाग ठरवा.",
    missing_delivery: "सामान कोणत्या गावात किंवा बाजाराच्या भागात पोचायला हवं? तोच विक्रीचा भाग आहे असं समजू नका.",
    leave: "माहीत नसेल तर तसंच ठेवा",
    roleUnknown: "भाग अजून माहीत नाही. कोणत्याही माहितीची खात्री झालेली नाही.",
    change: "दुसरा विषय निवडा",
    clear: "ही तपासणीची यादी मिटवा",
    cleared: "या सरावातली यादी मिटवली. कोणत्याही माहितीची खात्री केलेली नाही.",
    unchecked: "पडताळलेलं नाही",
    sourceLabel: "कसला संदर्भ शोधायचा?",
    validityLabel: "कोणते तपशील पाहायचे?",
    designated: "या तपासणीसाठी ठिकाणाचा प्रकार",
    generic: "भाग निवडलेला नाही; काय तपासायचं याची ही सर्वसाधारण सूचना आहे.",
    dated_local_quote: "तारीख असलेलं स्थानिक दरपत्रक, ज्यात प्रत्येक बाबीचा दर वेगळा दिला आहे",
    current_competent_authority_publication: "जबाबदार अधिकृत संस्थेने प्रसिद्ध केलेलं अद्ययावत पत्रक",
    official_service_area_reference: "कोणत्या भागात सेवा मिळते याचा अधिकृत संदर्भ",
    current_provider_terms_disclosure: "योजनेच्या सध्या प्रकाशित केलेल्या लेखी अटी",
    match_exact_item_spec_unit_and_quantity: "दरपत्रकात तुम्हाला हवी असलेली नेमकी वस्तू किंवा काम, तिचा किंवा त्याचा तपशील, मापाचं एकक आणि प्रमाण जुळतं का ते पाहा.",
    match_activity_and_governing_area: "पत्रकात तुमचं काम आणि ते होणारं ठिकाण यांचा उल्लेख आहे का ते पाहा. या सरावावरून नियम लागू आहे असं समजू नका.",
    match_activity_and_responsible_service_area: "अधिकृत संदर्भात तुमचं नेमकं काम आणि त्यासाठी जबाबदार सेवा कोणत्या भागात मिळते ते तपासा.",
    identify_published_scheme_scope_without_selecting_a_provider: "जाहीर अटींमध्ये कोणत्या कामांचा समावेश आहे ते पाहा. इथे संस्था निवडली जात नाही किंवा अर्ज केला जात नाही.",
    rateDetails: "दरपत्रकाची तारीख आणि मुदत, मापाचं एकक, एका एककाचा दर, प्रमाण, पोचवायचा भाग, कर आणि वाहतुकीचा खर्च पाहा. शुल्काचा रकाना रिकामा असेल तर ते शुल्क शून्य समजू नका.",
    policyDetails: "नियम लागू झाल्याची तारीख, जबाबदार अधिकृत संस्था, काम आणि भाग पाहा. पात्रता किंवा परवानगी इथे ठरत नाही.",
    locationDetails: "संदर्भाची तारीख, सेवेचा प्रकार आणि सेवा मिळणारा भाग पाहा. फक्त पिन कोडवरून कोण जबाबदार आहे ते ठरवू नका.",
    fundingDetails: "अटी लागू झाल्याची तारीख, लेखी अटी, योजना कोणत्या कामांसाठी आहे आणि नमूद केलेलं शुल्क पाहा. इथे पात्रता किंवा मंजुरीची खात्री केली जात नाही.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "mr",
    localeName: "मराठी",
    surface: "open-business-evidence",
    scope: "wave9_standalone_evidence_view_only",
    sourceFile: "frontend/open-business-intake/evidence-view.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
