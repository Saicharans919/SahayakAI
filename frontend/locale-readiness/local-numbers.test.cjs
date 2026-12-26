const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const file = path.join(__dirname, "local-numbers.js");
const script = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(script, ["module"], { filename: file })(cjs);
const numbers = cjs.exports;
const { parseQuantity, parseRupees } = numbers;

const scripts = {
  as: "০১২৩৪৫৬৭৮৯",
  bn: "০১২৩৪৫৬৭৮৯",
  en: "0123456789",
  gu: "૦૧૨૩૪૫૬૭૮૯",
  hi: "०१२३४५६७८९",
  kn: "೦೧೨೩೪೫೬೭೮೯",
  ml: "൦൧൨൩൪൫൬൭൮൯",
  mr: "०१२३४५६७८९",
  or: "୦୧୨୩୪୫୬୭୮୯",
  pa: "੦੧੨੩੪੫੬੭੮੯",
  ta: "௦௧௨௩௪௫௬௭௮௯",
  te: "౦౧౨౩౪౫౬౭౮౯",
};
const spell = (ascii, locale) => ascii.replace(/[0-9]/g, (digit) => scripts[locale][Number(digit)]);
const amount = (paise) => ({ status: "ok", paise, reason: null });
const count = (value) => ({ status: "ok", value, reason: null });

test("every planned locale accepts full native decimal digits and Latin keyboard input", () => {
  const pack = { exports: {} };
  const packFile = path.join(__dirname, "packs.js");
  vm.compileFunction(fs.readFileSync(packFile, "utf8"), ["module"], { filename: packFile })(pack);
  assert.deepEqual(numbers.localeCodes, pack.exports.plannedLocales);
  assert.deepEqual(numbers.localeCodes, Object.keys(scripts));
  for (const [locale, digits] of Object.entries(scripts)) {
    assert.equal(numbers.localeDigits[locale].zero, digits.codePointAt(0));
    for (const [value, digit] of Array.from(digits).entries()) {
      assert.deepEqual(parseQuantity(digit, { locale, min: 0 }), count(value), locale);
    }
    assert.deepEqual(parseQuantity(spell("123", locale), { locale }), count(123), locale);
    assert.deepEqual(parseQuantity("123", { locale }), count(123), locale);
    assert.deepEqual(parseRupees(spell("123.45", locale), { locale }), amount(12345), locale);
    assert.deepEqual(parseRupees("123.45", { locale }), amount(12345), locale);
  }
  assert.deepEqual(parseRupees("௧௨.௩௪", { locale: "ta" }), amount(1234));
  assert.deepEqual(parseQuantity("৫০০", { locale: "as" }), count(500));
  assert.deepEqual(parseQuantity("৫০০", { locale: "bn" }), count(500));
  assert.deepEqual(parseRupees("୪୫.୬୭", { locale: "or" }), amount(4567));
});

test("explicit Intl script labels agree with the digit fixtures where this engine supports them", () => {
  const supported = new Set(Intl.supportedValuesOf?.("numberingSystem") ?? []);
  for (const [locale, digits] of Object.entries(scripts)) {
    const numberingSystem = numbers.localeDigits[locale].numberingSystem;
    if (!supported.has(numberingSystem)) continue;
    const format = new Intl.NumberFormat(locale, { numberingSystem, useGrouping: false });
    assert.equal(format.resolvedOptions().numberingSystem, numberingSystem, locale);
    assert.equal(Array.from({ length: 10 }, (_, i) => format.format(i)).join(""), digits, locale);
  }
});

test("missing is not zero, and a whole business quantity can explicitly allow zero", () => {
  for (const [locale, digits] of Object.entries(scripts)) {
    for (const empty of ["", null, undefined]) {
      assert.deepEqual(parseRupees(empty, { locale }), { status: "missing", paise: null, reason: "missing_input" });
      assert.deepEqual(parseQuantity(empty, { locale }), { status: "missing", value: null, reason: "missing_input" });
    }
    assert.deepEqual(parseRupees(spell("0.00", locale), { locale }), amount(0));
    assert.deepEqual(parseQuantity(digits[0], { locale }), { status: "invalid", value: null, reason: "outside_limit" });
    assert.deepEqual(parseQuantity(digits[0], { locale, min: 0, max: 0 }), count(0));
  }
});

test("rejects mixed keyboards within a token and scripts from unselected languages", () => {
  for (const locale of numbers.localeCodes.filter((item) => item !== "en")) {
    const nativeOne = spell("1", locale);
    for (const token of [nativeOne + "2", "2" + nativeOne, nativeOne + ".2", "1." + nativeOne]) {
      assert.equal(parseRupees(token, { locale }).reason, "mixed_digit_scripts", locale);
    }
    assert.equal(parseQuantity(nativeOne + "1", { locale }).reason, "mixed_digit_scripts", locale);
  }
  for (const [token, locale] of [
    ["꯱꯲", "as"], ["௧௨", "te"], ["౧౨", "ta"], ["१२", "en"], ["୧୨", "bn"],
    ["١٢", "pa"], ["１２", "en"], ["𝟙𝟚", "en"], ["௰", "ta"], ["Ⅻ", "en"],
  ]) {
    assert.equal(parseRupees(token, { locale }).reason, "character_not_allowed");
    assert.equal(parseQuantity(token, { locale }).reason, "character_not_allowed");
  }
});

