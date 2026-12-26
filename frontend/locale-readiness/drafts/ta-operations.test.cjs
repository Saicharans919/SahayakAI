const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { buildReport } = require("../locale-delta.cjs");

const sourceRevision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const sourcePath = "frontend/open-business-intake/operations-view.js";
const repo = path.resolve(__dirname, "..", "..", "..");
const pinned = execFileSync("git", ["show", `${sourceRevision}:${sourcePath}`], {
  cwd: repo, encoding: "utf8",
});
const literal = pinned.match(/const copy = Object\.freeze\(({[\s\S]*?\n  })\);\r?\n  const langOf/);
assert.ok(literal, "review the pinned static dictionary shape before updating this draft");
const pinnedCopy = vm.runInNewContext(`(${literal[1]})`);
const file = path.join(__dirname, "ta-operations.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const draft = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("draft has all 62 keys of the exact pinned view, with no source-language or placeholder fallback", () => {
  const report = buildReport();
  assert.equal(report.integratedRevision, sourceRevision);
  assert.equal(report.otherSurfaces["operating-rehearsal"].source, sourcePath);
  assert.equal(report.otherSurfaces["operating-rehearsal"].keyCount, 62);
  assert.equal(draft.sourceRevision, sourceRevision);
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.surface, "operating-rehearsal");
  assert.equal(Object.keys(pinnedCopy).length, 62);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, sourceStrings] of Object.entries(pinnedCopy)) {
    const translated = draft.copy[key];
    assert.ok(translated.trim() && tamil.test(translated), key);
    assert.doesNotMatch(translated, placeholder, key);
    assert.doesNotMatch(translated, /[A-Za-z]/u, key);
    assert.ok(!sourceStrings.includes(translated), `unexpected fallback: ${key}`);
  }
});

test("copy keeps user statements unchecked and proposed or reviewed steps separate from completion", () => {
  assert.match(draft.copy.confirmed, /நீங்கள் சொன்னவை.+சரிபார்க்கப்படவில்லை/u);
  assert.match(draft.copy.contextNote, /வேறு ஆதாரம் கொண்டு சரிபார்க்கப்படவில்லை/u);
  assert.match(draft.copy.unknown, /தெரியவில்லை/u);
  assert.match(draft.copy.noOtherUnknowns, /இன்னும் சரிபார்க்க வேண்டும்/u);
  assert.match(draft.copy.stepsHint, /வேலை முடிந்துவிட்டதாக அர்த்தமில்லை/u);
  assert.match(draft.copy.proposed, /வேலை இன்னும் நடக்கவில்லை/u);
  assert.match(draft.copy.reviewed, /மீண்டும் பார்த்தீர்கள்/u);
  assert.doesNotMatch(draft.copy.reviewed, /ஒப்புதல்|உறுதிசெய்/u);
  assert.notEqual(draft.copy.sellingLocality, draft.copy.operatingLocality);
  assert.match(draft.copy.finishHint, /ஊகித்து முடிந்ததாகக் குறிக்க வேண்டாம்/u);
});

test("order, handover, payment, and personal-data outcomes do not claim an action occurred", () => {
  assert.match(draft.copy.intro, /ஒத்திகை மட்டுமே.+ஆர்டர்.+ஒப்படைக்க.+பணம்.+முடியாது/u);
  assert.match(draft.copy.privacy, /கற்பனை.+பெயர்.+தொலைபேசி.+முகவரி.+கணக்கு.+வேண்டாம்/u);
  assert.match(draft.copy.ask_which_request_detail_is_missing, /ஆர்டராகக் கணக்கிட வேண்டாம்/u);
  assert.match(draft.copy.do_not_mark_handover_complete_when_unclear, /ஒப்படைத்ததாகக் குறிக்க வேண்டாம்/u);
  assert.match(draft.copy.do_not_mark_payment_received_when_unconfirmed, /பணம் வந்ததாகக் குறிக்க வேண்டாம்.+பெறவோ.+அனுப்பவோ.+பதிவு.+முடியாது/u);
  assert.match(draft.copy.personal_detail_not_used, /பயன்படுத்தப்படவில்லை/u);
});

test("focus, corrections, visibility, error and clear messages have usable draft copy", () => {
  assert.match(pinned, /"data-op-focus": "review-next"|"data-op-focus":"review-next"/);
  assert.match(pinned, /"data-op-focus": "error"|"data-op-focus":"error"/);
  assert.match(pinned, /role:"alert"/);
  assert.match(pinned, /role:"status"/);
  for (const key of ["title", "nextUnknown", "nextReview", "goReview", "needs_context",
    "needs_review", "didReview", "exceptionTitle", "unavailable", "invalid", "stop", "stopped"]) {
    assert.equal(draft.lookup(key).status, "draft_text");
    assert.ok(tamil.test(draft.lookup(key).text));
  }
  assert.match(draft.copy.nextReview, /முதலில் மீண்டும் பாருங்கள்/u);
  assert.match(draft.copy.goReview, /படிக்குச் செல்லுங்கள்/u);
  assert.match(draft.copy.stop, /நிறுத்தி விவரங்களை அழித்துவிடுங்கள்/u);
  assert.match(draft.copy.stopped, /இந்த ஒத்திகையின் விவரங்கள் அழிக்கப்பட்டன.+எதுவும் சேமிக்கப்படவில்லை/u);
});

test("unknown and inherited keys fail closed; draft is browser-testable but never enabled", () => {
  for (const key of ["unknown-variant", "constructor", "__proto__", null, {}, "title ", "kn"]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.OpenBusinessOperationsTamilDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(pinned, /OpenBusinessOperationsTamilDraft|ta-operations\.js/);
});
