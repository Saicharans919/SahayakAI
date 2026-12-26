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
const file = path.join(__dirname, "pa.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const pa = cjs.exports;
const gurmukhi = /\p{Script=Gurmukhi}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && gurmukhi.test(text), label);
  assert.doesNotMatch(text, placeholder, label);
  assert.ok([...text].filter(char => /\p{Letter}/u.test(char)).every(char => gurmukhi.test(char)), label);
}
const sort = keys => [...keys].sort();

test("all and only the 88 pinned Wave 9 host keys have Punjabi review text with no source fallback", () => {
  assert.equal(pa.sourceRevision, revision);
  assert.equal(pa.sourceFile, appFile);
  assert.equal(pa.markupFile, markupFile);
  assert.equal(pa.locale, "pa");
  assert.equal(pa.localeName, "ਪੰਜਾਬੀ");
  assert.equal(pa.surface, "open-business-intake");
  assert.equal(pa.scope, "wave9_intake_host_only");
  assert.equal(pa.status, "unreviewed_copy_draft");
  const pinnedKeys = sort(Object.keys(oldCopy));
  assert.equal(pinnedKeys.length, 88);
  assert.deepEqual(sort(Object.keys(pa.copy)), pinnedKeys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), pinnedKeys);
  for (const [key, originals] of Object.entries(oldCopy)) {
    const value = pa.copy[key];
    verifyString(value, key);
    assert.ok(!Object.values(originals).includes(value), "source fallback at " + key);
    assert.deepEqual(pa.lookup(key), { status: "draft_text", text: value });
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
  for (const key of [...bindings, ...placeholders]) verifyString(pa.copy[key], key);

  assert.equal(originalExamples.length, 5);
  assert.equal(pa.examples.length, 5);
  for (const [i, text] of pa.examples.entries()) {
    verifyString(text, "optional chip " + i);
    assert.ok(!originalExamples[i].includes(text), i);
  }
  const semanticOrder = [/ਕੈਫ਼ੇ/u, /ਚਾਹ ਦਾ ਸਟਾਲ/u, /ਸਬਜ਼ੀਆਂ/u, /ਕਿਸਾਨਾਂ ਤੋਂ ਸਿੱਧਾ ਖਰੀਦ ਕੇ ਵੇਚਣਾ/u, /ਲੋਕਾਂ ਦੇ ਘਰ.*ਸਿਲਾਈ ਕਰਨੀ/u];
  semanticOrder.forEach((meaning, i) => assert.match(pa.examples[i], meaning));
  assert.match(pa.copy.businessHelp, /ਇੱਕ ਵਾਕ ਕਾਫ਼ੀ ਹੈ.+ਚੁਣਨਾ ਜ਼ਰੂਰੀ ਨਹੀਂ/u);
  assert.match(pa.copy.optionalDetails, /ਜੇ ਚਾਹੋ ਤਾਂ/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(pa.staticCopy.noScript, /JavaScript ਚਾਲੂ ਹੋਣੀ/u);
  verifyString(pa.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
  assert.match(app, /document\.title = 'SahayakAI \| ' \+ T\('kicker'\);/u);
  assert.equal(pa.staticCopy.documentTitle, "SahayakAI | " + pa.copy.kicker);
});

test("four evidence handoff keys cover CTA, not-verified, clear and graceful failure; no child checklist scope", () => {
  const c = pa.copy;
  assert.match(html, /id="open-evidence-checklist" aria-controls="evidence-mount" aria-expanded="false" data-copy="evidenceOpen"/u);
  assert.match(html, /data-copy="evidenceHint"/u);
  assert.match(app, /announce\(T\('evidenceUnavailable'\)\);\s*ids\('response-title'\)\.focus\(\)/u);
  assert.match(app, /announce\(T\('evidenceCleared'\)\)/u);
  assert.match(c.evidenceOpen, /ਕੀ ਜਾਂਚਣਾ ਹੈ, ਵੇਖੋ/u);
  assert.match(c.evidenceHint, /ਇੱਕ ਵਿਸ਼ਾ ਚੁਣੋ.+ਇੱਥੇ ਜਾਣਕਾਰੀ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੁੰਦੀ/u);
  assert.match(c.evidenceCleared, /ਸੂਚੀ ਖਾਲੀ ਕਰ ਦਿੱਤੀ ਹੈ.+ਕਿਸੇ ਜਾਣਕਾਰੀ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋਈ/u);
  assert.match(c.evidenceUnavailable, /ਸੂਚੀ ਨਹੀਂ ਖੁੱਲ੍ਹੀ.+ਉੱਪਰਲਾ ਜਵਾਬ/u);
  assert.match(c.needsFacts, /ਅਭਿਆਸ ਤੋਂ ਬਾਹਰ ਹਾਲੇ ਇਹ ਜਾਂਚੋ/u);
  assert.match(c.evidenceNote, /ਹੁਣ ਦੇ ਭਾਅ, ਦਫ਼ਤਰ, ਨਿਯਮ ਜਾਂ ਯੋਗਤਾ ਦੀ ਜਾਂਚ ਨਹੀਂ ਹੁੰਦੀ/u);
  assert.match(c.evidence_dated_matching_local_quotes, /ਉਸੇ ਚੀਜ਼, ਮਾਪ ਦੀ ਇਕਾਈ ਅਤੇ ਇਲਾਕੇ ਲਈ ਤਾਰੀਖ ਵਾਲਾ ਲਿਖਤੀ ਭਾਅ/u);
  assert.match(c.evidence_funding_terms_and_eligibility, /ਸੰਸਥਾ ਤੋਂ ਮੌਜੂਦਾ ਸ਼ਰਤਾਂ ਅਤੇ ਕੌਣ ਯੋਗ ਹੈ, ਇਸ ਬਾਰੇ ਜਾਣਕਾਰੀ/u);
  assert.match(html, /src="evidence-view\.js"/u);
  assert.deepEqual(pa.separateDraftScopes, [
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
  const c = pa.copy;
  assert.match(c.cueAskBuyer, /ਇੱਕ ਗਾਹਕ ਸਮੂਹ ਬਾਰੇ ਦੱਸੋ ਜੋ ਖਰੀਦ ਸਕਦਾ ਹੋਵੇ.+ਕਿਸੇ ਦਾ ਨਾਂ ਦੇਣ ਦੀ ਲੋੜ ਨਹੀਂ/u);
  assert.equal(new Set([c.locality, c.operatingLocality, c.sellingLocality]).size, 3);
  assert.match(c.operatingLocality, /ਕੰਮ ਕਰਨ ਦਾ ਇਲਾਕਾ \(ਜੇ ਪਤਾ ਹੋਵੇ\)/u);
  assert.match(c.sellingLocality, /ਵੇਚਣ ਜਾਂ ਗਾਹਕ ਨੂੰ ਸਾਮਾਨ ਦੇਣ ਦਾ ਇਲਾਕਾ \(ਜੇ ਪਤਾ ਹੋਵੇ\)/u);
  assert.match(c.cueReviewed, /ਬਦਲਾਅ ਵੇਖ ਲਿਆ/u);
  assert.doesNotMatch(c.cueReviewed, /ਮਨਜ਼ੂਰ|ਪ੍ਰਵਾਨ|ਇਜਾਜ਼ਤ/u);
  assert.match(c.cueNoSpend, /ਕਲਪਿਤ ਗਾਹਕ.+ਕਾਗਜ਼ ਉੱਤੇ ਇੱਕ ਵਾਰ.+ਪੈਸੇ ਨਾ ਖਰਚੋ/u);
  assert.match(c.cueMissingCost, /ਮਾਪ ਦੀ ਇਕਾਈ, ਮਾਤਰਾ ਤੇ ਸਾਮਾਨ ਪਹੁੰਚਾਉਣ ਦਾ ਇਲਾਕਾ.+ਕਰ ਅਤੇ ਪਹੁੰਚਾਉਣ ਦਾ ਖਰਚਾ.+ਕਿਸੇ ਲਿਖਤੀ ਭਾਅ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋਈ/u);
  assert.match(c.planningNote, /ਸਬੂਤ ਨਹੀਂ ਕਿ ਗਾਹਕ ਖਰੀਦਣਗੇ/u);
  assert.match(c.operationsHint, /ਸਿਰਫ਼ ਅਭਿਆਸ.+ਆਰਡਰ ਨਹੀਂ ਦਿੱਤਾ ਜਾਂਦਾ.+ਸਾਮਾਨ ਨਹੀਂ ਸੌਂਪਿਆ ਜਾਂਦਾ.+ਪੈਸੇ ਨਹੀਂ ਦਿੱਤੇ ਜਾਂਦੇ/u);
  assert.match(c.estimateHint, /ਖਾਲੀ ਅਭਿਆਸ ਨਵੀਂ ਟੈਬ ਵਿੱਚ ਖੁੱਲ੍ਹੇਗਾ.+ਇੱਥੇ ਲਿਖਿਆ ਕੁਝ ਵੀ ਉੱਥੇ ਨਹੀਂ ਜਾਵੇਗਾ/u);
  assert.match(c.quoteNewTab, /ਅਭਿਆਸ ਨਵੀਂ ਟੈਬ ਵਿੱਚ ਖੁੱਲ੍ਹੇਗਾ.+ਇੱਥੇ ਲਿਖਿਆ ਕੁਝ ਵੀ ਉੱਥੇ ਨਹੀਂ ਜਾਵੇਗਾ/u);
  assert.match(app, /companion\('estimate-handoff','cost-practice'/u);
  assert.match(app, /companion\('quote-handoff','quote-practice'/u);
  assert.match(app, /companion\('customer-handoff','first-customer-practice'/u);
});

test("offline privacy, no guessing, no advisory claim and financial source checks remain only prompts", () => {
  const c = pa.copy;
  assert.match(c.privacy, /ਸਿਰਫ਼ ਕਲਪਿਤ ਮਿਸਾਲਾਂ.+ਨਾਂ, ਫ਼ੋਨ ਨੰਬਰ ਜਾਂ ਪੂਰਾ ਪਤਾ ਨਾ ਲਿਖੋ/u);
  assert.match(c.boundary, /ਇੰਟਰਨੈੱਟ ਉੱਤੇ ਕੁਝ ਨਹੀਂ ਭੇਜਦਾ.+ਅਸਲ ਹਾਲਾਤ ਲਈ ਸਲਾਹ ਨਹੀਂ.+ਰਿਫ਼ਰੈਸ਼ ਕਰਨ ਨਾਲ ਲਿਖਿਆ ਮਿਟ ਜਾਵੇਗਾ/u);
  assert.match(c.skipped, /ਜੋ ਨਹੀਂ ਪਤਾ, ਉਸ ਦਾ ਅੰਦਾਜ਼ਾ ਨਹੀਂ ਲਾਵਾਂਗੇ/u);
  assert.match(c.step_list_setup_and_recurring_inputs_without_prices, /ਭਾਅ ਨਹੀਂ ਪਤਾ, ਉਹ ਖਾਲੀ ਛੱਡੋ/u);
  assert.match(c.step_write_one_order_from_request_to_delivery, /ਕਲਪਿਤ ਆਰਡਰ/u);
  assert.match(c.scopeNote, /ਸੌਖਾ ਤੇ ਸੁਰੱਖਿਅਤ ਸਵਾਲ/u);
  assert.match(c.evidence_current_policy_and_authority, /ਮੌਜੂਦਾ ਨਿਯਮ.+ਜ਼ਿੰਮੇਵਾਰ ਦਫ਼ਤਰ ਜਾਂ ਸੰਸਥਾ/u);
  assert.match(c.evidence_qualified_professional_confirmation, /ਯੋਗ ਮਾਹਰ ਤੋਂ ਪੁਸ਼ਟੀ/u);
});

test("inert browser export exposes no fallback, release flag, companion text, or live picker option", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessPunjabiDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessPunjabiDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(pa.copy));
  assert.equal(JSON.stringify(draft.examples), JSON.stringify(pa.examples));
  for (const key of ["copy", "examples", "staticCopy", "separateDraftScopes"]) assert.ok(Object.isFrozen(draft[key]), key);
  assert.ok(Object.isFrozen(draft));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["not_known", "evidenceChecklistTitle", "evidenceCopy", "operationsViewTitle", "funds", "__proto__", "constructor", "en", "language ", null, {}])
    assert.deepEqual(pa.lookup(key), { status: "unavailable", text: null }, String(key));
  assert.match(app, /const locales = \['te', 'hi', 'en'\];/u);
  assert.doesNotMatch(html, /drafts\/pa\.js|<option\s+value="pa"/u);
});
