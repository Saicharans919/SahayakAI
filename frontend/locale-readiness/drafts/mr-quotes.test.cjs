"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const appPath = "frontend/local-quote-preview/app.js";
const htmlPath = "frontend/local-quote-preview/index.html";
const parserPath = "frontend/locale-readiness/local-numbers.js";
const repo = path.resolve(__dirname, "..", "..", "..");
function pinned(file) {
  assert.ok([appPath, htmlPath, parserPath].includes(file));
  return execFileSync("git", ["--no-pager", "cat-file", "blob", revision + ":" + file], {
    cwd: repo, encoding: "utf8",
  });
}
function evaluateCommonJS(source, filename) {
  const cjs = { exports: {} };
  vm.compileFunction(source, ["module"], { filename })(cjs);
  return cjs.exports;
}
const app = pinned(appPath);
const html = pinned(htmlPath);
const dictionary = app.match(/(?:^|\n)const C=(\{[\s\S]*?\n\});\r?\nconst locales=/u);
assert.ok(dictionary, "review the pinned quote copy before updating the draft");
const original = vm.runInNewContext("(" + dictionary[1] + ")");
const file = path.join(__dirname, "mr-quotes.js");
const source = fs.readFileSync(file, "utf8");
const mr = evaluateCommonJS(source, file);
const parser = evaluateCommonJS(pinned(parserPath), parserPath);
const devanagari = /\p{Script=Devanagari}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const sort = keys => [...keys].sort();

test("72 exact pinned keys, all 13 rejection reasons and 5 number labels have deliberate Marathi text", () => {
  assert.equal(mr.locale, "mr");
  assert.equal(mr.localeName, "मराठी");
  assert.equal(mr.surface, "local-quote-preview");
  assert.equal(mr.scope, "wave9_standalone_quote_copy_only");
  assert.equal(mr.status, "unreviewed_copy_draft");
  assert.equal(mr.sourceRevision, revision);
  assert.equal(mr.sourceFile, appPath);
  assert.equal(mr.markupFile, htmlPath);
  assert.equal(mr.parserFile, parserPath);
  assert.equal(Object.keys(original).length, 72);
  assert.deepEqual(sort(Object.keys(mr.copy)), sort(Object.keys(original)));
  assert.deepEqual(sort(Object.keys(mr.copy).filter(key => key.startsWith("f_"))), [
    "f_channel", "f_date", "f_destination", "f_expired", "f_future", "f_origin", "f_price", "f_quantity",
    "f_spec", "f_tax", "f_transport", "f_unavailable", "f_unit",
  ]);
  const numberLabels = ["quantityHint", "moneyHint", "numberQuantity", "numberRupees", "numberSwitch"];
  for (const key of numberLabels) assert.ok(Object.hasOwn(mr.copy, key), key);
  // These conventional Marathi forms are written the same way in pinned Hindi.
  // No other Hindi or other-locale source text is copied by the draft.
  const shared = { lang: "भाषा", tax: "कर", gachibowli: "गच्चीबौली" };
  for (const [key, variants] of Object.entries(original)) {
    const value = mr.copy[key];
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim() && devanagari.test(value), key);
    assert.doesNotMatch(value, /[A-Za-z]/u, key);
    assert.doesNotMatch(value, placeholder, key);
    if (Object.hasOwn(shared, key)) assert.equal(value, shared[key]);
    else assert.ok(!variants.split("|").includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(mr.lookup(key), { status: "draft_text", text: value });
  }
});

