const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { buildReport } = require("../locale-delta.cjs");

const sourceRevision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const surfacePath = "frontend/first-customer-practice";
const repo = path.resolve(__dirname, "..", "..", "..");
const fromPinned = (name) => execFileSync("git", ["show", `${sourceRevision}:${surfacePath}/${name}`], {
  cwd: repo, encoding: "utf8",
});
const app = fromPinned("app.js");
const index = fromPinned("index.html");
const copyLiteral = app.match(/const C = ({[\s\S]*?\n  });\r?\n  const samples/);
const sampleLiteral = app.match(/const samples = ({[\s\S]*?\n  });\r?\n  const id/);
assert.ok(copyLiteral && sampleLiteral, "review the pinned host's copy and sample shape before updating");
const pinnedCopy = vm.runInNewContext(`(${copyLiteral[1]})`);
const pinnedSamples = vm.runInNewContext(`(${sampleLiteral[1]})`);
const file = path.join(__dirname, "ta-first-customer-shell.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const draft = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 79 pinned host keys match exactly, independently of the reusable widget", () => {
  const delta = buildReport();
  const shell = delta.otherSurfaces["first-customer-shell"];
  assert.equal(delta.integratedRevision, sourceRevision);
  assert.equal(shell.source, surfacePath + "/app.js");
  assert.equal(shell.keyCount, 79);
  assert.notEqual(delta.otherSurfaces["first-customer-widget"].source, shell.source);
  assert.equal(draft.sourceRevision, sourceRevision);
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.surface, "first-customer-shell");
  assert.equal(Object.keys(pinnedCopy).length, 79);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, sourceStrings] of Object.entries(pinnedCopy)) {
    const translated = draft.copy[key];
    assert.ok(translated.trim() && tamil.test(translated), key);
    assert.doesNotMatch(translated, placeholder, key);
    assert.doesNotMatch(translated, /[A-Za-z]/u, key);
    assert.ok(!sourceStrings.includes(translated), `unexpected fallback: ${key}`);
  }
});

