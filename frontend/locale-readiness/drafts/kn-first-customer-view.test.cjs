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
assert.ok(copyBlock, "Expected the pinned reusable widget copy declaration");
const originalCopy = vm.runInNewContext(`(${copyBlock[1]})`);

const file = path.join(__dirname, "kn-first-customer-view.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const kn = cjs.exports;
const kannada = /\p{Script=Kannada}/u;
const noDraftTokens = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && kannada.test(text), label);
  assert.doesNotMatch(text, noDraftTokens, label);
  const localText = label === "a" || label === "b" ? text.replace(/\b[AB]\b/gu, "") : text;
  assert.doesNotMatch(localText, /[A-Za-z]|[\u0C00-\u0C7F\u0900-\u097F]/u, label);
}

test("all 54 exact pinned widget keys are Kannada text; this does not extend the host draft", () => {
  assert.equal(kn.sourceRevision, revision);
  assert.equal(kn.sourceFile, sourceFile);
  assert.equal(kn.surface, "first-customer-widget");
  assert.equal(kn.locale, "kn");
  assert.equal(kn.localeName, "ಕನ್ನಡ");
  assert.equal(kn.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(originalCopy).length, 54);
  assert.deepEqual(Object.keys(kn.copy).sort(), Object.keys(originalCopy).sort());
  for (const [key, previous] of Object.entries(originalCopy)) {
    verifyString(kn.copy[key], key);
    assert.ok(!previous.includes(kn.copy[key]), `unexpected source fallback: ${key}`);
  }
  assert.equal(Object.hasOwn(kn, "staticCopy"), false);
  assert.equal(Object.hasOwn(kn, "sample"), false);
});

test("all focused question names, choice/exception/fallback and outcome states have present copy", () => {
  const promptKeys = [...view.matchAll(/promptGroup\("([^"]+)"\)/g)].map((match) => match[1]);
  assert.deepEqual(promptKeys, ["comparison", "exception", "fallback"]);
  assert.match(view, /heading\.focus\(\)/);
  assert.match(view, /first-customer-practice-clear/);
  for (const key of [...promptKeys, "a", "b", "usual", "neither", "unsure", "example", "stop",
    "practise", "revise", "pause", "unknown", "stopped", "missed_handover", "unavailable_item",
    "out_of_scope", "cannot_finish", "refusal", "other", "stop_unavailable",
    "recheck_on_paper", "time_dry_run", "roleplay", "sketch"]) verifyString(kn.copy[key], key);
  assert.match(kn.copy.a, / A$/);
  assert.match(kn.copy.b, / B$/);
  assert.notEqual(kn.copy.usual, kn.copy.neither);
  assert.notEqual(kn.copy.unknown, kn.copy.practise);
  assert.notEqual(kn.copy.stop, kn.copy.stop_unavailable);
  assert.match(kn.copy.stopped, /ಅಳಿಸಲಾಗಿದೆ.+ಏನನ್ನೂ ಉಳಿಸಿಲ್ಲ/u);
});

test("copy keeps the mock buyer and all offer outcomes fictional and unresolved when appropriate", () => {
  const { copy } = kn;
  assert.match(copy.notice, /ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ.+ಮಾರಾಟ ನಡೆದಿಲ್ಲ.+ಬೇಡಿಕೆ ಇದೆ ಎಂದು ಖಚಿತವಾಗುವುದಿಲ್ಲ/u);
  assert.match(copy.start, /ಒಂದೇ ವಿಷಯ ಬದಲಿಸಿ/u);
  assert.match(copy.sample, /ಒಂದು ವಸ್ತು.+ಜಾಗ ಒಂದೇ.+ಎರಡು ಬೇರೆ ಸಮಯ.+ಕಲ್ಪಿತ ಗ್ರಾಹಕರು/u);
  assert.match(copy.usual, /ಮಾಮೂಲಿ ವಿಧಾನ/u);
  assert.match(copy.missing, /ಗೊತ್ತಿಲ್ಲದ ಒಂದು ವಿಷಯ.+ಕಲ್ಪಿತ ಉದಾಹರಣೆ/u);
  assert.match(copy.fallback, /ಹಣ ಖರ್ಚು ಮಾಡದೆ/u);
  assert.match(copy.practise, /ನಿಜವಾಗಿ ಮಾಡದೆ, ಅಭ್ಯಾಸ ಮಾತ್ರ/u);
  assert.match(copy.revise, /ಒಂದು ವಿಷಯ ಬದಲಿಸಿ/u);
  assert.match(copy.pause, /ಏನನ್ನೂ ಖರೀದಿಸಬೇಕಿಲ್ಲ/u);
  assert.match(copy.noAction, /ಸಂಪರ್ಕಿಸುವುದಿಲ್ಲ.+ಕಾಯ್ದಿರಿಸುವುದಿಲ್ಲ/u);
  assert.match(copy.noDetail, /ವೈಯಕ್ತಿಕ ಮಾಹಿತಿಯನ್ನೂ ಬರೆಯಬೇಡಿ/u);
});

test("lookup returns no fallback, inherited values, or arbitrary labels", () => {
  for (const key of [null, [], {}, "__proto__", "constructor", "prototype", "unknown ", "те", "hi", "hostOnly"]) {
    assert.deepEqual(kn.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(kn.lookup("unknown"), { status: "draft_text", text: kn.copy.unknown });
  assert.deepEqual(kn.lookup("fallback"), { status: "draft_text", text: kn.copy.fallback });
  assert.equal(Object.hasOwn(kn.copy, "__proto__"), false);
});

test("classic-script review export is inert and the pinned runtime has no Kannada activation", () => {
  const globals = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessKannadaFirstCustomerViewDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(kn.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["mount", "project", "hostReady", "released", "enabled", "flags", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.doesNotMatch(view + index, /OpenBusinessKannadaFirstCustomerViewDraft|drafts\/kn-first-customer-view\.js|<option value="kn"/);
});
