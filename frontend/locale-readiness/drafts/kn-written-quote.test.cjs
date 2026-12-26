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
const file = path.join(__dirname, "kn-written-quote.js");
const source = fs.readFileSync(file, "utf8");
const kn = commonJS(source, file);
const literal = view.match(/const copy = (\{[\s\S]*?\n  \});\r?\n  const selections/u);
assert.ok(literal, "expected the pinned static copy object with quoted date keys");
const original = vm.runInNewContext("(" + literal[1] + ")");
const kannada = /\p{Script=Kannada}/u;
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const keys = table => Object.keys(table).sort();

function verifyString(value, key, originalValues) {
  assert.equal(typeof value, "string", key);
  if (key === "3" || key === "4") {
    assert.equal(value, key, "only fixed numeric select labels may be numeric without Kannada text");
    return;
  }
  assert.ok(value.trim() && kannada.test(value), key);
  assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => kannada.test(char)), key);
  assert.doesNotMatch(value, junk, key);
  assert.ok(!originalValues.includes(value), "Unexpected fallback at " + key);
}

test("exactly 70 Wave 10 view strings and the 3 added host strings are separate Kannada tables", () => {
  assert.equal(kn.locale, "kn");
  assert.equal(kn.localeName, "ಕನ್ನಡ");
  assert.equal(kn.baselineRevision, wave9);
  assert.equal(kn.sourceRevision, wave10);
  assert.equal(kn.scope, "wave10_written_quote_copy_only");
  assert.equal(kn.surface, "open-business-written-quote-review");
  assert.equal(Object.keys(original).length, 70);
  assert.deepEqual(keys(kn.viewCopy), keys(original));
  const added = keys(nextHost).filter(key => !Object.hasOwn(oldHost, key));
  assert.deepEqual(added, ["writtenQuoteClose", "writtenQuoteOpen", "writtenQuoteUnavailable"]);
  assert.deepEqual(keys(kn.hostCopy), added);
  assert.equal(Object.keys(oldHost).length, 88);
  assert.equal(Object.keys(nextHost).length, 91);
  for (const key of keys(oldHost)) assert.deepEqual(nextHost[key], oldHost[key], key);
  for (const key of added) assert.equal(Object.hasOwn(kn.viewCopy, key), false, key);
  for (const [scope, copy, expected] of [["host", kn.hostCopy, nextHost], ["view", kn.viewCopy, original]]) {
    for (const [key, value] of Object.entries(copy)) {
      verifyString(value, key, Object.values(expected[key]));
      assert.deepEqual(kn.lookup(scope, key), { status: "draft_text", text: value });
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
  assert.match(kn.hostCopy.writtenQuoteOpen, /ಬರೆದಿರುವ ಕಲ್ಪಿತ ಬೆಲೆ ವಿವರ/u);
  assert.match(kn.hostCopy.writtenQuoteClose, /ಪರಿಶೀಲಿಸಬೇಕು.*ಪಟ್ಟಿಗೆ ಹಿಂದಿರುಗಿ/u);
  assert.match(kn.hostCopy.writtenQuoteUnavailable, /ಅಭ್ಯಾಸ ಈಗ ತೆರೆಯಲಿಲ್ಲ.+ಪಟ್ಟಿಯನ್ನು ಇನ್ನೂ ನೋಡಬಹುದು/u);
  assert.match(host, /OpenBusinessEvidenceRecordView\.mount\(writtenQuoteMount,\{\s+fictional:true,language:meta\.lang,\s+\}\)/u);
});

test("fixture item, unit, area, date and amount-state wording match the written sample and never promise a payment", () => {
  const c = kn.viewCopy;
  assert.match(c.boundary, /ಕಲ್ಪಿತ ಉದಾಹರಣೆಗಳು ಮಾತ್ರ.+ಬೆಲೆ ಅಥವಾ ದಾಖಲೆ ಯಾವುದನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ.+ಹಣ ಪಾವತಿಯಾಗುವುದಿಲ್ಲ/u);
  assert.match(c.sampleTerms, /ಉದಾಹರಣೆಯ ವಸ್ತು 1, ವಿಧ ಮತ್ತು ಗಾತ್ರ 1, ಮೂರು ಪ್ಯಾಕ್‌ಗಳು.+ಪ್ರದೇಶ 3ರಿಂದ ಕಳುಹಿಸಿ, ಪ್ರದೇಶ 1ಕ್ಕೆ ತಲುಪಿಸಬೇಕು.+10ರಿಂದ 31 ಜನವರಿ 2026ರವರೆಗೆ/u);
  assert.deepEqual([c["2026-01-09"], c["2026-01-10"], c["2026-01-15"], c["2026-01-31"], c["2026-02-01"]],
    ["9 ಜನವರಿ 2026", "10 ಜನವರಿ 2026", "15 ಜನವರಿ 2026", "31 ಜನವರಿ 2026", "1 ಫೆಬ್ರವರಿ 2026"]);
  assert.notEqual(c.specification, c.unit);
  assert.notEqual(c.unit, c.quantity);
  assert.match(c.dateFits, /ಬರೆದಿರುವ ಅವಧಿಯೊಳಗೇ ಇದೆ/u);
  assert.match(c.dateUnknown, /ಇನ್ನೂ ದಿನಾಂಕ ಆರಿಸಿಲ್ಲ/u);
  assert.match(c.dateEarly, /ಆರಂಭದ ದಿನಾಂಕಕ್ಕಿಂತ ಮೊದಲು/u);
  assert.match(c.dateExpired, /ಕೊನೆಯ ದಿನಾಂಕದ ನಂತರ/u);
  assert.match(c.delivery, /ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಪ್ರದೇಶ/u);
  assert.match(c.operating, /ವ್ಯಾಪಾರದ ಕೆಲಸ ಮಾಡುವ ಪ್ರದೇಶ/u);
  assert.match(c.selling, /ಮಾರುವ ಪ್ರದೇಶ/u);
  assert.equal(new Set([c.delivery, c.operating, c.selling]).size, 3);
  assert.match(c.roleWrong, /ಬೇರೆ ರೀತಿಯ ಪ್ರದೇಶವನ್ನು ಆರಿಸಿದ್ದೀರಿ.+ಹೊಂದುತ್ತದೆಯಾ ಅಂತ ನೋಡಿಲ್ಲ/u);
  assert.match(c.roleUnknown, /ಪ್ರದೇಶವೇ ಅಂತ ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ.+ಹೊಂದುತ್ತದೆಯಾ ಅಂತ ನೋಡಿಲ್ಲ/u);
  assert.match(c.nextRole, /ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಪ್ರದೇಶಕ್ಕೇ ಅನ್ವಯಿಸುತ್ತದೆಯಾ.+ಕೆಲಸ ಮಾಡುವ ಮತ್ತು ಮಾರುವ ಪ್ರದೇಶಗಳು ಬೇರೆ ಇರಬಹುದು/u);
  assert.match(c.nextArea, /ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಅದೇ ಪ್ರದೇಶ/u);
  assert.match(c.nextUnit, /ಅದೇ ಘಟಕ.+ಬೇರೆ ಘಟಕಕ್ಕೆ ಬದಲಿಸಿ ಲೆಕ್ಕ ಹಾಕಿಲ್ಲ/u);
  assert.match(c.included, /ಬೆಲೆಯಲ್ಲಿ ಸೇರಿದೆ.+ಉಚಿತ ಅಂತಲ್ಲ/u);
  assert.match(c.quoted_zero, /ವೆಚ್ಚ 0 ಅಂತ ಸ್ಪಷ್ಟವಾಗಿ ಬರೆದಿದ್ದಾರೆ/u);
  assert.match(c.quoted_nonzero, /ಪ್ರತ್ಯೇಕವಾಗಿ ವೆಚ್ಚವಿದೆ/u);
  assert.match(c.feeUnknown, /ವೆಚ್ಚದ ಬಗ್ಗೆ ಏನೂ ಬರೆದಿಲ್ಲ.+ವೆಚ್ಚ 0 ಅಂತ ಭಾವಿಸಬೇಡಿ/u);
  assert.match(c.nextFee, /ಬೆಲೆಯಲ್ಲಿ ಸೇರಿದೆಯಾ.+ಪ್ರತ್ಯೇಕವಾಗಿದೆಯಾ.+0 ಅಂತ ಸ್ಪಷ್ಟವಾಗಿ ಬರೆದಿದ್ದಾರಾ/u);
  assert.equal(new Set([c.included, c.quoted_zero, c.quoted_nonzero, c.feeUnknown]).size, 4);
  assert.match(c.noNext, /ಯಾವ ವಿವರವೂ ಬಿಟ್ಟಂತೆ ಕಾಣುತ್ತಿಲ್ಲ.+ನಿಜವಾದ ಯಾವುದೇ ಮಾಹಿತಿಯನ್ನು ಖಚಿತಪಡಿಸಿಲ್ಲ/u);
  for (const key of ["cleared", "returned", "unavailable"]) assert.match(c[key], /ಏನನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ/u, key);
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
    [{destinationRole:"selling"}, "scope_mismatch"],
    [{destinationRole:null}, "scope_incomplete"],
    [{destinationId:"sample_dispatch"}, "scope_mismatch"],
    [{unit:"kg"}, "scope_mismatch"],
    [{quantity:4}, "scope_mismatch"],
  ]) {
    const outcome = review({ ...request, scope:{ ...scope, ...change } });
    assert.equal(outcome.reason, reason);
    assert.equal(outcome.status, "not_verified");
    if (Object.hasOwn(change, "destinationRole")) assert.equal(outcome.card.checks.deliveryLocality, "not_checked");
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
  const draft = sandbox.OpenBusinessKannadaWrittenQuoteDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessKannadaWrittenQuoteDraft"]);
  for (const key of ["hostCopy", "viewCopy"]) {
    assert.equal(JSON.stringify(draft[key]), JSON.stringify(kn[key]));
    assert.ok(Object.isFrozen(draft[key]), key);
  }
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft));
  const missing = { status: "unavailable", text: null };
  for (const [scope, key] of [
    ["host", "title"], ["view", "writtenQuoteOpen"], ["view", "quotePrice"], ["view", "evidenceOpen"],
    ["view", "__proto__"], ["host", "constructor"], ["kn", "title"], ["ta", "title"], ["en", "title"], [null, "title"], ["view", null],
  ]) assert.deepEqual(kn.lookup(scope, key), missing);
  for (const key of ["mount", "released", "enabled", "flags", "nativeReviewProof", "browserReady", "asrReady", "ttsReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.doesNotMatch(html + host + view, /kn-written-quote\.js|OpenBusinessKannadaWrittenQuoteDraft|<option\s+value="kn"/u);
});
