"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const wave8 = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const wave9 = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const base = "frontend/business-cost-practice/";
const appPath = base + "app.js";
const markupPath = base + "index.html";
const viewPath = base + "cost-view.js";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(git, "commondir")) ||
    fs.existsSync(path.join(objects, "info", "alternates"))) throw new Error("Expected only the local project Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function pinned(revision, file) {
  assert.ok([wave8, wave9].includes(revision));
  assert.ok([appPath, markupPath, viewPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const app = pinned(wave9, appPath);
const html = pinned(wave9, markupPath);
const view = pinned(wave9, viewPath);
const original = readCopy(app);
const file = path.join(__dirname, "bn-cost-shell.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const bn = cjs.exports;
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
function bengali(text, label) {
  assert.equal(typeof text, "string", label);
  assert.match(text.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, label);
  assert.doesNotMatch(text, junk, label);
}

test("all and only 23 exact Wave 9 cost host keys have Bengali draft copy", () => {
  assert.equal(bn.sourceRevision, wave9);
  assert.equal(bn.sourceFile, appPath);
  assert.equal(bn.markupFile, markupPath);
  assert.equal(bn.surface, "business-cost-shell");
  assert.equal(bn.scope, "wave9_business_cost_host_only");
  assert.equal(bn.separateDraftScope, "business-cost-view");
  assert.equal(bn.locale, "bn");
  assert.equal(bn.localeName, "বাংলা");
  assert.equal(bn.status, "unreviewed_copy_draft");
  assert.equal(app, pinned(wave8, appPath));
  assert.equal(html, pinned(wave8, markupPath));
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 23);
  assert.deepEqual(Object.keys(bn.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, labels] of Object.entries(original)) {
    const text = bn.copy[key];
    bengali(text, key);
    assert.ok(!Object.values(labels).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(bn.lookup(key), { status: "draft_text", text });
  }
});

test("15 markup labels, associated error/live region, dynamic placeholder, title and no-JS resolve", () => {
  const bindings = [...new Set([...html.matchAll(/\bdata-t="([^"]+)"/gu)].map((match) => match[1]))].sort();
  assert.deepEqual(bindings, [
    "edit", "example", "idea", "ideaHelp", "language", "limits", "notice", "offline",
    "privacy", "reset", "start", "tag", "title", "workHint", "workTitle",
  ]);
  for (const key of bindings) bengali(bn.copy[key], key);
  assert.match(html, /id="business-idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(html, /id="form-error" role="alert"/u);
  assert.match(html, /id="announcement"[^>]*role="status" aria-live="polite" aria-atomic="true"/u);
  assert.match(app, /idea\.placeholder = T\('ideaHint'\)/u);
  assert.match(bn.copy.ideaHint, /যেমন: ছোট অনুষ্ঠানের জন্য ডিসপ্লে বোর্ড ভাড়া দেওয়া/u);
  assert.match(html, /<title>SahayakAI<\/title>/u);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('tag'\)/u);
  assert.equal(bn.staticCopy.documentTitle, "SahayakAI | " + bn.copy.tag);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(bn.staticCopy.noScript, /JavaScript চালু থাকতে হবে/u);
  bengali(bn.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("the open example, fictional expense boundaries, blank versus zero and exact quote scope use distinct cues", () => {
  const c = bn.copy;
  assert.match(c.notice, /শুধু কল্পিত অনুশীলন.+আসল দাম, হয়ে যাওয়া খরচ বা বিল নয়/u);
  assert.match(c.ideaHelp, /নিজের ভাষায় লিখুন.+যে কোনো কল্পিত ব্যবসা/u);
  assert.equal(c.ideaHint, "যেমন: " + c.exampleIdea);
  assert.match(c.needed, /কল্পিত ব্যবসার ভাবনা লিখুন.+চাইলে উদাহরণ/u);
  assert.match(c.workHint, /দাম বা কোনো চার্জ জানা না থাকলে ঘর খালি রাখুন.+খালি মানে শূন্য নয়/u);
  assert.match(c.workHint, /ঠিক সেই জিনিস বা কাজ, তার ধরন ও মাপ, একক, পরিমাণ আর পৌঁছানোর এলাকা মিলতে হবে/u);
  assert.match(c.workHint, /মেয়াদের মধ্যে থাকা কল্পিত লিখিত দর নিজে বেছে নিলেই.+হিসাবে ধরা হবে/u);
  assert.match(c.workHint, /কর বা পৌঁছানোর খরচ জানা না থাকলে পুরো হিসাব হবে না/u);
  assert.match(c.privacy, /শুধু কল্পিত তথ্য.+নাম, ফোন নম্বর, পুরো ঠিকানা বা অ্যাকাউন্টের তথ্য লিখবেন না/u);
  assert.match(c.limits, /কিছুই জমা রাখা বা পাঠানো হয় না.+টাকাও দেওয়া হয় না.+পেজ বন্ধ করলে বা রিফ্রেশ করলে/u);
  assert.match(c.private, /লেখাটা মুছে দেওয়া হয়েছে.+নাম, যোগাযোগের তথ্য বা অ্যাকাউন্টের তথ্য বাদ দিয়ে/u);
  assert.match(c.cleared, /অনুশীলনের তথ্য মুছে দেওয়া হয়েছে.+কিছুই জমা রাখা হয়নি/u);
  assert.match(c.edited, /আগের অনুশীলনের খরচের তথ্য মুছে দেওয়া হয়েছে/u);
  assert.match(app, /const value = example \? T\('exampleIdea'\) : idea\.value/u);
  assert.match(app, /fictional:true, language, context:\{idea:value\}, example/u);
  assert.match(app, /id\('work-title'\)\.focus\(\)/u);
  assert.match(app, /reset\(\{ clearIdea:false, message:'edited' \}\)/u);
});

test("cash comparison stays downstream, opt-in, business-only and only after a complete current estimate", () => {
  const c = bn.copy;
  assert.match(c.workHint, /পুরো খরচের হিসাব হওয়ার পর চাইলে শুধু ব্যবসার জন্য রাখা কল্পিত টাকার সঙ্গে তুলনা করুন.+বাড়ির খরচের টাকা নয়/u);
  for (const key of ["firstCycle", "funds", "openFunds", "fundsZero", "fundsUnknown", "cashAmount", "numberRupees", "chooseQuote"]) {
    assert.equal(Object.hasOwn(c, key), false, key);
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null }, key);
  }
  assert.match(html, /src="cost-view\.js"/u);
  assert.match(app, /BusinessCostPracticeView\.mount/u);
  assert.match(view, /core.selectQuote\(\{draft,assessment:entry,selected:true,choiceId:choice.choiceId\}\)/u);
  assert.match(view, /const complete=draft\?\.status==="complete"&&!stale/u);
  assert.match(view, /if \(complete\) \{[\s\S]{1,280}renderFunds\(\)[\s\S]{1,80}else p\.append\(note\("needed"\)\)/u);
  assert.match(view, /if \(!draft\|\|draft\.status!=="complete"\|\|stale\)return/u);
  assert.match(view, /compareBusinessCash\(\{draft,optedIn:true,cashPaise:parsed\.value\}\)/u);
});

test("review-only export is inert, with no fallback, enabled picker or readiness flag", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename: file });
  const draft = sandbox.OpenBusinessBengaliCostShellDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessBengaliCostShellDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(bn.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "mount", "costViewReady", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["host", "tag ", "__proto__", "constructor", "bn", "en", null, []]) {
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null });
  }
  assert.match(app, /const locales = \['te','hi','en'\]/u);
  assert.doesNotMatch(app + html, /OpenBusinessBengaliCostShellDraft|drafts\/bn-cost-shell\.js|<option\s+value=["']bn["']/u);
});