test("all 47 HTML text and ARIA bindings plus no-script notice have copy", () => {
  const boundKeys = [...new Set([...index.matchAll(/\bdata-(?:aria-)?t="([^"]+)"/gu)].map((m) => m[1]))];
  assert.equal(boundKeys.length, 47);
  assert.ok(boundKeys.every((key) => draft.lookup(key).status === "draft_text"));
  assert.match(index, /aria-label="[^"]+" data-aria-t="progress"/u);
  assert.match(draft.copy.progress, /படிகள்/u);
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(draft.staticCopy.noScript, /JavaScript தேவை/u);
  assert.ok(tamil.test(draft.staticCopy.noScript) && !placeholder.test(draft.staticCopy.noScript));
});

test("all eight fictional sample fields preserve the host order and the same before/after decision", () => {
  assert.match(app, /const ctx = \['sellingLocality','buyer','buyerNeed','usualWay'\]/);
  assert.match(app, /const shared = \['offerUnit','channel','capacity'\]/);
  assert.match(app, /const facts = \['idea', \.\.\.ctx, \.\.\.shared\]/);
  assert.equal(draft.fictionalSample.length, 8);
  for (const group of Object.values(pinnedSamples)) assert.equal(group.length, draft.fictionalSample.length);
  for (const [i, value] of draft.fictionalSample.entries()) {
    assert.ok(tamil.test(value) && !placeholder.test(value));
    assert.doesNotMatch(value, /[A-Za-z]/u);
    assert.ok(!Object.values(pinnedSamples).some((group) => group[i] === value));
  }
  assert.match(draft.fictionalSample[0], /சைக்கிள் பஞ்சரைச்/u);
  assert.match(draft.fictionalSample[1], /கற்பனையான/u);
  assert.match(draft.fictionalSample[3], /மாலை 6 மணிக்குப் பிறகுதான்/u);
  assert.match(draft.fictionalSample[4], /வழக்கமாக/u);
  assert.match(draft.fictionalSample[5], /ஒரு சைக்கிள் பஞ்சரைச்/u);
  assert.match(draft.fictionalSample[6], /அதே கற்பனை இடத்தில்/u);
  assert.match(draft.fictionalSample[7], /இரண்டு நேரங்களிலும் ஒரு வேலை/u);
});

test("format hints, optional and missing fields, distinct choices, and mismatches remain separate", () => {
  assert.match(draft.copy.contextHelp, /கற்பனையான.+தெரியாதவற்றை நிரப்ப வேண்டாம்/u);
  assert.match(draft.copy.variantsHelp, /ஒரு விஷயத்தை மட்டும்.+தெரியாததை நிரப்ப வேண்டியதில்லை/u);
  assert.match(draft.copy.fitTitle, /விருப்பமிருந்தால்/u);
  assert.match(draft.copy.fitHelp, /முன்கூட்டியே நினைக்க வேண்டாம்/u);
  assert.notEqual(draft.copy.mismatch, draft.copy.unknown);
  assert.match(draft.copy.badTime, /24 மணி நேர.+ஒரு நேரத்தை மட்டும்.+17:00/u);
  assert.match(draft.copy.badQuantity, /1 முதல் 999 வரை.+முழு எண்ணை மட்டும்/u);
  assert.match(draft.copy.timeHint, /ஒரு நேரம் மட்டும்.+17:00/u);
  assert.match(draft.copy.quantityHint, /ஒரு முழு எண் மட்டும்.+3/u);
  assert.match(draft.copy.missingOptions, /முதல் தேர்வுக்கும் இரண்டாவது தேர்வுக்கும் வெவ்வேறு/u);
  assert.match(draft.copy.missingUsual, /இரண்டு தேர்வுகளிலிருந்தும் வேறுபட்ட.+வழக்கமான/u);
});

test("fictional practice cannot imply demand or spent cash; errors and clear have distinct feedback", () => {
  assert.match(draft.copy.simulation, /கற்பனை ஒத்திகை.+விற்பனை எதுவும் நடக்கவில்லை.+ஆதாரம் அல்ல/u);
  assert.match(draft.copy.repairable, /செலவு செய்யாமல் ஒரு விஷயத்தை/u);
  assert.match(draft.copy.nextStep, /செலவு செய்யாமல்/u);
  assert.match(draft.copy.unknownStep, /வாங்கும் ஆர்வம் என்று எண்ண வேண்டாம்/u);
  assert.match(draft.copy.scope, /வாங்கவோ.+பணம் செலுத்தவோ.+விண்ணப்பிக்கவோ.+தொடர்புகொள்ளவோ முடியாது/u);
  assert.match(draft.copy.privacy, /பெயர்.+தொலைபேசி.+முகவரி.+ஆர்டர்.+சேமிக்கவோ அனுப்பவோ/u);
  assert.match(draft.copy.omitted, /அழிக்கப்பட்டன.+தனிப்பட்ட விவரங்கள் இல்லாத/u);
  assert.match(draft.copy.cleared, /விவரங்கள் அழிக்கப்பட்டன.+எதுவும் சேமிக்கப்படவில்லை/u);
  assert.match(app, /if \(focus\) id\(headings\[next\]\)\.focus\(\)/u);
  assert.match(index, /role="status" aria-live="polite" aria-atomic="true"/u);
  assert.match(app, /fill\(id\('variant-error'\),T\(axis === 'time' \? 'badTime':'badQuantity'\)\)/u);
});

test("strict lookup and inert browser draft never add a picker language or leak raw unknown keys", () => {
  for (const key of ["not_in_host", "constructor", "__proto__", "ta", "language ", null, {}]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.FirstCustomerShellTamilDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy) && Object.isFrozen(visible.fictionalSample));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(index, /<option\s+value="ta"|ta-first-customer-shell\.js/);
});
