/* Assamese INTAKE HOST COPY DRAFT ONLY, pinned to Wave 9.
 * The evidence handoff is included; its checklist and the other views are not.
 * Keep these labels out of the runtime picker. Native review should check the
 * plain descriptions of handover, written quotes and funding eligibility.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessAssameseDraft = draft;
})(globalThis, function createAssameseDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ভাষা",
    kicker: "ব্যৱসায়ৰ অনুশীলন",
    hero: "আপোনাৰ ভাবনাটোৰ পৰাই আৰম্ভ কৰক।",
    heroText: "আগতেই সম্পূৰ্ণ পৰিকল্পনা সাজু কৰাৰ দৰকাৰ নাই। কি কাম কৰাৰ কথা ভাবিছে, নিজৰ কথাৰে কওক।",
    demo: "ইণ্টাৰনেট নোহোৱাকৈ অনুশীলন",
    businessTitle: "কি ব্যৱসায় কৰাৰ কথা ভাবিছে?",
    businessHelp: "এটা বাক্যই যথেষ্ট। উদাহৰণৰ তালিকাৰ পৰা বাছি লোৱাৰ দৰকাৰ নাই।",
    businessPlaceholder: "যেনে: মোৰ এলেকাত সৰু চাহৰ দোকান এখন খুলিব বিচাৰোঁ",
    askBusiness: "নিজৰ ব্যৱসায়ৰ বিষয়ে সোধক",
    optionalDetails: "ইচ্ছা কৰিলে নিজৰ প্ৰশ্ন, ঠাই বা কেনে ধৰণৰ মানুহে কিনিব পাৰে লিখক",
    locality: "প্ৰশ্নটো কোন ঠাইৰ বিষয়ে?",
    localityPlaceholder: "কেৱল চহৰ বা বজাৰৰ নামেই যথেষ্ট",
    sellingLocality: "বেচা বা ক্ৰেতাৰ হাতত দিয়াৰ ঠাই (জনা থাকিলে)",
    operatingLocality: "কাম কৰা ঠাই (জনা থাকিলে)",
    operationsOpen: "কামটো কেনেকৈ চলিব, তাৰ অনুশীলন কৰক",
    operationsHint: "এয়া কেৱল অনুশীলন। ইয়াত অৰ্ডাৰ দিয়া নহয়, একো হাতত তুলি দিয়া নহয়, টকাও দিয়া নহয়।",
    customerPractice: "প্ৰথম ক্ৰেতাৰ লগত কথা পতাৰ অনুশীলন খুলি চাওক",
    buyer: "কোনে কিনিব পাৰে?",
    buyerPlaceholder: "কেনে ধৰণৰ ক্ৰেতা, কাৰো নাম নহয়",
    initialQuestion: "এতিয়া আপুনি কি জানিব বিচাৰে?",
    examples: "উদাহৰণ চাওক",
    yourWords: "আপুনি যি লিখিছে",
    yourQuestion: "আপোনাৰ প্ৰশ্ন",
    practiceReply: "অনুশীলনৰ বাবে",
    nextAction: "এতিয়া কৰি চাব পৰা সৰু কাম এটা",
    useAnswer: "এই উত্তৰটো ব্যৱহাৰ কৰক",
    askFollowup: "নিজৰ প্ৰশ্নটো সোধক",
    skip: "এতিয়ালৈ এৰি দিয়ক",
    reset: "আকৌ আৰম্ভ কৰক",
    privacy: "অনুশীলনত কেৱল কাল্পনিক উদাহৰণ ব্যৱহাৰ কৰক। কাৰো নাম, ফোন নম্বৰ বা সম্পূৰ্ণ ঠিকনা নিলিখিব।",
    boundary: "এই পৃষ্ঠাই ইণ্টাৰনেটলৈ একো পঠিয়াই নিদিয়ে। এয়া বাস্তৱ পৰামৰ্শ নহয়। পৃষ্ঠাটো বন্ধ কৰিলে বা আকৌ লোড কৰিলে লিখা কথাবোৰ মচ খাই যাব।",
    typeIdea: "আপোনাৰ ব্যৱসায়ৰ ভাবনা বা প্ৰশ্ন এটা লিখক।",
    typeFollowup: "আপোনাৰ উত্তৰ বা নিজৰ প্ৰশ্ন লিখক।",
    alreadyTyped: "আপোনাৰ ভাবনাটো আগতেই লিখা আছে। সলনি কৰিব বিচাৰিলে সেই ঘৰটোতে সলনি কৰক।",
    idleReady: "এতিয়া সৰু কাম এটা কৰি চাওক",
    clarifyTitle: "আগতে এটা কথা স্পষ্ট কৰি লওঁ",
    evidenceTitle: "এই কথাটো অনুশীলনৰ বাহিৰত পৰীক্ষা কৰিব লাগিব",
    scopeTitle: "এই প্ৰশ্নত অনুশীলনটো আগবঢ়াব নোৱাৰি",
    unavailableTitle: "অনুশীলনটো খুলিব পৰা নগ’ল",
    unavailableBody: "জিপ ফাইল খুলি পোৱা সকলো ফাইল একেলগে সেই ফোল্ডাৰতে ৰাখক। তাৰ পাছত পৃষ্ঠাটো আকৌ খোলক।",
    planningNote: "এয়া ইণ্টাৰনেট নোহোৱাকৈ কৰা অনুশীলন। ক্ৰেতাৰ চাহিদা আছে বুলি ইয়াৰ পৰা প্ৰমাণ নহয়।",
    evidenceNote: "এই পৃষ্ঠাত এতিয়াৰ দাম, কাৰ্যালয়, নিয়ম বা যোগ্যতা পৰীক্ষা কৰিব নোৱাৰি।",
    scopeNote: "তাৰ সলনি দৈনন্দিন ব্যৱসায়ৰ সাধাৰণ, সুৰক্ষিত প্ৰশ্ন এটা কৰি চাওক।",
    privacyNote: "ব্যক্তিগত তথ্য থকা ঘৰটো খালী কৰা হৈছে। ক্ৰেতাৰ ধৰণ বা ঠাইৰ নাম দিলেই হ’ব।",
    clarifyFollowup: "ইয়াত উত্তৰ লিখক, বা নিজৰ প্ৰশ্নটো সোধক",
    askMore: "আৰু কি জানিব বিচাৰে?",
    skipped: "কথাটো এতিয়ালৈ এৰি থওঁ। নজনা কথাটো অনুমান কৰি নলওঁ।",
    brainstorm: "টকা খৰচ কৰাৰ আগতে এবিধ ক্ৰেতা বাছি লওক। তেওঁলোকে এতিয়া কি ব্যৱহাৰ কৰে সোধক।",
    noInfo: "এইবাৰ আপুনি লিখা কথাখিনি দেখুওৱা হোৱা নাই।",
    cueAskBuyer: "কিনিব পৰা এবিধ ক্ৰেতাৰ কথা কওক। কাৰো নাম দিব নালাগে।",
    cueNoSpend: "এজন কাল্পনিক ক্ৰেতাক কি দিব, কাগজত লিখি এবাৰ অনুশীলন কৰক। ইয়াৰ বাবে টকা খৰচ নকৰিব।",
    cueMissingCost: "এটা খৰচ বাছি লওক। কোন এককত কিমান পৰিমাণ লাগিব, কোন ঠাইলৈ দিব লাগে, আৰু কৰ আৰু পঠিয়াই দিয়াৰ খৰচ ধৰি মুঠ কিমান হ’ব, সেইখিনি জানি লওক। ইয়াত কোনো লিখিত দৰ নিশ্চিত কৰা হোৱা নাই।",
    cueReview: "অনুশীলন আগবঢ়োৱাৰ আগতে কি সলনি হ’ল চাওক:",
    cueReviewed: "সলনি হোৱা কথাটো চালোঁ",
    cue_offerKey: "আপোনাৰ ব্যৱসায়ৰ ভাবনা",
    cue_buyerKey: "কিনিব পৰা মানুহৰ দল",
    cue_sellingKey: "বেচা বা ক্ৰেতাৰ হাতত দিয়াৰ ঠাই",
    cue_operatingKey: "কাম কৰা ঠাই",
    estimatePractice: "খৰচৰ হিচাপ কৰাৰ অনুশীলন কৰক",
    estimateHint: "নতুন টেবত অনুশীলনটো খুলিব। সকলো ঘৰ খালী থাকিব। ইয়াত লিখা একো তালৈ নাযায়। এয়া কাল্পনিক অনুশীলন।",
    quoteTools: "দুটা কাল্পনিক লিখিত দৰ তুলনা কৰক",
    quotePractice: "লিখিত দৰ চোৱাৰ অনুশীলন খোলক",
    quoteNewTab: "নতুন টেবত খুলিব। ইয়াত লিখা একো তালৈ নাযায়।",
    useAsNewQuestion: "নতুন প্ৰশ্ন হিচাপে সোধক",
    evidenceOpen: "কি পৰীক্ষা কৰিব লাগে, চাওক",
    evidenceHint: "এটা বিষয় বাছি লওক। কেনে ধৰণৰ তথ্য বা নথি চাব লাগে, এই অনুশীলনে দেখুৱায়। ইয়াত সেই তথ্য সঁচা নে নাই নিশ্চিত কৰা নহয়।",
    evidenceCleared: "পৰীক্ষা কৰিবলগীয়া তালিকাখন আঁতৰোৱা হৈছে। একোৱেই নিশ্চিত কৰা হোৱা নাই।",
    evidenceUnavailable: "পৰীক্ষাৰ তালিকাখন খুলিব পৰা নগ’ল। ওপৰৰ উত্তৰটো এতিয়াও চাব পাৰিব।",
    needsFacts: "এই অনুশীলনৰ বাহিৰত যিবোৰ কথা নিশ্চিত কৰিব লাগিব:",
    evidence_dated_matching_local_quotes: "ঠিক সেই বস্তু, একক আৰু ঠাইৰ বাবে তাৰিখ দিয়া লিখিত দৰ",
    evidence_current_policy_and_authority: "এতিয়া চলি থকা নিয়মটো আৰু তাৰ দায়িত্বত থকা বিভাগ বা সংস্থাটো",
    evidence_verified_office_or_service_area: "নিশ্চিত কৰা কাৰ্যালয় বা সেই কাৰ্যালয়ে সেৱা দিয়া এলেকা",
    evidence_funding_terms_and_eligibility: "ঋণ বা আৰ্থিক সহায় দিয়া সংস্থাৰ এতিয়াৰ চৰ্ত আৰু কোনে সেই সহায় পাব পাৰে",
    evidence_qualified_professional_confirmation: "যোগ্য বিশেষজ্ঞৰ পৰা পোৱা নিশ্চিত তথ্য",
    ask_business_idea_or_question: "কি ভাবনা বা প্ৰশ্নৰে আৰম্ভ কৰিব বিচাৰে?",
    ask_business_idea: "এইটো কোন ব্যৱসায়ৰ বিষয়ে?",
    ask_likely_buyer: "আপোনাৰ মতে প্ৰথমে কোনে কিনিব পাৰে?",
    ask_operating_locality: "কোন চহৰ বা বজাৰৰ কথা সুধিছে?",
    ask_choose_first_question: "কোনটো প্ৰশ্ন আগতে চাব বিচাৰে?",
    ask_desired_decision: "এতিয়া কি সিদ্ধান্ত ল’ব বিচাৰিছে?",
    ask_business_connection: "এই প্ৰশ্নটোৰ লগত আপোনাৰ ব্যৱসায়ৰ সম্পৰ্ক কি?",
    ask_replace_with_non_personal_context: "ব্যক্তিগত তথ্য বাদ দি কথাটো আকৌ লিখিবনে?",
    ask_brief_business_context: "সহজ কথাৰে সৰু বাক্য এটা লিখিবনে?",
    step_try_one_customer_conversation: "সেই ধৰণৰ ক্ৰেতা এজনক সোধক, তেওঁ এতিয়া কি কিনে আৰু সেইটো কেতিয়া লাগে। এতিয়াই একো বেচিব নালাগে।",
    step_ask_about_current_choice_without_spending: "খৰচৰ আগতে, কিনিব পৰা এজনক সোধক তেওঁ এতিয়া কি বাছি লয়। তেওঁ কোৱা কথা আৰু আপোনাৰ নিজৰ অনুমান বেলেগকৈ ৰাখক।",
    step_list_cost_units_before_a_price_test: "এবাৰ বেচিবলৈ কি কি লাগে, কোন এককত কিমান লাগে, লিখি থওক। বেচাৰ দাম পৰীক্ষা কৰাৰ আগতে প্ৰকৃত খৰচ জানি লওক।",
    step_list_setup_and_recurring_inputs_without_prices: "আৰম্ভণিতে এবাৰ যি লাগে আৰু প্ৰতিবাৰ বেচোঁতে যি লাগে, বেলেগ বেলেগকৈ লিখক। যিবোৰৰ দাম নাজানে, সেই ঘৰবোৰ খালী ৰাখক।",
    step_write_one_order_from_request_to_delivery: "এটা কাল্পনিক অৰ্ডাৰ ধৰি লওক। অনুৰোধ পোৱাৰ পৰা বস্তুটো ক্ৰেতাক দিয়া বা কামটো কৰি দিয়ালৈকে প্ৰতিটো ধাপ লিখক। ক’ত পলম হ’ব পাৰে, চিন দি থওক।",
  });

  const examples = Object.freeze([
    "সৰু কেফে এখন",
    "চাহৰ দোকান",
    "শাক-পাচলি বেচা",
    "খেতিয়কৰ পৰা পোনে পোনে কিনি বেচা",
    "ঘৰে ঘৰে গৈ চিলাইৰ কাম কৰা",
  ]);

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | ব্যৱসায়ৰ অনুশীলন",
    noScript: "এই অনুশীলন চলাবলৈ JavaScript চলি থাকিব লাগিব।",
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
    locale: "as",
    localeName: "অসমীয়া",
    surface: "open-business-intake",
    scope: "wave9_intake_host_only",
    sourceFile: "frontend/open-business-intake/app.js",
    markupFile: "frontend/open-business-intake/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, examples, staticCopy, separateDraftScopes, lookup,
  });
});
