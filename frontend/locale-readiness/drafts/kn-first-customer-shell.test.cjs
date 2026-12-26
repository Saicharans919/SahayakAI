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
assert.ok(copyBlock && samplesBlock, "Expected the pinned host copy and example declarations");
const originalCopy = vm.runInNewContext(`(${copyBlock[1]})`);
const originalSamples = vm.runInNewContext(`(${samplesBlock[1]})`);

const file = path.join(__dirname, "kn-first-customer-shell.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const kn = cjs.exports;
const kannada = /\p{Script=Kannada}/u;
const noDraftTokens = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const letterLabels = ["optionA", "optionB", "aBuyer", "aCapacity", "bBuyer", "bCapacity",
  "missingOptions", "missingUsual"];
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && kannada.test(text), label);
  assert.doesNotMatch(text, noDraftTokens, label);
  const localText = letterLabels.includes(label) ? text.replace(/\b[AB]\b/gu, "") : text;
  assert.doesNotMatch(localText, /[A-Za-z]|[\u0C00-\u0C7F\u0900-\u097F]/u, label);
}

test("all 79 host keys match the pin, with no copied text, placeholders or implied widget coverage", () => {
  assert.equal(kn.sourceRevision, revision);
  assert.equal(kn.sourceFile, appPath);
  assert.equal(kn.markupFile, htmlPath);
  assert.equal(kn.surface, "first-customer-shell");
  assert.equal(kn.locale, "kn");
  assert.equal(kn.localeName, "ಕನ್ನಡ");
  assert.equal(kn.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(originalCopy).length, 79);
  assert.deepEqual(Object.keys(kn.copy).sort(), Object.keys(originalCopy).sort());
  for (const [key, prior] of Object.entries(originalCopy)) {
    verifyString(kn.copy[key], key);
    assert.ok(!prior.includes(kn.copy[key]), `Unexpected source fallback: ${key}`);
  }
});

