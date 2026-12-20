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
assert.ok(literal, "Expected the pinned cost shell copy declaration");
const pinnedCopy = vm.runInNewContext(`(${literal[1]})`);

const file = path.join(__dirname, "ml-cost-shell.js");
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
  assert.doesNotMatch(text, /[A-Za-z]|[\u0C00-\u0C7F\u0900-\u097F]/u, label);
}

test("all and only the pinned cost host's 23 keys have Malayalam copy", () => {
  assert.equal(ml.sourceRevision, revision);
  assert.equal(ml.sourceFile, appPath);
  assert.equal(ml.markupFile, markupPath);
  assert.equal(ml.surface, "business-cost-shell");
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(pinnedCopy).length, 23);
  assert.deepEqual(Object.keys(ml.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, prior] of Object.entries(pinnedCopy)) {
    verifyString(ml.copy[key], key);
    assert.ok(!prior.includes(ml.copy[key]), `Unexpected source fallback: ${key}`);
  }
});

test("all 15 HTML markers, idea placeholder, static title and no-script copy are present", () => {
  const labels = [...new Set([...markup.matchAll(/data-t="([^"]+)"/g)].map(match => match[1]))].sort();
  assert.deepEqual(labels, [
    "edit", "example", "idea", "ideaHelp", "language", "limits", "notice", "offline",
    "privacy", "reset", "start", "tag", "title", "workHint", "workTitle",
  ]);
  for (const key of labels) verifyString(ml.copy[key], key);
  assert.match(app, /idea\.placeholder = T\('ideaHint'\)/);
  assert.match(markup, /id="business-idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(markup, /<title>SahayakAI<\/title>/);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('tag'\)/);
  assert.equal(ml.staticCopy.documentTitle, "SahayakAI | " + ml.copy.tag);
  assert.match(markup, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(ml.staticCopy.noScript, /JavaScript വേണം\./u);
  verifyString(ml.staticCopy.noScript.replace("JavaScript", ""), "no-script");
});

test("fictional sample, unknown versus zero, safety, reset and host-only boundaries remain explicit", () => {
  assert.match(ml.copy.notice, /സാങ്കൽപ്പിക പരിശീലനം മാത്രം.+യഥാർഥ വിലയോ ചെലവോ ബില്ലോ അല്ല/u);
  assert.match(ml.copy.workHint, /വില അറിയില്ലെങ്കിൽ ഒഴിച്ചിടൂ.+പൂജ്യമെന്നല്ല/u);
  assert.match(ml.copy.exampleIdea, /ചെറിയ പരിപാടികൾക്ക്.+ബോർഡുകൾ വാടകയ്ക്ക്/u);
  assert.match(ml.copy.needed, /സാങ്കൽപ്പിക ആശയം.+വേണമെങ്കിൽ ഉദാഹരണം/u);
  assert.match(ml.copy.privacy, /സാങ്കൽപ്പിക.+പേരോ ഫോൺ നമ്പറോ പൂർണ്ണ വിലാസമോ അക്കൗണ്ട് വിവരമോ എഴുതരുത്/u);
  assert.match(ml.copy.limits, /സൂക്ഷിക്കുകയോ അയയ്ക്കുകയോ പണം നൽകുകയോ ചെയ്യില്ല.+വിവരങ്ങൾ മായും/u);
  assert.match(ml.copy.private, /വിവരം മായ്ച്ചു.+അക്കൗണ്ട് വിവരമോ ഇല്ലാതെ/u);
  assert.match(ml.copy.cleared, /മായ്ച്ചു.+ഒന്നും സൂക്ഷിച്ചിട്ടില്ല/u);
  assert.match(ml.copy.edited, /മുമ്പത്തെ പരിശീലനത്തിലെ ചെലവ് വിവരങ്ങൾ മായ്ച്ചു/u);
  for (const key of ["funds", "openFunds", "fundsZero", "cashAmount", "numberRupees", "chooseQuote"]) {
    assert.equal(Object.hasOwn(ml.copy, key), false, key);
  }
  assert.match(markup, /cost-view\.js/);
  assert.match(app, /BusinessCostPracticeView/);
});

test("unknown and prototype keys never echo or use another locale", () => {
  for (const key of [null, {}, [], "__proto__", "constructor", "tag ", "kn", "unknownKey"]) {
    assert.deepEqual(ml.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(ml.lookup("workHint"), { status: "draft_text", text: ml.copy.workHint });
  assert.deepEqual(ml.lookup("notice"), { status: "draft_text", text: ml.copy.notice });
});

test("classic-script draft export is inert and not attached to the pinned picker", () => {
  const globals = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessMalayalamCostShellDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(ml.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["mount", "released", "enabled", "flags", "costViewReady", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.match(app, /const locales = \['te','hi','en'\]/);
  assert.doesNotMatch(app + markup, /OpenBusinessMalayalamCostShellDraft|drafts\/ml-cost-shell\.js|<option value="ml"/);
});