test("pinned sample, order units, both quote rows, dynamic labels and no-script/static heading stay in scope", () => {
  const c = mr.copy;
  assert.match(html, /<title>SahayakAI \| Local quote preview<\/title>/u);
  assert.match(html, /<noscript>[\s\S]+JavaScript[\s\S]+<\/noscript>/u);
  assert.match(html, /src="\.\.\/locale-readiness\/local-numbers\.js"/u);
  assert.equal(mr.staticCopy.brand, "SahayakAI");
  assert.match(mr.staticCopy.documentTitle, /स्थानिक दरपत्रकांची तुलना/u);
  assert.match(mr.staticCopy.noScript, /JavaScript चालू असणं/u);
  assert.match(c.container250, /झाकण.*250 मि\.ली\./u);
  assert.match(c.container500, /झाकण.*500 मि\.ली\./u);
  assert.match(c.label40, /40 मि\.मी\..+पांढरं कागदी लेबल/u);
  assert.match(c.item, /एक वस्तू/u);
  assert.match(c.pack, /25 वस्तूंचा पॅक/u);
  assert.match(c.quantity, /नग किंवा पॅक/u);
  assert.match(c.price, /एका नगाची किंवा पॅकची किंमत \(₹\)/u);
  assert.match(app, /specs=\['container250','container500','label40'\], units=\['item','pack'\]/u);
  assert.match(app, /renderQuote\('a'\)\+renderQuote\('b'\)/u);
  assert.match(app, /s\.a=\{\.\.\.base,price:pack\?'200':'8'\};/u);
  assert.match(app, /s\.b=\{\.\.\.base,origin:k\.destination==='gachibowli'\?'markapur':'gachibowli',price:pack\?'175':'7',transport:'extra','transport-extra':'20'\};/u);
  assert.match(c.sample, /काल्पनिक दरपत्रकं भरा/u);
  assert.match(c.reset, /तपशील मिटवा/u);
  assert.match(c.venueA, /पहिलं दरपत्रक/u);
  assert.match(c.venueB, /दुसरं दरपत्रक/u);
  assert.match(c.compare, /तुलना करा/u);
});

test("comparable quotes preserve scope, dates, whole-quantity charges, unknown versus zero and fictional boundaries", () => {
  const c = mr.copy;
  assert.notEqual(c.origin, c.destination);
  assert.match(c.origin, /जिथून निघेल/u);
  assert.match(c.destination, /पोचवायचा भाग/u);
  assert.match(c.lead, /वस्तू, प्रमाण आणि पोचवायचं ठिकाण सारखं असेल तरच.+कर आणि वाहतुकीचा खर्च/u);
  assert.match(c.introHelp, /वस्तू, तिचं प्रमाण आणि ती कुठे पोचवायची.+दोन्ही दरपत्रकं.+अटींना जुळली/u);
  assert.match(c.f_unit, /नग आहे की पॅक/u);
  assert.match(c.f_quantity, /दर सांगितला आहे ते जुळत नाही/u);
  assert.match(c.contextDate, /कोणत्या तारखेच्या हिशेबाने तुलना/u);
  assert.match(c.observed, /सांगितल्याची तारीख/u);
  assert.match(c.valid, /लागू असण्याची शेवटची तारीख/u);
  assert.match(c.f_date, /शेवटची तारीख पहिल्या तारखेआधी नसावी/u);
  assert.match(c.f_expired, /तुलनेच्या तारखेआधी.+मुदत संपली/u);
  assert.match(c.f_future, /तुलनेच्या तारखेनंतर/u);
  assert.match(c.taxAdd, /पूर्ण प्रमाणासाठी एकूण कर/u);
  assert.match(c.transportAdd, /पूर्ण प्रमाणासाठी वाहतुकीचा एकूण खर्च/u);
  assert.match(c.charges, /एका नगासाठी नव्हे.+पूर्ण प्रमाणासाठी.+शून्य असेल तरच 0.+माहीत नसेल तर तशीच राहू द्या/u);
  assert.match(c.unknown, /अजून माहीत नाही/u);
  assert.doesNotMatch(c.unknown, /०|0|शून्य/u);
  assert.match(c.empty, /एकूण रक्कम दिसणार नाही/u);
  assert.match(c.matchedHelp, /कर आणि वाहतुकीचा खर्च धरला आहे.+शिफारस नाही/u);
  assert.match(c.policy, /खरे बाजारभाव नाहीत.+संपर्काची माहिती घेतली जात नाही.+पाठवलं किंवा विकत घेतलं जात नाही.+पैसेही दिले जात नाहीत/u);
  assert.match(app, /if\(q\.valid<ctx\.asOf\)problems\.push\('expired'\)/u);
  assert.match(app, /if\(q\.observed>ctx\.asOf\)problems\.push\('future'\)/u);
  assert.match(app, /values\[c\+'-extra'\]===null/u);
});

