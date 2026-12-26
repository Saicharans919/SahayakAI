import assert from "node:assert/strict";
import test from "node:test";
import { buildFounderCase } from "./case-packet.ts";
import { projectCustomerResult } from "./buyer-basis.ts";
import { createLocalDecisionBasis } from "./decision-basis.ts";
import { reviewFirstCycleDecision } from "./first-cycle-estimate.ts";

const absent = { state: "unknown" };
const caseOf = ({ intent = "critique", cashChoice = "estimate", quantity = 3 } = {}) => {
  const result = buildFounderCase({ caseRevision: 19, intent, offer: "Repair private marker 731",
    unit: "crafted fixture", quantity, asOf: "2032-02-29", cashChoice, costTerms: "noOther", sellingChannel: "direct",
    places: { work: { state: "founderStated", label: "Private work 583" }, sell: absent,
      source: { state: "notApplicable" }, deliver: { state: "founderStated", label: "Private deliver 357" } },
  });
  assert.equal(result.ok, true);
  return result.packet;
};

function owner(changes = {}) {
  const casePacket = changes.casePacket ?? caseOf(changes);
  return { casePacket, reviewIdentity: {}, caseRevision: 19, displayRevision: 4, estimateRevision: 9,
    customerRevision: 6, handoverRevision: 3, timingRevision: 5, outcomeRevision: 2, intent: casePacket.intent,
    capacityKnown: true, resourceHold: false, legacyBinding: "neither", legacyCost: "assumption", legacyFundsKnown: true,
    salesSelected: false, cycle: "notSelected", handover: "notSelected", customer: null, outcome: null, ...changes };
}

const handoff = () => createLocalDecisionBasis(value => value?.hidden ? null : value ?? null);
const held = { status: "abstain", next: "reviewCurrent" };
const expectedFields = ("version purpose intent publicEvidence phase caseRevision displayRevision estimateRevision salesBasis " +
  "customerRevision handoverRevision timingRevision outcomeRevision channel day work sell source deliver quantity terms capacity " +
  "resourceHold legacyBinding legacyCost legacyFunds firstCycle firstHandover customerBasis customerNext practiceOutcome datedCash").split(" ").sort();

function checkPlan(input, { cap = "300", cash = "300", sales, later = false } = {}) {
  const basis = { reviewIdentity: input.reviewIdentity, caseRevision: input.caseRevision, displayRevision: input.displayRevision,
    intent: input.intent, asOf: "2032-02-29", plannedQuantity: 3, capacity: 3, resourceHold: input.resourceHold,
    cash: { reportedPaise: 80123, assumedTotalPaise: 70123, noSpend: false } };
  const draft = { cap, availableCash: cash, complete: true, rows: {
    namedPurchase: { kind: "notApplicable" }, otherInputs: { kind: "notApplicable" },
    paidWork: later ? { kind: "laterCommitment", role: "paidHelp", label: "Private fees fixture 628", amount: "35", confirmed: true }
      : { kind: "notApplicable" },
    buyerSide: { kind: "notApplicable" },
    otherUpfront: { kind: "wholeCycle", amount: "160.15", charge: { role: "utilities" } },
  } };
  const { authority } = reviewFirstCycleDecision(basis, input.estimateRevision - 1, draft,
    { item: "", spec: "", unit: "", quantity: "", delivery: "" }, "en", null, undefined, null, sales);
  assert.ok(authority, "Expected a genuinely issued calculation, not a grade-shaped stub");
  return { ...input, cycle: { authority, basis }, salesSelected: !!sales };
}

function resolved(local, value, packet = local.issue(value)) {
  const decision = local.resolve(value, packet);
  assert.equal(decision.status, "current");
  return decision.basis;
}

test("the frozen v1 has an exact allowlist and separate reviewed/unknown scope grades, without literals or figures", () => {
  const local = handoff();
  const input = owner();
  const source = checkPlan({ ...input, casePacket: { ...input.casePacket, rawTranscript: "avoid raw 991",
    evidenceIds: ["private source id"] } });
  const packet = local.issue(source);
  assert.ok(Object.isFrozen(packet));
  assert.deepEqual(Object.keys(packet).sort(), expectedFields);
  assert.equal(packet.version, "local-founder-decision-packet-v1");
  assert.deepEqual([packet.intent, packet.day, packet.work, packet.sell, packet.source, packet.deliver, packet.channel, packet.quantity,
    packet.terms, packet.publicEvidence], ["critique", "founderStated", "founderStated", "unknown", "notApplicable",
    "founderStated", "founderStated", "founderReviewed", "founderAssumption", "noneAdmitted"]);
  for (const literal of ["Repair", "crafted fixture", "2032", "583", "private", "991", "160.15", "80123", "direct"])
    assert.equal(JSON.stringify({ ...packet, purpose: "" }).includes(literal), false, literal);
  assert.equal(resolved(local, source, packet).condition, "buyerNeed");
});

test("copied/reference-shaped packets from elsewhere never acquire authority; hostile properties aren't read", () => {
  const local = handoff(), unrelated = handoff(), source = owner(), packet = local.issue(source);
  let reads = 0;
  const hostile = new Proxy({}, { get() { reads++; throw Error("Unexpected property read"); } });
  for (const value of [undefined, 0, hostile, { ...packet }, JSON.parse(JSON.stringify(packet)), unrelated.issue(source),
    { ...packet, publicEvidence: "verified", firstCycle: "fitsThisCycle" }, { ...packet, practiceOutcome: "paidInPractice" }])
    assert.deepEqual(local.resolve(source, value), held);
  assert.equal(reads, 0);
  assert.equal(Reflect.set(packet, "firstCycle", "fitsThisCycle"), false);
  assert.equal(resolved(local, source, packet).condition, "buyerNeed");
});

