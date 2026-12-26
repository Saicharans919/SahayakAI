"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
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
const appFile = "frontend/open-business-intake/app.js";
const markupFile = "frontend/open-business-intake/index.html";
function pinned(file) {
  assert.ok([appFile, markupFile].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const app = pinned(appFile);
const html = pinned(markupFile);
const oldCopy = readCopy(app);
const examplesBlock = app.match(/const examples = (\[[\s\S]*?\n  \]);/u);
assert.ok(examplesBlock, "review the pinned examples before extending the translation");
const originalExamples = vm.runInNewContext("(" + examplesBlock[1] + ")");
const file = path.join(__dirname, "or.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const or = cjs.exports;
const odia = /\p{Script=Oriya}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && odia.test(text), label);
  assert.doesNotMatch(text, placeholder, label);
  assert.ok([...text].filter(char => /\p{Letter}/u.test(char)).every(char => odia.test(char)), label);
}
const sort = keys => [...keys].sort();

test("all and only the 88 pinned Wave 9 host keys have Odia review text with no source fallback", () => {
  assert.equal(or.sourceRevision, revision);
  assert.equal(or.sourceFile, appFile);
  assert.equal(or.markupFile, markupFile);
  assert.equal(or.locale, "or");
  assert.equal(or.localeName, "ଓଡ଼ିଆ");
  assert.equal(or.surface, "open-business-intake");
  assert.equal(or.scope, "wave9_intake_host_only");
  assert.equal(or.status, "unreviewed_copy_draft");
  const pinnedKeys = sort(Object.keys(oldCopy));
  assert.equal(pinnedKeys.length, 88);
  assert.deepEqual(sort(Object.keys(or.copy)), pinnedKeys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), pinnedKeys);
  for (const [key, originals] of Object.entries(oldCopy)) {
    const value = or.copy[key];
    verifyString(value, key);
    assert.ok(!Object.values(originals).includes(value), "source fallback at " + key);
    assert.deepEqual(or.lookup(key), { status: "draft_text", text: value });
  }
});

