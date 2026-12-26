"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const viewPath = "frontend/first-customer-practice/view.js";
const htmlPath = "frontend/first-customer-practice/index.html";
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
  assert.ok([viewPath, htmlPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const view = pinned(viewPath);
const html = pinned(htmlPath);
const original = readCopy(view);
const filename = path.join(__dirname, "mr-first-customer-view.js");
const source = fs.readFileSync(filename, "utf8");
function commonJS(script, name) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: name })(cjs);
  return cjs.exports;
}
const mr = commonJS(source, filename);
const deva = /\p{Script=Devanagari}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all and only 54 pinned widget keys have standalone Marathi draft copy", () => {
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.sourceRevision, revision);
  assert.equal(mr.sourceFile, viewPath);
  assert.equal(mr.surface, "first-customer-widget");
  assert.equal(mr.scope, "wave9_first_customer_reusable_view_only");
  assert.equal(mr.separateDraftScope, "first-customer-shell");
  assert.equal(mr.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 54);
  assert.deepEqual(Object.keys(mr.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, before] of Object.entries(original)) {
    const text = mr.copy[key];
    assert.equal(typeof text, "string", key);
    assert.ok(text.trim() && deva.test(text), key);
    assert.doesNotMatch(text, placeholder, key);
    assert.doesNotMatch(["a", "b"].includes(key) ? text.replace(/\b[AB]\b/gu, "") : text, /[A-Za-z]/u, key);
    assert.ok(!Object.values(before).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text });
  }
  assert.equal(Object.hasOwn(mr, "staticCopy"), false, "static markup belongs to the host");
});

test("one changed factor, optional example, A/B, usual, neither and hesitation remain distinct", () => {
  const c = mr.copy;
  assert.match(c.start, /गेल्या वेळी त्यांनी काय केलं.+वस्तू किंवा सेवा तीच ठेवा आणि एकच गोष्ट बदला/u);
  assert.match(c.sample, /एकच वस्तू, घेण्याचं एकच ठिकाण आणि दोन वेगवेगळ्या वेळा.+काल्पनिक ग्राहक संध्याकाळी सहानंतरच/u);
  assert.match(c.example, /काल्पनिक उदाहरण/u);
  assert.match(c.a, / A$/u);
  assert.match(c.b, / B$/u);
  assert.match(c.usual, /नेहमीची पद्धत तशीच ठेवा/u);
  assert.match(c.neither, /दोन्ही पर्याय जुळत नाहीत/u);
  assert.match(c.unsure, /अजून खात्री नाही/u);
  assert.equal(new Set([c.a, c.b, c.usual, c.neither, c.unsure]).size, 5);
  assert.match(c.price, /फक्त उदाहरणापुरती किंमत/u);
  assert.notEqual(c.lead, c.later);
  assert.notEqual(c.smaller, c.larger);
  assert.notEqual(c.pointOne, c.pointTwo);
  assert.notEqual(c.pickup, c.delivery);
  assert.doesNotMatch(c.comparison, /विक्री झाली|मागणी आहे/u);
  assert.match(view, /button\(t\("usual"\), "usual", choose\("usual"\), choices\)/u);
  assert.match(view, /button\(t\("neither"\), "neither", choose\("neither"\), choices\)/u);
  assert.match(view, /button\(t\("unsure"\), "not_sure", choose\("not_sure"\), choices\)/u);
});

test("unknown, pause, review, exception review, clear, and no external effect are explicit", () => {
  const c = mr.copy;
  assert.match(c.notice, /फक्त काल्पनिक सराव.+विक्री झालेली नाही.+मागणी आहे याचाही हा पुरावा नाही/u);
  assert.match(c.unknown, /पुरेशी माहिती नाही/u);
  assert.match(c.missing, /माहीत नसलेली एक गोष्ट.+काल्पनिक उदाहरण/u);
  assert.match(c.practise, /काल्पनिक उदाहरणात पर्याय जुळतो.+प्रत्यक्षात न करता फक्त सराव/u);
  assert.match(c.revise, /एक गोष्ट बदला आणि पुन्हा तुलना/u);
  assert.match(c.pause, /थांबू शकता.+विकत घेण्याची किंवा त्याची व्यवस्था करण्याची गरज नाही/u);
  assert.match(c.stop, /थांबा आणि तपशील मिटवा/u);
  assert.match(c.stopped, /तपशील मिटवले.+काहीही जतन केलेलं नाही/u);
  assert.notEqual(c.stop, c.stop_unavailable);
  assert.notEqual(c.pause, c.unknown);
  assert.notEqual(c.neither, c.unknown);
  assert.match(c.fallback, /पैसे खर्च न करता/u);
  assert.match(c.refusal, /त्यांनी नकार दिला/u);
  assert.match(c.missed_handover, /घ्यायला वेळेत आले नाहीत/u);
  assert.match(c.unavailable_item, /उपलब्ध नाही/u);
  assert.match(c.out_of_scope, /वेगळं काम/u);
  assert.match(c.cannot_finish, /वेळेत पूर्ण करता येणार नाही/u);
  assert.match(c.noDetail, /नाव नसलेलं उदाहरण.+वैयक्तिक माहिती लिहू नका/u);
  assert.match(c.noAction, /फक्त सराव.+पाठवलं किंवा बुक केलं जात नाही.+संपर्क साधला जात नाही आणि पैसेही दिले जात नाहीत/u);
});

