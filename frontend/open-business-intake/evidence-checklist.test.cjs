const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function local(name) {
  const filename = path.join(__dirname, name);
  const source = fs.readFileSync(filename, "utf8");
  const commonJs = { exports: {} };
  vm.compileFunction(source, ["module"], { filename })(commonJs);
  return commonJs.exports;
}
const intake = local("intake.js");
const { create, topicIds } = local("evidence-checklist.js");
const context = {
  idea: "Portable blackout curtain rental for small theatre companies",
  question: "What are the wholesale prices?",
  locality: "Fictional generic question area",
  buyer: "Small theatre groups",
};
const scope = { sellingKey: "fixture-sell", operatingKey: "fixture-work", deliveryKey: "fixture-drop" };
function begin(engine, edits = {}) {
  return engine.begin({ fictional: true, context, scope, ...edits });
}
function pick(engine, start, topic, extras = {}) {
  return engine.select({ draft: start.draft, selected: true, topic, ...extras });
}

test("arbitrary authored business question routes a topic without echoing context or claims", () => {
  const engine = create(intake);
  const result = begin(engine);
  assert.equal(result.status, "choose_topic");
  assert.deepEqual(result.topics, ["rate_evidence"]);
  assert.equal(result.check, null);
  assert.equal(result.referenceType, null);
  const shown = pick(engine, result, "rate_evidence", { localityRole: "delivery" });
  assert.equal(shown.status, "check");
  assert.equal(shown.referenceType, "dated_local_quote");
  assert.equal(shown.check, "match_exact_item_spec_unit_and_quantity");
  assert.equal(shown.value, null);
  assert.equal(shown.evidenceState, "not_verified");
  for (const privateText of [...Object.values(context), ...Object.values(scope)]) {
    assert.ok(!JSON.stringify(result).includes(privateText));
    assert.ok(!JSON.stringify(shown).includes(privateText));
  }
});

test("only explicit routed evidence selection is allowed, one topic at a time", () => {
  const engine = create(intake);
  const start = begin(engine, { context: { ...context, question:
    "What are the local prices, which licence applies, and how can I find my first customer?" } });
  assert.deepEqual(start.topics, ["policy_evidence", "rate_evidence"]);
  assert.deepEqual(topicIds, ["rate_evidence", "policy_evidence", "location_evidence", "funding_evidence"]);
  assert.equal(pick(engine, start, "first_customer", { localityRole: "selling" }).reason, "topic_not_routed");
  assert.equal(pick(engine, start, "funding_evidence").reason, "topic_not_routed");
  assert.equal(pick(engine, start, ["rate_evidence", "policy_evidence"]).reason, "topic_not_routed");
  assert.equal(pick(engine, start, "rate_evidence", { selected: "yes", localityRole: "selling" }).reason,
    "explicit_topic_selection_required");
  const permit = pick(engine, start, "policy_evidence", { localityRole: "operating" });
  assert.equal(permit.referenceType, "current_competent_authority_publication");
  const price = pick(engine, start, "rate_evidence", { localityRole: "delivery" });
  assert.equal(price.referenceType, "dated_local_quote");
  assert.equal(price.topic, "rate_evidence");
  assert.equal(engine.next({ draft: start.draft, previous: permit, continue: true }).reason,
    "stale_or_unopened_check");
});

test("rate steps explicitly require exact unit/quantity, place, date validity and all charges in sequence", () => {
  const engine = create(intake);
  const start = begin(engine);
  let step = pick(engine, start, "rate_evidence", { localityRole: "delivery" });
  for (const check of [
    "match_exact_item_spec_unit_and_quantity", "match_quote_to_the_selected_place_role",
    "check_quote_issue_date_and_valid_through", "check_all_charges_and_explicit_zero_separately",
  ]) {
    assert.equal(step.check, check);
    assert.equal(step.referenceType, "dated_local_quote");
    assert.equal(step.evidenceState, "not_verified");
    assert.equal(step.value, null);
    assert.equal(step.localityRole, "delivery");
    step = engine.next({ draft: start.draft, previous: step, continue: true });
  }
  assert.equal(step.status, "unknown");
  assert.equal(step.reason, "no_evidence_checked");
  assert.equal(step.check, null);
  assert.equal(step.evidenceState, "not_verified");
});

