const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const repo = path.resolve(__dirname, "..", "..", "..");
const pinned = execFileSync("git", ["show", `${revision}:frontend/business-cost-practice/cost-view.js`], {
  cwd: repo, encoding: "utf8",
});
const dictionary = pinned.match(/const copy = Object\.freeze\(({[\s\S]*?\n  })\);\r?\n\r?\n  const localeKeys/);
const examples = pinned.match(/const localCopy=(\[[\s\S]*?\n      \])\.map\(/);
assert.ok(dictionary && examples, "review the delivered view's dictionary and sample array before updating");
const pinnedCopy = vm.runInNewContext(`(${dictionary[1]})`);
const pinnedExamples = vm.runInNewContext(`(${examples[1]})`);
const filename = path.join(__dirname, "ta-cost-view.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const draft = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 88 delivered view keys have Tamil draft text, never the host or fallback keyset", () => {
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.surface, "business-cost-view");
  assert.equal(draft.sourceRevision, revision);
  assert.equal(Object.keys(pinnedCopy).length, 88);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinnedCopy).sort());
  assert.equal(Object.hasOwn(draft.copy, "ideaHint"), false);
  for (const [key, oldStrings] of Object.entries(pinnedCopy)) {
    const value = draft.copy[key];
    assert.ok(value.trim() && tamil.test(value), key);
    assert.doesNotMatch(value, /[A-Za-z]/u, key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok(!oldStrings.includes(value), `unexpected source text for ${key}`);
  }
});

test("all five fictional view sample strings have Tamil equivalents in the pinned field order", () => {
  assert.equal(pinnedExamples.length, 5);
  assert.equal(draft.fictionalSample.length, pinnedExamples.length);
  assert.match(pinned, /label:localCopy\[0\],specification:localCopy\[3\],phase:"startup"/u);
  assert.match(pinned, /label:localCopy\[2\],specification:localCopy\[4\],phase:"recurring"/u);
  assert.match(pinned, /idea:localCopy\[1\],destinationId:/u);
  for (const [i, text] of draft.fictionalSample.entries()) {
    assert.ok(tamil.test(text));
    assert.doesNotMatch(text, placeholder);
    assert.ok(!pinnedExamples[i].includes(text));
  }
  assert.match(draft.fictionalSample[0], /கற்பனை.+பெட்டி/u);
  assert.match(draft.fictionalSample[1], /கற்பனை.+முயற்சி/u);
  assert.match(draft.fictionalSample[2], /கற்பனை.+காகித உறை/u);
  assert.match(draft.fictionalSample[3], /மூடியுள்ள.+பெட்டி/u);
  assert.match(draft.fictionalSample[4], /காகித உறை/u);
});

test("quote scope, unverified charges, zero, and an assumed amount stay distinct", () => {
  assert.notEqual(draft.copy.origin, draft.copy.destination);
  assert.match(draft.copy.origin, /புறப்படும் பகுதி/u);
  assert.match(draft.copy.destination, /சேர வேண்டிய பகுதி/u);
  assert.match(draft.copy.spec, /வகை.+பேக்கில்.+அளவு/u);
  assert.match(draft.copy.quoteHint, /நீங்களே.+தேர்வு செய்யாத விலை மொத்தத்தில் சேராது/u);
  assert.match(draft.copy.mismatch, /இந்தச் செலவு வரிக்குப் பொருந்தவில்லை/u);
  assert.match(draft.copy.expired, /விலை விவரத்தின் காலக்கெடு முடிந்துவிட்டது/u);
  assert.match(draft.copy.charges, /வரி அல்லது போக்குவரத்துச் செலவு இன்னும் தெரியவில்லை/u);
  assert.match(draft.copy.taxExtra, /மொத்த அளவுக்கான கூடுதல் வரி/u);
  assert.match(draft.copy.transportExtra, /மொத்த அளவுக்கான கூடுதல் போக்குவரத்துச் செலவு/u);
  assert.match(draft.copy.assumptionHint, /விலை விவரம் அல்ல.+பதிலாக அதைச் சேர்க்க மாட்டோம்/u);
  assert.doesNotMatch(draft.copy.choose, /₹0|பூஜ்யம்/u);
  assert.match(draft.copy.needed, /முழுச் செலவு இன்னும் தெரியவில்லை/u);
});

