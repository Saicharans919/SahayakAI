"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const wave9 = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const wave10 = "07a11d5846fc84f0ce618aecaad0daff34c0e202";
const sourcePath = "frontend/open-business-intake/";
const hostFile = sourcePath + "app.js";
const htmlFile = sourcePath + "index.html";
const viewFile = sourcePath + "evidence-record-view.js";
const coreFile = sourcePath + "evidence-record.js";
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
  assert.ok([wave9, wave10].includes(revision));
  assert.ok((revision === wave9 ? [hostFile, htmlFile] : [hostFile, htmlFile, viewFile, coreFile]).includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function commonJS(script, filename) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename })(cjs);
  return cjs.exports;
}
const view = blob(wave10, viewFile);
const host = blob(wave10, hostFile);
const html = blob(wave10, htmlFile);
const oldHost = readCopy(blob(wave9, hostFile));
const nextHost = readCopy(host);
const file = path.join(__dirname, "ta-written-quote.js");
const source = fs.readFileSync(file, "utf8");
const ta = commonJS(source, file);
const literal = view.match(/const copy = (\{[\s\S]*?\n  \});\r?\n  const selections/u);
assert.ok(literal, "expected the pinned static copy object with quoted date keys");
const original = vm.runInNewContext("(" + literal[1] + ")");
const tamil = /\p{Script=Tamil}/u;
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const keys = table => Object.keys(table).sort();

function verifyString(value, key, originalValues) {
  assert.equal(typeof value, "string", key);
  if (key === "3" || key === "4") {
    assert.equal(value, key, "only fixed numeric select labels may be numeric without Tamil text");
    return;
  }
  assert.ok(value.trim() && tamil.test(value), key);
  assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => tamil.test(char)), key);
  assert.doesNotMatch(value, junk, key);
  assert.ok(!originalValues.includes(value), "Unexpected fallback at " + key);
}

test("exactly 70 Wave 10 view strings and the 3 added host strings are separate Tamil tables", () => {
  assert.equal(ta.locale, "ta");
  assert.equal(ta.localeName, "தமிழ்");
  assert.equal(ta.baselineRevision, wave9);
  assert.equal(ta.sourceRevision, wave10);
  assert.equal(ta.scope, "wave10_written_quote_copy_only");
  assert.equal(ta.surface, "open-business-written-quote-review");
  assert.equal(Object.keys(original).length, 70);
  assert.deepEqual(keys(ta.viewCopy), keys(original));
  const added = keys(nextHost).filter(key => !Object.hasOwn(oldHost, key));
  assert.deepEqual(added, ["writtenQuoteClose", "writtenQuoteOpen", "writtenQuoteUnavailable"]);
  assert.deepEqual(keys(ta.hostCopy), added);
  assert.equal(Object.keys(oldHost).length, 88);
  assert.equal(Object.keys(nextHost).length, 91);
  for (const key of keys(oldHost)) assert.deepEqual(nextHost[key], oldHost[key], key);
  for (const key of added) assert.equal(Object.hasOwn(ta.viewCopy, key), false, key);
  for (const [scope, copy, expected] of [["host", ta.hostCopy, nextHost], ["view", ta.viewCopy, original]]) {
    for (const [key, value] of Object.entries(copy)) {
      verifyString(value, key, Object.values(expected[key]));
      assert.deepEqual(ta.lookup(scope, key), { status: "draft_text", text: value });
    }
  }
});

