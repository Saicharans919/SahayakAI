import test from "node:test";
import assert from "node:assert/strict";
import { reviewFounderDecision as review, validHypotheses } from "./decision-model.ts";

const base = { mode: "critique", capacity: "ready", idea: "repair a hinge people can no longer replace", buyer: "small repair shops",
  sell: "Town buyer market", operate: "Workshop lane", delivery: "Pickup square", procure: "Parts district", channel: "Named sample channel",
  jurisdictions: { sell: "Sell-A", operate: "Work-B", procure: "Parts-C", delivery: "Pickup-D", channel: "Sell-A" } };
const roles = { localCosts: "procure", localSubstitute: "sell", serviceArea: "delivery", merchantOnboarding: "channel", applicableRule: "operate" };
function row(fact, overrides = {}) {
  const role = roles[fact];
  return { fact, scope: { role, place: role === "channel" ? base.sell : base[role],
    jurisdiction: base.jurisdictions[role], channel: base.channel, subject: base.idea },
    sourceRef: "Mock-" + fact, observationDay: "2026-12-14", checkedDay: "2026-12-15", validThrough: "2026-12-22",
    status: "reviewed", observationCode: "ExactScope", finding: "supports", sourceVersion: "v1",
    ruleVersion: fact === "applicableRule" ? "rule-v1" : undefined, ...overrides };
}
const snap = records => ({ asOf: "2026-12-20", records });
const assess = (input = base, records = []) => review(input, undefined, snap(records));
const valid = [row("localCosts"), row("serviceArea"), row("merchantOnboarding"), row("applicableRule")];

test("matching current records support one bounded test, never an amount, permit or approval", () => {
  const result = assess(base, valid);
  assert.equal(result.stance, "boundedTrial");
  assert.equal(result.next, "smallDryRun");
  assert.equal(result.facts.localCosts.status, "matched");
  assert.equal(result.facts.localCosts.sourceRef, "Mock-localCosts");
  assert.equal(result.facts.localCosts.observed, "2026-12-14");
  assert.equal(result.facts.localSubstitute.status, "missing");
  assert.doesNotMatch(JSON.stringify(result), /profit|pricePaise|orderId|eligib|approve/iu);
});

test("one exact reviewed blocker challenges this version; stale or wrong-role evidence cannot", () => {
  const stop = row("applicableRule", { finding: "blocks", observationCode: "NeededConfirmation" });
  assert.equal(assess(base, [stop]).stance, "verifiedBlocker");
  assert.equal(assess(base, [stop]).blocker, "applicableRule");
  assert.equal(assess(base, [stop]).next, "smallerOrPause");
  for (const record of [
    { ...stop, validThrough: "2026-12-19" }, { ...stop, observationDay: "2026-02-29" },
    { ...stop, checkedDay: "2026-12-21" }, { ...stop, status: "withdrawn" },
  ]) {
    const result = assess(base, [record]);
    assert.equal(result.facts.applicableRule.status, "stale");
    assert.equal(result.stance, "needsCheck");
    assert.equal(result.next, "checkChannel");
  }
  const other = assess(base, [{ ...stop, scope: { ...stop.scope, jurisdiction: "Other-C" } }]);
  assert.equal(other.facts.applicableRule.status, "wrongScope");
  assert.equal(other.stance, "needsCheck");
});

test("conflict and withdrawal cannot silently fill a supposedly known requirement", () => {
  const conflict = assess(base, [...valid, row("localCosts", { finding: "blocks", sourceRef: "Conflict" })]);
  assert.equal(conflict.facts.localCosts.status, "conflict");
  assert.equal(conflict.stance, "evidenceConflict");
  assert.equal(conflict.next, "smallerOrPause");
  const withdraw = assess(base, [...valid, row("localCosts", { status: "withdrawn" })]);
  assert.equal(withdraw.facts.localCosts.status, "stale");
  assert.equal(withdraw.next, "checkLocalQuote");
});

test("place roles, exact jurisdiction and buyer delivery vs merchant onboarding stay distinct", () => {
  const noMerchant = assess(base, valid.filter(x => x.fact !== "merchantOnboarding"));
  assert.equal(noMerchant.facts.serviceArea.status, "matched");
  assert.equal(noMerchant.facts.merchantOnboarding.status, "missing");
  assert.equal(noMerchant.next, "checkChannel");
  for (const input of [{ ...base, procure: "Other market" }, { ...base, jurisdictions: { ...base.jurisdictions, procure: "Other-C" } }]) {
    const other = assess(input, valid);
    assert.equal(other.facts.localCosts.status, "wrongScope");
    assert.equal(other.facts.serviceArea.status, "matched");
    assert.equal(other.facts.applicableRule.status, "matched");
    assert.equal(other.next, "checkLocalQuote");
  }
  assert.equal(assess({ ...base, delivery: "" }, valid).next, "checkPlace");
  assert.equal(assess(base, [row("merchantOnboarding")]).next, "checkChannel");
});

