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
const file = path.join(__dirname, "gu-cost-view.js");
const source = fs.readFileSync(file, "utf8");
function commonJS(script, name) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: name })(cjs);
  return cjs.exports;
}
const gu = commonJS(source, file);
const gujarati = /\p{Script=Gujarati}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function verifyText(text, label) {
  assert.equal(typeof text, "string", label);
  assert.ok(text.trim() && gujarati.test(text), label);
  assert.ok([...text].filter(char => /\p{Letter}/u.test(char)).every(char => gujarati.test(char)), label);
  assert.doesNotMatch(text, placeholder, label);
}

test("all and only 88 pinned Wave 9 cost view labels have standalone Gujarati text", () => {
  assert.equal(gu.sourceRevision, revision);
  assert.equal(gu.sourceFile, viewPath);
  assert.equal(gu.parserFile, parserPath);
  assert.equal(gu.locale, "gu");
  assert.equal(gu.localeName, "ગુજરાતી");
  assert.equal(gu.surface, "business-cost-view");
  assert.equal(gu.scope, "wave9_business_cost_view_only");
  assert.equal(gu.separateDraftScope, "business-cost-shell");
  assert.equal(gu.status, "unreviewed_copy_draft");
  const keys = Object.keys(original).sort();
  assert.equal(keys.length, 88);
  assert.deepEqual(Object.keys(gu.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(original)) {
    const text = gu.copy[key];
    verifyText(text, key);
    assert.ok(!Object.values(originals).includes(text), "Unexpected fallback at " + key);
    assert.deepEqual(gu.lookup(key), { status: "draft_text", text });
  }
});

test("all five fictional sample strings stay in the startup item, idea, recurring item and two specification positions", () => {
  assert.equal(pinnedExamples.length, 5);
  assert.equal(gu.fictionalSample.length, 5);
  assert.match(view, /label:localCopy\[0\],specification:localCopy\[3\],phase:"startup"/u);
  assert.match(view, /idea:localCopy\[1\],destinationId:/u);
  assert.match(view, /label:localCopy\[2\],specification:localCopy\[4\],phase:"recurring"/u);
  const roles = [/નમૂનાની કલ્પિત પેટી/u, /કલ્પિત પ્રયત્ન/u, /કલ્પિત કાગળનું કવર/u, /ઢાંકણવાળી સાદી પેટી/u, /એક સાદું કાગળનું કવર/u];
  for (const [i, text] of gu.fictionalSample.entries()) {
    verifyText(text, "sample " + i);
    assert.ok(!pinnedExamples[i].includes(text));
    assert.match(text, roles[i]);
  }
});

test("scope, date, explicit quote selection, charges and business-only optional cash never become expense or demand", () => {
  const c = gu.copy;
  assert.match(c.fictional, /ફક્ત કલ્પિત પ્રેક્ટિસ/u);
  assert.match(c.spend, /ખર્ચનો અંદાજ.+ખરેખર પૈસા ખર્ચાયા નથી.+ગ્રાહકો ખરીદશે એવો આ પુરાવો નથી/u);
  assert.match(c.noAction, /ખરીદાતું નથી, મોકલાતું નથી કે ચૂકવાતું નથી.+સાચું ભાવપત્રક, નામ, સંપર્ક કે ખાતાની વિગતો ન લખો/u);
  assert.match(c.linesHint, /એક વાર થતો ખર્ચ.+દર પ્રયત્ને થતો ખર્ચ અલગ/u);
  assert.notEqual(c.origin, c.destination);
  assert.match(c.origin, /માલ જ્યાંથી મોકલાશે/u);
  assert.match(c.destination, /માલ પહોંચાડવાનો વિસ્તાર/u);
  assert.match(c.observed, /ભાવ જણાવ્યાની તારીખ/u);
  assert.match(c.valid, /ભાવ માન્ય હોય એ છેલ્લી તારીખ/u);
  assert.match(c.expired, /તારીખ પહેલાં.+મુદત પૂરી થઈ ગઈ/u);
  assert.match(c.spec, /ચોક્કસ પ્રકાર કે પૅકનું માપ/u);
  assert.match(c.mismatch, /વસ્તુનો પ્રકાર, એકમ, માત્રા, ખરીદીની રીત અને માલ પહોંચાડવાનો વિસ્તાર/u);
  assert.match(c.quoteHint, /જાતે પસંદ કરો.+પસંદ ન કરો તો એ કુલ રકમમાં ગણાશે નહીં/u);
  assert.match(c.charges, /હજી ખબર નથી.+જગ્યા ખાલી રાખો.+શૂન્ય હોય તો જ 0/u);
  assert.match(c.taxExtra, /આખી માત્રા માટેનો વધારાનો કર/u);
  assert.match(c.transportExtra, /આખી માત્રા પહોંચાડવાનો વધારાનો ખર્ચ/u);
  assert.match(c.assumptionHint, /અંદાજ એ ભાવપત્રક નથી.+એની જગ્યાએ અંદાજ ગણાશે નહીં/u);
  assert.match(c.needed, /પૂરો ખર્ચ હજી ખબર નથી/u);
  assert.match(c.firstCycleHelp, /એક પ્રેક્ટિસનો હિસાબ.+ખરેખર થયેલા ખર્ચની નોંધ કે બિલ નથી/u);
  assert.match(c.funds, /ધંધા માટે રાખેલા પૈસા સાથે સરખામણી.+ઇચ્છો તો/u);
  assert.match(c.fundsHint, /ઘરના ખર્ચના પૈસા ન ગણો.+કલ્પિત પૈસા વાપરો.+ઉધાર લેવાની સલાહ નથી/u);
  assert.match(c.fundsUnknown, /હજી ખબર નથી.*હમણાં રહેવા દો/u);
  assert.match(c.fundsZero, /₹0 .+પૈસા રાખ્યા નથી/u);
  assert.match(c.noGap, /ખબર ન હોય તો તફાવત નહીં ગણાય/u);
  assert.match(c.stale, /ફેરફાર હજી લાગુ કર્યા નથી.+હિસાબ વાપરતાં પહેલાં/u);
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

test("numeric copy agrees with the pinned Gujarati parser and focus-linked correction and reset states", () => {
  const c = gu.copy;
  const { parseQuantity, parseRupees } = commonJS(pinned(parserPath), parserPath);
  const options = { locale:"gu" };
  assert.match(c.numberQuantityHint, /1 થી 500.+પૂર્ણ સંખ્યા.+0–9 અથવા ૦–૯.+ભેળવશો નહીં/u);
  assert.match(c.numberQuantity, /1 થી 500.+એક જ પ્રકારના અંકોમાં/u);
  assert.match(c.numberRupeesHint, /દશાંશ માટે બિંદુ.+એક જ પ્રકારના અંક.+કૉમા, \+ કે − ન નાખો/u);
  assert.match(c.numberRupees, /999999\.99.+બિંદુ પછી વધુમાં વધુ બે અંક/u);
  const examples = c.numberRupeesHint.match(/\p{Decimal_Number}+\.\p{Decimal_Number}+/gu);
  assert.deepEqual(examples, ["12.50", "૧૨.૫૦"]);
  for (const input of examples) assert.equal(parseRupees(input, options).paise, 1250);
  assert.equal(parseQuantity("૫૦૦", options).value, 500);
  assert.equal(parseQuantity("૫૦૧", options).status, "invalid");
  assert.equal(parseRupees("", options).status, "missing");
  assert.equal(parseRupees("૦", options).paise, 0);
  for (const input of ["1૨.50", "+૧૨", "૧૨,૫૦", "૧૨．૫૦", "૧.૦૦૦", "૧૦૦૦૦૦૦", "१२.५०"])
    assert.equal(parseRupees(input, options).status, "invalid", input);
  assert.match(c.numberSwitch, /ભાષા બદલાઈ છે.+સંખ્યા એવી જ છે.+એને સુધારો/u);
  assert.match(c.numberPositive, /શૂન્ય હોય તો ₹0 પસંદ કરો.+શૂન્યથી મોટી રકમ/u);
  assert.match(c.clear, /અટકો અને હિસાબ ભૂંસો/u);
  assert.match(c.cleared, /વિગતો ભૂંસી દીધી છે/u);
  assert.match(view, /input\.setAttribute\("aria-labelledby"/u);
  assert.match(view, /input\.setAttribute\("aria-describedby"/u);
  assert.match(view, /role:"alert"/u);
  assert.match(view, /data-cost-focus/u);
  assert.match(view, /if\(heldNumber\(input\)\)return \{value:null,problem:"numberSwitch"\}/u);
});

test("the frozen review-only export is inert and does not enable Gujarati or provide older or later scopes", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.BusinessCostViewGujaratiDraft;
  assert.deepEqual(Object.keys(sandbox), ["BusinessCostViewGujaratiDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(gu.copy));
  assert.equal(JSON.stringify(draft.fictionalSample), JSON.stringify(gu.fictionalSample));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.fictionalSample));
  for (const key of ["released", "enabled", "flags", "mount", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["ideaHint", "evidenceRecordTitle", "title ", "__proto__", "constructor", "gu", "en", null, []])
    assert.deepEqual(gu.lookup(key), { status:"unavailable", text:null });
  assert.match(view, /const localeKeys = \["te","hi","en"\]/u);
  assert.doesNotMatch(view, /BusinessCostViewGujaratiDraft|gu-cost-view\.js/u);
});
