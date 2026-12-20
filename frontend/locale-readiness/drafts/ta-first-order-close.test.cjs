"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const wave10 = "07a11d5846fc84f0ce618aecaad0daff34c0e202";
const wave11 = "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4";
const scope = "frontend/open-business-intake/";
const hostFile = scope + "app.js";
const htmlFile = scope + "index.html";
const viewFile = scope + "first-order-close-view.js";
const coreFile = scope + "first-order-close.js";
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
  assert.ok([wave10, wave11].includes(revision));
  assert.ok((revision === wave10 ? [hostFile, htmlFile] : [hostFile, htmlFile, viewFile, coreFile]).includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function commonJS(script, filename) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename })(cjs);
  return cjs.exports;
}

const view = blob(wave11, viewFile);
const host = blob(wave11, hostFile);
const html = blob(wave11, htmlFile);
const old = readCopy(blob(wave10, hostFile));
const latest = readCopy(host);
const original = readCopy(view);
const file = path.join(__dirname, "ta-first-order-close.js");
const source = fs.readFileSync(file, "utf8");
const ta = commonJS(source, file);
const tamil = /\p{Script=Tamil}/u;
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const keys = obj => Object.keys(obj).sort();

test("exactly 47 Wave 11 view keys and the three new host strings are separate Tamil draft tables", () => {
  assert.equal(ta.locale, "ta");
  assert.equal(ta.localeName, "தமிழ்");
  assert.equal(ta.baselineRevision, wave10);
  assert.equal(ta.sourceRevision, wave11);
  assert.equal(ta.scope, "wave11_first_order_close_copy_only");
  assert.equal(ta.surface, "open-business-first-order-close");
  assert.equal(ta.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(original).length, 47);
  assert.deepEqual(keys(ta.viewCopy), keys(original));
  const added = keys(latest).filter(key => !Object.hasOwn(old, key));
  assert.deepEqual(added, ["firstOrderClose", "firstOrderOpen", "firstOrderUnavailable"]);
  assert.deepEqual(keys(ta.hostCopy), added);
  assert.equal(Object.keys(old).length, 91);
  assert.equal(Object.keys(latest).length, 94);
  for (const key of keys(old)) assert.deepEqual(latest[key], old[key], key);
  const fixedNumericLabels = {
    split_valid: "₹40 + ₹30 + ₹30", count_zero: "₹0", count_short: "₹35", count_matches: "₹40",
  };
  for (const [table, draft, expected] of [["host", ta.hostCopy, latest], ["view", ta.viewCopy, original]]) {
    for (const [key, value] of Object.entries(draft)) {
      assert.equal(typeof value, "string", key);
      if (Object.hasOwn(fixedNumericLabels, key)) assert.equal(value, fixedNumericLabels[key], key);
      else {
        assert.ok(value.trim() && tamil.test(value), key);
        assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => tamil.test(char)), key);
        assert.doesNotMatch(value, junk, key);
        assert.ok(!Object.values(expected[key]).includes(value), "Unexpected copy fallback at " + key);
      }
      assert.deepEqual(ta.lookup(table, key), { status: "draft_text", text: value });
    }
  }
});

test("the two new host bindings belong to the finish accessory and mounting accepts only the fictional sample", () => {
  const labels = markup => [...new Set([...markup.matchAll(/data-copy="([A-Za-z][A-Za-z0-9_]*)"/gu)].map(m => m[1]))].sort();
  const before = labels(blob(wave10, htmlFile));
  const after = labels(html);
  assert.equal(before.length, 33);
  assert.equal(after.length, 35);
  assert.deepEqual(after.filter(key => !before.includes(key)), ["firstOrderClose", "firstOrderOpen"]);
  assert.match(html, /<template id="first-order-finish-template">/u);
  assert.match(html, /id="open-first-order-close" aria-controls="first-order-close-panel" aria-expanded="false" data-copy="firstOrderOpen"/u);
  assert.match(html, /id="close-first-order-close" data-copy="firstOrderClose"/u);
  assert.match(host, /finishAccessory:firstOrderOffer/u);
  assert.match(host, /announce\(T\('firstOrderUnavailable'\)\)/u);
  assert.match(host, /OpenBusinessFirstOrderCloseView\.mount\(firstOrderMount,\{\s+fictional:true,language:meta\.lang,\s+\}\)/u);
  assert.match(ta.hostCopy.firstOrderOpen, /கற்பனை ஆர்டரை முடித்துப் பார்க்கும் பயிற்சி/u);
  assert.match(ta.hostCopy.firstOrderClose, /வேலையை முடிக்கும் படிக்குத் திரும்புங்கள்/u);
  assert.match(ta.hostCopy.firstOrderUnavailable, /இந்தப் பயிற்சி திறக்கவில்லை.+படியை இன்னும் பார்க்கலாம்/u);
});

