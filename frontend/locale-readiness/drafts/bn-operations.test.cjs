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
const viewFile = "frontend/open-business-intake/operations-view.js";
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
  assert.ok([viewFile, markupFile].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}

const view = pinned(viewFile);
const html = pinned(markupFile);
const original = readCopy(view);
const hostCopy = readCopy(fs.readFileSync(path.join(__dirname, "bn.js"), "utf8"), true);
const filename = path.join(__dirname, "bn-operations.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const bn = cjs.exports;
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all and only the 62 pinned Wave 9 operational labels have Bengali draft copy", () => {
  assert.equal(bn.sourceRevision, revision);
  assert.equal(bn.sourceFile, viewFile);
  assert.equal(bn.surface, "open-business-operations");
  assert.equal(bn.scope, "wave9_operations_view_only");
  assert.equal(bn.locale, "bn");
  assert.equal(bn.localeName, "বাংলা");
  assert.equal(bn.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 62);
  assert.deepEqual(Object.keys(bn.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const value = bn.copy[key];
    assert.equal(typeof value, "string", key);
    assert.match(value.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, key);
    assert.doesNotMatch(value, junk, key);
    assert.ok(!Object.values(originals).includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(bn.lookup(key), { status: "draft_text", text: value });
  }
});

test("author statements and drafts, starter proposals, review and unknowns use distinct words", () => {
  const c = bn.copy;
  assert.equal(c.question, hostCopy.yourQuestion);
  assert.equal(c.sellingLocality, hostCopy.cue_sellingKey);
  assert.equal(c.operatingLocality, hostCopy.cue_operatingKey);
  assert.notEqual(c.sellingLocality, c.operatingLocality);
  assert.notEqual(c.operatingLocality, hostCopy.locality);
  assert.match(c.buyer, /ক্রেতারা কিনতে পারেন/u);
  assert.match(c.confirmed, /আপনি যা লিখেছেন \(যাচাই করা হয়নি\)/u);
  assert.match(c.contextNote, /আপনার দেওয়া তথ্য.+অন্য কোনো উৎস থেকে যাচাই করা হয়নি/u);
  assert.match(c.unknown, /এখনও জানা নেই/u);
  assert.match(c.unknowns, /যা এখনও জানা নেই/u);
  assert.match(c.noOtherUnknowns, /অনুশীলনের জন্য.+বাস্তব অবস্থা এখনও যাচাই করতে হবে/u);
  assert.match(c.nextUnknown, /আগে শুধু এই বিষয়টা জেনে নিন:$/u);
  assert.equal(c.proposal, "শুরুর জন্য প্রস্তাবিত ধাপ");
  assert.equal(c.authored, "আপনার লেখা ধাপ");
  assert.match(c.needs_context, /আরও কিছু তথ্য দরকার/u);
  assert.match(c.needs_review, /সংশোধনের পরে.+আবার দেখুন/u);
  assert.match(c.proposed, /অনুশীলনের জন্য তৈরি.+বাস্তবে করা হয়নি/u);
  assert.equal(c.reviewed, "আপনি ধাপটা আবার দেখেছেন");
  assert.equal(c.didReview, "ধাপটা দেখেছি");
  for (const key of ["reviewed", "didReview", "saveContext", "saveStage"]) {
    assert.doesNotMatch(c[key], /অনুমোদন|যাচাই|নিশ্চিত|শেষ হয়েছে|জমা/u, key);
  }
  assert.match(view, /"data-op-source": value == null \? "unknown" : "authored"/u);
  assert.match(view, /draft\.authored \? "authored" : "proposal"/u);
  assert.match(view, /if \(stage\.changedInputs\.length\) reviewed\.delete\(stage\.id\)/u);
});

test("fictional exceptions do not become an order, completion, payment, or real evidence", () => {
  const c = bn.copy;
  assert.match(c.intro, /ইন্টারনেট ছাড়া অনুশীলন.+অর্ডার দেওয়া হয় না.+পৌঁছে দেওয়ার ব্যবস্থা হয় না.+হিসাবও রাখা হয় না/u);
  assert.match(c.privacy, /কল্পিত এলাকা আর ক্রেতার ধরন.+নাম, ফোন নম্বর, ঠিকানা বা অ্যাকাউন্টের তথ্য লিখবেন না/u);
  assert.match(c.stepsHint, /প্রস্তাবিত ধাপ, হয়ে যাওয়া কাজ নয়/u);
  assert.match(c.prepareHint, /যে এলাকায় কাজ করবেন.+সময়.+কিছু কিনবেন না/u);
  assert.match(c.finishHint, /হাতে দেওয়া বা কাজ শেষ.+অনুমান করে কোনোটাই শেষ হয়েছে বলে ধরবেন না/u);
  assert.match(c.exceptionNote, /কল্পিত ঘটনার বিবরণ \(চাইলে লিখুন\)/u);
  assert.match(c.ask_which_request_detail_is_missing, /একটা তথ্য জিজ্ঞেস করুন.+এটাকে অর্ডার বলে ধরবেন না/u);
  assert.match(c.do_not_mark_handover_complete_when_unclear, /হাতে দেওয়া হয়েছে বলে ধরে নেবেন না.+কে নেবেন, কোথায় আর কখন/u);
  assert.match(c.do_not_mark_payment_received_when_unconfirmed, /টাকা পেয়েছেন বলে ধরে নেবেন না.+এখনও নিশ্চিত নয়.+টাকা নেওয়া, পাঠানো বা হিসাব রাখা হয় না/u);
  assert.match(c.evidence, /বাস্তবে যা যাচাই করতে হবে/u);
  assert.match(c.actual_buyer_requirements_unverified, /ক্রেতার আসলে কী দরকার.+যাচাই করা হয়নি/u);
  assert.match(c.actual_service_or_handover_conditions_unverified, /কাজের জায়গা আর ক্রেতার হাতে দেওয়ার জায়গা.+যাচাই করা হয়নি/u);
  assert.match(c.capacity_and_safety_not_verified, /সময়, কাজটা সামলানোর ক্ষমতা আর নিরাপত্তা.+যাচাই করা দরকার/u);
  assert.match(view, /if \(last\?\.evidenceNeeded\.length\)[\s\S]+for \(const k of last\.evidenceNeeded\) ul\.append\(el\("li", T\(k\)\)\)/u);
});

test("keyboard targets, focus copy, invalid input and rehearsal clear are present in the exact view", () => {
  const c = bn.copy;
  assert.deepEqual(
    [...view.matchAll(/keyboardHeading\("h[1-6]", "([A-Za-z0-9_]+)"/gu)].map((m) => m[1]),
    ["exceptionTitle", "title"],
  );
  assert.match(view, /"data-op-focus":"review-next"/u);
  assert.match(view, /button\("goReview"/u);
  assert.match(view, /button\("didReview"/u);
  assert.match(view, /keyboardHeading\("h3", current\.kind, "exception-result"\)/u);
  assert.match(view, /role:"alert", tabindex:"-1", "data-op-focus":"error"/u);
  assert.match(view, /pa\("stopped"\)|el\("p", T\("stopped"\), \{class:"callout", role:"status"\}\)/u);
  assert.match(view, /function clear\(\) \{\s+if \(closed\) return;\s+wipe\(\);\s+render\("title"\)/u);
  assert.match(c.nextReview, /আগে এই ধাপটা আবার দেখুন:$/u);
  assert.equal(c.goReview, "ওই ধাপে যান");
  assert.match(c.invalid_short_text_or_stage, /ছোট করে লিখুন আর ধাপটার একটা নাম দিন/u);
  assert.match(c.invalid, /এই তথ্য দিয়ে অনুশীলন করা গেল না/u);
  assert.match(c.unavailable, /ফাইলটা খোলা গেল না/u);
  assert.match(c.personal_detail_not_used, /ব্যক্তিগত তথ্য ব্যবহার করা হয়নি.+কল্পিত এলাকা বা ক্রেতার ধরন/u);
  assert.doesNotMatch(c.personal_detail_not_used, /বাংলায়|লিপি/u);
  assert.match(c.stop, /এই অনুশীলনের তথ্য মুছুন/u);
  assert.match(c.stopped, /অনুশীলনের তথ্য মুছে দেওয়া হয়েছে.+কিছুই জমা রাখা হয়নি/u);
});

test("classic draft is inert, excludes other surfaces and does not add a language option", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename });
  const draft = sandbox.OpenBusinessBengaliOperationsDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessBengaliOperationsDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(bn.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["hero", "evidenceOpen", "funds", "forms", "title ", "__proto__", "constructor", "bn", "en", null, []]) {
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null });
  }
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.match(html, /id="open-operations" aria-controls="operations-mount" aria-expanded="false"/u);
  assert.doesNotMatch(html, /drafts\/bn-operations\.js|<option\s+value=["']bn["']/u);
  assert.doesNotMatch(view, /OpenBusinessBengaliOperationsDraft/u);
});
