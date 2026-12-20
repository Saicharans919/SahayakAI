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
const filename = path.join(__dirname, "gu-operations.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const gu = cjs.exports;
const gujarati = /\p{Script=Gujarati}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all and only 62 pinned Wave 9 operating rehearsal view labels have Gujarati draft copy", () => {
  assert.equal(gu.sourceRevision, revision);
  assert.equal(gu.sourceFile, viewFile);
  assert.equal(gu.surface, "open-business-operations");
  assert.equal(gu.scope, "wave9_operations_view_only");
  assert.equal(gu.locale, "gu");
  assert.equal(gu.localeName, "ગુજરાતી");
  assert.equal(gu.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 62);
  assert.deepEqual(Object.keys(gu.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const value = gu.copy[key];
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim() && gujarati.test(value), key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => gujarati.test(char)), key);
    assert.ok(!Object.values(originals).includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(gu.lookup(key), { status: "draft_text", text: value });
  }
});

test("authored context and drafts, starter proposals, review state, and unknowns are distinct", () => {
  const c = gu.copy;
  assert.match(c.confirmed, /તમે આપેલી માહિતી \(હજી તપાસેલી નથી\)/u);
  assert.match(c.contextNote, /તમે આપી છે.+અલગથી ખાતરી કરી નથી/u);
  assert.match(c.buyer, /જે પ્રકારના લોકો ખરીદી શકે/u);
  assert.match(c.sellingLocality, /વેચાણ કે ગ્રાહકને આપવાનો વિસ્તાર/u);
  assert.match(c.operatingLocality, /જ્યાં કામ કરશો એ વિસ્તાર/u);
  assert.notEqual(c.sellingLocality, c.operatingLocality);
  assert.match(c.unknown, /હજી ખબર નથી/u);
  assert.match(c.unknowns, /શું જાણવાનું બાકી છે/u);
  assert.match(c.noOtherUnknowns, /તમે આપી છે.+ખરેખરની સ્થિતિ હજી તપાસવાની છે/u);
  assert.match(c.nextUnknown, /પહેલાં આ એક વાત સ્પષ્ટ કરો:$/u);
  assert.match(c.proposal, /અજમાવવા માટે આપેલું ઉદાહરણ/u);
  assert.match(c.authored, /તમે લખેલું પગલું/u);
  assert.match(c.needs_context, /થોડી માહિતી જોઈએ/u);
  assert.match(c.needs_review, /ફેરફાર પછી.+ફરી જુઓ/u);
  assert.match(c.proposed, /પ્રેક્ટિસ માટે તૈયાર.+ખરેખર કામ થયું નથી/u);
  assert.match(c.reviewed, /તમે.+ફરી જોયું/u);
  assert.match(c.didReview, /મેં આ પગલું જોયું/u);
  for (const key of ["confirmed", "reviewed", "didReview", "saveContext", "saveStage"])
    assert.doesNotMatch(c[key], /માન્ય|મંજૂર|પરવાનગી/u, key);
  assert.match(view, /"data-op-source": value == null \? "unknown" : "authored"/u);
  assert.match(view, /draft\.authored \? "authored" : "proposal"/u);
  assert.match(view, /if \(stage\.changedInputs\.length\) reviewed\.delete\(stage\.id\)/u);
});

test("fictional steps and exceptions do not become an order, handover, money, or real evidence", () => {
  const c = gu.copy;
  assert.match(c.intro, /ફક્ત પ્રેક્ટિસ.+ઓર્ડર આપતા નથી.+પહોંચાડવાની ગોઠવણ કરતા નથી.+ચુકવણીની નોંધ પણ લેતા નથી/u);
  assert.match(c.privacy, /કલ્પિત વિસ્તાર અને ગ્રાહકોના જૂથ.+નામ, ફોન નંબર, સરનામું કે ખાતાની માહિતી ન લખો/u);
  assert.match(c.stepsHint, /કામ પૂરું થયું નથી/u);
  assert.match(c.prepareHint, /કેટલો સમય અને શું સામાન.+કંઈ ખરીદશો નહીં/u);
  assert.match(c.finishHint, /અંદાજથી પૂરું થયું એવું ન માનો/u);
  assert.match(c.exceptionNote, /કલ્પિત વિગત.+ઇચ્છો તો લખો/u);
  assert.match(c.ask_which_request_detail_is_missing, /એક જ બાકી વિગત.+ઓર્ડર ન ગણો/u);
  assert.match(c.do_not_mark_handover_complete_when_unclear, /માલ સોંપાયો એવું ન માનો.+કોણ લેશે, ક્યાં લેશે અને ક્યારે લેશે/u);
  assert.match(c.do_not_mark_payment_received_when_unconfirmed, /પૈસા મળ્યા એની ખાતરી નથી.+લઈ કે મોકલી શકાતા નથી.+નોંધ પણ લઈ શકાતી નથી/u);
  assert.match(c.evidence, /ખરેખર શું તપાસવું પડશે/u);
  assert.match(c.actual_buyer_requirements_unverified, /ગ્રાહકોને.+હજી ખાતરી નથી/u);
  assert.match(c.actual_service_or_handover_conditions_unverified, /જ્યાં કામ કરશો અને જ્યાં ગ્રાહકને માલ આપશો.+હજી તપાસી નથી/u);
  assert.match(c.capacity_and_safety_not_verified, /સમય લાગશે.+કામ થઈ શકશે.+સુરક્ષિત.+હજી તપાસવું છે/u);
  assert.match(view, /if \(last\?\.evidenceNeeded\.length\)[\s\S]+for \(const k of last\.evidenceNeeded\) ul\.append\(el\("li", T\(k\)\)\)/u);
});

test("copy covers keyboard-linked review, exception, invalid and clear states at the pin", () => {
  const c = gu.copy;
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
  assert.match(c.nextReview, /પહેલાં આ પગલું ફરી જુઓ:$/u);
  assert.match(c.goReview, /આ પગલા પર જાઓ/u);
  assert.match(c.invalid_short_text_or_stage, /ટૂંકામાં લખો અને પગલાને નામ આપો/u);
  assert.match(c.personal_detail_not_used, /વ્યક્તિગત માહિતી વાપરી નથી/u);
  assert.match(c.stop, /અહીં અટકો અને આ પ્રેક્ટિસ ભૂંસો/u);
  assert.match(c.stopped, /આ પ્રેક્ટિસની વિગતો ભૂંસી દીધી છે.+કંઈ સાચવી રાખ્યું નથી/u);
});

test("strict review export is inert and never adds a language option or other surface claims", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessGujaratiOperationsDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessGujaratiOperationsDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(gu.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["hero", "evidenceOpen", "funds", "forms", "title ", "__proto__", "constructor", "gu", "en", null, []])
    assert.deepEqual(gu.lookup(key), { status: "unavailable", text: null });
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.match(html, /id="open-operations" aria-controls="operations-mount" aria-expanded="false"/u);
  assert.doesNotMatch(html, /drafts\/gu-operations\.js|<option\s+value="gu"/u);
  assert.doesNotMatch(view, /OpenBusinessGujaratiOperationsDraft/u);
});
