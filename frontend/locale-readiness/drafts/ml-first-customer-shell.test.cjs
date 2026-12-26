"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const appPath = "frontend/first-customer-practice/app.js";
const htmlPath = "frontend/first-customer-practice/index.html";
const repo = path.resolve(__dirname, "..", "..", "..");
const fromPinned = (file) => execFileSync("git", ["show", `${revision}:${file}`],
  { cwd: repo, encoding: "utf8" });
const app = fromPinned(appPath);
const index = fromPinned(htmlPath);
const copyBlock = app.match(/const C\s*=\s*({[\s\S]*?\n  });\r?\n  const samples/);
const samplesBlock = app.match(/const samples\s*=\s*({[\s\S]*?\n  });\r?\n  const id/);
assert.ok(copyBlock && samplesBlock, "Expected the pinned host copy and sample declarations");
const originalCopy = vm.runInNewContext(`(${copyBlock[1]})`);
const originalSamples = vm.runInNewContext(`(${samplesBlock[1]})`);

const file = path.join(__dirname, "ml-first-customer-shell.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const ml = cjs.exports;
const malayalam = /\p{Script=Malayalam}/u;
const noDraftTokens = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const letterLabels = ["optionA", "optionB", "aBuyer", "aCapacity", "bBuyer", "bCapacity",
  "missingOptions", "missingUsual"];
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && malayalam.test(text), label);
  assert.doesNotMatch(text, noDraftTokens, label);
  const withoutOptions = letterLabels.includes(label) ? text.replace(/\b[AB]\b/gu, "") : text;
  assert.doesNotMatch(withoutOptions, /[A-Za-z]|[\u0C00-\u0C7F\u0900-\u097F]/u, label);
}

test("all 79 pinned host keys have Malayalam copy with no fallback or widget scope", () => {
  assert.equal(ml.sourceRevision, revision);
  assert.equal(ml.sourceFile, appPath);
  assert.equal(ml.markupFile, htmlPath);
  assert.equal(ml.surface, "first-customer-shell");
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(originalCopy).length, 79);
  assert.deepEqual(Object.keys(ml.copy).sort(), Object.keys(originalCopy).sort());
  for (const [key, strings] of Object.entries(originalCopy)) {
    verifyString(ml.copy[key], key);
    assert.ok(!strings.includes(ml.copy[key]), `Unexpected source fallback: ${key}`);
  }
});

