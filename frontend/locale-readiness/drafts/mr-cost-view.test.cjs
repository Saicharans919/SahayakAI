"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const base = "frontend/business-cost-practice/";
const viewPath = base + "cost-view.js";
const handoffPath = base + "cost-handoff.js";
const quotePath = "frontend/local-quote-preview/quote.js";
const parserPath = "frontend/locale-readiness/local-numbers.js";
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
  assert.ok([viewPath, handoffPath, quotePath, parserPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const view = pinned(viewPath);
const original = readCopy(view);
const examples = view.match(/const localCopy=(\[[\s\S]*?\n      \])\.map\(/u);
assert.ok(examples, "review the pinned fictional example before adding new copy");
const pinnedExamples = vm.runInNewContext("(" + examples[1] + ")");
const file = path.join(__dirname, "mr-cost-view.js");
const source = fs.readFileSync(file, "utf8");
function commonJS(script, name) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: name })(cjs);
  return cjs.exports;
}
const mr = commonJS(source, file);
const deva = /\p{Script=Devanagari}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function verifyText(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && deva.test(text), label);
  assert.doesNotMatch(text, /[A-Za-z]/u, label);
  assert.doesNotMatch(text, placeholder, label);
}

test("all and only 88 pinned Wave 9 cost view labels have standalone Marathi text", () => {
  assert.equal(mr.sourceRevision, revision);
  assert.equal(mr.sourceFile, viewPath);
  assert.equal(mr.parserFile, parserPath);
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.surface, "business-cost-view");
  assert.equal(mr.scope, "wave9_business_cost_view_only");
  assert.equal(mr.separateDraftScope, "business-cost-shell");
  assert.equal(mr.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 88);
  assert.deepEqual(Object.keys(mr.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  const shared = { kg: "किलो", tax: "कर" };
  for (const [key, originals] of Object.entries(original)) {
    const text = mr.copy[key];
    verifyText(text, key);
    if (Object.hasOwn(shared, key)) assert.equal(text, shared[key]);
    else assert.ok(!Object.values(originals).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text });
  }
});

test("all five fictional sample strings stay in the startup item, idea, recurring item and two specification positions", () => {
  assert.equal(pinnedExamples.length, 5);
  assert.equal(mr.fictionalSample.length, 5);
  assert.match(view, /label:localCopy\[0\],specification:localCopy\[3\],phase:"startup"/u);
  assert.match(view, /idea:localCopy\[1\],destinationId:/u);
  assert.match(view, /label:localCopy\[2\],specification:localCopy\[4\],phase:"recurring"/u);
  const roles = [/काल्पनिक.*नमुना पेटी/u, /काल्पनिक.*प्रयत्न/u, /काल्पनिक.*कागदी कव्हर/u, /झाकण असलेली साधी पेटी/u, /एक साधं कागदी कव्हर/u];
  for (const [i, text] of mr.fictionalSample.entries()) {
    verifyText(text, "sample " + i);
    assert.ok(!pinnedExamples[i].includes(text));
    assert.match(text, roles[i]);
  }
});

