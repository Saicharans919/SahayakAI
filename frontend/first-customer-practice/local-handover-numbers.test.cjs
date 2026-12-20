"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function classicSource(file) {
  const absolute = path.join(__dirname, file);
  const source = fs.readFileSync(absolute, "utf8");
  const module = { exports: {} };
  vm.compileFunction(source, ["module"], { filename: absolute })(module);
  return { api: module.exports, source };
}

const { api: numbers } = classicSource("../locale-readiness/local-numbers.js");
const { api: packs } = classicSource("../locale-readiness/packs.js");
const { api: adapter, source } = classicSource("local-handover-numbers.js");
const { parseOption } = adapter.create(numbers);
const native = Object.freeze({
  as: "০১২৩৪৫৬৭৮৯", bn: "০১২৩৪৫৬৭৮৯", en: "0123456789",
  gu: "૦૧૨૩૪૫૬૭૮૯", hi: "०१२३४५६७८९", kn: "೦೧೨೩೪೫೬೭೮೯",
  ml: "൦൧൨൩൪൫൬൭൮൯", mr: "०१२३४५६७८९", or: "୦୧୨୩୪୫୬୭୮୯",
  pa: "੦੧੨੩੪੫੬੭੮੯", ta: "௦௧௨௩௪௫௬௭௮௯", te: "౦౧౨౩౪౫౬౭౮౯",
});
const translate = (ascii, locale) => ascii.replace(/[0-9]/gu, digit => native[locale][Number(digit)]);
const status = (status, role, axis, value, reason) => ({ status, role, axis, value, reason });
const ok = (role, axis, value) => status("ok", role, axis, value, null);
const missing = (role, axis) => status("missing", role, axis, null, "missing_input");
const bad = (role, axis, reason) => status("invalid", role, axis, null, reason);
const time = (raw, locale = "en", role = "a") => parseOption(raw, { role, axis: "time", locale });
const quantity = (raw, locale = "en", role = "b") => parseOption(raw, { role, axis: "quantity", locale });

test("all 12 planned exact locale codes accept native and ASCII clock times and counts", () => {
  assert.deepEqual(Object.keys(native), numbers.localeCodes);
  assert.deepEqual(Object.keys(native), packs.plannedLocales);
  for (const locale of Object.keys(native)) {
    for (const clock of ["00:00", "01:23", "04:56", "07:08", "09:10", "17:00", "23:59"]) {
      assert.deepEqual(time(translate(clock, locale), locale), ok("a", "time", clock), locale);
      assert.deepEqual(time(clock, locale), ok("a", "time", clock), locale);
    }
    for (const count of ["1", "246", "357", "809", "999"]) {
      assert.deepEqual(quantity(translate(count, locale), locale), ok("b", "quantity", count), locale);
      assert.deepEqual(quantity(count, locale), ok("b", "quantity", count), locale);
    }
  }
});

test("active Telugu, Hindi, and English examples produce existing ASCII planner values", () => {
  assert.deepEqual(time("౧౭:౦౦", "te"), ok("a", "time", "17:00"));
  assert.deepEqual(time("१८:३०", "hi", "b"), ok("b", "time", "18:30"));
  assert.deepEqual(time("17:00"), ok("a", "time", "17:00"));
  assert.deepEqual(quantity("౦౦౩", "te", "a"), ok("a", "quantity", "3"));
  assert.deepEqual(quantity("००३", "hi"), ok("b", "quantity", "3"));
  assert.deepEqual(quantity("003"), ok("b", "quantity", "3"));
  assert.deepEqual(quantity("999"), ok("b", "quantity", "999"));
  assert.deepEqual(quantity("500"), ok("b", "quantity", "500"));
  assert.deepEqual(adapter.limits, { minQuantity: 1, maxQuantity: 999 });
});

