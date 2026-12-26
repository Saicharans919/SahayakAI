/* Bengali EVIDENCE VIEW COPY DRAFT ONLY, pinned to Wave 9.
 * The four evidence handoff labels belong to the separate intake host draft.
 * This checklist does not verify anything; the draft does not enable Bengali.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessBengaliEvidenceViewDraft = draft;
})(globalThis, function createBengaliEvidenceViewDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "যাচাই করার মতো একটা বিষয়",
    boundary: "এই অনুশীলনে আসল দর, নিয়ম, দপ্তর বা যোগ্যতা যাচাই করা হয় না।",
    chooseTopic: "আগে একটা বিষয় বেছে নিন",
    topicField: "কী যাচাই করবেন?",
    roleField: "কোন ধরনের এলাকা?",
    missingTitle: "এলাকাটা এখনও জানা নেই",
    chooseOne: "একটা বেছে নিন",
    rate_evidence: "ঠিক ওই এলাকার দর",
    policy_evidence: "এখন যে নিয়ম চালু আছে",
    location_evidence: "কোন এলাকায় পরিষেবা পাওয়া যায়",
    funding_evidence: "ঋণ বা আর্থিক সহায়তার প্রকাশিত শর্ত",
    topicAction: "কী দেখতে হবে দেখান",
    roleTitle: "এটা কোন এলাকার জন্য যাচাই করবেন?",
    roleHelp: "এই তিনটে এলাকা একই ধরে নেবেন না।",
    selling: "বিক্রি বা ক্রেতাকে দেওয়ার এলাকা",
    operating: "কাজ করার এলাকা",
    delivery: "ব্যবসার মাল যে এলাকায় পৌঁছবে",
    roleAction: "এলাকার এই ধরন ধরে দেখুন",
    missing_selling: "কোথায় বিক্রি করবেন বা ক্রেতাকে দেবেন? শুধু সেই শহর, গ্রাম বা বাজারের এলাকাটা চিহ্নিত করুন।",
    missing_operating: "কোন শহর, গ্রাম বা বাজারে কাজ করবেন? শুধু যেখানে কাজ হবে, সেই এলাকাটা চিহ্নিত করুন।",
    missing_delivery: "ব্যবসার মাল কোন শহর, গ্রাম বা বাজারে পৌঁছতে হবে? সেটাই বিক্রির এলাকা ধরে নেবেন না।",
    leave: "জানা না থাকলে যেমন আছে তেমনই রাখুন",
    roleUnknown: "এলাকাটা এখনও জানা নেই। কিছুই যাচাই করা হয়নি।",
    change: "অন্য একটা বিষয় বেছে নিন",
    clear: "যাচাইয়ের এই তালিকাটা মুছে দিন",
    cleared: "এই তালিকাটা মুছে দেওয়া হয়েছে। কিছুই যাচাই করা হয়নি।",
    unchecked: "যাচাই করা হয়নি",
    sourceLabel: "কী ধরনের নথি বা তথ্য দেখবেন?",
    validityLabel: "কোন কোন তথ্য মিলিয়ে দেখবেন?",
    designated: "এই যাচাইয়ের জন্য বেছে নেওয়া এলাকার ধরন",
    generic: "কোনও এলাকা বেছে নেওয়া হয়নি। এটা শুধু সাধারণ ইঙ্গিত।",
    dated_local_quote: "তারিখ দেওয়া স্থানীয় লিখিত দর, যেখানে প্রতিটি জিনিস বা কাজের দাম আলাদা করে দেওয়া আছে",
    current_competent_authority_publication: "দায়িত্বে থাকা দপ্তর বা সংস্থার এখনকার প্রকাশিত নথি",
    official_service_area_reference: "কোন এলাকায় পরিষেবা দেওয়া হয়, তা জানার সরকারি বা দায়িত্বপ্রাপ্ত সংস্থার নথি",
    current_provider_terms_disclosure: "প্রকল্পের এখনকার প্রকাশিত লিখিত শর্ত",
    match_exact_item_spec_unit_and_quantity: "লিখিত দরটায় আপনার দরকারের ঠিক সেই জিনিস বা কাজ, তার ধরন, মাপের একক ও পরিমাণ আছে কি না মিলিয়ে দেখুন।",
    match_activity_and_governing_area: "নথিতে আপনার কাজ আর যে এলাকায় কাজ হবে, দুটোই ধরা আছে কি না দেখুন। এই অনুশীলন থেকে নিয়মটা আপনার ক্ষেত্রে খাটে বলে ধরে নেবেন না।",
    match_activity_and_responsible_service_area: "সরকারি বা দায়িত্বপ্রাপ্ত সংস্থার নথিতে ঠিক ওই কাজ আর কোন এলাকায় সেই পরিষেবা দেওয়ার দায়িত্ব আছে, তা মিলিয়ে দেখুন।",
    identify_published_scheme_scope_without_selecting_a_provider: "প্রকাশিত শর্তে কোন কাজগুলো পড়ে, সেটা দেখুন। এখানে কোনও সংস্থা বাছা বা আবেদন করা হচ্ছে না।",
    rateDetails: "দরের তারিখ, কতদিন বহাল থাকবে, একক, পরিমাণ, কোথায় মাল পৌঁছবে, কর আর মাল পৌঁছনোর খরচ দেখুন। কোনও খরচের ঘর ফাঁকা থাকলে সেটাকে শূন্য ধরবেন না।",
    policyDetails: "নিয়ম কবে চালু হয়েছে, কোন দপ্তর দায়িত্বে, কোন কাজ আর কোন এলাকা ধরা আছে দেখুন। যোগ্যতা বা অনুমতি এখানে ঠিক করা হয় না।",
    locationDetails: "নথির তারিখ, পরিষেবার ধরন আর কোন এলাকা তার আওতায় পড়ে দেখুন। শুধু পিন কোড দেখে কার দায়িত্ব, তা ধরে নেবেন না।",
    fundingDetails: "শর্ত কবে থেকে চালু, কী লেখা আছে, প্রকল্পটা কোন কাজের জন্য, আর প্রকাশিত ফি বা খরচ দেখুন। এখানে যোগ্যতা বা অনুমোদন যাচাই করা হয় না।",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "bn",
    localeName: "বাংলা",
    surface: "open-business-evidence",
    scope: "wave9_standalone_evidence_view_only",
    sourceFile: "frontend/open-business-intake/evidence-view.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
