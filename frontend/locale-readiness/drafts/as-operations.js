/* Assamese OPERATING REHEARSAL VIEW COPY DRAFT ONLY, pinned to Wave 9.
 * Separate from intake and first-order close. Native review should check
 * the handover and payment wording, particularly for services.
 * No runtime activation, rendered device checks or speech evidence.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessAssameseOperationsDraft = draft;
})(globalThis, function createAssameseOperationsDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "কামটো কেনেকৈ চলিব, অনুশীলন কৰি চাওক",
    intro: "এয়া কেৱল অনুশীলন। ইয়াত অৰ্ডাৰ দিয়া নহয়, বস্তু পঠিওৱাৰ ব্যৱস্থা কৰা নহয়, টকা দিয়াৰ হিচাপো লিখি ৰখা নহয়।",
    privacy: "কেৱল কাল্পনিক ঠাই আৰু ক্ৰেতাৰ ধৰণ ব্যৱহাৰ কৰক। কাৰো নাম, ফোন নম্বৰ, ঠিকনা বা একাউণ্টৰ তথ্য নিলিখিব।",
    begin: "খালী অনুশীলন এটা আৰম্ভ কৰক",
    confirmed: "আপুনি যি লিখিছে (পৰীক্ষা কৰা হোৱা নাই)",
    contextNote: "এইবোৰ আপুনি দিয়া তথ্য। আন কোনো উৎসৰ পৰা পৰীক্ষা কৰা হোৱা নাই।",
    unknown: "এতিয়াও জনা নাই",
    unknowns: "যিবোৰ কথা এতিয়াও জনা নাই",
    noOtherUnknowns: "অনুশীলনৰ বাবে যিখিনি লাগে, আপুনি দিছে। বাস্তৱ অৱস্থা এতিয়াও পৰীক্ষা কৰিব লাগিব।",
    nextUnknown: "আগতে কেৱল এই কথাটো জানি লওক:",
    idea: "আপোনাৰ ব্যৱসায়ৰ ভাবনা",
    buyer: "কিনিব পৰা মানুহৰ দল",
    sellingLocality: "বেচা বা ক্ৰেতাৰ হাতত দিয়াৰ ঠাই",
    operatingLocality: "কাম কৰা ঠাই",
    question: "আপোনাৰ প্ৰশ্ন",
    editContext: "অনুশীলনৰ তথ্য সলনি কৰক",
    saveContext: "সলনি কৰা কথাবোৰ ব্যৱহাৰ কৰক",
    steps: "অনুশীলনৰ ধাপবোৰ",
    nextReview: "আগতে এই ধাপটো আকৌ চাওক:",
    goReview: "সেই ধাপটোলৈ যাওক",
    stepsHint: "এইবোৰ চেষ্টা কৰি চাবলৈ দিয়া ধাপ, হৈ যোৱা কাম নহয়। নিজৰ কামৰ লগত মিলাই সলনি কৰক।",
    proposal: "আৰম্ভণিৰ প্ৰস্তাৱিত ধাপ",
    authored: "আপুনি লিখা ধাপ",
    request: "ক্ৰেতাক ঠিক কি লাগে, জানি লওক",
    requestHint: "এজন ক্ৰেতাক কি লাগে, কিমান লাগে আৰু কেতিয়ালৈ লাগে, কেনেকৈ সুধিব তাৰ অনুশীলন কৰক।",
    prepare: "কামটো কেনেকৈ কৰিব বা তাৰ বাবে সাজু হ’ব, লিখক",
    prepareHint: "কাম কৰা ঠাইত সৰুকৈ এবাৰ চেষ্টা কৰিবলৈ কিমান সময় আৰু কি কি সামগ্ৰী লাগিব, লিখক। এই অনুশীলনৰ বাবে একো নিকিনিব।",
    finish: "কামটো শেষ হ’ল বুলি কেনেকৈ বুজিব?",
    finishHint: "কোন অৱস্থাত বস্তু হাতত দিয়া বা কাম শেষ বুলি ধৰিব, আগতেই অনুশীলন কৰক। অনুমান কৰি কোনোটোৱেই সম্পূৰ্ণ বুলি নধৰিব।",
    needs_context: "আৰু কিছু তথ্য লাগিব",
    needs_review: "সলনি কৰাৰ পাছত এই ধাপটো আকৌ চাওক",
    proposed: "অনুশীলনৰ বাবে সাজু; বাস্তৱত কৰা হোৱা নাই",
    reviewed: "আপুনি ধাপটো আকৌ চাইছে",
    didReview: "ধাপটো চালোঁ",
    depends: "এই ধাপটোৰ বাবে যিবোৰ তথ্য লাগে",
    editStage: "এই ধাপটো সলনি কৰক",
    stageLabel: "ধাপটোৰ নাম",
    stageNote: "কি কৰি চাব (ইচ্ছা কৰিলে লিখক)",
    saveStage: "সলনি কৰা ধাপটো ব্যৱহাৰ কৰক",
    restore: "আৰম্ভণিৰ প্ৰস্তাৱিত ধাপটোলৈ উভতি যাওক",
    exceptionTitle: "ভবা মতে নহ’লে কি কৰিব?",
    exceptionType: "অনুশীলনৰ বাবে এটা সমস্যা বাছি লওক",
    exceptionNote: "কাল্পনিক ঘটনাৰ কথা (ইচ্ছা কৰিলে লিখক)",
    choose: "এটা বাছি লওক",
    order: "ক্ৰেতাক কি লাগে, স্পষ্ট নহয়",
    delivery: "ক্ৰেতাৰ হাতত দিয়া হ’ল নে নাই, নিশ্চিত নহয়",
    payment: "টকা পালে নে নাই, এতিয়াও জনা নাই",
    ask_which_request_detail_is_missing: "নজনা কথা এটা সোধক: কি লাগে, কিমান লাগে, নে কেতিয়ালৈ লাগে। ইয়াক অৰ্ডাৰ বুলি নধৰিব।",
    do_not_mark_handover_complete_when_unclear: "ক্ৰেতাৰ হাতত দিয়া হ’ল বুলি নধৰিব। অনুশীলনত সোধক, কোনে ল’ব, ক’ত আৰু কেতিয়া।",
    do_not_mark_payment_received_when_unconfirmed: "টকা পোৱা হ’ল বুলি নধৰিব। অনুশীলনত ‘এতিয়াও নিশ্চিত নহয়’ বুলি ৰাখক। ইয়াত টকা লোৱা, পঠিওৱা বা তাৰ হিচাপ লিখি ৰখা নহয়।",
    play: "এই সমস্যাটোৰ অনুশীলন চাওক",
    rehearse_only: "কেৱল অনুশীলন",
    evidence: "বাস্তৱতে যিবোৰ কথা পৰীক্ষা কৰিব লাগিব",
    actual_buyer_requirements_unverified: "ক্ৰেতাক সঁচাকৈ কি লাগে, পৰীক্ষা কৰা হোৱা নাই।",
    actual_service_or_handover_conditions_unverified: "কাম কৰা ঠাই আৰু ক্ৰেতাৰ হাতত দিয়াৰ ঠাইৰ বাস্তৱ অৱস্থা পৰীক্ষা কৰা হোৱা নাই।",
    capacity_and_safety_not_verified: "সময়, কামটো কৰিব পৰা সামৰ্থ্য আৰু সুৰক্ষাৰ কথা এতিয়াও পৰীক্ষা কৰিব লাগিব।",
    personal_detail_not_used: "ব্যক্তিগত তথ্য ব্যৱহাৰ কৰা হোৱা নাই। কাল্পনিক ঠাই বা ক্ৰেতাৰ ধৰণ লিখি আকৌ চেষ্টা কৰক।",
    invalid_short_text_or_stage: "চমুকৈ লিখক আৰু ধাপটোৰ নাম এটা দিয়ক।",
    invalid: "এই তথ্যৰে অনুশীলন কৰিব পৰা নগ’ল।",
    unavailable: "অনুশীলন চলোৱা ফাইলটো খুলিব পৰা নগ’ল।",
    stop: "বন্ধ কৰক আৰু এই অনুশীলনৰ তথ্য মচক",
    stopped: "অনুশীলনৰ তথ্য মচি দিয়া হৈছে। একো জমা কৰি ৰখা হোৱা নাই।",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "as",
    localeName: "অসমীয়া",
    surface: "open-business-operations",
    scope: "wave9_operations_view_only",
    sourceFile: "frontend/open-business-intake/operations-view.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
