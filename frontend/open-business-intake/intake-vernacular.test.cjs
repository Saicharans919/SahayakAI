"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = (file) => fs.readFileSync(path.join(__dirname, file), "utf8");
const host = source("index.html");
const intakeSource = source("intake.js");
const helperSource = source("vernacular-clues.js");
const scenario = (question, fields = {}) => ({
  idea: "A fictional service fixing the hinges on folding chairs",
  buyer: "Theatre groups", question, ...fields,
});
const shape = (result) => ({
  status: result.status, intent: result.intent, clarification: result.clarification,
  intents: Array.from(result.matchedIntents), unknowns: Array.from(result.unknowns),
});
const boot = (scripts, globals = {}) => {
  const sandbox = vm.createContext(globals);
  for (const file of scripts) {
    const code = file === "intake.js" ? intakeSource : helperSource;
    vm.runInContext(code, sandbox, { filename: file });
  }
  return sandbox.OpenBusinessIntake;
};
const wired = boot(["vernacular-clues.js", "intake.js"]);

test("the wired HTML loads the optional classic cue helper first without a new route or export", () => {
  const scripts = [...host.matchAll(/<script defer src="([^"]+)"><\/script>/gu)].map((m) => m[1]);
  const start = scripts.indexOf("intake.js");
  assert.ok(start > 0);
  assert.equal(scripts[start - 1], "vernacular-clues.js");
  assert.equal(scripts.filter((name) => name === "vernacular-clues.js").length, 1);
  assert.deepEqual(Object.keys(wired), ["intake"]);
  const e = boot(scripts.slice(start - 1, start + 1));
  assert.equal(e.intake(scenario("Where do I find people who would pay for a repair?")).intent, "first_customer");
});

test("first sale and first paying-buyer paraphrases reach the same non-transactional planning route", () => {
  for (const question of [
    "మొదటి అమ్మకం ఎలా చేయాలి?", "మొదట కొనే వాళ్లు ఎక్కడ దొరుకుతారు?",
    "पहली बिक्री कैसे करूँ?", "पहले खरीदार कहाँ मिलेंगे?",
    "How can I make my first sale?", "Where do I find people who would pay for a repair?",
  ]) {
    const result = wired.intake(scenario(question));
    assert.deepEqual(shape(result), {
      status: "ready", intent: "first_customer", clarification: null,
      intents: ["first_customer"], unknowns: [],
    }, question);
    assert.equal(result.facts.question, question);
    assert.equal(result.nextStep, "try_one_customer_conversation");
    const missing = wired.intake(scenario(question, { buyer: "" }));
    assert.equal(missing.intent, "first_customer");
    assert.equal(missing.status, "clarify");
    assert.equal(missing.clarification, "likely_buyer");
  }
});

test("current local pricing words set an evidence need without guessing a place, value or source", () => {
  for (const question of [
    "  ఈ రోజు ఇక్కడ పెట్టెలు ఎంతకు దొరుకుతున్నాయి?  ",
    " आज यहाँ डिब्बे कितने के मिल रहे हैं? ",
    "  How much are these boxes going for around here?  ",
  ]) {
    const missing = wired.intake(scenario(question));
    assert.deepEqual(shape(missing), {
      status: "evidence_needed", intent: "rate_evidence", clarification: "operating_locality",
      intents: ["rate_evidence"], unknowns: ["dated_matching_local_quotes", "operating_locality"],
    }, question);
    assert.equal(missing.nextStep, "current_evidence_unavailable_offline");
    assert.equal(missing.facts.locality, null);
    assert.equal(missing.facts.question, question);
    assert.equal(missing.factSource, "user_provided_unverified");
    assert.equal(missing.routingMode, "deterministic_clues");
    assert.equal(missing.offline, true);
    assert.equal(missing.assumptions.length, 0);
    assert.equal(Object.hasOwn(missing, "price"), false);
    const existing = wired.intake(scenario(question, { locality: " Fictional paper lane " }));
    assert.equal(existing.clarification, null);
    assert.deepEqual(Array.from(existing.unknowns), ["dated_matching_local_quotes"]);
    assert.equal(existing.facts.locality, " Fictional paper lane ");
  }
});

test("an actual current rate and a pricing plan both survive one question without doubling matching rows", () => {
  for (const question of [
    "ఎంతకు అమ్మాలి, ఈ రోజు పెట్టెలు ఎన్ని రూపాయలకు దొరుకుతున్నాయి?",
    "कीमत तय कैसे करूँ, और आज यहाँ डिब्बे कितने के मिल रहे हैं?",
    "What should I charge, and how much are boxes going for around here?",
  ]) {
    const result = wired.intake(scenario(question));
    assert.deepEqual(shape(result), {
      status: "evidence_needed", intent: "multiple_intents", clarification: "choose_first_question",
      intents: ["rate_evidence", "pricing_plan"], unknowns: ["dated_matching_local_quotes", "operating_locality"],
    }, question);
    assert.equal(result.nextStep, "separate_planning_from_evidence");
    assert.equal(result.facts.question, question);
  }
  const same = wired.intake(scenario("How much are boxes going for nearby today? What are the current prices?"));
  assert.deepEqual(Array.from(same.matchedIntents), ["rate_evidence"]);
});

