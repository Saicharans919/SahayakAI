const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const baseline = "e3db06e84173add4e729f2d411f8b1966588c01a";
const wave9 = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const quoteFile = "frontend/local-quote-preview/app.js";
const markupFile = "frontend/local-quote-preview/index.html";
const parserFile = "frontend/locale-readiness/local-numbers.js";
const repo = path.resolve(__dirname, "..", "..", "..");
const codes = ["ta", "kn", "ml"];
const baseFiles = Object.fromEntries(codes.map(code => [code, "frontend/locale-readiness/drafts/" + code + "-quotes.js"]));
function gitBlob(rev, file) {
  assert.ok([baseline, wave9].includes(rev));
  assert.ok([quoteFile, markupFile, parserFile, ...Object.values(baseFiles)].includes(file));
  return execFileSync("git", ["--no-pager", "cat-file", "blob", rev + ":" + file], {
    cwd: repo, encoding: "utf8",
  });
}
const before = gitBlob(baseline, quoteFile);
const next = gitBlob(wave9, quoteFile);
function pinnedDictionary(script) {
  const match = script.match(/(?:^|\n)const C=(\{[\s\S]*?\n\});\r?\nconst locales=/u);
  assert.ok(match, "review the pinned quote dictionary before updating the draft");
  return vm.runInNewContext("(" + match[1] + ")");
}
const oldTable = pinnedDictionary(before);
const newTable = pinnedDictionary(next);
const filename = path.join(__dirname, "quote-number-deltas.js");
const source = fs.readFileSync(filename, "utf8");
function asCommonJS(script, label) {
  const cjs = { exports: {} };
  vm.compileFunction(script, ["module"], { filename: label })(cjs);
  return cjs.exports;
}
const draft = asCommonJS(source, filename);
const parser = asCommonJS(gitBlob(wave9, parserFile), parserFile);
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const sort = keys => [...keys].sort();

const checks = {
  ta: {
    script: /\p{Script=Tamil}/u, symbols: "௦௧௨௩௪௫௬௭௮௯",
    whole: /முழு எண்/u, oneScript: /ஒரே வகை இலக்கங்களை/u, noMix: /கலந்து எழுதாதீர்கள்/u,
    punctuation: /புள்ளியைப்.+கமா, \+ அல்லது −/u, decimals: /புள்ளிக்குப் பிறகு இரண்டு இலக்கங்கள் வரை/u,
    manual: /மொழி மாறிவிட்டது.+அப்படியே இருக்கிறது.+திருத்திய பிறகு மீண்டும் ஒப்பிடுங்கள்/u,
  },
  kn: {
    script: /\p{Script=Kannada}/u, symbols: "೦೧೨೩೪೫೬೭೮೯",
    whole: /ಪೂರ್ಣ ಸಂಖ್ಯೆ/u, oneScript: /ಒಂದೇ ಬಗೆಯ ಅಂಕೆ/u, noMix: /ಬೆರೆಸಬೇಡಿ/u,
    punctuation: /ಚುಕ್ಕೆ ಹಾಕಿ.+ಕಾಮಾ, \+ ಅಥವಾ −/u, decimals: /ಚುಕ್ಕೆಯ ನಂತರ ಹೆಚ್ಚೆಂದರೆ ಎರಡು ಅಂಕೆಗಳು/u,
    manual: /ಭಾಷೆ ಬದಲಾಗಿದೆ.+ಹಾಗೆಯೇ ಇದೆ.+ತಿದ್ದಿ, ಮತ್ತೆ ಹೋಲಿಸಿ/u,
  },
  ml: {
    script: /\p{Script=Malayalam}/u, symbols: "൦൧൨൩൪൫൬൭൮൯",
    whole: /മുഴുവൻ സംഖ്യ/u, oneScript: /ഒരേ തരം അക്കങ്ങൾ/u, noMix: /കൂട്ടിക്കലർത്തരുത്/u,
    punctuation: /കുത്ത് ഉപയോഗിക്കൂ.+കോമയോ \+, −/u, decimals: /കുത്തിനു ശേഷം പരമാവധി രണ്ട് അക്കം/u,
    manual: /ഭാഷ മാറി.+അതേപടി ഉണ്ട്.+തിരുത്തിയ ശേഷം വീണ്ടും താരതമ്യം ചെയ്യൂ/u,
  },
};

test("all three 5-key dictionaries match the exact Wave 9 additions over the 67-key pin", () => {
  assert.equal(draft.surface, "local-quote-preview");
  assert.equal(draft.scope, "wave9_added_quote_number_copy_only");
  assert.equal(draft.baselineRevision, baseline);
  assert.equal(draft.sourceRevision, wave9);
  assert.equal(draft.sourceFile, quoteFile);
  assert.equal(draft.parserFile, parserFile);
  assert.deepEqual(sort(Object.keys(draft.copies)), sort(codes));
  assert.equal(Object.keys(oldTable).length, 67);
  assert.equal(Object.keys(newTable).length, 72);
  const added = sort(Object.keys(newTable).filter(key => !Object.hasOwn(oldTable, key)));
  assert.deepEqual(added, ["moneyHint", "numberQuantity", "numberRupees", "numberSwitch", "quantityHint"]);
  for (const [key, value] of Object.entries(oldTable)) assert.equal(newTable[key], value, key);
  for (const code of codes) {
    const copy = draft.copies[code];
    const oldDraft = readCopy(gitBlob(wave9, baseFiles[code]), true);
    assert.deepEqual(sort(Object.keys(oldDraft)), sort(Object.keys(oldTable)), code);
    assert.equal(Object.keys(oldDraft).length, 67, code);
    assert.deepEqual(sort(Object.keys(copy)), added, code);
    assert.deepEqual(sort(Object.keys({ ...oldDraft, ...copy })), sort(Object.keys(newTable)), code);
    for (const [key, value] of Object.entries(copy)) {
      assert.ok(value.trim() && checks[code].script.test(value), code + "/" + key);
      assert.doesNotMatch(value, placeholder, code + "/" + key);
      assert.doesNotMatch(value, /[A-Za-z]/u, code + "/" + key);
      assert.ok(!newTable[key].split("|").includes(value), code + "/" + key);
      assert.deepEqual(draft.lookup(code, key), { status: "draft_text", text: value });
    }
  }
});