test("Marathi hints match both allowed digit forms and strict pinned rupee and quantity limits", () => {
  const c = mr.copy;
  const options = { locale: "mr" };
  assert.equal(parser.localeDigits.mr.zero, "०".codePointAt(0));
  assert.match(c.quantityHint, /1 ते 500.+पूर्ण संख्या.+0–9 किंवा ०–९.+मिसळू नका/u);
  assert.match(c.numberQuantity, /1 ते 500.+पूर्ण संख्या.+एकाच प्रकारच्या अंकांत/u);
  assert.match(c.moneyHint, /दशांशासाठी बिंदू.+एकाच प्रकारचे अंक.+मध्ये जागा, स्वल्पविराम, \+ किंवा − नको/u);
  assert.match(c.numberRupees, /999999\.99.+बिंदूनंतर जास्तीत जास्त दोन अंक/u);
  const examples = c.moneyHint.match(/\p{Decimal_Number}+\.\p{Decimal_Number}+/gu);
  assert.deepEqual(examples, ["12.50", "१२.५०"]);
  for (const input of examples) assert.equal(parser.parseRupees(input, options).paise, 1250);
  for (const input of ["500", "५००"]) assert.equal(parser.parseQuantity(input, options).value, 500);
  for (const input of ["0", "५०१", "१.०", "१0", "൧൦"]) assert.equal(parser.parseQuantity(input, options).status, "invalid", input);
  assert.equal(parser.parseRupees("", options).status, "missing");
  assert.equal(parser.parseRupees("०", options).paise, 0);
  assert.equal(parser.parseRupees("९९९९९९.९९", options).paise, 99999999);
  for (const input of ["१२,५०", "१.०००", "१२．५०", "१,२५०", "१ २५०", "1२.50", "+१२", "−12", "₹12", "१००००००"])
    assert.equal(parser.parseRupees(input, options).status, "invalid", input);
});

test("the correction copy covers held invalid numbers, associated hints, focus and reset at the pin", () => {
  const c = mr.copy;
  assert.match(c.numberSwitch, /भाषा बदलली.+संख्या तशीच आहे.+दुरुस्त करून पुन्हा तुलना करा/u);
  assert.match(c.notCurrent, /तपशील बदलले आहेत.+पुन्हा तुलना करा/u);
  assert.match(app, /numberHolds\.get\(id\)===raw\)return \{value:null,problem:'numberSwitch'\}/u);
  assert.match(app, /raw!==''&&\(parseNumber\(kind,raw\)\.status==='invalid'\|\|parseNumber\(kind,raw,next\)\.status==='invalid'\)\)\s*s\.numberHolds\.set\(id,raw\)/u);
  assert.match(app, /aria-describedby="\x27\+desc/u);
  assert.match(app, /data-quote-number-error/u);
  assert.match(app, /render\('destination'\);return/u);
  assert.match(app, /data-comparison="\x27\+status[^;]+role="status" aria-live="polite"/u);
});

test("inert classic draft has no other language, fallback, release flag or picker integration", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"])
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  vm.runInContext(source, vm.createContext(sandbox));
  const draft = sandbox.OpenBusinessMarathiQuotesDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessMarathiQuotesDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(mr.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["scope", "evidenceOpen", "funds", "title ", "__proto__", "constructor", "mr", "en", null, []])
    assert.deepEqual(mr.lookup(key), { status: "unavailable", text: null });
  assert.match(app, /const locales=\['te','hi','en'\]/u);
  assert.doesNotMatch(html, /drafts\/mr-quotes\.js|<option\s+value="mr"/u);
  assert.doesNotMatch(app, /OpenBusinessMarathiQuotesDraft/u);
});