test("local scripts are expressly scoped; two locales may share the verified script", () => {
  assert.deepEqual(time("১৭:০০", "as"), ok("a", "time", "17:00"));
  assert.deepEqual(time("১৭:০০", "bn"), ok("a", "time", "17:00"));
  assert.deepEqual(time("१७:००", "mr"), ok("a", "time", "17:00"));
  assert.deepEqual(time("१७:००", "hi"), ok("a", "time", "17:00"));
  assert.deepEqual(time("౧౭:౦౦", "hi"), bad("a", "time", "character_not_allowed"));
  assert.deepEqual(time("१८:३०", "en"), bad("a", "time", "character_not_allowed"));
  assert.deepEqual(quantity("௧௨", "en"), bad("b", "quantity", "character_not_allowed"));
  assert.deepEqual(quantity("৭৭", "or"), bad("b", "quantity", "character_not_allowed"));
  for (const locale of ["", "en-IN", "te-IN", "TE", " kn", "te ", "invalid", "constructor", "__proto__", null]) {
    assert.deepEqual(time("17:00", locale), bad("a", "time", "unsupported_locale"));
  }
});

test("script mixing is rejected within a numeric segment and across the required colon", () => {
  for (const [text, locale] of [["౧7:౦౦", "te"], ["౧౭:00", "te"], ["17:౦౦", "te"],
    ["१७:00", "hi"], ["17:३०", "hi"], ["১৭:00", "bn"], ["17:০০", "as"], ["17:௦௦", "ta"]]) {
    assert.deepEqual(time(text, locale), bad("a", "time", "mixed_digit_scripts"));
  }
  for (const [text, locale] of [["౧2", "te"], ["1२", "hi"], ["১2", "bn"], ["2௩", "ta"]]) {
    assert.deepEqual(quantity(text, locale), bad("b", "quantity", "mixed_digit_scripts"));
  }
});

test("strict HH:mm accepts midnight and rejects clock overflows, alternative formats and inference", () => {
  for (const text of ["24:00", "29:59", "99:99", "12:60", "00:60", "23:99"]) {
    assert.deepEqual(time(text), bad("a", "time", "outside_range"));
  }
  for (const [text, locale] of [["౨౪:౦౦", "te"], ["२३:६०", "hi"], ["২৪:০০", "bn"]]) {
    assert.deepEqual(time(text, locale), bad("a", "time", "outside_range"));
  }
  for (const text of ["7:00", "17:0", "1700", "17.00", "17：00", "17:00 ", " 17:00", "17:00\n",
    "17:00Z", "17:00+05:30", "17:00:00", "5 pm", "noon", "17:00 or 18:00", "17:00–19:00"]) {
    assert.deepEqual(time(text), bad("a", "time", "invalid_time_shape"));
  }
  for (const text of ["１７:００", "17:0\u200b", "17:\u00a00", "17::0", "1-:00"]) {
    assert.deepEqual(time(text), bad("a", "time", "character_not_allowed"));
  }
  assert.deepEqual(time("00:00"), ok("a", "time", "00:00"));
});

test("counts preserve the positive 1–999 boundary without unit/group/sign/Unicode coercion", () => {
  for (const text of ["0", "00", "000", "౦౦౦"]) {
    assert.deepEqual(quantity(text, "te"), bad("b", "quantity", "outside_range"));
  }
  for (const text of ["1000", "0001", "1,000", "12 kg", "1.00", "9999", " 003 ", "1\u00a0000"]) {
    assert.deepEqual(quantity(text), bad("b", "quantity", "invalid_quantity_shape"));
  }
  for (const text of ["-1", "−1", "+1", "1,2", "1 2", "2kg", "2\u00a0", "１２", "①", "²", "١٢", "1\r", " "]) {
    assert.deepEqual(quantity(text), bad("b", "quantity", "character_not_allowed"));
  }
  assert.deepEqual(quantity("1.5"), bad("b", "quantity", "invalid_quantity_shape"));
});

