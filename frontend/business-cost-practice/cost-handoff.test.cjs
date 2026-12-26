const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const load = (filename) => {
  const source = fs.readFileSync(filename, "utf8");
  const commonJs = { exports: {} };
  vm.compileFunction(source, ["module"], { filename })(commonJs);
  return commonJs.exports;
};
const file = path.join(__dirname, "cost-handoff.js");
const quoteFile = path.join(__dirname, "..", "local-quote-preview", "quote.js");
const { create } = load(file);
const checker = load(quoteFile);
const included = { mode: "included" };
const zeroExtra = { mode: "extra", extraPaise: 0 };
const originId = "fixture-origin";
const destinationId = "fixture-destination";
const setup = {
  fictional: true,
  idea: "Rent backstage caption boards for local groups",
  destinationId,
  asOf: "2026-01-15",
  rows: [
    { id: "setup", phase: "startup", itemRef: "fixture-board", specRef: "fixture-large",
      unit: "item", quantity: 1, label: "One sample board", hypotheticalTotalPaise: 1 },
    { id: "repeat", phase: "recurring", itemRef: "fixture-setup-job", specRef: "fixture-basic",
      unit: "item", quantity: 2, label: "Two fictional setup jobs" },
  ],
};

function offer(row, changes = {}) {
  return {
    synthetic: true, sourceRef: "fixture-source", sourceType: "authorized_quote", originId,
    destinationId, itemRef: row.itemRef, specRef: row.specRef, unit: row.unit, quantity: row.quantity,
    channel: "direct", observedOn: "2026-01-13", validThrough: "2026-01-16",
    unitPaise: row.phase === "startup" ? 45000 : 1000, tax: included, transport: zeroExtra,
    ...changes,
  };
}
function fill(planner, draft, id, offers) {
  const row = draft.rows.find((row) => row.id === id);
  const assessment = planner.checkQuote({ draft, rowId: id, quotes: offers ?? [offer(row)] });
  assert.equal(assessment.status, "match_for_selection");
  assert.equal(assessment.choices[0].synthetic, true);
  const chosen = planner.selectQuote({ draft: assessment.draft, assessment, selected: true });
  assert.equal(chosen.status, "selected_for_rehearsal");
  return chosen.draft;
}

test("arbitrary rental or service stays founder-authored; assumptions cannot become expenses or rows' prices", () => {
  const planner = create(checker);
  const draft = planner.draft({ ...setup, rows: setup.rows.map((r) =>
    ({ ...r, amount: 6000, actualExpensePaise: 12345, selectedEvidence: offer(r) })) });
  assert.equal(draft.idea, setup.idea);
  assert.equal(draft.rows[0].kind, "draft_cost");
  assert.equal(draft.rows[0].actualExpensePaise, null);
  assert.equal(draft.rows[0].hypotheticalTotalPaise, 1);
  assert.equal(draft.rows[0].selectedEvidence, null);
  assert.equal(draft.startupKnownPaise, null);
  assert.equal(draft.actualExpensePaise, null);
  assert.equal(draft.firstCyclePaise, null);
  assert.deepEqual(draft.missingRowIds, ["setup", "repeat"]);
});

test("compatible explicit selection seeds only its rehearsal row; other costs stay unknown", () => {
  const planner = create(checker);
  const initial = planner.draft(setup);
  const assessment = planner.checkQuote({ draft: initial, rowId: "setup", quotes: [offer(setup.rows[0])] });
  assert.equal(assessment.draft, initial);
  assert.equal(initial.rows[0].rehearsalCostPaise, null);
  for (const selected of [false, undefined, "true", 1]) {
    assert.equal(planner.selectQuote({ draft: initial, assessment, selected }).reason,
      "explicit_selection_required");
  }
  const picked = planner.selectQuote({ draft: initial, assessment, selected: true }).draft;
  assert.equal(picked.rows[0].rehearsalCostPaise, 45000);
  assert.equal(picked.rows[0].hypotheticalTotalPaise, 1);
  assert.equal(picked.rows[0].actualExpensePaise, null);
  assert.equal(assessment.choices[0].evidenceKind, "scoped_fictional_quote");
  assert.equal(picked.rows[0].selectedEvidence.evidenceKind, "selected_fictional_quote");
  assert.equal(picked.rows[0].selectedEvidence.destinationId, destinationId);
  assert.equal(picked.rows[0].selectedEvidence.originId, originId);
  assert.equal(picked.recurringKnownPaise, null);
  assert.equal(picked.firstCyclePaise, null);
  assert.equal(planner.compareBusinessCash({ draft: picked, optedIn: true, cashPaise: 0 }), null);
});

