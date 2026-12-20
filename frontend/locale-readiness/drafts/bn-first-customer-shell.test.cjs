"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const appPath = "frontend/first-customer-practice/app.js";
const htmlPath = "frontend/first-customer-practice/index.html";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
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
  assert.ok([appPath, htmlPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}

const app = pinned(appPath);
const html = pinned(htmlPath);
const copyLiteral = app.match(/const C = (\{[\s\S]*?\n  \});\r?\n  const samples/u);
const sampleLiteral = app.match(/const samples = \{\r?\n([\s\S]*?)\r?\n  \};\r?\n  const id/u);
assert.ok(copyLiteral && sampleLiteral, "review pinned host literals before changing the draft");
const originals = readCopy("const copy = " + copyLiteral[1] + ";");
const sampleFields = ["idea", "sellingLocality", "buyer", "buyerNeed", "usualWay", "offerUnit", "channel", "capacity"];
// Read only the pinned string literals; no host/view runtime executes.
const pinnedSamples = Object.fromEntries(sampleLiteral[1].split(/\r?\n/u).map((line) => {
  const row = line.match(/^\s*(te|hi|en):\[(.*)\],$/u);
  assert.ok(row, "expected a static pinned sample row");
  const token = /'(?:\\.|[^'\\])*'/gu;
  const tokens = [...row[2].matchAll(token)].map((m) => m[0]);
  assert.match(row[2].replace(token, "#"), /^#(?:,\s*#){7}$/u);
  const lines = sampleFields.map((key, i) => key + ": " + tokens[i]);
  return [row[1], readCopy("const copy = {" + lines.join(",\n") + "};", true)];
}));
const filename = path.join(__dirname, "bn-first-customer-shell.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const bn = cjs.exports;
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const withVariantLabels = ["optionA", "optionB", "aBuyer", "aCapacity", "bBuyer", "bCapacity", "missingOptions", "missingUsual"];
const sort = (keys) => [...keys].sort();

function bengali(text, label) {
  assert.equal(typeof text, "string", label);
  assert.match(text.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, label);
  assert.doesNotMatch(text, junk, label);
}

test("79 exact Wave 9 host keys, no reusable result view keys or source-language fallback", () => {
  assert.equal(bn.locale, "bn");
  assert.equal(bn.localeName, "বাংলা");
  assert.equal(bn.sourceRevision, revision);
  assert.equal(bn.sourceFile, appPath);
  assert.equal(bn.markupFile, htmlPath);
  assert.equal(bn.surface, "first-customer-shell");
  assert.equal(bn.scope, "wave9_first_customer_host_only");
  assert.equal(bn.separateDraftScope, "first-customer-reusable-view");
  assert.equal(bn.status, "unreviewed_copy_draft");
  const keys = sort(Object.keys(originals));
  assert.equal(keys.length, 79);
  assert.deepEqual(sort(Object.keys(bn.copy)), keys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), keys);
  for (const [key, original] of Object.entries(originals)) {
    const text = bn.copy[key];
    bengali(withVariantLabels.includes(key) ? text.replace(/\b[AB]\b/gu, "") : text, key);
    assert.ok(!Object.values(original).includes(text), "unexpected fallback " + key);
    assert.deepEqual(bn.lookup(key), { status: "draft_text", text });
  }
});

