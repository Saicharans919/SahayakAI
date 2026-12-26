import assert from "node:assert/strict";
import test from "node:test";
import { buildFounderCase } from "./case-packet.ts";
import { advanceJourney, canPractise, emptyJourney } from "./model.ts";

const command = (state, type, extras = {}) => ({
  type, caseRevision: state.revision, displayRevision: state.displayRevision, outcomeRevision: state.outcomeRevision, ...extras,
});
const run = (state, type, extras) => advanceJourney(state, command(state, type, extras));
const channel = (state, value) => run(state, "sellingChannel", { value });
const num = (state, field, text) => run(state, "number", { field, value: { text, locale: "en" } });
function offer({ cash = "noSpend", selling = true } = {}) {
  let state = run(run(emptyJourney(), "adult"), "mode", { mode: "operate" });
  for (const [field, value] of Object.entries({ offer: "Fictional latch repair", unit: "latch",
    work: "Town A", sell: "Town B", deliver: "Town C", source: "Town D" })) {
    if (field !== "sell" || selling) state = run(state, "text", { field, value });
  }
  if (!selling) state = run(state, "placeState", { role: "sell", value: "notApplicable" });
  for (const [field, value] of Object.entries({ quantity: "2", availableMinutes: "90", minutesPerUnit: "30" }))
    state = num(state, field, value);
  state = run(state, "resource", { value: "available" });
  state = run(state, "cash", { value: cash });
  if (cash === "estimate") {
    state = num(state, "unitCost", "72");
    state = num(state, "businessCash", "250");
    state = run(state, "terms", { value: "noOther" });
  }
  return state;
}
const review = state => run(state, "checkOffer");
const packetInput = {
  caseRevision: 2, intent: "operate", offer: "Fictional latch repair", unit: "latch", quantity: 2,
  places: { work: { state: "founderStated", label: "Town A" }, sell: { state: "founderStated", label: "Town B" },
    deliver: { state: "founderStated", label: "Town C" }, source: { state: "notApplicable" } },
  asOf: "", cashChoice: "noSpend", costTerms: "partial",
};

test("optional channel is a safe reviewed choice only; does not change locality or create marketplace authority", () => {
  const original = buildFounderCase(packetInput);
  assert.equal(original.ok, true);
  for (const [value, sellingChannel] of [
    ["direct", { state: "founderStated", channel: "direct" }],
    ["marketplace", { state: "founderStated", channel: "marketplace" }], ["unsure", { state: "unsure" }],
  ]) {
    const input = { ...packetInput, sellingChannel: value, availableEverywhere: true, platform: "Private ignored fixture" };
    assert.deepEqual(buildFounderCase(input), { ok: true, packet: { ...original.packet, sellingChannel } });
  }
  assert.deepEqual(buildFounderCase({ ...packetInput, sellingChannel: null }), original);
  assert.equal(Object.hasOwn(original.packet, "sellingChannel"), false);
  for (const value of ["some platform", "", false, {}, { state: "founderStated", channel: "marketplace" }])
    assert.deepEqual(buildFounderCase({ ...packetInput, sellingChannel: value }), { ok: false, reason: "badBasis" });
  const getter = Object.defineProperty({ ...packetInput }, "sellingChannel", { get() { throw Error("not a data field"); } });
  assert.deepEqual(buildFounderCase(getter), { ok: false, reason: "badBasis" });
});

test("channel edit/undo needs new review while keeping authored roles, numbers, and capacity; prior cost terms do not survive", () => {
  let state = channel(offer({ cash: "estimate" }), "direct");
  state = run(state, "terms", { value: "noOther" });
  const old = review(state);
  assert.equal(old.plan.cash.state, "assumption");
  assert.equal(old.plan.capacity, 3);
  assert.equal(canPractise(old.plan), true);
  const oldStart = command(old, "beginPractice");
  const reopened = run(old, "editOffer");
  const staleChoice = command(reopened, "sellingChannel", { value: "unsure" });
  const next = channel(reopened, "marketplace");
  assert.equal(advanceJourney(next, staleChoice), next);
  assert.equal(next.plan, null);
  assert.equal(next.fields, old.fields);
  assert.equal(next.places, old.places);
  assert.equal(next.numbers, old.numbers);
  assert.equal(next.resource, "available");
  assert.equal(next.costTerms, "partial");
  const revised = review(next);
  assert.deepEqual(revised.plan.packet.sellingChannel, { state: "founderStated", channel: "marketplace" });
  assert.equal(revised.plan.cash.state, "unknown");
  assert.equal(revised.plan.capacity, 3);
  const undone = review(channel(run(revised, "editOffer"), "direct"));
  assert.deepEqual(undone.plan.packet.sellingChannel, old.plan.packet.sellingChannel);
  assert.notEqual(undone.revision, old.revision);
  assert.equal(advanceJourney(undone, oldStart), undone);
  assert.equal(undone.plan.packet.places.deliver.label, "Town C");
  assert.equal(undone.plan.cash.state, "unknown");
});

test("skip and unsure permit a no-sale no-spend path; masked/retired choice controls are inert", () => {
  const initial = offer({ selling: false });
  const previous = command(initial, "sellingChannel", { value: "direct" });
  const unsure = channel(initial, "unsure");
  assert.equal(advanceJourney(initial, { ...previous, displayRevision: undefined }), initial);
  assert.equal(advanceJourney(unsure, previous), unsure);
  const frozenChoice = command(unsure, "sellingChannel", { value: "marketplace" });
  const hidden = run(unsure, "hideAmounts");
  assert.equal(advanceJourney(hidden, frozenChoice), hidden);
  const shown = run(hidden, "reviewAndShowAmounts");
  assert.equal(advanceJourney(shown, frozenChoice), shown);
  assert.deepEqual(review(shown).plan.packet.sellingChannel, { state: "unsure" });
  const skipped = review(channel(shown, null));
  assert.equal(Object.hasOwn(skipped.plan.packet, "sellingChannel"), false);
  assert.equal(skipped.plan.packet.places.sell.state, "notApplicable");
  assert.equal(run(skipped, "beginPractice").stage, "practice");
});

test("old Direct cost mode, fee confirmation and money edits cannot apply to Marketplace; fresh fees remain exact", () => {
  let direct = channel(offer({ cash: "estimate" }), "direct");
  direct = run(direct, "terms", { value: "noOther" });
  const old = [
    command(direct, "terms", { value: "noOther" }),
    command(direct, "cash", { value: "noSpend" }),
    ...["unitCost", "fixedCost", "businessCash"].map(field => command(direct, "number", { field, value: { text: "0", locale: "en" } })),
  ];
  const marketplace = channel(direct, "marketplace");
  for (const former of old) assert.equal(advanceJourney(marketplace, former), marketplace);
  const doubtful = review(marketplace);
  assert.equal(doubtful.plan.packet.terms.costTerms, "partial");
  assert.equal(doubtful.plan.cash.state, "unknown");
  assert.equal(canPractise(doubtful.plan), false);
  assert.equal(run(doubtful, "beginPractice"), doubtful);
  let fresh = run(marketplace, "terms", { value: "complete" });
  assert.equal(review(fresh).plan.cash.state, "unknown");
  fresh = num(fresh, "fixedCost", "40.31");
  const reviewed = review(fresh);
  assert.equal(reviewed.plan.cash.state, "assumption");
  assert.equal(reviewed.plan.cash.paise, 18_431);
  assert.equal(canPractise(reviewed.plan), true);
  assert.equal(run(reviewed, "beginPractice").stage, "practice");
});
