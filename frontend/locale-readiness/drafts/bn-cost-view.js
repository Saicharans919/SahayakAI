/* Bengali COST WORKSHEET COPY DRAFT ONLY, pinned to Wave 9.
 * The host shell is separate. Bengali numeric examples match LocalNumbers
 * when explicitly configured for "bn"; this draft enables no active locale.
 * No native review, actual device/layout, speech or financial validation.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.BusinessCostViewBengaliDraft = draft;
})(globalThis, function createBengaliCostViewDraft() {
  "use strict";

  const copy = Object.freeze({
    businessIdea: "ছোট করে চেষ্টা বা ব্যবসার ভাবনা (কল্পিত)",
    title: "ছোট করে একবার চেষ্টা করার খরচের হিসাব",
    fictional: "শুধু কল্পিত অনুশীলন",
    spend: "এটা শুধু খরচের একটা আনুমানিক হিসাব। সত্যি খরচ হয়েছে বা ক্রেতার চাহিদা আছে, তার প্রমাণ নয়।",
    noAction: "এখানে কিছু কেনা, পাঠানো বা টাকা দেওয়া হয় না। আসল লিখিত দর, কারও নাম, যোগাযোগের তথ্য বা অ্যাকাউন্টের তথ্য লিখবেন না।",
    start: "খালি হিসাব দিয়ে শুরু করুন",
    clear: "থামুন এবং হিসাব মুছুন",
    cleared: "অনুশীলনে লেখা তথ্য মুছে দেওয়া হয়েছে।",
    invalid: "কিছু তথ্য ব্যবহার করা গেল না। ছোট করে কল্পিত তথ্য লিখুন।",
    engine: "খরচের হিসাব করার ফাইলটা খোলা গেল না।",
    scope: "কোন কাজের খরচ, আর কোন এলাকায় পৌঁছানোর হিসাব?",
    asOf: "যে তারিখ ধরে লিখিত দর দেখবেন",
    area: "যে এলাকায় জিনিসপত্র পৌঁছাবে",
    areaA: "কল্পিত বাজার এলাকা",
    areaB: "কল্পিত ওয়ার্কশপ এলাকা",
    areaOther: "অন্য একটা কল্পিত এলাকা",
    choose: "এখনও জানা নেই",
    applyArea: "এলাকা আর তারিখ ধরে এগোন",
    needArea: "আগে পৌঁছানোর এলাকা আর তারিখ বেছে নিন।",
    lines: "অনুশীলনের খরচের তালিকা",
    linesHint: "শুরুতে একবারের খরচ আর বারবারের খরচ আলাদা রাখুন। একবারে একটা খরচ যোগ করুন।",
    add: "একটা খরচ যোগ করুন",
    edit: "এই খরচটা বদলান",
    remove: "এই খরচটা বাদ দিন",
    apply: "খরচের সারিতে বদলগুলো বসান",
    item: "জিনিস বা কাজ (কল্পিত নাম)",
    spec: "ঠিক কোন ধরন বা কত বড় প্যাক",
    phase: "খরচের ধরন",
    startup: "শুরুতে একবারের খরচ",
    recurring: "প্রতিবার চেষ্টা করতে যে খরচ হয়",
    unit: "যে এককে দাম বলা হয়েছে",
    itemUnit: "একটা জিনিস বা একটা কাজ",
    pack: "একটা প্যাক (তার মধ্যে কতটা আছে, লিখুন)",
    kg: "কিলো",
    quantity: "কত একক?",
    channel: "কেনার ধরন (কল্পিত)",
    retail: "খুচরো",
    wholesale: "পাইকারি",
    direct: "সরাসরি প্রস্তুতকারকের কাছ থেকে",
    quote: "কল্পিত লিখিত দর",
    quoteHint: "হিসাবে ধরতে হলে একটা কল্পিত লিখিত দর নিজে বেছে নিন। বেছে না নিলে তা মোট খরচে যোগ হবে না।",
    makeQuote: "কল্পিত লিখিত দরটা মিলিয়ে দেখুন",
    chooseQuote: "এই লিখিত দর বেছে নিন",
    deselect: "এই দর বেছে নেওয়া বাতিল করুন",
    removeQuote: "এই কল্পিত লিখিত দরটা বাদ দিন",
    selected: "অনুশীলনের জন্য আপনার বেছে নেওয়া লিখিত দর",
    notSelected: "এখনও বেছে নেওয়া হয়নি",
    origin: "যে এলাকা থেকে জিনিস পাঠানো হবে",
    destination: "যে এলাকায় জিনিস পৌঁছাবে",
    observed: "যে তারিখে দর জানানো হয়েছে",
    valid: "দর যে তারিখ পর্যন্ত চলবে",
    basePrice: "এক এককের দাম (₹)",
    tax: "কর",
    transport: "পৌঁছানোর খরচ",
    included: "দামের মধ্যেই আছে",
    extra: "আলাদা করে যোগ হবে",
    taxExtra: "পুরো পরিমাণের জন্য আলাদা কর (₹)",
    transportExtra: "পুরো পরিমাণ পৌঁছানোর আলাদা খরচ (₹)",
    landed: "নির্দিষ্ট এলাকায় পৌঁছানো পর্যন্ত সব চার্জসহ মোট",
    assume: "শুধু ধরে নেওয়া একটা দাম",
    assumptionPrice: "এক এককের জন্য আপনার ধরে নেওয়া কল্পিত দাম (₹)",
    assumptionHint: "ধরে নেওয়া দাম লিখিত দর নয়। যে খরচের লিখিত দর জানা নেই, তার জায়গায় এই দাম ধরা হবে না।",
    needed: "লিখিত দর থেকে পুরো খরচ এখনও জানা যায়নি",
    missing: "এখনও লিখিত দর দরকার",
    expired: "এই তারিখ ধরে দেখলে দরের মেয়াদ শেষ",
    mismatch: "ঠিক জিনিস বা কাজ, ধরন, একক, পরিমাণ, কেনার ধরন আর পৌঁছানোর এলাকা মিলিয়ে দেখুন; এই লিখিত দর ওই খরচের সঙ্গে মেলেনি।",
    charges: "কর বা পৌঁছানোর খরচ এখনও জানা নেই। আলাদা চার্জ জানা না থাকলে খালি রাখুন। সত্যিই শূন্য হলে তবেই 0 বা ০ লিখুন।",
    totals: "কল্পিত খরচের মোট হিসাব",
    known: "বেছে নেওয়া লিখিত দর থেকে যতটুকু খরচ জানা গেছে",
    firstCycle: "শুরুর একবারের খরচ + প্রথমবার চেষ্টা করার খরচ",
    firstCycleHelp: "এটা একবার অনুশীলনের হিসাব। আসল বিল বা হয়ে যাওয়া খরচের রেকর্ড নয়।",
    funds: "শুধু ব্যবসার জন্য রাখা টাকার সঙ্গে তুলনা (চাইলে)",
    fundsHint: "বাড়ির খরচের টাকা ধরবেন না। শুধু ব্যবসার জন্য আলাদা রাখা কল্পিত টাকা ব্যবহার করুন। এটা ঋণ নেওয়ার পরামর্শ নয়।",
    openFunds: "চাইলে ব্যবসার জন্য রাখা টাকার সঙ্গে তুলনা করুন",
    fundsUnknown: "এখনও জানা নেই / আপাতত বাদ দিন",
    fundsZero: "₹0 (ব্যবসার জন্য কল্পিত টাকা নেই)",
    fundsPositive: "একটা কল্পিত টাকার অঙ্ক লিখুন",
    cashAmount: "শুধু ব্যবসার জন্য রাখা কল্পিত টাকা (₹)",
    compare: "অনুশীলনের এই মোট খরচের সঙ্গে তুলনা করুন",
    noGap: "ব্যবসার জন্য কত টাকা রাখা আছে, জানা না থাকলে তফাত হিসাব করা হবে না।",
    gap: "এই অনুশীলনে আরও যত টাকা লাগবে",
    numberQuantityHint: "১ থেকে ৫০০ পর্যন্ত পূর্ণ সংখ্যা লিখুন। শুধু 0–9 বা শুধু ০–৯ ব্যবহার করুন; দুই ধরনের অঙ্ক মেশাবেন না।",
    numberRupeesHint: "যেমন 12.50 বা ১২.৫০। দশমিকের জন্য বিন্দু (.) দিন। শুধু 0–9 বা শুধু ০–৯ লিখুন; একই সংখ্যায় দুই ধরনের অঙ্ক মেশাবেন না। কমা, ফাঁক, ₹, + বা − দেবেন না।",
    numberQuantity: "১ থেকে ৫০০ পর্যন্ত একটা পূর্ণ সংখ্যা লিখুন। এক ধরনের অঙ্ক ব্যবহার করুন।",
    numberRupees: "সর্বোচ্চ 999999.99 লিখতে পারবেন। বিন্দুর পরে দুটির বেশি অঙ্ক নয়। কমা, টাকার চিহ্ন, যোগ বা বিয়োগের চিহ্ন দেবেন না।",
    numberSwitch: "ভাষা বদলেছে। আপনার লেখা সংখ্যাটা বদলানো হয়নি। হিসাবে ধরার আগে সংখ্যাটা ঠিক করুন।",
    numberPositive: "টাকার অঙ্ক শূন্য হলে ₹0 বেছে নিন। তা না হলে শূন্যের চেয়ে বেশি অঙ্ক লিখুন।",
    stale: "বদলগুলো এখনও হিসাবে বসানো হয়নি। হিসাব ব্যবহারের আগে সেগুলো বসান।",
  });

  const fictionalSample = Object.freeze([
    "কল্পিত নমুনা বাক্স",
    "ছোট করে একটা কল্পিত চেষ্টা",
    "কল্পিত কাগজের মোড়ক",
    "ঢাকনাসহ সাদামাটা বাক্স",
    "সাধারণ কাগজের একটা মোড়ক",
  ]);

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "bn",
    localeName: "বাংলা",
    surface: "business-cost-view",
    scope: "wave9_business_cost_view_only",
    separateDraftScope: "business-cost-shell",
    sourceFile: "frontend/business-cost-practice/cost-view.js",
    parserFile: "frontend/locale-readiness/local-numbers.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, fictionalSample, lookup,
  });
});
