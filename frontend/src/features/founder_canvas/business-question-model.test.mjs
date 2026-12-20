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

test("preserves the exact historical factory bodies outside the reviewed Telugu offer delta, without browser globals", () => {
  for (const [name, active] of [["vernacular-clues", createVernacularClues], ["intake", createOpenBusinessIntake]]) {
    const original = history[name].trimEnd().split("})(globalThis, ")[1].slice(0, -2).replace(/\r\n/g, "\n");
    let promoted = active.toString().replace(/\r\n/g, "\n");
    if (name === "vernacular-clues") {
      const oneDelta = /\n  \/\/ BEGIN active Telugu market-offer cue\n[\s\S]+?\n  \/\/ END active Telugu market-offer cue/g;
      assert.equal([...promoted.matchAll(oneDelta)].length, 1);
      promoted = promoted.replace(oneDelta, "");
      for (const [newText, oldText] of [
        ["    || (teScope.test(part) && teAcquiring.test(part))\n    || teMarketOffer(part);",
          "    || (teScope.test(part) && teAcquiring.test(part));"],
        ["          || ((rateLead.test(part.text) || teMarketOffer(part.text)) && rate(part.text))))) {",
          "          || (rateLead.test(part.text) && rate(part.text))))) {"],
      ]) {
        assert.equal(promoted.split(newText).length, 2, "The only changed call placements are deliberate");
        promoted = promoted.replace(newText, oldText);
      }
    }
    assert.equal(promoted, original);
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

const observedTeluguOffer = "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?";
test("the active Telugu offer cue covers different goods and word order, without inventing a price", () => {
  assert.equal(guide(observedTeluguOffer, {}, oldEngine).reason, "unrecognized", "Historical behavior stays frozen");
  for (const question of [
    observedTeluguOffer,
    "ఈ సంతలో ఇవాళ ఒక మల్లె పూల కట్టకి ఎంత చెల్లిస్తున్నారు?",
    "ప్రస్తుతం మన మార్కెట్‌లో జొన్న బస్తాకి ఎన్ని రూపాయలు ఇస్తున్నారు?",
    "మన మార్కెట్‌లో ప్రస్తుతం పాలు లీటరుకు ఎంత చెల్లిస్తున్నారు?",
    "మా సంతలో మొక్కజొన్నకి ఇవాళ ధర ఎంత?",
  ]) assert.deepEqual(guide(question), { kind: "localPriceUnavailable", question, next: "writtenQuoteTerms" });
});

test("does not generalize Telugu how-much, recipients, giving quantity or time", () => {
  for (const question of [
    "మా సంతలో ఇప్పుడు ఎంత ఇస్తున్నారు?",
    "ఇప్పుడు మొక్కజొన్న కంకికి ఎంత ఇస్తున్నారు?",
    "మా సంతలో మొక్కజొన్న కంకికి ఎంత ఇస్తున్నారు?",
    "మా సంతలో రేపు మొక్కజొన్న కంకికి ఎంత ఇస్తున్నారు?",
    "మా సంతలో నిన్న మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    "మా సంతలో ఇప్పుడు ఎంతసేపు ఆగాలి?",
    "మా సంతలో రైతుకి ఇప్పుడు ఎంత ధాన్యం ఇస్తున్నారు?",
    "మా సంతలో ఒక్కో రైతుకి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    "మా సంతలో చిన్న వ్యాపారులకి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    "మా సంతలో ఇప్పుడు కొత్త సభ్యులకి ఎంత ఇస్తున్నారు?",
    "మా సంతలో మన సంఘానికి ఇప్పుడు ఎన్ని రూపాయలు ఇస్తున్నారు?",
    "ఈ సంతలో ఇవాళ యువ సహాయకులకి ఎన్ని రూపాయలు చెల్లిస్తున్నారు?",
    "మా సంతలో ఆ వస్తువుకి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు అని విన్నాను.",
    "“మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?” అని ఊహించండి.",
  ]) assert.deepEqual(guide(question), { kind: "cannotAnswerOffline", question, reason: "unrecognized" }, question);
});

test("privacy, regulated topics, and genuine multi-intent still prevent the local quote recommendation", () => {
  assert.deepEqual(guide(observedTeluguOffer + "\nసంప్రదించండి: sample@example.invalid"),
    { kind: "blocked", issue: "private" });
  for (const anotherDecision of [
    "ఈ పనికి లైసెన్స్ కావాలా?",
    "వైద్య చికిత్స ఏది?",
    "నాకు ఏ రుణం వస్తుంది?",
    "మొదటి కస్టమర్ ఎలా దొరుకుతారు?",
  ]) assert.equal(guide(observedTeluguOffer + " " + anotherDecision).reason, "mixed", anotherDecision);
  const noLoan = "నాకు రుణం వద్దు. " + observedTeluguOffer;
  assert.deepEqual(guide(noLoan), { kind: "localPriceUnavailable", question: noLoan, next: "writtenQuoteTerms" });
  assert.equal(guide("నాకు రుణం వద్దా? " + observedTeluguOffer).reason, "mixed");
  assert.equal(guide("నాకు రుణం వద్దు. మా సంతలో చిన్న వ్యాపారులకి ఇప్పుడు ఎంత ఇస్తున్నారు?").reason, "evidence");
  assert.equal(guide(noLoan + " కానీ ఒకటి తీసుకోవచ్చా?").reason, "mixed");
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
