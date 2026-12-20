"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const appFile = "frontend/open-business-intake/app.js";
const markupFile = "frontend/open-business-intake/index.html";
if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(objects, "info", "alternates"))) {
  throw new Error("Expected the local project Git store without alternates");
}
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
Object.assign(env, {
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "wave9-copy-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
});
function pinned(file) {
  assert.ok([appFile, markupFile].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}

const app = pinned(appFile);
const html = pinned(markupFile);
const pinnedCopy = readCopy(app);
const examplesBlock = app.match(/^[ \t]*const examples = \[\r?\n([\s\S]*?)\r?\n  \];/mu);
assert.ok(examplesBlock, "review the pinned examples before extending the translation");
// Parse the five literal triples, never evaluate pinned JavaScript.
const entries = examplesBlock[1].split(/\r?\n/u).map((line, i) => "example" + i + ": " + line.trim());
const pinnedExamples = Object.values(readCopy("const copy = {\n" + entries.join("\n") + "\n};"));
const file = path.join(__dirname, "bn.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const bn = cjs.exports;
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  const letters = text.replace(/\P{L}/gu, "");
  assert.match(letters, /^\p{Script_Extensions=Bengali}+$/u, label);
  assert.doesNotMatch(text, junk, label);
}
const sort = (keys) => [...keys].sort();

test("exactly the 88 pinned Wave 9 intake host keys have Bengali review text, with no fallback", () => {
  assert.equal(bn.sourceRevision, revision);
  assert.equal(bn.sourceFile, appFile);
  assert.equal(bn.markupFile, markupFile);
  assert.equal(bn.locale, "bn");
  assert.equal(bn.localeName, "বাংলা");
  assert.equal(bn.surface, "open-business-intake");
  assert.equal(bn.scope, "wave9_intake_host_only");
  assert.equal(bn.status, "unreviewed_copy_draft");
  const pinnedKeys = sort(Object.keys(pinnedCopy));
  assert.equal(pinnedKeys.length, 88);
  assert.deepEqual(sort(Object.keys(bn.copy)), pinnedKeys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), pinnedKeys);
  for (const [key, originals] of Object.entries(pinnedCopy)) {
    const value = bn.copy[key];
    verifyString(value, key);
    assert.ok(!Object.values(originals).includes(value), "source fallback at " + key);
    assert.deepEqual(bn.lookup(key), { status: "draft_text", text: value });
  }
});

