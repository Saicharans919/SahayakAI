import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { guideFounderQuestion } from "./business-question-model.ts";
import { createOpenBusinessIntake, founderQuestionIntake, isDirectFirstOrderQuestion } from "./question-engine/intake.js";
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

test("preserves the exact historical factory bodies outside the reviewed Telugu offer and direct operating proof deltas", () => {
  for (const [name, active] of [["vernacular-clues", createVernacularClues], ["intake", createOpenBusinessIntake]]) {
    const original = history[name].trimEnd().split("})(globalThis, ")[1].slice(0, -2).replace(/\r\n/g, "\n");
    let promoted = active.toString().replace(/\r\n/g, "\n");
    if (name === "vernacular-clues") {
      const oneDelta = /\n  \/\/ BEGIN active Telugu market-offer cue\n[\s\S]+?\n  \/\/ END active Telugu market-offer cue/g;
      assert.equal([...promoted.matchAll(oneDelta)].length, 1);
      promoted = promoted.replace(oneDelta, "");
      const operatingProof = /\n  \/\/ BEGIN active direct first-order question proof\n[\s\S]+?\n  \/\/ END active direct first-order question proof/g;
      assert.equal([...promoted.matchAll(operatingProof)].length, 1);
      promoted = promoted.replace(operatingProof, "");
      for (const [newText, oldText] of [
        ["    || (teScope.test(part) && teAcquiring.test(part))\n    || teMarketOffer(part);",
          "    || (teScope.test(part) && teAcquiring.test(part));"],
        ["          || ((rateLead.test(part.text) || teMarketOffer(part.text)) && rate(part.text))))) {",
          "          || (rateLead.test(part.text) && rate(part.text))))) {"],
        [String.raw`steps)\b(?<object>[^.!?;,]{0,70})\bfrom`, String.raw`steps)\b[^.!?;,]{0,70}\bfrom`],
        [String.raw`\s+से\s+(?<object>[^.!?;,]{0,35}?)(?<handover>देने|सौंपने|पहुँचाने|पहुंचाने|काम\s+पूरा\s+करने)`,
          String.raw`\s+से\s+[^.!?;,]{0,35}?(?:देने|सौंपने|पहुँचाने|पहुंचाने|काम\s+पूरा\s+करने)`],
        [String.raw`(?:నుంచి|నుండి)\s+(?<object>[^.!?;,]{0,35}?)(?:ఇచ్చే|అందించే|అప్పగించే)`,
          String.raw`(?:నుంచి|నుండి)\s+[^.!?;,]{0,35}?(?:ఇచ్చే|అందించే|అప్పగించే)`],
        ["    const operatingPlan = ordinary.some((part) => workflow.some((pattern) => pattern.test(part.text)))\n      || hasTeluguEndpointAliasQuestion(question);",
          "    const operatingPlan = ordinary.some((part) => workflow.some((pattern) => pattern.test(part.text)));"],
        ["return Object.freeze({ inspect, isDirectFirstOrderQuestion });", "return Object.freeze({ inspect });"],
      ]) {
        assert.equal(promoted.split(newText).length, 2, "Each deliberate call or capture delta must occur exactly once");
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

const explicitFirstOrder = [
  "  How should I manage my first booking from receiving a request through handing it over?  ",
  "What steps should I follow from the first request to delivery?",
  "पहला ऑर्डर लेने से उसे ग्राहक को सौंपने तक क्या-क्या करूँ?",
  "एक ऑर्डर मिलने से उसे देने तक कौन-कौन से कदम उठाऊँ?",
  "నా మొదటి ఆర్డర్ వచ్చిన దగ్గర నుంచి కస్టమర్‌కి అందించే వరకు ఏం చేయాలి?",
  "ఒక పని అడిగిన దగ్గర నుంచి అది అప్పగించే వరకు ఏయే దశలు పాటించాలి?",
];
test("affirmative first request-to-handover questions offer practice in TE/HI/EN, preserve words, and don't require a buyer", () => {
  for (const question of explicitFirstOrder) {
    const route = founderQuestionIntake({ idea, question });
    assert.equal(route.status, "ready");
    assert.deepEqual(route.matchedIntents, ["operating_plan"]);
    assert.equal(route.nextStep, "write_one_order_from_request_to_delivery");
    assert.deepEqual(guide(question, { buyer: "" }),
      { kind: "practice", question, next: "operatingPlan", buyerMissing: false });
    assert.deepEqual(guide(question, { idea: "", buyer: "" }), { kind: "addIdea", question });
  }
});

test("a legacy operations noun, quoted condition, negation, or unframed workflow never opens an operating suggestion", () => {
  const [english, , hindi, , telugu] = explicitFirstOrder;
  const noun = "Show me the workflow?";
  assert.equal(founderQuestionIntake({ idea, question: noun }).intent, "operating_plan");
  for (const question of [
    noun, "Delivery plan", "ऑर्डर कैसे?", "ఆర్డర్లు ఎలా?",
    "How can I manage from booking to delivery?", // no first order or one-order scope
    "How do I plan my first order?",
    "How should I handle my first order from booking to delivery", // no explicit question
    "How should I manage my first order except from booking to delivery?",
    "How do I plan to avoid handling my first order from booking to delivery?",
    "How should I manage my first order if the buyer asks from booking to delivery?",
    "If I get a job, " + english.trim(),
    "I am not asking: " + english.trim(),
    "'" + english.trim() + "'",
    "“" + telugu + "”",
    "Someone asked: " + hindi,
    "पहला ऑर्डर लेने से सौंपने से मना करके देने तक क्या करूँ?",
    "पहला ऑर्डर लेने से काम पूरा करने तक क्या करूँ?", // completion wording without handover
    "अगर " + hindi,
    "నా మొదటి ఆర్డర్ వచ్చిన దగ్గర నుంచి ఇవ్వకూడదని చెప్పి అందించే వరకు ఏం చేయాలి?",
    "మొదటి ఆర్డర్ వచ్చిన దగ్గర నుంచి ఇవ్వకపోయినా అందించే వరకు ఏం చేయాలి?",
    telugu + " అని అడిగారు.",
    "“" + hindi + "” फिर बताइए।",
    english.trim() + "\nPlease remember the discussion.",
  ]) {
    const value = guide(question);
    assert.equal(value.kind, "cannotAnswerOffline", question);
    assert.equal(value.question, question, question);
    assert.equal(guide(question, { idea: "" }).kind, "cannotAnswerOffline", "No misleading Add Idea for " + question);
  }
});

test("direct wording cannot bypass the exact operating tuple, privacy, permits, funding, or other genuine intents", () => {
  const question = explicitFirstOrder[0];
  const tuple = founderQuestionIntake({ question, idea, buyer });
  for (const change of [
    { nextStep: "write_a_new_plan" }, { status: "clarify" }, { matchedIntents: [] },
    { matchedIntents: ["operating_plan", "first_customer"] }, { intent: "first_customer" },
  ]) {
    assert.equal(guide(question, {}, () => ({ ...tuple, ...change })).kind, "cannotAnswerOffline");
    assert.equal(guide(question, { idea: "" }, () => ({ ...tuple, ...change })).kind, "cannotAnswerOffline");
  }
  assert.equal(guide("Workflow?", {}, () => tuple).kind, "cannotAnswerOffline");
  assert.equal(guide(question, { idea: "" }, () => tuple).kind, "cannotAnswerOffline");
  assert.deepEqual(guide(question + "\nSample contact: first@example.invalid"), { kind: "blocked", issue: "private" });
  for (const tail of [
    "Which business permits do I need?",
    "Can I get a loan?",
    "How much startup cost should I plan for?",
    "How can I find my first customer?",
    "What are current prices?",
  ]) assert.equal(guide(question + " " + tail).reason, "mixed", tail);
  assert.equal(guide("I don’t want a loan. " + question).reason, "mixed",
    "The existing opt-out is not broadened to a new practice route");
});

test("the three Telugu endpoint spellings preserve the single-order handover gate and its abstentions", () => {
  const suffixes = ["వరకు", "వరకూ", "దాకా"];
  for (const connector of suffixes) {
    const question = `మొదటి ఆర్డర్ వచ్చిన దగ్గర నుంచి అది కస్టమర్‌కి అందించే ${connector} ఏం చేయాలి?`;
    assert.equal(isDirectFirstOrderQuestion(question), true, question);
    const tuple = founderQuestionIntake({ question, idea, buyer });
    assert.equal(tuple.status, "ready");
    assert.equal(tuple.intent, "operating_plan");
    assert.deepEqual(tuple.matchedIntents, ["operating_plan"]);
    assert.equal(tuple.nextStep, "write_one_order_from_request_to_delivery");
    assert.deepEqual(guide(question, { buyer: "" }),
      { kind: "practice", question, next: "operatingPlan", buyerMissing: false });
    assert.deepEqual(guide(question, { idea: "", buyer: "" }), { kind: "addIdea", question });
    assert.equal(guide(question, {}, () => ({ ...tuple, nextStep: "another_step" })).kind, "cannotAnswerOffline");
    assert.equal(guide(question, {}, () => ({ ...tuple, matchedIntents: ["operating_plan", "first_customer"] })).kind, "cannotAnswerOffline");

    for (const unrelated of [
      "“" + question + "”",
      "ఒకవేళ " + question,
      question.replace("ఆర్డర్ వచ్చిన", "ఆర్డర్ రద్దయిన"),
      question.replace("అది కస్టమర్‌కి", "ఇవ్వకూడదని చెప్పి"),
      question.replace("మొదటి ", ""),
      question.replace("ఏం చేయాలి?", "ఏం చేయాలి రద్దయితే?"),
      question.replace("?", ""),
      question.replace(connector, connector + "నా"),
    ]) {
      assert.equal(isDirectFirstOrderQuestion(unrelated), false, unrelated);
      const output = guide(unrelated);
      assert.equal(output.kind, "cannotAnswerOffline", unrelated);
      assert.equal(guide(unrelated, { idea: "" }).kind, "cannotAnswerOffline", unrelated);
    }
    // A malformed alias phrase must not hide otherwise valid cost or price guidance.
    if (connector !== "వరకు") {
      const roleLess = question.replace("మొదటి ", "");
      const refused = question.replace("అది కస్టమర్‌కి", "ఇవ్వకూడదని చెప్పి");
      const cost = "మొదలు పెట్టడానికి ఎంత ఖర్చు పడుతుంది?";
      const price = "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?";
      for (const fragment of [roleLess, refused, "“" + question + "”", "ఒకవేళ " + question]) {
        for (const separator of fragment.startsWith("“") ? ["; "] : [" ", "; "]) {
          const joinedCost = fragment + separator + cost;
          const joinedPrice = fragment + separator + price;
          assert.deepEqual(founderQuestionIntake({ question: joinedCost, idea, buyer }).matchedIntents, ["cost_plan"]);
          assert.deepEqual(guide(joinedCost), { kind: "practice", next: "assumptionEstimate", question: joinedCost, buyerMissing: false });
          assert.deepEqual(founderQuestionIntake({ question: joinedPrice, idea, buyer }).matchedIntents, ["rate_evidence"]);
          assert.deepEqual(guide(joinedPrice), { kind: "localPriceUnavailable", next: "writtenQuoteTerms", question: joinedPrice });
        }
      }
    }
    assert.deepEqual(guide(question + " demo@example.invalid"), { kind: "blocked", issue: "private" });
    for (const distinct of [
      "Which business permits do I need?",
      "Can I get a loan?",
      "మొదలు పెట్టడానికి ఎంత ఖర్చు పడుతుంది?",
      "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    ]) {
      const compound = question + " " + distinct;
      assert.equal(isDirectFirstOrderQuestion(compound), false, compound);
      assert.equal(guide(compound).reason, "mixed", compound);
    }
  }
});
