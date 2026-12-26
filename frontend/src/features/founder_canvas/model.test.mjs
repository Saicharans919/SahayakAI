import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { authoredText, estimateWithAddedCosts, exactNumber, firstTrialEstimate, formatPaise } from "./model.ts";

function offlineModule(relative) {
  const scope = { module: { exports: {} } };
  runInNewContext(readFileSync(new URL(relative, import.meta.url), "utf8"), scope, { timeout: 1000 });
  return scope.module.exports;
}
const oldNumbers = offlineModule("../../../locale-readiness/local-numbers.js");
const { intake: oldIntake } = offlineModule("../../../open-business-intake/intake.js");

test("established offline parser parity, not script coercion", () => {
  const cases = {
    te: ["౩", "౫౦౦", "౫౦౧", "౦", "౧౦౦.౦౫", "౧0.౦౫", "१००", "1.౦"],
    hi: ["३", "५००", "५०१", "०", "१००.०५", "१0.०५", "౧౦౦", "1.०"],
    en: ["3", "500", "501", "0", "100.05", "00.05", "١٠", "१", "౧"],
  };
  for (const [locale, candidates] of Object.entries(cases)) {
    for (const text of [...candidates, "", "1.", ".1", "1.000", "01.01", "-5", "1,000", " 2", "9999999999999999999", "0".repeat(33)]) {
      assert.deepEqual(exactNumber({ text, locale }, "quantity"), { ...oldNumbers.parseQuantity(text, { locale }) });
      const { paise, ...ref } = oldNumbers.parseRupees(text, { locale });
      assert.deepEqual(exactNumber({ text, locale }, "rupees"), { ...ref, value: paise });
    }
  }
});

test("preserves wording on anonymous work and declines obvious identifiers", () => {
  const example = "  Repair a basket handle for school bag users  ";
  assert.equal(oldIntake({ idea: example }).facts.idea, example);
  assert.deepEqual(authoredText(example, 160, true), { ok: true, value: example });
  assert.deepEqual(authoredText("ఊహా సంత", 80), { ok: true, value: "ఊహా సంత" });
  assert.deepEqual(authoredText(" ", 20), { ok: true, value: "" });
  assert.deepEqual(authoredText("", 20, true), { ok: false, issue: "missing" });
  for (const invented of ["demo@example.invalid", "౯౦౦౦౦౦౦౦౦౦", "०००० ०००० ००००", "OTP: 000000"]) {
    assert.equal(oldIntake({ idea: invented }).intent, "privacy");
    assert.deepEqual(authoredText(invented, 160, true), { ok: false, issue: "private" });
  }
  assert.deepEqual(authoredText("12 Example Road", 80), { ok: false, issue: "private" });
  assert.deepEqual(authoredText("make a fictional chemical weapon", 160), { ok: false, issue: "unsupported" });
  assert.deepEqual(authoredText("one\u202etwo", 20), { ok: false, issue: "format" });
});

test("multiline text areas preserve line breaks without relaxing guards", () => {
  const wrapped = "  Mend baskets\r\n\r\nTry one joint  ";
  assert.deepEqual(authoredText(wrapped, 160, true, true), {
    ok: true, value: "  Mend baskets\n\nTry one joint  ",
  });
  assert.deepEqual(authoredText(wrapped, 160, true), { ok: false, issue: "format" });
  for (const invalid of ["a\rb", "a\tb", "a\n\u202Eb", "a\n\u0000b"]) {
    assert.deepEqual(authoredText(invalid, 160, true, true), { ok: false, issue: "format" });
  }
  for (const invented of ["demo@\nexample.invalid", "౯౦౦౦౦\n౦౦౦౦౦", "OTP:\n000000", "12 Example\nRoad"]) {
    assert.deepEqual(authoredText(invented, 160, true, true), { ok: false, issue: "private" });
  }
  assert.deepEqual(authoredText("make a\nfictional chemical weapon", 160, true, true), { ok: false, issue: "unsupported" });
  assert.deepEqual(authoredText("\n \n", 160, true, true), { ok: false, issue: "missing" });
  assert.deepEqual(authoredText("one\ntwo", 6, true, true), { ok: false, issue: "format" });
});

