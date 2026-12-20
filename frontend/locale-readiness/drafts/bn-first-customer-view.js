/* Bengali COPY DRAFT ONLY for the pinned reusable first-customer view.
 * The host forms, markup, locale selection and input handling are separate.
 * No runtime activation, actual customer action, native review or voice claim.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessBengaliFirstCustomerViewDraft = draft;
})(globalThis, function createBengaliFirstCustomerView() {
  "use strict";

  const copy = Object.freeze({
    title: "প্রথম ক্রেতার সঙ্গে কথা বলার অনুশীলন",
    notice: "এটা শুধু কল্পিত অনুশীলন। সত্যি কোনো বিক্রি হয়নি। এটা চাহিদার প্রমাণ নয়।",
    start: "গতবার ক্রেতারা কী করেছিলেন, ভাবুন। ছোট করে যা দেবেন, সেটা এক রাখুন। শুধু একটা বিষয় বদলান।",
    handover: "ক্রেতার হাতে দেওয়ার জায়গা",
    time: "সময়",
    quantity: "পরিমাণ",
    channel: "ক্রেতা কীভাবে সেটা পাবেন?",
    price: "শুধু নমুনার দাম",
    comparison: "এই উদাহরণে কোন বিকল্পটা মানাতে পারে?",
    a: "বিকল্প A",
    b: "বিকল্প B",
    usual: "ক্রেতার চেনা পদ্ধতিটাই রাখুন",
    neither: "কোনোটাই মানাচ্ছে না",
    unsure: "এখনও নিশ্চিত নই",
    example: "কল্পিত উদাহরণ দিয়ে চেষ্টা করুন",
    sample: "উদাহরণ: জিনিস একটা, নেওয়ার জায়গা একই, সময় দুটি। কল্পিত ক্রেতা সন্ধ্যা ৬টার পরেই আসতে পারেন।",
    exception: "কী সমস্যা হতে পারে?",
    missed_handover: "ক্রেতা সময়মতো নিতে আসেননি",
    unavailable_item: "জিনিসটা পাওয়া যাচ্ছে না",
    out_of_scope: "ক্রেতা অন্য একটা কাজ চেয়েছেন",
    cannot_finish: "সময়মতো শেষ করতে পারব না",
    refusal: "ক্রেতা না বলেছেন",
    other: "অন্য সমস্যা",
    fallback: "খরচ না করে কী করতে পারেন?",
    stop_unavailable: "অনুশীলনটা থামান",
    recheck_on_paper: "কাগজে পরিকল্পনাটা আরেকবার দেখুন",
    time_dry_run: "কল্পিত অনুশীলনে কত সময় লাগে, দেখুন",
    roleplay: "কী বলবেন, নিজে একবার বলে দেখুন",
    sketch: "কাজের ধাপগুলো এঁকে দেখুন",
    compareAgain: "আবার তুলনা করুন",
    stop: "থামুন এবং লেখা মুছুন",
    stopped: "অনুশীলনের তথ্য মুছে দেওয়া হয়েছে। কিছুই জমা রাখা হয়নি।",
    practise: "এই কল্পিত উদাহরণে বিকল্পটা মেলে। বাস্তবে কিছু না করে, একবার অনুশীলন করুন।",
    revise: "একটা বিষয় বদলে আবার তুলনা করুন।",
    pause: "এখানেই থামতে পারেন। কিছু কেনা বা ব্যবস্থা করার দরকার নেই।",
    unknown: "মেলে কি না, বলার মতো তথ্য এখনও নেই।",
    missing: "যে একটা তথ্য নেই, সেটা জেনে নিন। অথবা কল্পিত উদাহরণ দিয়ে চেষ্টা করুন।",
    noDetail: "কারও ব্যক্তিগত তথ্য লিখবেন না। নাম ছাড়া কল্পিত উদাহরণ ব্যবহার করুন।",
    noAction: "এখানে শুধু অনুশীলন করা যায়। কিছু পাঠানো, বুক করা, কেনা বা টাকা দেওয়া হয় না।",
    lead: "আগে",
    later: "পরে",
    smaller: "কম পরিমাণ",
    larger: "বেশি পরিমাণ",
    pointOne: "উদাহরণের প্রথম জায়গা",
    pointTwo: "উদাহরণের দ্বিতীয় জায়গা",
    pickup: "ক্রেতা নিজে এসে নিয়ে যাবেন",
    counter: "কাউন্টার থেকে নেবেন",
    delivery: "পৌঁছে দেওয়ার কল্পিত অনুশীলন",
    buyer: "কার এটার দরকার হতে পারে?",
    buyerNeed: "গতবার তাঁদের কী দরকার হয়েছিল?",
    sellingLocality: "কোন এলাকায় ক্রেতার হাতে দেবেন বা কাজটা করবেন?",
    usualWay: "তাঁরা সাধারণত কী করেন?",
    offerUnit: "তুলনা করার জন্য ছোট করে একবারে কী দেবেন?",
    capacity: "কতটা সময় আর কী কী সরঞ্জাম ব্যবহার করতে পারবেন?",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "bn",
    localeName: "বাংলা",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    sourceFile: "frontend/first-customer-practice/view.js",
    surface: "first-customer-widget",
    scope: "wave9_first_customer_reusable_view_only",
    separateDraftScope: "first-customer-shell",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
