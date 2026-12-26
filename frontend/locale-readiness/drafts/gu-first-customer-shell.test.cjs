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
const filename = path.join(__dirname, "gu-first-customer-shell.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const gu = cjs.exports;
const gujarati = /\p{Script=Gujarati}/u;
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const optionLabels = new Set(["optionA", "optionB", "aBuyer", "aCapacity", "bBuyer", "bCapacity", "missingOptions", "missingUsual"]);

function verifyString(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && gujarati.test(text), label);
  assert.doesNotMatch(text, junk, label);
  const local = optionLabels.has(label) ? text.replace(/\b[AB]\b/gu, "") : text;
  assert.ok([...local].filter(char => /\p{Letter}/u.test(char)).every(char => gujarati.test(char)), label);
}

test("all and only 79 Wave 9 host keys have Gujarati review text and no reusable widget claim", () => {
  assert.equal(gu.sourceRevision, revision);
  assert.equal(gu.sourceFile, appPath);
  assert.equal(gu.markupFile, htmlPath);
  assert.equal(gu.locale, "gu");
  assert.equal(gu.localeName, "ગુજરાતી");
  assert.equal(gu.surface, "first-customer-shell");
  assert.equal(gu.scope, "wave9_first_customer_host_only");
  assert.equal(gu.separateDraftScope, "first-customer-reusable-view");
  assert.equal(gu.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 79);
  assert.deepEqual(Object.keys(gu.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const text = gu.copy[key];
    verifyString(text, key);
    assert.ok(!Object.values(originals).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(gu.lookup(key), { status: "draft_text", text });
  }
});

test("47 pinned HTML and accessibility bindings, dynamic fit controls, and four placeholder keys resolve", () => {
  const markers = [...new Set([...html.matchAll(/data-(?:aria-)?t="([^"]+)"/gu)].map(match => match[1]))];
  assert.equal(markers.length, 47);
  for (const key of markers) verifyString(gu.copy[key], key);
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
    verifyString(gu.copy[key], key);
  const select = html.match(/<select id="variable"[^>]*>([\s\S]*?)<\/select>/u);
  assert.ok(select);
  assert.deepEqual([...select[1].matchAll(/<option value="([^"]*)" data-t="([^"]+)"/gu)].map(match => match.slice(1)),
    [["", "unknown"], ["time", "time"], ["handover", "handover"], ["quantity", "quantity"], ["channel", "how"]]);
  assert.match(gu.copy.optionA, / A$/u);
  assert.match(gu.copy.optionB, / B$/u);
  assert.match(gu.copy.timeHint, /17:00/u);
  assert.match(gu.copy.badTime, /24 કલાકની રીત પ્રમાણે 0–9 અંકમાં એક જ સમય.+17:00/u);
  assert.match(gu.copy.badQuantity, /1 થી 999 સુધીની એક પૂર્ણ સંખ્યા 0–9 અંકમાં/u);
  assert.match(app, /id\(failing === 0 \? 'option-a':'option-b'\)\.focus\(\)/u);
});

test("optional bicycle example, browser title and eight fields have the same roles and order", () => {
  const roles = ["idea", "sellingLocality", "buyer", "buyerNeed", "usualWay", "offerUnit", "channel", "capacity"];
  assert.deepEqual(Object.keys(gu.sample), roles);
  assert.equal(originalSample.en.length, roles.length);
  for (const [i, key] of roles.entries()) {
    const text = gu.sample[key];
    verifyString(text, key);
    assert.ok(Object.values(originalSample).every(strings => strings[i] !== text), key);
  }
  assert.equal(gu.sample.idea, gu.sample.offerUnit);
  assert.match(gu.sample.idea, /સાઇકલનું એક પંચર રિપેર કરવું/u);
  assert.match(gu.sample.sellingLocality, /એક કલ્પિત બજારનો વિસ્તાર/u);
  assert.match(gu.sample.buyerNeed, /18:00 પછી જ/u);
  assert.match(gu.sample.usualWay, /રિપેર માટે પોતાની રોજની દુકાને/u);
  assert.match(gu.sample.channel, /કલ્પિત જગ્યાએ સાઇકલ લેવી અને પાછી આપવી/u);
  assert.match(app, /facts\.forEach\(\(key,index\) => \{ id\(key\)\.value = sampleValues\[index\]; \}\)/u);
  assert.match(app, /id\('option-a'\)\.value = '17:00'/u);
  assert.match(app, /id\('option-b'\)\.value = '18:30'/u);
  assert.match(gu.copy.sampleLoaded, /કલ્પિત ઉદાહરણની વિગતો.+બદલી શકો/u);
  assert.match(html, /<title>SahayakAI<\/title>/u);
  assert.match(html, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('stepResponse'\)/u);
  assert.equal(gu.staticCopy.documentTitle, "SahayakAI | " + gu.copy.stepResponse);
  assert.match(gu.staticCopy.noScript, /JavaScript ચાલુ હોવું/u);
  verifyString(gu.staticCopy.noScript.replace("JavaScript", ""), "no-script copy");
});

test("A/B versus usual, unknown, no response and pause never become demand, cost, or a real sale", () => {
  const c = gu.copy;
  assert.match(c.simulation, /કલ્પિત પ્રેક્ટિસ.+વેચાણ થયું નથી.+ગ્રાહકો ખરીદશે એવો આ પુરાવો નથી/u);
  assert.match(c.ideaHelp, /કોઈ પણ ધંધાનો વિચાર કે તમારો પોતાનો પ્રશ્ન/u);
  assert.match(c.contextHelp, /કલ્પિત વિગતો.+જે ખબર નથી એ ખાલી/u);
  assert.match(c.variantsHelp, /એ જ નાની વસ્તુ કે સેવા.+ફક્ત એક વાત બદલો.+જે ખબર નથી એ ખાલી/u);
  assert.match(c.fitHelp, /પહેલેથી ન માનો.+ખબર ન હોય તો એમ જ રહેવા દો/u);
  assert.match(c.repairable, /પૈસા ખર્ચ્યા વગર એક વાત/u);
  assert.match(c.usualChoice, /તેમની રોજની રીત/u);
  assert.match(c.missingOptions, /વિકલ્પ A અને B માટે અલગ અલગ/u);
  assert.match(c.missingUsual, /વિકલ્પ A અને B કરતાં અલગ હોય એવી રોજની રીત/u);
  assert.match(c.unknownStep, /જે એક વાત ખબર નથી.+કોઈને ખરીદવામાં રસ છે એવું ન ગણો/u);
  assert.match(c.pauseStep, /અટકો.+બુક ન કરો.+ખરીદશો નહીં/u);
  assert.match(c.reviseStep, /કાગળ પર એક ફેરફાર.+ફરી સરખાવો/u);
  assert.match(c.practiseStep, /જે છે એ જ વાપરીને.+મનમાં એક વાર કરીને જુઓ/u);
  assert.match(c.role, /કોઈનો સંપર્ક કર્યા વગર/u);
  assert.match(c.scope, /ખરીદી, ચુકવણી, અરજી કે સાચા ગ્રાહકનો સંપર્ક કરી શકાતો નથી/u);
  assert.match(c.privacy, /નામ, ફોન નંબર, પૂરું સરનામું કે સાચો ઓર્ડર ન લખો.+સાચવતું નથી કે ક્યાંય મોકલતું નથી/u);
  assert.match(c.cleared, /વિગતો ભૂંસી દીધી છે.+કંઈ સાચવી રાખ્યું નથી/u);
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
  const draft = sandbox.OpenBusinessGujaratiFirstCustomerShellDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessGujaratiFirstCustomerShellDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(gu.copy));
  assert.equal(JSON.stringify(draft.sample), JSON.stringify(gu.sample));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.sample) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "flags", "enabled", "mount", "widgetReady", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["widgetTitle", "chooseNeither", "widgetCopy", "title ", "__proto__", "constructor", "gu", "en", null, []])
    assert.deepEqual(gu.lookup(key), { status: "unavailable", text: null });
  assert.match(app, /const locales = \['te','hi','en'\]/u);
  assert.doesNotMatch(app + html, /OpenBusinessGujaratiFirstCustomerShellDraft|drafts\/gu-first-customer-shell\.js|<option value="gu"/u);
});

test("Wave 9 time and quantity help uses only guaranteed 0–9 input, not future Gujarati-digit support", () => {
  const normalizeBlock = app.match(/(?:^|\n)  function plainNumbers\(value\) \{[\s\S]*?\n  \}/u);
  const validators = app.match(/const validShape = axis === 'time' \? (\/[^\r\n]+\/) :\r?\n\s+axis === 'quantity' \? (\/[^\r\n]+\/) : null;/u);
  assert.ok(normalizeBlock && validators);
  const normalize = vm.runInNewContext("(" + normalizeBlock[0].trim() + ")");
  const [time, quantity] = validators.slice(1).map(literal => vm.runInNewContext(literal));
  for (const key of ["timeHint", "quantityHint", "badTime", "badQuantity"]) {
    assert.match(gu.copy[key], /0–9/u, key);
    assert.doesNotMatch(gu.copy[key], /[૦-૯]/u, key);
  }
  for (const value of ["17:00", "18:30"]) assert.equal(time.test(normalize(value)), true);
  for (const value of ["1", "3", "999"]) assert.equal(quantity.test(normalize(value)), true);
  assert.equal(time.test(normalize("24:00")), false);
  assert.equal(quantity.test(normalize("1000")), false);
  assert.equal(time.test(normalize("૧૭:૦૦")), false);
  assert.equal(quantity.test(normalize("૩")), false);
});