test("31 literal HTML bindings, three dynamic placeholders, five optional chips and static strings are present", () => {
  const bindings = [...html.matchAll(/\bdata-copy="([A-Za-z][A-Za-z0-9_]*)"/gu)]
    .map(match => match[1]);
  const placeholders = [...app.matchAll(/\.placeholder\s*=\s*T\('([^']+)'\)/gu)]
    .map(match => match[1]);
  assert.equal(bindings.length, 31);
  assert.equal(new Set(bindings).size, 31);
  assert.deepEqual(sort(placeholders), ["businessPlaceholder", "buyerPlaceholder", "localityPlaceholder"]);
  for (const key of [...bindings, ...placeholders]) verifyString(or.copy[key], key);

  assert.equal(originalExamples.length, 5);
  assert.equal(or.examples.length, 5);
  for (const [i, text] of or.examples.entries()) {
    verifyString(text, "optional chip " + i);
    assert.ok(!originalExamples[i].includes(text), i);
  }
  const semanticOrder = [/କାଫେ/u, /ଚା ଦୋକାନ/u, /ପରିବା/u, /ଚାଷୀଙ୍କଠାରୁ ସିଧା କିଣି ବିକିବା/u, /ଲୋକଙ୍କ ଘରକୁ ଯାଇ.*ସିଲାଇ କରିବା/u];
  semanticOrder.forEach((meaning, i) => assert.match(or.examples[i], meaning));
  assert.match(or.copy.businessHelp, /ଗୋଟିଏ ବାକ୍ୟ ଯଥେଷ୍ଟ.+ବାଛିବା ଦରକାର ନାହିଁ/u);
  assert.match(or.copy.optionalDetails, /ଚାହିଁଲେ/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(or.staticCopy.noScript, /JavaScript ଚାଲୁ ଥିବା/u);
  verifyString(or.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
  assert.match(app, /document\.title = 'SahayakAI \| ' \+ T\('kicker'\);/u);
  assert.equal(or.staticCopy.documentTitle, "SahayakAI | " + or.copy.kicker);
});

test("four evidence handoff keys cover CTA, not-verified, clear and graceful failure; no child checklist scope", () => {
  const c = or.copy;
  assert.match(html, /id="open-evidence-checklist" aria-controls="evidence-mount" aria-expanded="false" data-copy="evidenceOpen"/u);
  assert.match(html, /data-copy="evidenceHint"/u);
  assert.match(app, /announce\(T\('evidenceUnavailable'\)\);\s*ids\('response-title'\)\.focus\(\)/u);
  assert.match(app, /announce\(T\('evidenceCleared'\)\)/u);
  assert.match(c.evidenceOpen, /କଣ ଯାଞ୍ଚ କରିବେ, ଦେଖନ୍ତୁ/u);
  assert.match(c.evidenceHint, /ଗୋଟିଏ ବିଷୟ ବାଛନ୍ତୁ.+ତଥ୍ୟଟି ଏଠି ଯାଞ୍ଚ ହୁଏ ନାହିଁ/u);
  assert.match(c.evidenceCleared, /ତାଲିକା ହଟାଇଦେଲୁ.+କୌଣସି ତଥ୍ୟ ଯାଞ୍ଚ ହୋଇନି/u);
  assert.match(c.evidenceUnavailable, /ତାଲିକା ଖୋଲିଲା ନାହିଁ.+ଉପରର ଉତ୍ତର/u);
  assert.match(c.needsFacts, /ଅଭ୍ୟାସ ବାହାରେ ଏସବୁ ଯାଞ୍ଚ କରନ୍ତୁ/u);
  assert.match(c.evidenceNote, /ଚାଲୁଥିବା ଦର, କାର୍ଯ୍ୟାଳୟ, ନିୟମ ବା ଯୋଗ୍ୟତା ଯାଞ୍ଚ କରିହେବ ନାହିଁ/u);
  assert.match(c.evidence_dated_matching_local_quotes, /ସେଇ ଜିନିଷ, ମାପର ଏକକ ଓ ଅଞ୍ଚଳ ପାଇଁ ତାରିଖ ଦିଆଯାଇଥିବା ଲିଖିତ ଦର/u);
  assert.match(c.evidence_funding_terms_and_eligibility, /ସଂସ୍ଥାଠାରୁ ଏବେର ସର୍ତ୍ତ ଓ କିଏ ଯୋଗ୍ୟ, ସେ ବିଷୟରେ ତଥ୍ୟ/u);
  assert.match(html, /src="evidence-view\.js"/u);
  assert.deepEqual(or.separateDraftScopes, [
    "evidence-checklist-view",
    "operating-rehearsal-view",
    "first-customer-shell",
    "first-customer-view",
    "local-quote-preview",
    "business-cost-shell",
    "business-cost-view",
  ]);
});

test("buyer and location roles, no-spend, no quote assurance and isolated practice tabs stay explicit", () => {
  const c = or.copy;
  assert.match(c.cueAskBuyer, /କିଣିପାରିବେ ବୋଲି.+ଗୋଟିଏ ପ୍ରକାର ଗ୍ରାହକ.+କାହାର ନାଁ ଦେବା ଦରକାର ନାହିଁ/u);
  assert.equal(new Set([c.locality, c.operatingLocality, c.sellingLocality]).size, 3);
  assert.match(c.operatingLocality, /ଯେଉଁ ଅଞ୍ଚଳରେ କାମ କରିବେ \(ଜାଣିଥିଲେ\)/u);
  assert.match(c.sellingLocality, /ବିକିବା ବା ଗ୍ରାହକଙ୍କୁ ଦେବାର ଅଞ୍ଚଳ \(ଜାଣିଥିଲେ\)/u);
  assert.match(c.cueReviewed, /ପରିବର୍ତ୍ତନଟା ଦେଖିଲି/u);
  assert.doesNotMatch(c.cueReviewed, /ମଞ୍ଜୁର|ଅନୁମୋଦନ|ଅନୁମତି/u);
  assert.match(c.cueNoSpend, /କଳ୍ପିତ ଗ୍ରାହକ.+କାଗଜରେ ଥରେ.+ଟଙ୍କା ଖର୍ଚ୍ଚ କରନ୍ତୁ ନାହିଁ/u);
  assert.match(c.cueMissingCost, /ମାପର ଏକକ, ପରିମାଣ.+ଜିନିଷ କେଉଁ ଅଞ୍ଚଳକୁ ପହଞ୍ଚିବ.+କର ଓ ପହଞ୍ଚାଇବା ଖର୍ଚ୍ଚ.+କୌଣସି ଲିଖିତ ଦର ଯାଞ୍ଚ ହୋଇନି/u);
  assert.match(c.planningNote, /ଗ୍ରାହକ ସତରେ କିଣିବେ.+ପ୍ରମାଣ ନୁହେଁ/u);
  assert.match(c.operationsHint, /କେବଳ ଅଭ୍ୟାସ.+ଅର୍ଡର ଦିଆଯାଏ ନାହିଁ.+କାହାକୁ ଜିନିଷ ଦିଆଯାଏ ନାହିଁ.+ଟଙ୍କା ଦିଆଯାଏ ନାହିଁ/u);
  assert.match(c.estimateHint, /ଖାଲି ଅଭ୍ୟାସ ଖୋଲିବ.+ଏଠି ଲେଖା କିଛି ସେଠାକୁ ଯିବ ନାହିଁ/u);
  assert.match(c.quoteNewTab, /ଅଭ୍ୟାସ ନୂଆ ଟ୍ୟାବ୍‌ରେ ଖୋଲିବ.+ଏଠି ଲେଖା କିଛି ସେଠାକୁ ଯିବ ନାହିଁ/u);
  assert.match(app, /companion\('estimate-handoff','cost-practice'/u);
  assert.match(app, /companion\('quote-handoff','quote-practice'/u);
  assert.match(app, /companion\('customer-handoff','first-customer-practice'/u);
});

test("offline privacy, no guessing, no advisory claim and financial source checks remain only prompts", () => {
  const c = or.copy;
  assert.match(c.privacy, /କେବଳ କଳ୍ପିତ ଉଦାହରଣ.+ନାଁ, ଫୋନ୍ ନମ୍ବର ବା ପୂରା ଠିକଣା ଲେଖନ୍ତୁ ନାହିଁ/u);
  assert.match(c.boundary, /ଇଣ୍ଟରନେଟ୍‌ରେ କିଛି ପଠାଏ ନାହିଁ.+ବାସ୍ତବ ପରିସ୍ଥିତି ପାଇଁ ପରାମର୍ଶ ନୁହେଁ.+ପୁଣି ଲୋଡ୍ କଲେ ଲେଖା ଲିଭିଯିବ/u);
  assert.match(c.skipped, /ଯାହା ଜଣା ନାହିଁ, ତାହା ଅନୁମାନ କରିବୁ ନାହିଁ/u);
  assert.match(c.step_list_setup_and_recurring_inputs_without_prices, /ଦର ଜଣା ନାହିଁ, ସେ ସ୍ଥାନ ଖାଲି ରଖନ୍ତୁ/u);
  assert.match(c.step_write_one_order_from_request_to_delivery, /କଳ୍ପିତ ଅର୍ଡର/u);
  assert.match(c.scopeNote, /ସରଳ, ସୁରକ୍ଷିତ ପ୍ରଶ୍ନ/u);
  assert.match(c.evidence_current_policy_and_authority, /ଏବେ ଲାଗୁ ହେଉଥିବା ନିୟମ.+ଦାୟୀ କାର୍ଯ୍ୟାଳୟ ବା ସଂସ୍ଥା/u);
  assert.match(c.evidence_qualified_professional_confirmation, /ଯୋଗ୍ୟ ବିଶେଷଜ୍ଞଙ୍କଠାରୁ ନିଶ୍ଚିତ ତଥ୍ୟ/u);
});

test("inert browser export exposes no fallback, release flag, companion text, or live picker option", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessOdiaDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessOdiaDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(or.copy));
  assert.equal(JSON.stringify(draft.examples), JSON.stringify(or.examples));
  for (const key of ["copy", "examples", "staticCopy", "separateDraftScopes"]) assert.ok(Object.isFrozen(draft[key]), key);
  assert.ok(Object.isFrozen(draft));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["not_known", "evidenceChecklistTitle", "evidenceCopy", "operationsViewTitle", "guardianConsent", "ageGate", "funds", "__proto__", "constructor", "en", "language ", null, {}])
    assert.deepEqual(or.lookup(key), { status: "unavailable", text: null }, String(key));
  assert.match(app, /const locales = \['te', 'hi', 'en'\];/u);
  assert.doesNotMatch(html, /drafts\/or\.js|<option\s+value="or"/u);
});
