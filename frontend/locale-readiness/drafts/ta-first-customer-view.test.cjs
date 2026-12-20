const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { buildReport } = require("../locale-delta.cjs");

const sourceRevision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const sourcePath = "frontend/first-customer-practice/view.js";
const repo = path.resolve(__dirname, "..", "..", "..");
const app = execFileSync("git", ["show", `${sourceRevision}:${sourcePath}`], {
  cwd: repo, encoding: "utf8",
});
const literal = app.match(/const copy = Object\.freeze\(({[\s\S]*?\n  })\);\r?\n\r?\n  const status/);
assert.ok(literal, "review the pinned widget dictionary before updating the draft");
const pinned = vm.runInNewContext(`(${literal[1]})`);
const file = path.join(__dirname, "ta-first-customer-view.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const draft = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 54 reusable-view keys match the pinned source, not the first-customer host", () => {
  const delta = buildReport();
  assert.equal(delta.integratedRevision, sourceRevision);
  assert.equal(delta.otherSurfaces["first-customer-widget"].source, sourcePath);
  assert.equal(delta.otherSurfaces["first-customer-widget"].keyCount, 54);
  assert.notEqual(delta.otherSurfaces["first-customer-shell"].source, sourcePath);
  assert.equal(draft.sourceRevision, sourceRevision);
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.surface, "first-customer-widget");
  assert.equal(Object.keys(pinned).length, 54);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinned).sort());
  for (const [key, sourceStrings] of Object.entries(pinned)) {
    const translated = draft.copy[key];
    assert.ok(translated.trim() && tamil.test(translated), key);
    assert.doesNotMatch(translated, placeholder, key);
    assert.doesNotMatch(translated, /[A-Za-z]/u, key);
    assert.ok(!sourceStrings.includes(translated), `found fallback text for ${key}`);
  }
});

test("all option groups, labels, examples, feedback, and privacy/correction choices are present", () => {
  const publicKeys = [
    "title", "notice", "start", "handover", "time", "quantity", "channel", "price",
    "comparison", "a", "b", "usual", "neither", "unsure", "example", "sample", "lead", "later",
    "smaller", "larger", "pointOne", "pointTwo", "pickup", "counter", "delivery",
    "exception", "missed_handover", "unavailable_item", "out_of_scope", "cannot_finish", "refusal", "other",
    "fallback", "stop_unavailable", "recheck_on_paper", "time_dry_run", "roleplay", "sketch",
    "compareAgain", "stop", "stopped", "practise", "revise", "pause", "unknown", "missing", "noDetail",
    "noAction", "buyer", "buyerNeed", "sellingLocality", "usualWay", "offerUnit", "capacity",
  ];
  assert.equal(new Set(publicKeys).size, 54);
  for (const key of publicKeys) assert.equal(draft.lookup(key).status, "draft_text", key);
  assert.match(draft.copy.start, /கடந்த முறை.+மாறாமல்.+ஒரு விஷயத்தை மட்டும் மாற்றுங்கள்/u);
  assert.match(draft.copy.sample, /ஒரே பொருள்.+ஒரே இடம்.+இரண்டு நேரங்கள்.+கற்பனை.+மாலை 6 மணிக்குப் பிறகுதான்/u);
  assert.match(draft.copy.usual, /வழக்கமான/u);
  assert.match(draft.copy.neither, /இரண்டு வழியும் பொருந்தாது/u);
  assert.match(draft.copy.unsure, /உறுதியாகத் தெரியவில்லை/u);
  assert.match(draft.copy.price, /மாதிரி விலை மட்டுமே/u);
});

test("fictional fit is practice only; uncertainty and refusal do not become demand, sale or payment", () => {
  assert.match(draft.copy.notice, /கற்பனை ஒத்திகை மட்டுமே.+ஆதாரம் அல்ல.+விற்பனையும் பணப் பரிமாற்றமும்.+நடக்காது/u);
  assert.match(draft.copy.practise, /கற்பனை.+ஒத்திகையாக மட்டும்/u);
  assert.match(draft.copy.revise, /ஒரு விஷயத்தை மட்டும்.+மீண்டும் ஒப்பிடுங்கள்/u);
  assert.match(draft.copy.pause, /எதையும் வாங்கவோ ஏற்பாடு செய்யவோ தேவையில்லை/u);
  assert.match(draft.copy.unknown, /தெரியவில்லை/u);
  assert.match(draft.copy.missing, /தெரியாத ஒரு விவரத்தை.+கற்பனை உதாரணத்தை/u);
  assert.match(draft.copy.refusal, /வேண்டாம் என்று சொன்னார்கள்/u);
  assert.match(draft.copy.fallback, /செலவு செய்யாமல்/u);
  assert.match(draft.copy.noAction, /அனுப்பவோ.+முன்பதிவு செய்யவோ.+பணம் செலுத்தவோ முடியாது/u);
  assert.match(draft.copy.noDetail, /பெயர் எதுவும் இல்லாத.+தனிப்பட்ட விவரங்களையும் எழுத வேண்டாம்/u);
});

test("focus-associated captions, correction and clear copy are covered without asserting rendered access", () => {
  assert.match(app, /group\.setAttribute\("aria-label", prompt\)/u);
  assert.match(app, /heading\.tabIndex = -1/u);
  assert.match(app, /if \(focus\) heading\.focus\(\)/u);
  assert.match(app, /initEvent\("first-customer-practice-clear", true, false\)/u);
  for (const key of ["comparison", "exception", "fallback", "unknown", "noDetail", "compareAgain", "stop", "stopped"]) {
    assert.ok(tamil.test(draft.lookup(key).text));
  }
  assert.match(draft.copy.compareAgain, /மீண்டும் ஒப்பிடுங்கள்/u);
  assert.match(draft.copy.stop, /நிறுத்தி.+அழித்துவிடுங்கள்/u);
  assert.match(draft.copy.stopped, /விவரங்கள் அழிக்கப்பட்டன.+எதுவும் சேமிக்கப்படவில்லை/u);
});

test("unknown or inherited keys never echo or fall back; browser draft stays inert and unreleased", () => {
  for (const key of ["unknown-private-draft", "hesitation", "constructor", "__proto__", "en", "stop ", null, {}]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.FirstCustomerViewTamilDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(app, /FirstCustomerViewTamilDraft|ta-first-customer-view\.js/u);
});
