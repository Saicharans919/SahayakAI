"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const sourceFile = "frontend/open-business-intake/operations-view.js";
const repo = path.resolve(__dirname, "..", "..", "..");
const pinned = (relativePath) => execFileSync("git", ["show", `${revision}:${relativePath}`],
  { cwd: repo, encoding: "utf8" });
const originalView = pinned(sourceFile);
const html = pinned("frontend/open-business-intake/index.html");
const copyBlock = originalView.match(/const copy = Object\.freeze\(({[\s\S]*?\n  })\);\r?\n  const langOf/);
assert.ok(copyBlock, "Expected the exact pinned operations copy declaration");
const originalCopy = vm.runInNewContext(`(${copyBlock[1]})`);

const file = path.join(__dirname, "kn-operations.js");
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
  assert.doesNotMatch(text, /[A-Za-z]/u, label);
  assert.doesNotMatch(text, /[\u0C00-\u0C7F\u0900-\u097F]/u, label);
}

test("the Kannada operations draft covers every pinned copy key and only those 62 keys", () => {
  assert.equal(kn.sourceRevision, revision);
  assert.equal(kn.sourceFile, sourceFile);
  assert.equal(kn.surface, "open-business-operations");
  assert.equal(kn.locale, "kn");
  assert.equal(kn.localeName, "ಕನ್ನಡ");
  assert.equal(kn.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(originalCopy).length, 62);
  assert.deepEqual(Object.keys(kn.copy).sort(), Object.keys(originalCopy).sort());
  for (const [key, sourceValues] of Object.entries(originalCopy)) {
    verifyString(kn.copy[key], key);
    assert.ok(!sourceValues.includes(kn.copy[key]), `Unexpected source fallback: ${key}`);
  }
});

