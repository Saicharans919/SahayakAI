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
const plannerPath = "frontend/first-customer-practice/test-plan.js";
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
  assert.ok([viewPath, htmlPath, plannerPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const view = pinned(viewPath);
const html = pinned(htmlPath);
const original = readCopy(view);
const shell = readCopy(fs.readFileSync(path.join(__dirname, "bn-first-customer-shell.js"), "utf8"), true);
const filename = path.join(__dirname, "bn-first-customer-view.js");
const source = fs.readFileSync(filename, "utf8");
function commonJS(script, name) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: name })(cjs);
  return cjs.exports;
}
const bn = commonJS(source, filename);
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("only 54 pinned reusable-view labels have Bengali draft text without fallback", () => {
  assert.equal(bn.locale, "bn");
  assert.equal(bn.localeName, "বাংলা");
  assert.equal(bn.sourceRevision, revision);
  assert.equal(bn.sourceFile, viewPath);
  assert.equal(bn.surface, "first-customer-widget");
  assert.equal(bn.scope, "wave9_first_customer_reusable_view_only");
  assert.equal(bn.separateDraftScope, "first-customer-shell");
  assert.equal(bn.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 54);
  assert.deepEqual(Object.keys(bn.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const text = bn.copy[key];
    assert.equal(typeof text, "string", key);
    const body = ["a", "b"].includes(key) ? text.replace(/\b[AB]\b/gu, "") : text;
    assert.match(body.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, key);
    assert.doesNotMatch(text, junk, key);
    assert.ok(!Object.values(originals).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(bn.lookup(key), { status: "draft_text", text });
  }
  assert.equal(Object.hasOwn(bn, "staticCopy"), false);
});

test("A/B, usual way, neither and unsure stay distinct and use the host's terminology", () => {
  const c = bn.copy;
  for (const [viewKey, shellKey] of [
    ["a", "optionA"], ["b", "optionB"], ["unsure", "unknown"], ["example", "sample"],
    ["handover", "handover"], ["channel", "channel"], ["buyerNeed", "buyerNeed"], ["usualWay", "usualWay"],
    ["capacity", "capacity"], ["stop", "stop"], ["stopped", "cleared"],
  ]) assert.equal(c[viewKey], shell[shellKey], viewKey);
  assert.match(c.start, /গতবার ক্রেতারা কী করেছিলেন.+সেটা এক রাখুন.+শুধু একটা বিষয় বদলান/u);
  assert.match(c.sample, /জিনিস একটা, নেওয়ার জায়গা একই, সময় দুটি.+কল্পিত ক্রেতা সন্ধ্যা ৬টার পরেই/u);
  assert.match(c.usual, /চেনা পদ্ধতিটাই রাখুন/u);
  assert.match(c.neither, /কোনোটাই মানাচ্ছে না/u);
  assert.equal(new Set([c.a, c.b, c.usual, c.neither, c.unsure]).size, 5);
  assert.match(c.price, /শুধু নমুনার দাম/u);
  assert.doesNotMatch(c.comparison, /কিনুন|সেরা দর|জয়ী/u);
  for (const [a, b] of [["lead", "later"], ["smaller", "larger"], ["pointOne", "pointTwo"], ["pickup", "delivery"]]) {
    assert.notEqual(c[a], c[b]);
  }
  assert.match(view, /button\(t\("usual"\), "usual", choose\("usual"\), choices\)/u);
  assert.match(view, /button\(t\("neither"\), "neither", choose\("neither"\), choices\)/u);
  assert.match(view, /button\(t\("unsure"\), "not_sure", choose\("not_sure"\), choices\)/u);
});

test("no demand, sale, purchase, data movement, or success claim in exception/review/stop copy", () => {
  const c = bn.copy;
  assert.match(c.notice, /শুধু কল্পিত অনুশীলন.+সত্যি কোনো বিক্রি হয়নি.+চাহিদার প্রমাণ নয়/u);
  assert.match(c.unknown, /বলার মতো তথ্য এখনও নেই/u);
  assert.match(c.missing, /যে একটা তথ্য নেই.+কল্পিত উদাহরণ/u);
  assert.match(c.practise, /এই কল্পিত উদাহরণে.+বাস্তবে কিছু না করে.+অনুশীলন করুন/u);
  assert.match(c.revise, /একটা বিষয় বদলে আবার তুলনা/u);
  assert.match(c.pause, /থামতে পারেন.+কিছু কেনা বা ব্যবস্থা করার দরকার নেই/u);
  assert.match(c.stop, /থামুন এবং লেখা মুছুন/u);
  assert.match(c.stopped, /তথ্য মুছে দেওয়া হয়েছে.+কিছুই জমা রাখা হয়নি/u);
  for (const [a, b] of [["stop", "stop_unavailable"], ["pause", "unknown"], ["neither", "unknown"]]) {
    assert.notEqual(c[a], c[b]);
  }
  assert.match(c.fallback, /খরচ না করে/u);
  assert.match(c.missed_handover, /সময়মতো নিতে আসেননি/u);
  assert.match(c.unavailable_item, /পাওয়া যাচ্ছে না/u);
  assert.match(c.out_of_scope, /অন্য একটা কাজ/u);
  assert.match(c.cannot_finish, /সময়মতো শেষ করতে পারব না/u);
  assert.match(c.refusal, /ক্রেতা না বলেছেন/u);
  assert.match(c.noDetail, /ব্যক্তিগত তথ্য লিখবেন না.+নাম ছাড়া কল্পিত উদাহরণ/u);
  assert.match(c.noAction, /শুধু অনুশীলন.+কিছু পাঠানো, বুক করা, কেনা বা টাকা দেওয়া হয় না/u);
});

test("pinned pure planner and projection keep no response, hesitation, pause and valid fictional fit distinct", () => {
  const { plan } = commonJS(pinned(plannerPath), plannerPath);
  const { project } = commonJS(view, viewPath);
  // No rendering, source injection or Bengali app enablement; verify the fixed
  // English projection and use the candidate copy only for its known keys.
  const base = {
    fictional: true, idea: "Imaginary repair", sellingLocality: "NONDISPLAY Fictional area",
    buyer: "Fictional buyer group", buyerNeed: "After work", usualWay: "Usual workshop",
    offerUnit: "A sample job", channel: "Fictional handover", capacity: "Either time",
    variable: "time", options: { a: { time: "17:00" }, b: { time: "18:30" } },
    fit: { a: { buyer: "mismatch", capacity: "fits" }, b: { buyer: "fits", capacity: "fits" } },
    repairable: true,
  };
  const projection = (edits) => project(plan({ ...base, ...edits }), { lang: "en" });
  const noResponse = projection({});
  assert.equal(noResponse.hasComparison, true);
  assert.equal(noResponse.decision, "unknown");
  assert.equal(noResponse.reason, "no_mock_response");
  assert.equal(noResponse.guidance, "");
  const hesitation = projection({ choice: "not_sure" });
  assert.equal(hesitation.decision, "unknown");
  assert.equal(hesitation.reason, "");
  assert.notEqual(hesitation.guidance, "");
  const pause = projection({ choice: "usual" });
  assert.equal(pause.decision, "pause");
  assert.equal(pause.reason, "keep_usual_or_neither");
  assert.equal(projection({ choice: "neither" }).decision, "pause");
  assert.equal(projection({ choice: "a" }).decision, "revise");
  assert.equal(projection({ choice: "b" }).reason, "safe_exception_answer_missing");
  const good = projection({ choice: "b", exception: "missed_handover", fallback: "roleplay" });
  assert.equal(good.decision, "practise");
  assert.equal(good.reason, "fictional_example_fits");
  assert.doesNotMatch(JSON.stringify(good), /NONDISPLAY|Imaginary repair|Usual workshop|Fictional buyer group/u);
  const refused = projection({ safety: "prohibited" });
  assert.equal(refused.reason, "prohibited_action");
  assert.equal(refused.guidance, "You can only rehearse here. Nothing is sent or booked.");
  const nonFiction = project({ fictional: false, status: "practise", reason: "fictional_example_fits" });
  assert.equal(nonFiction.decision, "unknown");
  assert.equal(nonFiction.hasComparison, false);
  const noProof = project({ fictional: true, evidence: "none", status: "practise", reason: "other" });
  assert.equal(noProof.decision, "unknown");
  const price = project({
    fictional: true, evidence: "none", status: "unknown", reason: "no_mock_response",
    comparison: { variable: "price", a: "₹45", b: "₹60" },
  }, { lang: "en" });
  assert.deepEqual(price.options.map((entry) => entry.text), ["Option A", "Option B"]);
  assert.doesNotMatch(JSON.stringify(price), /₹|45|60/u);
});

test("pinned keyboard, stale revision and payload-free clear anchors exist; Bengali export stays inert", () => {
  assert.deepEqual([...view.matchAll(/promptGroup\("([^"]+)"\)/gu)].map((m) => m[1]),
    ["comparison", "exception", "fallback"]);
  assert.match(view, /group\.setAttribute\("aria-label", prompt\)/u);
  assert.match(view, /heading\.tabIndex = -1;\s*container\.replaceChildren\(panel\);\s*if \(focus\) heading\.focus\(\)/u);
  assert.match(view, /revision === activeRevision && container\.contains\(el\)/u);
  assert.match(view, /update\(next, \{ lang: nextLang = locale, labels: nextLabels \} = \{\}\) \{\s*\/\/[^\r\n]*\r?\n\s*if \(disposed \|\| stopped\) return false;\s*clearBase\(\)/u);
  assert.match(view, /document\.createEvent\("Event"\);\s*clearedEvent\.initEvent\("first-customer-practice-clear", true, false\)/u);
  assert.match(view, /container\.dispatchEvent\(clearedEvent\)/u);

  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename });
  const draft = sandbox.OpenBusinessBengaliFirstCustomerViewDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessBengaliFirstCustomerViewDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(bn.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["mount", "project", "hostReady", "released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["hostOnly", "ideaHint", "badTime", "progress", "no_mock_response", "title ",
    "__proto__", "constructor", "bn", "en", null, []]) {
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null });
  }
  assert.match(view, /present\(\["te", "hi", "en"\], key\)/u);
  assert.doesNotMatch(view + html, /OpenBusinessBengaliFirstCustomerViewDraft|drafts\/bn-first-customer-view\.js|<option\s+value=["']bn["']/u);
});
