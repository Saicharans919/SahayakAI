/* Marathi INTAKE HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Includes evidence handoff prompts and announcements, not the checklist view.
 * Operating rehearsal and other companion copy need separate review.
 * No independent native-language, rendered UI, device or speech evidence.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessMarathiDraft = draft;
})(globalThis, function createMarathiDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "भाषा",
    kicker: "व्यवसायाचा सराव",
    hero: "तुमच्या कल्पनेपासून सुरुवात करा.",
    heroText: "सगळा विचार आधीच करून ठेवायची गरज नाही. काय करायचं आहे ते तुमच्या शब्दांत सांगा.",
    demo: "इंटरनेटशिवाय सराव",
    businessTitle: "कोणता व्यवसाय करायचा विचार आहे?",
    businessHelp: "एक वाक्य पुरे. दिलेल्या उदाहरणातूनच निवडायची गरज नाही.",
    businessPlaceholder: "उदा. माझ्या भागात चहाची छोटी टपरी सुरू करायची आहे",
    askBusiness: "तुमच्या व्यवसायाबद्दल विचारा",
    optionalDetails: "हवं असल्यास तुमचा प्रश्न, भाग किंवा कोण विकत घेऊ शकेल ते सांगा",
    locality: "प्रश्न कोणत्या भागाबद्दल आहे?",
    localityPlaceholder: "फक्त गावाचं किंवा बाजाराचं नाव पुरे",
    sellingLocality: "विक्री किंवा वस्तू देण्याचा भाग (माहीत असल्यास)",
    operatingLocality: "जिथे काम कराल तो भाग (माहीत असल्यास)",
    operationsOpen: "व्यवसाय कसा चालेल याचा सराव करा",
    operationsHint: "हा फक्त सराव आहे. इथे ऑर्डर दिली जात नाही, वस्तू प्रत्यक्ष दिली जात नाही आणि पैसेही दिले जात नाहीत.",
    customerPractice: "पहिल्या ग्राहकाशी बोलण्याचा सराव उघडा",
    buyer: "कोण विकत घेऊ शकेल?",
    buyerPlaceholder: "ग्राहकांचा गट सांगा, कोणाचं नाव नको",
    initialQuestion: "आत्ता तुम्हाला काय विचारायचं आहे?",
    examples: "उदाहरणं पाहा",
    yourWords: "तुम्ही लिहिलेलं",
    yourQuestion: "तुमचा प्रश्न",
    practiceReply: "सरावासाठी",
    nextAction: "पुढे करून पाहण्यासारखी एक गोष्ट",
    useAnswer: "हे उत्तर वापरा",
    askFollowup: "तुमचा प्रश्न विचारा",
    skip: "आत्ता सोडून द्या",
    reset: "पुन्हा सुरुवात करा",
    privacy: "सरावासाठी फक्त काल्पनिक उदाहरणं वापरा. नाव, फोन नंबर किंवा पूर्ण पत्ता लिहू नका.",
    boundary: "हे पान इंटरनेटवर काहीही पाठवत नाही. हा प्रत्यक्ष सल्ला नाही. पान बंद केलं किंवा रिफ्रेश केलं की लिहिलेलं मिटतं.",
    typeIdea: "व्यवसायाची कल्पना किंवा प्रश्न लिहा.",
    typeFollowup: "उत्तर लिहा किंवा तुमचा स्वतःचा प्रश्न विचारा.",
    alreadyTyped: "तुमची कल्पना तिथेच आहे. बदल करायचा असेल तर त्याच चौकटीत करा.",
    idleReady: "एक छोटं पाऊल उचलून पाहा",
    clarifyTitle: "आधी एक गोष्ट स्पष्ट करूया",
    evidenceTitle: "यासाठी सरावाबाहेरची माहिती तपासावी लागेल",
    scopeTitle: "या प्रश्नासाठी हा सराव उपयोगी नाही",
    unavailableTitle: "सराव उघडला नाही",
    unavailableBody: "झिपमधून काढलेल्या सगळ्या फाइल्स एकाच फोल्डरमध्ये ठेवा आणि हे पान पुन्हा उघडा.",
    planningNote: "हा इंटरनेटशिवाय केलेला सराव आहे. ग्राहक खरंच विकत घेतील याचा हा पुरावा नाही.",
    evidenceNote: "सध्याचे दर, कार्यालय, नियम किंवा पात्रता या पानावर तपासता येत नाही.",
    scopeNote: "व्यवसायाबद्दलचा एखादा साधा, सुरक्षित प्रश्न विचारून पाहा.",
    privacyNote: "वैयक्तिक माहिती असलेली चौकट रिकामी केली. ग्राहकांचा गट किंवा भाग सांगितला तरी पुरे.",
    clarifyFollowup: "इथे उत्तर लिहा किंवा तुमचा स्वतःचा प्रश्न विचारा",
    askMore: "आणखी काय विचारायचं आहे?",
    skipped: "ती माहिती आत्ता सोडून देऊ. माहीत नसताना अंदाज लावणार नाही.",
    brainstorm: "पैसे खर्च करण्याआधी ग्राहकांचा एक गट ठरवा आणि ते सध्या काय वापरतात ते विचारा.",
    noInfo: "यावेळी तुम्ही लिहिलेलं इथे दाखवलेलं नाही.",
    cueAskBuyer: "विकत घेऊ शकेल असा एक गट सांगा. कोणाचं नाव द्यायची गरज नाही.",
    cueNoSpend: "एखादा काल्पनिक ग्राहक धरून कागदावर एकदा सराव करा. त्यासाठी पैसे खर्च करू नका.",
    cueMissingCost: "एक खर्च निवडा. नेमकं माप, किती नग किंवा किती प्रमाण आणि कुठे पोचवायचं हे ठरवा. कर आणि वाहतूक धरून किती खर्च येतो ते तपासा. इथे कोणत्याही दरपत्रकाची खात्री केलेली नाही.",
    cueReview: "सराव पुढे नेण्याआधी काय बदललं ते पाहा:",
    cueReviewed: "मी बदल पाहिला",
    cue_offerKey: "व्यवसायाची कल्पना",
    cue_buyerKey: "विकत घेऊ शकणारे ग्राहक",
    cue_sellingKey: "विक्री किंवा वस्तू देण्याचा भाग",
    cue_operatingKey: "काम करण्याचा भाग",
    estimatePractice: "खर्चाचा अंदाज काढून पाहा",
    estimateHint: "नव्या टॅबमध्ये कोरा सराव उघडेल. इथे लिहिलेलं काहीही तिथे जाणार नाही. हा काल्पनिक सराव आहे.",
    quoteTools: "दोन काल्पनिक दरपत्रकांची तुलना करा",
    quotePractice: "दरपत्रकांचा सराव उघडा",
    quoteNewTab: "सराव नव्या टॅबमध्ये उघडेल. इथे लिहिलेलं काहीही तिथे जाणार नाही.",
    useAsNewQuestion: "हा नवा प्रश्न म्हणून विचारा",
    evidenceOpen: "काय तपासायचं ते पाहा",
    evidenceHint: "एक विषय निवडा. काय तपासायचं ते इथे कळेल; माहितीची खात्री मात्र इथे केली जात नाही.",
    evidenceCleared: "तपासायच्या गोष्टींची यादी रिकामी केली. कोणत्याही माहितीची खात्री केलेली नाही.",
    evidenceUnavailable: "तपासायच्या गोष्टींची यादी उघडली नाही. वरचं उत्तर अजूनही दिसेल.",
    needsFacts: "या सरावाच्या बाहेर अजून हे तपासा:",
    evidence_dated_matching_local_quotes: "नेमकी वस्तू, मापाचं एकक आणि भाग यांना जुळणारं, तारीख दिलेलं दरपत्रक",
    evidence_current_policy_and_authority: "सध्या लागू असलेला नियम आणि त्यासाठी जबाबदार अधिकृत संस्था",
    evidence_verified_office_or_service_area: "कार्यालयाची किंवा त्या कार्यालयाकडून सेवा मिळणाऱ्या भागाची खात्रीशीर माहिती",
    evidence_funding_terms_and_eligibility: "कर्ज किंवा आर्थिक मदत देणाऱ्या संस्थेकडून सध्याच्या अटी आणि कोण पात्र ठरतं याची माहिती",
    evidence_qualified_professional_confirmation: "योग्य पात्रता असलेल्या तज्ज्ञाकडून खात्री",
    ask_business_idea_or_question: "कोणत्या कल्पनेपासून किंवा प्रश्नापासून सुरुवात करायची?",
    ask_business_idea: "हे कोणत्या व्यवसायाबद्दल आहे?",
    ask_likely_buyer: "सगळ्यात आधी कोण विकत घेईल असं तुम्हाला वाटतं?",
    ask_operating_locality: "तुम्ही कोणत्या गावाबद्दल किंवा बाजाराबद्दल विचारत आहात?",
    ask_choose_first_question: "कोणता प्रश्न आधी घेऊया?",
    ask_desired_decision: "आत्ता तुम्हाला काय ठरवायचं आहे?",
    ask_business_connection: "या प्रश्नाचा तुमच्या व्यवसायाशी काय संबंध आहे?",
    ask_replace_with_non_personal_context: "वैयक्तिक माहिती वगळून पुन्हा सांगाल का?",
    ask_brief_business_context: "सोप्या शब्दांत एक छोटं वाक्य लिहाल का?",
    step_try_one_customer_conversation: "त्या गटातल्या एका व्यक्तीला विचारा: सध्या काय विकत घेता आणि ते कधी लागतं? आत्ताच विकायची गरज नाही.",
    step_ask_about_current_choice_without_spending: "खर्च करण्याआधी, घेऊ शकेल अशा एका ग्राहकाला सध्या काय निवडता ते विचारा. त्यांचं उत्तर आणि तुमचा अंदाज वेगळे ठेवा.",
    step_list_cost_units_before_a_price_test: "एका विक्रीसाठी काय काय लागतं आणि कोणत्या मापात किती लागतं ते लिहा. विक्रीची किंमत आजमावण्याआधी प्रत्यक्ष खर्च समजून घ्या.",
    step_list_setup_and_recurring_inputs_without_prices: "सुरुवातीला एकदाच लागणाऱ्या गोष्टी आणि प्रत्येक विक्रीला लागणाऱ्या गोष्टी वेगळ्या लिहा. माहीत नसलेल्या किमती रिकाम्या ठेवा.",
    step_write_one_order_from_request_to_delivery: "एक काल्पनिक ऑर्डर घ्या. मागणी आल्यापासून ती पूर्ण करून देईपर्यंतच्या पायऱ्या लिहा. उशीर कुठे होऊ शकतो ते नोंदवा.",
  });

  const examples = Object.freeze([
    "छोटंसं कॅफे",
    "चहाची टपरी",
    "भाजीपाला विक्री",
    "शेतकऱ्यांकडून थेट घेऊन विकणं",
    "घरोघरी जाऊन शिवणकाम",
  ]);

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | व्यवसायाचा सराव",
    noScript: "या सरावासाठी JavaScript चालू असणं गरजेचं आहे.",
  });

  const separateDraftScopes = Object.freeze([
    "evidence-checklist-view",
    "operating-rehearsal-view",
    "first-customer-shell",
    "first-customer-view",
    "local-quote-preview",
    "business-cost-shell",
    "business-cost-view",
  ]);
  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "mr",
    localeName: "मराठी",
    surface: "open-business-intake",
    scope: "wave9_intake_host_only",
    sourceFile: "frontend/open-business-intake/app.js",
    markupFile: "frontend/open-business-intake/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, examples, staticCopy, separateDraftScopes, lookup,
  });
});
