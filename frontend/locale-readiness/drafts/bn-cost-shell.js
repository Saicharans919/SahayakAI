/* Bengali COST HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Covers the entry shell and optional example, not the editable cost view,
 * quote matching, numeric input, calculation or optional cash controls.
 * No runtime activation, native review, rendered device or speech evidence.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessBengaliCostShellDraft = draft;
})(globalThis, function createBengaliCostShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ভাষা",
    reset: "থামুন এবং লেখা মুছুন",
    tag: "খরচের হিসাবের অনুশীলন",
    title: "ছোট করে একবার চেষ্টা করতে কত খরচ হবে?",
    notice: "এটা শুধু কল্পিত অনুশীলন। এগুলো আসল দাম, হয়ে যাওয়া খরচ বা বিল নয়।",
    offline: "ইন্টারনেট লাগবে না",
    idea: "কোন ব্যবসার খরচ বুঝে দেখতে চান?",
    ideaHelp: "আপনার ভাবনাটা নিজের ভাষায় লিখুন। যে কোনো কল্পিত ব্যবসা নিয়ে লিখতে পারেন।",
    ideaHint: "যেমন: ছোট অনুষ্ঠানের জন্য ডিসপ্লে বোর্ড ভাড়া দেওয়া",
    start: "আমার ভাবনার খরচের হিসাব করে দেখি",
    example: "কল্পিত খরচের একটা উদাহরণ দিয়ে চেষ্টা করুন",
    workTitle: "এই অনুশীলনের খরচ",
    edit: "ব্যবসার ভাবনা বদলান",
    workHint: "দাম বা কোনো চার্জ জানা না থাকলে ঘর খালি রাখুন। খালি মানে শূন্য নয়। ঠিক সেই জিনিস বা কাজ, তার ধরন ও মাপ, একক, পরিমাণ আর পৌঁছানোর এলাকা মিলতে হবে। মেয়াদের মধ্যে থাকা কল্পিত লিখিত দর নিজে বেছে নিলেই তা হিসাবে ধরা হবে। কর বা পৌঁছানোর খরচ জানা না থাকলে পুরো হিসাব হবে না। পুরো খরচের হিসাব হওয়ার পর চাইলে শুধু ব্যবসার জন্য রাখা কল্পিত টাকার সঙ্গে তুলনা করুন। বাড়ির খরচের টাকা নয়।",
    privacy: "শুধু কল্পিত তথ্য ব্যবহার করুন। কারও নাম, ফোন নম্বর, পুরো ঠিকানা বা অ্যাকাউন্টের তথ্য লিখবেন না।",
    limits: "কিছুই জমা রাখা বা পাঠানো হয় না। টাকাও দেওয়া হয় না। পেজ বন্ধ করলে বা রিফ্রেশ করলে অনুশীলনের তথ্য মুছে যাবে।",
    needed: "একটা কল্পিত ব্যবসার ভাবনা লিখুন। চাইলে উদাহরণ দিয়েও চেষ্টা করতে পারেন।",
    private: "ওই লেখাটা মুছে দেওয়া হয়েছে। নাম, যোগাযোগের তথ্য বা অ্যাকাউন্টের তথ্য বাদ দিয়ে আবার লিখুন।",
    invalid: "সহজ ভাষায় ছোট একটা বাক্য লিখুন।",
    notLoaded: "অনুশীলনের ফাইলগুলো যে যে ফোল্ডারে ছিল, সেখানেই রাখুন। তারপর পেজটা আবার খুলুন।",
    cleared: "অনুশীলনের তথ্য মুছে দেওয়া হয়েছে। কিছুই জমা রাখা হয়নি।",
    edited: "আগের অনুশীলনের খরচের তথ্য মুছে দেওয়া হয়েছে।",
    exampleIdea: "ছোট অনুষ্ঠানের জন্য ডিসপ্লে বোর্ড ভাড়া দেওয়া",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | খরচের হিসাবের অনুশীলন",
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
    surface: "business-cost-shell",
    scope: "wave9_business_cost_host_only",
    separateDraftScope: "business-cost-view",
    sourceFile: "frontend/business-cost-practice/app.js",
    markupFile: "frontend/business-cost-practice/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
