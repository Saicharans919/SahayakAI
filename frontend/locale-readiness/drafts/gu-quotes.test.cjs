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
  assert.ok([appPath, htmlPath, parserPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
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
const file = path.join(__dirname, "gu-quotes.js");
const source = fs.readFileSync(file, "utf8");
const gu = evaluateCommonJS(source, file);
const parser = evaluateCommonJS(pinned(parserPath), parserPath);
const gujarati = /\p{Script=Gujarati}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const sort = keys => [...keys].sort();

test("72 exact pinned keys, all 13 rejection reasons and 5 number labels have deliberate Gujarati text", () => {
  assert.equal(gu.locale, "gu");
  assert.equal(gu.localeName, "ગુજરાતી");
  assert.equal(gu.surface, "local-quote-preview");
  assert.equal(gu.scope, "wave9_standalone_quote_copy_only");
  assert.equal(gu.status, "unreviewed_copy_draft");
  assert.equal(gu.sourceRevision, revision);
  assert.equal(gu.sourceFile, appPath);
  assert.equal(gu.markupFile, htmlPath);
  assert.equal(gu.parserFile, parserPath);
  assert.equal(Object.keys(original).length, 72);
  assert.deepEqual(sort(Object.keys(gu.copy)), sort(Object.keys(original)));
  assert.deepEqual(sort(Object.keys(gu.copy).filter(key => key.startsWith("f_"))), [
    "f_channel", "f_date", "f_destination", "f_expired", "f_future", "f_origin", "f_price", "f_quantity",
    "f_spec", "f_tax", "f_transport", "f_unavailable", "f_unit",
  ]);
  const numberLabels = ["quantityHint", "moneyHint", "numberQuantity", "numberRupees", "numberSwitch"];
  for (const key of numberLabels) assert.ok(Object.hasOwn(gu.copy, key), key);
  for (const [key, variants] of Object.entries(original)) {
    const value = gu.copy[key];
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim() && gujarati.test(value), key);
    assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => gujarati.test(char)), key);
    assert.doesNotMatch(value, placeholder, key);
    assert.ok(!variants.split("|").includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(gu.lookup(key), { status: "draft_text", text: value });
  }
});

test("pinned sample, order units, both quote rows, dynamic labels and no-script/static heading stay in scope", () => {
  const c = gu.copy;
  assert.match(html, /<title>SahayakAI \| Local quote preview<\/title>/u);
  assert.match(html, /<noscript>[\s\S]+JavaScript[\s\S]+<\/noscript>/u);
  assert.match(html, /src="\.\.\/locale-readiness\/local-numbers\.js"/u);
  assert.equal(gu.staticCopy.brand, "SahayakAI");
  assert.match(gu.staticCopy.documentTitle, /સ્થાનિક ભાવપત્રકો સરખાવવાની પ્રેક્ટિસ/u);
  assert.match(gu.staticCopy.noScript, /JavaScript ચાલુ હોવું/u);
  assert.match(c.container250, /ઢાંકણવાળો.*250 મિ\.લી\./u);
  assert.match(c.container500, /ઢાંકણવાળો.*500 મિ\.લી\./u);
  assert.match(c.label40, /40 મિ\.મી\..+સફેદ કાગળનું લેબલ/u);
  assert.match(c.item, /એક નંગ/u);
  assert.match(c.pack, /25 નંગનું પૅક/u);
  assert.match(c.quantity, /નંગ કે પૅક/u);
  assert.match(c.price, /એક નંગ કે પૅકનો ભાવ \(₹\)/u);
  assert.match(app, /specs=\['container250','container500','label40'\], units=\['item','pack'\]/u);
  assert.match(app, /renderQuote\('a'\)\+renderQuote\('b'\)/u);
  assert.match(app, /s\.a=\{\.\.\.base,price:pack\?'200':'8'\};/u);
  assert.match(app, /s\.b=\{\.\.\.base,origin:k\.destination==='gachibowli'\?'markapur':'gachibowli',price:pack\?'175':'7',transport:'extra','transport-extra':'20'\};/u);
  assert.match(c.sample, /કલ્પિત ભાવપત્રકો ભરો/u);
  assert.match(c.reset, /વિગતો ભૂંસો/u);
  assert.match(c.venueA, /પહેલું ભાવપત્રક/u);
  assert.match(c.venueB, /બીજું ભાવપત્રક/u);
  assert.match(c.compare, /સરખાવો/u);
});