test("missing and invalid stay distinct, and only closed A/B and time/quantity roles are retained", () => {
  for (const blank of ["", null, undefined]) {
    assert.deepEqual(time(blank), missing("a", "time"));
    assert.deepEqual(quantity(blank), missing("b", "quantity"));
  }
  assert.deepEqual(time(" "), bad("a", "time", "invalid_time_shape"));
  assert.deepEqual(quantity(5), bad("b", "quantity", "raw_text_required"));
  assert.deepEqual(parseOption("12", { role: "usualWay", axis: "quantity", locale: "en" }),
    bad(null, "quantity", "unsupported_role"));
  assert.deepEqual(parseOption("in the fictional market", { role: "a", axis: "handover", locale: "en" }),
    bad("a", null, "unsupported_axis"));
  assert.deepEqual(parseOption("2.50", { role: "a", axis: "price", locale: "en" }),
    bad("a", null, "unsupported_axis"));
  assert.deepEqual(parseOption("17:00", null), bad(null, null, "invalid_scope"));
  assert.ok(Object.isFrozen(quantity("12")) && Object.isFrozen(time("17:00")));
});

test("never calls arbitrary toString/getters, echoes malformed values or exposes parser errors", () => {
  let read = 0;
  const sneaky = { toString() { read += 1; return "7"; } };
  assert.deepEqual(quantity(sneaky), bad("b", "quantity", "raw_text_required"));
  const options = { role: "b", axis: "quantity", get locale() { read += 1; return "en"; } };
  assert.deepEqual(parseOption("1", options), bad("b", "quantity", "unsupported_locale"));
  assert.equal(read, 0);
  assert.deepEqual(quantity("fixture-only@example.invalid"), bad("b", "quantity", "invalid_quantity_shape"));
  const throwing = adapter.create({
    localeDigits: numbers.localeDigits, parseQuantity() { throw new Error("fixture-only@example.invalid"); },
  });
  assert.deepEqual(throwing.parseOption("2", { role: "a", axis: "quantity", locale: "en" }),
    bad("a", "quantity", "parser_unavailable"));
  const broken = adapter.create({
    localeDigits: numbers.localeDigits, parseQuantity() { return { status: "ok", value: "999" }; },
  });
  assert.deepEqual(broken.parseOption("17:00", { role: "b", axis: "time", locale: "en" }),
    bad("b", "time", "parser_unavailable"));
});

test("classic module is inert with no clock, storage, provider or browser reads", () => {
  const sandbox = {};
  for (const key of ["LocalNumbers", "Date", "Intl", "document", "navigator", "fetch",
    "localStorage", "sessionStorage", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("unexpected " + key); } });
  }
  vm.runInNewContext(source, sandbox, { timeout: 100 });
  assert.deepEqual(Object.keys(sandbox), ["FirstCustomerLocalHandoverNumbers"]);
  const staticAdapter = sandbox.FirstCustomerLocalHandoverNumbers;
  assert.ok(Object.isFrozen(staticAdapter));
  const absent = staticAdapter.create();
  assert.equal(absent.parseOption("17:00", { role: "a", axis: "time", locale: "en" }).reason,
    "parser_unavailable");
});

test("the current host loads the optional offline numeric pair in order, without changing the planner or view", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const scripts = Array.from(html.matchAll(/<script defer src="([^"]+)"><\/script>/gu), match => match[1]);
  assert.deepEqual(scripts, [
    "test-plan.js", "view.js", "../locale-readiness/local-numbers.js", "local-handover-numbers.js", "app.js",
  ]);
  const host = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(host, /FirstCustomerLocalHandoverNumbers\?\.create\(helper\)/u);
  for (const filename of ["view.js", "test-plan.js"]) {
    const program = fs.readFileSync(path.join(__dirname, filename), "utf8");
    assert.doesNotMatch(program, /local-handover-numbers\.js|FirstCustomerLocalHandoverNumbers/u);
  }
});