test("two pinned host bindings and the spoken unavailable notice keep checklist and quote rehearsal separate", () => {
  const labels = markup => [...new Set([...markup.matchAll(/data-copy="([A-Za-z][A-Za-z0-9_]*)"/gu)].map(m => m[1]))].sort();
  const first = labels(blob(wave9, htmlFile));
  const next = labels(html);
  assert.equal(first.length, 31);
  assert.equal(next.length, 33);
  assert.deepEqual(next.filter(label => !first.includes(label)), ["writtenQuoteClose", "writtenQuoteOpen"]);
  assert.match(html, /id="open-written-quote-review" aria-controls="written-quote-review-panel" aria-expanded="false" data-copy="writtenQuoteOpen"/u);
  assert.match(html, /id="close-written-quote-review" data-copy="writtenQuoteClose"/u);
  assert.match(host, /announce\(T\('writtenQuoteUnavailable'\)\)/u);
  assert.match(ta.hostCopy.writtenQuoteOpen, /கற்பனையாக எழுதப்பட்ட விலை விவரத்தை/u);
  assert.match(ta.hostCopy.writtenQuoteClose, /சரிபார்க்க வேண்டும்.*பட்டியலுக்குத் திரும்புங்கள்/u);
  assert.match(ta.hostCopy.writtenQuoteUnavailable, /பயிற்சி திறக்கவில்லை.+பட்டியலை இன்னும் பார்க்கலாம்/u);
  assert.match(host, /OpenBusinessEvidenceRecordView\.mount\(writtenQuoteMount,\{\s+fictional:true,language:meta\.lang,\s+\}\)/u);
});

test("fixture item, unit, area, date and amount-state wording match the written sample and never promise a payment", () => {
  const c = ta.viewCopy;
  assert.match(c.boundary, /கற்பனை மாதிரிகள் மட்டுமே.+விலையோ ஆதாரமோ உறுதி செய்யப்படவில்லை.+பணம் செலுத்தப்படாது/u);
  assert.match(c.sampleTerms, /மாதிரிப் பொருள் 1, வகை மற்றும் அளவு 1, மூன்று பொட்டலங்கள்.+மாதிரி இடம் 3.+மாதிரி இடம் 1.+10 முதல் 31 ஜனவரி 2026/u);
  assert.deepEqual([c["2026-01-09"], c["2026-01-10"], c["2026-01-15"], c["2026-01-31"], c["2026-02-01"]],
    ["9 ஜனவரி 2026", "10 ஜனவரி 2026", "15 ஜனவரி 2026", "31 ஜனவரி 2026", "1 பிப்ரவரி 2026"]);
  assert.notEqual(c.specification, c.unit);
  assert.notEqual(c.unit, c.quantity);
  assert.match(c.dateUnknown, /தேதியை இன்னும் தேர்ந்தெடுக்கவில்லை/u);
  assert.match(c.dateEarly, /தொடக்கத் தேதிக்கு முன்னால்/u);
  assert.match(c.dateExpired, /கடைசித் தேதிக்குப் பிறகு/u);
  assert.match(c.delivery, /பொருட்கள் வந்து சேர வேண்டிய இடம்/u);
  assert.match(c.operating, /வேலை செய்யும் இடம்/u);
  assert.match(c.selling, /விற்கும் இடம்/u);
  assert.equal(new Set([c.delivery, c.operating, c.selling]).size, 3);
  assert.match(c.roleWrong, /வேறொரு வகை இடத்தை.+பொருந்துகிறதா என்று பார்க்கவில்லை/u);
  assert.match(c.roleUnknown, /இடமா என்று தெரியவில்லை.+பொருந்துகிறதா என்று பார்க்கவில்லை/u);
  assert.match(c.nextRole, /பொருட்கள் வந்து சேர வேண்டிய இடத்துக்கானதா.+வேலை செய்யும் இடமும் விற்கும் இடமும் வேறாக இருக்கலாம்/u);
  assert.match(c.nextUnit, /அதே அலகு.+மாற்றிக் கணக்கிடவில்லை/u);
  assert.match(c.included, /விலையிலேயே சேர்த்ததாக.+இலவசம் என்று அர்த்தமில்லை/u);
  assert.match(c.quoted_zero, /பூஜ்ஜியம் என்று தெளிவாக எழுதியிருக்கிறது/u);
  assert.match(c.quoted_nonzero, /தனிக் கட்டணம் இருப்பதாக/u);
  assert.match(c.feeUnknown, /கட்டணத்தைப் பற்றி எழுதவில்லை.+பூஜ்ஜியம் என்று நினைக்காதீர்கள்/u);
  assert.equal(new Set([c.included, c.quoted_zero, c.quoted_nonzero, c.feeUnknown]).size, 4);
  assert.match(c.noNext, /விடுபட்ட விவரம் எதுவும் தெரியவில்லை.+உண்மையான தகவல் எதுவும் உறுதி செய்யப்படவில்லை/u);
  for (const key of ["cleared", "returned", "unavailable"]) assert.match(c[key], /எதுவும் உறுதி செய்யப்படவில்லை/u, key);
});

