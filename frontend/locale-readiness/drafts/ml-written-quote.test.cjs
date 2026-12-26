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
const base = "frontend/open-business-intake/";
const viewFile = base + "evidence-record-view.js";
const coreFile = base + "evidence-record.js";
const hostFile = base + "app.js";
const htmlFile = base + "index.html";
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
const literal = view.match(/const copy = (\{[\s\S]*?\n  \});\r?\n  const selections/u);
assert.ok(literal, "expected the pinned view dictionary including quoted number and date keys");
const original = vm.runInNewContext("(" + literal[1] + ")");
const file = path.join(__dirname, "ml-written-quote.js");
const source = fs.readFileSync(file, "utf8");
const ml = commonJS(source, file);
const { hostCopy, viewCopy } = ml;
const keys = table => Object.keys(table).sort();
const malayalam = /\p{Script=Malayalam}/u;
const bad = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("exact pinned Wave 10 70-key review dictionary and 3-key intake handoff are separate Malayalam copy", () => {
  const earlier = readCopy(blob(wave9, hostFile));
  const later = readCopy(host);
  const added = keys(later).filter(key => !Object.hasOwn(earlier, key));
  assert.equal(ml.locale, "ml");
  assert.equal(ml.localeName, "മലയാളം");
  assert.equal(ml.baselineRevision, wave9);
  assert.equal(ml.sourceRevision, wave10);
  assert.equal(ml.surface, "open-business-written-quote-review");
  assert.equal(ml.scope, "wave10_written_quote_copy_only");
  assert.equal(Object.keys(original).length, 70);
  assert.deepEqual(keys(viewCopy), keys(original));
  assert.deepEqual(added, ["writtenQuoteClose", "writtenQuoteOpen", "writtenQuoteUnavailable"]);
  assert.deepEqual(keys(hostCopy), added);
  assert.equal(Object.keys(earlier).length, 88);
  assert.equal(Object.keys(later).length, 91);
  for (const key of keys(earlier)) assert.deepEqual(later[key], earlier[key], key);
  for (const [surface, copy, pinned] of [["host", hostCopy, later], ["view", viewCopy, original]]) {
    for (const [key, value] of Object.entries(copy)) {
      if (key === "3" || key === "4") {
        assert.equal(value, key, "only these pinned labels are bare numeric choices");
      } else {
        assert.ok(value.trim() && malayalam.test(value), key);
        assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => malayalam.test(char)), key);
        assert.doesNotMatch(value, bad, key);
        assert.ok(!Object.values(pinned[key]).includes(value), "unexpected fallback at " + key);
      }
      assert.deepEqual(ml.lookup(surface, key), { status: "draft_text", text: value });
    }
  }
});

test("intake CTA, checklist return and unavailable announcement match the pinned host bindings", () => {
  const labels = markup => [...new Set([...markup.matchAll(/data-copy="([A-Za-z][A-Za-z0-9_]*)"/gu)].map(m => m[1]))].sort();
  const earlier = labels(blob(wave9, htmlFile));
  const later = labels(html);
  assert.equal(earlier.length, 31);
  assert.equal(later.length, 33);
  assert.deepEqual(later.filter(key => !earlier.includes(key)), ["writtenQuoteClose", "writtenQuoteOpen"]);
  assert.match(html, /id="open-written-quote-review" aria-controls="written-quote-review-panel" aria-expanded="false" data-copy="writtenQuoteOpen"/u);
  assert.match(html, /id="close-written-quote-review" data-copy="writtenQuoteClose"/u);
  assert.match(host, /announce\(T\('writtenQuoteUnavailable'\)\)/u);
  assert.match(host, /OpenBusinessEvidenceRecordView\.mount\(writtenQuoteMount,\{\s+fictional:true,language:meta\.lang,\s+\}\)/u);
  assert.match(hostCopy.writtenQuoteOpen, /എഴുതിയ.+സാങ്കൽപ്പിക വിലവിവരം/u);
  assert.match(hostCopy.writtenQuoteClose, /പട്ടികയിലേക്ക് മടങ്ങൂ/u);
  assert.match(hostCopy.writtenQuoteUnavailable, /പരിശീലനം തുറന്നില്ല.+പട്ടിക ഇപ്പോഴും കാണാം/u);
});