for (const code of codes) {
  test(code + " hints and errors describe the pinned parser's digit scripts, amount and quantity limits", () => {
    const c = draft.copies[code];
    const { symbols, whole, oneScript, noMix, punctuation, decimals, manual } = checks[code];
    const options = { locale: code };
    const local = raw => raw.replace(/[0-9]/gu, digit => symbols[+digit]);
    assert.equal(parser.localeDigits[code].zero, symbols.codePointAt(0));
    assert.match(c.quantityHint, whole);
    assert.ok(c.quantityHint.includes("0–9") && c.quantityHint.includes(symbols[0] + "–" + symbols[9]));
    assert.match(c.quantityHint, /\b1\b.*\b500\b/u);
    assert.match(c.quantityHint, noMix);
    assert.match(c.numberQuantity, whole);
    assert.match(c.numberQuantity, oneScript);
    assert.match(c.numberQuantity, /\b1\b.*\b500\b/u);
    assert.match(c.moneyHint, oneScript);
    assert.match(c.moneyHint, punctuation);
    const numericExamples = c.moneyHint.match(/\p{Decimal_Number}+\.\p{Decimal_Number}+/gu);
    assert.deepEqual(numericExamples, ["12.50", local("12.50")]);
    for (const example of numericExamples) assert.equal(parser.parseRupees(example, options).paise, 1250);
    assert.match(c.numberRupees, /999999\.99/u);
    assert.match(c.numberRupees, decimals);
    assert.match(c.numberSwitch, manual);
    for (const format of [String, local]) {
      assert.equal(parser.parseQuantity(format("1"), options).value, 1);
      assert.equal(parser.parseQuantity(format("500"), options).value, 500);
      assert.equal(parser.parseRupees(format("999999.99"), options).paise, 99999999);
      assert.equal(parser.parseRupees(format("0"), options).paise, 0);
      for (const badQty of ["0", "501", "1.0"]) assert.equal(parser.parseQuantity(format(badQty), options).status, "invalid");
      for (const badAmount of ["1000000", "12.005", ".5", "12.", "1,250", "1 250", "12,50", "12\uFF0E50", "+12", "-12", "−12", "₹12", "12 "])
        assert.equal(parser.parseRupees(format(badAmount), options).status, "invalid", format(badAmount));
    }
    assert.equal(parser.parseRupees("", options).status, "missing");
    assert.equal(parser.parseRupees(local("1") + "2.50", options).reason, "mixed_digit_scripts");
    assert.equal(parser.parseQuantity("1" + local("0"), options).reason, "mixed_digit_scripts");
    for (const other of codes.filter(other => other !== code)) {
      assert.equal(parser.parseQuantity(checks[other].symbols[1], options).status, "invalid");
    }
  });
}

test("pinned quote view ties feedback to the field and holds raw invalid input until it is edited", () => {
  assert.match(next, /id\+'-number-hint', errorId=id\+'-number-error'/u);
  assert.match(next, /aria-describedby="\x27\+desc/u);
  assert.match(next, /role="alert"/u);
  assert.match(next, /numberHolds\.get\(id\)===raw\)return \{value:null,problem:'numberSwitch'\}/u);
  assert.match(next, /function setLanguage\(value\)\{\r?\n saveForm\(\);[\s\S]*?raw!==''&&\(parseNumber\(kind,raw\)\.status==='invalid'\|\|parseNumber\(kind,raw,next\)\.status==='invalid'\)\)\s*s\.numberHolds\.set\(id,raw\);/u);
  assert.match(next, /document\.addEventListener\('input',e=>\{\s+if\(e\.target\.hasAttribute\('data-quote-number'\)\)\{\s+const id=e\.target\.id;\s+s\.numberHolds\.delete\(id\);delete s\.numberIssues\[id\];/u);
  assert.match(next, /numberInput\(id,key,value,'rupees'\)/u);
  assert.match(next, /new Intl\.NumberFormat\('en-IN'/u);
});

test("strict review-only export is inert and the pinned language picker stays unchanged", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const visible = sandbox.QuoteNumberDeltaDrafts;
  assert.deepEqual(Object.keys(sandbox), ["QuoteNumberDeltaDrafts"]);
  assert.equal(JSON.stringify(visible.copies), JSON.stringify(draft.copies));
  assert.equal(visible.status, "unreviewed_copy_delta");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copies));
  for (const code of codes) assert.ok(Object.isFrozen(visible.copies[code]));
  for (const code of ["te", "hi", "en", "TA", "kn-IN", "__proto__", "constructor", {}, null])
    assert.deepEqual(draft.lookup(code, "moneyHint"), { status: "unavailable", text: null });
  for (const key of ["charges", "f_tax", "numberHint", "constructor", "__proto__", {}, null])
    assert.deepEqual(draft.lookup("ml", key), { status: "unavailable", text: null });
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(visible, key), false);
  assert.match(next, /const locales=\['te','hi','en'\]/u);
  assert.doesNotMatch(gitBlob(wave9, markupFile), /quote-number-deltas\.js|<option\s+value="(?:ta|kn|ml)"/u);
});
