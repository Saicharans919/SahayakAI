import assert from "node:assert/strict";
import test from "node:test";
import { protectAuthoredTrial, replacementToApply, stageIdeaReplacement } from "./idea-replacement.ts";

test("only meaningful, permitted authored trials receive a replacement veto", () => {
  assert.equal(protectAuthoredTrial("", 160), false);
  assert.equal(protectAuthoredTrial(" \n ", 160), false);
  assert.equal(protectAuthoredTrial("Trial fixture@example.invalid", 160), false);
  assert.equal(protectAuthoredTrial("Sketch on paper.\nAsk once.", 160), true);
});
test("validation is exact, rechecks at apply and cannot retain a forbidden replacement", () => {
  for (const [raw, issue] of [["text fixture@example.invalid", "private"], ["bad\u202Etext", "format"]]) {
    const pending = stageIdeaReplacement(raw, 160);
    assert.deepEqual(pending, { text: "", issue });
    assert.equal(replacementToApply(pending, "old", 160), null);
    assert.equal(replacementToApply({ text: raw, issue: null }, "old", 160), null);
  }
  assert.equal(replacementToApply(stageIdeaReplacement("old", 160), "old", 160), null);
  assert.equal(replacementToApply(stageIdeaReplacement("   ", 160), "old", 160), null);
  const authored = "  కొత్త idea \n रफ़ स्केच  ";
  assert.equal(replacementToApply(stageIdeaReplacement(authored, 160), "old", 160), authored);
});
