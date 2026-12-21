import test from "node:test";
import assert from "node:assert/strict";
import { reviewCycleSales } from "./first-cycle-sales.ts";

const cost = 26000;
const project = (unitPrice, paidUnits, quantity = 3, upfront = cost, locale = "en") =>
  reviewCycleSales(upfront, quantity, { unitPrice, paidUnits }, locale);

test("an entire lot that cannot cover is distinct from a chosen hypothetical paid shortfall", () => {
  const structural = project("80", "3");
  assert.equal(structural.provenance, "founderScenario");
  assert.deepEqual([structural.grade, structural.allPaidPaise, structural.paidScenarioPaise, structural.allPaidGapPaise,
    structural.requiredPaidUnits], ["fullCannotCover", 24000, 24000, 2000, null]);
  const one = project("100", "1");
  assert.deepEqual([one.grade, one.allPaidPaise, one.paidScenarioPaise, one.paidScenarioGapPaise, one.requiredPaidUnits],
    ["paidUnitsShort", 30000, 10000, 16000, 3]);
  const three = project("100", "3");
  assert.deepEqual([three.grade, three.paidScenarioPaise, three.surplusOverUpfrontPaise],
    ["coversProjected", 30000, 4000]);
  const exact = project("130", "2", 2);
  assert.deepEqual([exact.grade, exact.requiredPaidUnits, exact.paidScenarioGapPaise, exact.surplusOverUpfrontPaise],
    ["coversProjected", 2, 0, 0]);
  for (const key of ["receivedPaise", "cash", "profit", "demand", "handedOver", "funds"]) assert.equal(Object.hasOwn(three, key), false);
});

test("one paise, native numerals and explicit zero are handled without filling unknowns", () => {
  assert.equal(project("86.66", "3").allPaidGapPaise, 2);
  assert.equal(project("86.67", "3").surplusOverUpfrontPaise, 1);
  assert.equal(project("౮౬.౬౭", "౩", 3, cost, "te").surplusOverUpfrontPaise, 1);
  assert.equal(project("८६.६७", "३", 3, cost, "hi").surplusOverUpfrontPaise, 1);
  assert.equal(project("0", "3").grade, "fullCannotCover");
  assert.equal(project("0", "3").requiredPaidUnits, null);
  assert.equal(project("0", "0", 3, 0).requiredPaidUnits, 0);
  assert.equal(project("100", "0").paidScenarioPaise, 0);
  for (const [price, paid, qty, upfront, issue] of [
    ["", "3", 3, cost, "unitPrice"], ["100", "", 3, cost, "paidUnits"], ["100", "1.5", 3, cost, "paidUnits"],
    ["100", "4", 3, cost, "aboveLot"], ["-100", "3", 3, cost, "unitPrice"], ["100", "-1", 3, cost, "paidUnits"],
    ["100", "3", null, cost, "scope"], ["100", "3", 3, null, "cost"], ["100", "3", 3, -1, "cost"],
  ]) {
    const result = project(price, paid, qty, upfront);
    assert.equal(result.status, "unknown");
    assert.equal(result.issue, issue);
    assert.equal(Object.hasOwn(result, "allPaidPaise"), false);
    assert.equal(Object.hasOwn(result, "paidScenarioPaise"), false);
  }
});