test("amount alone, unverifiable data, missing inclusions, expired and wrong-scope quotes cannot transfer", () => {
  const planner = create(checker);
  const draft = planner.draft(setup);
  const candidate = offer(setup.rows[0]);
  const variations = [
    { unitPaise: 45000, synthetic: true },
    { ...candidate, synthetic: false },
    { ...candidate, destinationId: originId },
    { ...candidate, destinationId: undefined },
    { ...candidate, itemRef: "fixture-other" },
    { ...candidate, specRef: "fixture-other" },
    { ...candidate, quantity: 2 },
    { ...candidate, unit: "kg" },
    { ...candidate, observedOn: "2026-01-17" },
    { ...candidate, validThrough: "2026-01-14" },
    { ...candidate, tax: { mode: "unknown" } },
    { ...candidate, transport: undefined },
    { ...candidate, sourceRef: "9876543210" },
  ];
  for (const invalid of variations) {
    const assessment = planner.checkQuote({ draft, rowId: "setup", quotes: [invalid] });
    assert.equal(assessment.status, "review_required");
    assert.deepEqual(assessment.choices, []);
    assert.equal(planner.selectQuote({ draft, assessment, selected: true }).status, "review_required");
  }
});

test("conflicting terms and mixed compatible/incomplete submissions don't choose winners", () => {
  const planner = create(checker);
  const draft = planner.draft(setup);
  const normal = offer(setup.rows[0]);
  const conflict = planner.checkQuote({ draft, rowId: "setup",
    quotes: [normal, { ...normal, sourceRef: "fixture-other", unitPaise: 45001 }] });
  assert.equal(conflict.reason, "conflicting_or_incomplete_quotes");
  for (const other of [
    { ...normal, synthetic: false }, { ...normal, transport: { mode: "unknown" } },
    { ...normal, destinationId: "fixture-elsewhere" }, null,
  ]) {
    const mixed = planner.checkQuote({ draft, rowId: "setup", quotes: [normal, other] });
    assert.equal(mixed.status, "review_required");
    assert.equal(mixed.choices.length, 0);
  }
});

test("multiple matching equivalent offers still require an explicit source choice", () => {
  const planner = create(checker);
  const draft = planner.draft(setup);
  const quotes = [offer(setup.rows[0]), offer(setup.rows[0], { sourceRef: "fixture-other" })];
  const assessment = planner.checkQuote({ draft, rowId: "setup", quotes });
  assert.equal(assessment.choices.length, 2);
  assert.equal(planner.selectQuote({ draft, assessment, selected: true }).reason, "specific_quote_required");
  assert.equal(planner.selectQuote({ draft, assessment, selected: true, choiceId: "other" }).reason,
    "specific_quote_required");
  const selected = planner.selectQuote({ draft, assessment, selected: true,
    choiceId: assessment.choices[1].choiceId });
  assert.equal(selected.draft.rows[0].selectedEvidence.sourceRef, assessment.choices[1].sourceRef);
});

test("cloned, altered, foreign and already spent assessments cannot fill any row", () => {
  const planner = create(checker);
  const draft = planner.draft(setup);
  const assessment = planner.checkQuote({ draft, rowId: "setup", quotes: [offer(setup.rows[0])] });
  assert.ok(Object.isFrozen(assessment.choices[0]));
  for (const forged of [
    { ...assessment }, { ...assessment, choices: [{ ...assessment.choices[0], landedPaise: 1 }] },
    checker.preview({ destinationId, asOf: setup.asOf, rows: [] }),
  ]) {
    assert.equal(planner.selectQuote({ draft, assessment: forged, selected: true }).reason,
      "unchecked_or_reused_result");
  }
  const second = create(checker);
  const otherDraft = second.draft(setup);
  assert.equal(second.selectQuote({ draft: otherDraft, assessment, selected: true }).reason,
    "unchecked_or_reused_result");
  const selected = planner.selectQuote({ draft, assessment, selected: true }).draft;
  assert.equal(planner.selectQuote({ draft: selected, assessment, selected: true }).reason,
    "unchecked_or_reused_result");
});