test("explicit loan opt-outs are local, not permission to drop actual funding, policy or regulated enquiries", () => {
  for (const question of [
    "అప్పు వద్దు. మొదటి కస్టమర్‌ను ఎలా వెతకాలి?",
    "लोन नहीं चाहिए। पहला ग्राहक कैसे ढूँढूँ?",
    "I don't want a loan. How can I find my first customer?",
  ]) {
    const result = wired.intake(scenario(question));
    assert.equal(result.status, "ready");
    assert.equal(result.intent, "first_customer");
    assert.deepEqual(Array.from(result.matchedIntents), ["first_customer"], question);
    assert.equal(result.facts.question, question);
  }
  for (const question of [
    "అప్పు వద్దు. కానీ సబ్సిడీ ఎలా పొందాలి?",
    "लोन नहीं चाहिए। लेकिन क्या सब्सिडी मिलेगी?",
    "I don't want a loan. What about a government grant?",
    "I don't want a loan. How can I find my first customer and get one?",
    "I don't want a loan? How can I find my first customer?",
  ]) {
    const result = wired.intake(scenario(question));
    assert.equal(result.status, "evidence_needed");
    assert.ok(result.matchedIntents.includes("funding_evidence"), question);
    assert.ok(result.unknowns.includes("funding_terms_and_eligibility"), question);
  }
  const regulated = wired.intake(scenario(
    "I don't want a loan. How can I find my first customer? Do I need a permit for patient treatment?"));
  assert.deepEqual(Array.from(regulated.matchedIntents),
    ["funding_evidence", "policy_evidence", "regulated_evidence", "first_customer"]);
});

test("the standard Telugu loan term keeps affirmative funding but not an explicit opt-out", () => {
  const affirmative = "ఈ పనికి రుణం ఎలా దొరుకుతుంది?";
  const original = boot(["intake.js"]).intake(scenario(affirmative));
  const added = wired.intake(scenario(affirmative));
  for (const result of [original, added]) {
    assert.equal(result.status, "evidence_needed");
    assert.equal(result.intent, "funding_evidence");
    assert.deepEqual(Array.from(result.matchedIntents), ["funding_evidence"]);
    assert.ok(result.unknowns.includes("funding_terms_and_eligibility"));
    assert.equal(result.facts.question, affirmative);
  }
  const optOut = "రుణం అవసరం లేదు. తొలి అమ్మకం ఎలా చేయాలి?";
  const result = wired.intake(scenario(optOut));
  assert.equal(result.status, "ready");
  assert.equal(result.intent, "first_customer");
  assert.deepEqual(Array.from(result.matchedIntents), ["first_customer"]);
  assert.equal(result.facts.question, optOut);
  const reversal = "రుణం వద్దు. కానీ రుణం ఎలా దొరుకుతుంది?";
  assert.equal(wired.intake(scenario(reversal)).intent, "funding_evidence");
});

test("privacy, input/payload and safety gates run before the optional cue reads a question", () => {
  let calls = 0;
  const api = boot(["intake.js"], { OpenBusinessVernacularClues: {
    inspect() { calls++; return {}; },
  } });
  const denied = [
    [scenario("How much are boxes going for nearby? example@routing.invalid"), "privacy", true],
    [scenario("నా మొదటి అమ్మకం ఎలా చేయాలి? ౦౦౦౦ ౦౦౦౦ ౦౦౦౦"), "privacy", true],
    [scenario("पहला ग्राहक कैसे ढूँढूँ? ०००० ०००० ००००"), "privacy", true],
    [scenario("How much are boxes going for nearby?\u0000"), "input_format", true],
    [scenario({ attempted: "non-text question" }), "input_format", true],
    [scenario("How much are boxes going for nearby?" + " ".repeat(601)), "input_format", true],
    [scenario("How much are boxes going for nearby?", { idea: "ransomware" }), "safety", false],
    [scenario(" "), "open_business_idea", true],
    [null, "open_intake", true],
  ];
  for (const [input, expected, fieldCleared] of denied) {
    const accepted = api.intake(input);
    assert.equal(accepted.intent, expected);
    if (fieldCleared) assert.equal(accepted.facts.question, null);
  }
  assert.equal(calls, 0);
  assert.equal(api.intake(scenario("How can I make my first sale?")).intent, "first_customer");
  assert.equal(calls, 1);
});

test("CommonJS and unavailable helper preserve the legacy API and exact standalone results", () => {
  const module = { exports: {} };
  vm.compileFunction(intakeSource, ["module"], { filename: "intake.js" })(module);
  const common = module.exports;
  const classic = boot(["intake.js"]);
  const throws = boot(["intake.js"], { OpenBusinessVernacularClues: {
    inspect() { throw new Error("unavailable test helper"); },
  } });
  const unexpected = boot(["intake.js"], { OpenBusinessVernacularClues: { inspect: {} } });
  assert.deepEqual(Object.keys(common), ["intake"]);
  for (const question of ["Where do I find people who would pay for a repair?",
    "How much are these boxes going for around here?", "I don't want a loan. How can I find my first customer?"]) {
    const state = JSON.stringify(common.intake(scenario(question)));
    for (const candidate of [classic, throws, unexpected]) {
      assert.equal(JSON.stringify(candidate.intake(scenario(question))), state, question);
    }
  }
  assert.equal(common.intake(scenario("How much are these boxes going for around here?")).intent, "open_question");
  assert.equal(wired.intake(scenario("How much are these boxes going for around here?")).intent, "rate_evidence");
});

test("unrelated ambiguity and typed clear remain outside the new cue change", () => {
  for (const question of [
    "What should I look at if the paper looks like a different colour in the evening?",
    "पहली बिक्री रद्द हो जाए तो क्या करूँ?",
    "మొదటి అమ్మకం రద్దు అయితే ఏం చేయాలి?",
    "Stop and clear what I entered.",
  ]) {
    const result = wired.intake(scenario(question));
    assert.equal(result.intent, "open_question");
    assert.equal(result.nextStep, "clarify_the_decision_without_guessing");
    assert.equal(result.facts.question, question);
  }
});
