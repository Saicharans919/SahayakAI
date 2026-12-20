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
const markup = "frontend/open-business-intake/index.html";
const baseFile = "frontend/locale-readiness/drafts/kn.js";
function pinnedBlob(file) {
  assert.ok([intake, markup, baseFile].includes(file));
  return execFileSync("git", ["--no-pager", "cat-file", "blob", wave8 + ":" + file], {
    cwd: repo, encoding: "utf8",
  });
}
const pinnedApp = pinnedBlob(intake);
const pinnedMarkup = pinnedBlob(markup);
const oldDraft = pinnedBlob(baseFile);
const oldCopy = readCopy(oldDraft, true);
const nextCopy = readCopy(pinnedApp);
const report = buildReport();
const filename = path.join(__dirname, "kn-next-step-intake-delta.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const draft = cjs.exports;
const kannada = /\p{Script=Kannada}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[{A-Za-z]|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("only the 12 exact pinned Wave 8 intake additions have standalone Kannada strings", () => {
  assert.equal(report.baselineRevision, baseline);
  assert.equal(report.nextRevision, wave8);
  assert.equal(draft.baselineRevision, baseline);
  assert.equal(draft.sourceRevision, wave8);
  assert.equal(draft.locale, "kn");
  assert.equal(draft.localeName, "ಕನ್ನಡ");
  assert.equal(draft.surface, "open-business-intake");
  assert.equal(draft.scope, "wave8_added_intake_copy_only");
  assert.equal(report.openIntake.baselineKeyCount, 72);
  assert.equal(report.openIntake.integratedKeyCount, 84);
  assert.equal(report.openIntake.added.length, 12);
  assert.deepEqual(report.openIntake.removed, []);
  assert.deepEqual(report.openIntake.changed, []);
  assert.deepEqual(Object.keys(draft.copy).sort(), report.openIntake.added);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), report.openIntake.added);
  for (const [key, value] of Object.entries(draft.copy)) {
    assert.ok(value.trim() && kannada.test(value), key);
    assert.doesNotMatch(value, /[A-Za-z]/u, key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok(!Object.values(nextCopy[key]).includes(value), key);
    assert.equal(Object.hasOwn(oldCopy, key), false);
    assert.deepEqual(draft.lookup(key), { status: "draft_text", text: value });
  }
});

test("historical 72 keys stay separate; a test-only key union does not certify a pack or newer checklist", () => {
  assert.ok(oldDraft.includes('sourceRevision: "' + baseline + '"'));
  assert.equal(Object.keys(oldCopy).length, 72);
  assert.deepEqual(Object.keys({ ...oldCopy, ...draft.copy }).sort(), Object.keys(nextCopy).sort());
  assert.equal(report.earlierIntakeDrafts.kn.nextIntakeAndBundle.certifiesLatestBundle, false);
  for (const key of ["language", "planningNote", "quotePractice", "quoteNewTab", "customerPractice",
    "evidenceChecklist", "selectEvidenceTopic", "evidenceCheckNext"]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null }, key);
  }
});

test("the two new markup labels treat review as acknowledgment and distinguish four affected roles", () => {
  assert.deepEqual(report.openIntake.htmlBindings, {
    baseline: 27, next: 29, added: ["cueReviewed", "quoteTools"], removed: [],
  });
  for (const key of report.openIntake.htmlBindings.added) {
    assert.ok(pinnedMarkup.includes('data-copy="' + key + '"'));
    assert.equal(draft.lookup(key).status, "draft_text");
  }
  const c = draft.copy;
  assert.match(c.cueReview, /ಮುಂದುವರಿಸುವ ಮೊದಲು.*ಬದಲಾಗಿದೆ ಅಂತ ನೋಡಿ:$/u);
  assert.match(c.cueReviewed, /ಬದಲಾವಣೆಯನ್ನು ನೋಡಿದೆ/u);
  assert.doesNotMatch(c.cueReviewed, /ಒಪ್ಪಿದೆ|ಅನುಮತಿ|ಖಚಿತಪಡಿಸಿದೆ/u);
  assert.match(c.cue_offerKey, /ವ್ಯಾಪಾರದ ಯೋಚನೆ/u);
  assert.match(c.cue_buyerKey, /ಖರೀದಿಸಬಹುದಾದವರು/u);
  assert.match(c.cue_operatingKey, /ಕೆಲಸ ಮಾಡುವ ಪ್ರದೇಶ/u);
  assert.match(c.cue_sellingKey, /ಮಾರುವ ಅಥವಾ ಒಪ್ಪಿಸುವ ಪ್ರದೇಶ/u);
  assert.notEqual(c.cue_sellingKey, c.cue_operatingKey);
});

test("next-action cues protect privacy, do not verify prices, and preserve no transfer and no spend", () => {
  const c = draft.copy;
  assert.match(c.cueAskBuyer, /ಖರೀದಿಸಬಹುದು ಅಂತ.*ಒಂದು ಗುಂಪನ್ನು ಹೇಳಿ.*ಯಾರ ಹೆಸರೂ ಬೇಡ/u);
  assert.match(c.cueMissingCost, /ಒಂದು ಖರ್ಚನ್ನು ಆರಿಸಿ.+ಘಟಕ, ಪ್ರಮಾಣ ಮತ್ತು ತಲುಪಿಸಬೇಕಾದ ಪ್ರದೇಶ.+ತೆರಿಗೆ ಮತ್ತು ಸಾಗಣೆ ವೆಚ್ಚ/u);
  assert.match(c.cueMissingCost, /ಯಾವುದೇ ಬೆಲೆ ವಿವರವನ್ನು ಪರಿಶೀಲಿಸಿ ಖಚಿತಪಡಿಸಿಲ್ಲ/u);
  assert.match(c.cueNoSpend, /ಕಲ್ಪಿತ ಗ್ರಾಹಕರಿಗಾಗಿ.+ಕಾಗದದ ಮೇಲೆ ಒಮ್ಮೆ.+ಹಣ ಖರ್ಚು ಮಾಡಬೇಡಿ/u);
  assert.match(c.estimatePractice, /ಖರ್ಚನ್ನು ಅಂದಾಜು ಮಾಡಿ ನೋಡಿ/u);
  assert.match(c.estimateHint, /ಹೊಸ ಟ್ಯಾಬ್‌ನಲ್ಲಿ ಖಾಲಿ ಅಭ್ಯಾಸ.+ಇಲ್ಲಿ ಬರೆದದ್ದು ಅಲ್ಲಿಗೆ ಹೋಗುವುದಿಲ್ಲ.+ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ/u);
  assert.match(c.quoteTools, /ಎರಡು ಕಲ್ಪಿತ ಬೆಲೆ ವಿವರಗಳನ್ನು ಹೋಲಿಸಿ/u);
});

test("frozen review-only export does not touch live APIs or enable a locale", () => {
  const forbidden = ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"];
  const sandbox = {};
  for (const key of forbidden) Object.defineProperty(sandbox, key, {
    get() { throw new Error("draft touched " + key); },
  });
  vm.runInContext(source, vm.createContext(sandbox));
  const visible = sandbox.OpenBusinessKannadaNextStepDeltaDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessKannadaNextStepDeltaDraft"]);
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_delta");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy));
  for (const key of ["__proto__", "constructor", "kn", "cueReviewed ", null, {}])
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(visible, key), false);
  assert.doesNotMatch(pinnedMarkup, /kn-next-step-intake-delta\.js|<option\s+value="kn"/u);
  assert.match(pinnedApp, /const locales = \['te', 'hi', 'en'\];/u);
});