test("buyer, what buyers already use and capacity can independently change the next move", () => {
  assert.equal(assess({ ...base, capacity: "notReady" }, valid).stance, "statedCapacity");
  assert.equal(assess({ ...base, capacity: "notReady" }, valid).next, "smallerOrPause");
  assert.equal(assess({ ...base, capacity: "unknown" }, valid).next, "askForTools");
  assert.equal(assess({ ...base, buyer: "" }, valid).next, "observeNeed");
  assert.equal(assess({ ...base, substitute: "Shops reuse a spare hinge" }, valid).next, "compareSubstitute");
  assert.equal(assess(base, [...valid, row("localSubstitute")]).next, "compareSubstitute");
});

test("held-out repair, farm-direct, service, retail and niche ideas are exact authored words, not sector labels", () => {
  for (const idea of ["cycle brakes repair chestanu", "maa santha lo mokkajonna direct ga ammutanu",
    "ghar par phone use sikhaana hai", "Bring three stationery kits to market",
    "చిన్న నీళ్ల ఫిల్టర్‌కు దొరకని క్లిప్‌ను తయారు చేయాలి"]) {
    const result = assess({ ...base, idea }, valid);
    assert.equal(result.status, "ready");
    assert.equal(result.observations.idea, idea);
    assert.equal(result.facts.localCosts.status, "wrongScope");
    assert.equal(result.stance, "needsCheck");
  }
});

test("discover starts from exact skill; missing, malformed or unsupported proposals fall back without guessed facts", () => {
  const unsure = { mode: "discover", capacity: "unknown", skill: "  patch schoolbags  " };
  const trial = review(unsure);
  assert.equal(trial.mode, "discover");
  assert.equal(trial.observations.skill, unsure.skill);
  assert.equal(trial.next, "observeNeed");
  assert.deepEqual(trial.options, ["showOnePart", "sketchOneOffer"]);
  assert.equal("facts" in trial, false);
  const equipped = { ...unsure, capacity: "ready", buyer: "People with torn bags" };
  assert.deepEqual(review(equipped).options, ["oneTask", "showOnePart"]);
  assert.equal(review(equipped).next, "smallDryRun");
  const selected = ["sketchOneOffer", "oneTask"];
  assert.deepEqual(validHypotheses(equipped, selected), selected);
  assert.equal(review(equipped, selected).proposal, "checkedHypothesis");
  for (const invalid of [undefined, null, {}, { authority: "none", price: "500" }, "oneTask", ["oneTask"],
    ["oneTask", "oneTask"], ["oneTask", "invented"], ["oneTask", "showOnePart", "sketchOneOffer"],
    Object.assign(["showOnePart", "sketchOneOffer"], { price: "not allowed" })]) {
    const result = review(unsure, invalid);
    assert.equal(result.proposal, "offlineFallback");
    assert.deepEqual(result.options, trial.options);
  }
  assert.equal(review(unsure, selected).proposal, "offlineFallback");
});

test("missing/private input fails without mirroring pasted content or requiring customer details", () => {
  for (const [mode, field, input] of [
    ["critique", "idea", ""], ["discover", "skill", ""], ["critique", "idea", "Customer: Sample Name"],
    ["discover", "skill", "sample@example.invalid"], ["discover", "skill", "पता: काल्पनिक गली"],
    ["critique", "idea", "చిరునామా: ఊహా వీధి"],
  ]) assert.deepEqual(review({ mode, capacity: "unknown", [field]: input }),
    { status: "needsInput", field, reason: input ? "invalid" : "missing" });
});

test("engine version is fixed while evidence and rule revisions can supersede without stale revival", async () => {
  const { founderDecisionContract } = await import("./decision-model.ts");
  assert.equal(founderDecisionContract, "founder-decision-v1");
  const original = row("applicableRule", { finding: "blocks", ruleVersion: "oldRule-v1" });
  const correction = row("applicableRule", { sourceVersion: "v2", ruleVersion: "newRule-v2",
    supersedes: [{ sourceRef: original.sourceRef, sourceVersion: original.sourceVersion }] });
  const replaced = assess(base, [original, correction]);
  assert.equal(replaced.facts.applicableRule.status, "matched");
  assert.equal(replaced.facts.applicableRule.ruleVersion, "newRule-v2");
  assert.equal(replaced.facts.applicableRule.sourceVersion, "v2");
  const expired = assess(base, [original, { ...correction, validThrough: "2026-12-19" }]);
  assert.equal(expired.facts.applicableRule.status, "stale");
  assert.equal(expired.stance, "needsCheck");
  const absentVersion = assess(base, [{ ...original, ruleVersion: undefined }]);
  assert.equal(absentVersion.facts.applicableRule.status, "stale");
});