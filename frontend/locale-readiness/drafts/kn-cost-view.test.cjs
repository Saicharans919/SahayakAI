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
assert.ok(dictionary && examples, "review the delivered view's copy and example shape before updating");
const pinnedCopy = vm.runInNewContext(`(${dictionary[1]})`);
const pinnedExamples = vm.runInNewContext(`(${examples[1]})`);
const filename = path.join(__dirname, "kn-cost-view.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const draft = cjs.exports;
const kannada = /\p{Script=Kannada}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 88 view keys exactly match the delivered dictionary, with no translations copied from source", () => {
  assert.equal(draft.locale, "kn");
  assert.equal(draft.localeName, "ಕನ್ನಡ");
  assert.equal(draft.sourceRevision, revision);
  assert.equal(draft.surface, "business-cost-view");
  assert.equal(Object.keys(pinnedCopy).length, 88);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinnedCopy).sort());
  assert.equal(Object.hasOwn(draft.copy, "ideaHint"), false);
  for (const [key, sourceStrings] of Object.entries(pinnedCopy)) {
    const value = draft.copy[key];
    assert.ok(value.trim() && kannada.test(value), key);
    assert.doesNotMatch(value, /[A-Za-z]/u, key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok(!sourceStrings.includes(value), `unexpected source text for ${key}`);
  }
});

test("all five fictional sample labels use Kannada and preserve the actual field order", () => {
  assert.equal(pinnedExamples.length, 5);
  assert.equal(draft.fictionalSample.length, 5);
  assert.match(pinned, /label:localCopy\[0\],specification:localCopy\[3\],phase:"startup"/u);
  assert.match(pinned, /label:localCopy\[2\],specification:localCopy\[4\],phase:"recurring"/u);
  assert.match(pinned, /idea:localCopy\[1\],destinationId:/u);
  for (const [i, value] of draft.fictionalSample.entries()) {
    assert.ok(kannada.test(value) && !placeholder.test(value));
    assert.ok(!pinnedExamples[i].includes(value));
  }
  assert.match(draft.fictionalSample[0], /ಕಲ್ಪಿತ.+ಪೆಟ್ಟಿಗೆ/u);
  assert.match(draft.fictionalSample[1], /ಕಲ್ಪಿತ ಪ್ರಯತ್ನ/u);
  assert.match(draft.fictionalSample[2], /ಕಲ್ಪಿತ ಕಾಗದದ ಕವಚ/u);
  assert.match(draft.fictionalSample[3], /ಮುಚ್ಚಳವಿರುವ ಸಾಮಾನ್ಯ ಪೆಟ್ಟಿಗೆ/u);
  assert.match(draft.fictionalSample[4], /ಸಾಮಾನ್ಯ ಕಾಗದದ ಕವಚ/u);
});

test("quote scope and explicit selection remain distinct from unknown transport/tax and assumptions", () => {
  assert.notEqual(draft.copy.origin, draft.copy.destination);
  assert.match(draft.copy.origin, /ಹೊರಡುವ ಪ್ರದೇಶ/u);
  assert.match(draft.copy.destination, /ತಲುಪಬೇಕಾದ ಪ್ರದೇಶ/u);
  assert.match(draft.copy.spec, /ನಿಖರ ವಿವರ.+ಪ್ಯಾಕ್ ಗಾತ್ರ/u);
  assert.match(draft.copy.quoteHint, /ನೀವೇ ಆರಿಸಿ.+ಆರಿಸದ ಬೆಲೆ ಒಟ್ಟು ಲೆಕ್ಕಕ್ಕೆ ಸೇರುವುದಿಲ್ಲ/u);
  assert.match(draft.copy.expired, /ದಿನಾಂಕಕ್ಕೂ ಮೊದಲೇ.+ಅವಧಿ ಮುಗಿದಿದೆ/u);
  assert.match(draft.copy.mismatch, /ಷರತ್ತುಗಳು.+ಸಾಲಿಗೆ ಹೊಂದಿಕೆಯಾಗಿಲ್ಲ/u);
  assert.match(draft.copy.charges, /ತೆರಿಗೆ ಅಥವಾ ಸಾಗಣೆ ವೆಚ್ಚ ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ/u);
  assert.match(draft.copy.taxExtra, /ಇಡೀ ಪ್ರಮಾಣಕ್ಕೆ ಹೆಚ್ಚುವರಿ ತೆರಿಗೆ/u);
  assert.match(draft.copy.transportExtra, /ಇಡೀ ಪ್ರಮಾಣಕ್ಕೆ ಹೆಚ್ಚುವರಿ ಸಾಗಣೆ/u);
  assert.match(draft.copy.assumptionHint, /ಬೆಲೆ ವಿವರ ಅಲ್ಲ.+ಗೊತ್ತಿಲ್ಲದ ಬೆಲೆ/u);
  assert.match(draft.copy.needed, /ಪೂರ್ಣ ಖರ್ಚು ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ/u);
  assert.doesNotMatch(draft.copy.choose, /ಶೂನ್ಯ|₹0/u);
});