test("review and keyboard headings describe the next step, not approval or a completed action", () => {
  const headings = [...originalView.matchAll(/keyboardHeading\("h[1-6]", "([A-Za-z0-9_]+)"/g)]
    .map((match) => match[1]);
  assert.deepEqual(headings, ["exceptionTitle", "title"]);
  for (const key of headings.concat([
    "nextUnknown", "unknown", "needs_context", "needs_review", "proposed",
    "nextReview", "goReview", "reviewed", "didReview", "editContext", "saveContext",
    "editStage", "stageLabel", "saveStage", "stop", "stopped", "order", "delivery", "payment",
  ])) verifyString(kn.copy[key], key);
  assert.match(originalView, /button\("goReview"/);
  assert.match(originalView, /button\("didReview"/);
  assert.match(originalView, /data-op-focus/);
  assert.match(kn.copy.nextUnknown, /ಮೊದಲು ಈ ಒಂದು ವಿಷಯ/u);
  assert.match(kn.copy.goReview, /ಈ ಹಂತಕ್ಕೆ ಹೋಗಿ/u);
  assert.match(kn.copy.needs_review, /ತಿದ್ದುಪಡಿ ಬಳಿಕ.+ಮತ್ತೆ ನೋಡಿ/u);
  assert.match(kn.copy.reviewed, /ಮತ್ತೆ ನೋಡಿದ್ದೀರಿ/u);
  assert.match(kn.copy.didReview, /ನಾನು.+ಮತ್ತೆ ನೋಡಿದೆ/u);
  for (const key of ["confirmed", "reviewed", "didReview", "saveContext", "saveStage"]) {
    assert.doesNotMatch(kn.copy[key], /ಅನುಮತಿ ಕೊಟ್ಟಿದೆ|ಅನುಮೋದಿಸಲಾಗಿದೆ|ಪಾವತಿ ಪೂರ್ಣವಾಗಿದೆ/u, key);
  }
});

test("fictional state, unknown, privacy, handover and no-payment boundaries remain explicit", () => {
  const { copy } = kn;
  assert.match(copy.intro, /ಅಭ್ಯಾಸ ಮಾತ್ರ.+ಆರ್ಡರ್ ಕೊಡುವುದಿಲ್ಲ.+ಪಾವತಿಯನ್ನೂ ದಾಖಲಿಸುವುದಿಲ್ಲ/u);
  assert.match(copy.privacy, /ಕಲ್ಪಿತ.+ಹೆಸರು.+ಫೋನ್.+ವಿಳಾಸ.+ಖಾತೆ ವಿವರಗಳನ್ನು ಬರೆಯಬೇಡಿ/u);
  assert.match(copy.confirmed, /ನೀವು ಹೇಳಿದ ಮಾಹಿತಿ.+ಪರಿಶೀಲಿಸಿಲ್ಲ/u);
  assert.match(copy.contextNote, /ಬೇರೆ ಮೂಲದಿಂದ ಇದನ್ನು ಖಚಿತಪಡಿಸಿಲ್ಲ/u);
  assert.match(copy.noOtherUnknowns, /ನಿಜವಾದ ಪರಿಸ್ಥಿತಿಯನ್ನು ಇನ್ನೂ ಪರಿಶೀಲಿಸಬೇಕು/u);
  assert.match(copy.stepsHint, /ಯಾವುದೂ ಇನ್ನೂ ಮುಗಿದಿಲ್ಲ/u);
  assert.match(copy.proposed, /ಇನ್ನೂ ಮಾಡಿಲ್ಲ/u);
  assert.match(copy.ask_which_request_detail_is_missing, /ಆರ್ಡರ್ ಎಂದು ಪರಿಗಣಿಸಬೇಡಿ/u);
  assert.match(copy.do_not_mark_handover_complete_when_unclear, /ಕೊಟ್ಟಿದ್ದಾಗಿ ಗುರುತಿಸಬೇಡಿ/u);
  assert.match(copy.do_not_mark_payment_received_when_unconfirmed,
    /ಹಣ ಬಂದಿದೆ ಎಂದು ಗುರುತಿಸಬೇಡಿ.+ಹಣ ಪಡೆಯಲು, ಕಳುಹಿಸಲು ಅಥವಾ ಪಾವತಿ ದಾಖಲಿಸಲು ಆಗುವುದಿಲ್ಲ/u);
  assert.match(copy.actual_buyer_requirements_unverified, /ಇನ್ನೂ ಖಚಿತವಾಗಿಲ್ಲ/u);
  assert.match(copy.stopped, /ಅಳಿಸಲಾಗಿದೆ.+ಏನನ್ನೂ ಉಳಿಸಿಲ್ಲ/u);
  assert.notEqual(copy.sellingLocality, copy.operatingLocality);
});

test("unknown, malformed and prototype keys never echo or select a fallback", () => {
  const accidentalKeys = ["", null, 10, {}, [], "__proto__", "constructor", "prototype", " title", "title ", "hi", "te", "missing"];
  for (const key of accidentalKeys) {
    assert.deepEqual(kn.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(kn.lookup("unknown"), { status: "draft_text", text: kn.copy.unknown });
  assert.deepEqual(kn.lookup("goReview"), { status: "draft_text", text: kn.copy.goReview });
  assert.equal(Object.hasOwn(kn.copy, "__proto__"), false);
});

test("classic-script import only exposes frozen review lookup, not UI behavior or a readiness flag", () => {
  const hints = {};
  for (const key of ["document", "navigator", "localStorage", "sessionStorage", "indexedDB", "fetch", "XMLHttpRequest"]) {
    Object.defineProperty(hints, key, { get() { throw new Error("Unexpected access to " + key); } });
  }
  const browser = vm.createContext(hints);
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessKannadaOperationsDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(kn.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "mount", "ttsReady", "asrReady", "nativeReviewProof", "browserReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.doesNotMatch(html, /<option\s+value=["']kn["']|drafts\/kn-operations\.js/);
  assert.doesNotMatch(originalView, /OpenBusinessKannadaOperationsDraft/);
});
