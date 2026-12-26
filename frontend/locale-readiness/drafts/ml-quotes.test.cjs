"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const sourceFile = "frontend/local-quote-preview/app.js";
const repo = path.resolve(__dirname, "..", "..", "..");
const pinned = (relativePath) => execFileSync("git", ["show", `${revision}:${relativePath}`],
  { cwd: repo, encoding: "utf8" });
const app = pinned(sourceFile);
const index = pinned("frontend/local-quote-preview/index.html");
const literal = app.match(/const C\s*=\s*({[\s\S]*?\n});\r?\nconst locales=/);
assert.ok(literal, "Expected the pinned quote copy declaration");
const pinnedCopy = vm.runInNewContext(`(${literal[1]})`);

const file = path.join(__dirname, "ml-quotes.js");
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

test("all and only the 67 pinned quote copy keys have deliberate Malayalam text", () => {
  assert.equal(ml.sourceRevision, revision);
  assert.equal(ml.sourceFile, sourceFile);
  assert.equal(ml.surface, "local-quote-preview");
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(pinnedCopy).length, 67);
  assert.deepEqual(Object.keys(ml.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, voices] of Object.entries(pinnedCopy)) {
    verifyString(ml.copy[key], key);
    assert.ok(!voices.split("|").includes(ml.copy[key]), `unexpected cross-locale fallback: ${key}`);
  }
});

test("markup title, no-script, focus labels, units, controls, and every rejected reason are covered", () => {
  assert.match(index, /<title>SahayakAI \| Local quote preview<\/title>/);
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(ml.staticCopy.documentTitle, /^SahayakAI \| /);
  verifyString(ml.staticCopy.documentTitle.replace("SahayakAI | ", ""), "documentTitle");
  assert.match(ml.staticCopy.noScript, /JavaScript വേണം\./u);
  verifyString(ml.staticCopy.noScript.replace("JavaScript", ""), "no-script");
  // The pinned form uses dynamic labels/descriptions, not raw text placeholders.
  assert.doesNotMatch(app, /placeholder\s*=/u);
  assert.match(app, /aria-describedby="charges"/);
  assert.match(app, /render\('destination'\)/);
  assert.match(app, /render\('title-a'\)/);
  assert.match(app, /render\('result-title'\)/);
  for (const key of ["destination", "origin", "market", "spec", "unit", "item", "pack", "quantity",
    "observed", "valid", "contextDate", "price", "tax", "transport", "taxAdd", "transportAdd",
    "venueA", "venueB", "reset", "output", "sample", "compare", "charges", "verify", "confirm"]) {
    verifyString(ml.copy[key], key);
  }
  assert.deepEqual(Object.keys(ml.copy).filter(key => key.startsWith("f_")).sort(), [
    "f_channel", "f_date", "f_destination", "f_expired", "f_future", "f_origin",
    "f_price", "f_quantity", "f_spec", "f_tax", "f_transport", "f_unavailable", "f_unit",
  ]);
});

test("exact quote terms, meaningful dates and unknown are never confused with explicit zero", () => {
  const { copy } = ml;
  assert.notEqual(copy.origin, copy.destination);
  assert.notEqual(copy.observed, copy.valid);
  assert.notEqual(copy.item, copy.pack);
  assert.match(copy.lead, /ഒരേ സാധനവും അളവും എത്തിക്കേണ്ട സ്ഥലവുമാണെങ്കിൽ മാത്രം.+നികുതിയും/u);
  assert.match(copy.charges, /ഒരു സാധനത്തിനല്ല.+മുഴുവൻ അളവിനുമായി/u);
  assert.match(copy.charges, /പൂജ്യമാണെന്ന് ഉറപ്പുണ്ടെങ്കിൽ മാത്രം 0.+അറിയില്ലെന്നുതന്നെ/u);
  assert.match(copy.unknown, /ഇനിയും അറിയില്ല/u);
  assert.match(copy.f_tax, /നികുതി ഉൾപ്പെട്ടിട്ടുണ്ടോ.+വേറെയാണെങ്കിൽ മുഴുവൻ അളവിനുള്ള/u);
  assert.match(copy.f_transport, /ചെലവ് ഉൾപ്പെട്ടിട്ടുണ്ടോ.+വേറെയാണെങ്കിൽ മുഴുവൻ അളവിനുള്ള/u);
  assert.match(copy.f_date, /അവസാന തീയതി.+മുമ്പാകരുത്/u);
  assert.match(copy.f_expired, /മുമ്പേ.+കാലാവധി കഴിഞ്ഞു/u);
  assert.match(copy.f_future, /ശേഷമാണ്/u);
  assert.match(copy.notCurrent, /വിവരങ്ങൾ മാറി.+വീണ്ടും താരതമ്യം ചെയ്യൂ/u);
  assert.match(copy.reset, /മായ്ക്കൂ/u);
});

test("fictional quote results do not assert purchase, winner, payment or transfer", () => {
  const { copy } = ml;
  assert.match(copy.demo, /സാങ്കൽപ്പിക വിലകൾ.+പരിശീലനത്തിന് മാത്രം/u);
  assert.match(copy.matchedHelp, /നികുതിയും.+ചെലവും ഉൾപ്പെടുന്നു.+വാങ്ങാനുള്ള ശുപാർശയല്ല/u);
  assert.match(copy.noMatch, /എല്ലാ വ്യവസ്ഥകളും അറിയാതെ.+കാണിക്കില്ല/u);
  assert.match(copy.policy, /വിപണിവിലകളല്ല.+വിവരങ്ങളോ ശേഖരിക്കില്ല.+അയയ്ക്കില്ല, വാങ്ങില്ല, പണം നൽകില്ല.+വിവരങ്ങൾ മായും/u);
  for (const key of ["matched", "matchedHelp", "difference"]) {
    assert.doesNotMatch(copy[key], /വിജയിച്ചു|വാങ്ങിക്കഴിഞ്ഞു|പണം നൽകി/u);
  }
});

test("unknown and prototype keys never echo or select another locale", () => {
  for (const key of [null, [], {}, "title ", "en", "hi", "te", "__proto__", "constructor", "prototype", "f_bogus"]) {
    assert.deepEqual(ml.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(ml.lookup("unknown"), { status: "draft_text", text: ml.copy.unknown });
  assert.deepEqual(ml.lookup("f_unavailable"), { status: "draft_text", text: ml.copy.f_unavailable });
});

test("classic-script export stays inert and the pinned surface does not enable this draft", () => {
  const globals = {};
  for (const key of ["document", "navigator", "localStorage", "sessionStorage", "indexedDB", "fetch", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessMalayalamQuotesDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(ml.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "mount", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.match(app, /const locales=\['te','hi','en'\]/);
  assert.doesNotMatch(app + index, /OpenBusinessMalayalamQuotesDraft|drafts\/ml-quotes\.js/);
});
