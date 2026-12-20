/* Bengali COPY DRAFT ONLY for the pinned Wave 9 standalone quote comparison.
 * Numeric examples match the pinned pure parser with locale "bn"; the
 * application does not expose Bengali or use this draft at the pinned revision.
 * No native-language, rendered device, voice or market verification.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessBengaliQuotesDraft = draft;
})(globalThis, function createBengaliQuotesDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "একই শর্তে দুটি লিখিত দরের তুলনা",
    lead: "একই জিনিস, একই একক ও পরিমাণ, আর পৌঁছানোর একই এলাকা হলে তবেই মোট দামের তুলনা করুন। কর আর পৌঁছানোর খরচ দামের মধ্যে আছে কি না, আগে দেখুন।",
    demo: "কল্পিত লিখিত দর · শুধু অনুশীলন",
    lang: "ভাষা",
    intro: "কিসের তুলনা করবেন?",
    introHelp: "আগে ঠিক করুন কোন জিনিস, কতটা, আর কোন এলাকায় পৌঁছাতে হবে। দুটো লিখিত দরেই এই শর্তগুলো মিলতে হবে।",
    destination: "যে এলাকায় জিনিস পৌঁছাবে",
    origin: "যে এলাকা থেকে জিনিস পাঠানো হবে",
    market: "কেনার ধরন",
    retail: "খুচরো",
    wholesale: "পাইকারি",
    direct: "সরাসরি প্রস্তুতকারকের কাছ থেকে",
    contextDate: "কোন তারিখ ধরে তুলনা করবেন?",
    observed: "যে তারিখে দর জানানো হয়েছে",
    valid: "দর যে তারিখ পর্যন্ত চলবে",
    spec: "জিনিসের ধরন ও মাপ",
    container250: "ঢাকনাসহ ২৫০ মিলিলিটারের সাদামাটা পাত্র",
    container500: "ঢাকনাসহ ৫০০ মিলিলিটারের সাদামাটা পাত্র",
    label40: "৪০ মিলিমিটারের সাদা কাগজের লেবেল",
    unit: "যে এককে দাম বলা হয়েছে",
    item: "একটা জিনিস",
    pack: "২৫টা জিনিসের প্যাক",
    quantity: "কতগুলো জিনিস বা প্যাক?",
    price: "একটা জিনিস বা প্যাকের দাম (₹)",
    tax: "কর",
    transport: "পৌঁছানোর খরচ",
    included: "দামের মধ্যেই আছে",
    extra: "আলাদা করে যোগ হবে",
    unknown: "এখনও জানা নেই",
    choose: "বেছে নিন",
    gachibowli: "গাচিবৌলি",
    markapur: "মার্কাপুর",
    taxAdd: "পুরো পরিমাণের জন্য মোট কর (₹)",
    transportAdd: "পুরো পরিমাণ পৌঁছানোর মোট খরচ (₹)",
    charges: "খরচ আলাদা হলে পুরো পরিমাণের জন্য কত লাগবে, তা লিখুন; একটা জিনিস বা প্যাকের খরচ নয়। সত্যিই শূন্য হলে তবেই 0 বা ০ লিখুন।",
    venueA: "প্রথম লিখিত দর",
    venueB: "দ্বিতীয় লিখিত দর",
    sample: "কল্পিত লিখিত দর দিয়ে ঘরগুলো ভরুন",
    reset: "লেখা মুছুন",
    compare: "লিখিত দর তুলনা করুন",
    output: "তুলনা",
    empty: "দুটো লিখিত দরের তথ্য ভরে তুলনা করুন। তার আগে কোনো মোট দাম দেখানো হবে না।",
    matched: "একই শর্তে মোট দাম",
    matchedHelp: "এই মোট দামে কর আর পৌঁছানোর খরচ ধরা আছে। কম দাম দেখালেই সেটা কেনার পরামর্শ নয়।",
    blocked: "এখনও তুলনা করা যাচ্ছে না",
    notCurrent: "তথ্য বদলেছে। আবার তুলনা করুন।",
    quantityHint: "১ থেকে ৫০০ পর্যন্ত পূর্ণ সংখ্যা লিখুন। শুধু 0–9 বা শুধু ০–৯ ব্যবহার করুন; দুই ধরনের অঙ্ক মেশাবেন না।",
    moneyHint: "যেমন 12.50 বা ১২.৫০। দশমিকের জন্য বিন্দু (.) দিন। শুধু 0–9 বা শুধু ০–৯ লিখুন; একই সংখ্যায় দুই ধরনের অঙ্ক মেশাবেন না। কমা, ফাঁক, ₹, + বা − দেবেন না।",
    numberQuantity: "১ থেকে ৫০০ পর্যন্ত একটা পূর্ণ সংখ্যা লিখুন। এক ধরনের অঙ্ক ব্যবহার করুন।",
    numberRupees: "সর্বোচ্চ 999999.99 লিখতে পারবেন। বিন্দুর পরে দুটির বেশি অঙ্ক দেবেন না।",
    numberSwitch: "ভাষা বদলেছে। এখানে লেখা সংখ্যাটা ঠিক করে আবার তুলনা করুন।",
    invalidContext: "তুলনার তারিখ দিন আর পরিমাণ ১ থেকে ৫০০-এর মধ্যে লিখুন।",
    unavailable: "হিসাবটা খোলা গেল না। পেজ আর তার সঙ্গে থাকা ফাইলগুলো একই ফোল্ডারে রাখুন।",
    noMatch: "দেওয়া তথ্য আবার দেখুন। সব শর্ত জানা না থাকলে কম দাম কোনটা, তা দেখানো হবে না।",
    verify: "আগে কী জেনে নেবেন?",
    confirm: "এই পরিমাণ জিনিস ওই এলাকায় পৌঁছাতে সব মিলিয়ে কত লাগবে? কর আর পৌঁছানোর খরচ কি দামের মধ্যেই আছে? এই দর কত দিন পর্যন্ত থাকবে?",
    policy: "এগুলো আসল বাজারদর নয়। এখানে কারও নাম বা যোগাযোগের তথ্য নেওয়া হয় না। কিছু পাঠানো বা কেনা হয় না। পেজ রিফ্রেশ করলে লেখা মুছে যাবে।",
    f_destination: "জিনিস পৌঁছানোর এলাকা মিলছে না।",
    f_origin: "কোন এলাকা থেকে জিনিস পাঠানো হবে, বেছে নিন।",
    f_spec: "জিনিসের ধরন বা মাপ মিলছে না।",
    f_unit: "দামের একক মিলছে না। একটা জিনিসের দাম, না একটা প্যাকের দাম, দেখুন।",
    f_quantity: "যে পরিমাণের জন্য দর বলা হয়েছে, তা মিলছে না।",
    f_channel: "কেনার ধরন মিলছে না।",
    f_expired: "তুলনার তারিখের আগেই এই দরের মেয়াদ শেষ হয়েছে।",
    f_date: "দর জানানোর তারিখ আর শেষ তারিখ, দুটোই দেখুন। শেষ তারিখ যেন প্রথম তারিখের আগে না হয়।",
    f_future: "এই দর তুলনার তারিখের পরে জানানো হয়েছে।",
    f_price: "একটা জিনিস বা প্যাকের সঠিক দাম লিখুন।",
    f_tax: "কর দামের মধ্যে আছে কি না, দেখুন। আলাদা হলে পুরো পরিমাণের কর লিখুন।",
    f_transport: "পৌঁছানোর খরচ দামের মধ্যে আছে কি না, দেখুন। আলাদা হলে পুরো পরিমাণের খরচ লিখুন।",
    f_unavailable: "এই দরের তথ্য তুলনা করার শর্ত পূরণ করেনি।",
    qtyLine: "যে পরিমাণের তুলনা করা হয়েছে",
    difference: "মোট দামের তফাত",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | স্থানীয় লিখিত দর তুলনার অনুশীলন",
    brand: "SahayakAI",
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
    surface: "local-quote-preview",
    scope: "wave9_standalone_quote_copy_only",
    sourceFile: "frontend/local-quote-preview/app.js",
    markupFile: "frontend/local-quote-preview/index.html",
    parserFile: "frontend/locale-readiness/local-numbers.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