test("scope, date, explicit quote selection, charges and business-only optional cash never become expense or demand", () => {
  const c = mr.copy;
  assert.match(c.fictional, /फक्त काल्पनिक सराव/u);
  assert.match(c.spend, /अंदाज.+प्रत्यक्ष पैसे खर्च झालेले नाहीत.+मागणी आहे याचाही हा पुरावा नाही/u);
  assert.match(c.noAction, /विकत घेतलं जात नाही, पाठवलं जात नाही किंवा पैसे दिले जात नाहीत.+खरं दरपत्रक, नाव, संपर्क किंवा खात्याचे तपशील लिहू नका/u);
  assert.match(c.linesHint, /एकदाच येणारा खर्च.+प्रत्येक प्रयत्नाला येणारा खर्च वेगळा/u);
  assert.notEqual(c.origin, c.destination);
  assert.match(c.origin, /माल जिथून निघेल/u);
  assert.match(c.destination, /माल पोचवायचा भाग/u);
  assert.match(c.observed, /दर सांगितल्याची तारीख/u);
  assert.match(c.valid, /दर लागू असण्याची शेवटची तारीख/u);
  assert.match(c.expired, /तारखेआधी.+मुदत संपली/u);
  assert.match(c.spec, /नेमका प्रकार किंवा पॅकचा आकार/u);
  assert.match(c.mismatch, /वस्तूचा प्रकार, एकक, प्रमाण, खरेदीची पद्धत आणि पोचवायचा भाग/u);
  assert.match(c.quoteHint, /तुम्हीच निवडा.+न निवडलेलं दरपत्रक एकूण रकमेत धरलं जाणार नाही/u);
  assert.match(c.charges, /अजून माहीत नाही.+रिकामं ठेवा.+शून्य असेल तरच 0/u);
  assert.match(c.taxExtra, /पूर्ण प्रमाणासाठी जास्तीचा कर/u);
  assert.match(c.transportExtra, /पूर्ण प्रमाणासाठी जास्तीचा वाहतूक खर्च/u);
  assert.match(c.assumptionHint, /अंदाज हा दरपत्रक नाही.+अंदाजाची किंमत धरली जाणार नाही/u);
  assert.match(c.needed, /पूर्ण खर्च अजून कळलेला नाही/u);
  assert.match(c.firstCycleHelp, /एकाच सरावाचा हिशेब.+बिल किंवा प्रत्यक्ष खर्चाची नोंद नाही/u);
  assert.match(c.funds, /व्यवसायासाठी बाजूला ठेवलेल्या पैशांशी तुलना.+हवं असल्यास/u);
  assert.match(c.fundsHint, /घरखर्चाचे पैसे धरू नका.+काल्पनिक पैसेच वापरा.+कर्ज घेण्याचा सल्ला नाही/u);
  assert.match(c.fundsUnknown, /अजून माहीत नाही.*सोडून द्या/u);
  assert.match(c.fundsZero, /₹0 .+पैसे ठेवलेले नाहीत/u);
  assert.match(c.noGap, /माहीत नसेल तर फरक काढला जाणार नाही/u);
  assert.match(c.stale, /बदल अजून लागू केलेले नाहीत.+हिशेब वापरण्याआधी/u);
  assert.match(view, /const complete=draft\?\.status==="complete"&&!stale/u);
  assert.match(view, /if \(!draft\|\|draft\.status!=="complete"\|\|stale\)return/u);
});

test("pinned offline handoff requires exact fictional offers and explicit complete selection before optional cash", () => {
  const { create } = commonJS(pinned(handoffPath), handoffPath);
  const engine = create(commonJS(pinned(quotePath), quotePath));
  const rows = [
    { id:"setup", phase:"startup", itemRef:"fixture-box", specRef:"fixture-lidded",
      unit:"item", quantity:1, channel:"direct", label:"Fictional box", hypotheticalTotalPaise:7 },
    { id:"repeat", phase:"recurring", itemRef:"fixture-cover", specRef:"fixture-paper",
      unit:"item", quantity:2, channel:"direct", label:"Fictional paper cover" },
  ];
  const contract = { fictional:true, idea:"Fictional packaging test", destinationId:"fixture-drop", asOf:"2026-01-15", rows };
  const draft = engine.draft(contract);
  const offer = (row, edits={}) => ({
    synthetic:true, sourceType:"primary_quote", sourceRef:"fixture-quote", originId:"fixture-origin",
    destinationId:contract.destinationId, itemRef:row.itemRef, specRef:row.specRef,
    unit:row.unit, quantity:row.quantity, channel:row.channel,
    observedOn:"2026-01-13", validThrough:"2026-01-15", unitPaise:row.phase==="startup"?45000:1000,
    tax:row.phase==="startup"?{mode:"included"}:{mode:"extra",extraPaise:150},
    transport:{mode:"extra",extraPaise:0}, ...edits,
  });
  assert.equal(draft.rows[0].hypotheticalTotalPaise, 7);
  assert.equal(draft.startupKnownPaise, null);
  assert.equal(draft.firstCyclePaise, null);
  const wrongTerms = [
    { itemRef:"fixture-other-item" }, { specRef:"fixture-other-spec" }, { unit:"kg" }, { quantity:2 },
    { channel:"wholesale" }, { destinationId:"fixture-elsewhere" }, { observedOn:"2026-01-16" },
    { validThrough:"2026-01-14" }, { transport:{mode:"extra"} }, { tax:{mode:"unknown"} },
  ];
  for (const edits of wrongTerms) {
    const found = engine.checkQuote({ draft, rowId:"setup", quotes:[offer(rows[0], edits)] });
    assert.notEqual(found.status, "match_for_selection");
    assert.equal(found.choices.length, 0);
  }
  function choose(snapshot, i) {
    const row = rows[i];
    const assessment = engine.checkQuote({ draft:snapshot, rowId:row.id, quotes:[offer(row)] });
    assert.equal(assessment.status, "match_for_selection");
    assert.equal(engine.selectQuote({ draft:assessment.draft, assessment, selected:false }).reason, "explicit_selection_required");
    return engine.selectQuote({ draft:assessment.draft, assessment, selected:true }).draft;
  }
  const part = choose(draft, 0);
  assert.equal(part.startupKnownPaise, 45000);
  assert.equal(part.firstCyclePaise, null);
  assert.equal(engine.compareBusinessCash({ draft:part, optedIn:true, cashPaise:0 }), null);
  const completed = choose(part, 1);
  assert.equal(completed.firstCyclePaise, 47150);
  assert.equal(completed.actualExpensePaise, null);
  assert.equal(engine.compareBusinessCash({ draft:completed, optedIn:false, cashPaise:0 }), null);
  assert.equal(engine.compareBusinessCash({ draft:completed, optedIn:true, cashPaise:null }), null);
  assert.equal(engine.compareBusinessCash({ draft:completed, optedIn:true, cashPaise:0 }), 47150);
});