test("pinned pure engine keeps written zero distinct from an absent fee and never returns a verified quote", () => {
  const { review } = commonJS(blob(wave10, coreFile), coreFile);
  const scope = {
    revision:0, itemRef:"sample_item_a", specRef:"sample_spec_a", unit:"pack", quantity:3,
    destinationRole:"delivery", destinationId:"sample_delivery", asOf:"2026-01-10",
  };
  const request = { fictional:true, selected:true, fixtureId:"written_sample_a", scope };
  const explicit = review(request);
  assert.equal(explicit.status, "not_verified");
  assert.equal(explicit.completeness, "complete");
  assert.deepEqual(explicit.card.candidate.fees, { tax:"included", transport:"quoted_zero" });
  assert.equal(Object.hasOwn(explicit.card.candidate, "price"), false);
  const omitted = review({ ...request, fixtureId:"written_sample_b" });
  assert.equal(omitted.status, "not_verified");
  assert.equal(omitted.completeness, "incomplete");
  assert.equal(omitted.reason, "fee_unspecified");
  assert.deepEqual(omitted.card.candidate.fees, { tax:"quoted_nonzero", transport:"unknown" });
  for (const [change, reason] of [
    [{asOf:"2026-01-09"}, "not_yet_valid"],
    [{asOf:"2026-02-01"}, "expired"],
    [{asOf:null}, "scope_incomplete"],
    [{destinationRole:"operating"}, "scope_mismatch"],
    [{unit:"kg"}, "scope_mismatch"],
    [{quantity:4}, "scope_mismatch"],
  ]) {
    const outcome = review({ ...request, scope:{ ...scope, ...change } });
    assert.equal(outcome.reason, reason);
    assert.equal(outcome.status, "not_verified");
    if (change.destinationRole) assert.equal(outcome.card.checks.deliveryLocality, "not_checked");
  }
  assert.equal(review({ ...request, scope:{ ...scope, asOf:"2026-01-31" } }).completeness, "complete");
  assert.equal(explicit.recheck({ ...scope, revision:1 }).completeness, "stale");
  assert.equal(explicit.recheck({ ...scope, quantity:4 }).card, null);
  assert.equal(review({ ...request, fictional:false }).reason, "explicit_fictional_selection_required");
  assert.equal(review({ ...request, selected:false }).card, null);
});

test("focus, stale-result removal, and disabled-by-default review match the pinned view without activating the copy", () => {
  assert.match(view, /if \(key === "fixtureId" \|\| prior\.recheck\(scope\(\)\)\.completeness === "stale"\) drop\("changed"\)/u);
  assert.match(view, /submit\.disabled = !values\.fixtureId/u);
  assert.match(view, /drop\("returned"\);\s+controls\.fixtureId\.focus\(\)/u);
  assert.match(view, /message = "cleared";\s+render\(\);\s+controls\.fixtureId\.focus\(\)/u);
  assert.match(view, /if \(focus\) heading\.focus\(\)/u);
  assert.match(view, /data-written-quote-result": "not_verified"/u);

  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessTamilWrittenQuoteDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessTamilWrittenQuoteDraft"]);
  for (const key of ["hostCopy", "viewCopy"]) {
    assert.equal(JSON.stringify(draft[key]), JSON.stringify(ta[key]));
    assert.ok(Object.isFrozen(draft[key]), key);
  }
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft));
  const missing = { status: "unavailable", text: null };
  for (const [scope, key] of [
    ["host", "title"], ["view", "writtenQuoteOpen"], ["view", "quotePrice"], ["view", "evidenceOpen"],
    ["view", "__proto__"], ["host", "constructor"], ["ta", "title"], [null, "title"], ["view", null],
  ]) assert.deepEqual(ta.lookup(scope, key), missing);
  for (const key of ["mount", "released", "enabled", "flags", "nativeReviewProof", "browserReady", "asrReady", "ttsReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.doesNotMatch(html + host + view, /ta-written-quote\.js|OpenBusinessTamilWrittenQuoteDraft|<option\s+value="ta"/u);
});