test("destination change or new date drops all bound prices and blocks old cash or pending results", () => {
  const planner = create(checker);
  const full = fill(planner, fill(planner, planner.draft(setup), "setup"), "repeat");
  assert.equal(full.firstCyclePaise, 47000);
  assert.equal(planner.compareBusinessCash({ draft: full, optedIn: true, cashPaise: 1000 }), 46000);
  const newPlace = planner.draft({ ...setup, previous: full, destinationId: "fixture-new-place" });
  assert.ok(newPlace.rows.every((row) => row.status === "needs_review"));
  assert.equal(newPlace.firstCyclePaise, null);
  assert.equal(planner.compareBusinessCash({ draft: full, optedIn: true, cashPaise: 1000 }), null);
  assert.equal(planner.compareBusinessCash({ draft: newPlace, optedIn: true, cashPaise: 1000 }), null);
  const fresh = planner.draft(setup);
  const check = planner.checkQuote({ draft: fresh, rowId: "setup", quotes: [offer(setup.rows[0])] });
  const later = planner.draft({ ...setup, asOf: "2026-01-17", previous: fresh });
  assert.equal(planner.selectQuote({ draft: later, assessment: check, selected: true }).reason,
    "stale_draft");
  assert.equal(planner.checkQuote({ draft: later, rowId: "setup", quotes: [offer(setup.rows[0])] })
    .status, "review_required");
});

test("quantity or unit edit only invalidates its row but clears the overall comparison", () => {
  for (const edit of [{ quantity: 3 }, { unit: "hour" }, { specRef: "fixture-other" }]) {
    const planner = create(checker);
    const full = fill(planner, fill(planner, planner.draft(setup), "setup"), "repeat");
    const corrected = planner.draft({ ...setup, previous: full,
      rows: [setup.rows[0], { ...setup.rows[1], ...edit }] });
    assert.equal(corrected.rows[0].rehearsalCostPaise, 45000);
    assert.equal(corrected.rows[1].status, "needs_review");
    assert.equal(corrected.rows[1].selectedEvidence, null);
    assert.equal(corrected.firstCyclePaise, null);
    assert.equal(planner.compareBusinessCash({ draft: full, optedIn: true, cashPaise: 0 }), null);
    assert.equal(planner.compareBusinessCash({ draft: corrected, optedIn: true, cashPaise: 0 }), null);
  }
});

test("unsupported service quote units remain editable/unpriced without conversion", () => {
  const planner = create(checker);
  const rows = [setup.rows[0], { ...setup.rows[1], unit: "hour" }];
  const draft = planner.draft({ ...setup, rows });
  assert.equal(draft.rows[1].unit, "hour");
  assert.equal(planner.checkQuote({ draft, rowId: "repeat", quotes: [offer(rows[1])] }).status,
    "review_required");
});

test("new evidence review withdraws an existing quote before a missing or conflicting review", () => {
  const planner = create(checker);
  const full = fill(planner, fill(planner, planner.draft(setup), "setup"), "repeat");
  const update = planner.checkQuote({ draft: full, rowId: "repeat", quotes: [] });
  assert.equal(update.status, "review_required");
  assert.equal(update.draft.rows[1].status, "needs_review");
  assert.equal(update.draft.firstCyclePaise, null);
  assert.equal(planner.compareBusinessCash({ draft: full, optedIn: true, cashPaise: 0 }), null);
});

