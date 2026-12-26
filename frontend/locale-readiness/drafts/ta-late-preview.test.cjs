"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const wave11 = "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4";
const wave12 = "68fcabb72cbfb26ded3a01990109492d746d1ddc";
const wave13 = "c104febd479990a16d25a9970d32abeb57e92ed8";
const wave14 = "bd62b44d7a232f7539b861c1bdc6fadc90ade955";
const first = "frontend/first-customer-practice/";
const intake = "frontend/open-business-intake/";
const hostFile = intake + "app.js";
const hostHtml = intake + "index.html";
const evidenceFile = intake + "evidence-view.js";
const detectorFile = intake + "typed-clear-intent.js";
const numbersFile = first + "local-handover-numbers.js";
const localNumbersFile = "frontend/locale-readiness/local-numbers.js";
const allowed = new Map([
  [wave11, [first + "app.js", first + "index.html"]],
  [wave12, [first + "app.js", first + "index.html", numbersFile, localNumbersFile, hostFile, hostHtml]],
  [wave13, [hostFile, hostHtml, detectorFile, evidenceFile]],
  [wave14, [hostFile, evidenceFile]],
]);
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(git, "commondir")) ||
    fs.existsSync(path.join(objects, "info", "alternates"))) throw new Error("Expected only this project's Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function blob(revision, file) {
  assert.ok(allowed.get(revision)?.includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function commonJS(script, filename) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename })(cjs);
  return cjs.exports;
}
const firstBefore = blob(wave11, first + "app.js");
const firstAfter = blob(wave12, first + "app.js");
const clearBefore = blob(wave12, hostFile);
const clearAfter = blob(wave13, hostFile);
const evidenceBefore = blob(wave13, evidenceFile);
const evidenceAfter = blob(wave14, evidenceFile);
const file = path.join(__dirname, "ta-late-preview.js");
const source = fs.readFileSync(file, "utf8");
const draft = commonJS(source, file);
const tamil = /\p{Script=Tamil}/u;
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const keys = obj => Object.keys(obj).sort();
function staticKeys(script, declaration, replacement) {
  assert.equal([...script.matchAll(declaration)].length, 1);
  return readCopy(script.replace(declaration, replacement));
}
const firstCopy = script => staticKeys(script, /^([ \t]*)const C = \{/gmu, "$1const copy = {");
const evidenceCopy = script => staticKeys(script, /^([ \t]*)const copy=F\(\{/gmu, "$1const copy = Object.freeze({");
const scopes = [
  {
    area:"first-customer-numbers", old:firstCopy(firstBefore), next:firstCopy(firstAfter),
    beforeCount:79, afterCount:86, baseline:wave11, revision:wave12, file:first + "app.js",
    additions:["asciiQuantity","asciiTime","editNumber","mixedDigits","quantityExample","timeExample","unsupportedDigits"],
  },
  {
    area:"intake-typed-clear", old:readCopy(clearBefore), next:readCopy(clearAfter),
    beforeCount:94, afterCount:99, baseline:wave12, revision:wave13, file:hostFile,
    additions:["typedClearConfirm","typedClearHelp","typedClearKeep","typedClearTitle","typedClearUnavailable"],
  },
  {
    area:"evidence-delivery", old:evidenceCopy(evidenceBefore), next:evidenceCopy(evidenceAfter),
    beforeCount:43, afterCount:51, baseline:wave13, revision:wave14, file:evidenceFile,
    additions:["addDelivery","changeRole","deliveryHelp","deliveryInvalid","deliveryLabel","deliverySupplied","editDelivery","useDelivery"],
  },
];

test("all and only 7 + 5 + 8 added pinned keys have Tamil text; no existing literals changed or disappeared", () => {
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.scope, "wave12_to_wave14_copy_deltas_only");
  assert.equal(draft.status, "unreviewed_copy_delta");
  const areas = scopes.map(item => item.area).sort();
  assert.deepEqual(keys(draft.copies), areas);
  assert.deepEqual(keys(draft.pins), areas);
  for (const { area, old, next, beforeCount, afterCount, baseline, revision, file, additions } of scopes) {
    assert.deepEqual(draft.pins[area], { baseline, source:revision, file }, area);
    assert.equal(Object.keys(old).length, beforeCount, area);
    assert.equal(Object.keys(next).length, afterCount, area);
    for (const key of keys(old)) assert.deepEqual(next[key], old[key], area + "/" + key);
    assert.deepEqual(keys(next).filter(key => !Object.hasOwn(old, key)), additions, area);
    const copy = draft.copies[area];
    assert.deepEqual(keys(copy), additions, area);
    for (const [key, value] of Object.entries(copy)) {
      assert.ok(value.trim() && tamil.test(value), area + "/" + key);
      assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => tamil.test(char)), key);
      assert.doesNotMatch(value, junk, key);
      assert.ok(!Object.values(next[key]).includes(value), key);
      assert.deepEqual(draft.lookup(area, key), { status:"draft_text", text:value });
    }
  }
  assert.deepEqual(readCopy(blob(wave14, hostFile)), readCopy(clearAfter), "Wave 14 adds no intake-host copy");
});

