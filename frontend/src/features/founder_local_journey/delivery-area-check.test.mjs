import assert from "node:assert/strict";
import test from "node:test";
import { advanceJourney, deliveryCheckScope, emptyJourney, sellerCheckScope } from "./model.ts";

const stamp = (state, type, props = {}) => ({ type, caseRevision: state.revision, outcomeRevision: state.outcomeRevision,
  displayRevision: state.displayRevision, ...props });
const run = (state, type, props) => advanceJourney(state, stamp(state, type, props));
const delivery = (state, type) => stamp(state, type, { epoch: state.deliveryCheck.epoch });
const open = state => advanceJourney(state, delivery(state, "openDeliveryCheck"));
const close = state => advanceJourney(state, delivery(state, "closeDeliveryCheck"));
const write = (state, field, value) => run(state, "text", { field, value });

function draft({ deliver = "Markapuram district", sell = "Kurnool", channel = "marketplace" } = {}) {
  let state = run(run(emptyJourney(), "adult"), "mode", { mode: "operate" });
  for (const [field, value] of Object.entries({ offer: "Fictional backpack repair", unit: "repair",
    work: "Hyderabad", source: "Warangal", sell, deliver })) {
    state = value === null ? run(state, "placeState", { role: field, value: "notApplicable" }) : write(state, field, value);
  }
  if (channel) state = run(state, "sellingChannel", { value: channel });
  state = run(state, "cash", { value: "estimate" });
  for (const [field, text] of Object.entries({ quantity: "2", availableMinutes: "60", minutesPerUnit: "20",
    unitCost: "12.39", businessCash: "50.13" }))
    state = run(state, "number", { field, value: { text, locale: "en" } });
  return run(state, "terms", { value: "noOther" });
}
const review = state => run(state, "checkOffer");

test("delivery purpose reads the accepted deliver role only, not the live draft or seller/work/source/channel", () => {
  const editing = draft();
  assert.equal(deliveryCheckScope(editing), null);
  assert.equal(open(editing), editing);
  const reviewed = review(editing);
  assert.deepEqual(reviewed.plan.packet.places, {
    work: { state: "founderStated", label: "Hyderabad" },
    sell: { state: "founderStated", label: "Kurnool" },
    source: { state: "founderStated", label: "Warangal" },
    deliver: { state: "founderStated", label: "Markapuram district" },
  });
  assert.equal(deliveryCheckScope(reviewed), "founderStated");
  assert.equal(sellerCheckScope(reviewed), "marketUnresolved");
  const unrelatedDraftChange = { ...reviewed, places: { ...reviewed.places, deliver: { state: "unknown" } } };
  assert.equal(deliveryCheckScope(unrelatedDraftChange), "founderStated");
  const wrongRevision = { ...reviewed, revision: reviewed.revision + 1 };
  assert.equal(deliveryCheckScope(wrongRevision), null);
  assert.equal(open(wrongRevision), wrongRevision);
});

test("delivery keeps not applicable separate from unknown and never uses the other roles as substitutes", () => {
  for (const channel of ["direct", "marketplace", "unsure", null]) {
    const unknown = review(draft({ deliver: "", channel }));
    assert.equal(deliveryCheckScope(unknown), "unknown");
    assert.equal(open(unknown).deliveryCheck.open, true);
    assert.equal(sellerCheckScope(unknown), "marketUnresolved");
    const noDelivery = review(draft({ deliver: null, channel }));
    assert.equal(deliveryCheckScope(noDelivery), "notApplicable");
    assert.equal(open(noDelivery), noDelivery);
    assert.equal(sellerCheckScope(noDelivery), "marketUnresolved");
  }
  const sellerNotNeeded = review(draft({ sell: null }));
  assert.equal(sellerCheckScope(sellerNotNeeded), null);
  assert.equal(deliveryCheckScope(sellerNotNeeded), "founderStated");
  assert.equal(open(sellerNotNeeded).deliveryCheck.open, true);
});

