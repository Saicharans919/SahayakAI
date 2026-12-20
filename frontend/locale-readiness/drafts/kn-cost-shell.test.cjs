"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const appPath = "frontend/business-cost-practice/app.js";
const markupPath = "frontend/business-cost-practice/index.html";
const repo = path.resolve(__dirname, "..", "..", "..");
const fromPinned = file => execFileSync("git", ["show", `${revision}:${file}`],
  { cwd: repo, encoding: "utf8" });
const app = fromPinned(appPath);
const markup = fromPinned(markupPath);
const literal = app.match(/const copy\s*=\s*({[\s\S]*?\n  });\r?\n  const id/);
assert.ok(literal, "Expected the exact pinned cost shell copy declaration");
const pinnedCopy = vm.runInNewContext(`(${literal[1]})`);

const file = path.join(__dirname, "kn-cost-shell.js");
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
  assert.doesNotMatch(text, /[A-Za-z]|[\u0C00-\u0C7F\u0900-\u097F]/u, label);
}

test("all and only the pinned cost host's 23 keys have Kannada copy", () => {
  assert.equal(kn.sourceRevision, revision);
  assert.equal(kn.sourceFile, appPath);
  assert.equal(kn.markupFile, markupPath);
  assert.equal(kn.surface, "business-cost-shell");
  assert.equal(kn.locale, "kn");
  assert.equal(kn.localeName, "ಕನ್ನಡ");
  assert.equal(kn.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(pinnedCopy).length, 23);
  assert.deepEqual(Object.keys(kn.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, prior] of Object.entries(pinnedCopy)) {
    verifyString(kn.copy[key], key);
    assert.ok(!prior.includes(kn.copy[key]), `Unexpected source fallback: ${key}`);
  }
});

test("exact 15 marked HTML bindings, idea placeholder, static title and no-script text", () => {
  const labels = [...new Set([...markup.matchAll(/data-t="([^"]+)"/g)].map(match => match[1]))].sort();
  assert.deepEqual(labels, [
    "edit", "example", "idea", "ideaHelp", "language", "limits", "notice", "offline",
    "privacy", "reset", "start", "tag", "title", "workHint", "workTitle",
  ]);
  for (const key of labels) verifyString(kn.copy[key], key);
  assert.match(app, /idea\.placeholder = T\('ideaHint'\)/);
  assert.match(markup, /id="business-idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(markup, /<title>SahayakAI<\/title>/);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('tag'\)/);
  assert.equal(kn.staticCopy.documentTitle, "SahayakAI | " + kn.copy.tag);
  assert.match(markup, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(kn.staticCopy.noScript, /JavaScript ಬೇಕು\./u);
  verifyString(kn.staticCopy.noScript.replace("JavaScript", ""), "no-script");
});

test("fictional sample, missing prices, safe clear and narrower host scope remain explicit", () => {
  assert.match(kn.copy.notice, /ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ.+ನಿಜವಾದ ಬೆಲೆಗಳು, ಖರ್ಚುಗಳು ಅಥವಾ ಬಿಲ್‌ಗಳಲ್ಲ/u);
  assert.match(kn.copy.workHint, /ಗೊತ್ತಿಲ್ಲದಿದ್ದರೆ ಖಾಲಿ ಬಿಡಿ.+ಶೂನ್ಯ ಅಲ್ಲ/u);
  assert.match(kn.copy.exampleIdea, /ಚಿಕ್ಕ ಕಾರ್ಯಕ್ರಮಗಳಿಗೆ.+ಫಲಕಗಳನ್ನು ಬಾಡಿಗೆಗೆ/u);
  assert.match(kn.copy.needed, /ಕಲ್ಪಿತ.+ಅಥವಾ ಬೇಕಿದ್ದರೆ ಉದಾಹರಣೆ/u);
  assert.match(kn.copy.privacy, /ಕಲ್ಪಿತ.+ಹೆಸರು.+ಫೋನ್ ಸಂಖ್ಯೆ.+ಪೂರ್ಣ ವಿಳಾಸ.+ಖಾತೆ ವಿವರಗಳನ್ನು ಬರೆಯಬೇಡಿ/u);
  assert.match(kn.copy.limits, /ಏನನ್ನೂ ಉಳಿಸುವುದಿಲ್ಲ, ಕಳುಹಿಸುವುದಿಲ್ಲ ಅಥವಾ ಹಣ ಪಾವತಿಸುವುದಿಲ್ಲ.+ವಿವರಗಳು ಅಳಿಯುತ್ತವೆ/u);
  assert.match(kn.copy.private, /ವಿವರವನ್ನು ಅಳಿಸಲಾಗಿದೆ.+ಖಾತೆ ವಿವರ ಇಲ್ಲದೆ/u);
  assert.match(kn.copy.cleared, /ಅಳಿಸಲಾಗಿದೆ.+ಏನನ್ನೂ ಉಳಿಸಿಲ್ಲ/u);
  assert.match(kn.copy.edited, /ಹಿಂದಿನ ಅಭ್ಯಾಸದ ಖರ್ಚಿನ ವಿವರಗಳನ್ನು ಅಳಿಸಲಾಗಿದೆ/u);
  // Estimate, optional cash and number logic are owned by cost-view; do not
  // let this shell draft invent copy or suggest a budget gate.
  for (const key of ["funds", "openFunds", "fundsZero", "cashAmount", "numberRupees", "chooseQuote"]) {
    assert.equal(Object.hasOwn(kn.copy, key), false, key);
  }
  assert.match(markup, /cost-view\.js/);
  assert.match(app, /BusinessCostPracticeView/);
});

test("unknown keys, including inherited keys, never select a language fallback", () => {
  for (const key of [null, {}, [], "__proto__", "constructor", "tag ", "ml", "unknownKey"]) {
    assert.deepEqual(kn.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(kn.lookup("workHint"), { status: "draft_text", text: kn.copy.workHint });
  assert.deepEqual(kn.lookup("notice"), { status: "draft_text", text: kn.copy.notice });
});

test("classic-script review export is inert; neither it nor the pin activates a locale", () => {
  const globals = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessKannadaCostShellDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(kn.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["mount", "released", "enabled", "flags", "costViewReady", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.match(app, /const locales = \['te','hi','en'\]/);
  assert.doesNotMatch(app + markup, /OpenBusinessKannadaCostShellDraft|drafts\/kn-cost-shell\.js|<option value="kn"/);
});
