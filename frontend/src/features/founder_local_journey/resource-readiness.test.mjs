import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, canDeclineReview, canPractise, canSwitchToNoSpend, emptyJourney } from "./model.ts";

const run = (state, type, props = {}) => advanceJourney(state, { type, caseRevision: state.revision, displayRevision: state.displayRevision, outcomeRevision: state.outcomeRevision, ...props });
const resource = (state, value) => run(state, "resource", { value });
const text = (state, field, value) => run(state, "text", { field, value });
const number = (state, field, value) => run(state, "number", { field, value: { locale: "en", text: value } });
function offer(cash = "estimate") {
  let state = run(run(emptyJourney(), "adult"), "mode", { mode: "operate" });
  for (const [field, value] of Object.entries({
    offer: "Adjust a fictional basket handle", unit: "repair", work: "Exercise work area",
    sell: "Exercise sale area", deliver: "Exercise delivery area",
  })) state = text(state, field, value);
  state = run(state, "placeState", { role: "source", value: "notApplicable" });
  state = run(state, "asOf", { value: "2026-01-10" });
  for (const [field, value] of Object.entries({ quantity: "2", availableMinutes: "60", minutesPerUnit: "20" }))
    state = number(state, field, value);
  state = run(state, "cash", { value: cash });
  if (cash === "estimate") {
    state = number(state, "unitCost", "5");
    state = number(state, "fixedCost", "7");
    state = number(state, "businessCash", "30");
    state = run(state, "terms", { value: "complete" });
  }
  return state;
}
const review = state => run(state, "checkOffer");

test("optional skip is not unsure, and availability does not infer a cost or change baseline arithmetic", () => {
  const draft = offer();
  const skipped = review(draft);
  assert.equal(skipped.plan.resource, null);
  assert.equal(canPractise(skipped.plan), true);
  const available = review(resource(draft, "available"));
  assert.equal(available.plan.resource, "available");
  assert.equal(canPractise(available.plan), true);
  assert.equal(available.plan.cash.paise, 1700);
  assert.equal(available.plan.cash.paise, skipped.plan.cash.paise);
  const removed = review(resource(resource(draft, "unsure"), null));
  assert.equal(removed.plan.resource, null);
  assert.equal(canPractise(removed.plan), true);
  const missingCost = review(resource(offer("unknown"), "available"));
  assert.equal(missingCost.plan.cash.state, "unknown");
  assert.equal(Object.hasOwn(missingCost.plan.cash, "paise"), false);
});

test("unavailable and explicitly unsure stop a tool-dependent rehearsal, not an estimate, and cannot claim a receipt", () => {
  for (const status of ["unavailable", "unsure"]) {
    for (const cash of ["estimate", "noSpend", "unknown"]) {
      const unavailable = review(resource(offer(cash), status));
      assert.equal(unavailable.stage, "review");
      assert.equal(unavailable.plan.resource, status);
      assert.equal(canPractise(unavailable.plan), false);
      assert.equal(canSwitchToNoSpend(unavailable.plan), false);
      assert.equal(unavailable.plan.cash.state, cash === "estimate" ? "assumption" : cash);
      assert.equal(unavailable.receipt, null);
      assert.equal(run(unavailable, "beginPractice"), unavailable);
      assert.equal(run(unavailable, "declineReview"), unavailable);
      assert.equal(run(unavailable, "reviewResult"), unavailable);
      assert.equal(run(unavailable, "payment", { value: "cash" }), unavailable);
    }
  }
});

