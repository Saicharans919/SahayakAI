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
const file = path.join(__dirname, "ml-first-order-close.js");
const source = fs.readFileSync(file, "utf8");
const ml = commonJS(source, file);
const malayalam = /\p{Script=Malayalam}/u;
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const keys = obj => Object.keys(obj).sort();

test("exactly 47 Wave 11 view keys and the three new host strings are separate Malayalam draft tables", () => {
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.baselineRevision, wave10);
  assert.equal(ml.sourceRevision, wave11);
  assert.equal(ml.scope, "wave11_first_order_close_copy_only");
  assert.equal(ml.surface, "open-business-first-order-close");
  assert.equal(ml.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(original).length, 47);
  assert.deepEqual(keys(ml.viewCopy), keys(original));
  const added = keys(latest).filter(key => !Object.hasOwn(old, key));
  assert.deepEqual(added, ["firstOrderClose", "firstOrderOpen", "firstOrderUnavailable"]);
  assert.deepEqual(keys(ml.hostCopy), added);
  assert.equal(Object.keys(old).length, 91);
  assert.equal(Object.keys(latest).length, 94);
  for (const key of keys(old)) assert.deepEqual(latest[key], old[key], key);
  const fixedNumericLabels = {
    split_valid: "₹40 + ₹30 + ₹30", count_zero: "₹0", count_short: "₹35", count_matches: "₹40",
  };
  for (const [table, draft, expected] of [["host", ml.hostCopy, latest], ["view", ml.viewCopy, original]]) {
    for (const [key, value] of Object.entries(draft)) {
      assert.equal(typeof value, "string", key);
      if (Object.hasOwn(fixedNumericLabels, key)) assert.equal(value, fixedNumericLabels[key], key);
      else {
        assert.ok(value.trim() && malayalam.test(value), key);
        assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => malayalam.test(char)), key);
        assert.doesNotMatch(value, junk, key);
        assert.ok(!Object.values(expected[key]).includes(value), "Unexpected copy fallback at " + key);
      }
      assert.deepEqual(ml.lookup(table, key), { status: "draft_text", text: value });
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
  assert.match(ml.hostCopy.firstOrderOpen, /സാങ്കൽപ്പിക ഓർഡറിന്റെ അവസാന കണക്ക്/u);
  assert.match(ml.hostCopy.firstOrderClose, /ജോലി തീർക്കുന്ന ഘട്ടത്തിലേക്ക് മടങ്ങൂ/u);
  assert.match(ml.hostCopy.firstOrderUnavailable, /പരിശീലനം തുറന്നില്ല.+ഘട്ടം ഇപ്പോഴും കാണാം/u);
});

test("Malayalam captions separate handover, count, receipts, digital money and the unpaid balance", () => {
  const c = ml.viewCopy;
  assert.match(c.boundary, /സാങ്കൽപ്പിക പരിശീലനം മാത്രം.+ഓർഡർ നൽകിയിട്ടില്ല.+പണം കൊടുത്തിട്ടില്ല.+ഒന്നും രേഖപ്പെടുത്തിയിട്ടില്ല/u);
  assert.match(c.terms, /10 സാധനങ്ങൾക്കും കൂടി ₹100.+ഒന്നിന് ₹100 അല്ല.+പണപ്പെട്ടി കാലിയായിരുന്നു/u);
  assert.match(c.sample_order, /10 സാധനങ്ങൾ.+ഓർഡറിന് ആകെ ₹100/u);
  assert.match(c.pending_note, /ഇനിയും കൈമാറിയിട്ടില്ല.+വിൽപ്പനയോ പണം കിട്ടിയതിന്റെ രസീതോ കാണിക്കുന്നില്ല/u);
  assert.match(c.cancelled_note, /കൈമാറും മുമ്പേ ഓർഡർ റദ്ദാക്കി.+വിൽപ്പനയോ പണം കിട്ടിയതിന്റെ രസീതോ കാണിക്കുന്നില്ല/u);
  assert.match(c.tender_note, /സാധനങ്ങൾ കൈമാറി.+തുകകൾ കൂട്ടിയാൽ ഓർഡറിന്റെ മൊത്തം തുകയാകുന്നില്ല/u);
  assert.match(c.splitTerms, /നോട്ടായോ നാണയമായോ കിട്ടിയത് ₹40.+ഡിജിറ്റലായി കിട്ടിയത് ₹30.+ഇനിയും കിട്ടാനുള്ളത് ₹30/u);
  assert.equal(c.count_blank, "ഇനിയും എണ്ണിയിട്ടില്ല");
  assert.equal(c.unknown, "ഇനിയും അറിയില്ല");
  assert.deepEqual([c.count_zero, c.count_short, c.count_matches], ["₹0", "₹35", "₹40"]);
  assert.notEqual(c.expected, c.counted);
  assert.match(c.nextCount, /നോട്ടും നാണയവും മാത്രം എണ്ണൂ.+ഡിജിറ്റലായി കിട്ടിയതോ ഇനിയും കിട്ടാനുള്ളതോ ചേർക്കരുത്/u);
  assert.match(c.nextRecount, /പണം വീണ്ടും എണ്ണൂ.+ഇല്ലാത്ത വിൽപ്പന ചേർക്കരുത്/u);
  for (const key of ["noNext", "unavailable", "cleared"]) assert.match(c[key], /ഒന്നും രേഖപ്പെടുത്തിയിട്ടില്ല/u, key);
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

test("focus, cleared and changed paths stay pinned while the review-only Malayalam export remains inert", () => {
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
  const draft = sandbox.OpenBusinessMalayalamFirstOrderCloseDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMalayalamFirstOrderCloseDraft"]);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.hostCopy) && Object.isFrozen(draft.viewCopy));
  for (const table of ["hostCopy", "viewCopy"]) assert.equal(JSON.stringify(draft[table]), JSON.stringify(ml[table]), table);
  const missing = { status: "unavailable", text: null };
  for (const [table, key] of [
    ["host","title"], ["view","firstOrderOpen"], ["view","writtenQuoteOpen"], ["view","orderRecord"],
    ["view","__proto__"], ["host","constructor"], [null,"title"], ["ml","boundary"], ["ta","boundary"], ["en","boundary"], ["view",null],
  ]) assert.deepEqual(ml.lookup(table, key), missing);
  for (const key of ["mount", "enabled", "released", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  assert.match(view, /const languages = \["te","hi","en"\]/u);
  assert.doesNotMatch(host + html + view, /OpenBusinessMalayalamFirstOrderCloseDraft|ml-first-order-close\.js|<option\s+value="ml"/u);
});
