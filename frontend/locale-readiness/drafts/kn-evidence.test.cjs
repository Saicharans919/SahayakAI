"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const baseline = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const pin = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const appFile = "frontend/open-business-intake/app.js";
const viewFile = "frontend/open-business-intake/evidence-view.js";
const htmlFile = "frontend/open-business-intake/index.html";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const gitDir = path.join(repo, ".git");
const objects = path.join(gitDir, "objects");
for (const dir of [gitDir, objects]) {
  assert.ok(fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir,
    "expected a plain repository object directory");
}
assert.ok(!fs.existsSync(path.join(objects, "info", "alternates")), "no external object stores");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, {
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
  GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
});
function pinned(revision, file) {
  assert.ok((revision === baseline && file === appFile) ||
    (revision === pin && [appFile, viewFile, htmlFile].includes(file)));
  return execFileSync("git", ["--no-pager", "--no-replace-objects", "--git-dir=" + gitDir,
    "cat-file", "blob", revision + ":" + file], { cwd: repo, env, encoding: "utf8", maxBuffer: 200_000 });
}

const hostKeys = ["evidenceCleared", "evidenceHint", "evidenceOpen", "evidenceUnavailable"];
const sortKeys = object => Object.keys(object).sort();
const originalHost = readCopy(pinned(baseline, appFile));
const currentApp = pinned(pin, appFile);
const currentHost = readCopy(currentApp);
const currentHTML = pinned(pin, htmlFile);
const currentView = pinned(pin, viewFile);
assert.equal([...currentView.matchAll(/\bconst copy=F\(\{/gu)].length, 1);
const viewDictionary = readCopy(currentView.replace("const copy=F({", "const copy = Object.freeze({"));
const filename = path.join(__dirname, "kn-evidence.js");
const source = fs.readFileSync(filename, "utf8");
const commonJS = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(commonJS);
const draft = commonJS.exports;
const { hostCopy: host, viewCopy: view } = draft;
const placeholders = /(?:\uFFFD|\?\?\?|\p{Cc}|\p{Cf}|[{}<>@]|https?:|\b(?:TODO|TBD|placeholder)\b)/iu;

function staticCopy(selected) {
  const declaration = new RegExp("^  const " + selected + " = Object\\.freeze\\(\\{[\\s\\S]*?^  \\}\\);", "gmu");
  const matches = [...source.matchAll(declaration)];
  assert.equal(matches.length, 1);
  return readCopy(matches[0][0].replace("const " + selected, "const copy"), true);
}

function checkStrings(surface, dictionary, runtimeCopy) {
  for (const [id, value] of Object.entries(dictionary)) {
    assert.equal(typeof value, "string", id);
    assert.equal(value, value.trim(), id);
    assert.match(value, /\p{Script=Kannada}/u, id);
    assert.doesNotMatch(value, /[A-Za-z]|\p{Nd}/u, id);
    assert.doesNotMatch(value, placeholders, id);
    assert.equal(value, value.normalize("NFC"), id);
    assert.deepEqual(sortKeys(runtimeCopy[id]), ["en", "hi", "te"], id);
    assert.ok(!Object.values(runtimeCopy[id]).includes(value), id);
    assert.deepEqual(draft.lookup(surface, id), { status: "draft_text", text: value }, id);
  }
}

test("only the four new pinned host keys, retaining the older 84 entries", () => {
  assert.equal(draft.locale, "kn");
  assert.equal(draft.localeName, "ಕನ್ನಡ");
  assert.equal(draft.surface, "open-business-evidence");
  assert.equal(draft.scope, "wave9_evidence_copy_only");
  assert.equal(draft.baselineRevision, baseline);
  assert.equal(draft.sourceRevision, pin);
  assert.equal(sortKeys(originalHost).length, 84);
  assert.equal(sortKeys(currentHost).length, 88);
  assert.deepEqual(sortKeys(currentHost).filter(key => !Object.hasOwn(originalHost, key)), hostKeys);
  for (const key of sortKeys(originalHost)) assert.deepEqual(currentHost[key], originalHost[key], key);
  assert.deepEqual(sortKeys(host), hostKeys);
  assert.deepEqual({ ...staticCopy("hostCopy") }, host);
  checkStrings("host", host, currentHost);
});

test("all 43 standalone view keys, separate from the host and older drafts", () => {
  assert.equal(sortKeys(viewDictionary).length, 43);
  assert.deepEqual(sortKeys(view), sortKeys(viewDictionary));
  assert.deepEqual(sortKeys(view).filter(key => Object.hasOwn(host, key)), []);
  assert.deepEqual({ ...staticCopy("viewCopy") }, view);
  checkStrings("view", view, viewDictionary);
});

test("optional host action, no verification, fallback answer and reset announcement", () => {
  assert.match(currentHTML, /id="evidence-handoff" hidden/u);
  assert.match(currentHTML, /aria-controls="evidence-mount".*data-copy="evidenceOpen"/u);
  assert.match(currentHTML, /data-copy="evidenceHint"/u);
  for (const key of ["evidenceCleared", "evidenceUnavailable"])
    assert.ok(currentApp.includes("announce(T('" + key + "'));"), key);
  assert.match(host.evidenceOpen, /ಏನು ಪರಿಶೀಲಿಸಬೇಕು/u);
  assert.match(host.evidenceHint, /ಒಂದು ವಿಷಯ ಆರಿಸಿ.+ಯಾವ ರೀತಿಯ ದಾಖಲೆ.+ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ/u);
  assert.match(host.evidenceCleared, /ಪಟ್ಟಿಯನ್ನು ತೆಗೆದಿದ್ದೇವೆ.+ಏನನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ/u);
  assert.match(host.evidenceUnavailable, /ಪಟ್ಟಿ ತೆರೆಯಲಿಲ್ಲ.+ಮೇಲಿರುವ ಉತ್ತರ/u);
});

test("selling or handover, operating, and delivery stay distinct; no unknown-place substitution", () => {
  assert.equal(new Set([view.selling, view.operating, view.delivery]).size, 3);
  assert.match(view.selling, /ಮಾರುವ ಅಥವಾ ಸಾಮಾನು ಒಪ್ಪಿಸುವ/u);
  assert.match(view.operating, /ವ್ಯಾಪಾರದ ಕೆಲಸ ಮಾಡುವ/u);
  assert.match(view.delivery, /ಸಾಮಾನು ತಲುಪಬೇಕಾದ/u);
  assert.match(view.roleHelp, /ಮೂರು ಪ್ರದೇಶಗಳು ಒಂದೇ ಅಂತ ಊಹಿಸಬೇಡಿ/u);
  assert.match(view.missing_selling, /ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶದಲ್ಲಿ ಮಾರುತ್ತೀರಿ ಅಥವಾ ಸಾಮಾನು ಒಪ್ಪಿಸುತ್ತೀರಿ/u);
  assert.match(view.missing_operating, /ಕೆಲಸ ನಡೆಯುವ ಪ್ರದೇಶ ಮಾತ್ರ/u);
  assert.match(view.missing_delivery, /ತಲುಪಬೇಕು.+ಮಾರುವ ಪ್ರದೇಶವೇ ಅಂತ ಊಹಿಸಬೇಡಿ/u);
  assert.match(view.leave, /ಗೊತ್ತಿಲ್ಲದಿದ್ದರೆ.+ಬಿಟ್ಟುಬಿಡಿ/u);
  assert.match(view.roleUnknown, /ಪ್ರದೇಶ ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ.+ಏನನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ/u);
  assert.match(view.generic, /ಯಾವ ಪ್ರದೇಶವನ್ನೂ ಆರಿಸಿಲ್ಲ.+ಸಾಮಾನ್ಯ ಸೂಚನೆ ಮಾತ್ರ/u);
});

test("quotes, rules, service area and funding remain source types without facts, authorization or cash action", () => {
  assert.match(view.boundary, /ಅಭ್ಯಾಸ ಮಾತ್ರ.+ನಿಜವಾದ ಬೆಲೆ, ನಿಯಮ, ಕಚೇರಿ ಅಥವಾ ಅರ್ಹತೆಯನ್ನು ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ/u);
  assert.match(view.dated_local_quote, /ದಿನಾಂಕ.+ಬೆಲೆಯನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ.+ಸ್ಥಳೀಯ ಬೆಲೆ ವಿವರ/u);
  assert.match(view.match_exact_item_spec_unit_and_quantity, /ನಿಖರ ವಿವರ, ಘಟಕ ಮತ್ತು ಪ್ರಮಾಣ/u);
  assert.match(view.rateDetails, /ಯಾವ ದಿನದವರೆಗೆ ಮಾನ್ಯ.+ಬೆಲೆಯ ಘಟಕ, ಎಷ್ಟು ಬೇಕು.+ಪ್ರದೇಶ, ತೆರಿಗೆ ಮತ್ತು ಸಾಗಣೆ ವೆಚ್ಚ/u);
  assert.match(view.rateDetails, /ಖಾಲಿ ಬಿಟ್ಟ ಶುಲ್ಕವನ್ನು ಶೂನ್ಯ ಅಂತ ಭಾವಿಸಬೇಡಿ/u);
  assert.match(view.match_activity_and_governing_area, /ಕೆಲಸ ಮತ್ತು ಅದು ನಡೆಯುವ ಪ್ರದೇಶ.+ನಿಯಮ ಅನ್ವಯಿಸುತ್ತದೆ ಅಂತ ತೀರ್ಮಾನಿಸಬೇಡಿ/u);
  assert.match(view.policyDetails, /ಜಾರಿ ದಿನಾಂಕ.+ಅರ್ಹತೆ ಅಥವಾ ಅನುಮತಿ ತೀರ್ಮಾನವಾಗುವುದಿಲ್ಲ/u);
  assert.match(view.official_service_area_reference, /ಸೇವೆ ಸಿಗುವ ಪ್ರದೇಶಗಳ ಅಧಿಕೃತ ಪಟ್ಟಿ/u);
  assert.match(view.locationDetails, /ಪಿನ್ ಕೋಡ್ ಮಾತ್ರದಿಂದ ಯಾರಿಗೆ ಹೊಣೆ ಅಂತ ತೀರ್ಮಾನಿಸಬೇಡಿ/u);
  assert.match(view.current_provider_terms_disclosure, /ಸದ್ಯದ ಷರತ್ತುಗಳನ್ನು ಪ್ರಕಟಿಸಿರುವ ದಾಖಲೆ/u);
  assert.match(view.identify_published_scheme_scope_without_selecting_a_provider,
    /ಸಂಸ್ಥೆಯನ್ನು ಆರಿಸುವುದಿಲ್ಲ, ಅರ್ಜಿಯನ್ನೂ ಸಲ್ಲಿಸುವುದಿಲ್ಲ/u);
  assert.match(view.fundingDetails, /ಪ್ರಕಟಿಸಿದ ಶುಲ್ಕಗಳನ್ನು ನೋಡಿ.+ಅರ್ಹತೆ ಅಥವಾ ಮಂಜೂರಾತಿ ತೀರ್ಮಾನವಾಗುವುದಿಲ್ಲ/u);
});

test("strict read-only lookup, no draft activation or browser/system access", () => {
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(host) && Object.isFrozen(view));
  const unavailable = { status: "unavailable", text: null };
  for (const pair of [["host", "title"], ["view", "evidenceOpen"], ["host", "evidenceNote"],
    ["view", "missing "], ["view", "__proto__"], ["host", "constructor"], ["kn", "title"],
    [null, "title"], ["view", null], ["view", {}]]) {
    const result = draft.lookup(...pair);
    assert.deepEqual(result, unavailable);
    assert.ok(Object.isFrozen(result));
  }
  const sandbox = {};
  const forbidden = ["document", "navigator", "fetch", "localStorage", "sessionStorage",
    "indexedDB", "XMLHttpRequest", "SpeechRecognition", "speechSynthesis"];
  for (const key of forbidden) Object.defineProperty(sandbox, key, {
    get() { throw new Error("copy draft touched " + key); },
  });
  vm.runInNewContext(source, sandbox, { filename, timeout: 100 });
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessKannadaEvidenceDraft"]);
  const globalDraft = sandbox.OpenBusinessKannadaEvidenceDraft;
  assert.equal(JSON.stringify(globalDraft.hostCopy), JSON.stringify(host));
  assert.equal(JSON.stringify(globalDraft.viewCopy), JSON.stringify(view));
  assert.equal(globalDraft.status, "unreviewed_copy_draft");
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(globalDraft, key), false);
  assert.match(currentApp, /const locales = \['te', 'hi', 'en'\];/u);
  assert.match(currentView, /const locales=\["te","hi","en"\];/u);
  assert.doesNotMatch(currentHTML, /kn-evidence\.js|<option\s+value="kn"/u);
});
