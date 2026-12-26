"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const baseline = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const wave9 = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const filename = path.join(__dirname, "ml-evidence.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const draft = cjs.exports;

if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(objects, "info", "alternates"))) {
  throw new Error("Expected the local project Git store without alternates");
}
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
Object.assign(env, {
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "wave9-copy-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
});
const blob = (revision, file) => execFileSync("git", [
  "--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":frontend/open-business-intake/" + file,
], { cwd: repo, env, encoding: "utf8", maxBuffer: 200_000 });

const oldHost = readCopy(blob(baseline, "app.js"));
const pinnedApp = blob(wave9, "app.js");
const newHost = readCopy(pinnedApp);
const oldMarkup = blob(baseline, "index.html");
const pinnedMarkup = blob(wave9, "index.html");
const pinnedView = blob(wave9, "evidence-view.js");
const viewDeclaration = /^([ \t]*)const copy=F\(\{/gm;
assert.equal([...pinnedView.matchAll(viewDeclaration)].length, 1);
// Static string scanner only; never evaluate the pinned app or view.
const pinnedViewCopy = readCopy(pinnedView.replace(viewDeclaration, "$1const copy = Object.freeze({"));

const keys = (o) => Object.keys(o).sort();
const markupKeys = (html) => [...new Set([...html.matchAll(/\bdata-copy="(\w+)"/g)].map((m) => m[1]))].sort();
const malayalam = /\p{Script=Malayalam}/u;
const junk = /(?:\uFFFD|\?{2,}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const missing = { status: "unavailable", text: null };

test("Wave 9 host contains exactly four additional evidence keys, separate from earlier intake copy", () => {
  assert.equal(draft.locale, "ml");
  assert.equal(draft.scope, "wave9_evidence_copy_only");
  assert.equal(draft.sourceRevision, wave9);
  assert.equal(draft.baselineRevision, baseline);
  assert.equal(Object.keys(oldHost).length, 84);
  assert.equal(Object.keys(newHost).length, 88);
  const additions = keys(newHost).filter((key) => !Object.hasOwn(oldHost, key));
  assert.deepEqual(additions, ["evidenceCleared", "evidenceHint", "evidenceOpen", "evidenceUnavailable"]);
  assert.deepEqual(keys(draft.hostCopy), additions);
  for (const key of keys(oldHost)) assert.deepEqual(newHost[key], oldHost[key], key);
  assert.deepEqual(keys(draft.hostCopy).filter((key) => Object.hasOwn(draft.viewCopy, key)), []);
});

test("both new HTML labels and both live announcements resolve within the host dictionary", () => {
  const older = markupKeys(oldMarkup);
  const newer = markupKeys(pinnedMarkup);
  assert.equal(older.length, 29);
  assert.equal(newer.length, 31);
  assert.deepEqual(newer.filter((key) => !older.includes(key)), ["evidenceHint", "evidenceOpen"]);
  for (const key of ["evidenceHint", "evidenceOpen"]) {
    assert.equal(draft.lookup("host", key).status, "draft_text");
  }
  for (const key of ["evidenceCleared", "evidenceUnavailable"]) {
    assert.ok(pinnedApp.includes("announce(T('" + key + "'))"), key);
    assert.equal(draft.lookup("host", key).status, "draft_text");
  }
  assert.match(draft.hostCopy.evidenceHint, /ഒരു കാര്യം തിരഞ്ഞെടുക്കൂ.+ഏത് രേഖ നോക്കണമെന്നും.+ഒന്നും സ്ഥിരീകരിക്കുന്നില്ല/u);
  assert.match(draft.hostCopy.evidenceUnavailable, /തുറന്നില്ല.+മുകളിലെ മറുപടി ഇപ്പോഴും കാണാം/u);
  assert.match(draft.hostCopy.evidenceCleared, /ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല/u);
});

test("all 43 standalone view keys and all four host keys contain Malayalam, not runtime fallback copy", () => {
  assert.equal(Object.keys(pinnedViewCopy).length, 43);
  assert.deepEqual(keys(draft.viewCopy), keys(pinnedViewCopy));
  for (const [table, candidate, reference] of [
    ["host", draft.hostCopy, newHost], ["view", draft.viewCopy, pinnedViewCopy],
  ]) {
    for (const [key, text] of Object.entries(candidate)) {
      assert.ok(text.trim() && malayalam.test(text), table + ":" + key);
      assert.doesNotMatch(text, /[A-Za-z]/u, key);
      assert.doesNotMatch(text, junk, key);
      assert.ok(!Object.values(reference[key]).includes(text), key);
      assert.deepEqual(draft.lookup(table, key), { status: "draft_text", text });
    }
  }
});

test("role-specific unknown paths stay distinct and generic guidance has no assumed locality", () => {
  const view = draft.viewCopy;
  assert.match(view.selling, /വിൽക്കുന്ന അല്ലെങ്കിൽ കൈമാറുന്ന പ്രദേശം/u);
  assert.match(view.operating, /ജോലി ചെയ്യുന്ന പ്രദേശം/u);
  assert.match(view.delivery, /സാധനങ്ങൾ എത്തേണ്ട പ്രദേശം/u);
  assert.match(view.roleHelp, /മൂന്നും ഒന്നാണെന്ന് കരുതരുത്/u);
  assert.match(view.missing_selling, /എവിടെയാണ് വിൽക്കുകയോ കൈമാറുകയോ ചെയ്യുക.+പട്ടണമോ ചന്തയുള്ള പ്രദേശമോ മാത്രം/u);
  assert.match(view.missing_operating, /ജോലി നടക്കുന്ന പ്രദേശം മാത്രം/u);
  assert.match(view.missing_delivery, /എത്തണം.+വിൽക്കുന്ന പ്രദേശം തന്നെയാണെന്ന് കരുതരുത്/u);
  assert.match(view.leave, /തൽക്കാലം അങ്ങനെ തന്നെ വിടൂ/u);
  assert.match(view.roleUnknown, /പ്രദേശം ഇനിയും അറിയില്ല.+ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല/u);
  assert.match(view.generic, /പ്രദേശം തിരഞ്ഞെടുത്തിട്ടില്ല.+പൊതുവായ/u);
});

test("neutral next checks are not findings, eligibility, applications or free fees", () => {
  const view = draft.viewCopy;
  assert.match(view.boundary, /പരിശീലനം മാത്രമാണ്.+വില, ചട്ടം, ഓഫീസ്, അർഹത.+സ്ഥിരീകരിക്കുന്നില്ല/u);
  assert.equal(view.unchecked, "സ്ഥിരീകരിച്ചിട്ടില്ല");
  assert.match(view.cleared, /ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല/u);
  assert.match(view.dated_local_quote, /വില വേർതിരിച്ച് കാണിക്കുന്ന.+തീയതി രേഖപ്പെടുത്തിയ പ്രാദേശിക/u);
  assert.match(view.match_exact_item_spec_unit_and_quantity, /അതേ സാധനമോ ജോലിയോ.+കൃത്യമായ തരം, അളവിന്റെ യൂണിറ്റ്, വേണ്ട അളവ്/u);
  assert.match(view.rateDetails, /ഏത് തീയതി വരെ അത് സാധുവാണ്, അളവിന്റെ യൂണിറ്റ്, വേണ്ട അളവ്.+എത്തേണ്ട സ്ഥലം, നികുതി, എത്തിക്കാനുള്ള ചെലവ്.+ചെലവ് എഴുതിയിട്ടില്ലെങ്കിൽ അത് പൂജ്യമാണെന്ന് കരുതരുത്/u);
  assert.match(view.match_activity_and_governing_area, /ചട്ടം നിങ്ങൾക്ക് ബാധകമാണെന്ന് കരുതരുത്/u);
  assert.match(view.policyDetails, /അർഹതയോ അനുമതിയോ ഇവിടെ തീരുമാനിക്കുന്നില്ല/u);
  assert.match(view.locationDetails, /പിൻ കോഡ് മാത്രം നോക്കി ആർക്കാണ് ചുമതലയെന്ന് തീരുമാനിക്കരുത്/u);
  assert.match(view.identify_published_scheme_scope_without_selecting_a_provider, /സ്ഥാപനത്തെ തിരഞ്ഞെടുക്കലോ അപേക്ഷ നൽകലോ അല്ല/u);
  assert.match(view.fundingDetails, /അംഗീകാരമോ അർഹതയോ ഇവിടെ വിലയിരുത്തുന്നില്ല/u);
});

test("classic draft is inert, has no release or voice flag, and never falls back across scopes", () => {
  const browser = vm.createContext({});
  vm.runInContext(source, browser, { filename });
  const visible = browser.OpenBusinessMalayalamEvidenceDraft;
  assert.deepEqual(Object.keys(browser), ["OpenBusinessMalayalamEvidenceDraft"]);
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.equal(visible.surface, "open-business-evidence");
  for (const key of ["hostCopy", "viewCopy"]) {
    assert.equal(JSON.stringify(visible[key]), JSON.stringify(draft[key]));
    assert.ok(Object.isFrozen(visible[key]));
  }
  assert.ok(Object.isFrozen(visible));
  for (const [surface, key] of [["view", "evidenceOpen"], ["host", "title"], ["view", "constructor"],
    ["view", "__proto__"], ["host", "language"], ["host", "cueReview"], ["view", "raw_record"], ["host", null],
    ["ml", "title"], [undefined, "title"]]) {
    assert.deepEqual(draft.lookup(surface, key), missing);
  }
  for (const key of ["released", "enable", "flags", "picker", "nativeReviewProof", "asrReady", "ttsReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(pinnedMarkup, /\bml-evidence\.js\b|<option\s+value=["']ml["']/u);
  assert.match(pinnedView, /const locales=\["te","hi","en"\]/u);
});
