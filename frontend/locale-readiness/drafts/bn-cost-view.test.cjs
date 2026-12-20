"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const base = "frontend/business-cost-practice/";
const viewPath = base + "cost-view.js";
const handoffPath = base + "cost-handoff.js";
const quotePath = "frontend/local-quote-preview/quote.js";
const parserPath = "frontend/locale-readiness/local-numbers.js";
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
function pinned(file) {
  assert.ok([viewPath, handoffPath, quotePath, parserPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const view = pinned(viewPath);
const original = readCopy(view);
const sampleLiteral = view.match(/const localCopy=\[\r?\n([\s\S]*?)\r?\n      \]\.map\(/u);
assert.ok(sampleLiteral, "review the pinned sample rows before updating");
const sampleRows = sampleLiteral[1].split(/\r?\n/u).map((line, i) => "sample" + i + ": " + line.trim());
const pinnedExamples = Object.values(readCopy("const copy = {\n" + sampleRows.join("\n") + "\n};"));
const peerQuote = readCopy(fs.readFileSync(path.join(__dirname, "bn-quotes.js"), "utf8"), true);
const peerShell = readCopy(fs.readFileSync(path.join(__dirname, "bn-cost-shell.js"), "utf8"), true);
const file = path.join(__dirname, "bn-cost-view.js");
const source = fs.readFileSync(file, "utf8");
function commonJS(script, name) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: name })(cjs);
  return cjs.exports;
}
const bn = commonJS(source, file);
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function bengali(text, label) {
  assert.equal(typeof text, "string", label);
  assert.match(text.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, label);
  assert.doesNotMatch(text, junk, label);
}

test("all and only the 88 exact Wave 9 worksheet view keys have Bengali draft copy", () => {
  assert.equal(bn.sourceRevision, revision);
  assert.equal(bn.sourceFile, viewPath);
  assert.equal(bn.parserFile, parserPath);
  assert.equal(bn.locale, "bn");
  assert.equal(bn.localeName, "বাংলা");
  assert.equal(bn.surface, "business-cost-view");
  assert.equal(bn.scope, "wave9_business_cost_view_only");
  assert.equal(bn.separateDraftScope, "business-cost-shell");
  assert.equal(bn.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 88);
  assert.deepEqual(Object.keys(bn.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const text = bn.copy[key];
    bengali(text, key);
    assert.ok(!Object.values(originals).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(bn.lookup(key), { status: "draft_text", text });
  }
});

test("all five ordered fictional sample labels stay tied to the pinned item, trial and specification fields", () => {
  assert.equal(pinnedExamples.length, 5);
  assert.equal(bn.fictionalSample.length, 5);
  assert.match(view, /label:localCopy\[0\],specification:localCopy\[3\],phase:"startup"/u);
  assert.match(view, /idea:localCopy\[1\],destinationId:/u);
  assert.match(view, /label:localCopy\[2\],specification:localCopy\[4\],phase:"recurring"/u);
  const roles = [/কল্পিত নমুনা বাক্স/u, /ছোট করে একটা কল্পিত চেষ্টা/u, /কল্পিত কাগজের মোড়ক/u,
    /ঢাকনাসহ সাদামাটা বাক্স/u, /সাধারণ কাগজের একটা মোড়ক/u];
  for (const [i, text] of bn.fictionalSample.entries()) {
    bengali(text, "sample " + i);
    assert.ok(!Object.values(pinnedExamples[i]).includes(text), String(i));
    assert.match(text, roles[i]);
  }
});

test("matched, explicitly selected fictional quote terms stay distinct from assumptions, unknowns and real expenses", () => {
  const c = bn.copy;
  for (const key of ["origin", "destination", "observed", "valid", "unit", "retail", "wholesale", "direct", "tax", "transport", "included"]) {
    assert.equal(c[key], peerQuote[key], key);
  }
  assert.match(peerShell.workHint, /মেয়াদের মধ্যে থাকা কল্পিত লিখিত দর নিজে বেছে নিলেই/u);
  assert.match(c.fictional, /শুধু কল্পিত অনুশীলন/u);
  assert.match(c.spend, /আনুমানিক হিসাব.+সত্যি খরচ হয়েছে বা ক্রেতার চাহিদা আছে, তার প্রমাণ নয়/u);
  assert.match(c.noAction, /কিছু কেনা, পাঠানো বা টাকা দেওয়া হয় না.+আসল লিখিত দর.+যোগাযোগের তথ্য/u);
  assert.match(c.linesHint, /শুরুতে একবারের খরচ আর বারবারের খরচ আলাদা/u);
  assert.notEqual(c.origin, c.destination);
  assert.match(c.expired, /এই তারিখ.+মেয়াদ শেষ/u);
  assert.match(c.mismatch, /ঠিক জিনিস বা কাজ, ধরন, একক, পরিমাণ, কেনার ধরন আর পৌঁছানোর এলাকা/u);
  assert.match(c.quoteHint, /কল্পিত লিখিত দর নিজে বেছে নিন.+বেছে না নিলে তা মোট খরচে যোগ হবে না/u);
  assert.notEqual(c.deselect, c.removeQuote);
  assert.match(c.charges, /খরচ এখনও জানা নেই.+চার্জ জানা না থাকলে খালি রাখুন.+শূন্য হলে তবেই 0 বা ০/u);
  assert.match(c.taxExtra, /পুরো পরিমাণের জন্য আলাদা কর/u);
  assert.match(c.transportExtra, /পুরো পরিমাণ পৌঁছানোর আলাদা খরচ/u);
  assert.match(c.assumptionHint, /ধরে নেওয়া দাম লিখিত দর নয়.+তার জায়গায় এই দাম ধরা হবে না/u);
  assert.match(c.needed, /পুরো খরচ এখনও জানা যায়নি/u);
  assert.match(c.firstCycleHelp, /একবার অনুশীলনের হিসাব.+আসল বিল বা হয়ে যাওয়া খরচের রেকর্ড নয়/u);
  assert.match(view, /const complete=draft\?\.status==="complete"&&!stale/u);
  assert.match(view, /if \(!draft\|\|draft\.status!=="complete"\|\|stale\)return/u);
});

test("only complete current selected estimates may compare opt-in business-only cash; blank never becomes zero", () => {
  const c = bn.copy;
  assert.match(c.funds, /শুধু ব্যবসার জন্য রাখা টাকার সঙ্গে তুলনা \(চাইলে\)/u);
  assert.match(c.fundsHint, /বাড়ির খরচের টাকা ধরবেন না.+ব্যবসার জন্য আলাদা রাখা কল্পিত টাকা.+ঋণ নেওয়ার পরামর্শ নয়/u);
  assert.match(c.fundsUnknown, /এখনও জানা নেই.+বাদ দিন/u);
  assert.match(c.fundsZero, /₹0.+কল্পিত টাকা নেই/u);
  assert.match(c.noGap, /জানা না থাকলে তফাত হিসাব করা হবে না/u);
  assert.match(c.stale, /বদলগুলো এখনও হিসাবে বসানো হয়নি.+হিসাব ব্যবহারের আগে/u);
  assert.match(view, /if \(complete\) \{[\s\S]{1,280}renderFunds\(\)[\s\S]{1,80}else p\.append\(note\("needed"\)\)/u);
  assert.match(view, /compareBusinessCash\(\{draft,optedIn:true,cashPaise:parsed\.value\}\)/u);

  // Pure scoped quote/core behavior on fictional data; no view is mounted.
  const { create } = commonJS(pinned(handoffPath), handoffPath);
  const engine = create(commonJS(pinned(quotePath), quotePath));
  const rows = [
    { id: "setup", phase: "startup", itemRef: "fixture-box", specRef: "fixture-lidded",
      unit: "item", quantity: 1, channel: "direct", label: "Fictional box", hypotheticalTotalPaise: 7 },
    { id: "repeat", phase: "recurring", itemRef: "fixture-cover", specRef: "fixture-paper",
      unit: "item", quantity: 2, channel: "direct", label: "Fictional paper cover" },
  ];
  const contract = { fictional: true, idea: "Fictional packaging test", destinationId: "fixture-drop", asOf: "2026-01-15", rows };
  const draft = engine.draft(contract);
  const offer = (row, edits = {}) => ({
    synthetic: true, sourceType: "primary_quote", sourceRef: "fixture-quote", originId: "fixture-origin",
    destinationId: contract.destinationId, itemRef: row.itemRef, specRef: row.specRef,
    unit: row.unit, quantity: row.quantity, channel: row.channel,
    observedOn: "2026-01-13", validThrough: "2026-01-15", unitPaise: row.phase === "startup" ? 45000 : 1000,
    tax: row.phase === "startup" ? { mode: "included" } : { mode: "extra", extraPaise: 150 },
    transport: { mode: "extra", extraPaise: 0 }, ...edits,
  });
  assert.equal(draft.rows[0].hypotheticalTotalPaise, 7);
  assert.equal(draft.startupKnownPaise, null);
  assert.equal(draft.firstCyclePaise, null);
  for (const edits of [
    { itemRef: "fixture-other-item" }, { specRef: "fixture-other-spec" }, { unit: "kg" }, { quantity: 2 },
    { channel: "wholesale" }, { destinationId: "fixture-elsewhere" }, { observedOn: "2026-01-16" },
    { validThrough: "2026-01-14" }, { transport: { mode: "extra" } }, { tax: { mode: "unknown" } },
  ]) {
    const found = engine.checkQuote({ draft, rowId: "setup", quotes: [offer(rows[0], edits)] });
    assert.notEqual(found.status, "match_for_selection");
    assert.equal(found.choices.length, 0);
  }
  function choose(snapshot, i) {
    const row = rows[i];
    const assessment = engine.checkQuote({ draft: snapshot, rowId: row.id, quotes: [offer(row)] });
    assert.equal(assessment.status, "match_for_selection");
    assert.equal(engine.selectQuote({ draft: assessment.draft, assessment, selected: false }).reason, "explicit_selection_required");
    return engine.selectQuote({ draft: assessment.draft, assessment, selected: true }).draft;
  }
  const part = choose(draft, 0);
  assert.equal(part.startupKnownPaise, 45000);
  assert.equal(part.firstCyclePaise, null);
  assert.equal(engine.compareBusinessCash({ draft: part, optedIn: true, cashPaise: 0 }), null);
  const complete = choose(part, 1);
  assert.equal(complete.firstCyclePaise, 47150);
  assert.equal(complete.actualExpensePaise, null);
  assert.equal(engine.compareBusinessCash({ draft: complete, optedIn: false, cashPaise: 0 }), null);
  assert.equal(engine.compareBusinessCash({ draft: complete, optedIn: true, cashPaise: null }), null);
  assert.equal(engine.compareBusinessCash({ draft: complete, optedIn: true, cashPaise: 0 }), 47150);
});

test("Bengali/ASCII number examples agree with the pinned pure parser; held text and errors remain readable", () => {
  const c = bn.copy;
  const { localeDigits, parseQuantity, parseRupees } = commonJS(pinned(parserPath), parserPath);
  const options = { locale: "bn" };
  assert.equal(localeDigits.bn.zero, "০".codePointAt(0));
  assert.equal(c.numberQuantityHint, peerQuote.quantityHint);
  assert.equal(c.numberRupeesHint, peerQuote.moneyHint);
  assert.equal(c.numberQuantity, peerQuote.numberQuantity);
  assert.match(c.numberRupeesHint, /বিন্দু \(\.\).+শুধু 0–9 বা শুধু ০–৯.+মেশাবেন না.+কমা, ফাঁক, ₹, \+ বা − দেবেন না/u);
  assert.match(c.numberRupees, /999999\.99.+বিন্দুর পরে দুটির বেশি অঙ্ক নয়/u);
  const examples = c.numberRupeesHint.match(/\p{Decimal_Number}+\.\p{Decimal_Number}+/gu);
  assert.deepEqual(examples, ["12.50", "১২.৫০"]);
  for (const input of examples) assert.equal(parseRupees(input, options).paise, 1250);
  assert.equal(parseQuantity("৫০০", options).value, 500);
  assert.equal(parseQuantity("৫০১", options).status, "invalid");
  assert.equal(parseQuantity("1০", options).status, "invalid");
  assert.equal(parseRupees("", options).status, "missing");
  assert.equal(parseRupees("০", options).paise, 0);
  assert.equal(parseRupees("৯৯৯৯৯৯.৯৯", options).paise, 99999999);
  for (const input of ["1২.50", "+১২", "১২,৫০", "১২٫৫০", "১২．৫০", "১.২৩৪", "১২.৫০ ", "১০০০০০০", "१२.५०"]) {
    assert.equal(parseRupees(input, options).status, "invalid", input);
  }
  assert.match(c.numberSwitch, /ভাষা বদলেছে.+সংখ্যাটা বদলানো হয়নি.+সংখ্যাটা ঠিক করুন/u);
  assert.match(c.numberPositive, /শূন্য হলে ₹0 বেছে নিন.+শূন্যের চেয়ে বেশি/u);
  assert.match(c.clear, /থামুন এবং হিসাব মুছুন/u);
  assert.match(c.cleared, /তথ্য মুছে দেওয়া হয়েছে/u);
  assert.match(view, /input\.setAttribute\("aria-labelledby"/u);
  assert.match(view, /input\.setAttribute\("aria-describedby"/u);
  assert.match(view, /role:"alert"/u);
  assert.match(view, /data-cost-focus/u);
  assert.match(view, /if\(heldNumber\(input\)\)return \{value:null,problem:"numberSwitch"\}/u);
});

test("draft export is inert; never enables Bengali or provides unrelated scopes or readiness flags", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename: file });
  const draft = sandbox.BusinessCostViewBengaliDraft;
  assert.deepEqual(Object.keys(sandbox), ["BusinessCostViewBengaliDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(bn.copy));
  assert.equal(JSON.stringify(draft.fictionalSample), JSON.stringify(bn.fictionalSample));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.fictionalSample));
  for (const key of ["released", "enabled", "flags", "mount", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["ideaHint", "evidenceRecordTitle", "title ", "__proto__", "constructor", "bn", "en", null, []]) {
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null });
  }
  assert.match(view, /const localeKeys = \["te","hi","en"\]/u);
  assert.doesNotMatch(view, /BusinessCostViewBengaliDraft|bn-cost-view\.js/u);
});
