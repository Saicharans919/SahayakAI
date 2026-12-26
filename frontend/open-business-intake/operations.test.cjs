const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const filename = path.join(__dirname, "operations.js");
const script = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(script, ["module"], { filename })(cjs);
const { plan } = cjs.exports;

const example = {
  fictional: true,
  idea: "Portable blackout curtain rentals",
  question: "  Would after-hours return be workable?\n",
  sellingLocality: "Sample market north",
  operatingLocality: "Sample work area central",
  buyer: "Small touring theatre crews",
};

test("service, rental, farm direct, and unseen ideas all use the same neutral rehearsal", () => {
  for (const idea of [
    "Bicycle puncture repair", "Portable curtain rentals", "Farmer-to-neighbour direct pickups",
    "Loaning large-format tactile stage diagrams", "  మాటల ద్వారా నాటక సూచనలు ",
  ]) {
    const result = plan({ ...example, idea });
    assert.equal(result.status, "draft");
    assert.equal(result.facts.idea, idea);
    assert.equal(result.question, example.question);
    assert.equal(result.facts.sellingLocality, example.sellingLocality);
    assert.equal(result.facts.operatingLocality, example.operatingLocality);
    assert.deepEqual(result.proposals.map(({ prompt }) => prompt), [
      "check_what_is_being_requested",
      "outline_how_to_prepare_or_perform_it",
      "define_how_to_confirm_completion",
    ]);
    assert.ok(result.proposals.every(({ status }) => status === "proposed"));
    assert.deepEqual(result.assumptions, []);
    assert.equal(result.evidence, "none");
    assert.equal(result.factSource, "user_provided_unverified");
    assert.equal(result.clarification, null);
    assert.ok(result.evidenceNeeded.includes("capacity_and_safety_not_verified"));
    assert.doesNotMatch(JSON.stringify(result.proposals), /stock|inventory|suppliers|price/i);
  }
});

test("an arbitrary question survives intact even when operating fields are unknown", () => {
  const question = "What is a return step that does not assume internet access?";
  const result = plan({ fictional: true, question });
  assert.equal(result.question, question);
  assert.equal(result.status, "clarify");
  assert.deepEqual(result.unknowns, ["idea", "sellingLocality", "operatingLocality", "buyer"]);
  assert.equal(result.clarification, "idea");
  assert.equal(result.facts.idea, null);
  assert.equal(result.facts.buyer, null);
  assert.ok(result.proposals.every((item) => item.status === "needs_context"));
});

test("where a buyer is served is not evidence about where the founder operates", () => {
  const result = plan({ ...example, operatingLocality: "unknown" });
  assert.equal(result.facts.sellingLocality, example.sellingLocality);
  assert.equal(result.facts.operatingLocality, null);
  assert.equal(result.clarification, "operatingLocality");
  assert.equal(result.proposals.find((x) => x.id === "request").status, "proposed");
  assert.equal(result.proposals.find((x) => x.id === "prepare").status, "needs_context");
  assert.equal(result.proposals.find((x) => x.id === "finish").status, "needs_context");
});

test("author can replace every default step and edit or remove their own stages", () => {
  const stages = [
    { id: "arrange-slot", label: "Agree which setup to demonstrate", dependsOn: ["buyer"] },
    { id: "dry-run", label: "Mark setup timing on paper", notes: "No physical setup", dependsOn: [] },
  ];
  const first = plan({ ...example, stages });
  assert.deepEqual(first.proposals.map((item) => item.label), stages.map((item) => item.label));
  assert.ok(first.proposals.every((item) => item.editable && item.source === "user_authored"));
  const second = plan({ ...example, stages: [{ ...stages[0], label: "Practise requesting the slot" }],
    previous: first });
  assert.equal(second.proposals.length, 1);
  assert.equal(second.proposals[0].label, "Practise requesting the slot");
  assert.deepEqual(second.proposals[0].dependsOn, ["idea", "buyer"]);
  assert.deepEqual(plan({ ...example, stages: [] }).proposals, []);
});

test("a corrected operating locality flags dependent stages and exceptions, not the request step", () => {
  const exception = { kind: "delivery", detail: "Sample handover time is unclear." };
  const earlier = plan({ ...example, exception });
  const correction = { ...example, operatingLocality: "Other fictional prep area", exception };
  const next = plan({ ...correction, previous: earlier });
  assert.deepEqual(next.changedFacts, ["operatingLocality"]);
  assert.deepEqual(next.proposals.map(({ id, status }) => [id, status]), [
    ["request", "proposed"], ["prepare", "needs_review"], ["finish", "needs_review"],
  ]);
  assert.equal(next.exception.status, "needs_review");
  assert.equal(next.facts.buyer, example.buyer);
  const again = plan({ ...correction, previous: next });
  assert.equal(again.proposals[1].status, "needs_review");
  assert.equal(again.exception.status, "needs_review");
});

