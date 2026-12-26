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
const filename = path.join(__dirname, "or-operations.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const or = cjs.exports;
const odia = /\p{Script=Oriya}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all and only 62 pinned Wave 9 operating rehearsal view labels have Odia draft copy", () => {
  assert.equal(or.sourceRevision, revision);
  assert.equal(or.sourceFile, viewFile);
  assert.equal(or.surface, "open-business-operations");
  assert.equal(or.scope, "wave9_operations_view_only");
  assert.equal(or.locale, "or");
  assert.equal(or.localeName, "ଓଡ଼ିଆ");
  assert.equal(or.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 62);
  assert.deepEqual(Object.keys(or.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const value = or.copy[key];
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim() && odia.test(value), key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => odia.test(char)), key);
    assert.ok(!Object.values(originals).includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(or.lookup(key), { status: "draft_text", text: value });
  }
});

test("authored context and drafts, starter proposals, review state, and unknowns are distinct", () => {
  const c = or.copy;
  assert.match(c.confirmed, /ଆପଣ ଦେଇଥିବା ତଥ୍ୟ \(ଏବେ ଯାଏଁ ଯାଞ୍ଚ ହୋଇନି\)/u);
  assert.match(c.contextNote, /ଆପଣ ଦେଇଛନ୍ତି.+ଅଲଗା ଭାବେ ଏହା ଯାଞ୍ଚ ହୋଇନି/u);
  assert.match(c.buyer, /କେଉଁ ପ୍ରକାର ଗ୍ରାହକ କିଣିପାରନ୍ତି/u);
  assert.match(c.sellingLocality, /ବିକିବା ବା ଗ୍ରାହକଙ୍କୁ ଦେବାର ଅଞ୍ଚଳ/u);
  assert.match(c.operatingLocality, /ଯେଉଁ ଅଞ୍ଚଳରେ କାମ କରିବେ/u);
  assert.notEqual(c.sellingLocality, c.operatingLocality);
  assert.match(c.unknown, /ଏବେ ବି ଜଣା ନାହିଁ/u);
  assert.match(c.unknowns, /କଣ ଜାଣିବା ଦରକାର/u);
  assert.match(c.noOtherUnknowns, /ଦରକାର ତଥ୍ୟ ଦେଇଛନ୍ତି.+ପ୍ରକୃତ ପରିସ୍ଥିତି ଏବେ ବି ଯାଞ୍ଚ କରିବାକୁ ହେବ/u);
  assert.match(c.nextUnknown, /ଆଗେ ଏ ଗୋଟିଏ କଥା ସ୍ପଷ୍ଟ କରନ୍ତୁ:$/u);
  assert.match(c.proposal, /ଅଭ୍ୟାସ ପାଇଁ ଦିଆଯାଇଥିବା ଉଦାହରଣ/u);
  assert.match(c.authored, /ଆପଣ ଲେଖିଥିବା ପଦକ୍ଷେପ/u);
  assert.match(c.needs_context, /କିଛି ତଥ୍ୟ ଦରକାର/u);
  assert.match(c.needs_review, /ପରିବର୍ତ୍ତନ ପରେ.+ପୁଣି ଦେଖନ୍ତୁ/u);
  assert.match(c.proposed, /ଅଭ୍ୟାସ ପାଇଁ ପ୍ରସ୍ତୁତ.+ପ୍ରକୃତରେ କାମ ହୋଇନି/u);
  assert.match(c.reviewed, /ଆପଣ ଏ ପଦକ୍ଷେପ ପୁଣି ଦେଖିଛନ୍ତି/u);
  assert.match(c.didReview, /ମୁଁ ଏ ପଦକ୍ଷେପ ଦେଖିଲି/u);
  for (const key of ["confirmed", "reviewed", "didReview", "saveContext", "saveStage"])
    assert.doesNotMatch(c[key], /ଅନୁମୋଦନ|ମଞ୍ଜୁର|ଅନୁମତି/u, key);
  assert.match(view, /"data-op-source": value == null \? "unknown" : "authored"/u);
  assert.match(view, /draft\.authored \? "authored" : "proposal"/u);
  assert.match(view, /if \(stage\.changedInputs\.length\) reviewed\.delete\(stage\.id\)/u);
});

