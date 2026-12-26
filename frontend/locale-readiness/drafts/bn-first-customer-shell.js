/* Bengali COPY DRAFT ONLY for the pinned Wave 9 first-customer host.
 * Separate from the reusable decision/result view and its no-response copy.
 * No native review, rendered UI, voice readiness or runtime activation.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.FirstCustomerShellBengaliDraft = draft;
})(globalThis, function createBengaliFirstCustomerShell() {
  "use strict";

  const copy = Object.freeze({
    language: "ভাষা",
    stop: "থামুন এবং লেখা মুছুন",
    kicker: "ছোট ব্যবসার অনুশীলন",
    heading: "প্রথম ক্রেতার কাছে কীভাবে পৌঁছাতে পারেন?",
    simulation: "এটা কল্পিত অনুশীলন। সত্যি কোনো বিক্রি হয়নি। এটা চাহিদার প্রমাণ নয়।",
    progress: "ধাপগুলো",
    stepIdea: "ভাবনা",
    stepContext: "ক্রেতা ও এলাকা",
    stepCompare: "দুটি বিকল্প",
    stepResponse: "অনুশীলনের ফল",
    local: "ইন্টারনেট ছাড়া",
    ideaLabel: "প্রথম ক্রেতার সঙ্গে কী করে দেখতে চান?",
    ideaHelp: "যে কোনো ব্যবসার ভাবনা বা নিজের প্রশ্ন লিখুন। একটা বাক্যই যথেষ্ট।",
    ideaHint: "যেমন: সাইকেলের একটা পাংচার সারানোর কাজ কখন নিতে পারি?",
    start: "আমার ভাবনা দিয়ে শুরু করি",
    sample: "কল্পিত উদাহরণ দিয়ে চেষ্টা করুন",
    contextTitle: "কারা কিনতে পারেন?",
    contextHelp: "শুধু কল্পিত তথ্য লিখুন। যা জানা নেই, তা খালি রাখতে পারেন।",
    sellingLocality: "কোন এলাকায় বিক্রি করার কথা ভাবছেন?",
    buyer: "কারা কিনতে পারেন?",
    buyerNeed: "গতবার তাঁদের কী দরকার হয়েছিল?",
    usualWay: "তাঁরা সাধারণত কী করেন?",
    back: "ফিরে যান",
    continueKnown: "যতটুকু জানা আছে, তা নিয়েই এগিয়ে যান",
    variantsTitle: "দুটি বিকল্পের মধ্যে শুধু একটা বিষয় বদলান",
    variantsHelp: "ছোট করে যা দেবেন, দুটো বিকল্পেই তা এক রাখুন। শুধু একটা বিষয় বদলান। তুলনায় ক্রেতার চেনা পদ্ধতিটাও রাখুন। যা জানা নেই, তা খালি রাখা যায়।",
    offerUnit: "ছোট করে একবারে কী দেবেন?",
    channel: "ক্রেতা কীভাবে সেটা পাবেন?",
    capacity: "কতটা সময় আর কী কী সরঞ্জাম ব্যবহার করতে পারবেন?",
    variable: "কোন একটা বিষয় বদলাবেন?",
    unknown: "এখনও নিশ্চিত নই",
    time: "সময়",
    handover: "ক্রেতার হাতে দেওয়ার জায়গা",
    quantity: "পরিমাণ",
    how: "ক্রেতার হাতে দেওয়ার পদ্ধতি",
    optionA: "বিকল্প A",
    optionB: "বিকল্প B",
    fitTitle: "কল্পিত বিকল্পগুলো মানাবে কি না, দেখুন (চাইলে)",
    fitHelp: "কোনো বিকল্প মানাবেই বলে ধরে নেবেন না। জানা না থাকলে অনিশ্চিত হিসেবেই রাখুন।",
    aBuyer: "A: ক্রেতার প্রয়োজনের সঙ্গে মেলে?",
    aCapacity: "A: আপনার সময় আর সরঞ্জাম দিয়ে করা যাবে?",
    bBuyer: "B: ক্রেতার প্রয়োজনের সঙ্গে মেলে?",
    bCapacity: "B: আপনার সময় আর সরঞ্জাম দিয়ে করা যাবে?",
    fits: "মেলে",
    mismatch: "মেলে না",
    repairable: "না মিললে খরচ না করে একটা শর্ত বদলাতে পারি।",
    sampleLoaded: "এগুলো কল্পিত উদাহরণের তথ্য। চাইলে বদলাতে পারেন।",
    compare: "দুটি বিকল্প তুলনা করুন",
    outcomeTitle: "এই অনুশীলনে কোন বিকল্পটা মানাতে পারে?",
    only: "শুধু কল্পিত অনুশীলন",
    usualChoice: "ক্রেতারা সাধারণত যা করেন",
    sharedOffer: "দুটোতেই একই জিনিস বা কাজ:",
    changedOne: "শুধু এই বিষয়টা বদলেছে:",
    mockNeed: "ক্রেতার কল্পিত প্রয়োজন:",
    mockCapacity: "অনুশীলনে আপনার সীমা:",
    nextStep: "খরচ না করে পরের একটা ধাপ",
    edit: "অনুশীলনের তথ্য বদলান",
    privacy: "কারও নাম, ফোন নম্বর, পুরো ঠিকানা বা আসল অর্ডার লিখবেন না। এখানে যা লিখবেন, তা জমা রাখা বা কোথাও পাঠানো হয় না।",
    scope: "এই পেজ থেকে কিছু কেনা, টাকা দেওয়া, আবেদন করা বা কোনো আসল ক্রেতার সঙ্গে যোগাযোগ করা যায় না।",
    cleared: "অনুশীলনের তথ্য মুছে দেওয়া হয়েছে। কিছুই জমা রাখা হয়নি।",
    notReady: "অনুশীলনের সব ফাইল একই ফোল্ডারে রেখে পেজটা আবার খুলুন।",
    writeIdea: "একটা ভাবনা বা প্রশ্ন লিখুন। চাইলে উদাহরণ দিয়ে চেষ্টা করুন।",
    timeHint: "0–9 অঙ্কে শুধু একটা সময়, যেমন 17:00",
    quantityHint: "0–9 অঙ্কে একটা পূর্ণ সংখ্যা, যেমন 3",
    oneTerm: "যে একটা বিষয় বদলাবেন, শুধু সেটাই লিখুন।",
    badTime: "প্রতি বিকল্পে 0–9 অঙ্কে ২৪ ঘণ্টার ঘড়ির একটা সময় লিখুন, যেমন 17:00।",
    badQuantity: "প্রতি বিকল্পে 1 থেকে 999-এর মধ্যে 0–9 অঙ্কে একটা পূর্ণ সংখ্যা লিখুন।",
    omitted: "কিছু তথ্য নিরাপদে ব্যবহার করা যায়নি, তাই মুছে দেওয়া হয়েছে। ব্যক্তিগত তথ্য ছাড়া কল্পিত উদাহরণ দিয়ে আবার চেষ্টা করুন।",
    missingAxis: "বদলানোর জন্য শুধু একটা বিষয় বেছে নিন।",
    missingOptions: "বিকল্প A আর B-তে দুই রকম মান লিখুন।",
    missingUsual: "ক্রেতারা সাধারণত কী করেন, সেটা লিখুন। সেটা A আর B দুটো থেকেই আলাদা হতে হবে।",
    unknownStep: "যে একটা তথ্য জানা নেই, তা লিখে রাখুন। উত্তর না পাওয়া বা কিছু না জানা মানে ক্রেতার আগ্রহ আছে, তা নয়।",
    pauseStep: "এখানেই থামুন। কিছু বুক করবেন না, কিনবেনও না।",
    reviseStep: "একটা বদল কাগজে লিখে আবার তুলনা করুন।",
    practiseStep: "হাতে যা আছে তা দিয়েই, জিনিস বা কাজটা কীভাবে ক্রেতার হাতে দেবেন, একবার মনে মনে করে দেখুন।",
    recheck: "আপনার হাতে থাকা কাগজে ধাপগুলো একবার মিলিয়ে দেখুন।",
    dry: "কোথাও না গিয়ে, বাড়িতে জিনিস দেওয়ার কল্পিত অনুশীলনে কত সময় লাগে, দেখুন।",
    role: "কারও সঙ্গে যোগাযোগ না করে, কী বলবেন তা একটা বাক্যে নিজে বলে দেখুন।",
    draw: "আপনার হাতে থাকা কাগজে নেওয়া থেকে হাতে দেওয়া পর্যন্ত ধাপগুলো এঁকে ফেলুন।",
  });

  const sample = Object.freeze({
    idea: "সাইকেলের একটা পাংচার সারানো",
    sellingLocality: "কল্পিত একটা বাজার এলাকা",
    buyer: "সন্ধ্যায় কাজ থেকে ফেরা লোকজন",
    buyerNeed: "সন্ধ্যা ৬টার পরেই তাঁরা আসতে পারেন",
    usualWay: "তাঁরা চেনা মেরামতের দোকানে যান",
    offerUnit: "সাইকেলের একটা পাংচার সারানো",
    channel: "একই কল্পিত জায়গায় সাইকেল নেওয়া ও ফেরত দেওয়া",
    capacity: "কল্পিত দুই সময়ের যেকোনো একটায় একটা কাজ করতে পারি",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | অনুশীলনের ফল",
    noScript: "এই অনুশীলন চালাতে JavaScript চালু থাকতে হবে।",
  });
  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "bn",
    localeName: "বাংলা",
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
