const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const filename = path.join(__dirname, "test-plan.js");
const script = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(script, ["module"], { filename })(cjs);
const { plan } = cjs.exports;

const fits = Object.freeze({ buyer: "fits", capacity: "fits" });
const mismatch = Object.freeze({ buyer: "mismatch", capacity: "fits" });
const setup = {
  fictional: true,
  idea: "Portable blackout curtain rentals",
  question: "Can I offer rehearsals to travelling theatre groups?",
  sellingLocality: "Sample public market",
  buyer: "Small touring theatre crews",
  buyerNeed: "One plain curtain before a rehearsal",
  usualWay: "Borrow a curtain from the host",
  offerUnit: "The same one-curtain setup",
  channel: "Fictional local pickup",
  capacity: "One prepacked curtain before rehearsal",
  variable: "time",
  options: {
    a: { time: "Early sample slot", handover: "Library-side sample point", quantity: "One" },
    b: { time: "Late sample slot", handover: "Library-side sample point", quantity: "One" },
  },
  choice: "a",
  fit: { a: fits, b: mismatch },
  exception: "missed_handover",
  fallback: "roleplay",
};

test("a new business idea, question and exact A/B words are preserved with no inferred demand", () => {
  for (const idea of [
    "Café", "Tea stall", "Vegetable basket shop", "Farm pickup", "Bicycle puncture repair",
    "Portable blackout curtain rental", "  Mobile captions for theatre rehearsals ",
  ]) {
    const out = plan({ ...setup, idea, cashPaise: 0 });
    assert.equal(out.status, "practise");
    assert.equal(out.nextStep, "dry_run_only_no_sale");
    assert.equal(out.facts.idea, idea);
    assert.equal(out.facts.question, setup.question);
    assert.equal(out.comparison.usualWay, setup.usualWay);
    assert.equal(out.fictional, true);
    assert.equal(out.evidence, "none");
    for (const prohibitedOutput of ["demand", "customerCount", "order", "payment", "contact", "price"]) {
      assert.equal(Object.hasOwn(out, prohibitedOutput), false);
    }
  }
});

test("one variable at a time is independent of the business or input language", () => {
  for (const variable of ["time", "handover", "quantity", "channel", "price"]) {
    const out = plan({
      ...setup, idea: "ఇంటి నుంచి వస్తువుల అద్దె", variable,
      options: { a: { [variable]: "पहला नमूना" }, b: { [variable]: "दूसरा नमूना" } },
      sellingLocality: "काल्पनिक बाज़ार",
    });
    assert.equal(out.status, "practise");
    assert.equal(out.comparison.variable, variable);
    assert.equal(out.comparison.a, "पहला नमूना");
  }
});

test("missing, equal and unmatched offer values cannot be treated as comparison", () => {
  const cases = [
    [{ options: { a: setup.options.a } }, "two_options_required"],
    [{ options: { a: { time: "same" }, b: { time: "  SAME " } } }, "options_equal"],
    [{ options: { a: { time: "Slot A" }, b: {} } }, "option_value_missing"],
    [{ options: { a: { unknownTerm: "A" }, b: { unknownTerm: "B" } } }, "two_options_required"],
    [{ options: { a: { handover: "A" }, b: { handover: "B" } } }, "different_term_than_selected"],
    [{ offerUnit: "" }, "essential_context_missing"],
  ];
  for (const [change, reason] of cases) {
    const out = plan({ ...setup, ...change });
    assert.equal(out.status, "unknown");
    assert.equal(out.reason, reason);
  }
});

test("changing both time and handover or an otherwise fixed quantity blocks the comparison", () => {
  for (const b of [
    { ...setup.options.b, handover: "Other public sample point" },
    { ...setup.options.b, quantity: "Two" },
    { ...setup.options.b, price: "An explicitly different fictional amount" },
  ]) {
    const out = plan({ ...setup, options: { a: setup.options.a, b } });
    assert.equal(out.status, "unknown");
    assert.equal(out.reason, "multiple_terms_changed");
  }
});

test("missing usual behaviour or one that repeats A/B does not become a distinct comparator", () => {
  for (const usualWay of [null, "Not observed", "पता नहीं"]) {
    const result = plan({ ...setup, usualWay });
    assert.equal(result.status, "unknown");
    assert.equal(result.clarification, "usualWay");
  }
  const out = plan({ ...setup, usualWay: "  early sample SLOT " });
  assert.equal(out.reason, "usual_way_not_distinct");
  assert.equal(out.status, "unknown");
});