test("revoking or restoring availability requires a new explicit review and keeps unrelated authored inputs", () => {
  const prior = review(resource(offer(), "available"));
  const held = { type: "beginPractice", caseRevision: prior.revision };
  assert.equal(resource(prior, "unavailable"), prior, "reviewed case cannot be edited silently");
  const draft = run(prior, "editOffer");
  const lost = resource(draft, "unavailable");
  assert.equal(lost.plan, null);
  assert.equal(lost.numbers, prior.numbers);
  assert.equal(lost.places, prior.places);
  assert.equal(lost.fields, prior.fields);
  assert.equal(lost.asOf, prior.asOf);
  const stopped = review(lost);
  assert.equal(stopped.plan.resource, "unavailable");
  assert.equal(advanceJourney(stopped, held), stopped);
  const restored = resource(run(stopped, "editOffer"), "available");
  assert.equal(run(restored, "beginPractice"), restored);
  const refreshed = review(restored);
  assert.notEqual(refreshed.revision, prior.revision);
  assert.equal(advanceJourney(refreshed, held), refreshed);
  const newRehearsal = run(refreshed, "beginPractice");
  assert.equal(newRehearsal.stage, "practice");
  assert.equal(newRehearsal.handover, null);
  assert.equal(newRehearsal.payment, null);
});

test("resource is scoped to the offer/work/day; unrelated selling and capacity inputs do not imply availability", () => {
  const original = resource(offer(), "available");
  const sell = text(original, "sell", "Different fictional sales area");
  assert.equal(sell.resource, "available");
  assert.equal(number(original, "quantity", "1").resource, "available");
  const work = text(original, "work", "Different fictional work area");
  assert.equal(work.resource, null);
  assert.equal(text(work, "work", "Exercise work area").resource, null);
  assert.equal(run(original, "asOf", { value: "2026-01-11" }).resource, null);
  assert.equal(text(original, "offer", "A changed fictional offer").resource, null);
  assert.equal(resource(original, "available"), original);
  assert.equal(resource(original, "assumed"), original);
  assert.equal(run(original, "resource", { caseRevision: original.revision - 1, value: "unavailable" }), original);
  assert.equal(run(original, "clear").resource, null);
});

for (const binding of ["time", "cash", "both"]) {
  const timeShort = binding !== "cash";
  const cashShort = binding !== "time";
  const constrained = () => number(
    number(offer(), "availableMinutes", timeShort ? "20" : "60"),
    "businessCash", cashShort ? "10" : "30",
  );
  for (const status of ["unavailable", "unsure"]) {
    test(status + " + " + binding + " retains the reviewed constraint but cannot make a decline receipt", () => {
      const draft = resource(constrained(), status);
      const checked = review(draft);
      assert.equal(checked.stage, "review");
      assert.equal(checked.plan.resource, status);
      assert.equal(checked.plan.binding, binding);
      assert.equal(checked.plan.capacity, timeShort ? 1 : 3);
      assert.equal(checked.plan.cash.paise, 1700);
      assert.equal(checked.plan.cash.shortfall, cashShort ? 700 : 0);
      assert.equal(canDeclineReview(checked.plan), false);
      const unchanged = run(checked, "declineReview");
      assert.equal(unchanged, checked);
      assert.equal(unchanged.receipt, null);
      assert.equal(unchanged.handover, null);
      assert.equal(unchanged.payment, null);
      assert.equal(run(checked, "beginPractice"), checked);
      assert.equal(run(checked, "reduce"), checked);
      const edit = run(checked, "editOffer");
      assert.equal(edit.stage, "offer");
      assert.equal(edit.fields, draft.fields);
      assert.equal(edit.places, draft.places);
      assert.equal(edit.numbers, draft.numbers);
      assert.equal(edit.receipt, null);
    });
  }
  test("skipped or available tool keeps legacy " + binding + " decline", () => {
    for (const status of [null, "available"]) {
      const checked = review(resource(constrained(), status));
      assert.equal(checked.plan.resource, status);
      assert.equal(checked.plan.binding, binding);
      assert.equal(canDeclineReview(checked.plan), true);
      const declined = run(checked, "declineReview");
      assert.equal(declined.stage, "receipt");
      assert.equal(declined.receipt.kind, "practiceOnly");
      assert.equal(declined.receipt.reason, { time: "timeLimited", cash: "cashLimited", both: "bothLimited" }[binding]);
      assert.equal(declined.receipt.planned, checked.plan);
      assert.equal(declined.receipt.handover, null);
      assert.equal(declined.receipt.payment, null);
    }
  });
}
