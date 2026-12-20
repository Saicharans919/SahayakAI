const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const repo = path.resolve(__dirname, "..", "..", "..");
const sourceFile = "frontend/business-cost-practice/cost-view.js";
const numbersFile = "frontend/locale-readiness/local-numbers.js";
function show(file) {
  assert.ok([sourceFile, numbersFile].includes(file));
  return execFileSync("git", ["show", revision + ":" + file], { cwd: repo, encoding: "utf8" });
}
const pinned = show(sourceFile);
const dictionary = pinned.match(/const copy = Object\.freeze\((\{[\s\S]*?\n  \})\);\r?\n\r?\n  const localeKeys/u);
const examples = pinned.match(/const localCopy=(\[[\s\S]*?\n      \])\.map\(/u);
assert.ok(dictionary && examples, "review the pinned dictionary and example array");
const pinnedCopy = vm.runInNewContext("(" + dictionary[1] + ")");
const pinnedExamples = vm.runInNewContext("(" + examples[1] + ")");
const filename = path.join(__dirname, "ml-cost-view.js");
const source = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(cjs);
const draft = cjs.exports;
const malayalam = /\p{Script=Malayalam}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[{A-Za-z]|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 88 pinned companion keys, not the cost host, have standalone Malayalam strings", () => {
  assert.equal(draft.locale, "ml");
  assert.equal(draft.localeName, "മലയാളം");
  assert.equal(draft.surface, "business-cost-view");
  assert.equal(draft.sourceFile, sourceFile);
  assert.equal(draft.sourceRevision, revision);
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(Object.keys(pinnedCopy).length, 88);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinnedCopy).sort());
  assert.equal(Object.hasOwn(draft.copy, "ideaHint"), false);
  for (const [key, sourceStrings] of Object.entries(pinnedCopy)) {
    const value = draft.copy[key];
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim() && malayalam.test(value), key);
    assert.doesNotMatch(value, /[A-Za-z]/u, key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok(!sourceStrings.includes(value), "unexpected source text for " + key);
    assert.deepEqual(draft.lookup(key), { status: "draft_text", text: value });
  }
});

test("five Malayalam sample strings preserve the pinned startup, idea and recurring field order", () => {
  assert.equal(pinnedExamples.length, 5);
  assert.equal(draft.fictionalSample.length, 5);
  assert.match(pinned, /label:localCopy\[0\],specification:localCopy\[3\],phase:"startup"/u);
  assert.match(pinned, /idea:localCopy\[1\],destinationId:/u);
  assert.match(pinned, /label:localCopy\[2\],specification:localCopy\[4\],phase:"recurring"/u);
  for (const [i, value] of draft.fictionalSample.entries()) {
    assert.ok(value.trim() && malayalam.test(value));
    assert.doesNotMatch(value, /[A-Za-z]/u);
    assert.doesNotMatch(value, placeholder);
    assert.ok(!pinnedExamples[i].includes(value));
  }
  const [startup, idea, recurring, setupSpec, recurringSpec] = draft.fictionalSample;
  assert.match(startup, /സാങ്കൽപ്പിക.*പ്പെട്ടി/u);
  assert.match(idea, /സാങ്കൽപ്പിക.*പരീക്ഷണം/u);
  assert.match(recurring, /സാങ്കൽപ്പിക.*പേപ്പർ കവർ/u);
  assert.match(setupSpec, /മൂടിയുള്ള.* പെട്ടി/u);
  assert.match(recurringSpec, /പേപ്പർ കവർ ഒന്ന്/u);
});

test("quotations distinguish origin, destination, scope, date, charges, unknown, selection and assumptions", () => {
  const c = draft.copy;
  assert.notEqual(c.origin, c.destination);
  assert.match(c.origin, /അയയ്ക്കുന്ന/u);
  assert.match(c.destination, /എത്തിക്കേണ്ട/u);
  assert.match(c.spec, /കൃത്യമായ.*പാക്കിന്റെ വലുപ്പമോ/u);
  assert.match(c.quoteHint, /നിങ്ങൾതന്നെ തിരഞ്ഞെടുക്കൂ.+തിരഞ്ഞെടുത്തില്ലെങ്കിൽ.*മൊത്തത്തിൽ ചേരില്ല/u);
  assert.match(c.observed, /അറിയിച്ച തീയതി/u);
  assert.match(c.valid, /അവസാന തീയതി/u);
  assert.match(c.expired, /തീയതിക്ക് മുമ്പേ.+കാലാവധി കഴിഞ്ഞു/u);
  assert.match(c.mismatch, /ചേരുന്നില്ല/u);
  assert.match(c.included, /വിലയിൽ ഉൾപ്പെട്ടിട്ടുണ്ട്/u);
  assert.match(c.extra, /വേറെ ചേർക്കണം/u);
  assert.match(c.charges, /ഇനിയും അറിയില്ല.+ഒഴിച്ചിടൂ.+പൂജ്യമാണെങ്കിൽ മാത്രം 0/u);
  assert.match(c.taxExtra, /മുഴുവൻ അളവിനുമുള്ള.*നികുതി/u);
  assert.match(c.transportExtra, /മുഴുവൻ അളവും എത്തിക്കാനുള്ള.*ചെലവ്/u);
  assert.match(c.assumptionHint, /ഊഹിച്ച വില ക്വട്ടേഷനല്ല.+പകരമായി ഇത് കണക്കിൽ ചേർക്കില്ല/u);
  assert.match(c.needed, /മുഴുവൻ ചെലവ് ഇനിയും അറിയില്ല/u);
  assert.doesNotMatch(c.choose, /0|പൂജ്യം/u);
});