test("fictional steps and exceptions do not become an order, handover, money, or real evidence", () => {
  const c = or.copy;
  assert.match(c.intro, /କେବଳ ଅଭ୍ୟାସ.+ଅର୍ଡର ଦିଆଯାଏ ନାହିଁ.+ଜିନିଷ ପହଞ୍ଚାଇବାର ବ୍ୟବସ୍ଥା ହୁଏ ନାହିଁ.+ଟଙ୍କା ଦେବାର ହିସାବ ମଧ୍ୟ ରଖାଯାଏ ନାହିଁ/u);
  assert.match(c.privacy, /କଳ୍ପିତ ଅଞ୍ଚଳ ଓ ଗ୍ରାହକଙ୍କ ଗୋଷ୍ଠୀ.+ନାଁ, ଫୋନ୍ ନମ୍ବର, ଠିକଣା ବା ଖାତାର ତଥ୍ୟ ଲେଖନ୍ତୁ ନାହିଁ/u);
  assert.match(c.stepsHint, /କାମ ସରିନି/u);
  assert.match(c.prepareHint, /କେତେ ସମୟ ଓ କଣ ଜିନିଷ ଦରକାର.+କିଛି କିଣନ୍ତୁ ନାହିଁ/u);
  assert.match(c.finishHint, /ଅନୁମାନରୁ ସରିଲା ବୋଲି ଧରନ୍ତୁ ନାହିଁ/u);
  assert.match(c.exceptionNote, /କଳ୍ପିତ ତଥ୍ୟ.+ଚାହିଁଲେ ଲେଖନ୍ତୁ/u);
  assert.match(c.ask_which_request_detail_is_missing, /ବାକି ଅଛି ସେଇ ଗୋଟିଏ କଥା.+ଅର୍ଡର ବୋଲି ଧରନ୍ତୁ ନାହିଁ/u);
  assert.match(c.do_not_mark_handover_complete_when_unclear, /ଜିନିଷ ଦିଆଗଲା ବୋଲି ଧରନ୍ତୁ ନାହିଁ.+କିଏ ନେବେ, କେଉଁଠି ଓ କେବେ ନେବେ/u);
  assert.match(c.do_not_mark_payment_received_when_unconfirmed, /ଟଙ୍କା ମିଳିଛି କି ନାହିଁ ନିଶ୍ଚିତ ନୁହେଁ.+ଟଙ୍କା ନିଆଯାଏନି, ପଠାଯାଏନି.+ହିସାବ ରଖାଯାଏନି/u);
  assert.match(c.evidence, /ପ୍ରକୃତରେ କଣ ଯାଞ୍ଚ କରିବେ/u);
  assert.match(c.actual_buyer_requirements_unverified, /ଗ୍ରାହକଙ୍କୁ.+ଏବେ ବି ଯାଞ୍ଚ ହୋଇନି/u);
  assert.match(c.actual_service_or_handover_conditions_unverified, /ଯେଉଁଠି କାମ କରିବେ ଓ ଯେଉଁଠି ଗ୍ରାହକଙ୍କୁ ଜିନିଷ ଦେବେ.+ଯାଞ୍ଚ ହୋଇନି/u);
  assert.match(c.capacity_and_safety_not_verified, /ସମୟ ଲାଗିବ.+କାମ କରିପାରିବେ.+ସୁରକ୍ଷିତ.+ଯାଞ୍ଚ କରିବା ବାକି/u);
  assert.match(view, /if \(last\?\.evidenceNeeded\.length\)[\s\S]+for \(const k of last\.evidenceNeeded\) ul\.append\(el\("li", T\(k\)\)\)/u);
});

test("copy covers keyboard-linked review, exception, invalid and clear states at the pin", () => {
  const c = or.copy;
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
  assert.match(c.nextReview, /ଆଗେ ଏ ପଦକ୍ଷେପ ପୁଣି ଦେଖନ୍ତୁ:$/u);
  assert.match(c.goReview, /ଏ ପଦକ୍ଷେପକୁ ଯାଆନ୍ତୁ/u);
  assert.match(c.invalid_short_text_or_stage, /ଛୋଟ କରି ଲେଖନ୍ତୁ ଓ ପଦକ୍ଷେପକୁ ଗୋଟେ ନାଁ ଦିଅନ୍ତୁ/u);
  assert.match(c.personal_detail_not_used, /ବ୍ୟକ୍ତିଗତ ତଥ୍ୟ ବ୍ୟବହାର ହୋଇନି/u);
  assert.match(c.stop, /ଅଟକାନ୍ତୁ ଓ ଏ ଅଭ୍ୟାସର ତଥ୍ୟ ଲିଭାନ୍ତୁ/u);
  assert.match(c.stopped, /ଏ ଅଭ୍ୟାସର ତଥ୍ୟ ଲିଭାଇଦେଲୁ.+କିଛି ରଖାଯାଇନି/u);
});

test("strict review export is inert and never adds a language option or other surface claims", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessOdiaOperationsDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessOdiaOperationsDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(or.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["hero", "evidenceOpen", "funds", "forms", "title ", "__proto__", "constructor", "or", "en", null, []])
    assert.deepEqual(or.lookup(key), { status: "unavailable", text: null });
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.match(html, /id="open-operations" aria-controls="operations-mount" aria-expanded="false"/u);
  assert.doesNotMatch(html, /drafts\/or-operations\.js|<option\s+value="or"/u);
  assert.doesNotMatch(view, /OpenBusinessOdiaOperationsDraft/u);
});
