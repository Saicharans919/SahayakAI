"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const appPath = "frontend/local-quote-preview/app.js";
const htmlPath = "frontend/local-quote-preview/index.html";
const parserPath = "frontend/locale-readiness/local-numbers.js";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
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
function pinned(file) {
  assert.ok([appPath, htmlPath, parserPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function cjs(source, filename) {
  const mod = { exports: {} };
  vm.compileFunction(source, ["module"], { filename })(mod);
  return mod.exports;
}

const app = pinned(appPath);
const html = pinned(htmlPath);
const dictionary = app.match(/(?:^|\n)const C=(\{[\s\S]*?\n\});\r?\nconst locales=/u);
assert.ok(dictionary, "review the pinned quote copy before updating the draft");
const original = readCopy("const copy = " + dictionary[1] + ";", true);
const file = path.join(__dirname, "bn-quotes.js");
const source = fs.readFileSync(file, "utf8");
const bn = cjs(source, file);
// Execute only the pinned, self-contained numeric entry helper, not the quote UI.
const parser = cjs(pinned(parserPath), parserPath);
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;
const sort = (keys) => [...keys].sort();

test("all 72 pinned quote keys, 13 rejection reasons and 5 number labels are localized without fallback", () => {
  assert.equal(bn.locale, "bn");
  assert.equal(bn.localeName, "বাংলা");
  assert.equal(bn.surface, "local-quote-preview");
  assert.equal(bn.scope, "wave9_standalone_quote_copy_only");
  assert.equal(bn.status, "unreviewed_copy_draft");
  assert.equal(bn.sourceRevision, revision);
  assert.equal(bn.sourceFile, appPath);
  assert.equal(bn.markupFile, htmlPath);
  assert.equal(bn.parserFile, parserPath);
  const keys = sort(Object.keys(original));
  assert.equal(keys.length, 72);
  assert.deepEqual(sort(Object.keys(bn.copy)), keys);
  assert.deepEqual(sort(Object.keys(readCopy(source, true))), keys);
  assert.deepEqual(keys.filter((key) => key.startsWith("f_")), [
    "f_channel", "f_date", "f_destination", "f_expired", "f_future", "f_origin", "f_price", "f_quantity",
    "f_spec", "f_tax", "f_transport", "f_unavailable", "f_unit",
  ]);
  for (const key of ["quantityHint", "moneyHint", "numberQuantity", "numberRupees", "numberSwitch"]) {
    assert.ok(Object.hasOwn(bn.copy, key), key);
  }
  for (const [key, variants] of Object.entries(original)) {
    const value = bn.copy[key];
    assert.equal(typeof value, "string", key);
    assert.match(value.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, key);
    assert.doesNotMatch(value, junk, key);
    assert.ok(!variants.split("|").includes(value), "Unexpected fallback at " + key);
    assert.deepEqual(bn.lookup(key), { status: "draft_text", text: value });
  }
});

test("both quote groups, exact examples and static title/no-JS strings are pinned", () => {
  const c = bn.copy;
  assert.match(html, /<title>SahayakAI \| Local quote preview<\/title>/u);
  assert.match(html, /<noscript>[\s\S]+JavaScript[\s\S]+<\/noscript>/u);
  assert.match(html, /src="\.\.\/locale-readiness\/local-numbers\.js"/u);
  assert.equal(bn.staticCopy.brand, "SahayakAI");
  assert.equal(bn.staticCopy.documentTitle, "SahayakAI | স্থানীয় লিখিত দর তুলনার অনুশীলন");
  assert.match(bn.staticCopy.noScript, /JavaScript চালু থাকতে হবে/u);
  assert.match(c.container250, /ঢাকনাসহ ২৫০ মিলিলিটারের/u);
  assert.match(c.container500, /ঢাকনাসহ ৫০০ মিলিলিটারের/u);
  assert.match(c.label40, /৪০ মিলিমিটারের সাদা কাগজের লেবেল/u);
  assert.match(c.item, /একটা জিনিস/u);
  assert.match(c.pack, /২৫টা জিনিসের প্যাক/u);
  assert.match(c.quantity, /জিনিস বা প্যাক/u);
  assert.match(c.price, /একটা জিনিস বা প্যাকের দাম \(₹\)/u);
  assert.match(app, /specs=\['container250','container500','label40'\], units=\['item','pack'\]/u);
  assert.match(app, /renderQuote\('a'\)\+renderQuote\('b'\)/u);
  assert.match(app, /s\.a=\{\.\.\.base,price:pack\?'200':'8'\};/u);
  assert.match(app, /s\.b=\{\.\.\.base,origin:k\.destination==='gachibowli'\?'markapur':'gachibowli',price:pack\?'175':'7',transport:'extra','transport-extra':'20'\};/u);
  assert.match(c.sample, /কল্পিত লিখিত দর/u);
  assert.match(c.reset, /লেখা মুছুন/u);
  assert.equal(c.venueA, "প্রথম লিখিত দর");
  assert.equal(c.venueB, "দ্বিতীয় লিখিত দর");
  assert.match(c.compare, /লিখিত দর তুলনা করুন/u);
});

test("exact delivery scope, date window and whole-quantity fees remain explicit, with unknown never zero", () => {
  const c = bn.copy;
  assert.notEqual(c.origin, c.destination);
  assert.match(c.origin, /এলাকা থেকে জিনিস পাঠানো হবে/u);
  assert.match(c.destination, /এলাকায় জিনিস পৌঁছাবে/u);
  assert.match(c.lead, /একই জিনিস, একই একক ও পরিমাণ.+পৌঁছানোর একই এলাকা.+কর আর পৌঁছানোর খরচ/u);
  assert.match(c.introHelp, /কোন জিনিস, কতটা.+কোন এলাকায় পৌঁছাতে হবে.+দুটো লিখিত দরেই এই শর্তগুলো মিলতে হবে/u);
  assert.match(c.f_unit, /দামের একক মিলছে না.+একটা জিনিসের দাম, না একটা প্যাকের দাম/u);
  assert.match(c.f_quantity, /যে পরিমাণের জন্য দর বলা হয়েছে, তা মিলছে না/u);
  assert.match(c.f_channel, /কেনার ধরন মিলছে না/u);
  assert.match(c.contextDate, /কোন তারিখ ধরে তুলনা করবেন/u);
  assert.match(c.observed, /যে তারিখে দর জানানো হয়েছে/u);
  assert.match(c.valid, /যে তারিখ পর্যন্ত চলবে/u);
  assert.match(c.f_date, /শেষ তারিখ যেন প্রথম তারিখের আগে না হয়/u);
  assert.match(c.f_expired, /তুলনার তারিখের আগেই.+মেয়াদ শেষ/u);
  assert.match(c.f_future, /তুলনার তারিখের পরে জানানো হয়েছে/u);
  assert.match(c.taxAdd, /পুরো পরিমাণের জন্য মোট কর/u);
  assert.match(c.transportAdd, /পুরো পরিমাণ পৌঁছানোর মোট খরচ/u);
  assert.match(c.charges, /পুরো পরিমাণের.+একটা জিনিস বা প্যাকের খরচ নয়.+শূন্য হলে তবেই 0 বা ০/u);
  assert.equal(c.unknown, "এখনও জানা নেই");
  assert.doesNotMatch(c.unknown, /₹|0|০|শূন্য/u);
  assert.match(c.empty, /তার আগে কোনো মোট দাম দেখানো হবে না/u);
  assert.match(c.noMatch, /সব শর্ত জানা না থাকলে কম দাম কোনটা, তা দেখানো হবে না/u);
  assert.match(c.matchedHelp, /কর আর পৌঁছানোর খরচ ধরা আছে.+কেনার পরামর্শ নয়/u);
  assert.match(c.confirm, /ওই এলাকায় পৌঁছাতে.+কর আর পৌঁছানোর খরচ.+দর কত দিন পর্যন্ত থাকবে/u);
  assert.match(c.policy, /আসল বাজারদর নয়.+নাম বা যোগাযোগের তথ্য নেওয়া হয় না.+কিছু পাঠানো বা কেনা হয় না.+মুছে যাবে/u);
  assert.match(app, /if\(q\.valid<ctx\.asOf\)problems\.push\('expired'\)/u);
  assert.match(app, /if\(q\.observed>ctx\.asOf\)problems\.push\('future'\)/u);
  assert.match(app, /values\[c\+'-extra'\]===null/u);
});

test("Bengali or ASCII only, literal decimal dot and exact pinned quantity and money bounds", () => {
  const c = bn.copy;
  const options = { locale: "bn" };
  assert.equal(parser.localeDigits.bn.numberingSystem, "beng");
  assert.equal(parser.localeDigits.bn.zero, "০".codePointAt(0));
  assert.match(c.quantityHint, /১ থেকে ৫০০ পর্যন্ত পূর্ণ সংখ্যা.+শুধু 0–9 বা শুধু ০–৯.+মেশাবেন না/u);
  assert.match(c.numberQuantity, /১ থেকে ৫০০ পর্যন্ত.+পূর্ণ সংখ্যা.+এক ধরনের অঙ্ক/u);
  assert.match(c.moneyHint, /বিন্দু \(\.\).+শুধু 0–9 বা শুধু ০–৯.+মেশাবেন না.+কমা, ফাঁক, ₹, \+ বা − দেবেন না/u);
  assert.match(c.numberRupees, /999999\.99.+বিন্দুর পরে দুটির বেশি অঙ্ক দেবেন না/u);
  assert.match(c.invalidContext, /তুলনার তারিখ.+১ থেকে ৫০০/u);
  const examples = c.moneyHint.match(/\p{Decimal_Number}+\.\p{Decimal_Number}+/gu);
  assert.deepEqual(examples, ["12.50", "১২.৫০"]);
  for (const input of examples) assert.equal(parser.parseRupees(input, options).paise, 1250);
  for (const input of ["500", "৫০০"]) assert.equal(parser.parseQuantity(input, options).value, 500);
  for (const input of ["1", "১"]) assert.equal(parser.parseQuantity(input, options).value, 1);
  for (const input of ["0", "০", "৫০১", "১.১", "১0", "१२", "۵۰۰"]) {
    assert.equal(parser.parseQuantity(input, options).status, "invalid", input);
  }
  assert.equal(parser.parseRupees("", options).status, "missing");
  assert.equal(parser.parseRupees("০", options).paise, 0);
  assert.equal(parser.parseRupees("৯৯৯৯৯৯.৯৯", options).paise, 99999999);
  for (const input of ["১২,৫০", "১.২৩৪", "১২٫৫০", "১২．৫০", "১,০০০", "১ ০০০",
    "1২.50", "১২.5০", "১২.৫০ ", "+১২", "−১২", "-12", "₹12", "১০০০০০০", "१२.५०", "୧୨.୫୦"]) {
    assert.equal(parser.parseRupees(input, options).status, "invalid", input);
  }
});

test("the held-number explanation, correction, labelled error, focus and reset anchors exist at the pin", () => {
  const c = bn.copy;
  assert.match(c.numberSwitch, /ভাষা বদলেছে.+লেখা সংখ্যাটা ঠিক করে আবার তুলনা করুন/u);
  assert.match(c.notCurrent, /তথ্য বদলেছে.+আবার তুলনা করুন/u);
  assert.match(app, /numberHolds\.get\(id\)===raw\)return \{value:null,problem:'numberSwitch'\}/u);
  assert.match(app, /raw!==''&&\(parseNumber\(kind,raw\)\.status==='invalid'\|\|parseNumber\(kind,raw,next\)\.status==='invalid'\)\)\s*s\.numberHolds\.set\(id,raw\)/u);
  assert.match(app, /aria-describedby="\x27\+desc/u);
  assert.match(app, /data-quote-number-error/u);
  assert.match(app, /render\('destination'\);return/u);
  assert.match(app, /data-comparison="\x27\+status[^;]+role="status" aria-live="polite"/u);
});

test("inert quote draft never adds a picker locale, release or readiness flags, fallback or another scope", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename: file });
  const draft = sandbox.OpenBusinessBengaliQuotesDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessBengaliQuotesDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(bn.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.staticCopy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["scope", "evidenceOpen", "funds", "title ", "__proto__", "constructor", "bn", "en", null, []]) {
    assert.deepEqual(bn.lookup(key), { status: "unavailable", text: null });
  }
  assert.match(app, /const locales=\['te','hi','en'\]/u);
  assert.doesNotMatch(html, /drafts\/bn-quotes\.js|<option\s+value=["']bn["']/u);
  assert.doesNotMatch(app, /OpenBusinessBengaliQuotesDraft/u);
});
