import assert from "node:assert/strict";
import test from "node:test";
import { guideFounderQuestion } from "./business-question-model.ts";
import { founderQuestionIntake } from "./question-engine/intake.js";

const idea = "Fictional paper repairs";
const buyer = "Fictional market visitors";
const examples = [
  "  Naa modati customer ela dorukutadu?  ", "Maa tholi buyer ekkada dorukutaaru?",
  "Na modhati buyer ni ekkada vetakaali?", "Pehla grahak kaise milega?",
  "Mera pahla customer kahan milega?", "Apna pehla kharidar kaise dhoondhun?",
];

test("the exact Roman question only suggests the existing route, with honest missing context", () => {
  for (const question of examples) {
    for (const scope of [{ idea: "", buyer: "" }, { idea, buyer: "" }, { idea, buyer }]) {
      const input = { ...scope, question };
      const clue = founderQuestionIntake(input);
      assert.deepEqual([clue.status, clue.intent, clue.nextStep, clue.matchedIntents], [
        "clarify", "open_question", "clarify_the_decision_without_guessing", [],
      ]);
      const expected = scope.idea
        ? { kind: "practice", question, next: "firstCustomer", buyerMissing: !scope.buyer }
        : { kind: "addIdea", question };
      assert.deepEqual(guideFounderQuestion(input, founderQuestionIntake), expected);
    }
  }
});

const fallback = (patch = {}) => ({
  offline: true, routingMode: "deterministic_clues", factSource: "user_provided_unverified",
  status: "clarify", intent: "open_question", nextStep: "clarify_the_decision_without_guessing",
  matchedIntents: [], ...patch,
});

test("requires the exact open-question tuple and an equally safe unscoped probe", () => {
  const input = { question: examples[0], idea, buyer: "" };
  for (const engine of [
    null, () => { throw Error("unavailable"); },
    () => fallback({ offline: false }),
    () => fallback({ nextStep: "another_safe_step" }),
    () => fallback({ status: "ready" }),
    () => fallback({ matchedIntents: ["open_question"] }),
    () => fallback({ intent: "unrecognized_intent" }),
    row => row.idea ? fallback() : fallback({ intent: "scope" }),
    row => row.idea ? fallback() : fallback({ nextStep: "another_safe_step" }),
    row => row.idea ? fallback() : null,
  ]) {
    assert.equal(guideFounderQuestion(input, engine).kind, "cannotAnswerOffline");
  }
  assert.deepEqual(
    guideFounderQuestion(input, row => row.idea ? fallback() : fallback({ intent: "scope" })),
    { kind: "cannotAnswerOffline", question: input.question, reason: "unrelated" },
  );
});

test("legacy checks take precedence, and long, private or ambiguous text does not borrow an affordance", () => {
  const cases = [
    ["avnu", "cannotAnswerOffline", "unrecognized"],
    ["kadhu", "cannotAnswerOffline", "unrecognized"],
    ["nahi", "cannotAnswerOffline", "unrecognized"],
    ["tlusu", "cannotAnswerOffline", "unrecognized"],
    ["Pehle grahak kaise mile?", "cannotAnswerOffline", "unrecognized"],
    ["Naa modati customer ela dorukutadu? fixture@example.invalid", "blocked", "private"],
    ["Pehla grahak kaise milega? Which license do I need?", "cannotAnswerOffline", "evidence"],
    ["Pehla grahak kaise milega? What loan do I qualify for?", "cannotAnswerOffline", "evidence"],
    ["Pehla grahak kaise milega? What are the local prices for a pack?", "localPriceUnavailable", "writtenQuoteTerms"],
    ["Pehla grahak kaise milega? How do I find my first customer and get a loan?", "cannotAnswerOffline", "mixed"],
    ["Pehla grahak kaise milega?".padStart(301), "blocked", "format"],
    ["Naa first customer order cancel chesadu. Ippudu em cheyali?", "cannotAnswerOffline", "otherDecision"],
    ["Naa modati customer order cancel chesadu. Ippudu em cheyali?", "cannotAnswerOffline", "unrecognized"],
    ["Kisi ne kaha: “Pehla grahak kaise milega?”", "cannotAnswerOffline", "unrecognized"],
    ["Pehla grahak dhoondo", "cannotAnswerOffline", "unrecognized"],
  ];
  for (const [question, kind, detail] of cases) {
    const result = guideFounderQuestion({ question, idea, buyer }, founderQuestionIntake);
    assert.equal(result.kind, kind, question);
    assert.equal(result.issue ?? result.reason ?? result.next, detail, question);
  }
  for (const field of ["idea", "buyer"]) {
    assert.deepEqual(
      guideFounderQuestion({ question: examples[0], idea, buyer, [field]: "fixture@example.invalid" }, founderQuestionIntake),
      { kind: "blocked", issue: "private" },
    );
  }
});
