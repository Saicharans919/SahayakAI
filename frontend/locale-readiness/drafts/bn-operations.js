/* Bengali OPERATING REHEARSAL VIEW COPY DRAFT ONLY, pinned to Wave 9.
 * This is the embeddable operations view, not its intake host or other views.
 * No runtime activation, native-language, device or speech review is implied.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessBengaliOperationsDraft = draft;
})(globalThis, function createBengaliOperationsDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "ব্যবসাটা কীভাবে চলবে, তার অনুশীলন",
    intro: "এটা ইন্টারনেট ছাড়া অনুশীলন। এখানে অর্ডার দেওয়া হয় না, কিছু পৌঁছে দেওয়ার ব্যবস্থা হয় না, টাকা লেনদেনের হিসাবও রাখা হয় না।",
    privacy: "শুধু কল্পিত এলাকা আর ক্রেতার ধরন ব্যবহার করুন। কারও নাম, ফোন নম্বর, ঠিকানা বা অ্যাকাউন্টের তথ্য লিখবেন না।",
    begin: "খালি অনুশীলন শুরু করুন",
    confirmed: "আপনি যা লিখেছেন (যাচাই করা হয়নি)",
    contextNote: "এগুলো আপনার দেওয়া তথ্য। অন্য কোনো উৎস থেকে যাচাই করা হয়নি।",
    unknown: "এখনও জানা নেই",
    unknowns: "যা এখনও জানা নেই",
    noOtherUnknowns: "অনুশীলনের জন্য যা দরকার ছিল, তা আপনি লিখেছেন। বাস্তব অবস্থা এখনও যাচাই করতে হবে।",
    nextUnknown: "আগে শুধু এই বিষয়টা জেনে নিন:",
    idea: "আপনার ব্যবসার ভাবনা",
    buyer: "যে ধরনের ক্রেতারা কিনতে পারেন",
    sellingLocality: "বিক্রি বা ক্রেতাকে দেওয়ার এলাকা",
    operatingLocality: "কাজ করার এলাকা",
    question: "আপনার প্রশ্ন",
    editContext: "অনুশীলনের তথ্য বদলান",
    saveContext: "সংশোধনগুলো ব্যবহার করুন",
    steps: "অনুশীলনের ধাপগুলো",
    nextReview: "আগে এই ধাপটা আবার দেখুন:",
    goReview: "ওই ধাপে যান",
    stepsHint: "এগুলো প্রস্তাবিত ধাপ, হয়ে যাওয়া কাজ নয়। আপনার ব্যবসার সঙ্গে মিলিয়ে বদলে নিন।",
    proposal: "শুরুর জন্য প্রস্তাবিত ধাপ",
    authored: "আপনার লেখা ধাপ",
    request: "ক্রেতা ঠিক কী চাইছেন, জেনে নিন",
    requestHint: "একজন ক্রেতা কী চান, কতটা চান আর কবে দরকার, কীভাবে জিজ্ঞেস করবেন তা অনুশীলন করুন।",
    prepare: "কাজটা কীভাবে করবেন বা প্রস্তুতি নেবেন, লিখুন",
    prepareHint: "যে এলাকায় কাজ করবেন, সেখানে ছোট করে চেষ্টা করতে কত সময় লাগবে আর কী কী জিনিস লাগবে, লিখুন। এই অনুশীলনের জন্য কিছু কিনবেন না।",
    finish: "কাজ শেষ হয়েছে, কীভাবে বুঝবেন?",
    finishHint: "কী হলে ক্রেতার হাতে দেওয়া বা কাজ শেষ বলে ধরবেন, আগে তা অনুশীলন করুন। অনুমান করে কোনোটাই শেষ হয়েছে বলে ধরবেন না।",
    needs_context: "আরও কিছু তথ্য দরকার",
    needs_review: "সংশোধনের পরে এই ধাপটা আবার দেখুন",
    proposed: "অনুশীলনের জন্য তৈরি; বাস্তবে করা হয়নি",
    reviewed: "আপনি ধাপটা আবার দেখেছেন",
    didReview: "ধাপটা দেখেছি",
    depends: "এই ধাপটা যে তথ্যগুলোর ওপর নির্ভর করে",
    editStage: "এই ধাপটা বদলান",
    stageLabel: "ধাপের নাম",
    stageNote: "কী করে দেখবেন (চাইলে লিখুন)",
    saveStage: "বদলানো ধাপটা ব্যবহার করুন",
    restore: "শুরুর প্রস্তাবিত ধাপে ফিরে যান",
    exceptionTitle: "ভাবনামতো না চললে কী করবেন?",
    exceptionType: "অনুশীলনের জন্য একটা সমস্যা বেছে নিন",
    exceptionNote: "কল্পিত ঘটনার বিবরণ (চাইলে লিখুন)",
    choose: "একটা বেছে নিন",
    order: "ঠিক কী চেয়েছেন, স্পষ্ট নয়",
    delivery: "ক্রেতার হাতে দেওয়া হয়েছে কি না, নিশ্চিত নয়",
    payment: "টাকা পাওয়া গেছে কি না, নিশ্চিত নয়",
    ask_which_request_detail_is_missing: "একটা তথ্য জিজ্ঞেস করুন: কী চাইছেন, কতটা চাইছেন, বা কবে দরকার। এটাকে অর্ডার বলে ধরবেন না।",
    do_not_mark_handover_complete_when_unclear: "ক্রেতার হাতে দেওয়া হয়েছে বলে ধরে নেবেন না। অনুশীলনে জিজ্ঞেস করুন, কে নেবেন, কোথায় আর কখন।",
    do_not_mark_payment_received_when_unconfirmed: "টাকা পেয়েছেন বলে ধরে নেবেন না। অনুশীলনে ‘এখনও নিশ্চিত নয়’ থাক। এখানে টাকা নেওয়া, পাঠানো বা হিসাব রাখা হয় না।",
    play: "এই সমস্যাটা নিয়ে অনুশীলন দেখুন",
    rehearse_only: "শুধু অনুশীলন",
    evidence: "বাস্তবে যা যাচাই করতে হবে",
    actual_buyer_requirements_unverified: "ক্রেতার আসলে কী দরকার, তা যাচাই করা হয়নি।",
    actual_service_or_handover_conditions_unverified: "কাজের জায়গা আর ক্রেতার হাতে দেওয়ার জায়গার বাস্তব অবস্থা যাচাই করা হয়নি।",
    capacity_and_safety_not_verified: "সময়, কাজটা সামলানোর ক্ষমতা আর নিরাপত্তা এখনও যাচাই করা দরকার।",
    personal_detail_not_used: "ব্যক্তিগত তথ্য ব্যবহার করা হয়নি। কল্পিত এলাকা বা ক্রেতার ধরন লিখে আবার চেষ্টা করুন।",
    invalid_short_text_or_stage: "ছোট করে লিখুন আর ধাপটার একটা নাম দিন।",
    invalid: "এই তথ্য দিয়ে অনুশীলন করা গেল না।",
    unavailable: "অনুশীলন চালানোর ফাইলটা খোলা গেল না।",
    stop: "থামুন এবং এই অনুশীলনের তথ্য মুছুন",
    stopped: "অনুশীলনের তথ্য মুছে দেওয়া হয়েছে। কিছুই জমা রাখা হয়নি।",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "bn",
    localeName: "বাংলা",
    surface: "open-business-operations",
    scope: "wave9_operations_view_only",
    sourceFile: "frontend/open-business-intake/operations-view.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
