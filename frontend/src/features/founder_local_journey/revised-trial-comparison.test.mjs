import test from "node:test";
import assert from "node:assert/strict";
import { compareRevisedTrial } from "./revised-trial-comparison.ts";

const option = (quantity, totalPaise, patch = {}) => ({
  unit: "kit", channel: "direct",
  metrics: { day: "2031-05-04", quantity, totalPaise, capPaise: 28000, cashPaise: 28000, origin: "founderEstimate", ...patch },
});

test("lower whole-cycle total need not mean lower average cost", () => {
  const checked = compareRevisedTrial(option(6, 30000), option(3, 21000, { origin: "includesFounderWrittenQuote" }), true);
  assert.equal(checked.state, "compared");
  assert.equal(checked.total, "lower");
  assert.equal(checked.perOutput, "higher");
  assert.deepEqual([checked.original.approximatePerOutputPaise, checked.revised.approximatePerOutputPaise], [5000, 7000]);
  assert.deepEqual([checked.original.cashGapPaise, checked.revised.cashGapPaise], [2000, 0]);
  assert.equal(checked.revised.origin, "includesFounderWrittenQuote");
});

test("no scope attestation, incompatible dates, units or limits cannot produce a ranking", () => {
  const original = option(6, 30000), revised = option(3, 21000);
  assert.equal(compareRevisedTrial(null, revised, true).state, "missingOriginal");
  assert.equal(compareRevisedTrial(original, null, true).state, "missingRevised");
  assert.equal(compareRevisedTrial(original, revised, false).state, "confirmSameScope");
  assert.equal(compareRevisedTrial(original, option(3, 21000, { day: "2031-05-05" }), true).state, "differentDate");
  assert.equal(compareRevisedTrial(original, { ...revised, unit: "box" }, true).state, "differentUnitOrChannel");
  assert.equal(compareRevisedTrial(original, { ...revised, channel: "marketplace" }, true).state, "differentUnitOrChannel");
  assert.equal(compareRevisedTrial(original, option(3, 21000, { cashPaise: null }), true).state, "limitsUnknown");
  assert.equal(compareRevisedTrial(original, option(3, 21000, { cashPaise: 0 }), true).state, "differentLimits");
  assert.equal(compareRevisedTrial(original, option(0, 0), true).state, "missingRevised");
});

test("rounding the displayed average does not change the exact comparison", () => {
  const checked = compareRevisedTrial(option(3, 10), option(4, 13), true);
  assert.equal(checked.state, "compared");
  assert.equal(checked.total, "higher");
  assert.deepEqual([checked.original.approximatePerOutputPaise, checked.revised.approximatePerOutputPaise], [3, 3]);
  assert.equal(checked.perOutput, "lower");
});