test("explicit matched zero differs from unknown amount; only opt-in business cash can compare", () => {
  const planner = create(checker);
  const initial = planner.draft(setup);
  const startupZero = fill(planner, initial, "setup", [offer(setup.rows[0], { unitPaise: 0 })]);
  assert.equal(startupZero.startupKnownPaise, 0);
  assert.equal(startupZero.recurringKnownPaise, null);
  assert.equal(startupZero.firstCyclePaise, null);
  const fullZero = fill(planner, startupZero, "repeat", [offer(setup.rows[1], { unitPaise: 0 })]);
  assert.equal(fullZero.firstCyclePaise, 0);
  for (const cashPaise of [null, undefined, "0", -1]) {
    assert.equal(planner.compareBusinessCash({ draft: fullZero, optedIn: true, cashPaise }), null);
  }
  assert.equal(planner.compareBusinessCash({ draft: fullZero, optedIn: false, cashPaise: 0 }), null);
  assert.equal(planner.compareBusinessCash({ draft: fullZero, optedIn: true, cashPaise: 0,
    householdReservePaise: 999 }), 0);
});

test("both phases and complete sums are needed; explicit arithmetic overflow cannot compare", () => {
  const planner = create(checker);
  const one = fill(planner, planner.draft({ ...setup, rows: [setup.rows[0]] }), "setup");
  assert.equal(one.reason, "missing_phase");
  const max = fill(planner, planner.draft(setup), "setup",
    [offer(setup.rows[0], { unitPaise: Number.MAX_SAFE_INTEGER })]);
  const overflow = fill(planner, max, "repeat");
  assert.equal(overflow.reason, "amount_out_of_range");
  assert.equal(overflow.firstCyclePaise, null);
  assert.equal(planner.compareBusinessCash({ draft: overflow, optedIn: true, cashPaise: 0 }), null);
});

test("without a bundled checker there is no import; clearing and unsupported contexts leave no current quote", () => {
  const offline = create();
  const lacking = offline.draft(setup);
  assert.equal(offline.checkQuote({ draft: lacking, rowId: "setup", quotes: [offer(setup.rows[0])] })
    .reason, "quote_checker_unavailable");
  const planner = create(checker);
  assert.equal(planner.draft({ ...setup, idea: "name@example.invalid" }).reason, "anonymous_context_required");
  const original = planner.draft(setup);
  assert.equal(planner.clear().reason, "cleared");
  assert.equal(planner.checkQuote({ draft: original, rowId: "setup", quotes: [offer(setup.rows[0])] })
    .reason, "stale_draft");
  assert.equal(planner.draft({ ...setup, fictional: false }).reason, "fictional_only");
});

test("invalid draft edits and malformed adapter results do not preserve an old comparison", () => {
  const planner = create(checker);
  const priced = fill(planner, fill(planner, planner.draft(setup), "setup"), "repeat");
  const edited = planner.draft({ ...setup, previous: priced, rows: [setup.rows[0], setup.rows[0]] });
  assert.equal(edited.reason, "invalid_rows");
  assert.equal(planner.compareBusinessCash({ draft: priced, optedIn: true, cashPaise: 0 }), null);
  const broken = create({ preview: () => ({
    rows: [{ id: "setup", phase: "startup", status: "priced", knownPaise: 1, provenance: [{}] }],
  }) });
  const malformed = broken.draft(setup);
  const review = broken.checkQuote({ draft: malformed, rowId: "setup", quotes: [offer(setup.rows[0])] });
  assert.equal(review.status, "review_required");
  assert.equal(review.draft.firstCyclePaise, null);
});

test("browser globals compose both offline scripts without mutating original authored rows", () => {
  const browser = vm.createContext({});
  vm.runInContext(fs.readFileSync(quoteFile, "utf8"), browser);
  vm.runInContext(fs.readFileSync(file, "utf8"), browser);
  const inBrowser = browser.BusinessCostHandoff.create(browser.LocalQuotePreview);
  const input = inBrowser.draft(setup);
  const result = fill(inBrowser, input, "setup");
  assert.equal(result.rows[0].rehearsalCostPaise, 45000);
  assert.equal(Object.hasOwn(setup.rows[0], "selectedEvidence"), false);
  assert.equal(Object.isFrozen(result.rows), true);
  assert.equal(Object.isFrozen(result.rows[0].selectedEvidence), true);
});