test("31 bound HTML labels, three dynamic placeholders, five optional chips and static strings are covered", () => {
  const bindings = [...html.matchAll(/\bdata-copy="([A-Za-z][A-Za-z0-9_]*)"/gu)].map((m) => m[1]);
  const placeholders = [...app.matchAll(/\.placeholder\s*=\s*T\('([^']+)'\)/gu)].map((m) => m[1]);
  assert.equal(bindings.length, 31);
  assert.equal(new Set(bindings).size, 31);
  assert.deepEqual(sort(placeholders), ["businessPlaceholder", "buyerPlaceholder", "localityPlaceholder"]);
  for (const key of [...bindings, ...placeholders]) verifyString(bn.copy[key], key);
  assert.equal(pinnedExamples.length, 5);
  assert.equal(bn.examples.length, 5);
  const meanings = [/ক্যাফে/u, /চায়ের দোকান/u, /সবজি/u, /চাষিদের কাছ থেকে সরাসরি কিনে বিক্রি/u, /বাড়ি বাড়ি.+সেলাই/u];
  for (const [i, text] of bn.examples.entries()) {
    verifyString(text, "optional chip " + i);
    assert.ok(!Object.values(pinnedExamples[i]).includes(text), String(i));
    assert.match(text, meanings[i]);
  }
  assert.match(bn.copy.businessHelp, /একটা বাক্যই যথেষ্ট.+উদাহরণ থেকে কিছু বেছে নেওয়ার দরকার নেই/u);
  assert.match(bn.copy.optionalDetails, /চাইলে.+প্রশ্ন, এলাকা বা কারা কিনতে পারেন/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(bn.staticCopy.noScript, /JavaScript চালু থাকতে হবে/u);
  verifyString(bn.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
  assert.match(app, /document\.title = 'SahayakAI \| ' \+ T\('kicker'\);/u);
  assert.equal(bn.staticCopy.documentTitle, "SahayakAI | " + bn.copy.kicker);
});

test("Wave 9 evidence CTA and hint, clear and failure announcements are host-only", () => {
  const c = bn.copy;
  assert.match(html, /id="open-evidence-checklist" aria-controls="evidence-mount" aria-expanded="false" data-copy="evidenceOpen"/u);
  assert.match(html, /data-copy="evidenceHint"/u);
  assert.match(app, /announce\(T\('evidenceUnavailable'\)\);\s*ids\('response-title'\)\.focus\(\)/u);
  assert.match(app, /announce\(T\('evidenceCleared'\)\)/u);
  assert.match(c.evidenceOpen, /কী যাচাই করতে হবে/u);
  assert.match(c.evidenceHint, /একটা বিষয় বেছে নিন.+তথ্য বা নথি.+এখানে সেটা যাচাই করা হয় না/u);
  assert.match(c.evidenceCleared, /তালিকা সরানো হয়েছে.+কিছুই যাচাই করা হয়নি/u);
  assert.match(c.evidenceUnavailable, /খোলা গেল না.+ওপরের উত্তরটা এখনও দেখতে পাবেন/u);
  assert.match(c.needsFacts, /অনুশীলনের বাইরে যা যাচাই করতে হবে/u);
  assert.match(c.evidenceNote, /দাম, অফিস, নিয়ম বা যোগ্যতা যাচাই করা যায় না/u);
  assert.match(c.evidence_dated_matching_local_quotes, /জিনিস, একক ও এলাকার জন্য তারিখ দেওয়া লিখিত দর/u);
  assert.match(c.evidence_funding_terms_and_eligibility, /ঋণ বা আর্থিক সহায়তা.+শর্ত এবং কারা তার জন্য যোগ্য/u);
  assert.match(html, /src="evidence-view\.js"/u);
  assert.deepEqual(bn.separateDraftScopes, [
    "evidence-checklist-view", "operating-rehearsal-view", "first-customer-shell", "first-customer-view",
    "local-quote-preview", "business-cost-shell", "business-cost-view",
  ]);
});

test("buyer and distinct place roles, no-spend, unverified local terms and isolated tabs remain explicit", () => {
  const c = bn.copy;
  assert.match(c.cueAskBuyer, /কিনতে পারেন এমন এক ধরনের ক্রেতা.+কারও নাম দেওয়ার দরকার নেই/u);
  assert.equal(new Set([c.locality, c.operatingLocality, c.sellingLocality]).size, 3);
  assert.match(c.locality, /প্রশ্নটা কোন এলাকা নিয়ে/u);
  assert.match(c.operatingLocality, /যে এলাকায় কাজ করবেন \(জানা থাকলে\)/u);
  assert.match(c.sellingLocality, /বিক্রি করবেন বা ক্রেতাকে দেবেন \(জানা থাকলে\)/u);
  assert.equal(c.cueReviewed, "বদলটা দেখেছি");
  assert.doesNotMatch(c.cueReviewed, /অনুমোদন|যাচাই|নিশ্চিত/u);
  assert.match(c.cueNoSpend, /কল্পিত ক্রেতা.+কাগজে.+টাকা খরচ করবেন না/u);
  assert.match(c.cueMissingCost, /কোন এককে কতটা.+কোথায় পৌঁছাতে হবে.+কর ও পৌঁছানোর খরচ.+লিখিত দর যাচাই করা হয়নি/u);
  assert.match(c.planningNote, /চাহিদা আছে, তার প্রমাণ নয়/u);
  assert.match(c.operationsHint, /অর্ডার দেওয়া হয় না.+হাতে তুলে দেওয়া হয় না.+টাকাও দেওয়া হয় না/u);
  assert.match(c.estimateHint, /নতুন ট্যাবে.+সব ঘর খালি থাকবে.+কিছুই সেখানে যাবে না.+কল্পিত অনুশীলন/u);
  assert.match(c.quoteTools, /দুটি কল্পিত লিখিত দর/u);
  assert.match(c.quoteNewTab, /নতুন ট্যাবে.+কিছুই সেখানে যাবে না/u);
  assert.match(app, /companion\('estimate-handoff','cost-practice'/u);
  assert.match(app, /companion\('quote-handoff','quote-practice'/u);
  assert.match(app, /companion\('customer-handoff','first-customer-practice'/u);
});

test("safety and privacy prompts apply without a script claim, and unknown remains unknown", () => {
  const c = bn.copy;
  assert.match(c.privacy, /শুধু কল্পিত উদাহরণ.+নাম, ফোন নম্বর বা পুরো ঠিকানা লিখবেন না/u);
  assert.match(c.boundary, /ইন্টারনেটে কিছু পাঠানো হয় না.+বাস্তব পরামর্শ নয়.+বন্ধ করলে বা রিফ্রেশ করলে.+মুছে যাবে/u);
  assert.match(c.privacyNote, /ব্যক্তিগত তথ্য.+খালি করা হয়েছে.+ক্রেতার ধরন বা এলাকার নামই যথেষ্ট/u);
  assert.match(c.ask_replace_with_non_personal_context, /ব্যক্তিগত তথ্য বাদ দিয়ে/u);
  assert.match(c.scopeNote, /সাধারণ, নিরাপদ প্রশ্ন/u);
  assert.doesNotMatch(c.scopeNote + c.privacyNote, /বাংলায়|লিপি/u);
  assert.match(c.skipped, /না জেনে কিছু ধরে নেব না/u);
  assert.match(c.step_list_setup_and_recurring_inputs_without_prices, /যে দাম জানেন না, তার ঘর খালি রাখুন/u);
  assert.match(c.step_write_one_order_from_request_to_delivery, /কল্পিত অর্ডার/u);
  assert.match(c.evidence_current_policy_and_authority, /এখন যে নিয়ম চালু আছে.+দায়িত্বে আছে/u);
  assert.match(c.evidence_qualified_professional_confirmation, /যোগ্য পেশাদারের কাছ থেকে/u);
});

test("classic export is a locked draft; no companion fallback, runtime picker, network or release flags", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename: file });
  const draft = sandbox.OpenBusinessBengaliDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessBengaliDraft"]);
  for (const key of ["copy", "examples", "staticCopy", "separateDraftScopes"]) {
    assert.equal(JSON.stringify(draft[key]), JSON.stringify(bn[key]));
    assert.ok(Object.isFrozen(draft[key]), key);
  }
  assert.ok(Object.isFrozen(draft));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["not_known", "evidenceChecklistTitle", "roleField", "unchecked", "operationsViewTitle",
    "funds", "__proto__", "constructor", "en", "language ", null, {}]) {
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null }, String(key));
  }
  assert.match(app, /const locales = \['te', 'hi', 'en'\];/u);
  assert.doesNotMatch(html, /drafts\/bn\.js|<option\s+value=["']bn["']/u);
});