test("fictional totals cannot be expense, demand or purchase and optional business cash is not household cash or advice", () => {
  const c = draft.copy;
  assert.match(c.fictional, /സാങ്കൽപ്പിക പരിശീലനം/u);
  assert.match(c.spend, /ഏകദേശ കണക്ക്.+പണം ചെലവായെന്നോ വാങ്ങാൻ ആളുണ്ടെന്നോ.+ഉറപ്പിക്കാനാവില്ല/u);
  assert.match(c.noAction, /വാങ്ങുകയോ അയയ്ക്കുകയോ പണം നൽകുകയോ ചെയ്യില്ല.+യഥാർഥ ക്വട്ടേഷനോ.+അക്കൗണ്ട് വിവരമോ ചേർക്കരുത്/u);
  assert.match(c.linesHint, /ഒരിക്കൽ മാത്രം.+ഓരോ ശ്രമത്തിനും.+വേർതിരിക്കൂ/u);
  assert.match(c.firstCycle, /ഒരുക്കച്ചെലവ് \+ ആദ്യ ശ്രമത്തിന്റെ ചെലവ്/u);
  assert.match(c.firstCycleHelp, /ബില്ലോ യഥാർഥ ചെലവിന്റെ രേഖയോ അല്ല/u);
  assert.match(c.funds, /ബിസിനസിന് മാത്രം.+വേണമെങ്കിൽ/u);
  assert.match(c.fundsHint, /വീട്ടുചെലവിനുള്ള പണം ഉപയോഗിക്കരുത്.+ബിസിനസിന് മാത്രമുള്ള സാങ്കൽപ്പിക പണം.+കടം എടുക്കാനുള്ള ഉപദേശമല്ല/u);
  assert.match(c.fundsUnknown, /അറിയില്ല.*ഒഴിവാക്കാം/u);
  assert.match(c.fundsZero, /₹0.*പണമില്ല/u);
  assert.notEqual(c.fundsUnknown, c.fundsZero);
  assert.match(c.noGap, /അറിയില്ലെങ്കിൽ വ്യത്യാസം കണക്കാക്കില്ല/u);
  assert.match(c.stale, /ഇനിയും ചേർത്തിട്ടില്ല.+കണക്ക് നോക്കുന്നതിനു മുമ്പ്/u);
  assert.match(pinned, /if \(!draft\|\|draft\.status!=="complete"\|\|stale\)return/u);
  assert.match(pinned, /firstCyclePaise[\s\S]{0,110}renderFunds\(\)/u);
});

test("numeric guidance matches the pinned parser, focus associations and reset copy", () => {
  const c = draft.copy;
  assert.match(c.numberQuantityHint, /1 മുതൽ 500.+0–9 അല്ലെങ്കിൽ ൦–൯.+കൂട്ടിക്കലർത്തരുത്/u);
  assert.match(c.numberRupeesHint, /12\.50 അല്ലെങ്കിൽ ൧൨\.൫൦.+കൂട്ടിക്കലർത്തരുത്.+കോമയോ \+, −/u);
  assert.match(c.numberRupees, /999999\.99.+കുത്തിനു ശേഷം പരമാവധി രണ്ട് അക്കം/u);
  assert.match(c.numberSwitch, /ഭാഷ മാറി.+ഈ സംഖ്യ തിരുത്തൂ/u);
  assert.match(c.numberPositive, /പൂജ്യമാണെങ്കിൽ ₹0.+പൂജ്യത്തേക്കാൾ വലിയ തുക/u);
  assert.match(c.clear, /നിർത്തി.*മായ്ക്കൂ/u);
  assert.match(c.cleared, /വിവരങ്ങൾ മായ്ച്ചു/u);
  assert.match(pinned, /input\.setAttribute\("aria-labelledby"/u);
  assert.match(pinned, /input\.setAttribute\("aria-describedby"/u);
  assert.match(pinned, /role:"alert"/u);
  assert.match(pinned, /data-cost-focus/u);

  const parserModule = { exports: {} };
  vm.compileFunction(show(numbersFile), ["module"])(parserModule);
  const { parseQuantity, parseRupees } = parserModule.exports;
  const options = { locale: "ml" };
  assert.equal(parseQuantity("൫൦൦", options).value, 500);
  assert.equal(parseQuantity("൫01", options).status, "invalid");
  for (const example of c.numberRupeesHint.match(/[0-9൦-൯]+\.[0-9൦-൯]+/gu)) {
    assert.equal(parseRupees(example, options).paise, 1250);
  }
  assert.equal(parseRupees("", options).status, "missing");
  assert.equal(parseRupees("൦", options).paise, 0);
  for (const invalid of ["൧2.൫൦", "+12", "1,250", "൧൨.൫൦൦"])
    assert.equal(parseRupees(invalid, options).status, "invalid");
});

test("frozen review export is inert and does not add a picker or enablement signal", () => {
  for (const key of ["unknown-key", "constructor", "__proto__", "en", "title ", null, {}]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  const forbidden = ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"];
  const sandbox = {};
  for (const key of forbidden) Object.defineProperty(sandbox, key, {
    get() { throw new Error("draft touched " + key); },
  });
  vm.runInContext(source, vm.createContext(sandbox));
  const visible = sandbox.BusinessCostViewMalayalamDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(JSON.stringify(visible.fictionalSample), JSON.stringify(draft.fictionalSample));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy) && Object.isFrozen(visible.fictionalSample));
  assert.deepEqual(Object.keys(sandbox), ["BusinessCostViewMalayalamDraft"]);
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.match(pinned, /const localeKeys = \["te","hi","en"\]/u);
  assert.doesNotMatch(pinned, /ml-cost-view\.js|BusinessCostViewMalayalamDraft/u);
});
