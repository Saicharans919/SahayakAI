"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const appPath = "frontend/first-customer-practice/app.js";
const htmlPath = "frontend/first-customer-practice/index.html";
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
  assert.ok([appPath, htmlPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const app = pinned(appPath);
const html = pinned(htmlPath);
const declaration = /^([ \t]*)const C = \{/gmu;
assert.equal([...app.matchAll(declaration)].length, 1);
const original = readCopy(app.replace(declaration, "$1const copy = {"));
const sampleBlock = app.match(/const samples\s*=\s*(\{[\s\S]*?\n  \});\r?\n  const id/u);
assert.ok(sampleBlock, "check the pinned fictional sample order");
const originalSample = vm.runInNewContext("(" + sampleBlock[1] + ")");
const filename = path.join(__dirname, "mr-first-customer-shell.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const mr = cjs.exports;
const deva = /\p{Script=Devanagari}/u;
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const optionLabels = new Set(["optionA", "optionB", "aBuyer", "aCapacity", "bBuyer", "bCapacity", "missingOptions", "missingUsual"]);

function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && deva.test(text), label);
  assert.doesNotMatch(text, junk, label);
  assert.doesNotMatch(optionLabels.has(label) ? text.replace(/\b[AB]\b/gu, "") : text, /[A-Za-z]/u, label);
}

test("all and only 79 Wave 9 host keys have Marathi review text and no reusable widget claim", () => {
  assert.equal(mr.sourceRevision, revision);
  assert.equal(mr.sourceFile, appPath);
  assert.equal(mr.markupFile, htmlPath);
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.surface, "first-customer-shell");
  assert.equal(mr.scope, "wave9_first_customer_host_only");
  assert.equal(mr.separateDraftScope, "first-customer-reusable-view");
  assert.equal(mr.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 79);
  assert.deepEqual(Object.keys(mr.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const text = mr.copy[key];
    verifyString(text, key);
    // The reviewed Marathi and Hindi spelling of the word for language is identical.
    if (key === "language") assert.equal(text, "भाषा");
    else assert.ok(!Object.values(originals).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text });
  }
});

test("47 pinned HTML and accessibility bindings, dynamic fit controls, and four placeholder keys resolve", () => {
  const markers = [...new Set([...html.matchAll(/data-(?:aria-)?t="([^"]+)"/gu)].map(match => match[1]))];
  assert.equal(markers.length, 47);
  for (const key of markers) verifyString(mr.copy[key], key);
  assert.match(html, /aria-label="[^"]+" data-aria-t="progress"/u);
  assert.match(html, /id="idea"[^>]*aria-describedby="idea-help privacy"/u);
  assert.match(html, /data-progress="entry" data-t="stepIdea" aria-current="step"/u);
  assert.match(app, /node\.setAttribute\('aria-current','step'\)/u);
  assert.match(app, /id\('idea'\)\.placeholder = T\('ideaHint'\)/u);
  assert.match(app, /axis === 'time' \? 'timeHint' : axis === 'quantity' \? 'quantityHint' : 'oneTerm'/u);
  assert.match(app, /id\(option\)\.placeholder = T\(key\)/u);
  const fitKeys = [...app.matchAll(/\['[ab]-(?:buyer|capacity)','([ab](?:Buyer|Capacity))'\]/gu)]
    .map(match => match[1]);
  assert.deepEqual(fitKeys, ["aBuyer", "aCapacity", "bBuyer", "bCapacity"]);
  assert.match(app, /for \(const key of \['unknown','fits','mismatch'\]\)/u);
  for (const key of [...fitKeys, "ideaHint", "timeHint", "quantityHint", "oneTerm", "unknown", "fits", "mismatch", "repairable"])
    verifyString(mr.copy[key], key);
  const select = html.match(/<select id="variable"[^>]*>([\s\S]*?)<\/select>/u);
  assert.ok(select);
  assert.deepEqual([...select[1].matchAll(/<option value="([^"]*)" data-t="([^"]+)"/gu)].map(match => match.slice(1)),
    [["", "unknown"], ["time", "time"], ["handover", "handover"], ["quantity", "quantity"], ["channel", "how"]]);
  assert.match(mr.copy.optionA, / A$/u);
  assert.match(mr.copy.optionB, / B$/u);
  assert.match(mr.copy.timeHint, /17:00/u);
  assert.match(mr.copy.badTime, /24 तासांच्या पद्धतीत एकच वेळ.+17:00/u);
  assert.match(mr.copy.badQuantity, /1 ते 999 मधली एक पूर्ण संख्या/u);
  assert.match(app, /id\(failing === 0 \? 'option-a':'option-b'\)\.focus\(\)/u);
});

test("optional bicycle example, browser title and eight fields have the same roles and order", () => {
  const roles = ["idea", "sellingLocality", "buyer", "buyerNeed", "usualWay", "offerUnit", "channel", "capacity"];
  assert.deepEqual(Object.keys(mr.sample), roles);
  assert.equal(originalSample.en.length, roles.length);
  for (const [i, key] of roles.entries()) {
    const text = mr.sample[key];
    verifyString(text, key);
    assert.ok(Object.values(originalSample).every(strings => strings[i] !== text), key);
  }
  assert.equal(mr.sample.idea, mr.sample.offerUnit);
  assert.match(mr.sample.idea, /सायकलचं एक पंक्चर/u);
  assert.match(mr.sample.sellingLocality, /काल्पनिक बाजारपेठेचा परिसर/u);
  assert.match(mr.sample.buyerNeed, /18:00 नंतरच/u);
  assert.match(mr.sample.usualWay, /नेहमीच्या दुरुस्तीच्या दुकानात/u);
  assert.match(mr.sample.channel, /काल्पनिक ठिकाणी सायकल घेणं आणि परत देणं/u);
  assert.match(app, /facts\.forEach\(\(key,index\) => \{ id\(key\)\.value = sampleValues\[index\]; \}\)/u);
  assert.match(app, /id\('option-a'\)\.value = '17:00'/u);
  assert.match(app, /id\('option-b'\)\.value = '18:30'/u);
  assert.match(mr.copy.sampleLoaded, /काल्पनिक उदाहरणातले.+बदलू शकता/u);
  assert.match(html, /<title>SahayakAI<\/title>/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('stepResponse'\)/u);
  assert.equal(mr.staticCopy.documentTitle, "SahayakAI | " + mr.copy.stepResponse);
  assert.match(mr.staticCopy.noScript, /JavaScript चालू असणं/u);
  verifyString(mr.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("A/B versus usual, unknown, no response and pause never become demand, cost, or a real sale", () => {
  const c = mr.copy;
  assert.match(c.simulation, /काल्पनिक सराव.+विक्री झालेली नाही.+मागणी आहे याचाही हा पुरावा नाही/u);
  assert.match(c.ideaHelp, /कोणतीही व्यवसायाची कल्पना किंवा तुमचा स्वतःचा प्रश्न/u);
  assert.match(c.contextHelp, /काल्पनिक तपशील.+माहीत नाही ते रिकामं/u);
  assert.match(c.variantsHelp, /तीच छोटी वस्तू किंवा सेवा.+एकच गोष्ट बदला.+माहीत नाही ते रिकामं/u);
  assert.match(c.fitHelp, /आधीच धरू नका.+माहीत नसेल तर तसंच ठेवा/u);
  assert.match(c.repairable, /पैसे खर्च न करता एक गोष्ट/u);
  assert.match(c.usualChoice, /त्यांची नेहमीची पद्धत/u);
  assert.match(c.missingOptions, /पर्याय A आणि B साठी वेगवेगळे/u);
  assert.match(c.missingUsual, /पर्याय A आणि B पेक्षा वेगळी नेहमीची पद्धत/u);
  assert.match(c.unknownStep, /माहीत नसलेली.+ग्राहकाला रस आहे असं यावरून समजू नका/u);
  assert.match(c.pauseStep, /थांबा.+बुकिंग करू नका.+विकत घेऊ नका/u);
  assert.match(c.reviseStep, /एक बदल कागदावर.+पुन्हा तुलना/u);
  assert.match(c.practiseStep, /जे आहे तेवढंच वापरून.+मनात करून पाहा/u);
  assert.match(c.role, /कोणाशीही संपर्क न साधता/u);
  assert.match(c.scope, /खरेदी, पैसे देणं, अर्ज करणं किंवा खऱ्या ग्राहकाशी संपर्क साधणं शक्य नाही/u);
  assert.match(c.privacy, /नाव, फोन नंबर, पूर्ण पत्ता किंवा खरी ऑर्डर लिहू नका.+जतन करत नाही किंवा कुठे पाठवत नाही/u);
  assert.match(c.cleared, /तपशील मिटवले.+काहीही जतन केलेलं नाही/u);
  assert.match(app, /outcome\.decision === 'pause' \? 'pauseStep'/u);
  assert.match(app, /outcome\.hasComparison && outcome\.reason === 'no_mock_response'/u);
  assert.match(app, /id\('next-step'\)\.hidden = comparing/u);
  assert.match(app, /result\?\.fictional === true && result\.evidence === 'none'/u);
  assert.match(app, /if \(focus\) id\('idea'\)\.focus\(\)/u);
});

test("frozen review-only export is inert and missing/widget keys never fall back", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMarathiFirstCustomerShellDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMarathiFirstCustomerShellDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.equal(JSON.stringify(draft.sample), JSON.stringify(mr.sample));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.sample) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "flags", "enabled", "mount", "widgetReady", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["widgetTitle", "chooseNeither", "widgetCopy", "title ", "__proto__", "constructor", "mr", "en", null, []])
    assert.deepEqual(mr.lookup(key), { status: "unavailable", text: null });
  assert.match(app, /const locales = \['te','hi','en'\]/u);
  assert.doesNotMatch(app + html, /OpenBusinessMarathiFirstCustomerShellDraft|drafts\/mr-first-customer-shell\.js|<option value="mr"/u);
});