test("open/close changes only delivery display state, keeps seller/estimate/offer and admits no proof", () => {
  let state = review(draft());
  state = run(state, "openSellerCheck", { epoch: state.sellerCheck.epoch });
  const shown = open(state);
  assert.deepEqual(shown, { ...state, deliveryCheck: { epoch: state.deliveryCheck.epoch + 1, open: true } });
  assert.equal(shown.plan, state.plan);
  assert.equal(shown.sellerCheck, state.sellerCheck);
  assert.equal(shown.plan.packet.evidence, "noneAdmitted");
  assert.equal(shown.plan.cash.paise, 2478);
  assert.deepEqual(close(shown), { ...shown, deliveryCheck: { epoch: shown.deliveryCheck.epoch + 1, open: false } });
  const afterSellerCloses = run(shown, "closeSellerCheck", { epoch: shown.sellerCheck.epoch });
  assert.equal(afterSellerCloses.deliveryCheck, shown.deliveryCheck);
  assert.equal(sellerCheckScope(afterSellerCloses), "marketUnresolved");
});

test("delivery requires exact case/display/outcome and open/close epoch, including duplicate events", () => {
  const state = review(draft());
  const start = delivery(state, "openDeliveryCheck");
  for (const invalid of [{ ...start, caseRevision: start.caseRevision - 1 }, { ...start, displayRevision: undefined },
    { ...start, displayRevision: start.displayRevision - 1 }, { ...start, outcomeRevision: start.outcomeRevision - 1 },
    { ...start, epoch: start.epoch - 1 }])
    assert.equal(advanceJourney(state, invalid), state);
  assert.equal(close(state), state);
  const first = advanceJourney(state, start), stop = delivery(first, "closeDeliveryCheck"), closed = close(first);
  assert.equal(advanceJourney(first, start), first);
  assert.equal(advanceJourney(closed, start), closed);
  const second = open(closed);
  assert.equal(advanceJourney(second, stop), second);
  assert.equal(close(second).deliveryCheck.open, false);
});

test("retained actions cannot pass Edit/restore, Hide/reveal, begin practice, or Clear", () => {
  const reviewed = review(draft());
  const origOpen = delivery(reviewed, "openDeliveryCheck");
  const first = open(reviewed), origClose = delivery(first, "closeDeliveryCheck");
  let editing = run(first, "editOffer");
  assert.equal(advanceJourney(editing, origOpen), editing);
  assert.equal(advanceJourney(editing, origClose), editing);
  editing = write(editing, "deliver", "Vijayawada");
  const revised = review(editing);
  assert.equal(revised.plan.packet.places.deliver.label, "Vijayawada");
  assert.equal(revised.plan.packet.places.sell.label, "Kurnool");
  assert.equal(revised.deliveryCheck.open, false);
  const undone = review(write(run(revised, "editOffer"), "deliver", "Markapuram district"));
  assert.equal(advanceJourney(undone, origOpen), undone);
  const afterUndo = open(undone);
  assert.equal(advanceJourney(afterUndo, origClose), afterUndo);
  const hidden = run(first, "hideAmounts");
  assert.equal(deliveryCheckScope(hidden), null);
  assert.equal(hidden.deliveryCheck.open, false);
  assert.equal(advanceJourney(hidden, origClose), hidden);
  const revealed = run(hidden, "reviewAndShowAmounts");
  assert.equal(advanceJourney(revealed, origOpen), revealed);
  assert.equal(advanceJourney(open(revealed), origClose).deliveryCheck.open, true);
  const practice = run(first, "beginPractice");
  assert.equal(practice.stage, "practice");
  assert.equal(deliveryCheckScope(practice), null);
  assert.equal(advanceJourney(practice, origOpen), practice);
  const cleared = run(first, "clear");
  assert.equal(deliveryCheckScope(cleared), null);
  assert.equal(advanceJourney(cleared, origOpen), cleared);
});