test("Wave 12 hints match the intended Tamil and ASCII parser; fixed ASCII fallback and invalid holds stay distinct", () => {
  const c = draft.copies["first-customer-numbers"];
  assert.match(c.timeExample, /24 மணி நேர.+17:00 அல்லது ௧௭:௦௦.+ஒரே வகை இலக்கங்களை/u);
  assert.match(c.quantityExample, /1 முதல் 999.+முழு எண்.+3 அல்லது ௩.+ஒரே வகை இலக்கங்களை/u);
  assert.match(c.asciiTime, /24 மணி நேர.+0–9.+17:00/u);
  assert.match(c.asciiQuantity, /1 முதல் 999.+0–9 இலக்கங்கள் மட்டும்/u);
  for (const key of ["asciiTime","asciiQuantity"]) assert.doesNotMatch(c[key], /[௦-௯]/u, key);
  assert.match(c.mixedDigits, /ஒரே வகை இலக்கங்களை.+௦–௯, 0–9 இலக்கங்களைக் கலக்காதீர்கள்/u);
  assert.match(c.unsupportedDigits, /௦–௯ அல்லது 0–9 மட்டும்.+இடைவெளி வேண்டாம்/u);
  assert.match(c.editNumber, /மொழி மாறினாலும்.+சரியாகவில்லை.+ஒப்பிடுவதற்கு முன்.+திருத்துங்கள்/u);
  const helper = commonJS(blob(wave12, localNumbersFile), localNumbersFile);
  const factory = commonJS(blob(wave12, numbersFile), numbersFile);
  const parser = factory.create(helper);
  const parse = (raw, axis) => parser.parseOption(raw, { role:"a", axis, locale:"ta" });
  for (const raw of ["17:00","௧௭:௦௦"]) assert.equal(parse(raw, "time").value, "17:00");
  for (const raw of ["3","௩"]) assert.equal(parse(raw, "quantity").value, "3");
  assert.equal(parse("௯௯௯","quantity").value, "999");
  assert.equal(parse("1000","quantity").status, "invalid");
  assert.equal(parse("0","quantity").status, "invalid");
  assert.equal(parse("௧7:௦௦","time").reason, "mixed_digit_scripts");
  assert.equal(parse("१7:००","time").reason, "character_not_allowed");
  assert.equal(parse("௧௭：௦௦","time").reason, "invalid_time_shape");
  assert.equal(parse("3 ","quantity").reason, "character_not_allowed");
  assert.equal(parse("24:00","time").reason, "outside_range");
  assert.equal(parse("","quantity").status, "missing");
  const html = blob(wave12, first + "index.html");
  assert.match(html, /id="option-a"[^>]*aria-describedby="option-format option-a-error"/u);
  assert.match(html, /id="option-b"[^>]*aria-describedby="option-format option-b-error"/u);
  assert.match(firstAfter, /if \(!edited && previous\?\.axis===axis && previous\.raw===raw\) return previous;/u);
  assert.match(firstAfter, /const locales = \['te','hi','en'\]/u);
});

