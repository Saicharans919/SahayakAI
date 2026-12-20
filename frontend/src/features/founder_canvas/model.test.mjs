import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { authoredText, exactNumber, firstTrialEstimate, formatPaise } from "./model.ts";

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