test("all 47 HTML/accessibility markers, A/B fit and axis values, and four placeholder labels are covered", () => {
  const markers = [...new Set([...index.matchAll(/data-(?:aria-)?t="([^"]+)"/g)].map(m => m[1]))];
  assert.equal(markers.length, 47);
  for (const key of markers) verifyString(ml.copy[key], key);
  assert.match(index, /aria-label="[^"]+" data-aria-t="progress"/u);
  assert.match(index, /id="idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(app, /id\('idea'\)\.placeholder = T\('ideaHint'\)/);
  assert.match(app, /axis === 'time' \? 'timeHint' : axis === 'quantity' \? 'quantityHint' : 'oneTerm'/);
  assert.match(app, /id\(option\)\.placeholder = T\(key\)/);
  const fitKeys = [...app.matchAll(/\['[ab]-(?:buyer|capacity)','([ab](?:Buyer|Capacity))'\]/g)]
    .map((m) => m[1]);
  assert.deepEqual(fitKeys, ["aBuyer", "aCapacity", "bBuyer", "bCapacity"]);
  assert.match(app, /for \(const key of \['unknown','fits','mismatch'\]\)/);
  for (const key of [...fitKeys, "ideaHint", "timeHint", "quantityHint", "oneTerm", "unknown", "fits", "mismatch"]) {
    verifyString(ml.copy[key], key);
  }
  const select = index.match(/<select id="variable"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select);
  const variants = [...select[1].matchAll(/<option value="([^"]*)" data-t="([^"]+)"/g)]
    .map((match) => match.slice(1));
  assert.deepEqual(variants, [["", "unknown"], ["time", "time"], ["handover", "handover"],
    ["quantity", "quantity"], ["channel", "how"]]);
  for (const [, key] of variants) verifyString(ml.copy[key], key);
  assert.match(ml.copy.optionA, / A$/u);
  assert.match(ml.copy.optionB, / B$/u);
  assert.match(ml.copy.badTime, /24.+17:00/u);
  assert.match(ml.copy.badQuantity, /1 മുതൽ 999/u);
});

test("optional fictional sample retains eight host roles and matching static document copy", () => {
  const keys = ["idea", "sellingLocality", "buyer", "buyerNeed", "usualWay", "offerUnit", "channel", "capacity"];
  assert.deepEqual(Object.keys(ml.sample), keys);
  assert.equal(originalSamples.en.length, keys.length);
  for (const [key, text] of Object.entries(ml.sample)) verifyString(text, key);
  assert.equal(ml.sample.offerUnit, ml.sample.idea);
  assert.match(ml.sample.sellingLocality, /സാങ്കൽപ്പിക/u);
  assert.match(ml.sample.buyerNeed, /18:00 കഴിഞ്ഞാൽ മാത്രമേ/u);
  assert.match(ml.sample.usualWay, /പതിവായി പോകുന്ന.+കട/u);
  assert.match(app, /id\('option-a'\)\.value = '17:00'/);
  assert.match(app, /id\('option-b'\)\.value = '18:30'/);
  assert.match(index, /<title>SahayakAI<\/title>/);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('stepResponse'\)/);
  assert.equal(ml.staticCopy.documentTitle, "SahayakAI | " + ml.copy.stepResponse);
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(ml.staticCopy.noScript, /JavaScript വേണം\./u);
  verifyString(ml.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("opting out, unknown inputs and affordability are not turned into demand, outreach or payment", () => {
  const { copy } = ml;
  assert.match(copy.simulation, /സാങ്കൽപ്പിക പരിശീലനമാണ്.+വിൽപ്പന നടന്നിട്ടില്ല.+തെളിവല്ല/u);
  assert.match(copy.contextHelp, /സാങ്കൽപ്പിക.+അറിയാത്തത് ഒഴിച്ചിടാം/u);
  assert.match(copy.variantsHelp, /ഒരു കാര്യം മാത്രം മാറ്റൂ.+അറിയാത്തത് ഒഴിച്ചിടാം/u);
  assert.match(copy.usualChoice, /ചെയ്തുപോരുന്ന രീതി/u);
  assert.match(copy.missingUsual, /A, B വഴികളിൽനിന്ന് വേർതിരിച്ച്/u);
  assert.match(copy.unknownStep, /താൽപര്യമുണ്ടെന്നതിന് തെളിവല്ല/u);
  assert.match(copy.pauseStep, /ബുക്ക് ചെയ്യുകയോ വാങ്ങുകയോ വേണ്ട/u);
  assert.match(copy.practiseStep, /പുതിയതൊന്നും വാങ്ങാതെ.+സങ്കൽപ്പിച്ച്/u);
  assert.match(copy.role, /ആരെയും ബന്ധപ്പെടാതെ/u);
  assert.match(copy.scope, /വാങ്ങാനോ പണം നൽകാനോ അപേക്ഷിക്കാനോ.+ബന്ധപ്പെടാനോ കഴിയില്ല/u);
  assert.match(copy.privacy, /പൂർണ്ണ വിലാസമോ യഥാർഥ ഓർഡറോ എഴുതരുത്.+സൂക്ഷിക്കുകയോ അയയ്ക്കുകയോ ചെയ്യില്ല/u);
  assert.match(copy.cleared, /മായ്ച്ചു.+ഒന്നും സൂക്ഷിച്ചിട്ടില്ല/u);
});

test("strict lookup never echoes an unknown or prototype key or falls back to a different language", () => {
  for (const key of [undefined, null, {}, [], "__proto__", "constructor", "prototype", "optionA ", "kn", "widgetTitle"]) {
    assert.deepEqual(ml.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(ml.lookup("unknownStep"), { status: "draft_text", text: ml.copy.unknownStep });
  assert.deepEqual(ml.lookup("scope"), { status: "draft_text", text: ml.copy.scope });
});

test("classic-script review export is inert and current pinned host cannot activate the draft", () => {
  const globals = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessMalayalamFirstCustomerShellDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(ml.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.sample)
    && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "mount", "widgetReady", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.match(app, /const locales = \['te','hi','en'\]/);
  assert.doesNotMatch(app + index, /OpenBusinessMalayalamFirstCustomerShellDraft|drafts\/ml-first-customer-shell\.js|<option value="ml"/);
});
