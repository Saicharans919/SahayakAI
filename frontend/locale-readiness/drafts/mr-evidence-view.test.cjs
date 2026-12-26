"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const base = "frontend/open-business-intake/";
const viewPath = base + "evidence-view.js";
const checklistPath = base + "evidence-checklist.js";
const hostPath = base + "app.js";
const htmlPath = base + "index.html";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(git, "commondir")) ||
    fs.existsSync(path.join(objects, "info", "alternates"))) {
  throw new Error("Expected only the local project Git object store");
}
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1",
  GIT_NO_LAZY_FETCH: "1",
  GIT_TERMINAL_PROMPT: "0",
  GIT_OPTIONAL_LOCKS: "0",
};
function pinned(file) {
  assert.ok([viewPath, checklistPath, hostPath, htmlPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const view = pinned(viewPath);
const host = pinned(hostPath);
const html = pinned(htmlPath);
const declaration = /^([ \t]*)const copy=F\(\{/gmu;
assert.equal([...view.matchAll(declaration)].length, 1);
// Extract static strings. Never execute the pinned host or evidence widget.
const original = readCopy(view.replace(declaration, "$1const copy = Object.freeze({"));
const filename = path.join(__dirname, "mr-evidence-view.js");
const source = fs.readFileSync(filename, "utf8");
function asCommonJS(script, name) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: name })(cjs);
  return cjs.exports;
}
const mr = asCommonJS(source, filename);
const sort = keys => [...keys].sort();
const junk = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const mara = /\p{Script=Devanagari}/u;

test("all and only 43 pinned standalone evidence-view keys have Marathi draft text", () => {
  assert.equal(mr.sourceRevision, revision);
  assert.equal(mr.sourceFile, viewPath);
  assert.equal(mr.surface, "open-business-evidence");
  assert.equal(mr.scope, "wave9_standalone_evidence_view_only");
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.status, "unreviewed_copy_draft");
  const keys = sort(Object.keys(original));
  assert.equal(keys.length, 43);
  assert.deepEqual(sort(Object.keys(mr.copy)), keys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), keys);
  for (const [key, originals] of Object.entries(original)) {
    const text = mr.copy[key];
    assert.equal(typeof text, "string", key);
    assert.ok(text.trim() && mara.test(text), key);
    assert.doesNotMatch(text, /[A-Za-z]/u, key);
    assert.doesNotMatch(text, junk, key);
    assert.ok(!Object.values(originals).includes(text), "Unexpected copy fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text });
  }
});

test("host handoff text and refusal stay outside this view; local roles and unknown states stay separate", () => {
  const c = mr.copy;
  for (const key of ["evidenceOpen", "evidenceHint", "evidenceCleared", "evidenceUnavailable"]) {
    assert.ok(Object.hasOwn(readCopy(host), key));
    assert.deepEqual(mr.lookup(key), { status: "unavailable", text: null });
  }
  assert.equal(new Set([c.selling, c.operating, c.delivery]).size, 3);
  assert.match(c.selling, /विक्री किंवा वस्तू देण्याचा भाग/u);
  assert.match(c.operating, /जिथे काम कराल तो भाग/u);
  assert.match(c.delivery, /जिथे सामान पोचवायचं तो भाग/u);
  assert.match(c.roleHelp, /तिन्ही ठिकाणं एकच आहेत असं गृहीत धरू नका/u);
  assert.match(c.missing_selling, /कुठे विक्री कराल किंवा वस्तू द्याल.+फक्त ते गाव किंवा बाजाराचा भाग/u);
  assert.match(c.missing_operating, /भागात काम कराल.+जिथे काम होईल तो भाग/u);
  assert.match(c.missing_delivery, /सामान.+पोचायला हवं.+तोच विक्रीचा भाग आहे असं समजू नका/u);
  assert.match(c.leave, /माहीत नसेल तर तसंच ठेवा/u);
  assert.match(c.roleUnknown, /अजून माहीत नाही.+खात्री झालेली नाही/u);
  assert.match(c.generic, /भाग निवडलेला नाही.+सर्वसाधारण सूचना/u);
  assert.match(view, /const roles=F\(\["selling","operating","delivery"\]\)/u);
  assert.match(view, /const jurisdiction=F\(\["selling","operating"\]\)/u);
  assert.match(view, /active=null;state="left_unknown";render\("left_unknown"\)/u);
});

test("suggested sources are not facts, permissions, applications, or free fees", () => {
  const c = mr.copy;
  assert.match(c.boundary, /प्रत्यक्ष दर, नियम, कार्यालय किंवा पात्रता.+खात्री या सरावात केली जात नाही/u);
  assert.equal(c.unchecked, "पडताळलेलं नाही");
  assert.match(c.cleared, /यादी मिटवली.+खात्री केलेली नाही/u);
  assert.match(c.dated_local_quote, /तारीख असलेलं स्थानिक दरपत्रक.+प्रत्येक बाबीचा दर वेगळा/u);
  assert.match(c.match_exact_item_spec_unit_and_quantity, /नेमकी वस्तू किंवा काम.+तपशील, मापाचं एकक आणि प्रमाण/u);
  assert.match(c.rateDetails, /तारीख आणि मुदत.+मापाचं एकक.+प्रमाण, पोचवायचा भाग, कर आणि वाहतुकीचा खर्च/u);
  assert.match(c.rateDetails, /शुल्काचा रकाना रिकामा असेल तर ते शुल्क शून्य समजू नका/u);
  assert.match(c.match_activity_and_governing_area, /तुमचं काम आणि ते होणारं ठिकाण.+नियम लागू आहे असं समजू नका/u);
  assert.match(c.policyDetails, /लागू झाल्याची तारीख.+पात्रता किंवा परवानगी इथे ठरत नाही/u);
  assert.match(c.official_service_area_reference, /सेवा मिळते याचा अधिकृत संदर्भ/u);
  assert.match(c.locationDetails, /फक्त पिन कोडवरून कोण जबाबदार आहे ते ठरवू नका/u);
  assert.match(c.identify_published_scheme_scope_without_selecting_a_provider, /संस्था निवडली जात नाही किंवा अर्ज केला जात नाही/u);
  assert.match(c.fundingDetails, /लेखी अटी.+नमूद केलेलं शुल्क.+पात्रता किंवा मंजुरीची खात्री केली जात नाही/u);
  assert.match(view, /"data-evidence-state":"not_verified"/u);
  assert.match(view, /definition\.needsRole \|\| role!==null/u);
});

test("pinned local checklist rejects unsupported starts and keeps role, blank, explicit zero and clearing non-verified", () => {
  const { create } = asCommonJS(pinned(checklistPath), checklistPath);
  const unsupported = create({ intake: () => ({ status:"not_supported" }) });
  const context = { idea: "Fictional stationery bundle", question: "Practice checking price" };
  const refused = unsupported.begin({ fictional:true, context });
  assert.equal(refused.reason, "private_unsafe_or_unusable");
  assert.equal(refused.draft, null);
  assert.equal(refused.value, null);
  assert.equal(refused.evidenceState, "not_verified");

  const engine = create({
    intake: () => ({
      status:"evidence_needed", offline:true, routingMode:"deterministic_clues",
      factSource:"user_provided_unverified", intent:"rate_evidence", matchedIntents:["rate_evidence"],
      unknowns:["dated_matching_local_quotes"], assumptions:[], nextStep:"current_evidence_unavailable_offline",
    }),
  });
  assert.equal(engine.begin({ fictional:false, context }).reason, "fictional_only");
  const entry = engine.begin({ fictional:true, context, scope:{ sellingKey:"fictional-sell" } });
  assert.equal(entry.status, "choose_topic");
  const options = { draft: entry.draft, selected:true, topic:"rate_evidence" };
  assert.equal(engine.select({ ...options, localityRole:"delivery" }).clarification, "supply_selected_place_only");
  const blank = engine.select({ ...options, localityRole:"selling" });
  assert.equal(blank.practiceAmountState, "unknown");
  assert.equal(blank.reason, "fictional_checklist_not_a_finding");
  const zero = engine.select({
    ...options, localityRole:"selling", sampleCharge:{ basis:"fictional_rehearsal", state:"zero", paise:0 },
  });
  assert.equal(zero.practiceAmountState, "explicit_fictional_zero");
  for (const result of [blank, zero, engine.clear()]) {
    assert.equal(result.evidenceState, "not_verified");
    assert.equal(result.value, null);
  }
  assert.equal(engine.select({ ...options, localityRole:"selling" }).reason, "stale_draft");
});

test("copy covers all keyboard-linked headings and keeps an inert, view-only export", () => {
  assert.match(view, /"data-evidence-focus":mark,tabindex:"-1"/u);
  for (const key of ["chooseTopic", "roleTitle", "missingTitle", "roleUnknown"])
    assert.ok(view.includes('h("h3","' + key + '"'), key);
  assert.match(view, /state==="cleared"\?"cleared":"title"/u);
  assert.match(view, /render\("title"\)/u);
  assert.match(view, /release\(false\);\s*state="hidden"/u);
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMarathiEvidenceViewDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMarathiEvidenceViewDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["host", "evidenceOpen", "evidenceRecordTitle", "funds", "title ", "__proto__", "constructor", "mr", "en", null, []])
    assert.deepEqual(mr.lookup(key), { status: "unavailable", text: null });
  assert.match(view, /const locales=\["te","hi","en"\]/u);
  assert.doesNotMatch(html, /drafts\/mr-evidence-view\.js|<option\s+value="mr"/u);
});
