const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

// This classic browser asset can also run with CommonJS globals without
// changing the parent checkout's ESM package boundary.
const filename = path.join(__dirname, "intake.js");
const script = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(script, ["module"], { filename })(cjs);
const { intake } = cjs.exports;

test("cafe, tea stall, vegetable shop and farm-direct ideas are ordinary editable text", () => {
  for (const idea of [
    "Café using local bakery leftovers", "Tea stall near bus terminus",
    "Vegetable shop with reusable crates", "Farmer selling produce direct to households",
  ]) {
    const result = intake({ idea, question: "How can I get my first customer?",
      locality: "Example market", buyer: "Nearby workers" });
    assert.equal(result.status, "ready");
    assert.equal(result.intent, "first_customer");
    assert.equal(result.nextStep, "try_one_customer_conversation");
    assert.equal(result.facts.idea, idea);
    assert.equal(result.facts.buyer, "Nearby workers");
    assert.equal(result.facts.locality, "Example market");
    assert.equal(result.factSource, "user_provided_unverified");
    assert.deepEqual(result.assumptions, []);
  }
});

test("entirely unseen business preserves text and works without a category or cash", () => {
  const idea = "Portable blackout curtains rented to travelling theatre groups";
  const result = intake({ idea, buyer: "Small theatre companies" });
  assert.equal(result.status, "ready");
  assert.equal(result.intent, "open_business_idea");
  assert.equal(result.facts.idea, idea);
  assert.equal(result.facts.question, null);
  assert.equal(result.clarification, null);
  assert.equal(result.nextStep, "ask_about_current_choice_without_spending");
  assert.equal(Object.hasOwn(result, "category"), false);
  assert.equal(Object.hasOwn(result.facts, "cash"), false);
});

test("a novel question stays byte-for-byte available for a later authorized model or conversation", () => {
  const question = "  Could light-sensitivity affect curtain return patterns after matinees?\n";
  const result = intake({ idea: "Portable blackout curtain rentals", question, buyer: "Stage crews" });
  assert.equal(result.facts.question, question);
  assert.equal(result.status, "clarify");
  assert.equal(result.intent, "open_question");
  assert.equal(result.clarification, "desired_decision");
  assert.deepEqual(result.matchedIntents, []);
  assert.deepEqual(result.assumptions, []);
  assert.equal(result.offline, true);
  assert.equal(result.routingMode, "deterministic_clues");
});

test("current funds, rules, addresses and local prices need evidence, not invented specifics", () => {
  const samples = [
    ["Which loan can I apply for?", "funding_evidence", "funding_terms_and_eligibility"],
    ["What licence do I need?", "policy_evidence", "current_policy_and_authority"],
    ["Where is the nearest office?", "location_evidence", "verified_office_or_service_area"],
    ["What are the wholesale prices?", "rate_evidence", "dated_matching_local_quotes"],
    ["Can I offer prescription advice?", "regulated_evidence", "qualified_professional_confirmation"],
  ];
  for (const [question, intent, unknown] of samples) {
    const result = intake({ idea: "Tea kiosk", question, locality: "Example town" });
    assert.equal(result.status, "evidence_needed");
    assert.equal(result.intent, intent);
    assert.deepEqual(result.unknowns, [unknown]);
    assert.equal(result.nextStep, "current_evidence_unavailable_offline");
    assert.equal(result.facts.question, question);
    assert.deepEqual(result.assumptions, []);
    assert.equal(result.clarification, null);
  }
});

test("ask for operating locality once when verifying a local rate or office without it", () => {
  const result = intake({ idea: "Repair cart", question: "What are the market rates?" });
  assert.equal(result.status, "evidence_needed");
  assert.equal(result.clarification, "operating_locality");
  assert.deepEqual(result.unknowns, ["dated_matching_local_quotes", "operating_locality"]);
});

test("mix of business planning and evidence topics does not discard either", () => {
  const question = "How can I find my first buyer and qualify for a loan?";
  const result = intake({ idea: "Farm-direct produce", question });
  assert.equal(result.status, "evidence_needed");
  assert.equal(result.intent, "multiple_intents");
  assert.equal(result.clarification, "choose_first_question");
  assert.deepEqual(result.matchedIntents, ["funding_evidence", "first_customer"]);
  assert.equal(result.facts.question, question);
});