test("full fictional first cycle precedes optional business cash; no spend, loan advice or demand claim", () => {
  assert.match(draft.copy.spend, /ಅಂದಾಜು ಮಾತ್ರ.+ಖರ್ಚಾಯಿತು.+ಬೇಡಿಕೆ.+ಸಾಕ್ಷಿಯಲ್ಲ/u);
  assert.match(draft.copy.noAction, /ಖರೀದಿಸುವುದಿಲ್ಲ.+ಕಳುಹಿಸುವುದಿಲ್ಲ.+ಪಾವತಿಸುವುದಿಲ್ಲ/u);
  assert.match(draft.copy.firstCycle, /ಆರಂಭದ ಖರ್ಚು \+ ಮೊದಲ ಪ್ರಯತ್ನ/u);
  assert.match(draft.copy.firstCycleHelp, /ನಿಜವಾದ ಬಿಲ್ ಅಥವಾ ಖರ್ಚಿನ ದಾಖಲೆ ಅಲ್ಲ/u);
  assert.match(draft.copy.funds, /ವ್ಯಾಪಾರಕ್ಕೆ ಮಾತ್ರ.+ಬೇಕಿದ್ದರೆ/u);
  assert.match(draft.copy.fundsHint, /ಪೂರ್ಣ ಖರ್ಚು ಗೊತ್ತಾದ ಮೇಲೆ.+ಕಲ್ಪಿತ ಹಣ.+ಮನೆಯ ಖರ್ಚಿನ ಹಣ ಸೇರಿಸಬೇಡಿ.+ಸಾಲ ಪಡೆಯುವ ಸಲಹೆ ಅಲ್ಲ/u);
  assert.match(draft.copy.fundsUnknown, /ಗೊತ್ತಿಲ್ಲ/u);
  assert.match(draft.copy.fundsZero, /₹0.+ಕಲ್ಪಿತ ವ್ಯಾಪಾರದ ಹಣ ಇಲ್ಲ/u);
  assert.match(draft.copy.noGap, /ಗೊತ್ತಿಲ್ಲದಿದ್ದರೆ.+ಲೆಕ್ಕ ಹಾಕುವುದಿಲ್ಲ/u);
  assert.match(pinned, /if \(!draft\|\|draft\.status!=="complete"\|\|stale\)return/u);
});

test("numeric entry, focus-related errors, pending edits and clear labels do not invent support", () => {
  assert.match(draft.copy.numberQuantityHint, /1 ರಿಂದ 500.+0–9 ಅಥವಾ ೦–೯.+ಬೆರೆಸಬೇಡಿ/u);
  assert.match(draft.copy.numberRupeesHint, /12\.50 ಅಥವಾ ೧೨\.೫೦.+ಅಲ್ಪವಿರಾಮ, \+, − ಬೇಡ/u);
  assert.match(draft.copy.numberRupees, /999999\.99.+ಚುಕ್ಕೆಯ ನಂತರ ಹೆಚ್ಚೆಂದರೆ ಎರಡು.+ಒಂದೇ ಬಗೆಯ/u);
  assert.match(draft.copy.numberSwitch, /ಭಾಷೆ ಬದಲಾಗಿದೆ.+ಸೇರಿಸುವ ಮುನ್ನ ತಿದ್ದಿ/u);
  assert.match(draft.copy.numberPositive, /ಶೂನ್ಯ ಎಂದರೆ ₹0.+ಶೂನ್ಯಕ್ಕಿಂತ ಹೆಚ್ಚು/u);
  assert.match(draft.copy.stale, /ಬದಲಾವಣೆಗಳು ಇನ್ನೂ ಲೆಕ್ಕಕ್ಕೆ ಸೇರಿಲ್ಲ/u);
  assert.match(draft.copy.cleared, /ವಿವರಗಳನ್ನು ಅಳಿಸಲಾಗಿದೆ/u);
  assert.match(pinned, /input\.setAttribute\("aria-describedby"/u);
  assert.match(pinned, /role:"alert"/u);
  assert.match(pinned, /data-cost-focus/u);
});

test("strict draft lookup and browser parity add no runtime locale, picker or readiness flag", () => {
  for (const key of ["missing-view-key", "__proto__", "constructor", "en", "title ", {}, null]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.BusinessCostViewKannadaDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy) && Object.isFrozen(visible.fictionalSample));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.match(pinned, /const localeKeys = \["te","hi","en"\]/u);
  assert.doesNotMatch(pinned, /kn-cost-view\.js|BusinessCostViewKannadaDraft/u);
});
