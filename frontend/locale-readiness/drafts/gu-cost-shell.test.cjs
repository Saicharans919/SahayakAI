"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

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
  assert.equal(revision, wave9);
  assert.ok([appPath, markupPath, viewPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const app = pinned(wave9, appPath);
const html = pinned(wave9, markupPath);
const costView = pinned(wave9, viewPath);
const original = readCopy(app);
const file = path.join(__dirname, "gu-cost-shell.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const gu = cjs.exports;
const gujarati = /\p{Script=Gujarati}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && gujarati.test(text), label);
  assert.ok([...text].filter(char => /\p{Letter}/u.test(char)).every(char => gujarati.test(char)), label);
  assert.doesNotMatch(text, placeholder, label);
}

test("all and only 23 Wave 9 cost host keys are translated", () => {
  assert.equal(gu.sourceRevision, wave9);
  assert.equal(gu.sourceFile, appPath);
  assert.equal(gu.markupFile, markupPath);
  assert.equal(gu.surface, "business-cost-shell");
  assert.equal(gu.scope, "wave9_business_cost_host_only");
  assert.equal(gu.separateDraftScope, "business-cost-view");
  assert.equal(gu.locale, "gu");
  assert.equal(gu.localeName, "ગુજરાતી");
  assert.equal(gu.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 23);
  assert.deepEqual(Object.keys(gu.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, labels] of Object.entries(original)) {
    const text = gu.copy[key];
    verifyString(text, key);
    assert.ok(!Object.values(labels).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(gu.lookup(key), { status: "draft_text", text });
  }
});

test("15 markup labels, idea placeholder, status and static strings resolve in the pinned host", () => {
  const labels = [...new Set([...html.matchAll(/data-t="([^"]+)"/gu)].map(match => match[1]))].sort();
  assert.deepEqual(labels, [
    "edit", "example", "idea", "ideaHelp", "language", "limits", "notice", "offline",
    "privacy", "reset", "start", "tag", "title", "workHint", "workTitle",
  ]);
  for (const key of labels) verifyString(gu.copy[key], key);
  assert.match(html, /id="business-idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(html, /id="form-error" role="alert"/u);
  assert.match(html, /id="announcement"[^>]*role="status" aria-live="polite"/u);
  assert.match(app, /idea\.placeholder = T\('ideaHint'\)/u);
  verifyString(gu.copy.ideaHint, "ideaHint");
  assert.match(html, /<title>SahayakAI<\/title>/u);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('tag'\)/u);
  assert.equal(gu.staticCopy.documentTitle, "SahayakAI | " + gu.copy.tag);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(gu.staticCopy.noScript, /JavaScript ચાલુ હોવું/u);
  verifyString(gu.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("example and host state distinguish fictional costs, blank versus zero, privacy, and local matched scope", () => {
  const c = gu.copy;
  assert.match(c.notice, /ફક્ત કલ્પિત પ્રેક્ટિસ.+સાચા ભાવ, ખરેખર થયેલો ખર્ચ કે બિલ નથી/u);
  assert.match(c.workHint, /ભાવ ખબર ન હોય તો જગ્યા ખાલી રાખો.+ખાલી એટલે શૂન્ય નહીં/u);
  assert.match(c.workHint, /વસ્તુ, માપનું એકમ, માત્રા અને માલ પહોંચાડવાનો વિસ્તાર મેળ ખાતાં હોય એવું કલ્પિત ભાવપત્રક/u);
  assert.match(c.ideaHelp, /તમારા શબ્દોમાં લખો.+કોઈ પણ કલ્પિત ધંધો ચાલશે/u);
  assert.match(c.exampleIdea, /નાના કાર્યક્રમો માટે પ્રદર્શનનાં બોર્ડ ભાડે આપવાં/u);
  assert.match(c.needed, /કલ્પિત ધંધાનો વિચાર.+ઇચ્છો તો ઉદાહરણ/u);
  assert.match(c.privacy, /ફક્ત કલ્પિત વિગતો.+નામ, ફોન નંબર, પૂરું સરનામું કે ખાતાની માહિતી ન લખો/u);
  assert.match(c.limits, /કંઈ સાચવાતું નથી.+મોકલાતું નથી.+પૈસા ચૂકવાતા નથી.+રિફ્રેશ કરશો ત્યારે પ્રેક્ટિસની વિગતો ભૂંસાઈ જશે/u);
  assert.match(c.private, /એ વિગત ભૂંસી છે.+ખાતાની વિગતો વગર ફરી અજમાવો/u);
  assert.match(c.cleared, /વિગતો ભૂંસી દીધી છે.+કંઈ સાચવી રાખ્યું નથી/u);
  assert.match(c.edited, /પહેલાની પ્રેક્ટિસના ખર્ચ ભૂંસી દીધા છે/u);
  assert.match(app, /const value = example \? T\('exampleIdea'\) : idea\.value/u);
  assert.match(app, /fictional:true, language, context:\{idea:value\}, example/u);
  assert.match(app, /id\('work-title'\)\.focus\(\)/u);
  assert.match(app, /reset\(\{ clearIdea:false, message:'edited' \}\)/u);
});

test("optional business cash and an editable estimate remain downstream, not host copy", () => {
  for (const key of ["firstCycle", "funds", "openFunds", "fundsZero", "fundsUnknown", "cashAmount", "numberRupees", "chooseQuote"]) {
    assert.equal(Object.hasOwn(gu.copy, key), false, key);
    assert.deepEqual(gu.lookup(key), { status:"unavailable", text:null }, key);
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
  const draft = sandbox.OpenBusinessGujaratiCostShellDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessGujaratiCostShellDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(gu.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "mount", "costViewReady", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["host", "tag ", "__proto__", "constructor", "gu", "en", null, []])
    assert.deepEqual(gu.lookup(key), { status:"unavailable", text:null });
  assert.match(app, /const locales = \['te','hi','en'\]/u);
  assert.doesNotMatch(app + html, /OpenBusinessGujaratiCostShellDraft|drafts\/gu-cost-shell\.js|<option value="gu"/u);
});