test("fictional cost, first-cycle boundary and gated optional business-only cash are exact", () => {
  assert.match(draft.copy.spend, /செலவு மதிப்பீடு மட்டுமே.+உண்மையில் செலவு.+ஆதாரமாகவோ.+வேண்டாம்/u);
  assert.match(draft.copy.noAction, /வாங்கவோ.+அனுப்பவோ.+பணம் செலுத்தவோ முடியாது.+உண்மையான விலை விவரங்கள்/u);
  assert.match(draft.copy.firstCycle, /தொடக்க ஏற்பாடு \+ முதல் முயற்சி/u);
  assert.match(draft.copy.firstCycleHelp, /உண்மையான பில் அல்லது செலவுப் பதிவு அல்ல/u);
  assert.match(draft.copy.funds, /வியாபாரத்துக்கு மட்டும்.+விருப்பமிருந்தால்/u);
  assert.match(draft.copy.fundsHint, /முழுச் செலவு தெரிந்த பிறகு.+கற்பனைப் பணத்தைப்.+வீட்டுச் செலவுப் பணத்தைச் சேர்க்க வேண்டாம்.+கடன்.+ஆலோசனை அல்ல/u);
  assert.match(draft.copy.fundsUnknown, /தெரியவில்லை/u);
  assert.match(draft.copy.fundsZero, /₹0.+கற்பனைப் பணம் இல்லை/u);
  assert.match(draft.copy.noGap, /தெரியாவிட்டால்.+கணக்கிட மாட்டோம்/u);
  assert.match(draft.copy.stale, /மதிப்பீட்டைப் பயன்படுத்தும் முன்.+சேருங்கள்/u);
  assert.match(pinned, /if \(!draft\|\|draft\.status!=="complete"\|\|stale\)return/u);
});

test("numeric and focus-associated UI labels name Tamil digits, no grouping, and correction states", () => {
  assert.match(draft.copy.numberQuantityHint, /1 முதல் 500 வரை.+0–9 அல்லது ௦–௯.+கலக்க வேண்டாம்/u);
  assert.match(draft.copy.numberRupeesHint, /12\.50 அல்லது ௧௨\.௫௦.+கமா, \+, − வேண்டாம்/u);
  assert.match(draft.copy.numberRupees, /999999\.99.+புள்ளிக்குப் பிறகு இரண்டு.+ஒரே வகை இலக்கங்களைப்/u);
  assert.match(draft.copy.numberSwitch, /மொழி மாறிவிட்டது.+திருத்திய பிறகே/u);
  assert.match(draft.copy.numberPositive, /₹0.+பூஜ்யத்தைவிட அதிகமான/u);
  assert.match(draft.copy.cleared, /விவரங்கள் அழிக்கப்பட்டன/u);
  assert.match(pinned, /input\.setAttribute\("aria-labelledby"/u);
  assert.match(pinned, /input\.setAttribute\("aria-describedby"/u);
  assert.match(pinned, /role:"alert"/u);
  assert.match(pinned, /data-cost-focus/u);
});

test("missing-key lookup stays closed and the draft adds neither runtime flags nor locale wiring", () => {
  for (const key of ["unknown-key", "constructor", "__proto__", "en", "title ", null, {}]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.BusinessCostViewTamilDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy) && Object.isFrozen(visible.fictionalSample));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.match(pinned, /const localeKeys = \["te","hi","en"\]/u);
  assert.doesNotMatch(pinned, /ta-cost-view\.js|BusinessCostViewTamilDraft/u);
});