test("pinned pure projection distinguishes no response, pause, valid fictional fit and refused action", () => {
  const { project } = commonJS(view, viewPath);
  // Projection only: do not mount the workflow, alter the picker or inject this draft.
  const base = { fictional:true, evidence:"none", comparison:{ variable:"time", a:"17:00", b:"18:30" } };
  const unopened = project({ ...base, status:"unknown", reason:"no_mock_response" }, { lang:"en" });
  assert.equal(unopened.hasComparison, true);
  assert.equal(unopened.decision, "unknown");
  assert.equal(unopened.reason, "no_mock_response");
  assert.equal(unopened.guidance, "");
  const pause = project({ ...base, status:"pause", reason:"keep_usual_or_neither" }, { lang:"en" });
  assert.equal(pause.decision, "pause");
  assert.equal(pause.reason, "keep_usual_or_neither");
  assert.notEqual(pause.resultText, unopened.resultText);
  const good = project({ ...base, status:"practise", reason:"fictional_example_fits" }, { lang:"en" });
  assert.equal(good.decision, "practise");
  assert.equal(project({ ...base, status:"practise", reason:"other" }).decision, "unknown");
  const refused = project({ ...base, status:"pause", reason:"prohibited_action" }, { lang:"en" });
  assert.equal(refused.reason, "prohibited_action");
  assert.equal(refused.guidance, "You can only rehearse here. Nothing is sent or booked.");
  const real = project({ ...base, fictional:false, status:"practise", reason:"fictional_example_fits" });
  assert.equal(real.decision, "unknown");
  assert.equal(real.hasComparison, false);
  const price = project({
    ...base, comparison:{ variable:"price", a:"₹45", b:"₹60" }, status:"unknown", reason:"no_mock_response",
  }, { lang:"en" });
  assert.deepEqual(price.options.map(entry => entry.text), ["Option A", "Option B"]);
});

test("keyboard headings, stale revision guards and payload-free clear stay within the widget; export is inert", () => {
  const groupKeys = [...view.matchAll(/promptGroup\("([^"]+)"\)/gu)].map(m => m[1]);
  assert.deepEqual(groupKeys, ["comparison", "exception", "fallback"]);
  assert.match(view, /group\.setAttribute\("aria-label", prompt\)/u);
  assert.match(view, /heading\.tabIndex = -1;\s*container\.replaceChildren\(panel\);\s*if \(focus\) heading\.focus\(\)/u);
  assert.match(view, /revision === activeRevision && container\.contains\(el\)/u);
  assert.match(view, /update\(next, \{ lang: nextLang = locale, labels: nextLabels \} = \{\}\) \{\s*\/\/[^\r\n]*\r?\n\s*if \(disposed \|\| stopped\) return false;\s*clearBase\(\)/u);
  assert.match(view, /document\.createEvent\("Event"\);\s*clearedEvent\.initEvent\("first-customer-practice-clear", true, false\)/u);

  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMarathiFirstCustomerViewDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMarathiFirstCustomerViewDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["mount", "project", "hostReady", "released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["hostOnly", "ideaHint", "badTime", "progress", "title ", "__proto__", "constructor", "mr", "en", null, []])
    assert.deepEqual(mr.lookup(key), { status: "unavailable", text: null });
  assert.match(view, /present\(\["te", "hi", "en"\], key\)/u);
  assert.doesNotMatch(view + html, /OpenBusinessMarathiFirstCustomerViewDraft|drafts\/mr-first-customer-view\.js|<option value="mr"/u);
});