test("Tamil captions distinguish handover, cancellation, counted cash, digital receipt and unpaid money", () => {
  const c = ta.viewCopy;
  assert.match(c.boundary, /கற்பனைப் பயிற்சி மட்டுமே.+ஆர்டர் கொடுக்கப்படவில்லை.+பணம் செலுத்தப்படவில்லை.+கணக்கிலும் எதுவும் பதிவாகவில்லை/u);
  assert.match(c.terms, /10 பொருட்களுக்கும் சேர்த்துத்தான் ₹100.+ஒரு பொருளுக்கு ₹100 இல்லை.+பணப்பெட்டி காலியாக இருந்தது/u);
  assert.match(c.sample_order, /10 பொருட்கள்.+ஆர்டர் முழுவதற்கும் ₹100/u);
  assert.match(c.pending_note, /இன்னும் கொடுக்கப்படவில்லை.+விற்பனையோ வந்த பணமோ காட்டப்படவில்லை/u);
  assert.match(c.cancelled_note, /கொடுப்பதற்கு முன் ஆர்டர் ரத்து செய்யப்பட்டது.+விற்பனையோ வந்த பணமோ காட்டப்படவில்லை/u);
  assert.match(c.tender_note, /மாதிரியில் பொருட்கள் கொடுக்கப்பட்டன.+ஆர்டரின் மொத்தம் வரவில்லை/u);
  assert.match(c.splitTerms, /ரொக்கம் ₹40, டிஜிட்டல் முறையில் வந்தது ₹30, இன்னும் வர வேண்டியது ₹30/u);
  assert.equal(new Set([c.pending, c.cancelled, c.fulfilled]).size, 3);
  assert.equal(new Set([c.count_blank, c.count_zero, c.unknown]).size, 3);
  assert.match(c.count_blank, /எண்ணவில்லை/u);
  assert.match(c.counted, /பணப்பெட்டியில் எண்ணிய ரொக்கம்/u);
  assert.match(c.expected, /பணப்பெட்டியில் இருக்க வேண்டிய ரொக்கம்/u);
  assert.match(c.nextCount, /பணப்பெட்டியில் இருக்கும் ரொக்கத்தை மட்டும் எண்ணுங்கள்.+டிஜிட்டல் முறையில் வந்த பணத்தையோ இன்னும் வராத தொகையையோ.+சேர்க்காதீர்கள்/u);
  assert.match(c.nextRecount, /ரொக்கத்தை மீண்டும் எண்ணுங்கள்.+புதிதாக ஒரு விற்பனையைச் சேர்க்காதீர்கள்/u);
  assert.match(c.nextCancelled, /ரத்து செய்யப்பட்ட ஆர்டரை விற்பனையாகக் கணக்கிடாதீர்கள்/u);
  for (const key of ["noNext", "unavailable", "cleared"]) assert.match(c[key], /எதுவும் பதிவாகவில்லை/u, key);
  assert.match(view, /const total=card\.tender\.cashPaise\+card\.tender\.digitalPaise/u);
  assert.match(view, /"data-amount-state":value===null\?"unknown":"fictional"/u);
});