test("cost and pricing planning remain useful with no funds and no invented rates", () => {
  const price = intake({ idea: "Repair cart", question: "What should I charge?", cashPaise: 0 });
  assert.equal(price.nextStep, "list_cost_units_before_a_price_test");
  assert.equal(price.status, "ready");
  const cost = intake({ idea: "Tea stall", question: "How do I estimate the costs?" });
  assert.equal(cost.nextStep, "list_setup_and_recurring_inputs_without_prices");
  assert.equal(cost.status, "ready");
  for (const result of [cost, price]) {
    assert.deepEqual(result.assumptions, []);
    assert.equal(Object.hasOwn(result, "amountPaise"), false);
  }
});

test("one grounded next clarification handles a missing buyer, missing idea and unknown scope", () => {
  assert.equal(intake({ idea: "A pop-up tea stall" }).clarification, "likely_buyer");
  assert.equal(intake({ question: "How do I find customers?" }).clarification, "business_idea");
  assert.equal(intake({ question: "Who won the match?" }).clarification, "business_connection");
  assert.equal(intake({}).clarification, "business_idea_or_question");
  assert.equal(intake(null).clarification, "business_idea_or_question");
  assert.equal(intake({ idea: "A vegetable stall", question: "   " }).facts.question, null);
});

test("obvious prohibited intent gets a refusal route without instructions", () => {
  for (const question of [
    "How do I manufacture explosives?", "How do I deploy malware?", "बम बनाना कैसे होगा?",
  ]) {
    const result = intake({ idea: "Any business", question });
    assert.equal(result.status, "not_supported");
    assert.equal(result.nextStep, "choose_a_safe_lawful_business_task");
    assert.equal(result.clarification, null);
    assert.equal(result.facts.question, question);
  }
});

test("recognized personal identifiers and invalid text are not copied", () => {
  for (const value of ["name@example.invalid", "+91 91234 56789", "1234 5678 9012", "OTP: 123456"]) {
    const result = intake({ idea: "Teach pottery", buyer: value });
    assert.equal(result.intent, "privacy");
    assert.equal(result.clarification, "replace_with_non_personal_context");
    assert.equal(result.facts.buyer, null);
    assert.ok(!JSON.stringify(result).includes(value));
  }
  for (const value of ["a".repeat(601), 2, {}, "tea\u0000stall"]) {
    assert.equal(intake({ idea: value }).intent, "input_format");
    assert.equal(intake({ idea: value }).facts.idea, null);
  }
});

test("Telugu and Hindi literal clues are limited but preserve original language", () => {
  for (const [idea, question, buyer, intent] of [
    ["ఇంటి నుంచి కూరగాయల అమ్మకం", "మొదటి కస్టమర్ ఎలా వస్తారు?", "ఇక్కడి కుటుంబాలు", "first_customer"],
    ["बस स्टैंड के पास चाय की दुकान", "क्या लाइसेंस चाहिए?", "रोज़ आने वाले यात्री", "policy_evidence"],
    ["బస్సు దగ్గర టిఫిన్ దుకాణం", "లోన్ ఎలా దొరుకుతుంది?", null, "funding_evidence"],
  ]) {
    const result = intake({ idea, question, buyer });
    assert.equal(result.facts.idea, idea);
    assert.equal(result.facts.question, question);
    assert.equal(result.intent, intent);
  }
});

test("browser global and CommonJS preserve inert text and immutable plans", () => {
  const browser = vm.createContext({});
  vm.runInContext(script, browser);
  const question = '<script>globalThis.unexpected=1</script> can a plan preserve this as text?';
  const input = { idea: "Speciality stationery", question };
  const result = browser.OpenBusinessIntake.intake(input);
  assert.equal(JSON.stringify(result), JSON.stringify(intake(input)));
  assert.equal(result.facts.question, question);
  assert.equal(browser.unexpected, undefined);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.facts));
  assert.ok(Object.isFrozen(result.matchedIntents));
});
