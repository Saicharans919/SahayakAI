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
const costView = pinned(wave9, viewPath);
const original = readCopy(app);
const file = path.join(__dirname, "mr-cost-shell.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const mr = cjs.exports;
const deva = /\p{Script=Devanagari}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && deva.test(text), label);
  assert.doesNotMatch(text, /[A-Za-z]/u, label);
  assert.doesNotMatch(text, placeholder, label);
}

test("all and only 23 Wave 9 cost host keys are translated, and the pinned cost host is unchanged since Wave 8", () => {
  assert.equal(mr.sourceRevision, wave9);
  assert.equal(mr.sourceFile, appPath);
  assert.equal(mr.markupFile, markupPath);
  assert.equal(mr.surface, "business-cost-shell");
  assert.equal(mr.scope, "wave9_business_cost_host_only");
  assert.equal(mr.separateDraftScope, "business-cost-view");
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.status, "unreviewed_copy_draft");
  assert.equal(app, pinned(wave8, appPath));
  assert.equal(html, pinned(wave8, markupPath));
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 23);
  assert.deepEqual(Object.keys(mr.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, labels] of Object.entries(original)) {
    const text = mr.copy[key];
    verifyString(text, key);
    if (key === "language") assert.equal(text, "भाषा"); // Ordinary Marathi, also spelled identically in Hindi.
    else assert.ok(!Object.values(labels).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text });
  }
});

test("15 markup labels, idea placeholder, status and static strings resolve in the pinned host", () => {
  const labels = [...new Set([...html.matchAll(/data-t="([^"]+)"/gu)].map(match => match[1]))].sort();
  assert.deepEqual(labels, [
    "edit", "example", "idea", "ideaHelp", "language", "limits", "notice", "offline",
    "privacy", "reset", "start", "tag", "title", "workHint", "workTitle",
  ]);
  for (const key of labels) verifyString(mr.copy[key], key);
  assert.match(html, /id="business-idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(html, /id="form-error" role="alert"/u);
  assert.match(html, /id="announcement"[^>]*role="status" aria-live="polite"/u);
  assert.match(app, /idea\.placeholder = T\('ideaHint'\)/u);
  verifyString(mr.copy.ideaHint, "ideaHint");
  assert.match(html, /<title>SahayakAI<\/title>/u);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('tag'\)/u);
  assert.equal(mr.staticCopy.documentTitle, "SahayakAI | " + mr.copy.tag);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(mr.staticCopy.noScript, /JavaScript चालू असणं/u);
  verifyString(mr.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("example and host state distinguish fictional costs, blank versus zero, privacy, and local matched scope", () => {
  const c = mr.copy;
  assert.match(c.notice, /फक्त काल्पनिक सराव.+खरे दर, झालेले खर्च किंवा बिलं नाहीत/u);
  assert.match(c.workHint, /दर माहीत नसेल तर रकाना रिकामा ठेवा.+रिकामा म्हणजे शून्य नाही/u);
  assert.match(c.workHint, /वस्तू, मापाचं एकक, प्रमाण आणि माल पोचवायचा भाग जुळत असलेलं काल्पनिक दरपत्रक/u);
  assert.match(c.ideaHelp, /तुमच्या शब्दांत लिहा.+कोणताही काल्पनिक व्यवसाय चालेल/u);
  assert.match(c.exampleIdea, /छोट्या कार्यक्रमांसाठी प्रदर्शनाचे फलक भाड्याने देणं/u);
  assert.match(c.needed, /काल्पनिक व्यवसायाची कल्पना.+हवं असल्यास उदाहरण/u);
  assert.match(c.privacy, /फक्त काल्पनिक तपशील.+नाव, फोन नंबर, पूर्ण पत्ता किंवा खात्याची माहिती लिहू नका/u);
  assert.match(c.limits, /काहीही जतन केलं जात नाही.+पाठवलं जात नाही.+पैसेही दिले जात नाहीत.+रिफ्रेश केलं की सरावातले तपशील मिटतात/u);
  assert.match(c.private, /तो तपशील मिटवला.+खात्याचा तपशील न देता पुन्हा प्रयत्न करा/u);
  assert.match(c.cleared, /तपशील मिटवले.+काहीही जतन केलेलं नाही/u);
  assert.match(c.edited, /आधीच्या सरावातले खर्च मिटवले/u);
  assert.match(app, /const value = example \? T\('exampleIdea'\) : idea\.value/u);
  assert.match(app, /fictional:true, language, context:\{idea:value\}, example/u);
  assert.match(app, /id\('work-title'\)\.focus\(\)/u);
  assert.match(app, /reset\(\{ clearIdea:false, message:'edited' \}\)/u);
});

test("optional business cash and an editable estimate remain downstream, not host copy", () => {
  for (const key of ["firstCycle", "funds", "openFunds", "fundsZero", "fundsUnknown", "cashAmount", "numberRupees", "chooseQuote"]) {
    assert.equal(Object.hasOwn(mr.copy, key), false, key);
    assert.deepEqual(mr.lookup(key), { status:"unavailable", text:null }, key);
  }
  assert.match(html, /src="cost-view\.js"/u);
  assert.match(app, /BusinessCostPracticeView\.mount/u);
  assert.match(costView, /const complete=draft\?\.status==="complete"&&!stale/u);
  assert.match(costView, /if \(complete\) \{[\s\S]{1,280}renderFunds\(\)[\s\S]{1,80}else p\.append\(note\("needed"\)\)/u);
  assert.match(costView, /if \(!draft\|\|draft\.status!=="complete"\|\|stale\)return/u);
  assert.match(costView, /compareBusinessCash\(\{draft,optedIn:true,cashPaise:parsed\.value\}\)/u);
});

test("review export is inert with no readiness flags, fallback or pinned picker option", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMarathiCostShellDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMarathiCostShellDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "mount", "costViewReady", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["host", "tag ", "__proto__", "constructor", "mr", "en", null, []])
    assert.deepEqual(mr.lookup(key), { status:"unavailable", text:null });
  assert.match(app, /const locales = \['te','hi','en'\]/u);
  assert.doesNotMatch(app + html, /OpenBusinessMarathiCostShellDraft|drafts\/mr-cost-shell\.js|<option value="mr"/u);
});