test("pinned pure fixture engine never equates a match, explicit zero, cancellation or missing count with a payment record", () => {
  const { review } = commonJS(blob(wave11, coreFile), coreFile);
  const run = fixtureId => review({ fictional:true, selected:true, fixtureId });
  for (const [id, state, reason] of [
    ["pending_unpaid", "pending", "order_still_pending"],
    ["cancelled_unpaid", "cancelled", "order_cancelled"],
    ["split_terms_mismatch", "fulfilled", "tender_does_not_match_order"],
  ]) {
    const result = run(id);
    assert.equal(result.fulfillment, state);
    assert.equal(result.reason, reason);
    assert.equal(result.status, "unknown");
    assert.equal(result.tender, null);
    assert.equal(result.differencePaise, null);
    assert.equal(result.evidenceState, "not_verified");
  }
  const unknown = run("split_count_unknown");
  assert.equal(unknown.countedCashPaise, null);
  assert.equal(unknown.differencePaise, null);
  assert.equal(unknown.status, "unknown");
  assert.equal(unknown.nextCheck, "count_physical_cash");

  const zero = run("split_count_zero");
  assert.equal(zero.countedCashPaise, 0);
  assert.equal(zero.differencePaise, -4000);
  assert.equal(zero.nextCheck, "recount_physical_cash");
  assert.equal(zero.status, "discrepancy");

  const short = run("split_count_short");
  assert.equal(short.countedCashPaise, 3500);
  assert.equal(short.differencePaise, -500);
  assert.equal(short.status, "discrepancy");

  const matched = run("split_count_matches");
  assert.deepEqual(matched.sampleTerms, { quantity:10, orderTotalPaise:10000 });
  assert.deepEqual(matched.tender, { cashPaise:4000, digitalPaise:3000, unpaidPaise:3000 });
  assert.equal(matched.tender.cashPaise + matched.tender.digitalPaise, 7000);
  assert.equal(matched.openingCashPaise, 0);
  assert.equal(matched.expectedCashPaise, 4000);
  assert.equal(matched.countedCashPaise, 4000);
  assert.equal(matched.differencePaise, 0);
  assert.equal(matched.status, "match");
  for (const result of [unknown, zero, short, matched]) {
    assert.equal(result.evidenceState, "not_verified");
    assert.equal(result.fictional, true);
    assert.ok(!Object.keys(result).some(key => /receipt|ledger|record|paymentId/u.test(key)));
  }
  assert.equal(review({ fictional:false, selected:true, fixtureId:"split_count_matches" }).reason, "explicit_fictional_selection_required");
  assert.equal(review({ fictional:true, selected:true, fixtureId:"split_count_matches", actualPayment:0 }).reason, "unsupported_input");
});

test("focus, cleared and changed paths stay pinned while the review-only Tamil export remains inert", () => {
  assert.match(view, /if\(card\) drop\("changed"\)/u);
  assert.match(view, /rows\.split\.hidden=values\.handover!=="fulfilled"/u);
  assert.match(view, /rows\.count\.hidden=values\.handover!=="fulfilled" \|\| values\.split!=="split_valid"/u);
  assert.match(view, /if\(focus\)controls\.sample\.focus\(\)/u);
  assert.match(view, /node\.querySelector\('\[data-first-order-focus="scenario"\]'\)\?\.focus\(\)/u);
  assert.match(view, /role:"status","data-first-order-notice"/u);
  assert.match(view, /"data-first-order-result":"not_verified"/u);
  assert.match(view, /whenHidden\(\)\{if\(doc\.hidden\)reset\(false,""\);\}/u);
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessTamilFirstOrderCloseDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessTamilFirstOrderCloseDraft"]);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.hostCopy) && Object.isFrozen(draft.viewCopy));
  for (const table of ["hostCopy", "viewCopy"]) assert.equal(JSON.stringify(draft[table]), JSON.stringify(ta[table]), table);
  const missing = { status: "unavailable", text: null };
  for (const [table, key] of [
    ["host","title"], ["view","firstOrderOpen"], ["view","writtenQuoteOpen"], ["view","orderRecord"],
    ["view","__proto__"], ["host","constructor"], [null,"title"], ["ta","boundary"], ["view",null],
  ]) assert.deepEqual(ta.lookup(table, key), missing);
  for (const key of ["mount", "enabled", "released", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  assert.match(view, /const languages = \["te","hi","en"\]/u);
  assert.doesNotMatch(host + html + view, /OpenBusinessTamilFirstOrderCloseDraft|ta-first-order-close\.js|<option\s+value="ta"/u);
});
