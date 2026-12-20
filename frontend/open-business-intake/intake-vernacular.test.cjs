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

test("the eight Wave 12 misses now use the existing workflow, setup or evidence row", () => {
  const baseline = boot(["intake.js"]);
  const cases = [
    ["ఒకరు పని అడిగిన దగ్గర నుంచి ఇచ్చే వరకు ఏం చేయాలి?", "operating_plan"],
    ["काम माँगने से सामान देने तक कौन-कौन से कदम रखूँ?", "operating_plan"],
    ["How should I handle a request from booking to handover?", "operating_plan"],
    ["ఈ పని మొదలుపెట్టడానికి ఎంత డబ్బు పడుతుంది?", "cost_plan"],
    ["यह काम शुरू करने में कितने पैसे लगेंगे?", "cost_plan"],
    ["How much money will I need to get this going?", "cost_plan"],
    ["ఈ పని కోసం దరఖాస్తు ఎక్కడ ఇవ్వాలి?", "location_evidence"],
    ["इस काम का फ़ॉर्म कहाँ जमा करूँ?", "location_evidence"],
  ];
  for (const [question, intent] of cases) {
    const original = "  " + question + "  ";
    const input = scenario(original);
    assert.equal(baseline.intake(input).intent, "open_question", question);
    const result = wired.intake(input);
    assert.equal(result.facts.question, original);
    assert.equal(result.facts.locality, null);
    assert.equal(result.factSource, "user_provided_unverified");
    assert.deepEqual(Array.from(result.assumptions), []);
    const evidence = intent === "location_evidence";
    assert.deepEqual(shape(result), {
      status: evidence ? "evidence_needed" : "ready",
      intent,
      clarification: evidence ? "operating_locality" : null,
      intents: [intent],
      unknowns: evidence ? ["verified_office_or_service_area", "operating_locality"] : [],
    }, question);
    assert.equal(result.nextStep, evidence ? "current_evidence_unavailable_offline"
      : intent === "cost_plan" ? "list_setup_and_recurring_inputs_without_prices"
      : "write_one_order_from_request_to_delivery");
    for (const key of ["address", "office", "authority", "fee", "amount", "price", "cost", "finance", "eligibility", "provider"]) {
      assert.equal(Object.hasOwn(result, key), false, key);
    }
    if (evidence) {
      const known = wired.intake(scenario(original, { locality: " Fictional paper lane " }));
      assert.equal(known.facts.locality, " Fictional paper lane ");
      assert.equal(known.clarification, null);
      assert.deepEqual(Array.from(known.unknowns), ["verified_office_or_service_area"]);
      assert.equal(known.nextStep, "current_evidence_unavailable_offline");
    }
  }
});

test("new rows deduplicate, retain their established order, and never suppress actual policy, funding or regulated co-intents", () => {
  const cases = [
    [
      "How much money will I need to get this going? What are the setup costs? How should I handle a request from booking to handover? Can you help me with a delivery plan?",
      ["cost_plan", "operating_plan"], [], "clarify", "choose_one_planning_step",
    ],
    [
      "ఈ పని కోసం దరఖాస్తు ఎక్కడ ఇవ్వాలి? ఈ పనికి కార్యాలయం ఎక్కడ ఉంది? ఈ పనికి లైసెన్స్ కావాలా?",
      ["policy_evidence", "location_evidence"],
      ["current_policy_and_authority", "verified_office_or_service_area", "operating_locality"],
      "evidence_needed", "separate_planning_from_evidence",
    ],
    [
      "इस काम का फ़ॉर्म कहाँ जमा करूँ? मरीज़ का इलाज? आज यहाँ डिब्बे कितने के मिल रहे हैं?",
      ["location_evidence", "rate_evidence", "regulated_evidence"],
      ["verified_office_or_service_area", "dated_matching_local_quotes", "qualified_professional_confirmation", "operating_locality"],
      "evidence_needed", "separate_planning_from_evidence",
    ],
    [
      "How much money will I need to get this going? How much are these boxes going for around here? What about a government grant?",
      ["funding_evidence", "rate_evidence", "cost_plan"],
      ["funding_terms_and_eligibility", "dated_matching_local_quotes", "operating_locality"],
      "evidence_needed", "separate_planning_from_evidence",
    ],
  ];
  for (const [question, intents, unknowns, status, nextStep] of cases) {
    const result = wired.intake(scenario(question));
    assert.equal(result.status, status);
    assert.equal(result.intent, "multiple_intents");
    assert.equal(result.clarification, "choose_first_question");
    assert.equal(result.nextStep, nextStep);
    assert.deepEqual(Array.from(result.matchedIntents), intents, question);
    const expected = status === "clarify" ? ["first_planning_question"] : unknowns;
    assert.deepEqual(Array.from(result.unknowns), expected, question);
  }
});

test("no new evidence or planning for where to sell, office supplies, cancellations, hypotheticals or unrelated contexts", () => {
  const without = boot(["intake.js"]);
  for (const question of [
    "ఈ పెట్టెలు ఎక్కడ అమ్మాలి?",
    "सामान किस इलाके में बेचूँ?",
    "Where can I buy office supplies for my shop?",
    "Which office should I deliver these boxes to?", // Legacy clause, not a new match.
    "Where is the nearest office for this?", // Legacy supported office inquiry.
    "ఈ పనికి delivery plan ఎలా పెట్టుకోవాలి?",
    "इस काम का delivery plan कैसे बनाऊँ?",
    "What should I do if a buyer cancels the job?",
    "ఆర్డర్ రద్దు అయితే ఏం చేయాలి?",
    "What if I need to find the municipal office someday?",
    "How much does it cost to start this permit application?",
    "What should I look at if the paper looks like a different colour in the evening?",
  ]) assert.equal(JSON.stringify(wired.intake(scenario(question))),
    JSON.stringify(without.intake(scenario(question))), question);
});

test("privacy, input/payload and safety gates run before the optional cue reads a question", () => {
  let calls = 0;
  const api = boot(["intake.js"], { OpenBusinessVernacularClues: {
    inspect() { calls++; return { operatingPlan: true, setupPlan: true, locationEvidence: true }; },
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
  assert.deepEqual(Array.from(api.intake(scenario("How can I make my first sale?")).matchedIntents),
    ["location_evidence", "first_customer", "cost_plan", "operating_plan"]);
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
  const malformedFlags = boot(["intake.js"], { OpenBusinessVernacularClues: {
    inspect() { return { operatingPlan: "true", setupPlan: 1, locationEvidence: [] }; },
  } });
  assert.deepEqual(Object.keys(common), ["intake"]);
  for (const question of ["Where do I find people who would pay for a repair?",
    "How much are these boxes going for around here?", "I don't want a loan. How can I find my first customer?",
    "How should I handle a request from booking to handover?", "How much money will I need to get this going?",
    "ఈ పని కోసం దరఖాస్తు ఎక్కడ ఇవ్వాలి?", "इस काम का फ़ॉर्म कहाँ जमा करूँ?"]) {
    const state = JSON.stringify(common.intake(scenario(question)));
    for (const candidate of [classic, throws, unexpected, malformedFlags]) {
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
