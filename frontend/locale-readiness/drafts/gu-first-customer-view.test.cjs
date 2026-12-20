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
const filename = path.join(__dirname, "gu-first-customer-view.js");
const source = fs.readFileSync(filename, "utf8");
function commonJS(script, name) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: name })(cjs);
  return cjs.exports;
}
const gu = commonJS(source, filename);
const gujarati = /\p{Script=Gujarati}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all and only 54 pinned widget keys have standalone Gujarati draft copy", () => {
  assert.equal(gu.locale, "gu");
  assert.equal(gu.localeName, "ગુજરાતી");
  assert.equal(gu.sourceRevision, revision);
  assert.equal(gu.sourceFile, viewPath);
  assert.equal(gu.surface, "first-customer-widget");
  assert.equal(gu.scope, "wave9_first_customer_reusable_view_only");
  assert.equal(gu.separateDraftScope, "first-customer-shell");
  assert.equal(gu.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 54);
  assert.deepEqual(Object.keys(gu.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, before] of Object.entries(original)) {
    const text = gu.copy[key];
    assert.equal(typeof text, "string", key);
    assert.ok(text.trim() && gujarati.test(text), key);
    assert.doesNotMatch(text, placeholder, key);
    const local = ["a", "b"].includes(key) ? text.replace(/\b[AB]\b/gu, "") : text;
    assert.ok([...local].filter(char => /\p{Letter}/u.test(char)).every(char => gujarati.test(char)), key);
    assert.ok(!Object.values(before).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(gu.lookup(key), { status: "draft_text", text });
  }
  assert.equal(Object.hasOwn(gu, "staticCopy"), false, "static markup belongs to the host");
});

test("one changed factor, optional example, A/B, usual, neither and hesitation remain distinct", () => {
  const c = gu.copy;
  assert.match(c.start, /ગયા વખતે તેમણે શું કર્યું.+એ જ વસ્તુ કે સેવા રાખો અને ફક્ત એક વાત બદલો/u);
  assert.match(c.sample, /એક વસ્તુ, લેવા માટે એક જ જગ્યા અને બે અલગ સમય.+કલ્પિત ગ્રાહક સાંજે છ વાગ્યા પછી જ/u);
  assert.match(c.example, /કલ્પિત ઉદાહરણ/u);
  assert.match(c.a, / A$/u);
  assert.match(c.b, / B$/u);
  assert.match(c.usual, /તેમની રોજની રીત એમ જ રાખો/u);
  assert.match(c.neither, /બંનેમાંથી કોઈ વિકલ્પ ચાલતો નથી/u);
  assert.match(c.unsure, /હજી ખાતરી નથી/u);
  assert.equal(new Set([c.a, c.b, c.usual, c.neither, c.unsure]).size, 5);
  assert.match(c.price, /ફક્ત ઉદાહરણનો ભાવ/u);
  assert.notEqual(c.lead, c.later);
  assert.notEqual(c.smaller, c.larger);
  assert.notEqual(c.pointOne, c.pointTwo);
  assert.notEqual(c.pickup, c.delivery);
  assert.doesNotMatch(c.comparison, /વેચાણ થયું|ખરીદશે એવો/u);
  assert.match(view, /button\(t\("usual"\), "usual", choose\("usual"\), choices\)/u);
  assert.match(view, /button\(t\("neither"\), "neither", choose\("neither"\), choices\)/u);
  assert.match(view, /button\(t\("unsure"\), "not_sure", choose\("not_sure"\), choices\)/u);
});

test("unknown, pause, review, exception review, clear, and no external effect are explicit", () => {
  const c = gu.copy;
  assert.match(c.notice, /ફક્ત કલ્પિત પ્રેક્ટિસ.+વેચાણ થયું નથી.+ગ્રાહકો ખરીદશે એવો આ પુરાવો નથી/u);
  assert.match(c.unknown, /પૂરતી માહિતી નથી/u);
  assert.match(c.missing, /એક બાકી વિગત સ્પષ્ટ કરો.+કલ્પિત ઉદાહરણ/u);
  assert.match(c.practise, /કલ્પિત ઉદાહરણમાં વિકલ્પ ચાલે છે.+ખરેખર કર્યા વગર માત્ર પ્રેક્ટિસ/u);
  assert.match(c.revise, /એક વાત બદલો અને ફરી સરખાવો/u);
  assert.match(c.pause, /અટકી શકો છો.+ખરીદવાની કે એની ગોઠવણ કરવાની જરૂર નથી/u);
  assert.match(c.stop, /અટકો અને વિગતો ભૂંસો/u);
  assert.match(c.stopped, /વિગતો ભૂંસી દીધી છે.+કંઈ સાચવી રાખ્યું નથી/u);
  assert.notEqual(c.stop, c.stop_unavailable);
  assert.notEqual(c.pause, c.unknown);
  assert.notEqual(c.neither, c.unknown);
  assert.match(c.fallback, /પૈસા ખર્ચ્યા વગર/u);
  assert.match(c.refusal, /તેમણે ના પાડી/u);
  assert.match(c.missed_handover, /સમયસર લેવા આવ્યા નહીં/u);
  assert.match(c.unavailable_item, /મળી શકે એમ નથી/u);
  assert.match(c.out_of_scope, /બીજું કામ/u);
  assert.match(c.cannot_finish, /સમયસર પૂરું નહીં કરી શકું/u);
  assert.match(c.noDetail, /નામ વગરનું ઉદાહરણ.+વ્યક્તિગત માહિતી ન લખો/u);
  assert.match(c.noAction, /ફક્ત પ્રેક્ટિસ.+મોકલાતું નથી કે બુક થતું નથી.+સંપર્ક થતો નથી અને પૈસા ચૂકવાતા નથી/u);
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
  const draft = sandbox.OpenBusinessGujaratiFirstCustomerViewDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessGujaratiFirstCustomerViewDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(gu.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["mount", "project", "hostReady", "released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["hostOnly", "ideaHint", "badTime", "progress", "title ", "__proto__", "constructor", "gu", "en", null, []])
    assert.deepEqual(gu.lookup(key), { status: "unavailable", text: null });
  assert.match(view, /present\(\["te", "hi", "en"\], key\)/u);
  assert.doesNotMatch(view + html, /OpenBusinessGujaratiFirstCustomerViewDraft|drafts\/gu-first-customer-view\.js|<option value="gu"/u);
});