test("numeric copy agrees with the pinned Marathi parser and focus-linked correction and reset states", () => {
  const c = mr.copy;
  const { parseQuantity, parseRupees } = commonJS(pinned(parserPath), parserPath);
  const options = { locale:"mr" };
  assert.match(c.numberQuantityHint, /1 ते 500.+पूर्ण संख्या.+0–9 किंवा ०–९.+मिसळू नका/u);
  assert.match(c.numberQuantity, /1 ते 500.+एकाच प्रकारच्या अंकांत/u);
  assert.match(c.numberRupeesHint, /दशांशासाठी बिंदू.+एकाच प्रकारचे अंक.+स्वल्पविराम, \+ किंवा − नको/u);
  assert.match(c.numberRupees, /999999\.99.+बिंदूनंतर जास्तीत जास्त दोन अंक/u);
  const examples = c.numberRupeesHint.match(/\p{Decimal_Number}+\.\p{Decimal_Number}+/gu);
  assert.deepEqual(examples, ["12.50", "१२.५०"]);
  for (const input of examples) assert.equal(parseRupees(input, options).paise, 1250);
  assert.equal(parseQuantity("५००", options).value, 500);
  assert.equal(parseQuantity("५०१", options).status, "invalid");
  assert.equal(parseRupees("", options).status, "missing");
  assert.equal(parseRupees("०", options).paise, 0);
  for (const input of ["1२.50", "+१२", "१२,५०", "१२．५०", "१.०००", "१००००००"])
    assert.equal(parseRupees(input, options).status, "invalid", input);
  assert.match(c.numberSwitch, /भाषा बदलली.+संख्या तशीच आहे.+दुरुस्त करा/u);
  assert.match(c.numberPositive, /शून्य असेल तर ₹0 निवडा.+शून्यापेक्षा जास्त रक्कम/u);
  assert.match(c.clear, /थांबा आणि हिशेब मिटवा/u);
  assert.match(c.cleared, /तपशील मिटवले/u);
  assert.match(view, /input\.setAttribute\("aria-labelledby"/u);
  assert.match(view, /input\.setAttribute\("aria-describedby"/u);
  assert.match(view, /role:"alert"/u);
  assert.match(view, /data-cost-focus/u);
  assert.match(view, /if\(heldNumber\(input\)\)return \{value:null,problem:"numberSwitch"\}/u);
});

test("the frozen review-only export is inert and does not enable Marathi or provide older or later scopes", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.BusinessCostViewMarathiDraft;
  assert.deepEqual(Object.keys(sandbox), ["BusinessCostViewMarathiDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.equal(JSON.stringify(draft.fictionalSample), JSON.stringify(mr.fictionalSample));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.fictionalSample));
  for (const key of ["released", "enabled", "flags", "mount", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["ideaHint", "evidenceRecordTitle", "title ", "__proto__", "constructor", "mr", "en", null, []])
    assert.deepEqual(mr.lookup(key), { status:"unavailable", text:null });
  assert.match(view, /const localeKeys = \["te","hi","en"\]/u);
  assert.doesNotMatch(view, /BusinessCostViewMarathiDraft|mr-cost-view\.js/u);
});
