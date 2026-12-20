"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const wave9 = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const appFile = "frontend/open-business-intake/app.js";
const markupFile = "frontend/open-business-intake/index.html";
if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(git, "commondir")) ||
    fs.existsSync(path.join(objects, "info", "alternates"))) throw new Error("Expected only the local project Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function pinned(file) {
  assert.ok([appFile, markupFile].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", wave9 + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const app = pinned(appFile);
const html = pinned(markupFile);
const original = readCopy(app);
const examplesBlock = app.match(/^[ \t]*const examples = \[\r?\n([\s\S]*?)\r?\n  \];/mu);
assert.ok(examplesBlock, "recheck the optional example labels against the pinned source");
const entries = examplesBlock[1].split(/\r?\n/u).map((line, i) => "example" + i + ": " + line.trim());
const originalExamples = Object.values(readCopy("const copy = {\n" + entries.join("\n") + "\n};"));
const filename = path.join(__dirname, "as.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const as = cjs.exports;
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function assamese(text, label) {
  assert.equal(typeof text, "string", label);
  // Unicode's shared block/script property alone cannot distinguish the
  // two languages. The lexical checks below also pin Assamese ৰ and ৱ.
  assert.match(text.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, label);
  assert.doesNotMatch(text, /\u09B0/u, "unexpected Bengali র in " + label);
  assert.doesNotMatch(text, junk, label);
}
const sort = keys => [...keys].sort();

test("all 88 exact Wave 9 host keys use Assamese draft strings and the Assamese endonym", () => {
  assert.equal(as.sourceRevision, wave9);
  assert.equal(as.sourceFile, appFile);
  assert.equal(as.markupFile, markupFile);
  assert.equal(as.locale, "as");
  assert.equal(as.localeName, "অসমীয়া");
  assert.equal(as.surface, "open-business-intake");
  assert.equal(as.scope, "wave9_intake_host_only");
  assert.equal(as.status, "unreviewed_copy_draft");
  const keys = sort(Object.keys(original));
  assert.equal(keys.length, 88);
  assert.deepEqual(sort(Object.keys(as.copy)), keys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), keys);
  assamese(as.localeName, "endonym");
  for (const [key, labels] of Object.entries(original)) {
    const value = as.copy[key];
    assamese(value, key);
    assert.ok(!Object.values(labels).includes(value), "unexpected source fallback " + key);
    assert.deepEqual(as.lookup(key), { status: "draft_text", text: value });
  }
  assert.equal("ৰ".codePointAt(0), 0x09F0);
  assert.equal("ৱ".codePointAt(0), 0x09F1);
  assert.equal(as.copy.kicker, "ব্যৱসায়ৰ অনুশীলন");
  assert.match(as.copy.hero, /আপোনাৰ ভাবনাটোৰ পৰাই আৰম্ভ কৰক/u);
  assert.equal(as.copy.buyer, "কোনে কিনিব পাৰে?");
});

test("shared digit script does not make this a Bengali copy or fallback", () => {
  const bengali = readCopy(fs.readFileSync(path.join(__dirname, "bn.js"), "utf8"), true);
  assert.deepEqual(sort(Object.keys(bengali)), sort(Object.keys(as.copy)));
  const same = Object.keys(bengali).filter((key) => as.copy[key] === bengali[key]);
  assert.deepEqual(same, ["language"]); // ভাষা is a word shared by both languages.
  assert.equal(as.copy.reset, "আকৌ আৰম্ভ কৰক");
  assert.match(as.copy.scopeNote, /দৈনন্দিন ব্যৱসায়ৰ.+প্ৰশ্ন এটা কৰি চাওক/u);
  assert.notEqual(as.localeName, "বাংলা");
  assert.deepEqual(as.lookup("bn"), { status: "unavailable", text: null });
});

test("31 markup labels, three placeholders, five optional examples and title/no-script strings resolve", () => {
  const labels = [...html.matchAll(/\bdata-copy="([A-Za-z][A-Za-z0-9_]*)"/gu)].map((m) => m[1]);
  const placeholders = [...app.matchAll(/\.placeholder\s*=\s*T\('([^']+)'\)/gu)].map((m) => m[1]);
  assert.equal(labels.length, 31);
  assert.equal(new Set(labels).size, 31);
  assert.deepEqual(sort(placeholders), ["businessPlaceholder", "buyerPlaceholder", "localityPlaceholder"]);
  for (const key of [...labels, ...placeholders]) assamese(as.copy[key], key);
  assert.equal(originalExamples.length, 5);
  assert.equal(as.examples.length, 5);
  const meanings = [/সৰু কেফে/u, /চাহৰ দোকান/u, /শাক-পাচলি/u, /খেতিয়কৰ পৰা পোনে পোনে কিনি বেচা/u, /ঘৰে ঘৰে.+চিলাই/u];
  for (const [i, value] of as.examples.entries()) {
    assamese(value, "optional example " + i);
    assert.ok(!Object.values(originalExamples[i]).includes(value), String(i));
    assert.match(value, meanings[i]);
  }
  assert.match(as.copy.businessHelp, /এটা বাক্যই যথেষ্ট.+তালিকাৰ পৰা বাছি লোৱাৰ দৰকাৰ নাই/u);
  assert.match(as.copy.optionalDetails, /ইচ্ছা কৰিলে.+প্ৰশ্ন, ঠাই বা কেনে ধৰণৰ মানুহে কিনিব পাৰে/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(as.staticCopy.noScript, /JavaScript চলি থাকিব লাগিব/u);
  assamese(as.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
  assert.match(app, /document\.title = 'SahayakAI \| ' \+ T\('kicker'\);/u);
  assert.equal(as.staticCopy.documentTitle, "SahayakAI | " + as.copy.kicker);
});

test("the four evidence handoff strings stay within the intake host; suggestions remain unverified", () => {
  const c = as.copy;
  assert.match(html, /id="open-evidence-checklist" aria-controls="evidence-mount" aria-expanded="false" data-copy="evidenceOpen"/u);
  assert.match(html, /data-copy="evidenceHint"/u);
  assert.match(app, /announce\(T\('evidenceUnavailable'\)\);\s*ids\('response-title'\)\.focus\(\)/u);
  assert.match(app, /announce\(T\('evidenceCleared'\)\)/u);
  assert.match(c.evidenceOpen, /কি পৰীক্ষা কৰিব লাগে/u);
  assert.match(c.evidenceHint, /এটা বিষয় বাছি লওক.+তথ্য বা নথি.+সঁচা নে নাই নিশ্চিত কৰা নহয়/u);
  assert.match(c.evidenceCleared, /তালিকাখন আঁতৰোৱা হৈছে.+একোৱেই নিশ্চিত কৰা হোৱা নাই/u);
  assert.match(c.evidenceUnavailable, /খুলিব পৰা নগ’ল.+ওপৰৰ উত্তৰটো এতিয়াও চাব পাৰিব/u);
  assert.match(c.needsFacts, /অনুশীলনৰ বাহিৰত যিবোৰ কথা নিশ্চিত কৰিব লাগিব/u);
  assert.match(c.evidenceNote, /এতিয়াৰ দাম, কাৰ্যালয়, নিয়ম বা যোগ্যতা পৰীক্ষা কৰিব নোৱাৰি/u);
  assert.match(c.evidence_dated_matching_local_quotes, /ঠিক সেই বস্তু, একক আৰু ঠাইৰ বাবে তাৰিখ দিয়া লিখিত দৰ/u);
  assert.match(c.evidence_funding_terms_and_eligibility, /ঋণ বা আৰ্থিক সহায়.+চৰ্ত.+কোনে সেই সহায় পাব পাৰে/u);
  assert.match(html, /src="evidence-view\.js"/u);
  assert.deepEqual(as.separateDraftScopes, [
    "evidence-checklist-view", "operating-rehearsal-view", "first-customer-shell", "first-customer-view",
    "local-quote-preview", "business-cost-shell", "business-cost-view",
  ]);
});

test("buyer groups, place roles, no-spend, exact local cost, and isolated new tabs retain their meaning", () => {
  const c = as.copy;
  assert.match(c.cueAskBuyer, /কিনিব পৰা এবিধ ক্ৰেতা.+কাৰো নাম দিব নালাগে/u);
  assert.equal(new Set([c.locality, c.sellingLocality, c.operatingLocality]).size, 3);
  assert.match(c.locality, /প্ৰশ্নটো কোন ঠাইৰ বিষয়ে/u);
  assert.match(c.sellingLocality, /বেচা বা ক্ৰেতাৰ হাতত দিয়াৰ ঠাই \(জনা থাকিলে\)/u);
  assert.match(c.operatingLocality, /কাম কৰা ঠাই \(জনা থাকিলে\)/u);
  assert.equal(c.cueReviewed, "সলনি হোৱা কথাটো চালোঁ");
  assert.doesNotMatch(c.cueReviewed, /অনুমোদন|নিশ্চিত|যাচাই/u);
  assert.match(c.cueNoSpend, /কাল্পনিক ক্ৰেতা.+কাগজত লিখি.+টকা খৰচ নকৰিব/u);
  assert.match(c.cueMissingCost, /কোন এককত কিমান পৰিমাণ.+কোন ঠাইলৈ দিব লাগে.+কৰ আৰু পঠিয়াই দিয়াৰ খৰচ.+লিখিত দৰ নিশ্চিত কৰা হোৱা নাই/u);
  assert.match(c.planningNote, /ক্ৰেতাৰ চাহিদা আছে বুলি ইয়াৰ পৰা প্ৰমাণ নহয়/u);
  assert.match(c.operationsHint, /অৰ্ডাৰ দিয়া নহয়.+হাতত তুলি দিয়া নহয়.+টকাও দিয়া নহয়/u);
  assert.match(c.estimateHint, /নতুন টেবত.+সকলো ঘৰ খালী থাকিব.+লিখা একো তালৈ নাযায়.+কাল্পনিক/u);
  assert.match(c.quoteTools, /দুটা কাল্পনিক লিখিত দৰ/u);
  assert.match(c.quoteNewTab, /নতুন টেবত.+লিখা একো তালৈ নাযায়/u);
  assert.match(app, /companion\('estimate-handoff','cost-practice'/u);
  assert.match(app, /companion\('quote-handoff','quote-practice'/u);
  assert.match(app, /companion\('customer-handoff','first-customer-practice'/u);
});

test("privacy, missing details and offline explanation do not claim language recognition or real advice", () => {
  const c = as.copy;
  assert.match(c.privacy, /কেৱল কাল্পনিক উদাহৰণ.+নাম, ফোন নম্বৰ বা সম্পূৰ্ণ ঠিকনা নিলিখিব/u);
  assert.match(c.boundary, /ইণ্টাৰনেটলৈ একো পঠিয়াই নিদিয়ে.+বাস্তৱ পৰামৰ্শ নহয়.+বন্ধ কৰিলে বা আকৌ লোড কৰিলে.+মচ খাই যাব/u);
  assert.match(c.privacyNote, /ব্যক্তিগত তথ্য থকা ঘৰটো খালী কৰা হৈছে.+ক্ৰেতাৰ ধৰণ বা ঠাইৰ নাম/u);
  assert.match(c.ask_replace_with_non_personal_context, /ব্যক্তিগত তথ্য বাদ দি/u);
  assert.doesNotMatch(c.scopeNote + c.privacyNote, /অসমীয়া ভাষা|লিপি/u);
  assert.match(c.skipped, /নজনা কথাটো অনুমান কৰি নলওঁ/u);
  assert.match(c.step_list_setup_and_recurring_inputs_without_prices, /যিবোৰৰ দাম নাজানে.+খালী ৰাখক/u);
  assert.match(c.step_write_one_order_from_request_to_delivery, /কাল্পনিক অৰ্ডাৰ/u);
  assert.match(c.evidence_current_policy_and_authority, /এতিয়া চলি থকা নিয়মটো.+দায়িত্বত থকা/u);
  assert.match(c.evidence_qualified_professional_confirmation, /যোগ্য বিশেষজ্ঞৰ পৰা/u);
});

test("classic package is an inert host-only draft with no new picker, companion fallback or readiness flags", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename });
  const draft = sandbox.OpenBusinessAssameseDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessAssameseDraft"]);
  for (const key of ["copy", "examples", "staticCopy", "separateDraftScopes"]) {
    assert.equal(JSON.stringify(draft[key]), JSON.stringify(as[key]));
    assert.ok(Object.isFrozen(draft[key]), key);
  }
  assert.ok(Object.isFrozen(draft));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["not_known", "evidenceChecklistTitle", "roleField", "unchecked", "operationsViewTitle",
    "typedClearTitle", "funds", "__proto__", "constructor", "en", "language ", null, {}]) {
    assert.deepEqual(as.lookup(key), { status: "unavailable", text: null }, String(key));
  }
  assert.match(app, /const locales = \['te', 'hi', 'en'\];/u);
  assert.doesNotMatch(html, /drafts\/as\.js|<option\s+value=["']as["']/u);
});
