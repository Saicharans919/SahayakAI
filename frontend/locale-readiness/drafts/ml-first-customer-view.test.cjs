"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const sourceFile = "frontend/first-customer-practice/view.js";
const repo = path.resolve(__dirname, "..", "..", "..");
const fromPinned = (file) => execFileSync("git", ["show", `${revision}:${file}`],
  { cwd: repo, encoding: "utf8" });
const view = fromPinned(sourceFile);
const index = fromPinned("frontend/first-customer-practice/index.html");
const copyBlock = view.match(/const copy = Object\.freeze\(({[\s\S]*?\n  })\);\r?\n\r?\n  const status/);
assert.ok(copyBlock, "Expected the exact pinned widget copy declaration");
const originalCopy = vm.runInNewContext(`(${copyBlock[1]})`);

const file = path.join(__dirname, "ml-first-customer-view.js");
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
  const localText = label === "a" || label === "b" ? text.replace(/\b[AB]\b/gu, "") : text;
  assert.doesNotMatch(localText, /[A-Za-z]|[\u0C00-\u0C7F\u0900-\u097F]/u, label);
}

test("all 54 pinned reusable widget keys have Malayalam text, with no host-scope claim", () => {
  assert.equal(ml.sourceRevision, revision);
  assert.equal(ml.sourceFile, sourceFile);
  assert.equal(ml.surface, "first-customer-widget");
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(originalCopy).length, 54);
  assert.deepEqual(Object.keys(ml.copy).sort(), Object.keys(originalCopy).sort());
  for (const [key, previous] of Object.entries(originalCopy)) {
    verifyString(ml.copy[key], key);
    assert.ok(!previous.includes(ml.copy[key]), `unexpected source fallback: ${key}`);
  }
  assert.equal(Object.hasOwn(ml, "staticCopy"), false);
  assert.equal(Object.hasOwn(ml, "sample"), false);
});

test("the pinned focus questions, A/B/neutral choices, failure and recovery states have named copy", () => {
  const promptKeys = [...view.matchAll(/promptGroup\("([^"]+)"\)/g)].map((match) => match[1]);
  assert.deepEqual(promptKeys, ["comparison", "exception", "fallback"]);
  assert.match(view, /heading\.focus\(\)/);
  assert.match(view, /first-customer-practice-clear/);
  for (const key of [...promptKeys, "a", "b", "usual", "neither", "unsure", "example", "stop",
    "practise", "revise", "pause", "unknown", "stopped", "missed_handover", "unavailable_item",
    "out_of_scope", "cannot_finish", "refusal", "other", "stop_unavailable",
    "recheck_on_paper", "time_dry_run", "roleplay", "sketch"]) verifyString(ml.copy[key], key);
  assert.match(ml.copy.a, / A$/);
  assert.match(ml.copy.b, / B$/);
  assert.notEqual(ml.copy.usual, ml.copy.neither);
  assert.notEqual(ml.copy.unknown, ml.copy.practise);
  assert.notEqual(ml.copy.stop, ml.copy.stop_unavailable);
  assert.match(ml.copy.stopped, /മായ്ച്ചു.+ഒന്നും സൂക്ഷിച്ചിട്ടില്ല/u);
});

test("one change and no spend, demand, booking, contact or payment from fiction remain explicit", () => {
  const { copy } = ml;
  assert.match(copy.notice, /സാങ്കൽപ്പിക പരിശീലനം മാത്രം.+വിൽപ്പന നടന്നിട്ടില്ല.+തെളിവല്ല/u);
  assert.match(copy.start, /ഒരു കാര്യം മാത്രം മാറ്റൂ/u);
  assert.match(copy.sample, /ഒരു സാധനം.+ഒരേ സ്ഥലം.+രണ്ട് വ്യത്യസ്ത സമയങ്ങൾ.+സാങ്കൽപ്പിക ഉപഭോക്താവിന്/u);
  assert.match(copy.usual, /ചെയ്യാറുള്ള രീതി/u);
  assert.match(copy.unknown, /വേണ്ടത്ര വിവരം അറിയില്ല/u);
  assert.match(copy.missing, /അറിയാത്ത ഒരു കാര്യം.+സാങ്കൽപ്പിക ഉദാഹരണം/u);
  assert.match(copy.fallback, /പണം ചെലവാക്കാതെ/u);
  assert.match(copy.practise, /യഥാർഥത്തിൽ ചെയ്യാതെ, പരിശീലിക്കുക മാത്രം/u);
  assert.match(copy.revise, /ഒരു കാര്യം മാറ്റി/u);
  assert.match(copy.pause, /ഒന്നും വാങ്ങുകയോ ഏർപ്പാടാക്കുകയോ വേണ്ട/u);
  assert.match(copy.noAction, /അയയ്ക്കുകയോ ബുക്ക് ചെയ്യുകയോ പണം നൽകുകയോ ആരുമായും ബന്ധപ്പെടുകയോ ചെയ്യില്ല/u);
  assert.match(copy.noDetail, /സ്വകാര്യ വിവരങ്ങൾ എഴുതരുത്/u);
});

test("lookup never echoes or falls back for unknown, malformed or prototype keys", () => {
  for (const key of [null, [], {}, "__proto__", "constructor", "prototype", "unknown ", "kn", "hi", "hostOnly"]) {
    assert.deepEqual(ml.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(ml.lookup("unknown"), { status: "draft_text", text: ml.copy.unknown });
  assert.deepEqual(ml.lookup("fallback"), { status: "draft_text", text: ml.copy.fallback });
  assert.equal(Object.hasOwn(ml.copy, "__proto__"), false);
});

test("classic-script review export is inert, has no readiness flags, and is not active in the pin", () => {
  const globals = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessMalayalamFirstCustomerViewDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(ml.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["mount", "project", "hostReady", "released", "enabled", "flags", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.doesNotMatch(view + index, /OpenBusinessMalayalamFirstCustomerViewDraft|drafts\/ml-first-customer-view\.js|<option value="ml"/);
});
