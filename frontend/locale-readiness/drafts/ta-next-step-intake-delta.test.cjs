const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { buildReport, readCopy } = require("../next-step-delta.cjs");

const baseline = "e3db06e84173add4e729f2d411f8b1966588c01a";
const wave8 = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const repo = path.resolve(__dirname, "..", "..", "..");
const intake = "frontend/open-business-intake/app.js";
const blob = (revision, name) => execFileSync("git", [
  "--no-pager", "cat-file", "blob", `${revision}:${name}`,
], { cwd: repo, encoding: "utf8" });
const pinnedApp = blob(wave8, intake);
const pinnedMarkup = blob(wave8, "frontend/open-business-intake/index.html");
const oldDraft = blob(wave8, "frontend/locale-readiness/drafts/ta.js");
const oldCopy = readCopy(oldDraft, true);
const nextCopy = readCopy(pinnedApp);
const report = buildReport();
const filename = path.join(__dirname, "ta-next-step-intake-delta.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const draft = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("exactly the 12 pinned Wave 8 additions and no early or later intake-copy keys", () => {
  assert.equal(report.baselineRevision, baseline);
  assert.equal(report.nextRevision, wave8);
  assert.equal(draft.baselineRevision, baseline);
  assert.equal(draft.sourceRevision, wave8);
  assert.equal(draft.scope, "wave8_added_intake_copy_only");
  assert.equal(draft.locale, "ta");
  assert.equal(draft.surface, "open-business-intake");
  assert.equal(report.openIntake.baselineKeyCount, 72);
  assert.equal(report.openIntake.integratedKeyCount, 84);
  assert.deepEqual(report.openIntake.removed, []);
  assert.deepEqual(report.openIntake.changed, []);
  assert.deepEqual(Object.keys(draft.copy).sort(), report.openIntake.added);
  assert.equal(Object.keys(draft.copy).length, 12);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), report.openIntake.added);
  for (const [key, text] of Object.entries(draft.copy)) {
    assert.ok(text.trim() && tamil.test(text), key);
    assert.doesNotMatch(text, /[A-Za-z]/u, key);
    assert.doesNotMatch(text, placeholder, key);
    assert.ok(!Object.values(nextCopy[key]).includes(text), key);
    assert.equal(Object.hasOwn(oldCopy, key), false);
  }
});

test("base 72-key historical draft remains separate; test-only parity does not certify a bundle", () => {
  assert.match(oldDraft, new RegExp('sourceRevision: "' + baseline + '"'));
  assert.equal(Object.keys(oldCopy).length, 72);
  assert.deepEqual(Object.keys({ ...oldCopy, ...draft.copy }).sort(), Object.keys(nextCopy).sort());
  assert.equal(report.earlierIntakeDrafts.ta.nextIntakeAndBundle.certifiesLatestBundle, false);
  for (const key of ["language", "planningNote", "quotePractice", "quoteNewTab", "customerPractice",
    "evidenceChecklist", "selectEvidenceTopic", "evidenceCheckNext"]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null }, key);
  }
});

test("both new markup labels resolve to draft copy, and re-review clearly separates roles and acknowledgment", () => {
  assert.deepEqual(report.openIntake.htmlBindings, {
    baseline: 27, next: 29, added: ["cueReviewed", "quoteTools"], removed: [],
  });
  for (const key of report.openIntake.htmlBindings.added) {
    assert.ok(pinnedMarkup.includes('data-copy="' + key + '"'));
    assert.equal(draft.lookup(key).status, "draft_text");
  }
  assert.match(draft.copy.cueReview, /தொடரும் முன் என்ன மாறியது/u);
  assert.equal(draft.copy.cueReviewed, "மாற்றத்தைப் பார்த்தேன்");
  assert.doesNotMatch(draft.copy.cueReviewed, /ஒப்புதல்|அனுமதி|சரிபார்த்தேன்/u);
  assert.match(draft.copy.cue_offerKey, /வியாபார யோசனை/u);
  assert.match(draft.copy.cue_buyerKey, /வாங்கக்கூடிய/u);
  assert.match(draft.copy.cue_operatingKey, /வேலை செய்யும் பகுதி/u);
  assert.match(draft.copy.cue_sellingKey, /விற்கும் அல்லது ஒப்படைக்கும் பகுதி/u);
});

test("cost remains unverified, buyer remains hypothetical, and companion links imply no transfer", () => {
  assert.match(draft.copy.cueAskBuyer, /யார் வாங்கக்கூடும்.+யாருடைய பெயரும் தேவையில்லை/u);
  assert.match(draft.copy.cueMissingCost, /வரியையும் போக்குவரத்துச் செலவையும்.+அதே அலகு.+அளவு.+பொருள் சேர வேண்டிய பகுதி/u);
  assert.match(draft.copy.cueMissingCost, /எந்த விலை விவரமும் உறுதி செய்யப்படவில்லை/u);
  assert.match(draft.copy.cueNoSpend, /கற்பனை வாடிக்கையாளருக்காகக் காகிதத்தில் ஒருமுறை ஒத்திகை.+செலவு செய்ய வேண்டாம்/u);
  assert.match(draft.copy.estimatePractice, /செலவு மதிப்பீட்டுப் பயிற்சி/u);
  assert.match(draft.copy.estimateHint, /புதிய தாவலில்.+வெறுமையாகத் தொடங்கும்.+அனுப்பப்படாது/u);
  assert.match(draft.copy.quoteTools, /இரண்டு கற்பனை விலைகளை ஒப்பிடுங்கள்/u);
});

test("draft-only classic global does not enable the picker or echo unknown key names", () => {
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.OpenBusinessTamilNextStepDeltaDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_delta");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy));
  for (const key of ["__proto__", "constructor", "ta", "cueReviewed ", null, {}]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(pinnedMarkup, /ta-next-step-intake-delta\.js|<option\s+value="ta"/u);
});
