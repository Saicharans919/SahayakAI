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

const file = path.join(__dirname, "kn-quotes.js");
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

test("all and only the 67 pinned quote copy keys have Kannada text, including route states", () => {
  assert.equal(kn.sourceRevision, revision);
  assert.equal(kn.sourceFile, sourceFile);
  assert.equal(kn.surface, "local-quote-preview");
  assert.equal(kn.locale, "kn");
  assert.equal(kn.localeName, "ಕನ್ನಡ");
  assert.equal(kn.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(pinnedCopy).length, 67);
  assert.deepEqual(Object.keys(kn.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, sourceValues] of Object.entries(pinnedCopy)) {
    verifyString(kn.copy[key], key);
    assert.ok(!sourceValues.split("|").includes(kn.copy[key]), `Unexpected source fallback: ${key}`);
  }
});

test("static title and no-script copy, dynamic labels, keyboard anchors and rejected reasons are covered", () => {
  assert.match(index, /<title>SahayakAI \| Local quote preview<\/title>/);
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(kn.staticCopy.documentTitle, /^SahayakAI \| /);
  verifyString(kn.staticCopy.documentTitle.replace("SahayakAI | ", ""), "documentTitle");
  assert.match(kn.staticCopy.noScript, /JavaScript ಬೇಕು\./u);
  verifyString(kn.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
  // Here labels and charge descriptions appear instead of a raw placeholder.
  assert.doesNotMatch(app, /placeholder\s*=/u);
  assert.match(app, /aria-describedby="charges"/);
  assert.match(app, /render\('destination'\)/);
  assert.match(app, /render\('title-a'\)/);
  assert.match(app, /render\('result-title'\)/);
  for (const key of ["destination", "origin", "market", "spec", "unit", "item", "pack", "quantity",
    "observed", "valid", "contextDate", "price", "tax", "transport", "taxAdd", "transportAdd",
    "venueA", "venueB", "reset", "output", "sample", "compare", "charges", "verify", "confirm"]) {
    verifyString(kn.copy[key], key);
  }
  assert.deepEqual(Object.keys(kn.copy).filter(key => key.startsWith("f_")).sort(), [
    "f_channel", "f_date", "f_destination", "f_expired", "f_future", "f_origin",
    "f_price", "f_quantity", "f_spec", "f_tax", "f_transport", "f_unavailable", "f_unit",
  ]);
});

test("market, dates, price unit, charges and explicit zero remain distinct", () => {
  const { copy } = kn;
  assert.notEqual(copy.origin, copy.destination);
  assert.notEqual(copy.observed, copy.valid);
  assert.notEqual(copy.item, copy.pack);
  assert.match(copy.lead, /ಒಂದೇ ವಸ್ತು, ಪ್ರಮಾಣ ಮತ್ತು ತಲುಪಿಸಬೇಕಾದ ಜಾಗ.+ತೆರಿಗೆ ಮತ್ತು ಸಾಗಣೆ ವೆಚ್ಚ/u);
  assert.match(copy.charges, /ಒಂದು ವಸ್ತುವಿಗಲ್ಲ, ಇಡೀ ಪ್ರಮಾಣಕ್ಕೆ/u);
  assert.match(copy.charges, /ಖಚಿತವಾಗಿ ಶೂನ್ಯವಾದರೆ ಮಾತ್ರ 0.+ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ/u);
  assert.match(copy.unknown, /ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ/u);
  assert.match(copy.f_tax, /ತೆರಿಗೆ ಸೇರಿದ್ದೇ.+ಇಡೀ ಪ್ರಮಾಣಕ್ಕೆ/u);
  assert.match(copy.f_transport, /ಸಾಗಣೆ ವೆಚ್ಚ ಸೇರಿದ್ದೇ.+ಇಡೀ ಪ್ರಮಾಣಕ್ಕೆ/u);
  assert.match(copy.f_date, /ಕೊನೆಯ ದಿನ.+ಮೊದಲಿರಬಾರದು/u);
  assert.match(copy.f_expired, /ದಿನಾಂಕಕ್ಕಿಂತ ಮೊದಲೇ.+ಅವಧಿ ಮುಗಿದಿದೆ/u);
  assert.match(copy.f_future, /ದಿನಾಂಕದ ನಂತರ/u);
  assert.match(copy.notCurrent, /ವಿವರಗಳು ಬದಲಾಗಿವೆ.+ಮತ್ತೆ ಹೋಲಿಸಿ/u);
  assert.match(copy.reset, /ಅಳಿಸಿ/u);
});

test("copy keeps sample results fictional, never a winner, purchase, payment or transfer", () => {
  const { copy } = kn;
  assert.match(copy.demo, /ಕಲ್ಪಿತ ಬೆಲೆಗಳು.+ಅಭ್ಯಾಸಕ್ಕೆ ಮಾತ್ರ/u);
  assert.match(copy.matchedHelp, /ತೆರಿಗೆ ಮತ್ತು ಸಾಗಣೆ ವೆಚ್ಚ ಸೇರಿವೆ.+ಖರೀದಿಸಲು ಶಿಫಾರಸು ಅಲ್ಲ/u);
  assert.match(copy.noMatch, /ಎಲ್ಲ ಷರತ್ತುಗಳು ಗೊತ್ತಿಲ್ಲದೆ.+ತೋರಿಸುವುದಿಲ್ಲ/u);
  assert.match(copy.policy, /ಮಾರುಕಟ್ಟೆ ಬೆಲೆಗಳಲ್ಲ.+ವಿವರಗಳನ್ನು ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.+ಕಳುಹಿಸುವುದಿಲ್ಲ, ಖರೀದಿಸುವುದಿಲ್ಲ ಅಥವಾ ಹಣ ಪಾವತಿಸುವುದಿಲ್ಲ.+ವಿವರಗಳು ಅಳಿಯುತ್ತವೆ/u);
  for (const key of ["matched", "matchedHelp", "difference"]) {
    assert.doesNotMatch(copy[key], /ಗೆದ್ದಿದೆ|ಖರೀದಿಸಲಾಗಿದೆ|ಹಣ ಪಾವತಿಯಾಗಿದೆ/u);
  }
});

test("unknown, malformed and prototype keys never echo or use another locale", () => {
  for (const key of [null, [], {}, "title ", "en", "hi", "te", "__proto__", "constructor", "prototype", "f_bogus"]) {
    assert.deepEqual(kn.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(kn.lookup("unknown"), { status: "draft_text", text: kn.copy.unknown });
  assert.deepEqual(kn.lookup("f_unavailable"), { status: "draft_text", text: kn.copy.f_unavailable });
});

test("classic-script export remains inert and no pinned source enables the draft", () => {
  const globals = {};
  for (const key of ["document", "navigator", "localStorage", "sessionStorage", "indexedDB", "fetch", "XMLHttpRequest"]) {
    Object.defineProperty(globals, key, { get() { throw new Error("Unexpected " + key + " access"); } });
  }
  const browser = vm.createContext(globals);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessKannadaQuotesDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(kn.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "mount", "ttsReady", "asrReady", "browserReady", "nativeReviewProof"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.match(app, /const locales=\['te','hi','en'\]/);
  assert.doesNotMatch(app + index, /OpenBusinessKannadaQuotesDraft|drafts\/kn-quotes\.js/);
});
