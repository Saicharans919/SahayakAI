const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { buildReport } = require("../locale-delta.cjs");

const sourceRevision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const surfacePath = "frontend/local-quote-preview";
const repo = path.resolve(__dirname, "..", "..", "..");
const fromPinned = (name) => execFileSync("git", ["show", `${sourceRevision}:${surfacePath}/${name}`], {
  cwd: repo, encoding: "utf8",
});
const app = fromPinned("app.js");
const index = fromPinned("index.html");
const literal = app.match(/const C\s*=\s*({[\s\S]*?\n});\r?\nconst locales/);
assert.ok(literal, "review the pinned static pipe-copy schema before updating this draft");
const pinnedCopy = vm.runInNewContext(`(${literal[1]})`);
const file = path.join(__dirname, "ta-quotes.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const draft = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 67 localized dictionary keys exactly match the pinned pipe-copy and inventory", () => {
  const report = buildReport();
  assert.equal(report.integratedRevision, draft.sourceRevision);
  assert.equal(draft.sourceRevision, sourceRevision);
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.surface, "local-quote-preview");
  assert.equal(report.otherSurfaces[draft.surface].source, surfacePath + "/app.js");
  assert.equal(report.otherSurfaces[draft.surface].keyCount, 67);
  assert.equal(Object.keys(pinnedCopy).length, 67);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, sourceStrings] of Object.entries(pinnedCopy)) {
    const translated = draft.copy[key];
    assert.ok(translated.trim() && tamil.test(translated), key);
    assert.doesNotMatch(translated, placeholder, key);
    assert.doesNotMatch(translated, /[A-Za-z]/u, key);
    const sourceLocales = sourceStrings.split("|");
    assert.equal(sourceLocales.length, 3);
    assert.ok(!sourceLocales.includes(translated), `unexpected fallback: ${key}`);
  }
});

test("document title, brand, no-script and all field, action, option, and finding labels are covered", () => {
  assert.match(index, /<title>SahayakAI \| Local quote preview<\/title>/u);
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/iu);
  assert.match(draft.staticCopy.documentTitle, /^SahayakAI \| /u);
  assert.match(draft.staticCopy.noScript, /JavaScript தேவை/u);
  assert.ok(Object.values(draft.staticCopy).every((value) => tamil.test(value) && !placeholder.test(value)));
  const directlyUsed = [...app.matchAll(/\bT\('([A-Za-z_][A-Za-z0-9_]*)'\)/g)]
    .map((match) => match[1]).filter((key) => key !== "f_");
  const allFindings = ["destination", "origin", "spec", "unit", "quantity", "channel",
    "expired", "date", "future", "price", "tax", "transport", "unavailable"];
  const controls = ["origin", "destination", "market", "retail", "wholesale",
    "direct", "gachibowli", "markapur", "spec", "container250", "container500", "label40", "unit",
    "item", "pack", "quantity", "price", "tax", "transport", "taxAdd", "transportAdd",
    "included", "extra", "unknown", "choose", "contextDate", "observed", "valid", "sample",
    "reset", "compare", "venueA", "venueB"];
  assert.ok([...directlyUsed, ...allFindings.map((key) => "f_" + key),
    ...controls].every((key) => draft.lookup(key).status === "draft_text"));
});

test("same terms, sourced destination, exact units and expiry are distinct conditions", () => {
  assert.match(draft.copy.lead, /பொருள்.+அளவு.+சேர வேண்டிய இடம்.+மட்டுமே/u);
  assert.match(draft.copy.origin, /புறப்படும்/u);
  assert.match(draft.copy.destination, /சேர வேண்டிய/u);
  assert.notEqual(draft.copy.origin, draft.copy.destination);
  assert.match(draft.copy.pack, /25 பொருட்கள்/u);
  assert.match(draft.copy.f_unit, /ஒரு பொருளுக்கா.+ஒரு பேக்குக்கா.+பொருத்தம் இல்லை/u);
  assert.match(draft.copy.f_expired, /முன்பே.+காலக்கெடு முடிந்துவிட்டது/u);
  assert.match(draft.copy.f_future, /தேதிக்குப் பிறகுதான்/u);
  assert.match(draft.copy.f_date, /கடைசித் தேதி.+முன் இருக்கக் கூடாது/u);
});

test("tax and freight are whole-quantity amounts; unknown never becomes zero or a recommended winner", () => {
  assert.match(draft.copy.charges, /ஒரு பொருளுக்கான தொகையை அல்ல.+மொத்த அளவு.+உறுதியாகத் தெரிந்தால் மட்டுமே 0/u);
  assert.match(draft.copy.taxAdd, /மொத்த அளவுக்கான வரி/u);
  assert.match(draft.copy.transportAdd, /மொத்த அளவுக்கான போக்குவரத்து/u);
  assert.match(draft.copy.f_tax, /சேர்ந்துள்ளதா.+தனியாக இருந்தால்/u);
  assert.match(draft.copy.f_transport, /சேர்ந்துள்ளதா.+தனியாக இருந்தால்/u);
  assert.match(draft.copy.unknown, /தெரியவில்லை/u);
  assert.doesNotMatch(draft.copy.unknown, /0|சுழி/u);
  assert.match(draft.copy.matchedHelp, /வரி.+போக்குவரத்து.+பரிந்துரை அல்ல/u);
  assert.match(draft.copy.noMatch, /முழுமையாக இல்லாவிட்டால்.+குறைவு என்று காட்ட மாட்டோம்/u);
  assert.match(draft.copy.policy, /உண்மையான சந்தை விலைகள் அல்ல.+தொடர்பு.+அனுப்பப்படாது.+பணம் செலுத்துவதோ.+நடக்காது.+அழிந்துவிடும்/u);
});

test("focus-related labels and live result, edit, reset and error copy are present, not a UI claim", () => {
  assert.match(app, /role="status" aria-live="polite" aria-atomic="true"/u);
  for (const target of ["destination", "title-a", "result-title"]) {
    assert.ok(app.includes("render('" + target + "')"), target);
  }
  for (const key of ["output", "empty", "matched", "blocked", "notCurrent", "invalidContext",
    "unavailable", "verify", "confirm", "reset", "sample", "compare"]) {
    assert.ok(tamil.test(draft.lookup(key).text), key);
  }
  assert.match(draft.copy.notCurrent, /மாறியுள்ளன.+மீண்டும் ஒப்பிடுங்கள்/u);
  assert.match(draft.copy.empty, /அதுவரை மொத்தத் தொகை எதுவும் காட்டப்படாது/u);
  assert.match(draft.copy.invalidContext, /1 முதல் 500/u);
});

test("unknown keys, inherited values and other language names cannot silently fall back", () => {
  for (const key of ["no_key", "unknown_locale", "title ", "constructor", "__proto__", "en", {}, null]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(draft.lookup("unavailable"), { status: "draft_text", text: draft.copy.unavailable });
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.LocalQuotePreviewTamilDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(index, /ta-quotes\.js|LocalQuotePreviewTamilDraft/);
  assert.match(app, /const locales=\['te','hi','en'\]/);
});
