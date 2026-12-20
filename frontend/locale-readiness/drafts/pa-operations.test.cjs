"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const viewFile = "frontend/open-business-intake/operations-view.js";
const markupFile = "frontend/open-business-intake/index.html";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(git, "commondir")) ||
    fs.existsSync(path.join(objects, "info", "alternates"))) throw new Error("Expected only the local project Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function pinned(file) {
  assert.ok([viewFile, markupFile].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const view = pinned(viewFile);
const html = pinned(markupFile);
const original = readCopy(view);
const filename = path.join(__dirname, "pa-operations.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const pa = cjs.exports;
const gurmukhi = /\p{Script=Gurmukhi}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all and only 62 pinned Wave 9 operating rehearsal view labels have Punjabi draft copy", () => {
  assert.equal(pa.sourceRevision, revision);
  assert.equal(pa.sourceFile, viewFile);
  assert.equal(pa.surface, "open-business-operations");
  assert.equal(pa.scope, "wave9_operations_view_only");
  assert.equal(pa.locale, "pa");
  assert.equal(pa.localeName, "ਪੰਜਾਬੀ");
  assert.equal(pa.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 62);
  assert.deepEqual(Object.keys(pa.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const value = pa.copy[key];
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim() && gurmukhi.test(value), key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => gurmukhi.test(char)), key);
    assert.ok(!Object.values(originals).includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(pa.lookup(key), { status: "draft_text", text: value });
  }
});

test("authored context and drafts, starter proposals, review state, and unknowns are distinct", () => {
  const c = pa.copy;
  assert.match(c.confirmed, /ਤੁਹਾਡੇ ਵੱਲੋਂ ਦਿੱਤੀ ਜਾਣਕਾਰੀ \(ਹਾਲੇ ਜਾਂਚੀ ਨਹੀਂ\)/u);
  assert.match(c.contextNote, /ਤੁਸੀਂ ਦਿੱਤੀ ਹੈ.+ਵੱਖਰੇ ਤੌਰ ਉੱਤੇ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋਈ/u);
  assert.match(c.buyer, /ਕਿਹੋ ਜਿਹੇ ਗਾਹਕ ਖਰੀਦ ਸਕਦੇ ਹਨ/u);
  assert.match(c.sellingLocality, /ਵੇਚਣ ਜਾਂ ਗਾਹਕ ਨੂੰ ਸਾਮਾਨ ਦੇਣ ਦਾ ਇਲਾਕਾ/u);
  assert.match(c.operatingLocality, /ਕੰਮ ਕਰਨ ਦਾ ਇਲਾਕਾ/u);
  assert.notEqual(c.sellingLocality, c.operatingLocality);
  assert.match(c.unknown, /ਹਾਲੇ ਪਤਾ ਨਹੀਂ/u);
  assert.match(c.unknowns, /ਜਾਣਨ ਲਈ ਕੀ ਬਾਕੀ ਹੈ/u);
  assert.match(c.noOtherUnknowns, /ਲੋੜੀਂਦੀ ਜਾਣਕਾਰੀ ਤੁਸੀਂ ਦੇ ਦਿੱਤੀ ਹੈ.+ਅਸਲ ਹਾਲਾਤ ਹਾਲੇ ਜਾਂਚਣੇ ਹਨ/u);
  assert.match(c.nextUnknown, /ਪਹਿਲਾਂ ਇਹ ਇੱਕ ਗੱਲ ਸਾਫ਼ ਕਰੋ:$/u);
  assert.match(c.proposal, /ਅਭਿਆਸ ਲਈ ਸੁਝਾਇਆ ਕਦਮ/u);
  assert.match(c.authored, /ਤੁਹਾਡਾ ਲਿਖਿਆ ਕਦਮ/u);
  assert.match(c.needs_context, /ਕੁਝ ਜਾਣਕਾਰੀ ਚਾਹੀਦੀ ਹੈ/u);
  assert.match(c.needs_review, /ਬਦਲਾਅ ਤੋਂ ਬਾਅਦ.+ਮੁੜ ਵੇਖੋ/u);
  assert.match(c.proposed, /ਅਭਿਆਸ ਲਈ ਤਿਆਰ.+ਅਸਲ ਵਿੱਚ ਕੰਮ ਨਹੀਂ ਹੋਇਆ/u);
  assert.match(c.reviewed, /ਤੁਸੀਂ ਇਹ ਕਦਮ ਮੁੜ ਵੇਖ ਲਿਆ/u);
  assert.match(c.didReview, /ਮੈਂ ਇਹ ਕਦਮ ਵੇਖ ਲਿਆ/u);
  for (const key of ["confirmed", "reviewed", "didReview", "saveContext", "saveStage"])
    assert.doesNotMatch(c[key], /ਮਨਜ਼ੂਰ|ਪ੍ਰਵਾਨ|ਇਜਾਜ਼ਤ/u, key);
  assert.match(view, /"data-op-source": value == null \? "unknown" : "authored"/u);
  assert.match(view, /draft\.authored \? "authored" : "proposal"/u);
  assert.match(view, /if \(stage\.changedInputs\.length\) reviewed\.delete\(stage\.id\)/u);
});

test("fictional steps and exceptions do not become an order, handover, money, or real evidence", () => {
  const c = pa.copy;
  assert.match(c.intro, /ਸਿਰਫ਼ ਅਭਿਆਸ.+ਆਰਡਰ ਨਹੀਂ ਦਿੱਤਾ ਜਾਂਦਾ.+ਸਾਮਾਨ ਪਹੁੰਚਾਉਣ ਦਾ ਪ੍ਰਬੰਧ ਨਹੀਂ ਹੁੰਦਾ.+ਅਸਲ ਖਰਚਾ ਜਾਂ ਭੁਗਤਾਨ ਦਰਜ ਨਹੀਂ ਹੁੰਦਾ/u);
  assert.match(c.privacy, /ਕਲਪਿਤ ਇਲਾਕੇ ਅਤੇ ਗਾਹਕਾਂ ਦੇ ਸਮੂਹ.+ਨਾਂ, ਫ਼ੋਨ ਨੰਬਰ, ਪਤਾ ਜਾਂ ਖਾਤੇ ਦੀ ਜਾਣਕਾਰੀ ਨਾ ਲਿਖੋ/u);
  assert.match(c.stepsHint, /ਕੰਮ ਹੋ ਚੁੱਕਿਆ ਹੈ, ਇਹ ਨਾ ਸਮਝੋ/u);
  assert.match(c.prepareHint, /ਕਿੰਨਾ ਸਮਾਂ ਅਤੇ ਕੀ ਸਾਮਾਨ ਚਾਹੀਦਾ ਹੈ.+ਕੁਝ ਨਾ ਖਰੀਦੋ/u);
  assert.match(c.finishHint, /ਅੰਦਾਜ਼ੇ ਨਾਲ ਪੂਰਾ ਹੋਇਆ ਨਾ ਮੰਨੋ/u);
  assert.match(c.exceptionNote, /ਕਲਪਿਤ ਵੇਰਵਾ.+ਜੇ ਚਾਹੋ ਤਾਂ ਲਿਖੋ/u);
  assert.match(c.ask_which_request_detail_is_missing, /ਇੱਕ ਬਾਕੀ ਗੱਲ ਪੁੱਛੋ.+ਇਸ ਨੂੰ ਆਰਡਰ ਨਾ ਮੰਨੋ/u);
  assert.match(c.do_not_mark_handover_complete_when_unclear, /ਇਹ ਨਾ ਮੰਨੋ ਕਿ ਸਾਮਾਨ ਸੌਂਪ ਦਿੱਤਾ ਹੈ.+ਕੌਣ ਲਵੇਗਾ, ਕਿੱਥੇ ਤੇ ਕਦੋਂ ਲਵੇਗਾ/u);
  assert.match(c.do_not_mark_payment_received_when_unconfirmed, /ਪੈਸੇ ਮਿਲਣ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ.+ਪੈਸੇ ਲਏ, ਭੇਜੇ ਜਾਂ ਦਰਜ ਨਹੀਂ ਕੀਤੇ ਜਾ ਸਕਦੇ/u);
  assert.match(c.evidence, /ਅਸਲ ਵਿੱਚ ਕੀ ਜਾਂਚਣਾ ਪਵੇਗਾ/u);
  assert.match(c.actual_buyer_requirements_unverified, /ਗਾਹਕਾਂ ਨੂੰ.+ਹਾਲੇ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋਈ/u);
  assert.match(c.actual_service_or_handover_conditions_unverified, /ਜਿੱਥੇ ਕੰਮ ਕਰੋਗੇ ਤੇ ਜਿੱਥੇ ਸਾਮਾਨ ਦਿਓਗੇ.+ਹਾਲੇ ਜਾਂਚੇ ਨਹੀਂ ਗਏ/u);
  assert.match(c.capacity_and_safety_not_verified, /ਸਮਾਂ ਲੱਗੇਗਾ.+ਕੰਮ ਕਰ ਸਕੋਗੇ.+ਸੁਰੱਖਿਅਤ.+ਹਾਲੇ ਜਾਂਚਣਾ ਹੈ/u);
  assert.match(view, /if \(last\?\.evidenceNeeded\.length\)[\s\S]+for \(const k of last\.evidenceNeeded\) ul\.append\(el\("li", T\(k\)\)\)/u);
});

test("copy covers keyboard-linked review, exception, invalid and clear states at the pin", () => {
  const c = pa.copy;
  assert.deepEqual(
    [...view.matchAll(/keyboardHeading\("h[1-6]", "([A-Za-z0-9_]+)"/gu)].map(m => m[1]),
    ["exceptionTitle", "title"],
  );
  assert.match(view, /"data-op-focus":"review-next"/u);
  assert.match(view, /button\("goReview"/u);
  assert.match(view, /button\("didReview"/u);
  assert.match(view, /keyboardHeading\("h3", current\.kind, "exception-result"\)/u);
  assert.match(view, /role:"alert", tabindex:"-1", "data-op-focus":"error"/u);
  assert.match(view, /pa\("stopped"\)|el\("p", T\("stopped"\), \{class:"callout", role:"status"\}\)/u);
  assert.match(view, /function clear\(\) \{\s+if \(closed\) return;\s+wipe\(\);\s+render\("title"\)/u);
  assert.match(c.nextReview, /ਪਹਿਲਾਂ ਇਹ ਕਦਮ ਮੁੜ ਵੇਖੋ:$/u);
  assert.match(c.goReview, /ਇਸ ਕਦਮ ਉੱਤੇ ਜਾਓ/u);
  assert.match(c.invalid_short_text_or_stage, /ਥੋੜ੍ਹੇ ਸ਼ਬਦਾਂ ਵਿੱਚ ਲਿਖੋ ਅਤੇ ਕਦਮ ਦਾ ਨਾਂ ਦਿਓ/u);
  assert.match(c.personal_detail_not_used, /ਨਿੱਜੀ ਜਾਣਕਾਰੀ ਨਹੀਂ ਵਰਤੀ ਗਈ/u);
  assert.match(c.stop, /ਰੁਕੋ ਤੇ ਇਸ ਅਭਿਆਸ ਦੀ ਜਾਣਕਾਰੀ ਮਿਟਾਓ/u);
  assert.match(c.stopped, /ਇਸ ਅਭਿਆਸ ਦੀ ਜਾਣਕਾਰੀ ਮਿਟਾ ਦਿੱਤੀ ਹੈ.+ਕੁਝ ਵੀ ਸੰਭਾਲਿਆ ਨਹੀਂ ਗਿਆ/u);
});

test("strict review export is inert and never adds a language option or other surface claims", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessPunjabiOperationsDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessPunjabiOperationsDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(pa.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["hero", "evidenceOpen", "funds", "forms", "title ", "__proto__", "constructor", "pa", "en", null, []])
    assert.deepEqual(pa.lookup(key), { status: "unavailable", text: null });
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.match(html, /id="open-operations" aria-controls="operations-mount" aria-expanded="false"/u);
  assert.doesNotMatch(html, /drafts\/pa-operations\.js|<option\s+value="pa"/u);
  assert.doesNotMatch(view, /OpenBusinessPunjabiOperationsDraft/u);
});