test("47 distinct HTML/ARIA keys, dynamic fit labels, placeholders and static copy resolve", () => {
  const bindings = [...new Set([...html.matchAll(/\bdata-(?:aria-)?t="([^"]+)"/gu)].map((m) => m[1]))];
  assert.equal(bindings.length, 47);
  assert.ok(bindings.every((key) => bn.lookup(key).status === "draft_text"));
  assert.match(html, /aria-label="[^"]+" data-aria-t="progress"/u);
  assert.equal(bn.copy.progress, "ধাপগুলো");
  assert.match(app, /\[data-aria-t\][^\n]+aria-label/u);
  assert.match(app, /const fitIds = \[\['a-buyer','aBuyer'\],\['a-capacity','aCapacity'\],\['b-buyer','bBuyer'\],\['b-capacity','bCapacity'\]\]/u);
  assert.match(app, /for \(const key of \['unknown','fits','mismatch'\]\)/u);
  assert.match(app, /id\('idea'\)\.placeholder = T\('ideaHint'\)/u);
  assert.match(app, /axis === 'time' \? 'timeHint' : axis === 'quantity' \? 'quantityHint' : 'oneTerm'/u);
  assert.match(app, /id\(option\)\.placeholder = T\(key\)/u);
  assert.match(bn.copy.ideaHint, /সাইকেলের একটা পাংচার/u);
  assert.match(bn.copy.oneTerm, /শুধু সেটাই লিখুন/u);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('stepResponse'\)/u);
  assert.equal(bn.staticCopy.documentTitle, "SahayakAI | " + bn.copy.stepResponse);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(bn.staticCopy.noScript, /JavaScript চালু থাকতে হবে/u);
});

test("the eight fictional sample fields keep their original order and the same comparison setup", () => {
  assert.match(app, /const ctx = \['sellingLocality','buyer','buyerNeed','usualWay'\]/u);
  assert.match(app, /const shared = \['offerUnit','channel','capacity'\]/u);
  assert.match(app, /const facts = \['idea', \.\.\.ctx, \.\.\.shared\]/u);
  assert.deepEqual(Object.keys(bn.sample), sampleFields);
  for (const [key, value] of Object.entries(bn.sample)) {
    bengali(value, key);
    assert.ok(!Object.values(pinnedSamples).some((group) => group[key] === value), key);
  }
  assert.equal(bn.sample.offerUnit, bn.sample.idea);
  assert.match(bn.sample.idea, /সাইকেলের একটা পাংচার সারানো/u);
  assert.match(bn.sample.sellingLocality, /কল্পিত একটা বাজার এলাকা/u);
  assert.match(bn.sample.buyer, /সন্ধ্যায় কাজ থেকে ফেরা/u);
  assert.match(bn.sample.buyerNeed, /সন্ধ্যা ৬টার পরেই/u);
  assert.match(bn.sample.usualWay, /চেনা মেরামতের দোকানে/u);
  assert.match(bn.sample.channel, /একই কল্পিত জায়গায়.+নেওয়া ও ফেরত দেওয়া/u);
  assert.match(bn.sample.capacity, /কল্পিত দুই সময়ের যেকোনো একটায় একটা কাজ/u);
  assert.match(app, /id\('option-a'\)\.value = '17:00';\s+id\('option-b'\)\.value = '18:30';/u);
  assert.match(app, /id\('a-buyer'\)\.value = 'mismatch';\s+id\('a-capacity'\)\.value = 'fits';\s+id\('b-buyer'\)\.value = 'fits';/u);
});

test("one variable, distinct alternatives and usual baseline, fit, unknown, and no response remain separate", () => {
  const c = bn.copy;
  assert.match(c.variantsTitle, /দুটি বিকল্পের মধ্যে শুধু একটা বিষয়/u);
  assert.match(c.variantsHelp, /দুটো বিকল্পেই তা এক রাখুন.+শুধু একটা বিষয়.+ক্রেতার চেনা পদ্ধতি.+যা জানা নেই.+খালি/u);
  assert.match(c.contextHelp, /কল্পিত তথ্য.+যা জানা নেই, তা খালি/u);
  assert.match(c.fitTitle, /কল্পিত বিকল্পগুলো.+\(চাইলে\)/u);
  assert.match(c.fitHelp, /ধরে নেবেন না.+অনিশ্চিত হিসেবেই রাখুন/u);
  assert.equal(new Set([c.fits, c.mismatch, c.unknown]).size, 3);
  assert.match(c.missingOptions, /A আর B-তে দুই রকম/u);
  assert.match(c.missingUsual, /সাধারণত কী করেন.+A আর B দুটো থেকেই আলাদা/u);
  assert.match(c.usualChoice, /সাধারণত যা করেন/u);
  assert.match(c.unknownStep, /উত্তর না পাওয়া.+ক্রেতার আগ্রহ আছে, তা নয়/u);
  assert.match(app, /outcome\.hasComparison && outcome\.reason === 'no_mock_response'/u);
  assert.match(app, /id\('next-step'\)\.hidden = comparing/u);
  assert.match(app, /result\?\.fictional === true && result\.evidence === 'none'/u);
});

test("input examples and format corrections match the pinned ASCII path; do not claim Bengali digit support", () => {
  const c = bn.copy;
  assert.match(c.timeHint, /0–9 অঙ্কে.+17:00/u);
  assert.match(c.quantityHint, /0–9 অঙ্কে.+পূর্ণ সংখ্যা, যেমন 3/u);
  assert.match(c.badTime, /প্রতি বিকল্পে 0–9.+২৪ ঘণ্টার ঘড়ির.+17:00/u);
  assert.match(c.badQuantity, /প্রতি বিকল্পে 1 থেকে 999.+0–9.+পূর্ণ সংখ্যা/u);
  const normalizer = app.match(/function plainNumbers\(value\) \{([\s\S]*?)\r?\n  \}/u);
  assert.ok(normalizer);
  assert.match(normalizer[1], /\\u0c66-\\u0c6f\\u0966-\\u096f/u);
  assert.doesNotMatch(normalizer[1], /০|\\u09e6/iu);
  assert.match(app, /fill\(id\('variant-error'\),T\(axis === 'time' \? 'badTime':'badQuantity'\)\)/u);
  assert.match(app, /id\(failing === 0 \? 'option-a':'option-b'\)\.focus\(\)/u);
});

test("fiction, uncertainty, no cash/contact, privacy clear and focus use separate cues", () => {
  const c = bn.copy;
  assert.match(c.simulation, /কল্পিত অনুশীলন.+কোনো বিক্রি হয়নি.+চাহিদার প্রমাণ নয়/u);
  assert.match(c.repairable, /খরচ না করে একটা শর্ত/u);
  assert.match(c.nextStep, /খরচ না করে/u);
  assert.match(c.pauseStep, /কিছু বুক করবেন না, কিনবেনও না/u);
  assert.match(c.role, /কারও সঙ্গে যোগাযোগ না করে/u);
  assert.match(c.scope, /কিছু কেনা, টাকা দেওয়া, আবেদন করা.+আসল ক্রেতার সঙ্গে যোগাযোগ করা যায় না/u);
  assert.match(c.privacy, /নাম, ফোন নম্বর, পুরো ঠিকানা বা আসল অর্ডার.+জমা রাখা বা কোথাও পাঠানো হয় না/u);
  assert.match(c.omitted, /নিরাপদে ব্যবহার করা যায়নি.+মুছে দেওয়া হয়েছে.+ব্যক্তিগত তথ্য ছাড়া কল্পিত উদাহরণ/u);
  assert.match(c.cleared, /মুছে দেওয়া হয়েছে.+কিছুই জমা রাখা হয়নি/u);
  assert.match(app, /if \(focus\) id\(headings\[next\]\)\.focus\(\)/u);
  assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/u);
});

test("draft remains inert with closed fallback, no picker, runtime changes or readiness flags", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename });
  const draft = sandbox.FirstCustomerShellBengaliDraft;
  assert.deepEqual(Object.keys(sandbox), ["FirstCustomerShellBengaliDraft"]);
  for (const key of ["copy", "sample", "staticCopy"]) {
    assert.equal(JSON.stringify(draft[key]), JSON.stringify(bn[key]));
    assert.ok(Object.isFrozen(draft[key]));
  }
  assert.ok(Object.isFrozen(draft));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["no_mock_response", "none_of_these", "hesitation", "evidenceOpen", "funds", "heading ",
    "__proto__", "constructor", "en", "bn", null, []]) {
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null });
  }
  assert.match(app, /const locales = \['te','hi','en'\]/u);
  assert.match(html, /src="view\.js"/u);
  assert.doesNotMatch(html, /drafts\/bn-first-customer-shell\.js|<option\s+value=["']bn["']/u);
  assert.doesNotMatch(app, /FirstCustomerShellBengaliDraft/u);
});