test("buyer and selling locality changes are independent of preparation, but a replaced idea flags it", () => {
  const earlier = plan(example);
  for (const change of [{ buyer: "A different buyer group" }, { sellingLocality: "Different area" }]) {
    const result = plan({ ...example, ...change, previous: earlier });
    assert.equal(result.proposals[0].status, "needs_review");
    assert.equal(result.proposals[1].status, "proposed");
    assert.equal(result.proposals[2].status, "needs_review");
  }
  const changed = plan({ ...example, idea: "Repair lamps in a fictional studio", previous: earlier });
  assert.ok(changed.proposals.every((step) => step.status === "needs_review"));
});

test("explicit stage dependencies are selective, with changed customer questions kept separate", () => {
  const stages = [
    { id: "custom", label: "Sketch the task", dependsOn: [] },
    { id: "pickup", label: "Check fictional route boundaries", dependsOn: ["sellingLocality"] },
  ];
  const before = plan({ ...example, stages });
  const after = plan({ ...example, stages, sellingLocality: "Other mock area", previous: before });
  assert.equal(after.proposals[0].status, "proposed");
  assert.equal(after.proposals[1].status, "needs_review");
  const same = plan({ ...example, stages, question: "More exact wording?", previous: before });
  assert.deepEqual(same.changedFacts, []);
  assert.ok(same.proposals.every((stage) => stage.status === "proposed"));
});

test("order, delivery and payment exceptions describe a fictional stop or clarification, not actions", () => {
  for (const [kind, prompt] of [
    ["order", "ask_which_request_detail_is_missing"],
    ["delivery", "do_not_mark_handover_complete_when_unclear"],
    ["payment", "do_not_mark_payment_received_when_unconfirmed"],
  ]) {
    const result = plan({ ...example, exception: { kind }, cashPaise: 0, amount: 500 });
    assert.equal(result.exception.kind, kind);
    assert.equal(result.exception.prompt, prompt);
    assert.equal(result.exception.detail, null);
    assert.equal(result.exception.status, "rehearse_only");
    assert.equal(result.exception.fictional, true);
    for (const key of ["amount", "cashPaise", "transaction", "quote", "resultOfAction"]) {
      assert.equal(Object.hasOwn(result, key), false);
      assert.equal(Object.hasOwn(result.exception, key), false);
    }
  }
  const unknown = plan({ ...example, operatingLocality: null, exception: { kind: "delivery" } });
  assert.equal(unknown.exception.status, "needs_context");
  assert.deepEqual(unknown.exception.unknownInputs, ["operatingLocality"]);
});

test("a dropped or cloned previous result cannot clear review, and stop clears the selected result", () => {
  const first = plan(example);
  assert.ok(plan({ ...example, previous: { ...first } }).proposals.every((s) =>
    s.status === "needs_review"));
  const stop = plan({ ...example, previous: first, stop: true });
  assert.equal(stop.status, "stopped");
  assert.equal(stop.facts, null);
  assert.equal(stop.question, null);
  assert.equal(stop.exception, null);
  assert.deepEqual(stop.proposals, []);
  assert.ok(plan({ ...example, previous: first }).proposals.every((s) => s.status === "needs_review"));
  assert.equal(plan({ ...example, fictional: false }).reason, "practice_only");
});

test("obvious private identifiers and malformed input are not echoed", () => {
  for (const privateValue of ["name@example.invalid", "+91 91234 56789", "1234 5678 9012", "OTP: 123456"]) {
    const result = plan({ ...example, stages: [{ id: "proposal", label: "Sample", notes: privateValue }] });
    assert.equal(result.reason, "personal_detail_not_used");
    assert.equal(result.facts, null);
    assert.ok(!JSON.stringify(result).includes(privateValue));
  }
  const duplicate = plan({ ...example, stages: [
    { id: "repeat", label: "one" }, { id: "repeat", label: "another" },
  ] });
  assert.equal(duplicate.reason, "invalid_short_text_or_stage");
  for (const kind of ["booking", 1, null, [], Object.create(null)]) {
    assert.equal(plan({ ...example, exception: { kind } }).status, "clarify");
  }
  assert.equal(plan({ ...example, stages: [
    { id: "sparse", label: "Sample", dependsOn: Array(1) },
  ] }).status, "clarify");
});

test("ordinary browser global agrees with CommonJS; output is immutable and text stays inert", () => {
  const browser = vm.createContext({});
  vm.runInContext(script, browser);
  const input = { ...example, question: "<script>probe=1</script> as literal free text" };
  const result = browser.OpenBusinessOperations.plan(input);
  assert.equal(JSON.stringify(result), JSON.stringify(plan(input)));
  assert.equal(result.question, input.question);
  assert.equal(browser.probe, undefined);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.proposals[0]), true);
  assert.equal(Object.isFrozen(result.proposals[0].dependsOn), true);
});
