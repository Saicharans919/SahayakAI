"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const repo = path.resolve(__dirname, "..", "..", "..");
const appFile = "frontend/open-business-intake/app.js";
const markupFile = "frontend/open-business-intake/index.html";
function pinned(file) {
  assert.ok([appFile, markupFile].includes(file));
  return execFileSync("git", ["--no-pager", "cat-file", "blob", revision + ":" + file], {
    cwd: repo, encoding: "utf8",
  });
}
const app = pinned(appFile);
const html = pinned(markupFile);
const oldCopy = readCopy(app);
const examplesBlock = app.match(/const examples = (\[[\s\S]*?\n  \]);/u);
assert.ok(examplesBlock, "review the pinned examples before extending the translation");
const originalExamples = vm.runInNewContext("(" + examplesBlock[1] + ")");
const file = path.join(__dirname, "mr.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const mr = cjs.exports;
const devanagari = /\p{Script=Devanagari}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && devanagari.test(text), label);
  assert.doesNotMatch(text, placeholder, label);
  assert.doesNotMatch(text, /[A-Za-z]/u, label);
}
const sort = keys => [...keys].sort();

test("all and only the 88 pinned Wave 9 host keys have Marathi review text with no source fallback", () => {
  assert.equal(mr.sourceRevision, revision);
  assert.equal(mr.sourceFile, appFile);
  assert.equal(mr.markupFile, markupFile);
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.surface, "open-business-intake");
  assert.equal(mr.scope, "wave9_intake_host_only");
  assert.equal(mr.status, "unreviewed_copy_draft");
  const pinnedKeys = sort(Object.keys(oldCopy));
  assert.equal(pinnedKeys.length, 88);
  assert.deepEqual(sort(Object.keys(mr.copy)), pinnedKeys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), pinnedKeys);
  for (const [key, originals] of Object.entries(oldCopy)) {
    const value = mr.copy[key];
    verifyString(value, key);
    // भाषा is also the ordinary Marathi word; only this reviewed cognate may match Hindi.
    if (key === "language") assert.equal(value, "भाषा");
    else assert.ok(!Object.values(originals).includes(value), "source fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text: value });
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
  for (const key of [...bindings, ...placeholders]) verifyString(mr.copy[key], key);

  assert.equal(originalExamples.length, 5);
  assert.equal(mr.examples.length, 5);
  for (const [i, text] of mr.examples.entries()) {
    verifyString(text, "optional chip " + i);
    assert.ok(!originalExamples[i].includes(text), i);
  }
  const semanticOrder = [/कॅफे/u, /चहाची टपरी/u, /भाजीपाला/u, /शेतकऱ्यांकडून थेट घेऊन विकणं/u, /घरोघरी.*शिवणकाम/u];
  semanticOrder.forEach((meaning, i) => assert.match(mr.examples[i], meaning));
  assert.match(mr.copy.businessHelp, /एक वाक्य पुरे.+निवडायची गरज नाही/u);
  assert.match(mr.copy.optionalDetails, /हवं असल्यास/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(mr.staticCopy.noScript, /JavaScript चालू असणं/u);
  verifyString(mr.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
  assert.match(app, /document\.title = 'SahayakAI \| ' \+ T\('kicker'\);/u);
  assert.equal(mr.staticCopy.documentTitle, "SahayakAI | " + mr.copy.kicker);
});

test("four evidence handoff keys cover CTA, not-verified, clear and graceful failure; no child checklist scope", () => {
  const c = mr.copy;
  assert.match(html, /id="open-evidence-checklist" aria-controls="evidence-mount" aria-expanded="false" data-copy="evidenceOpen"/u);
  assert.match(html, /data-copy="evidenceHint"/u);
  assert.match(app, /announce\(T\('evidenceUnavailable'\)\);\s*ids\('response-title'\)\.focus\(\)/u);
  assert.match(app, /announce\(T\('evidenceCleared'\)\)/u);
  assert.match(c.evidenceOpen, /काय तपासायचं ते पाहा/u);
  assert.match(c.evidenceHint, /एक विषय निवडा.+खात्री मात्र इथे केली जात नाही/u);
  assert.match(c.evidenceCleared, /यादी रिकामी केली.+खात्री केलेली नाही/u);
  assert.match(c.evidenceUnavailable, /यादी उघडली नाही.+वरचं उत्तर/u);
  assert.match(c.needsFacts, /सरावाच्या बाहेर अजून हे तपासा/u);
  assert.match(c.evidenceNote, /सध्याचे दर, कार्यालय, नियम किंवा पात्रता.+तपासता येत नाही/u);
  assert.match(c.evidence_dated_matching_local_quotes, /नेमकी वस्तू, मापाचं एकक आणि भाग.+तारीख दिलेलं दरपत्रक/u);
  assert.match(c.evidence_funding_terms_and_eligibility, /संस्थेकडून सध्याच्या अटी आणि कोण पात्र ठरतं याची माहिती/u);
  assert.match(html, /src="evidence-view\.js"/u);
  assert.deepEqual(mr.separateDraftScopes, [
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
  const c = mr.copy;
  assert.match(c.cueAskBuyer, /विकत घेऊ शकेल असा एक गट.+कोणाचं नाव द्यायची गरज नाही/u);
  assert.equal(new Set([c.locality, c.operatingLocality, c.sellingLocality]).size, 3);
  assert.match(c.operatingLocality, /जिथे काम कराल तो भाग \(माहीत असल्यास\)/u);
  assert.match(c.sellingLocality, /विक्री किंवा वस्तू देण्याचा भाग \(माहीत असल्यास\)/u);
  assert.match(c.cueReviewed, /बदल पाहिला/u);
  assert.doesNotMatch(c.cueReviewed, /मंजूर|मान्य|परवानगी/u);
  assert.match(c.cueNoSpend, /काल्पनिक ग्राहक.+कागदावर एकदा.+पैसे खर्च करू नका/u);
  assert.match(c.cueMissingCost, /नेमकं माप.+प्रमाण.+कुठे पोचवायचं.+कर आणि वाहतूक.+दरपत्रकाची खात्री केलेली नाही/u);
  assert.match(c.planningNote, /ग्राहक खरंच विकत घेतील याचा हा पुरावा नाही/u);
  assert.match(c.operationsHint, /फक्त सराव.+ऑर्डर दिली जात नाही.+वस्तू प्रत्यक्ष दिली जात नाही.+पैसेही दिले जात नाहीत/u);
  assert.match(c.estimateHint, /नव्या टॅबमध्ये कोरा सराव.+इथे लिहिलेलं काहीही तिथे जाणार नाही/u);
  assert.match(c.quoteNewTab, /नव्या टॅबमध्ये उघडेल.+इथे लिहिलेलं काहीही तिथे जाणार नाही/u);
  assert.match(app, /companion\('estimate-handoff','cost-practice'/u);
  assert.match(app, /companion\('quote-handoff','quote-practice'/u);
  assert.match(app, /companion\('customer-handoff','first-customer-practice'/u);
});

test("offline privacy, no guessing, no advisory claim and financial source checks remain only prompts", () => {
  const c = mr.copy;
  assert.match(c.privacy, /फक्त काल्पनिक उदाहरणं.+नाव, फोन नंबर किंवा पूर्ण पत्ता लिहू नका/u);
  assert.match(c.boundary, /इंटरनेटवर काहीही पाठवत नाही.+प्रत्यक्ष सल्ला नाही.+रिफ्रेश केलं की लिहिलेलं मिटतं/u);
  assert.match(c.skipped, /माहीत नसताना अंदाज लावणार नाही/u);
  assert.match(c.step_list_setup_and_recurring_inputs_without_prices, /माहीत नसलेल्या किमती रिकाम्या ठेवा/u);
  assert.match(c.step_write_one_order_from_request_to_delivery, /काल्पनिक ऑर्डर/u);
  assert.match(c.scopeNote, /साधा, सुरक्षित प्रश्न/u);
  assert.match(c.evidence_current_policy_and_authority, /सध्या लागू असलेला नियम.+जबाबदार अधिकृत संस्था/u);
  assert.match(c.evidence_qualified_professional_confirmation, /पात्रता असलेल्या तज्ज्ञाकडून खात्री/u);
});

test("inert browser export exposes no fallback, release flag, companion text, or live picker option", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMarathiDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMarathiDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.equal(JSON.stringify(draft.examples), JSON.stringify(mr.examples));
  for (const key of ["copy", "examples", "staticCopy", "separateDraftScopes"]) assert.ok(Object.isFrozen(draft[key]), key);
  assert.ok(Object.isFrozen(draft));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["not_known", "evidenceChecklistTitle", "evidenceCopy", "operationsViewTitle", "funds", "__proto__", "constructor", "en", "language ", null, {}])
    assert.deepEqual(mr.lookup(key), { status: "unavailable", text: null }, String(key));
  assert.match(app, /const locales = \['te', 'hi', 'en'\];/u);
  assert.doesNotMatch(html, /drafts\/mr\.js|<option\s+value="mr"/u);
});