test("sample copy distinguishes direction and purpose, dates, and all four fee disclosures without asserting verification", () => {
  const c = viewCopy;
  assert.match(c.boundary, /സാങ്കൽപ്പിക ഉദാഹരണങ്ങൾ മാത്രം.+യഥാർഥ വിലയോ രേഖയോ സ്ഥിരീകരിച്ചിട്ടില്ല.+പണം നൽകുന്നില്ല/u);
  assert.match(c.sampleTerms, /സാധനം 1, തരവും വലുപ്പവും 1, മൂന്ന് പാക്കുകൾ.+പ്രദേശം 3-ൽ നിന്ന് അയയ്ക്കണം, പ്രദേശം 1-ൽ എത്തിക്കണം.+2026 ജനുവരി 10 മുതൽ 31 വരെ/u);
  assert.deepEqual([c.delivery, c.operating, c.selling],
    ["സാധനങ്ങൾ എത്തേണ്ട പ്രദേശം", "ജോലി ചെയ്യുന്ന പ്രദേശം", "വിൽക്കുന്ന പ്രദേശം"]);
  assert.equal(c.roleLabel, c.delivery);
  assert.match(c.roleWrong, /മറ്റൊരു കാര്യത്തിനുള്ളതാണ്.+നോക്കിയിട്ടില്ല/u);
  assert.match(c.roleUnknown, /ഇനിയും അറിയില്ല.+നോക്കിയിട്ടില്ല/u);
  assert.match(c.nextRole, /എത്തേണ്ട പ്രദേശത്തിന് ബാധകമാണോ.+ജോലി ചെയ്യുന്നതോ വിൽക്കുന്നതോ/u);
  assert.match(c.nextArea, /എത്തേണ്ട അതേ പ്രദേശമാണോ/u);
  assert.equal(new Set([c.item, c.specification, c.unit, c.quantity]).size, 4);
  assert.match(c.nextUnit, /അതേ യൂണിറ്റാണോ.+മറ്റൊന്നിലേക്ക് മാറ്റി കണക്കാക്കിയിട്ടില്ല/u);
  const dates = ["2026-01-09", "2026-01-10", "2026-01-15", "2026-01-31", "2026-02-01"];
  assert.deepEqual(dates.map(date => c[date]),
    ["9 ജനുവരി 2026", "10 ജനുവരി 2026", "15 ജനുവരി 2026", "31 ജനുവരി 2026", "1 ഫെബ്രുവരി 2026"]);
  assert.match(c.dateFits, /കാലാവധിക്കുള്ളിലാണ്/u);
  assert.match(c.dateUnknown, /തീയതി തിരഞ്ഞെടുത്തിട്ടില്ല/u);
  assert.match(c.dateEarly, /ആരംഭ തീയതിക്ക് മുമ്പാണ്/u);
  assert.match(c.dateExpired, /അവസാന തീയതിക്ക് ശേഷമാണ്/u);
  assert.match(c.included, /വിലയിൽ ഉൾപ്പെട്ടിട്ടുണ്ടെന്നാണ്.+സൗജന്യമെന്നല്ല/u);
  assert.match(c.quoted_zero, /0 ആണെന്ന് വ്യക്തമായി എഴുതിയിട്ടുണ്ട്/u);
  assert.match(c.quoted_nonzero, /വേറെ ചെലവുണ്ടെന്ന് എഴുതിയിട്ടുണ്ട്/u);
  assert.match(c.feeUnknown, /ചെലവ് എഴുതിയിട്ടില്ല.+0 ആണെന്ന് കരുതരുത്/u);
  assert.match(c.nextFee, /വിലയിൽ ഉൾപ്പെട്ടിട്ടുണ്ടോ, വേറെയാണോ, അല്ലെങ്കിൽ 0 ആണെന്ന് വ്യക്തമായി/u);
  assert.equal(new Set([c.included, c.quoted_zero, c.quoted_nonzero, c.feeUnknown]).size, 4);
  assert.match(c.noNext, /ഈ ഉദാഹരണത്തിൽ.+യഥാർഥ വിവരങ്ങളൊന്നും സ്ഥിരീകരിച്ചിട്ടില്ല/u);
  for (const key of ["unchecked", "cleared", "returned", "unavailable"])
    assert.match(c[key], /ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല/u, key);
});

