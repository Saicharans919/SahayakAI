import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { exactNumber, formatPaise, isNumberLocale, numberLimits, numberLocales } from "./localNumbers.ts";

const pin = "5140d2737f7f6c301250a2302b12dfde48f7a6da";
const canvas = "frontend/src/features/founder_canvas/model.ts";
const preview = "frontend/locale-readiness/local-numbers.js";
const repo = realpathSync(fileURLToPath(new URL("../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) ||
    existsSync(path.join(objects, "info", "alternates"))) throw new Error("Expected this project's Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(file) {
  assert.ok([canvas, preview].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", pin + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const candidateCanvasReference = ts.transpileModule(read(canvas), {
  fileName: "model.ts", reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
assert.deepEqual(candidateCanvasReference.diagnostics, []);
const oldCanvas = {};
compileFunction(candidateCanvasReference.outputText, ["exports"])(oldCanvas);
const offlineRun = { module: { exports: {} } };
runInNewContext(read(preview), offlineRun, { timeout: 1000 });
const offline = offlineRun.module.exports;

const zeroGlyphs = {
  as: "০", bn: "০", en: "0", gu: "૦", hi: "०", kn: "೦", ml: "൦", mr: "०", or: "୦", pa: "੦", ta: "௦", te: "౦",
};
const local = (locale, ascii) =>
  ascii.replace(/[0-9]/g, digit => String.fromCodePoint(zeroGlyphs[locale].codePointAt(0) + Number(digit)));
const parse = (locale, text, kind) => exactNumber({ locale, text }, kind);
const quantity = (locale, text) => parse(locale, text, "quantity");
const money = (locale, text) => parse(locale, text, "rupees");
const good = value => ({ status: "ok", reason: null, value });
const bad = reason => ({ status: "invalid", reason, value: null });
const missing = { status: "missing", reason: "missing_input", value: null };

test("all twelve exact pack codes accept ASCII and their fixed decimal script", () => {
  assert.deepEqual(numberLocales, ["as", "bn", "en", "gu", "hi", "kn", "ml", "mr", "or", "pa", "ta", "te"]);
  assert.ok(Object.isFrozen(numberLocales) && Object.isFrozen(numberLimits));
  assert.deepEqual(numberLimits, { minQuantity: 1, maxQuantity: 500, maxPaise: 99999999, maxTokenLength: 32 });
  for (const locale of numberLocales) {
    assert.ok(isNumberLocale(locale));
    for (const text of ["1", "500", local(locale, "1"), local(locale, "500")]) {
      assert.deepEqual(quantity(locale, text), good(text === "1" || text === local(locale, "1") ? 1 : 500), locale);
    }
    for (const text of ["0", zeroGlyphs[locale]]) {
      assert.deepEqual(money(locale, text), good(0), locale);
      assert.deepEqual(quantity(locale, text), bad("outside_limit"), locale);
    }
    for (const text of ["100.05", local(locale, "100.05"), local(locale, "000100.05")]) {
      assert.deepEqual(money(locale, text), good(10005), locale);
    }
    assert.deepEqual(money(locale, ""), missing, locale);
    assert.deepEqual(quantity(locale, ""), missing, locale);
  }
  // Fixture values visible in source so a mistaken shared reference cannot
  // hide a bad mapping behind a generated test oracle.
  assert.deepEqual(money("ta", "௧௦௦.௦௫"), good(10005));
  for (const locale of ["as", "bn"]) assert.deepEqual(quantity(locale, "১২"), good(12));
  for (const locale of ["hi", "mr"]) assert.deepEqual(quantity(locale, "१२"), good(12));
  assert.deepEqual(money("or", "୧.୦୫"), good(105));
});

test("no mixed, foreign, normalized, signed or whitespace-stripped input", () => {
  for (const locale of numberLocales) {
    if (locale !== "en") {
      assert.deepEqual(quantity(locale, "1" + local(locale, "2")), bad("mixed_digit_scripts"), locale);
      assert.deepEqual(money(locale, local(locale, "1") + ".05"), bad("mixed_digit_scripts"), locale);
      assert.deepEqual(money(locale, "1." + local(locale, "05")), bad("mixed_digit_scripts"), locale);
    }
    for (const other of new Set(Object.values(zeroGlyphs))) {
      if (other === "0" || other === zeroGlyphs[locale]) continue;
      assert.deepEqual(quantity(locale, other), bad("character_not_allowed"), locale + " " + other);
    }
    for (const text of [
      "+1", "-0", "−1", "1,2", "1,000", "₹0", "1e2", "1 2", " 1", "1 ", "\u00a01", "1\u200b",
      "1\t", "1\n", "１", "²", "١", "𝟙", "1．25", "1٫25", "1\u2066",
    ]) {
      assert.deepEqual(money(locale, text), bad("character_not_allowed"), locale + " " + text);
    }
  }
  assert.deepEqual(quantity("ta", "௰"), bad("character_not_allowed"));
  assert.deepEqual(quantity("ta", "௧.௦"), bad("quantity_must_be_whole"));
  assert.deepEqual(money("ta", ".௫"), bad("invalid_decimal_shape"));
  assert.deepEqual(money("ta", "௧."), bad("invalid_decimal_shape"));
  assert.deepEqual(money("ta", "௧.௦.௫"), bad("invalid_decimal_shape"));
  assert.deepEqual(money("ta", "௧.௦௫௦"), bad("too_many_decimal_places"));
});

test("bounds, one or two paise digits, exact integer and token ceilings are independently enforced", () => {
  for (const locale of numberLocales) {
    assert.deepEqual(money(locale, local(locale, "0.1")), good(10));
    assert.deepEqual(money(locale, local(locale, "0.01")), good(1));
    assert.deepEqual(money(locale, local(locale, "999999.99")), good(99999999));
    assert.deepEqual(money(locale, local(locale, "1000000")), bad("outside_limit"));
    assert.deepEqual(quantity(locale, local(locale, "501")), bad("outside_limit"));
    assert.deepEqual(quantity(locale, local(locale, "9007199254740991")), bad("outside_limit"));
    assert.deepEqual(quantity(locale, local(locale, "9007199254740992")), bad("unsafe_integer"));
    assert.deepEqual(money(locale, local(locale, "9".repeat(32))), bad("unsafe_integer"));
    assert.deepEqual(money(locale, local(locale, "9".repeat(33))), bad("token_too_long"));
    assert.deepEqual(money(locale, zeroGlyphs[locale].repeat(32)), good(0));
    assert.deepEqual(money(locale, zeroGlyphs[locale].repeat(33)), bad("token_too_long"));
  }
});

test("strict runtime callers cannot change attached locale or inject an implicit fallback", () => {
  for (const locale of ["ta-IN", "TA", "und", "", "constructor", "__proto__", null, 3]) {
    assert.equal(isNumberLocale(locale), false);
    assert.deepEqual(quantity(locale, "3"), bad("unsupported_locale"));
    assert.deepEqual(money(locale, ""), bad("unsupported_locale"));
    assert.throws(() => formatPaise(100, locale), RangeError);
  }
  for (const text of [null, undefined, 0, true, [], {}]) {
    assert.deepEqual(money("en", text), bad("raw_text_required"));
  }
  assert.deepEqual(exactNumber(null, "rupees"), bad("raw_text_required"));
  assert.deepEqual(parse("ta", "3", "hours"), bad("unsupported_kind"));
  const authored = Object.freeze({ text: "௧௦.௦௫", locale: "ta" });
  assert.deepEqual(exactNumber(authored, "rupees"), good(1005));
  assert.deepEqual(authored, { text: "௧௦.௦௫", locale: "ta" });
  assert.deepEqual(exactNumber({ ...authored, locale: "hi" }, "rupees"), bad("character_not_allowed"));
});

const tokens = [
  "", "0", "000", "1", "09", "500", "501", "999999.99", "1000000", "100.05", "0.1",
  "0.001", "1.", ".01", "1..5", "-5", "+5", "₹2", "2 3", "1,000", "1e2", "\t",
  "0".repeat(32), "9".repeat(33), "9007199254740992",
];
function candidates(locale) {
  const combinations = ["1", "5", "0", local(locale, "1"), local(locale, "0"), ".", "-", " ", "١", "１"];
  const mixed = combinations.flatMap(left => combinations.map(right => left + right));
  return new Set([...tokens, ...tokens.map(token => local(locale, token)), ...mixed]);
}

test("active Telugu, Hindi and English preserve pinned parsing and display exact standard digits", () => {
  assert.deepEqual(oldCanvas.canvasLocales, ["te", "hi", "en"]);
  for (const locale of oldCanvas.canvasLocales) {
    for (const text of candidates(locale)) {
      for (const kind of ["quantity", "rupees"]) {
        assert.deepEqual(parse(locale, text, kind), oldCanvas.exactNumber({ locale, text }, kind),
          JSON.stringify({ locale, text, kind }));
      }
    }
    for (const amount of [0, 1, 9, 10, 100, 10005, 99999999, 49999999500, Number.MAX_SAFE_INTEGER]) {
      assert.equal(formatPaise(amount, locale), oldCanvas.formatPaise(amount, "en"), locale + " " + amount);
    }
  }
});

test("the twelve selected-script parsers match the named offline rules at the default bounds", () => {
  assert.deepEqual([...offline.localeCodes], numberLocales);
  assert.deepEqual({ ...offline.limits }, numberLimits);
  for (const locale of numberLocales) {
    for (const text of candidates(locale)) {
      const p = { ...offline.parseQuantity(text, { locale }) };
      const { paise, ...rest } = offline.parseRupees(text, { locale });
      assert.deepEqual(quantity(locale, text), p, JSON.stringify({ locale, text, kind: "quantity" }));
      assert.deepEqual(money(locale, text), { ...rest, value: paise }, JSON.stringify({ locale, text, kind: "rupees" }));
    }
  }
});

test("active standard digit display has no grouping or rounding, even above the single-field cap", () => {
  for (const locale of numberLocales) {
    assert.equal(formatPaise(10005, locale), "₹" + local(locale === "te" || locale === "hi" ? "en" : locale, "100.05"));
    assert.equal(formatPaise(5, locale), "₹" + local(locale === "te" || locale === "hi" ? "en" : locale, "0.05"));
    assert.equal(formatPaise(0, locale), "₹" + local(locale === "te" || locale === "hi" ? "en" : locale, "0.00"));
    assert.equal(formatPaise(Number.MAX_SAFE_INTEGER, locale), "₹" + local(locale === "te" || locale === "hi" ? "en" : locale, "90071992547409.91"));
    assert.deepEqual(money(locale, formatPaise(101, locale).slice(1)), good(101));
  }
  assert.equal(formatPaise(10005, "ta"), "₹௧௦௦.௦௫");
  assert.equal(formatPaise(Number.MAX_SAFE_INTEGER, "en"), "₹90071992547409.91");
  for (const value of [-1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "25.50"]) {
    assert.throws(() => formatPaise(value, "ta"), RangeError);
  }
});
