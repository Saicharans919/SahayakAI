import assert from "node:assert/strict";
import test from "node:test";
import { learningNext, learningOutcomes } from "./plan-review-learning-model.ts";

test("maps only two self-reported learning outcomes to one reversible no-spend suggestion each", () => {
  assert.deepEqual(learningOutcomes, ["oneChange", "notEnough"]);
  assert.ok(Object.isFrozen(learningOutcomes));
  assert.equal(learningNext("oneChange"), "changeSketch");
  assert.equal(learningNext("notEnough"), "chooseOneSignal");
  for (const value of [null, undefined, "", "pause", "sale", "verified", "oneChange ", 1, ["oneChange"],
    { outcome: "oneChange", respondent: "synthetic contact" }]) assert.equal(learningNext(value), null);
});