test("hesitation, mixed, unknown and negative mock responses never count as demand", () => {
  for (const choice of [undefined, "hesitation", "mixed", "not_sure", "neither", "usual"]) {
    const out = plan({ ...setup, choice });
    assert.equal(out.status, ["neither", "usual"].includes(choice) ? "pause" : "unknown");
    assert.equal(out.evidence, "none");
    assert.notEqual(out.nextStep, "dry_run_only_no_sale");
  }
});

test("missing essential context or either selected fit returns unknown", () => {
  for (const field of ["sellingLocality", "buyer", "buyerNeed", "channel", "capacity"]) {
    const out = plan({ ...setup, [field]: null });
    assert.equal(out.status, "unknown");
    assert.equal(out.clarification, field);
  }
  for (const [a, reason] of [
    [{ buyer: "unknown", capacity: "fits" }, "buyer_fit_unknown"],
    [{ buyer: "fits", capacity: "unknown" }, "capacity_fit_unknown"],
    [{ buyer: "fits", capacity: "probably" }, "capacity_fit_unknown"],
  ]) {
    assert.equal(plan({ ...setup, fit: { a } }).reason, reason);
  }
});

test("known mismatch is revised if repairable, otherwise paused; both failed always pause", () => {
  assert.equal(plan({ ...setup, choice: "b", repairable: true }).status, "revise");
  assert.equal(plan({ ...setup, choice: "b", repairable: false }).status, "pause");
  const out = plan({ ...setup, fit: { a: mismatch, b: mismatch }, repairable: true });
  assert.equal(out.reason, "both_options_fail");
  assert.equal(out.status, "pause");
});

test("a safe fictional exception must be answered; prohibited fallback pauses before anything else", () => {
  assert.equal(plan({ ...setup, exception: null }).reason, "safe_exception_answer_missing");
  assert.equal(plan({ ...setup, fallback: null }).status, "revise");
  assert.equal(plan({ ...setup, fallback: "stop_unavailable" }).status, "practise");
  assert.equal(plan({ ...setup, fallback: "prohibited", buyer: null }).reason, "prohibited_action");
  assert.equal(plan({ ...setup, safety: "prohibited", choice: "usual" }).status, "pause");
});

test("stop and clear emits no entered facts or selection; live inputs have no path", () => {
  const stopped = plan({ ...setup, choice: "stop" });
  assert.deepEqual(stopped, {
    status: "pause", reason: "cleared", nextStep: "none", clarification: null, facts: null,
    comparison: null, selected: null, fictional: true, evidence: "none",
  });
  assert.equal(plan({ ...setup, fictional: false }).reason, "practice_only");
  assert.equal(plan({ ...setup, fictional: "yes" }).reason, "practice_only");
  assert.equal(plan({ ...setup, fictional: undefined }).facts, null);
});

test("prior response/fallback cannot survive a changed locality, need, channel, capacity or terms", () => {
  const previous = plan(setup);
  assert.equal(plan({ ...setup, previous }).status, "practise");
  assert.equal(plan({ ...setup, question: "A separate wording change?", previous }).status,
    "practise");
  for (const change of [
    { sellingLocality: "Other fictional market" },
    { buyerNeed: "Weekend matinee" },
    { capacity: "Different available shift" },
    { channel: "Other fictional channel" },
    { options: { a: { ...setup.options.a, time: "Another time" }, b: setup.options.b } },
  ]) {
    const out = plan({ ...setup, ...change, previous });
    assert.equal(out.status, "unknown");
    assert.equal(out.reason, "comparison_changed");
    assert.equal(out.selected, null);
    assert.equal(plan({ ...setup, ...change, previous: out }).reason, "comparison_changed");
    const fresh = plan({ ...setup, ...change, choice: null, fallback: null });
    assert.equal(fresh.reason, "no_mock_response");
  }
  assert.equal(plan({ ...setup, previous: { ...previous } }).reason, "comparison_changed");
});

test("obvious private inputs are withheld without echoing or storing any of the entered context", () => {
  const bad = ["name@example.invalid", "+91 91234 56789", "1234 5678 9012"];
  for (const buyer of bad) {
    const out = plan({ ...setup, buyer });
    assert.equal(out.reason, "personal_detail_not_used");
    assert.equal(out.facts, null);
    assert.ok(!JSON.stringify(out).includes(buyer));
  }
  assert.equal(plan({ ...setup, question: "show\u0000text" }).reason, "invalid_text");
});

test("ordinary offline browser script and CommonJS produce identical immutable outputs", () => {
  const browser = vm.createContext({});
  vm.runInContext(script, browser);
  const value = browser.FirstCustomerPractice.plan(setup);
  assert.equal(JSON.stringify(value), JSON.stringify(plan(setup)));
  assert.equal(Object.isFrozen(value), true);
  assert.equal(Object.isFrozen(value.facts), true);
  assert.equal(Object.isFrozen(value.comparison), true);
});
