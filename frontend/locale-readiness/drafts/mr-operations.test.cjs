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
const repo = path.resolve(__dirname, "..", "..", "..");
function pinned(file) {
  assert.ok([viewFile, markupFile].includes(file));
  return execFileSync("git", ["--no-pager", "cat-file", "blob", revision + ":" + file], {
    cwd: repo, encoding: "utf8",
  });
}
const view = pinned(viewFile);
const html = pinned(markupFile);
const original = readCopy(view);
const filename = path.join(__dirname, "mr-operations.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const mr = cjs.exports;
const devanagari = /\p{Script=Devanagari}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all and only 62 pinned Wave 9 operating rehearsal view labels have Marathi draft copy", () => {
  assert.equal(mr.sourceRevision, revision);
  assert.equal(mr.sourceFile, viewFile);
  assert.equal(mr.surface, "open-business-operations");
  assert.equal(mr.scope, "wave9_operations_view_only");
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 62);
  assert.deepEqual(Object.keys(mr.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const value = mr.copy[key];
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim() && devanagari.test(value), key);
    assert.doesNotMatch(value, placeholder, key);
    assert.doesNotMatch(value, /[A-Za-z]/u, key);
    assert.ok(!Object.values(originals).includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text: value });
  }
});

test("authored context and drafts, starter proposals, review state, and unknowns are distinct", () => {
  const c = mr.copy;
  assert.match(c.confirmed, /तुम्ही सांगितलेलं \(अजून तपासलेलं नाही\)/u);
  assert.match(c.contextNote, /तुम्ही दिली.+स्वतंत्रपणे खात्री केलेली नाही/u);
  assert.match(c.buyer, /विकत घेऊ शकेल असा ग्राहकांचा गट/u);
  assert.match(c.sellingLocality, /विक्री किंवा वस्तू देण्याचा भाग/u);
  assert.match(c.operatingLocality, /जिथे काम कराल तो भाग/u);
  assert.notEqual(c.sellingLocality, c.operatingLocality);
  assert.match(c.unknown, /अजून माहीत नाही/u);
  assert.match(c.unknowns, /काय माहीत नाही/u);
  assert.match(c.noOtherUnknowns, /तुम्ही दिली आहे.+प्रत्यक्ष परिस्थिती अजून तपासायची/u);
  assert.match(c.nextUnknown, /आधी ही एक गोष्ट स्पष्ट करा:$/u);
  assert.match(c.proposal, /सरावासाठी दिलेलं उदाहरण/u);
  assert.match(c.authored, /तुम्ही लिहिलेलं पाऊल/u);
  assert.match(c.needs_context, /काही माहिती हवी/u);
  assert.match(c.needs_review, /बदल केल्यावर.+पुन्हा पाहा/u);
  assert.match(c.proposed, /सरावासाठी तयार.+प्रत्यक्षात झालेलं नाही/u);
  assert.match(c.reviewed, /तुम्ही.+पुन्हा पाहिलं/u);
  assert.match(c.didReview, /मी हे पाऊल पाहिलं/u);
  for (const key of ["confirmed", "reviewed", "didReview", "saveContext", "saveStage"])
    assert.doesNotMatch(c[key], /मान्य|मंजूर|परवानगी/u, key);
  assert.match(view, /"data-op-source": value == null \? "unknown" : "authored"/u);
  assert.match(view, /draft\.authored \? "authored" : "proposal"/u);
  assert.match(view, /if \(stage\.changedInputs\.length\) reviewed\.delete\(stage\.id\)/u);
});

test("fictional steps and exceptions do not become an order, handover, money, or real evidence", () => {
  const c = mr.copy;
  assert.match(c.intro, /फक्त सराव.+ऑर्डर दिली जात नाही.+पोचवण्याची सोय केली जात नाही.+नोंदही होत नाही/u);
  assert.match(c.privacy, /काल्पनिक भाग आणि ग्राहकांचे गट.+नाव, फोन नंबर, पत्ता किंवा खात्याची माहिती लिहू नका/u);
  assert.match(c.stepsHint, /काम झालेलं नाही/u);
  assert.match(c.prepareHint, /किती वेळ आणि काय सामान.+काहीही विकत घेऊ नका/u);
  assert.match(c.finishHint, /अंदाजावरून ते पूर्ण झालं असं धरू नका/u);
  assert.match(c.exceptionNote, /काल्पनिक तपशील.+हवं असल्यास/u);
  assert.match(c.ask_which_request_detail_is_missing, /एकच उरलेला तपशील.+ऑर्डर समजू नका/u);
  assert.match(c.do_not_mark_handover_complete_when_unclear, /वस्तू दिली असं गृहीत धरू नका.+कोण घेईल, कुठे आणि कधी/u);
  assert.match(c.do_not_mark_payment_received_when_unconfirmed, /पैसे मिळाल्याची खात्री नाही.+घेता किंवा पाठवता येत नाहीत.+नोंदही करता येत नाही/u);
  assert.match(c.evidence, /प्रत्यक्षात तपासायच्या गोष्टी/u);
  assert.match(c.actual_buyer_requirements_unverified, /ग्राहकांना.+अजून खात्री नाही/u);
  assert.match(c.actual_service_or_handover_conditions_unverified, /कामाच्या ठिकाणची आणि वस्तू देण्याच्या ठिकाणची.+अजून तपासलेली नाही/u);
  assert.match(c.capacity_and_safety_not_verified, /वेळ लागेल.+काम झेपेल.+सुरक्षित.+अजून तपासायचं/u);
  assert.match(view, /if \(last\?\.evidenceNeeded\.length\)[\s\S]+for \(const k of last\.evidenceNeeded\) ul\.append\(el\("li", T\(k\)\)\)/u);
});

test("copy covers keyboard-linked review, exception, invalid and clear states at the pin", () => {
  const c = mr.copy;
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
  assert.match(c.nextReview, /आधी हे पाऊल पुन्हा पाहा:$/u);
  assert.match(c.goReview, /या पावलावर जा/u);
  assert.match(c.invalid_short_text_or_stage, /थोडक्यात लिहा आणि पावलाला नाव द्या/u);
  assert.match(c.personal_detail_not_used, /वैयक्तिक माहिती वापरलेली नाही/u);
  assert.match(c.stop, /थांबा आणि हा सराव मिटवा/u);
  assert.match(c.stopped, /या सरावातले तपशील मिटवले.+काहीही जतन केलेलं नाही/u);
});

test("strict review export is inert and never adds a language option or other surface claims", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMarathiOperationsDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMarathiOperationsDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["hero", "evidenceOpen", "funds", "forms", "title ", "__proto__", "constructor", "mr", "en", null, []])
    assert.deepEqual(mr.lookup(key), { status: "unavailable", text: null });
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.match(html, /id="open-operations" aria-controls="operations-mount" aria-expanded="false"/u);
  assert.doesNotMatch(html, /drafts\/mr-operations\.js|<option\s+value="mr"/u);
  assert.doesNotMatch(view, /OpenBusinessMarathiOperationsDraft/u);
});
