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
const filename = path.join(__dirname, "ta-evidence.js");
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
const tamil = /\p{Script=Tamil}/u;
const junk = /(?:\uFFFD|\?{2,}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const missing = { status: "unavailable", text: null };

test("Wave 9 host contains exactly four additional evidence keys, separate from earlier intake copy", () => {
  assert.equal(draft.locale, "ta");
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
  assert.match(draft.hostCopy.evidenceHint, /ஒரு விஷயத்தைத் தேர்ந்தெடுங்கள்.+ஆதாரத்தைப் பார்க்கலாம்.+உறுதி செய்யப்படாது/u);
  assert.match(draft.hostCopy.evidenceUnavailable, /திறக்கவில்லை.+மேலே உள்ள பதிலை இன்னும் பார்க்கலாம்/u);
  assert.match(draft.hostCopy.evidenceCleared, /எதுவும் உறுதி செய்யப்படவில்லை/u);
});

test("all 43 standalone view keys and all four host keys contain Tamil, not runtime fallback copy", () => {
  assert.equal(Object.keys(pinnedViewCopy).length, 43);
  assert.deepEqual(keys(draft.viewCopy), keys(pinnedViewCopy));
  for (const [table, candidate, reference] of [
    ["host", draft.hostCopy, newHost], ["view", draft.viewCopy, pinnedViewCopy],
  ]) {
    for (const [key, text] of Object.entries(candidate)) {
      assert.ok(text.trim() && tamil.test(text), table + ":" + key);
      assert.doesNotMatch(text, /[A-Za-z]/u, key);
      assert.doesNotMatch(text, junk, key);
      assert.ok(!Object.values(reference[key]).includes(text), key);
      assert.deepEqual(draft.lookup(table, key), { status: "draft_text", text });
    }
  }
});

test("role-specific unknown paths stay distinct and generic guidance has no assumed locality", () => {
  const view = draft.viewCopy;
  assert.match(view.selling, /விற்கும் அல்லது வாடிக்கையாளரிடம் கொடுக்கும்/u);
  assert.match(view.operating, /வேலை செய்யும் பகுதி/u);
  assert.match(view.delivery, /பொருட்கள் வந்து சேர வேண்டிய பகுதி/u);
  assert.match(view.roleHelp, /மூன்றும் ஒன்றுதான் என்று நினைக்க வேண்டாம்/u);
  assert.match(view.missing_selling, /எங்கே விற்பீர்கள்.+ஊர் அல்லது சந்தைப் பகுதியை மட்டும்/u);
  assert.match(view.missing_operating, /வேலை நடக்கும் பகுதியை மட்டும்/u);
  assert.match(view.missing_delivery, /வந்து சேர வேண்டும்.+விற்கும் பகுதி என்று நினைக்க வேண்டாம்/u);
  assert.match(view.leave, /இப்போதைக்கு அப்படியே விடுங்கள்/u);
  assert.match(view.roleUnknown, /பகுதி இன்னும் தெரியவில்லை.+எதுவும் உறுதி செய்யப்படவில்லை/u);
  assert.match(view.generic, /எந்தப் பகுதியும் தேர்ந்தெடுக்கப்படவில்லை.+பொதுவான/u);
});

test("neutral next checks are not findings, eligibility, applications or free fees", () => {
  const view = draft.viewCopy;
  assert.match(view.boundary, /பயிற்சி மட்டுமே.+விலை, விதி, அலுவலகம் அல்லது தகுதி.+உறுதி செய்யப்படவில்லை/u);
  assert.equal(view.unchecked, "உறுதி செய்யப்படவில்லை");
  assert.match(view.cleared, /எதுவும் உறுதி செய்யப்படவில்லை/u);
  assert.match(view.dated_local_quote, /தனித்தனி விலை.+தேதி உள்ள உள்ளூர்/u);
  assert.match(view.match_exact_item_spec_unit_and_quantity, /பொருள் அல்லது வேலை.+சரியான வகை, அலகு, அளவு/u);
  assert.match(view.rateDetails, /தேதி வரை செல்லும், அலகு, அளவு.+சேரும் இடம், வரி, போக்குவரத்துச் செலவு.+குறிப்பிடப்படவில்லை.+பூஜ்ஜியம் என்று நினைக்க வேண்டாம்/u);
  assert.match(view.match_activity_and_governing_area, /விதி உங்களுக்குப் பொருந்தும் என்று முடிவு செய்யாதீர்கள்/u);
  assert.match(view.policyDetails, /தகுதியோ அனுமதியோ இங்கே முடிவு செய்யப்படுவதில்லை/u);
  assert.match(view.locationDetails, /அஞ்சல் குறியீட்டை மட்டும் வைத்து யார் பொறுப்பு என்று முடிவு செய்யாதீர்கள்/u);
  assert.match(view.identify_published_scheme_scope_without_selecting_a_provider, /நிறுவனத்தையும் தேர்வு செய்வதோ விண்ணப்பிப்பதோ அல்ல/u);
  assert.match(view.fundingDetails, /ஒப்புதலோ தகுதியோ இங்கே மதிப்பிடப்படுவதில்லை/u);
});

test("classic draft is inert, has no release or voice flag, and never falls back across scopes", () => {
  const browser = vm.createContext({});
  vm.runInContext(source, browser, { filename });
  const visible = browser.OpenBusinessTamilEvidenceDraft;
  assert.deepEqual(Object.keys(browser), ["OpenBusinessTamilEvidenceDraft"]);
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.equal(visible.surface, "open-business-evidence");
  for (const key of ["hostCopy", "viewCopy"]) {
    assert.equal(JSON.stringify(visible[key]), JSON.stringify(draft[key]));
    assert.ok(Object.isFrozen(visible[key]));
  }
  assert.ok(Object.isFrozen(visible));
  for (const [surface, key] of [["view", "evidenceOpen"], ["host", "title"], ["view", "constructor"],
    ["view", "__proto__"], ["host", "language"], ["host", "cueReview"], ["view", "raw_record"], ["host", null],
    ["ta", "title"], [undefined, "title"]]) {
    assert.deepEqual(draft.lookup(surface, key), missing);
  }
  for (const key of ["released", "enable", "flags", "picker", "nativeReviewProof", "asrReady", "ttsReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(pinnedMarkup, /\bta-evidence\.js\b|<option\s+value=["']ta["']/u);
  assert.match(pinnedView, /const locales=\["te","hi","en"\]/u);
});