test("does not interpret grouping, currency markers, whitespace, formatting controls or signs", () => {
  for (const token of [
    "1,25", "1,000.05", "12,34,567", " 1", "1 ", " ", "1\t2", "1\n", "1\u00A0000",
    "1\u202F000", "1\u200B0", "1\u200D0", "1\u20660", "₹0", "+1", "-0", "−0", "(1)",
    "1e2", "0x10", "0b10", "1_000", "1/2", "௧٫௨",
  ]) assert.equal(parseRupees(token, { locale: "ta" }).reason, "character_not_allowed", JSON.stringify(token));
  for (const token of [0, 1.2, NaN, Infinity, false, 1n, ["10"], new String("1"), {}]) {
    assert.equal(parseRupees(token, { locale: "en" }).reason, "raw_text_required");
  }
});

test("paise conversion is exact and no fractional quantity or extra decimals are rounded", () => {
  for (const [token, paise] of [
    ["1", 100], ["1.0", 100], ["1.2", 120], ["1.02", 102], ["0.29", 29],
    ["0.01", 1], ["01.01", 101], ["000.05", 5], ["௦.௨௯", 29], ["୦୧.୦୫", 105],
  ]) {
    const locale = token.startsWith("௦") ? "ta" : token.startsWith("୦") ? "or" : "en";
    assert.deepEqual(parseRupees(token, { locale }), amount(paise));
  }
  for (const token of [".", ".5", "5.", "1..2", "1.2.3", "௧."]) {
    assert.equal(parseRupees(token, { locale: "ta" }).reason, "invalid_decimal_shape");
  }
  for (const token of ["1.001", "0.009", "1.000", "௦.௦௦௧"]) {
    assert.equal(parseRupees(token, { locale: "ta" }).reason, "too_many_decimal_places");
  }
  for (const token of ["1.0", "1.5", "௧.௦"]) {
    assert.equal(parseQuantity(token, { locale: "ta" }).reason, "quantity_must_be_whole");
  }
});

test("business default bounds retain quote limits, and JS safe-integer boundaries cannot round", () => {
  assert.deepEqual(parseQuantity("500", { locale: "en" }), count(500));
  assert.equal(parseQuantity("501", { locale: "en" }).reason, "outside_limit");
  assert.deepEqual(parseQuantity("501", { locale: "en", max: 501 }), count(501));
  assert.deepEqual(parseRupees("999999.99", { locale: "en" }), amount(99999999));
  assert.equal(parseRupees("1000000", { locale: "en" }).reason, "outside_limit");
  const maximum = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(parseRupees("90071992547409.91", { locale: "en", maxPaise: maximum }), amount(maximum));
  assert.deepEqual(parseRupees(spell("90071992547409.91", "ta"), { locale: "ta", maxPaise: maximum }), amount(maximum));
  assert.equal(parseRupees("90071992547409.92", { locale: "en", maxPaise: maximum }).reason, "unsafe_integer");
  assert.equal(parseRupees("90071992547410", { locale: "en", maxPaise: maximum }).reason, "unsafe_integer");
  assert.deepEqual(parseQuantity("9007199254740991", { locale: "en", max: maximum }), count(maximum));
  assert.equal(parseQuantity("9007199254740992", { locale: "en", max: maximum }).reason, "unsafe_integer");
  assert.equal(parseRupees("1".repeat(33), { locale: "en" }).reason, "token_too_long");
});

test("strict locale and limit configuration does not guess a fallback or coerce money bounds", () => {
  for (const locale of [undefined, "", "TA", "ta-IN", "pa-Arab", "xx", "__proto__", new String("ta")]) {
    assert.equal(parseRupees("1", { locale }).reason, "unsupported_locale");
  }
  assert.equal(parseQuantity("1", null).reason, "unsupported_locale");
  for (const maxPaise of [null, -1, "100", 1.2, Infinity, true, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(parseRupees("0", { locale: "ta", maxPaise }).reason, "invalid_limits");
  }
  for (const limits of [{ min: 2, max: 1 }, { min: "0" }, { min: -1 }, { max: false }]) {
    assert.equal(parseQuantity("1", { locale: "te", ...limits }).reason, "invalid_limits");
  }
  assert.deepEqual(parseRupees("0", { locale: "ta", maxPaise: 0 }), amount(0));
  assert.equal(parseRupees("0.01", { locale: "ta", maxPaise: 0 }).reason, "outside_limit");
});

test("fictional cash may be zero or unknown, exactly comparable without floating point or changing other fields", () => {
  const form = freezeObject({
    idea: "௧ store; preserve the typed text 1",
    operatingLocality: "கற்பனைப் பகுதி",
    displayedNumber: "௧௨௩.௪௫",
  });
  const estimatePaise = 23456;
  const known = parseRupees(form.displayedNumber, { locale: "ta" });
  const zero = parseRupees("০", { locale: "bn" });
  const missing = parseRupees("", { locale: "or" });
  const gap = (cash) => cash.status === "ok" ? Math.max(0, estimatePaise - cash.paise) : null;
  assert.equal(gap(known), 11111);
  assert.equal(gap(zero), 23456);
  assert.equal(gap(missing), null);
  assert.equal(form.idea, "௧ store; preserve the typed text 1");
  assert.equal(form.operatingLocality, "கற்பனைப் பகுதி");
  assert.ok(!Object.hasOwn(known, "raw"));
});
function freezeObject(value) { return Object.freeze(value); }

test("browser-global parser and CommonJS work without Intl, storage, voice or DOM", () => {
  const browser = vm.createContext({ Intl: undefined });
  vm.runInContext(script, browser);
  const actual = browser.LocalNumbers.parseRupees("௧௧.௧௧", { locale: "ta" });
  assert.equal(JSON.stringify(actual), JSON.stringify(amount(1111)));
  assert.equal(Object.isFrozen(actual), true);
  assert.equal(Object.isFrozen(browser.LocalNumbers.localeDigits.ta), true);
});