test("known zero, unknown inputs, exact minor units and localized display", () => {
  const money = text => exactNumber({ text, locale: "te" }, "rupees");
  const three = exactNumber({ text: "౩", locale: "te" }, "quantity");
  assert.deepEqual(firstTrialEstimate(money(""), three, money("౧౦౦.౦౫")), {
    setupPaise: null, trialPaise: 30015, totalPaise: null,
  });
  assert.deepEqual(firstTrialEstimate(money("౦"), three, money("౧౦౦.౦౫")), {
    setupPaise: 0, trialPaise: 30015, totalPaise: 30015,
  });
  assert.equal(firstTrialEstimate(money("300"), exactNumber({ text: "2", locale: "en" }, "quantity"), money("35")).totalPaise, 37000);
  assert.equal(firstTrialEstimate(money("0"), exactNumber({ text: "", locale: "en" }, "quantity"), money("0")).totalPaise, null);
  assert.equal(formatPaise(30015, "te"), "₹౩౦౦.౧౫");
  assert.equal(formatPaise(30015, "hi"), "₹३००.१५");
  assert.equal(formatPaise(30015, "en"), "₹300.15");
});

test("optional rows keep exact totals and do not silently equate blank and zero", () => {
  const qty = exactNumber({ text: "౩", locale: "te" }, "quantity");
  const fixed = exactNumber({ text: "०", locale: "hi" }, "rupees");
  const rate = exactNumber({ text: "100.05", locale: "en" }, "rupees");
  const row = (id, phase, item, unit, text) => ({ id, phase, item, unit, amount: { text, locale: "hi" } });
  const one = row(1, "oneTime", "carton", "box", "२.००");
  const repeat = row(2, "perTrialUnit", "wrap", "basket", "०.०५");
  const blank = row(3, "oneTime", "existing tools", "", "");
  const full = estimateWithAddedCosts(fixed, qty, rate, [one, repeat], "basket");
  assert.equal(full.setupPaise, 200);
  assert.equal(full.trialPaise, 30030);
  assert.equal(full.totalPaise, 30230);
  assert.deepEqual(full.lines.map(x => x.paise), [200, 15]);

  const partial = estimateWithAddedCosts(fixed, qty, rate, [one, repeat, blank], "basket");
  assert.equal(partial.setupPaise, 200);
  assert.equal(partial.setupPartial, true);
  assert.equal(partial.trialPartial, false);
  assert.equal(partial.totalPaise, null);
  assert.equal(partial.lines[2].missing, "amountMissing");
  const zero = estimateWithAddedCosts(fixed, qty, rate, [one, repeat, { ...blank, amount: { text: "0", locale: "en" } }], "basket");
  assert.equal(zero.lines[2].paise, 0);
  assert.equal(zero.totalPaise, 30230);
});

test("wrong units, no quantity, invalid scope and missing names never make a complete amount", () => {
  const money = text => exactNumber({ text, locale: "en" }, "rupees");
  const qty = exactNumber({ text: "2", locale: "en" }, "quantity");
  const missingQty = exactNumber({ text: "", locale: "en" }, "quantity");
  const line = { id: 1, phase: "perTrialUnit", item: "moving materials", unit: "job", amount: { text: "1", locale: "en" } };
  const wrong = estimateWithAddedCosts(money("0"), qty, money("10"), [line], "visit");
  assert.equal(wrong.trialPaise, 2000);
  assert.equal(wrong.trialPartial, true);
  assert.equal(wrong.totalPaise, null);
  assert.equal(wrong.lines[0].missing, "unitMismatch");
  assert.equal(estimateWithAddedCosts(money("0"), missingQty, money("10"), [line], "job").lines[0].missing, "quantityMissing");
  assert.equal(estimateWithAddedCosts(money("0"), qty, money("10"), [{ ...line, item: "" }], "job").lines[0].missing, "nameMissing");
  assert.equal(estimateWithAddedCosts(money("0"), qty, money("10"), [line, line], "job").totalPaise, null);
  assert.equal(estimateWithAddedCosts(money(""), qty, money("10"), [{ ...line, phase: "oneTime" }], "job").setupPartial, true);
});
