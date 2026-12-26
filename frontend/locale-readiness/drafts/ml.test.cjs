"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const repo = path.resolve(__dirname, "..", "..", "..");
const pinned = (file) => execFileSync("git", [
  "show", `${revision}:frontend/open-business-intake/${file}`,
], { cwd: repo, encoding: "utf8" });
const app = pinned("app.js");
const html = pinned("index.html");
const copyBlock = app.match(/const copy = ({[\s\S]*?\n  });\r?\n  const examples/);
const exampleBlock = app.match(/const examples = (\[[\s\S]*?\n  \]);/);
assert.ok(copyBlock && exampleBlock, "review the pinned surface schema before updating the draft");
const originalCopy = vm.runInNewContext(`(${copyBlock[1]})`);
const originalExamples = vm.runInNewContext(`(${exampleBlock[1]})`);

const file = path.join(__dirname, "ml.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const ml = cjs.exports;
const malayalam = /\p{Script=Malayalam}/u;
const noDraftTokens = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && malayalam.test(text), label);
  assert.doesNotMatch(text, noDraftTokens, label);
  assert.doesNotMatch(text, /[A-Za-z]/u, label);
}

test("all 72 integrated intake keys have deliberate Malayalam text including all route states", () => {
  assert.equal(ml.sourceRevision, revision);
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.surface, "open-business-intake");
  assert.equal(ml.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(originalCopy).length, 72);
  assert.deepEqual(Object.keys(ml.copy).sort(), Object.keys(originalCopy).sort());
  for (const [key, previous] of Object.entries(originalCopy)) {
    const text = ml.copy[key];
    verifyString(text, key);
    assert.ok(!previous.includes(text), `unexpected source fallback at ${key}`);
  }
  for (const prefix of ["ask_", "evidence_", "step_"]) {
    assert.ok(Object.keys(ml.copy).some((key) => key.startsWith(prefix)), prefix);
  }
});

test("all DOM labels, assigned placeholders, five optional chips and no-script notice are covered", () => {
  const labels = [...new Set([...html.matchAll(/data-copy="([^"]+)"/g)].map((match) => match[1]))];
  const placeholders = [...new Set([...app.matchAll(/\.placeholder\s*=\s*T\('([^']+)'\)/g)]
    .map((match) => match[1]))].sort();
  assert.equal(labels.length, 27);
  assert.ok(labels.every((key) => Object.hasOwn(ml.copy, key)));
  assert.deepEqual(placeholders, ["businessPlaceholder", "buyerPlaceholder", "localityPlaceholder"]);
  for (const placeholder of placeholders) verifyString(ml.copy[placeholder], placeholder);
  assert.equal(originalExamples.length, 5);
  assert.equal(ml.examples.length, originalExamples.length);
  for (const [i, text] of ml.examples.entries()) {
    verifyString(text, `chip ${i}`);
    assert.ok(!originalExamples[i].includes(text), i);
  }
  assert.match(ml.examples[3], /കർഷകരിൽ.+സാധനങ്ങൾ വാങ്ങി വിൽക്കുക/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(ml.staticCopy.noScript, /JavaScript വേണം\./u);
  verifyString(ml.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("uncertainty, applicability, simulation and privacy guardrails remain explicit", () => {
  assert.match(ml.copy.privacy, /സാങ്കൽപ്പിക.+പേരോ ഫോൺ നമ്പറോ പൂർണ്ണ വിലാസമോ എഴുതരുത്/u);
  assert.match(ml.copy.boundary, /ഇന്റർനെറ്റിലേക്ക് ഒന്നും അയയ്ക്കില്ല.+തത്സമയ ഉപദേശമല്ല.+എഴുതിയത് മായും/u);
  assert.match(ml.copy.planningNote, /ആളുകൾ വാങ്ങുമെന്നതിന് ഇത് തെളിവല്ല/u);
  assert.match(ml.copy.evidenceNote, /വില.+ഓഫീസ്.+നിയമങ്ങൾ.+അർഹത.+പരിശോധിക്കാനാവില്ല/u);
  assert.match(ml.copy.skipped, /അറിയാത്തത് ഊഹിക്കില്ല/u);
  assert.match(ml.copy.quoteNewTab, /എഴുതിയതൊന്നും അവിടേക്ക് അയയ്ക്കില്ല/u);
  assert.match(ml.copy.evidence_dated_matching_local_quotes, /സാധനം.+യൂണിറ്റ്.+പ്രദേശം.+തീയതി/u);
  assert.match(ml.copy.step_list_setup_and_recurring_inputs_without_prices, /അറിയാത്ത വിലകൾ ഒഴിച്ചിടൂ/u);
  assert.match(ml.copy.step_write_one_order_from_request_to_delivery, /സാങ്കൽപ്പിക ഓർഡർ/u);
  assert.match(ml.copy.optionalDetails, /നിർബന്ധമില്ല/u);
  assert.match(ml.copy.scopeNote, /സുരക്ഷിതമായ മറ്റൊരു.+ചോദ്യം/u);
});

test("intake now distinguishes two optional locality roles and both isolated tab handoffs", () => {
  const labels = [...html.matchAll(/data-copy="([^"]+)"/g)].map((match) => match[1]);
  const added = ["customerPractice", "operatingLocality", "operationsHint", "operationsOpen", "sellingLocality"];
  for (const key of added) verifyString(ml.copy[key], key);
  assert.ok(added.filter((key) => key !== "customerPractice").every((key) => labels.includes(key)));
  assert.match(ml.copy.locality, /ഈ ചോദ്യം/u);
  assert.match(ml.copy.sellingLocality, /വിൽക്കുന്ന അല്ലെങ്കിൽ കൈമാറുന്ന.+അറിയാമെങ്കിൽ/u);
  assert.match(ml.copy.operatingLocality, /നിങ്ങൾ ജോലി ചെയ്യുന്ന.+അറിയാമെങ്കിൽ/u);
  assert.equal(new Set([ml.copy.locality, ml.copy.sellingLocality, ml.copy.operatingLocality]).size, 3);
  assert.match(ml.copy.operationsHint, /പരിശീലനം മാത്രമാണ്.+ഓർഡർ നൽകിയിട്ടില്ല.+കൈമാറിയിട്ടില്ല.+പണം അടച്ചിട്ടില്ല/u);
  assert.match(ml.copy.quoteNewTab, /പുതിയ ടാബിൽ തുറക്കും.+അയയ്ക്കില്ല/u);
  assert.match(app, /companion\('quote-handoff','quote-practice'/);
  assert.match(app, /companion\('customer-handoff','first-customer-practice'/);
  assert.match(app, /hint\.textContent=T\('quoteNewTab'\)/);
});

test("unrecognized keys never echo or invoke a cross-locale fallback", () => {
  for (const key of ["not_known", "ask_unexpected", "__proto__", "constructor", null, [], "language ", "te"]) {
    assert.deepEqual(ml.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(ml.lookup("unavailableTitle"), {
    status: "draft_text", text: ml.copy.unavailableTitle,
  });
  assert.deepEqual(ml.lookup("evidenceNote"), { status: "draft_text", text: ml.copy.evidenceNote });
});

test("classic-script lookup is review-only and the pinned picker remains unchanged", () => {
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessMalayalamDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(ml.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.examples)
    && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.doesNotMatch(html, /<option\s+value=["']ml["']/);
  assert.doesNotMatch(html, /drafts\/ml\.js/);
});