test("marked HTML, accessible progress, dynamic A/B fit states, and all placeholder variants are present", () => {
  const markers = [...new Set([...index.matchAll(/data-(?:aria-)?t="([^"]+)"/g)].map(m => m[1]))];
  assert.equal(markers.length, 47);
  for (const key of markers) assert.ok(Object.hasOwn(kn.copy, key), key);
  assert.match(index, /aria-label="[^"]+" data-aria-t="progress"/u);
  assert.match(index, /id="idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(app, /id\('idea'\)\.placeholder = T\('ideaHint'\)/);
  assert.match(app, /axis === 'time' \? 'timeHint' : axis === 'quantity' \? 'quantityHint' : 'oneTerm'/);
  assert.match(app, /id\(option\)\.placeholder = T\(key\)/);
  const fields = [...app.matchAll(/\['[ab]-(?:buyer|capacity)','([ab](?:Buyer|Capacity))'\]/g)]
    .map((m) => m[1]);
  assert.deepEqual(fields, ["aBuyer", "aCapacity", "bBuyer", "bCapacity"]);
  assert.match(app, /for \(const key of \['unknown','fits','mismatch'\]\)/);
  for (const key of [...fields, "ideaHint", "timeHint", "quantityHint", "oneTerm", "unknown", "fits", "mismatch"]) {
    verifyString(kn.copy[key], key);
  }
  const select = index.match(/<select id="variable"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select);
  const variants = [...select[1].matchAll(/<option value="([^"]*)" data-t="([^"]+)"/g)]
    .map((match) => match.slice(1));
  assert.deepEqual(variants, [["", "unknown"], ["time", "time"], ["handover", "handover"],
    ["quantity", "quantity"], ["channel", "how"]]);
  for (const [, key] of variants) verifyString(kn.copy[key], key);
  assert.match(kn.copy.badTime, /24.+17:00/u);
  assert.match(kn.copy.badQuantity, /1 ರಿಂದ 999/u);
  assert.match(kn.copy.optionA, / A$/u);
  assert.match(kn.copy.optionB, / B$/u);
});

test("the fictional bicycle sample preserves all eight ordered roles and static shell copy", () => {
  assert.deepEqual(Object.keys(kn.sample), ["idea", "sellingLocality", "buyer", "buyerNeed", "usualWay",
    "offerUnit", "channel", "capacity"]);
  assert.equal(originalSamples.en.length, Object.keys(kn.sample).length);
  for (const [key, text] of Object.entries(kn.sample)) verifyString(text, key);
  assert.equal(kn.sample.offerUnit, kn.sample.idea);
  assert.match(kn.sample.sellingLocality, /ಕಲ್ಪಿತ/u);
  assert.match(kn.sample.buyerNeed, /18:00 ನಂತರ ಮಾತ್ರ/u);
  assert.match(kn.sample.usualWay, /ದುರಸ್ತಿ ಅಂಗಡಿಗೆ ಹೋಗುತ್ತಾರೆ/u);
  assert.match(app, /id\('option-a'\)\.value = '17:00'/);
  assert.match(app, /id\('option-b'\)\.value = '18:30'/);
  assert.match(index, /<title>SahayakAI<\/title>/);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('stepResponse'\)/);
  assert.equal(kn.staticCopy.documentTitle, "SahayakAI | " + kn.copy.stepResponse);
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(kn.staticCopy.noScript, /JavaScript ಬೇಕು\./u);
  verifyString(kn.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("uncertainty, usual choice, one change, no-spend and no actual demand stay clear", () => {
  const { copy } = kn;
  assert.match(copy.simulation, /ಕಲ್ಪಿತ ಅಭ್ಯಾಸ.+ಮಾರಾಟ ನಡೆದಿಲ್ಲ.+ಬೇಡಿಕೆ ಇದೆ ಎಂದು ಖಚಿತವಾಗುವುದಿಲ್ಲ/u);
  assert.match(copy.contextHelp, /ಕಲ್ಪಿತ.+ಗೊತ್ತಿಲ್ಲದ ಜಾಗವನ್ನು ಖಾಲಿ ಬಿಡಬಹುದು/u);
  assert.match(copy.variantsTitle, /ಒಂದೇ ವಿಷಯ ಬದಲಿಸಿ/u);
  assert.match(copy.fitHelp, /ಮೊದಲೇ ಹೊಂದುತ್ತದೆ ಎಂದುಕೊಳ್ಳಬೇಡಿ/u);
  assert.match(copy.usualChoice, /ಮಾಮೂಲಿ ವಿಧಾನ/u);
  assert.match(copy.missingUsual, /ಮಾಮೂಲಿ ವಿಧಾನವನ್ನು A ಮತ್ತು B ಆಯ್ಕೆಗಳಿಂದ ಬೇರೆ/u);
  assert.match(copy.unknownStep, /ಗ್ರಾಹಕರ ಆಸಕ್ತಿ ಎಂದು ಪರಿಗಣಿಸಬೇಡಿ/u);
  assert.match(copy.pauseStep, /ಕಾಯ್ದಿರಿಸಬೇಡಿ ಅಥವಾ ಖರೀದಿಸಬೇಡಿ/u);
  assert.match(copy.practiseStep, /ಏನನ್ನೂ ಖರೀದಿಸದೆ.+ಕಲ್ಪನೆಯಲ್ಲಿ/u);
  assert.match(copy.role, /ಯಾರನ್ನೂ ಸಂಪರ್ಕಿಸದೆ/u);
  assert.match(copy.scope, /ಖರೀದಿಸಲು.+ಹಣ ಪಾವತಿಸಲು.+ಅರ್ಜಿ ಹಾಕಲು.+ಸಂಪರ್ಕಿಸಲು ಆಗುವುದಿಲ್ಲ/u);
  assert.match(copy.privacy, /ಪೂರ್ಣ ವಿಳಾಸ.+ಉಳಿಸುವುದಿಲ್ಲ, ಕಳುಹಿಸುವುದಿಲ್ಲ/u);
  assert.match(copy.cleared, /ಅಳಿಸಲಾಗಿದೆ.+ಏನನ್ನೂ ಉಳಿಸಿಲ್ಲ/u);
});

test("unknown and prototype keys never echo or use another locale", () => {
  for (const key of [undefined, null, {}, [], "__proto__", "constructor", "prototype", "optionA ", "ml", "widgetTitle"]) {
    assert.deepEqual(kn.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(kn.lookup("unknownStep"), { status: "draft_text", text: kn.copy.unknownStep });
  assert.deepEqual(kn.lookup("scope"), { status: "draft_text", text: kn.copy.scope });
});

test("classic-script draft is inert and cannot activate a host locale or claim widget, browser or voice readiness", () => {
  const globals = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessKannadaFirstCustomerShellDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(kn.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.sample)
    && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "mount", "widgetReady", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.match(app, /const locales = \['te','hi','en'\]/);
  assert.doesNotMatch(app + index, /OpenBusinessKannadaFirstCustomerShellDraft|drafts\/kn-first-customer-shell\.js|<option value="kn"/);
});
