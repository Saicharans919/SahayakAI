import test from "node:test";
import assert from "node:assert/strict";
import { buyerBasisVersion, observedBuyerSignals, retainBuyerBasisDraft, reviewBuyerBasis } from "./buyer-basis.ts";

const active = Object.freeze({ caseRevision: 10, activityRevision: 2, sellRevision: 3, offerRevision: 4, intent: "critique" });
const unknown = Object.freeze({ state: "unknown" });
const hypothesis = Object.freeze({ state: "founderHypothesis" });
const observation = (signal = "repeatedQuestion") => ({ state: "founderObserved", signal });
const draft = (basis = unknown, scope = active) => ({ scope, basis });
const modes = ["critique", "discover", "operate"];

test("one reversible private check per explicit mode and basis without a category or demand claim", () => {
  const checks = new Set();
  for (const intent of modes) {
    const scope = { ...active, intent };
    for (const basis of [unknown, hypothesis, ...observedBuyerSignals.map(observation)]) {
      const result = reviewBuyerBasis(scope, draft(basis, scope));
      assert.equal(result.state, "reviewed");
      assert.equal(result.version, buyerBasisVersion);
      assert.deepEqual(result.scope, scope);
      assert.deepEqual(result.basis, basis);
      assert.equal(result.sourceStatus, "notDemandEvidence");
      assert.deepEqual(Object.keys(result.next).sort(), ["check", "kind"]);
      assert.equal(result.next.kind, "privateNoSpendCheck");
      checks.add(result.next.check);
      for (const key of ["buyerPerson", "contact", "demand", "price", "policy", "proceed", "evidenceId", "route", "authority", "provider"])
        assert.equal(Object.hasOwn(result, key), false, key);
    }
  }
  assert.equal(checks.size, 15);
});

test("same authored case, different chosen basis produces a materially different next check without guessing", () => {
  assert.equal(reviewBuyerBasis(active, draft()).next.check, "noticeCurrentAlternative");
  assert.equal(reviewBuyerBasis(active, draft(hypothesis)).next.check, "sketchBeforeAfterWithoutSpending");
  assert.equal(reviewBuyerBasis(active, draft(observation("repeatedQuestion"))).next.check, "testIfOfferAnswersRepeatedQuestion");
  assert.equal(reviewBuyerBasis(active, draft(observation("existingWorkaround"))).next.check, "compareIdeaAgainstObservedWorkaround");
  const owner = { ...active, intent: "operate" };
  assert.equal(reviewBuyerBasis(owner, draft(observation("directFeedback"), owner)).next.check, "rehearseOneChangeForObservedConcern");
  const novice = { ...active, intent: "discover" };
  assert.equal(reviewBuyerBasis(novice, draft(observation("directFeedback"), novice)).next.check, "compareOneAbilityToObservedConcern");
});

test("source state and structured observations are allowlisted; invalid evidence isn't converted to known or unknown", () => {
  for (const basis of [
    {}, null, [], { state: "founderObserved" }, { state: "founderObserved", signal: "marketPrice" },
    { state: "founderObserved", signal: ["repeatedQuestion"] }, { state: "publicSource", signal: "repeatedQuestion" },
    { state: "founderObserved", signal: "__proto__" }, { state: "verifiedDemand", signal: "directFeedback" },
    Object.create({ state: "founderObserved", signal: "directFeedback" }),
  ]) {
    assert.deepEqual(reviewBuyerBasis(active, draft(basis)), { state: "invalid" });
    assert.equal(retainBuyerBasisDraft(active, draft(basis)), null);
  }
});

test("independent edit can retain a draft, never the old accepted review; a new choice is stamped in the current case", () => {
  const selected = draft(observation("existingWorkaround"));
  const revised = { ...active, caseRevision: 11 };
  const retained = retainBuyerBasisDraft(revised, selected);
  assert.deepEqual(retained, { scope: revised, basis: selected.basis });
  assert.notEqual(retained.basis, selected.basis);
  assert.deepEqual(reviewBuyerBasis(revised, selected), { state: "stale" });
  assert.deepEqual(reviewBuyerBasis(revised, retained).scope, revised);
  assert.equal(Object.hasOwn(retained, "next"), false);
  assert.equal(Object.hasOwn(retained, "sourceStatus"), false);
  assert.equal(retainBuyerBasisDraft(active, retained), null);
});

test("relevant versions and intent retire the premise, including restoring the same visible offer or selling label", () => {
  const selected = draft(observation());
  for (const field of ["activityRevision", "sellRevision", "offerRevision"]) {
    const edited = { ...active, caseRevision: 11, [field]: active[field] + 1 };
    const undoneText = { ...active, caseRevision: 12, [field]: active[field] + 2 };
    for (const current of [edited, undoneText, { ...edited, caseRevision: active.caseRevision }]) {
      assert.deepEqual(reviewBuyerBasis(current, selected), { state: "stale" });
      assert.equal(retainBuyerBasisDraft(current, selected), null);
    }
  }
  const switched = { ...active, caseRevision: 11, intent: "operate" };
  assert.deepEqual(reviewBuyerBasis(switched, selected), { state: "stale" });
  assert.equal(retainBuyerBasisDraft(switched, selected), null);
  const delayed = { ...active, caseRevision: 12 };
  assert.deepEqual(reviewBuyerBasis(active, draft(observation(), delayed)), { state: "stale" });
});

test("shaped extras, raw markers, and inherited/read-accessor fields never become output", () => {
  const marker = "Synthetic Private Buyer Marker";
  const scope = { ...active, sellLabel: marker, unrelatedCash: marker };
  const basis = { ...observation("directFeedback"), rawQuote: marker, ageBand: marker, identity: marker, evidenceId: marker };
  Object.defineProperty(basis, "contact", { get() { throw new Error("Do not read contact"); } });
  const withExtras = { scope, basis, provider: marker, contact: marker, locale: marker };
  const accepted = reviewBuyerBasis(scope, withExtras);
  assert.equal(accepted.state, "reviewed");
  assert.doesNotMatch(JSON.stringify(accepted), /Synthetic Private Buyer Marker/);
  assert.doesNotMatch(JSON.stringify(retainBuyerBasisDraft(active, withExtras)), /Synthetic Private Buyer Marker/);
  const accessor = { state: "founderObserved", get signal() { throw new Error("Do not evaluate a getter"); } };
  assert.deepEqual(reviewBuyerBasis(active, draft(accessor)), { state: "invalid" });
  assert.deepEqual(reviewBuyerBasis(active, Object.create(draft(basis))), { state: "invalid" });
});

test("invalid or unsafe revision types fail closed rather than adopting a stale recommendation", () => {
  for (const [key, value] of [
    ["caseRevision", 0], ["caseRevision", Number.MAX_SAFE_INTEGER + 1], ["sellRevision", -1],
    ["offerRevision", "4"], ["activityRevision", NaN], ["intent", "businessType"],
  ]) {
    const invalid = { ...active, [key]: value };
    assert.deepEqual(reviewBuyerBasis(invalid, draft(observation(), invalid)), { state: "invalid" });
    assert.equal(retainBuyerBasisDraft(invalid, draft()), null);
  }
});