test("Wave 13 Keep and Clear are distinct, with Keep focused and no Tamil typed-clear phrase added", () => {
  const c = draft.copies["intake-typed-clear"];
  assert.match(c.typedClearTitle, /பயிற்சி விவரங்களை நீக்க வேண்டுமா/u);
  assert.match(c.typedClearHelp, /இந்தப் பக்கத்தில் நீங்கள் எழுதியவை, பதில், திறந்திருக்கும் பயிற்சிகள்.+வேறு பக்கங்களில் எதுவும் மாறாது/u);
  assert.match(c.typedClearUnavailable, /சாளரம் திறக்கவில்லை.+மறுபடியும் தொடங்குங்கள்/u);
  assert.equal(c.typedClearKeep, "அப்படியே வைத்திருங்கள்");
  assert.equal(c.typedClearConfirm, "இந்தப் பயிற்சி விவரங்களை நீக்குங்கள்");
  assert.notEqual(c.typedClearKeep, c.typedClearConfirm);
  const labels = markup => [...new Set([...markup.matchAll(/data-copy="([A-Za-z][A-Za-z0-9_]*)"/gu)].map(m => m[1]))].sort();
  const prev = labels(blob(wave12, hostHtml));
  const html = blob(wave13, hostHtml);
  const next = labels(html);
  assert.deepEqual(next.filter(key => !prev.includes(key)), ["typedClearConfirm","typedClearHelp","typedClearKeep","typedClearTitle"]);
  assert.match(html, /<dialog id="typed-clear-confirmation"[^>]*aria-labelledby="typed-clear-title" aria-describedby="typed-clear-help"/u);
  assert.match(html, /id="keep-typed-clear" autofocus data-copy="typedClearKeep"/u);
  assert.match(clearAfter, /clearDialog\.showModal\(\);\s+ids\('keep-typed-clear'\)\.focus\(\)/u);
  assert.match(clearAfter, /ids\('keep-typed-clear'\)\.addEventListener\('click',\(\)=>retireTypedClear\(true\)\)/u);
  assert.match(clearAfter, /ids\('confirm-typed-clear'\)\.addEventListener\('click',\(\)=>\{[\s\S]{1,320}reset\(true\)/u);
  assert.match(clearAfter, /announce\(T\('typedClearUnavailable'\)\)/u);
  const { detect } = commonJS(blob(wave13, detectorFile), detectorFile);
  assert.equal(detect("clear this practice"), "request_confirmation");
  assert.equal(detect("இந்தப் பயிற்சி விவரங்களை நீக்குங்கள்"), "unrecognized");
});

test("Wave 14 asks for only a fictional town/market delivery area, not source, sale area, address or verification", () => {
  const c = draft.copies["evidence-delivery"];
  assert.match(c.deliveryLabel, /பொருட்கள் வந்து சேர வேண்டிய ஊர் அல்லது சந்தைப் பகுதி/u);
  assert.match(c.deliveryHelp, /கற்பனையான ஊர் அல்லது சந்தைப் பகுதி.+எங்கிருந்து வருகின்றன என்பதையோ, எங்கே விற்கிறீர்கள் என்பதையோ எழுத வேண்டாம்.+முழு முகவரியும் வேண்டாம்/u);
  assert.match(c.deliveryInvalid, /ஊர் அல்லது சந்தைப் பகுதியின் பெயரை மட்டும்.+எண்களோ, யாருடைய பெயரோ, முகவரியோ வேண்டாம்/u);
  assert.match(c.deliverySupplied, /பகுதியைச் சொல்லியிருக்கிறீர்கள்.+இன்னும் உறுதி செய்யப்படவில்லை/u);
  assert.match(c.addDelivery, /பகுதியை எழுதுங்கள்/u);
  assert.match(c.editDelivery, /பகுதியை மாற்றுங்கள்/u);
  assert.notEqual(c.editDelivery, c.changeRole);
  assert.match(evidenceAfter, /chosenTopic!=="rate_evidence" \|\| chosenRole!=="delivery"/u);
  assert.match(evidenceAfter, /"aria-describedby":"evidence-delivery-help evidence-delivery-error"/u);
  assert.match(evidenceAfter, /const area=input\.value;\s+input\.value="";\s+if \(reviseDelivery\(area\)\)choose\("rate_evidence","delivery"\)/u);
  assert.match(evidenceAfter, /if \(deliverySupplied && !reviseDelivery\(null\)\)return/u);
  assert.match(evidenceAfter, /"data-evidence-state":"not_verified"/u);
  const host = blob(wave14, hostFile);
  assert.match(host, /deliveryKey:raw===null\?null:'entered-delivery-area'/u);
  assert.match(evidenceAfter, /const locales=\["te","hi","en"\]/u);
});

test("three namespaces and pin declarations are frozen, no runtime or cross-namespace fallback", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draftExport = sandbox.OpenBusinessTamilLatePreviewDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessTamilLatePreviewDraft"]);
  assert.ok(Object.isFrozen(draftExport) && Object.isFrozen(draftExport.copies) && Object.isFrozen(draftExport.pins));
  for (const { area } of scopes) {
    assert.ok(Object.isFrozen(draftExport.copies[area]) && Object.isFrozen(draftExport.pins[area]), area);
    assert.equal(JSON.stringify(draftExport.copies[area]), JSON.stringify(draft.copies[area]));
  }
  const missing = { status:"unavailable", text:null };
  for (const [area, key] of [
    ["first-customer-numbers","quantityHint"], ["first-customer-numbers","typedClearTitle"],
    ["intake-typed-clear","reset"], ["intake-typed-clear","deliveryHelp"],
    ["evidence-delivery","title"], ["evidence-delivery","writtenQuoteOpen"],
    ["evidence-delivery","__proto__"], ["constructor","deliveryLabel"], [null,"editNumber"], ["ta",null],
  ]) assert.deepEqual(draft.lookup(area, key), missing);
  for (const key of ["mount", "detect", "parseOption", "typedAliases", "released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draftExport, key), false);
  assert.doesNotMatch(firstAfter + clearAfter + evidenceAfter, /ta-late-preview\.js|OpenBusinessTamilLatePreviewDraft/u);
});