test("comparable quotes preserve scope, dates, whole-quantity charges, unknown versus zero and fictional boundaries", () => {
  const c = gu.copy;
  assert.notEqual(c.origin, c.destination);
  assert.match(c.origin, /જ્યાંથી મોકલાશે/u);
  assert.match(c.destination, /પહોંચાડવાનો વિસ્તાર/u);
  assert.match(c.lead, /વસ્તુ, માત્રા અને માલ પહોંચાડવાની જગ્યા સરખી હોય તો જ.+કર અને પહોંચાડવાનો ખર્ચ/u);
  assert.match(c.introHelp, /વસ્તુ, એની માત્રા અને એને ક્યાં પહોંચાડવાની.+બંને ભાવપત્રકો આ શરતો સાથે મેળ ખાતાં/u);
  assert.match(c.f_unit, /એક નંગનો છે કે પૅકનો/u);
  assert.match(c.f_quantity, /જે માત્રા માટે ભાવ આપ્યો છે એ મેળ ખાતી નથી/u);
  assert.match(c.contextDate, /કઈ તારીખને ધ્યાનમાં રાખીને સરખાવવું/u);
  assert.match(c.observed, /ભાવ જણાવ્યાની તારીખ/u);
  assert.match(c.valid, /ભાવ માન્ય હોય એ છેલ્લી તારીખ/u);
  assert.match(c.f_date, /છેલ્લી તારીખ ભાવ જણાવ્યાની તારીખ પહેલાં ન હોવી જોઈએ/u);
  assert.match(c.f_expired, /સરખામણીની તારીખ પહેલાં.+મુદત પૂરી થઈ ગઈ/u);
  assert.match(c.f_future, /સરખામણીની તારીખ પછી/u);
  assert.match(c.taxAdd, /આખી માત્રા માટેનો કુલ કર/u);
  assert.match(c.transportAdd, /આખી માત્રા પહોંચાડવાનો કુલ ખર્ચ/u);
  assert.match(c.charges, /એક નંગ માટે નહીં.+આખી માત્રા માટેની રકમ.+શૂન્ય હોય તો જ 0.+ખબર ન હોય તો ખાલી રહેવા દો/u);
  assert.match(c.unknown, /હજી ખબર નથી/u);
  assert.doesNotMatch(c.unknown, /૦|0|શૂન્ય/u);
  assert.match(c.empty, /કુલ રકમ નહીં દેખાય/u);
  assert.match(c.matchedHelp, /કર અને પહોંચાડવાનો ખર્ચ સામેલ છે.+ભલામણ નથી/u);
  assert.match(c.policy, /સાચા બજારભાવ નથી.+સંપર્કની માહિતી લેવાતી નથી.+મોકલવામાં આવતું નથી, ખરીદાતું નથી.+પૈસા પણ ચૂકવાતા નથી/u);
  assert.match(app, /if\(q\.valid<ctx\.asOf\)problems\.push\('expired'\)/u);
  assert.match(app, /if\(q\.observed>ctx\.asOf\)problems\.push\('future'\)/u);
  assert.match(app, /values\[c\+'-extra'\]===null/u);
});

test("Gujarati hints match both allowed digit forms and strict pinned rupee and quantity limits", () => {
  const c = gu.copy;
  const options = { locale: "gu" };
  assert.equal(parser.localeDigits.gu.zero, "૦".codePointAt(0));
  assert.match(c.quantityHint, /1 થી 500.+પૂર્ણ સંખ્યા.+0–9 અથવા ૦–૯.+ભેળવશો નહીં/u);
  assert.match(c.numberQuantity, /1 થી 500.+પૂર્ણ સંખ્યા.+એક જ પ્રકારના અંકોમાં/u);
  assert.match(c.moneyHint, /દશાંશ માટે બિંદુ.+એક જ પ્રકારના અંક.+વચ્ચે ખાલી જગ્યા, કૉમા, \+ કે − ન નાખો/u);
  assert.match(c.numberRupees, /999999\.99.+બિંદુ પછી વધુમાં વધુ બે અંક/u);
  const examples = c.moneyHint.match(/\p{Decimal_Number}+\.\p{Decimal_Number}+/gu);
  assert.deepEqual(examples, ["12.50", "૧૨.૫૦"]);
  for (const input of examples) assert.equal(parser.parseRupees(input, options).paise, 1250);
  for (const input of ["500", "૫૦૦"]) assert.equal(parser.parseQuantity(input, options).value, 500);
  for (const input of ["0", "૫૦૧", "૧.૦", "૧0", "൧൦", "१०"]) assert.equal(parser.parseQuantity(input, options).status, "invalid", input);
  assert.equal(parser.parseRupees("", options).status, "missing");
  assert.equal(parser.parseRupees("૦", options).paise, 0);
  assert.equal(parser.parseRupees("૯૯૯૯૯૯.૯૯", options).paise, 99999999);
  for (const input of ["૧૨,૫૦", "૧.૦૦૦", "૧૨．૫૦", "૧,૨૫૦", "૧ ૨૫૦", "1૨.50", "+૧૨", "−12", "₹12", "૧૦૦૦૦૦૦"])
    assert.equal(parser.parseRupees(input, options).status, "invalid", input);
});

test("the correction copy covers held invalid numbers, associated hints, focus and reset at the pin", () => {
  const c = gu.copy;
  assert.match(c.numberSwitch, /ભાષા બદલાઈ છે.+સંખ્યા એવી જ છે.+સુધારીને ફરી સરખાવો/u);
  assert.match(c.notCurrent, /વિગતો બદલાઈ છે.+ફરી સરખાવો/u);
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
  const draft = sandbox.OpenBusinessGujaratiQuotesDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessGujaratiQuotesDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(gu.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  for (const key of ["scope", "evidenceOpen", "funds", "title ", "__proto__", "constructor", "gu", "en", null, []])
    assert.deepEqual(gu.lookup(key), { status: "unavailable", text: null });
  assert.match(app, /const locales=\['te','hi','en'\]/u);
  assert.doesNotMatch(html, /drafts\/gu-quotes\.js|<option\s+value="gu"/u);
  assert.doesNotMatch(app, /OpenBusinessGujaratiQuotesDraft/u);
});