test("identical-looking review in a different case instance or after any active revision cannot reuse the old packet", () => {
  const local = handoff(), source = owner(), older = local.issue(source);
  for (const key of ["caseRevision", "displayRevision", "estimateRevision", "customerRevision", "handoverRevision",
    "timingRevision", "outcomeRevision"]) {
    assert.deepEqual(local.resolve({ ...source, [key]: source[key] + 1 }, older), held, key);
  }
  for (const next of [{ ...source, hidden: true }, owner(), { ...source, casePacket: caseOf() },
    { ...source, legacyFundsKnown: false }, { ...source, casePacket: caseOf({ intent: "discover" }), intent: "discover" }]) {
    assert.deepEqual(local.resolve(next, older), held);
  }
  assert.equal(resolved(local, owner({ intent: "discover" })).condition, "buyerNeed");
  assert.equal(local.issue({ ...source, casePacket: { ...source.casePacket, evidence: "verified" } }), null);
  assert.equal(local.issue({ ...source, casePacket: { ...source.casePacket, places: { ...source.casePacket.places,
    sell: { state: "verified" } } } }), null);
});

test("only issued exact itemized grades decide cash, cap, later timing, and hypothetical recovery", () => {
  const local = handoff(), source = owner();
  for (const [inputs, grade, condition] of [
    [{ cap: "150" }, "overCap", "overCap"], [{ cash: "150" }, "overCash", "overCash"],
    [{ cap: "0", cash: "0" }, "overBoth", "overBoth"], [{ cap: "" }, "needLimits", "estimateLimitsUnknown"],
    [{ later: true }, "laterCashNeeded", "laterCashNeeded"],
    [{ sales: { unitPrice: "50", paidUnits: "3" } }, "fullCannotCover", "salesRecovery"],
    [{ sales: { unitPrice: "70", paidUnits: "1" } }, "paidUnitsShort", "salesRecovery"],
  ]) {
    const s = checkPlan(source, inputs);
    const packet = local.issue(s);
    assert.equal(packet.firstCycle, grade);
    assert.equal(packet.salesBasis, inputs.sales ? "hypotheticalPaidUnits" : "notSelected");
    assert.equal(resolved(local, s, packet).condition, condition);
  }
  const checked = checkPlan(source), old = local.issue(checked);
  for (const [key, value] of [["estimateRevision", source.estimateRevision + 1], ["salesSelected", true], ["reviewIdentity", {}]]) {
    const next = { ...checked, [key]: value };
    assert.deepEqual(local.resolve(next, old), held);
    assert.equal(resolved(local, next).condition, "estimateReviewRequired");
  }
  const forged = { ...checked, cycle: { ...checked.cycle, authority: { ...checked.cycle.authority } } };
  assert.deepEqual(local.resolve(forged, old), held);
  assert.equal(resolved(local, forged).condition, "estimateReviewRequired");
  const wrongLot = { ...checked, cycle: { ...checked.cycle, basis: { ...checked.cycle.basis, plannedQuantity: 4 } } };
  assert.equal(resolved(local, wrongLot).condition, "estimateReviewRequired");
});

test("resource, handover, dated cash, cancellation and paper preserve stage-specific precedence", () => {
  const local = handoff();
  const source = checkPlan(owner({ handover: "short" }), { cap: "1", cash: "1" });
  assert.equal(resolved(local, source).condition, "firstHandoverShort");
  assert.equal(resolved(local, { ...source, resourceHold: true }).condition, "resource");
  const receipt = { ...source, outcome: { identity: {}, status: "unsettled", needsDatedReview: true } };
  assert.equal(resolved(local, receipt).condition, "nextSpendDay");
  const stale = local.issue(receipt);
  const cancelled = { ...receipt, outcome: { identity: {}, status: "cancelled", needsDatedReview: true } };
  assert.deepEqual(local.resolve(cancelled, stale), held);
  assert.equal(resolved(local, cancelled).condition, "freshPractice");
  assert.equal(resolved(local, cancelled).cost, "notApplied");
  const paper = owner({ cashChoice: "noSpend", legacyCost: "noSpend", handover: "pending",
    outcome: { identity: {}, status: "missed", needsDatedReview: false } });
  assert.equal(resolved(local, paper).condition, "handover");
  assert.equal(resolved(local, paper).cost, "noSpend");
});

test("current customer observation is not evidence; the exact hypothetical and unknown conclusions stay separate", () => {
  const local = handoff();
  const source = owner({ customer: projectCustomerResult("observedUnclear", false) });
  const old = local.issue(source);
  assert.deepEqual(resolved(local, source, old).customer, { basis: "founderObserved", next: "nextNoSpendCheck" });
  for (const [finding, basis] of [["hypothetical", "founderHypothesis"], ["unknown", "unknown"]]) {
    const next = { ...source, customer: projectCustomerResult(finding, true) };
    assert.deepEqual(local.resolve(next, old), held);
    assert.equal(resolved(local, next).customer.basis, basis);
    assert.equal(resolved(local, next).evidence, "noneAdmitted");
  }
  assert.equal(local.issue({ ...source, customer: { ...source.customer, evidence: "verified" } }), null);
  assert.equal(local.issue({ ...source, customer: { ...source.customer, basis: "founderHypothesis" } }), null);
});
