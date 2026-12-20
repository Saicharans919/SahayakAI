import assert from "node:assert/strict";
import test from "node:test";
import { guideFounderQuestion } from "./business-question-model.ts";
import { isNonRequestFounderReply } from "./business-question-reply-veto.ts";
import { founderQuestionIntake } from "./question-engine/intake.js";

const contexts = ["", "Bicycle repair"].flatMap(idea => ["", "Nearby commuters"].map(buyer => ({ idea, buyer })));
const apply = (question, context) => guideFounderQuestion({ ...context, question }, founderQuestionIntake);
const mistaken = [
  ["cost_plan", "avunu, but budget ledu"],
  ["cost_plan", "  Avnu, budget ledhu.  "],
  ["cost_plan", "budget ledu"],
  ["funding_evidence", "nahi, abhi loan nahi chahiye"],
  ["funding_evidence", "nahi abhi loan nahi chahiye"],
  ["funding_evidence", "Nahin, mujhe abhi loan nahin chahiye."],
  ["funding_evidence", "loan nahi chahiye"],
  ["first_customer", "How do I find my first customer? Kadhu, I mean the customer who already ordered."],
  ["first_customer", "How can I find my first buyer? Kaadu, I mean the buyer who already placed an order."],
];
test("whole non-requests with an existing singleton clue abstain and preserve the text with or without context", () => {
  for (const [intent, question] of mistaken) {
    for (const context of contexts) {
      const raw = founderQuestionIntake({ ...context, question });
      assert.equal(raw.intent, intent, question);
      assert.deepEqual(raw.matchedIntents, [intent], question);
      assert.deepEqual(apply(question, context), { kind: "cannotAnswerOffline", reason: "otherDecision", question }, context.idea);
    }
  }
});

test("explicit questions and differently scoped/canonical claims keep their existing decisions", () => {
  function expectsOptional(question, next) {
    for (const context of contexts) {
      const guide = apply(question, context);
      assert.equal(guide.question, question);
      assert.equal(guide.kind, context.idea ? "practice" : "addIdea", question);
      if (context.idea) {
        assert.equal(guide.next, next, question);
        assert.equal(guide.buyerMissing, next === "firstCustomer" && !context.buyer, question);
      }
    }
  }
  for (const text of [
    "What are the setup costs for this idea?", "Avunu, but budget ledu. What are the startup costs?",
    "Avunu, but budget ela plan cheyali?",
  ]) expectsOptional(text, "assumptionEstimate");
  for (const text of [
    "How do I find my first customer?", "How do I find my first customer? Kadhu, I mean a new buyer.",
    "Naa modati customer ela dorukutadu?", "Pehla grahak kaise milega?",
  ]) expectsOptional(text, "firstCustomer");
  for (const question of [
    "How do I apply for a loan for this business?", "Nahi, but business loan kaise apply karun?",
    "What can I do if loan nahi chahiye?",
  ]) for (const context of contexts) {
    assert.deepEqual(apply(question, context), { kind: "cannotAnswerOffline", reason: "evidence", question });
  }
  for (const context of contexts) {
    const question = "What is today's market rate for maize?";
    assert.deepEqual(apply(question, context), { kind: "localPriceUnavailable", question, next: "writtenQuoteTerms" });
  }
});

test("privacy and scope still win; comparison does not generalize short replies or different intents", () => {
  for (const [, phrase] of mistaken) {
    const input = phrase + " example@example.invalid";
    for (const context of contexts) {
      assert.deepEqual(apply(input, context), { kind: "blocked", issue: "private" });
    }
    assert.equal(isNonRequestFounderReply(phrase, "rate_evidence"), false);
    assert.equal(isNonRequestFounderReply(phrase, "policy_evidence"), false);
  }
  for (const question of ["avunu", "kadhu", "nahi", "telusu"]) {
    for (const context of contexts) {
      assert.deepEqual(apply(question, context), { kind: "cannotAnswerOffline", reason: "unrecognized", question });
    }
  }
});
