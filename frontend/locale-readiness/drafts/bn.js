/* Bengali INTAKE HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Includes evidence handoff prompts and announcements, not the checklist view.
 * Operating rehearsal and other companion copy need separate review.
 * No independent native-language, rendered UI, device or speech evidence.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessBengaliDraft = draft;
})(globalThis, function createBengaliDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ভাষা",
    kicker: "ব্যবসার অনুশীলন",
    hero: "আপনার ভাবনা থেকেই শুরু করুন।",
    heroText: "আগে থেকে পুরো পরিকল্পনা করার দরকার নেই। কী কাজ করার কথা ভাবছেন, নিজের ভাষায় বলুন।",
    demo: "ইন্টারনেট ছাড়া অনুশীলন",
    businessTitle: "কী ব্যবসা করার কথা ভাবছেন?",
    businessHelp: "একটা বাক্যই যথেষ্ট। দেওয়া উদাহরণ থেকে কিছু বেছে নেওয়ার দরকার নেই।",
    businessPlaceholder: "যেমন: আমার এলাকায় ছোট একটা চায়ের দোকান খুলতে চাই",
    askBusiness: "আপনার ব্যবসা নিয়ে প্রশ্ন করুন",
    optionalDetails: "চাইলে আপনার প্রশ্ন, এলাকা বা কারা কিনতে পারেন তা লিখুন",
    locality: "প্রশ্নটা কোন এলাকা নিয়ে?",
    localityPlaceholder: "শুধু শহর, গ্রাম বা বাজারের নাম লিখুন",
    sellingLocality: "যে এলাকায় বিক্রি করবেন বা ক্রেতাকে দেবেন (জানা থাকলে)",
    operatingLocality: "যে এলাকায় কাজ করবেন (জানা থাকলে)",
    operationsOpen: "ব্যবসাটা কীভাবে চলবে, তার অনুশীলন করুন",
    operationsHint: "এটা শুধু অনুশীলন। এখানে অর্ডার দেওয়া হয় না, কিছু হাতে তুলে দেওয়া হয় না, কাউকে টাকাও দেওয়া হয় না।",
    customerPractice: "প্রথম ক্রেতার সঙ্গে কথা বলার অনুশীলন খুলুন",
    buyer: "কারা কিনতে পারেন?",
    buyerPlaceholder: "কী ধরনের ক্রেতা, কারও নাম নয়",
    initialQuestion: "এখন কী জানতে চান?",
    examples: "উদাহরণ দেখুন",
    yourWords: "আপনি যা লিখেছেন",
    yourQuestion: "আপনার প্রশ্ন",
    practiceReply: "অনুশীলনের জন্য",
    nextAction: "এবার ছোট একটা কাজ করে দেখুন",
    useAnswer: "এই উত্তরটা ব্যবহার করুন",
    askFollowup: "আপনার প্রশ্ন করুন",
    skip: "আপাতত বাদ দিন",
    reset: "আবার শুরু করুন",
    privacy: "অনুশীলনে শুধু কল্পিত উদাহরণ ব্যবহার করুন। কারও নাম, ফোন নম্বর বা পুরো ঠিকানা লিখবেন না।",
    boundary: "এই পেজ থেকে ইন্টারনেটে কিছু পাঠানো হয় না। এটা বাস্তব পরামর্শ নয়। পেজ বন্ধ করলে বা রিফ্রেশ করলে আপনার লেখা মুছে যাবে।",
    typeIdea: "আপনার ব্যবসার ভাবনা বা প্রশ্ন লিখুন।",
    typeFollowup: "আপনার উত্তর বা নিজের প্রশ্ন লিখুন।",
    alreadyTyped: "আপনার ভাবনাটা আগেই লেখা আছে। বদলাতে চাইলে সেই ঘরেই লিখুন।",
    idleReady: "পরের ধাপে ছোট একটা কাজ করে দেখুন",
    clarifyTitle: "আগে একটা বিষয় পরিষ্কার করে নিই",
    evidenceTitle: "এটার জন্য এই অনুশীলনের বাইরে তথ্য যাচাই করতে হবে",
    scopeTitle: "এই প্রশ্নে অনুশীলনটা আর এগোবে না",
    unavailableTitle: "অনুশীলনটা খোলা গেল না",
    unavailableBody: "জিপ ফাইল খোলার পর যে ফোল্ডারটা পেয়েছেন, সব ফাইল সেখানেই রাখুন। তারপর পেজটা আবার খুলুন।",
    planningNote: "এটা ইন্টারনেট ছাড়া করা অনুশীলন। ক্রেতার চাহিদা আছে, তার প্রমাণ নয়।",
    evidenceNote: "এই পেজে এখনকার দাম, অফিস, নিয়ম বা যোগ্যতা যাচাই করা যায় না।",
    scopeNote: "তার বদলে দৈনন্দিন ব্যবসা নিয়ে কোনো সাধারণ, নিরাপদ প্রশ্ন করে দেখুন।",
    privacyNote: "যে ঘরে ব্যক্তিগত তথ্য ছিল, সেটা খালি করা হয়েছে। শুধু ক্রেতার ধরন বা এলাকার নামই যথেষ্ট।",
    clarifyFollowup: "এখানে উত্তর লিখুন, অথবা নিজের প্রশ্ন করুন",
    askMore: "আর কী জানতে চান?",
    skipped: "বিষয়টা আপাতত খোলা থাক। না জেনে কিছু ধরে নেব না।",
    brainstorm: "টাকা খরচের আগে এক ধরনের ক্রেতা বেছে নিন। তাঁরা এখন কী ব্যবহার করেন, সেটা জিজ্ঞেস করুন।",
    noInfo: "এবার আপনার লেখা দেখানো হচ্ছে না।",
    cueAskBuyer: "কিনতে পারেন এমন এক ধরনের ক্রেতার কথা লিখুন। কারও নাম দেওয়ার দরকার নেই।",
    cueNoSpend: "একজন কল্পিত ক্রেতাকে কী দেবেন, কাগজে একবার লিখে দেখুন। এর জন্য কোনো টাকা খরচ করবেন না।",
    cueMissingCost: "একটা খরচ বেছে নিন। কোন এককে কতটা লাগবে, কোথায় পৌঁছাতে হবে আর কর ও পৌঁছানোর খরচসহ কত পড়বে, তা খোঁজ নিন। এখানে কোনো লিখিত দর যাচাই করা হয়নি।",
    cueReview: "অনুশীলন চালিয়ে যাওয়ার আগে কী বদলেছে, দেখে নিন:",
    cueReviewed: "বদলটা দেখেছি",
    cue_offerKey: "ব্যবসার ভাবনা",
    cue_buyerKey: "যাঁরা কিনতে পারেন",
    cue_sellingKey: "বিক্রি বা ক্রেতাকে দেওয়ার এলাকা",
    cue_operatingKey: "কাজ করার এলাকা",
    estimatePractice: "খরচের হিসাব করার অনুশীলন করুন",
    estimateHint: "নতুন ট্যাবে অনুশীলনটা খুলবে। সব ঘর খালি থাকবে; এখানে যা লিখেছেন, কিছুই সেখানে যাবে না। এটা কল্পিত অনুশীলন।",
    quoteTools: "দুটি কল্পিত লিখিত দর তুলনা করুন",
    quotePractice: "লিখিত দর দেখার অনুশীলন খুলুন",
    quoteNewTab: "নতুন ট্যাবে খুলবে। এখানে যা লিখেছেন, কিছুই সেখানে যাবে না।",
    useAsNewQuestion: "নতুন প্রশ্ন হিসেবে করুন",
    evidenceOpen: "কী যাচাই করতে হবে, দেখুন",
    evidenceHint: "একটা বিষয় বেছে নিন। কী ধরনের তথ্য বা নথি দেখতে হবে, এই অনুশীলন তা দেখায়। এখানে সেটা যাচাই করা হয় না।",
    evidenceCleared: "যাচাইয়ের তালিকা সরানো হয়েছে। কিছুই যাচাই করা হয়নি।",
    evidenceUnavailable: "যাচাইয়ের তালিকা খোলা গেল না। ওপরের উত্তরটা এখনও দেখতে পাবেন।",
    needsFacts: "এই অনুশীলনের বাইরে যা যাচাই করতে হবে:",
    evidence_dated_matching_local_quotes: "ঠিক সেই জিনিস, একক ও এলাকার জন্য তারিখ দেওয়া লিখিত দর",
    evidence_current_policy_and_authority: "এখন যে নিয়ম চালু আছে এবং যে দপ্তর বা সংস্থা তার দায়িত্বে আছে",
    evidence_verified_office_or_service_area: "যাচাই করা অফিস বা যে এলাকায় সেটি পরিষেবা দেয়",
    evidence_funding_terms_and_eligibility: "ঋণ বা আর্থিক সহায়তা দেওয়া সংস্থার এখনকার শর্ত এবং কারা তার জন্য যোগ্য",
    evidence_qualified_professional_confirmation: "যোগ্য পেশাদারের কাছ থেকে নিশ্চিত তথ্য",
    ask_business_idea_or_question: "কোন ভাবনা বা প্রশ্ন দিয়ে শুরু করতে চান?",
    ask_business_idea: "এটা কোন ব্যবসা নিয়ে?",
    ask_likely_buyer: "আপনার মতে প্রথমে কারা কিনতে পারেন?",
    ask_operating_locality: "কোন শহর, গ্রাম বা বাজার নিয়ে জানতে চাইছেন?",
    ask_choose_first_question: "কোন প্রশ্নটা আগে দেখতে চান?",
    ask_desired_decision: "এখন কী সিদ্ধান্ত নিতে চাইছেন?",
    ask_business_connection: "এই প্রশ্নটা আপনার ব্যবসার সঙ্গে কীভাবে জড়িত?",
    ask_replace_with_non_personal_context: "ব্যক্তিগত তথ্য বাদ দিয়ে আবার লিখবেন?",
    ask_brief_business_context: "সহজ ভাষায় ছোট একটা বাক্য লিখবেন?",
    step_try_one_customer_conversation: "ওই ধরনের একজন ক্রেতাকে জিজ্ঞেস করুন, এখন কী কেনেন আর কখন সেটা দরকার হয়। এখনই কিছু বিক্রি করার দরকার নেই।",
    step_ask_about_current_choice_without_spending: "খরচের আগে কিনতে পারেন এমন একজনকে জিজ্ঞেস করুন, এখন কী বেছে নেন। তাঁর কথা আর নিজের অনুমান আলাদা রাখুন।",
    step_list_cost_units_before_a_price_test: "একবার বিক্রি করতে কী কী লাগে, কোন এককে কতটা লাগে, লিখে রাখুন। বিক্রির দাম নিয়ে পরীক্ষা করার আগে আসল খরচ জেনে নিন।",
    step_list_setup_and_recurring_inputs_without_prices: "শুরুতে একবার যা লাগে আর প্রতি বিক্রিতে যা লাগে, আলাদা তালিকায় লিখুন। যে দাম জানেন না, তার ঘর খালি রাখুন।",
    step_write_one_order_from_request_to_delivery: "একটা কল্পিত অর্ডার ধরুন। চাহিদা জানানোর পর থেকে ক্রেতার হাতে দেওয়া পর্যন্ত ধাপগুলো লিখুন। কোথায় দেরি হতে পারে, চিহ্ন দিন।",
  });

  const examples = Object.freeze([
    "ছোট একটা ক্যাফে",
    "চায়ের দোকান",
    "সবজি বিক্রি",
    "চাষিদের কাছ থেকে সরাসরি কিনে বিক্রি",
    "বাড়ি বাড়ি গিয়ে সেলাইয়ের কাজ",
  ]);

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | ব্যবসার অনুশীলন",
    noScript: "এই অনুশীলন চালাতে JavaScript চালু থাকতে হবে।",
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
    locale: "bn",
    localeName: "বাংলা",
    surface: "open-business-intake",
    scope: "wave9_intake_host_only",
    sourceFile: "frontend/open-business-intake/app.js",
    markupFile: "frontend/open-business-intake/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, examples, staticCopy, separateDraftScopes, lookup,
  });
});