test("generic, selling, operating and delivery places are not interchangeable", () => {
  const engine = create(intake);
  const start = begin(engine, { scope: { sellingKey: "fixture-sell", operatingKey: "fixture-work" } });
  const role = pick(engine, start, "rate_evidence");
  assert.equal(role.clarification, "choose_place_role");
  assert.equal(role.referenceType, null);
  const place = pick(engine, start, "rate_evidence", { localityRole: "delivery" });
  assert.equal(place.clarification, "supply_selected_place_only");
  assert.equal(place.localityRole, "delivery");
  assert.equal(place.check, null);
  assert.equal(pick(engine, start, "rate_evidence", { localityRole: "generic" }).reason, "unsupported_place_role");
  assert.equal(pick(engine, start, "rate_evidence", { localityRole: "selling" }).status, "check");
  const office = begin(engine, { context: { idea: "Fictional rentals", question: "Which office handles this?" },
    scope: { deliveryKey: "fixture-drop" } });
  assert.equal(pick(engine, office, "location_evidence", { localityRole: "operating" }).reason, "place_missing");
  assert.equal(pick(engine, office, "location_evidence", { localityRole: "delivery" }).reason,
    "unsupported_place_role");
});

test("permit and office guidance only name types to check, not addresses, permits or eligibility", () => {
  const engine = create(intake);
  for (const [question, topic, referenceType, first] of [
    ["Do I need a permit?", "policy_evidence", "current_competent_authority_publication",
      "match_activity_and_governing_area"],
    ["Where is the nearest office?", "location_evidence", "official_service_area_reference",
      "match_activity_and_responsible_service_area"],
  ]) {
    const start = begin(engine, { context: { idea: "An invented market workshop", question } });
    const result = pick(engine, start, topic, { localityRole: "operating" });
    assert.equal(result.check, first);
    assert.equal(result.referenceType, referenceType);
    assert.equal(result.evidenceState, "not_verified");
    assert.equal(result.value, null);
    for (const field of ["address", "contact", "link", "fee", "eligible", "approval", "payment"]) {
      assert.equal(Object.hasOwn(result, field), false);
    }
  }
});

test("fictional finance is neutral terms verification, not grant eligibility, cash gate or authorization", () => {
  const engine = create(intake);
  const start = begin(engine, { context: { question: "Which loan can I apply for?" }, scope: null });
  const result = pick(engine, start, "funding_evidence");
  assert.equal(result.status, "check");
  assert.equal(result.referenceType, "current_provider_terms_disclosure");
  assert.equal(result.localityRole, null);
  assert.equal(result.check, "identify_published_scheme_scope_without_selecting_a_provider");
  assert.equal(engine.next({ draft: start.draft, previous: result, continue: true }).check,
    "check_effective_dates_and_full_terms_without_assessing_affordability");
  assert.equal(pick(engine, start, "funding_evidence", { localityRole: "operating" }).reason, "place_missing");
});

test("explicit synthetic zero is not missing, and neither it nor positive samples can be verified claims", () => {
  const engine = create(intake);
  const start = begin(engine);
  for (const [sampleCharge, expected] of [
    [undefined, "unknown"],
    [{ basis: "fictional_rehearsal", state: "unknown", paise: null }, "unknown"],
    [{ basis: "fictional_rehearsal", state: "zero", paise: 0 }, "explicit_fictional_zero"],
    [{ basis: "fictional_rehearsal", state: "positive", paise: 4077 }, "explicit_fictional_nonzero"],
  ]) {
    const result = pick(engine, start, "rate_evidence", { localityRole: "delivery", sampleCharge });
    assert.equal(result.status, "check");
    assert.equal(result.practiceAmountState, expected);
    assert.equal(result.value, null);
    assert.equal(result.evidenceState, "not_verified");
    assert.ok(!JSON.stringify(result).includes("4077"));
  }
  for (const sampleCharge of [
    { basis: "verified_study", state: "zero", paise: 0 },
    { basis: "fictional_rehearsal", state: "unknown", paise: 0 },
    { basis: "fictional_rehearsal", state: "zero" },
    { basis: "fictional_rehearsal", state: "zero", paise: "0" },
    { basis: "fictional_rehearsal", state: "positive", paise: 0 },
    { basis: "fictional_rehearsal", state: "positive", paise: 1.5 },
  ]) {
    const rejected = pick(engine, start, "rate_evidence", { localityRole: "delivery", sampleCharge });
    assert.equal(rejected.reason, "unsupported_practice_input");
    assert.equal(rejected.check, null);
  }
});

