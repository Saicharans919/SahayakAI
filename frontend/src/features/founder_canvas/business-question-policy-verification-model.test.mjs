import assert from "node:assert/strict";
import test from "node:test";
import { guideFounderQuestion } from "./business-question-model.ts";
import { hasPolicyVerificationReceipt } from "./business-question-policy-verification-model.ts";
import { founderQuestionIntake } from "./question-engine/intake.js";

const guide = question => guideFounderQuestion({ question, idea: "A fictional tea cart", buyer: "" }, founderQuestionIntake);
const policy = "Does my tea cart need a permit?";

test("preserves the existing singleton policy class without inferring a permits topic", () => {
  for (const question of [policy, "सब्ज़ियाँ बेचने के लिए लाइसेंस चाहिए?", "టీ బండి నడపడానికి లైసెన్స్ కావాలా?",
    "Can I print a legal-size sheet?", "I am not asking about a permit.", "They asked, 'Do I need a permit?'"]) {
    const existing = guide(question);
    assert.deepEqual(existing, { kind: "cannotAnswerOffline", question, reason: "evidence" });
    assert.equal(hasPolicyVerificationReceipt(existing, question), true);
  }
});

test("does not add a verification receipt on non-policy, mixed, private, or unclear questions", () => {
  for (const question of ["What loan do I qualify for?", "Do I need prescription advice?", "Which office should I go to?",
    "Which office handles permits?", "What are current local prices for fresh corn?", "What can I charge?",
    "Do I need a permit and what loan do I qualify for?", "My first customer canceled their order. What should I do next?",
    "Do I need a permit? test@example.invalid", "Can the paper label bend inward?"]) {
    assert.equal(hasPolicyVerificationReceipt(guide(question), question), false, question);
  }
});

test("only the exact accepted question may get a well-formed offline singleton receipt", () => {
  let calls = 0;
  const proof = { offline: true, routingMode: "deterministic_clues", factSource: "user_provided_unverified",
    status: "evidence_needed", intent: "policy_evidence", matchedIntents: ["policy_evidence"],
    nextStep: "current_evidence_unavailable_offline" };
  const receipt = guide(policy);
  const engine = input => { calls++; assert.deepEqual(input, { question: policy }); return proof; };
  assert.equal(hasPolicyVerificationReceipt(receipt, policy + " ", engine), false);
  assert.equal(hasPolicyVerificationReceipt({ kind: "blocked", issue: "private" }, policy, engine), false);
  assert.equal(hasPolicyVerificationReceipt(null, policy, engine), false);
  assert.equal(calls, 0);
  assert.equal(hasPolicyVerificationReceipt(receipt, policy, engine), true);
  assert.equal(calls, 1);
  for (const malformed of [null, [], {}, { ...proof, offline: false }, { ...proof, factSource: "verified" },
    { ...proof, intent: "funding_evidence" }, { ...proof, status: "ready" }, { ...proof, nextStep: "apply" },
    { ...proof, matchedIntents: ["policy_evidence", "funding_evidence"] },
    { ...proof, matchedIntents: ["funding_evidence"] }]) {
    assert.equal(hasPolicyVerificationReceipt(receipt, policy, () => malformed), false);
  }
  assert.equal(hasPolicyVerificationReceipt(receipt, policy, () => { throw Error("offline fixture"); }), false);
});
