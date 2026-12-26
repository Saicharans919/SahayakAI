"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const engineCopy = "frontend/open-business-intake/operations-view.js";
const repo = path.resolve(__dirname, "..", "..", "..");
const pinned = (relativePath) => execFileSync("git", ["show", `${revision}:${relativePath}`],
  { cwd: repo, encoding: "utf8" });
const view = pinned(engineCopy);
const html = pinned("frontend/open-business-intake/index.html");
// Parse only the known static declaration extracted from the reviewed pin;
// never start its app or runtime in this copy check.
const copyBlock = view.match(/const copy = Object\.freeze\(({[\s\S]*?\n  })\);\r?\n  const langOf/);
assert.ok(copyBlock, "Expected the pinned operations copy declaration");
const originalCopy = vm.runInNewContext(`(${copyBlock[1]})`);

const file = path.join(__dirname, "ml-operations.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const ml = cjs.exports;
const malayalam = /\p{Script=Malayalam}/u;
const noDraftTokens = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && malayalam.test(text), label);
  assert.doesNotMatch(text, noDraftTokens, label);
  assert.doesNotMatch(text, /[A-Za-z]/u, label);
}

test("all 62 official pinned operations strings have a Malayalam draft key, no fallback", () => {
  assert.equal(ml.sourceRevision, revision);
  assert.equal(ml.sourceFile, engineCopy);
  assert.equal(ml.surface, "open-business-operations");
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(originalCopy).length, 62);
  assert.deepEqual(Object.keys(ml.copy).sort(), Object.keys(originalCopy).sort());
  for (const [key, sourceValues] of Object.entries(originalCopy)) {
    verifyString(ml.copy[key], key);
    assert.ok(!sourceValues.includes(ml.copy[key]), `Unexpected fallback at ${key}`);
  }
});

test("decision, correction, and keyboard/focus labels are available without 'approved' language", () => {
  const staticFocus = [...view.matchAll(/keyboardHeading\("h[1-6]", "([A-Za-z0-9_]+)"/g)]
    .map((match) => match[1]);
  assert.deepEqual(staticFocus, ["exceptionTitle", "title"]);
  const stateLabels = [
    "nextUnknown", "unknown", "needs_context", "needs_review", "proposed",
    "nextReview", "goReview", "reviewed", "didReview", "editContext", "saveContext",
    "editStage", "stageLabel", "saveStage", "stop", "stopped", "order", "delivery", "payment",
  ];
  for (const key of [...staticFocus, ...stateLabels]) verifyString(ml.copy[key], key);
  assert.match(view, /button\("goReview"/);
  assert.match(view, /button\("didReview"/);
  assert.match(view, /data-op-focus/);
  assert.match(ml.copy.goReview, /ഈ ഘട്ടത്തിലേക്ക് പോകൂ/u);
  assert.match(ml.copy.needs_review, /തിരുത്തിയതിനുശേഷം.+വീണ്ടും നോക്കൂ/u);
  assert.match(ml.copy.reviewed, /വീണ്ടും നോക്കി/u);
  assert.match(ml.copy.didReview, /ഞാൻ.+വീണ്ടും നോക്കി/u);
  for (const key of ["confirmed", "reviewed", "didReview", "saveContext", "saveStage"]) {
    assert.doesNotMatch(ml.copy[key], /അംഗീകരിച്ചു|അനുമതി നൽകി|പൂർത്തിയായി/u, key);
  }
});

test("fictional exception, unverified inputs, non-completion, unknown and reset copy stay explicit", () => {
  assert.match(ml.copy.intro, /പരിശീലനമാണ്.+ഓർഡർ.+ഡെലിവറി.+പണമിടപാട്.+ചെയ്യില്ല/u);
  assert.match(ml.copy.privacy, /സാങ്കൽപ്പിക.+പേരോ ഫോൺ നമ്പറോ വിലാസമോ അക്കൗണ്ട് വിവരങ്ങളോ എഴുതരുത്/u);
  assert.match(ml.copy.confirmed, /നിങ്ങൾ പറഞ്ഞത്.+പരിശോധിച്ചിട്ടില്ല/u);
  assert.match(ml.copy.contextNote, /മറ്റൊരു ഉറവിടത്തിൽനിന്ന് ഇവ സ്ഥിരീകരിച്ചിട്ടില്ല/u);
  assert.match(ml.copy.noOtherUnknowns, /യഥാർഥ സാഹചര്യം ഇനിയും പരിശോധിക്കണം/u);
  assert.match(ml.copy.stepsHint, /ഇതൊന്നും ചെയ്തുകഴിഞ്ഞിട്ടില്ല/u);
  assert.match(ml.copy.proposed, /ഇതുവരെ ചെയ്തിട്ടില്ല/u);
  assert.match(ml.copy.ask_which_request_detail_is_missing, /ഓർഡറായി കണക്കാക്കരുത്/u);
  assert.match(ml.copy.do_not_mark_handover_complete_when_unclear, /കൈമാറിയതായി രേഖപ്പെടുത്തരുത്/u);
  assert.match(ml.copy.do_not_mark_payment_received_when_unconfirmed,
    /പണം കിട്ടിയതായി രേഖപ്പെടുത്തരുത്.+സ്വീകരിക്കാനോ അയയ്ക്കാനോ പണമിടപാട് രേഖപ്പെടുത്താനോ കഴിയില്ല/u);
  assert.match(ml.copy.actual_buyer_requirements_unverified, /സ്ഥിരീകരിച്ചിട്ടില്ല/u);
  assert.match(ml.copy.stopped, /മായ്ച്ചു.+ഒന്നും സൂക്ഷിച്ചിട്ടില്ല/u);
  assert.notEqual(ml.copy.sellingLocality, ml.copy.operatingLocality);
});

test("strict copy lookup never echoes unknown identifiers or returns another locale", () => {
  for (const key of [null, [], "__proto__", "constructor", "prototype", "title ", "hi", "te", "not_here"]) {
    assert.deepEqual(ml.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(ml.lookup("unknown"), { status: "draft_text", text: ml.copy.unknown });
  assert.deepEqual(ml.lookup("exceptionTitle"), { status: "draft_text", text: ml.copy.exceptionTitle });
});

test("copy can be inspected as a classic script but cannot enable Malayalam or claim readiness", () => {
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessMalayalamOperationsDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(ml.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.doesNotMatch(html, /<option\s+value=["']ml["']|drafts\/ml-operations\.js/);
  assert.doesNotMatch(view, /OpenBusinessMalayalamOperationsDraft/);
});