test("pinned pure review confirms only sample structure, with closed scope and zero distinct from unstated", () => {
  const { review } = commonJS(blob(wave10, coreFile), coreFile);
  const scope = {
    revision: 0, itemRef: "sample_item_a", specRef: "sample_spec_a", unit: "pack", quantity: 3,
    destinationRole: "delivery", destinationId: "sample_delivery", asOf: "2026-01-10",
  };
  const sample = { fictional: true, selected: true, fixtureId: "written_sample_a", scope };
  const complete = review(sample);
  assert.equal(complete.status, "not_verified");
  assert.equal(complete.reason, "structure_only");
  assert.equal(complete.completeness, "complete");
  assert.equal(complete.card.candidate.originId, "sample_dispatch");
  assert.equal(complete.card.candidate.destinationId, "sample_delivery");
  assert.deepEqual(complete.card.candidate.fees, { tax: "included", transport: "quoted_zero" });
  for (const key of ["price", "amount", "total", "payment"]) assert.equal(Object.hasOwn(complete.card.candidate, key), false);
  const unknown = review({ ...sample, fixtureId: "written_sample_b" });
  assert.equal(unknown.status, "not_verified");
  assert.equal(unknown.reason, "fee_unspecified");
  assert.equal(unknown.completeness, "incomplete");
  assert.deepEqual(unknown.card.candidate.fees, { tax: "quoted_nonzero", transport: "unknown" });
  for (const [change, reason] of [
    [{ asOf: "2026-01-09" }, "not_yet_valid"], [{ asOf: "2026-02-01" }, "expired"],
    [{ asOf: null }, "scope_incomplete"], [{ destinationRole: null }, "scope_incomplete"],
    [{ destinationRole: "operating" }, "scope_mismatch"], [{ destinationRole: "selling" }, "scope_mismatch"],
    [{ destinationId: "sample_dispatch" }, "scope_mismatch"], [{ unit: "kg" }, "scope_mismatch"],
    [{ specRef: "sample_spec_b" }, "scope_mismatch"], [{ quantity: 4 }, "scope_mismatch"],
  ]) {
    const result = review({ ...sample, scope: { ...scope, ...change } });
    assert.equal(result.status, "not_verified");
    assert.equal(result.reason, reason);
    if (Object.hasOwn(change, "destinationRole")) assert.equal(result.card.checks.deliveryLocality, "not_checked");
  }
  assert.equal(review({ ...sample, scope: { ...scope, asOf: "2026-01-31" } }).completeness, "complete");
  assert.equal(complete.recheck({ ...scope, revision: 1 }).completeness, "stale");
  assert.equal(complete.recheck({ ...scope, quantity: 4 }).card, null);
  assert.equal(review({ ...sample, selected: false }).card, null);
  assert.equal(review({ ...sample, fictional: false }).reason, "explicit_fictional_selection_required");
});

test("pinned interaction wiring makes edits and keyboard result return clear without activating Malayalam", () => {
  assert.match(view, /if \(key === "fixtureId" \|\| prior\.recheck\(scope\(\)\)\.completeness === "stale"\) drop\("changed"\)/u);
  assert.match(view, /submit\.disabled = !values\.fixtureId/u);
  assert.match(view, /drop\("returned"\);\s+controls\.fixtureId\.focus\(\)/u);
  assert.match(view, /message = "cleared";\s+render\(\);\s+controls\.fixtureId\.focus\(\)/u);
  assert.match(view, /if \(focus\) heading\.focus\(\)/u);
  assert.match(view, /"data-written-quote-result": "not_verified"/u);
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.doesNotMatch(html + host + view, /ml-written-quote\.js|OpenBusinessMalayalamWrittenQuoteDraft|<option\s+value="ml"/u);
});

test("only one inert draft global is installed; no unsupported lookup falls back and no flag is exported", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMalayalamWrittenQuoteDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMalayalamWrittenQuoteDraft"]);
  for (const key of ["hostCopy", "viewCopy"]) {
    assert.equal(JSON.stringify(draft[key]), JSON.stringify(ml[key]));
    assert.ok(Object.isFrozen(draft[key]), key);
  }
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft));
  const missing = { status: "unavailable", text: null };
  for (const [scope, key] of [
    ["host", "title"], ["view", "writtenQuoteOpen"], ["view", "quotePrice"], ["view", "evidenceOpen"],
    ["view", "__proto__"], ["host", "constructor"], ["ml", "title"], ["en", "title"], [null, "title"], ["view", null],
  ]) assert.deepEqual(ml.lookup(scope, key), missing);
  for (const key of ["mount", "released", "enabled", "flags", "nativeReviewProof", "browserReady", "asrReady", "ttsReady"])
    assert.equal(Object.hasOwn(draft, key), false, key);
});