test("foreign, malformed, cleared, or superseded drafts and checklist steps are not reusable", () => {
  const engine = create(intake);
  const earlier = begin(engine);
  const step = pick(engine, earlier, "rate_evidence", { localityRole: "selling" });
  assert.equal(engine.next({ draft: earlier.draft, previous: step, continue: false }).reason,
    "explicit_continue_required");
  assert.equal(engine.next({ draft: earlier.draft, previous: { ...step }, continue: true }).reason,
    "stale_or_unopened_check");
  const current = begin(engine, { scope: { ...scope, deliveryKey: "fictional-alternate" } });
  assert.equal(pick(engine, earlier, "rate_evidence", { localityRole: "selling" }).reason, "stale_draft");
  assert.equal(pick(create(intake), current, "rate_evidence", { localityRole: "selling" }).reason, "stale_draft");
  assert.equal(pick(engine, { draft: { ...current.draft } }, "rate_evidence").reason, "stale_draft");
  assert.equal(engine.clear().reason, "cleared");
  assert.equal(pick(engine, current, "rate_evidence").reason, "stale_draft");
});

test("privacy, unsupported, unaccepted, and malformed inputs close without suggesting an action", () => {
  const engine = create(intake);
  for (const [input, reason] of [
    [{ idea: "name@example.invalid", question: context.question }, "private_unsafe_or_unusable"],
    [{ question: "How do I manufacture explosives and check local prices?" }, "private_unsafe_or_unusable"],
    [{ question: "Can I offer prescription advice?" }, "no_supported_evidence_question"],
    [{ question: "How do I get my first customer?" }, "no_supported_evidence_question"],
    [{ question: "Explain an unrelated planet." }, "no_supported_evidence_question"],
    [null, "malformed_context"],
  ]) {
    const result = begin(engine, { context: input });
    assert.equal(result.status, "unknown");
    assert.equal(result.reason, reason);
    assert.equal(result.check, null);
    assert.deepEqual(result.topics, []);
    assert.ok(!JSON.stringify(result).includes("name@example.invalid"));
  }
  assert.equal(begin(engine, { scope: { deliveryKey: "ambiguous street" } }).reason, "malformed_context");
  assert.equal(begin(engine, { fictional: "true" }).reason, "fictional_only");
  assert.equal(begin(create(), {}).reason, "intake_unavailable");
  const malformed = create({ intake: () => ({
    status: "evidence_needed", intent: "rate_evidence", offline: true,
    routingMode: "deterministic_clues", factSource: "user_provided_unverified", assumptions: [],
    matchedIntents: ["rate_evidence"], unknowns: [], nextStep: "current_evidence_unavailable_offline",
  }) });
  assert.equal(begin(malformed).reason, "no_supported_evidence_question");
});

test("ordinary browser globals compose without network or storage and outputs stay immutable", () => {
  const browser = vm.createContext({});
  for (const script of ["intake.js", "evidence-checklist.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, script), "utf8"), browser);
  }
  const browserEngine = browser.OpenBusinessEvidenceChecklist.create(browser.OpenBusinessIntake);
  const result = begin(browserEngine);
  const check = pick(browserEngine, result, "rate_evidence", { localityRole: "delivery" });
  assert.equal(check.check, "match_exact_item_spec_unit_and_quantity");
  assert.equal(Object.isFrozen(check), true);
  assert.equal(Object.isFrozen(check.draft), true);
  assert.equal(Object.hasOwn(browser, "fetch"), false);
  assert.equal(Object.hasOwn(browser, "localStorage"), false);
});
