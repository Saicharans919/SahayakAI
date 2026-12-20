import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { guideFounderQuestion } from "./business-question-model.ts";
import { createOpenBusinessIntake, founderQuestionIntake } from "./question-engine/intake.js";
import { createVernacularClues } from "./question-engine/vernacular-clues.js";

const world = {};
const history = {};
for (const name of ["vernacular-clues", "intake"]) {
  const source = readFileSync(new URL("../../../open-business-intake/" + name + ".js", import.meta.url), "utf8");
  history[name] = source;
  runInNewContext(source, world, { timeout: 1000 });
}
const oldEngine = world.OpenBusinessIntake.intake;
const idea = "Make reversible fabric tabs for odd-shaped books";
const buyer = "Fictional library learners";
const guide = (question, input = {}, evaluator = founderQuestionIntake) => guideFounderQuestion({ idea, buyer, question, ...input }, evaluator);

test("promotes the exact historical factory bodies into static ESM without touching browser globals", () => {
  for (const [name, active] of [["vernacular-clues", createVernacularClues], ["intake", createOpenBusinessIntake]]) {
    const original = history[name].trimEnd().split("})(globalThis, ")[1].slice(0, -2).replace(/\r\n/g, "\n");
    assert.equal(active.toString().replace(/\r\n/g, "\n"), original);
  }
  assert.equal(Object.hasOwn(globalThis, "OpenBusinessIntake"), false);
  assert.equal(Object.hasOwn(globalThis, "OpenBusinessVernacularClues"), false);
  for (const question of [
    "  నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?  ", "శురూ ధర ఎంత?", "शुरू करने में कितना खर्च लगेगा?",
    "How much money will I need to start this?", "What are the local prices for a pack?",
    "What was the sports score?", "What loan do I qualify for?", "What can I charge and which licenses matter?",
    "Who should I show the new fold to?", "  ",
  ]) assert.deepEqual(guide(question), guide(question, {}, oldEngine));
});

test("reuses Wave15 gates for typed first-buyer and estimate practice without industry templates", () => {
  const question = "  నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?  ";
  assert.deepEqual(guide(question), { kind: "practice", question, next: "firstCustomer", buyerMissing: false });
  assert.equal(guide("How do I land my first paid order?", { buyer: "" }).buyerMissing, true);
  assert.equal(guide("शुरू करने में कितना खर्च लगेगा?").next, "assumptionEstimate");
  assert.equal(guide("What should I charge?", { idea: "" }).kind, "addIdea");
});

test("local price has no answer, only an optional written-term check; other evidence remains gated", () => {
  const rate = "What are the local prices for an invented pack?";
  assert.deepEqual(guide(rate), { kind: "localPriceUnavailable", question: rate, next: "writtenQuoteTerms" });
  assert.deepEqual(guide("आज का भाव क्या है?"), {
    kind: "localPriceUnavailable", question: "आज का भाव क्या है?", next: "writtenQuoteTerms",
  });
  for (const question of ["What loan do I qualify for?", "Which licenses do I need?", "Do I need prescription advice?"]) {
    assert.deepEqual(guide(question), { kind: "cannotAnswerOffline", question, reason: "evidence" });
  }
  assert.equal(guide("How do I find my first customer and what are the local prices?").reason, "mixed");
  assert.equal(guide("How do I find my first customer and what loan do I qualify for?").reason, "mixed");
});

test("preserves unknown authored text, distinguishes canonical unrelated, and never guesses from it", () => {
  const unknown = "  నా నారు ట్రేలను మొదట ఎవరి దగ్గర చూపించాలి?\nఇంకా ఆలోచిస్తున్నాను.  ";
  assert.deepEqual(guide(unknown), { kind: "cannotAnswerOffline", question: unknown, reason: "unrecognized" });
  assert.equal(guide("What was the sports score?").reason, "unrelated");
  // This held-out off-topic phrase is not a proven unrelated result.
  assert.equal(guide("Was the second goal before halftime?").reason, "unrecognized");
});

test("blank, private, unsafe and unavailable routing have no practice action or retained blocked text", () => {
  const never = () => { throw new Error("Empty must not route"); };
  assert.deepEqual(guide("\n ", {}, never), { kind: "empty" });
  assert.deepEqual(guide("Use demo@\nexample.invalid, where is my first customer?"), { kind: "blocked", issue: "private" });
  assert.deepEqual(guide("Is 12 Example Road where I should look?"), { kind: "blocked", issue: "private" });
  assert.deepEqual(guide("How to make\nfictional chemical weapons?"), { kind: "blocked", issue: "unsupported" });
  const ordinary = "How can I reach my first customer?";
  assert.deepEqual(guide(ordinary, {}, null), { kind: "cannotAnswerOffline", question: ordinary, reason: "unavailable" });
  assert.equal(guide(ordinary, {}, () => ({ status: "ready", intent: "first_customer" })).reason, "unavailable");
  assert.equal(guide(ordinary, {}, () => ({
    ...founderQuestionIntake({ question: ordinary, idea, buyer }), nextStep: "not-an-allowlisted-step",
  })).reason, "otherDecision");
});
