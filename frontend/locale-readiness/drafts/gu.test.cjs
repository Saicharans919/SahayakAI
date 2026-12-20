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
const file = path.join(__dirname, "gu.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const gu = cjs.exports;
const gujarati = /\p{Script=Gujarati}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && gujarati.test(text), label);
  assert.doesNotMatch(text, placeholder, label);
  assert.ok([...text].filter(char => /\p{Letter}/u.test(char)).every(char => gujarati.test(char)), label);
}
const sort = keys => [...keys].sort();

test("all and only the 88 pinned Wave 9 host keys have Gujarati review text with no source fallback", () => {
  assert.equal(gu.sourceRevision, revision);
  assert.equal(gu.sourceFile, appFile);
  assert.equal(gu.markupFile, markupFile);
  assert.equal(gu.locale, "gu");
  assert.equal(gu.localeName, "ગુજરાતી");
  assert.equal(gu.surface, "open-business-intake");
  assert.equal(gu.scope, "wave9_intake_host_only");
  assert.equal(gu.status, "unreviewed_copy_draft");
  const pinnedKeys = sort(Object.keys(oldCopy));
  assert.equal(pinnedKeys.length, 88);
  assert.deepEqual(sort(Object.keys(gu.copy)), pinnedKeys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), pinnedKeys);
  for (const [key, originals] of Object.entries(oldCopy)) {
    const value = gu.copy[key];
    verifyString(value, key);
    assert.ok(!Object.values(originals).includes(value), "source fallback at " + key);
    assert.deepEqual(gu.lookup(key), { status: "draft_text", text: value });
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
  for (const key of [...bindings, ...placeholders]) verifyString(gu.copy[key], key);

  assert.equal(originalExamples.length, 5);
  assert.equal(gu.examples.length, 5);
  for (const [i, text] of gu.examples.entries()) {
    verifyString(text, "optional chip " + i);
    assert.ok(!originalExamples[i].includes(text), i);
  }
  const semanticOrder = [/કૅફે/u, /ચાની લારી/u, /શાકભાજી/u, /ખેડૂતો પાસેથી સીધું ખરીદીને વેચવું/u, /લોકોનાં ઘરે.*સિલાઈનું કામ/u];
  semanticOrder.forEach((meaning, i) => assert.match(gu.examples[i], meaning));
  assert.match(gu.copy.businessHelp, /એક વાક્ય પૂરતું છે.+પસંદ કરવું જરૂરી નથી/u);
  assert.match(gu.copy.optionalDetails, /ઇચ્છો તો/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(gu.staticCopy.noScript, /JavaScript ચાલુ હોવું/u);
  verifyString(gu.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
  assert.match(app, /document\.title = 'SahayakAI \| ' \+ T\('kicker'\);/u);
  assert.equal(gu.staticCopy.documentTitle, "SahayakAI | " + gu.copy.kicker);
});

test("four evidence handoff keys cover CTA, not-verified, clear and graceful failure; no child checklist scope", () => {
  const c = gu.copy;
  assert.match(html, /id="open-evidence-checklist" aria-controls="evidence-mount" aria-expanded="false" data-copy="evidenceOpen"/u);
  assert.match(html, /data-copy="evidenceHint"/u);
  assert.match(app, /announce\(T\('evidenceUnavailable'\)\);\s*ids\('response-title'\)\.focus\(\)/u);
  assert.match(app, /announce\(T\('evidenceCleared'\)\)/u);
  assert.match(c.evidenceOpen, /શું તપાસવું એ જુઓ/u);
  assert.match(c.evidenceHint, /એક વિષય પસંદ કરો.+માહિતીની ખાતરી અહીં થતી નથી/u);
  assert.match(c.evidenceCleared, /યાદી ખાલી કરી.+કોઈ માહિતીની ખાતરી કરી નથી/u);
  assert.match(c.evidenceUnavailable, /યાદી ખૂલી નહીં.+ઉપરનો જવાબ/u);
  assert.match(c.needsFacts, /પ્રેક્ટિસની બહાર હજી આ તપાસો/u);
  assert.match(c.evidenceNote, /હાલના ભાવ, કચેરી, નિયમો કે લાયકાત તપાસી શકાતાં નથી/u);
  assert.match(c.evidence_dated_matching_local_quotes, /ચોક્કસ વસ્તુ, માપના એકમ અને વિસ્તાર.+તારીખવાળું ભાવપત્રક/u);
  assert.match(c.evidence_funding_terms_and_eligibility, /સંસ્થા પાસેથી હાલની શરતો અને કોણ લાયક ઠરે એની માહિતી/u);
  assert.match(html, /src="evidence-view\.js"/u);
  assert.deepEqual(gu.separateDraftScopes, [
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
  const c = gu.copy;
  assert.match(c.cueAskBuyer, /ખરીદી શકે એવા એક પ્રકારના ગ્રાહકો.+કોઈનું નામ આપવાની જરૂર નથી/u);
  assert.equal(new Set([c.locality, c.operatingLocality, c.sellingLocality]).size, 3);
  assert.match(c.operatingLocality, /જ્યાં કામ કરશો એ વિસ્તાર \(ખબર હોય તો\)/u);
  assert.match(c.sellingLocality, /જ્યાં વેચશો કે ગ્રાહકને આપશો એ વિસ્તાર \(ખબર હોય તો\)/u);
  assert.match(c.cueReviewed, /ફેરફાર જોયો/u);
  assert.doesNotMatch(c.cueReviewed, /મંજૂર|માન્ય|પરવાનગી/u);
  assert.match(c.cueNoSpend, /કલ્પિત ગ્રાહક.+કાગળ પર એક વાર.+પૈસા ન ખર્ચો/u);
  assert.match(c.cueMissingCost, /માપનું એકમ, કેટલું જોઈએ.+માલ ક્યાં પહોંચાડવાનો.+કર અને પહોંચાડવાનો ખર્ચ.+કોઈ ભાવપત્રક ચકાસેલું નથી/u);
  assert.match(c.planningNote, /ગ્રાહકો ખરીદશે એવો આ પુરાવો નથી/u);
  assert.match(c.operationsHint, /ફક્ત પ્રેક્ટિસ.+ઓર્ડર આપતા નથી.+માલ સોંપતા નથી.+પૈસા પણ ચૂકવતા નથી/u);
  assert.match(c.estimateHint, /નવી ટૅબમાં ખાલી પ્રેક્ટિસ.+અહીં લખેલું કંઈ ત્યાં નહીં જાય/u);
  assert.match(c.quoteNewTab, /નવી ટૅબમાં પ્રેક્ટિસ ખૂલશે.+અહીં લખેલું કંઈ ત્યાં નહીં જાય/u);
  assert.match(app, /companion\('estimate-handoff','cost-practice'/u);
  assert.match(app, /companion\('quote-handoff','quote-practice'/u);
  assert.match(app, /companion\('customer-handoff','first-customer-practice'/u);
});

test("offline privacy, no guessing, no advisory claim and financial source checks remain only prompts", () => {
  const c = gu.copy;
  assert.match(c.privacy, /માત્ર કલ્પિત ઉદાહરણો.+નામ, ફોન નંબર કે પૂરું સરનામું ન લખો/u);
  assert.match(c.boundary, /ઇન્ટરનેટ પર કંઈ મોકલતું નથી.+સાચી પરિસ્થિતિ માટેની સલાહ નથી.+રિફ્રેશ કરશો ત્યારે લખેલું ભૂંસાઈ જશે/u);
  assert.match(c.skipped, /ખબર ન હોય ત્યાં અંદાજ નહીં લગાવીએ/u);
  assert.match(c.step_list_setup_and_recurring_inputs_without_prices, /જે ભાવ ખબર નથી એ ખાલી રાખો/u);
  assert.match(c.step_write_one_order_from_request_to_delivery, /કલ્પિત ઓર્ડર/u);
  assert.match(c.scopeNote, /સાદો અને સુરક્ષિત પ્રશ્ન/u);
  assert.match(c.evidence_current_policy_and_authority, /હમણાં લાગુ પડતો નિયમ.+જવાબદાર કચેરી કે સંસ્થા/u);
  assert.match(c.evidence_qualified_professional_confirmation, /લાયક નિષ્ણાત પાસેથી ખાતરી/u);
});

test("inert browser export exposes no fallback, release flag, companion text, or live picker option", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessGujaratiDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessGujaratiDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(gu.copy));
  assert.equal(JSON.stringify(draft.examples), JSON.stringify(gu.examples));
  for (const key of ["copy", "examples", "staticCopy", "separateDraftScopes"]) assert.ok(Object.isFrozen(draft[key]), key);
  assert.ok(Object.isFrozen(draft));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["not_known", "evidenceChecklistTitle", "evidenceCopy", "operationsViewTitle", "funds", "__proto__", "constructor", "en", "language ", null, {}])
    assert.deepEqual(gu.lookup(key), { status: "unavailable", text: null }, String(key));
  assert.match(app, /const locales = \['te', 'hi', 'en'\];/u);
  assert.doesNotMatch(html, /drafts\/gu\.js|<option\s+value="gu"/u);
});
