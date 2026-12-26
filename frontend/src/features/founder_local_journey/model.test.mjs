import test from "node:test";
import assert from "node:assert/strict";
import { advanceJourney, canPractise, emptyJourney, hypotheses, receiptAllowsChoice } from "./model.ts";
import { buildFounderCase, checkCaseDay } from "./case-packet.ts";
const run = (state, action) => advanceJourney(state, { caseRevision: state.revision, displayRevision: state.displayRevision, outcomeRevision: state.outcomeRevision, ...action });
const act = (type, extra) => ({ type, ...extra });
const step = (state, ...actions) => actions.reduce(run, state);
const opened = (mode = "critique") => step(emptyJourney(), act("adult"), act("mode", { mode }));
const text = (field, value) => act("text", { field, value });
const num = (field, text, locale = "en") => act("number", { field, value: { text, locale } });
const cash = value => act("cash", { value });
const terms = value => act("terms", { value });
const reviewed = state => run(state, act("checkOffer"));
const named = (mode = "critique", offer = "Check a desk hinge") => step(opened(mode), text("offer", offer),
  text("work", "Town A workshop"), text("sell", "Town B market"), text("unit", "hinge"));
const filled = ({ mode = "critique", q = "2", time = "60", each = "20", unit = "95.25", fixed = "25", balance = "216", costTerms = "complete", offer } = {}) =>
  step(named(mode, offer), num("quantity", q), num("availableMinutes", time), num("minutesPerUnit", each),
    cash("estimate"), num("unitCost", unit), num("fixedCost", fixed), num("businessCash", balance), terms(costTerms));
const working = state => run(reviewed(state), act("beginPractice"));
const finish = (state, payment) => step(working(state), act("handover", { value: "handedOver" }), act("payment", { value: payment }), act("reviewResult"));

test("explicit adult practice gates every entry and private state", () => {
  const raw = emptyJourney();
  assert.equal(run(raw, act("mode", { mode: "operate" })), raw);
  assert.equal(run(raw, text("offer", "sample data")), raw);
  const isolated = run(raw, act("notAdult"));
  assert.equal(isolated.audience, "offlineOnly");
  assert.equal(run(isolated, act("mode", { mode: "discover" })), isolated);
});
test("exact quantity × per-unit paise + fixed charges and exact business-cash gap, matched to review", () => {
  const result = finish(filled(), "digital");
  const { receipt } = result;
  assert.equal(receipt.kind, "practiceOnly");
  assert.equal(receipt.suggested, "try");
  assert.equal(receipt.planned.packet.requested.count, 2);
  assert.equal(receipt.planned.capacity, 3);
  assert.equal(receipt.planned.binding, "neither");
  assert.equal(receipt.planned.cash.paise, 21550);
  assert.equal(receipt.planned.cash.businessCash, 21600);
  assert.equal(receipt.planned.cash.shortfall, 0);
  assert.equal(receipt.planned.cash.scopeRev, receipt.caseRevision);
  assert.equal(receipt.payment, "digital");
  assert.doesNotMatch(JSON.stringify(receipt), /orderId|url|loan|eligible|actualBalance/iu);
});
test("independent time and cash counterfactuals yield time, cash, both, neither and unknown", () => {
  for (const [available, balance, binding, reduced] of [
    ["60","216","neither",null], ["39","216","time",1], ["60","215.49","cash",1],
    ["39","215.49","both",1], ["","216","unknown",null], ["60","","unknown",null],
    ["39","","time",1], ["","215.49","cash",1], ["0","0","both",null],
  ]) {
    const state = reviewed(filled({ time: available, balance }));
    assert.equal(state.plan.binding, binding, available + "/" + balance);
    assert.equal(state.plan.reducedQuantity, reduced, available + "/" + balance);
    assert.equal(canPractise(state.plan), binding === "neither");
  }
});
test("partial/missing cost terms and missing areas withhold projected amounts or a false gap", () => {
  const partial = reviewed(filled({ costTerms: "partial" }));
  assert.equal(partial.plan.cash.reason, "incompleteTerms");
  assert.equal("paise" in partial.plan.cash, false);
  assert.equal("shortfall" in partial.plan.cash, false);
  assert.equal(reviewed(filled({ fixed: "" })).plan.cash.state, "unknown");
  assert.equal(reviewed(filled({ unit: "" })).plan.cash.state, "unknown");
  assert.equal(reviewed(filled({ q: "" })).plan.cash.state, "unknown");
  const noAreas = reviewed(step(named(), text("sell", ""), num("quantity", "2"), cash("estimate"), num("unitCost", "1"), terms("noOther")));
  assert.equal(noAreas.plan.cash.reason, "scopeNotKnown");
  const noAvailable = reviewed(filled({ balance: "" }));
  assert.equal(noAvailable.plan.cash.paise, 21550);
  assert.equal(noAvailable.plan.cash.businessCash, null);
  assert.equal(noAvailable.plan.cash.shortfall, null);
});
test("zero cash, explicit no other charge and zero productive time are known, distinct from no-spend and unknown", () => {
  const zero = reviewed(filled({ unit: "0", balance: "0", costTerms: "noOther" }));
  assert.equal(zero.plan.cash.paise, 0);
  assert.equal(zero.plan.cash.shortfall, 0);
  assert.equal(zero.plan.binding, "neither");
  const current = reviewed(filled({ time: "0", fixed: "0", balance: "0", unit: "0.01" }));
  assert.equal(current.plan.capacity, 0);
  assert.equal(current.plan.binding, "both");
  assert.equal(current.plan.cash.shortfall, 2);
  const noSpend = reviewed(step(named(), cash("noSpend")));
  assert.equal(noSpend.plan.cash.state, "noSpend");
  assert.equal("paise" in noSpend.plan.cash, false);
  assert.equal(noSpend.plan.capacity, null);
  assert.equal(canPractise(noSpend.plan), true);
});
test("operator bypasses discovery and knowingly reduces then reaffirms exact costs before practice", () => {
  const blocked = reviewed(filled({ mode: "operate", q: "8", time: "79", unit: "16.17", fixed: "3.99", balance: "54" }));
  assert.equal(blocked.plan.binding, "both");
  assert.equal(blocked.plan.capacity, 3);
  assert.equal(blocked.plan.cash.shortfall, 7935);
  assert.equal(blocked.plan.reducedQuantity, 3);
  assert.equal(run(blocked, act("beginPractice")), blocked);
  const reduced = run(blocked, act("reduce"));
  assert.equal(reduced.stage, "offer");
  assert.equal(reduced.numbers.quantity.text, "3");
  assert.equal(reduced.fields.offer, blocked.fields.offer);
  assert.deepEqual(reduced.places.work, blocked.places.work);
  assert.equal(reduced.plan, null);
  assert.equal(reduced.receipt, null);
  assert.equal(reduced.costTerms, "partial");
  assert.equal(canPractise(reviewed(reduced).plan), false);
  const ready = step(reduced, terms("complete"));
  const result = finish(ready, "cash");
  assert.equal(result.receipt.suggested, "keepRunning");
  assert.equal(result.receipt.planned.packet.requested.count, 3);
  assert.equal(result.receipt.planned.cash.paise, 5250);
  assert.equal(result.receipt.planned.cash.shortfall, 0);
});
test("unable to make even one with the same costs: decline records no simulated handover or payment", () => {
  const blocked = reviewed(filled({ mode: "operate", unit: "0", fixed: "2", balance: "1.99" }));
  assert.equal(blocked.plan.reducedQuantity, null);
  const decision = run(blocked, act("declineReview"));
  assert.equal(decision.receipt.suggested, "decline");
  assert.equal(decision.receipt.chosen, "decline");
  assert.equal(decision.receipt.reason, "cashLimited");
  assert.equal(decision.receipt.handover, null);
  assert.equal(decision.receipt.payment, null);
  assert.equal(run(decision, act("choice", { value: "try" })), decision);
  assert.equal(run(decision, act("payment", { value: "cash" })), decision);
});
test("whole native digits accepted in their locale, no mixed numerals, fractions, minute zero-divisor, or overflows", () => {
  const native = step(filled(), num("quantity", "३", "hi"), num("availableMinutes", "౬౦", "te"),
    num("minutesPerUnit", "२०", "hi"), num("unitCost", "०.११", "hi"), num("fixedCost", "౦.౧౦", "te"), terms("complete"));
  assert.equal(reviewed(native).plan.cash.paise, 43);
  for (const [field,value,error] of [
    ["quantity","0","count"], ["quantity","501","count"], ["quantity","1.2","count"],
    ["availableMinutes","10081","minutes"], ["minutesPerUnit","0","minutes"], ["minutesPerUnit","-5","minutes"],
    ["unitCost","2.999","amount"], ["unitCost","1000000","amount"], ["fixedCost","१२.3","amount"],
  ]) {
    const invalid = reviewed(step(filled(), num(field, value, "hi")));
    assert.equal(invalid.stage, "offer", field + "=" + value);
    assert.equal(invalid.issue, error, field + "=" + value);
  }
  const max = reviewed(filled({ q: "500", time: "10080", each: "1", unit: "999999.99", fixed: "999999.99", balance: "0" }));
  assert.equal(max.plan.capacity, 10080);
  assert.equal(max.plan.cash.paise, 50099999499);
});
test("unknown can choose a new no-spend review but not enter practice or become zero", () => {
  const unknown = reviewed(named("discover"));
  assert.equal(unknown.plan.binding, "unknown");
  assert.equal(run(unknown, act("beginPractice")), unknown);
  const changed = run(unknown, act("switchToNoSpend"));
  assert.equal(changed.plan, null);
  const result = finish(changed, "unpaid");
  assert.equal(result.receipt.reason, "collectionOpen");
  assert.equal(result.receipt.planned.cash.state, "noSpend");
  assert.equal(result.receipt.planned.packet.requested.state, "unknown");
  assert.equal(result.receipt.planned.capacity, null);
});
test("discovery examines stated time if provided and never chooses or fills an offer", () => {
  const novice = step(opened("discover"), text("skill", "zip bag repair chestanu"));
  assert.deepEqual(hypotheses(novice), ["showResult", "showMethod"]);
  const available = step(novice, num("availableMinutes", "60"), num("minutesPerUnit", "45"));
  assert.deepEqual(hypotheses(available), ["smallTask", "showMethod"]);
  const rejected = run(available, act("hypothesis", { value: "none" }));
  assert.equal(rejected.chosenHypothesis, "none");
  assert.equal(rejected.fields.offer, "");
  assert.equal(rejected.fields.skill, novice.fields.skill);
});
test("review scopes invalidate on edit/undo while preserving independent inputs", () => {
  const before = finish(filled(), "cash");
  const edit = step(before, act("editOffer"), text("sell", "Town C"), text("sell", "Town B market"));
  assert.equal(edit.fields.offer, before.fields.offer);
  assert.deepEqual(edit.places.work, before.places.work);
  assert.equal(edit.numbers.quantity.text, "2");
  assert.equal(edit.numbers.availableMinutes.text, "60");
  assert.equal(edit.plan, null);
  assert.equal(edit.receipt, null);
  assert.equal(edit.numbers.unitCost.text, "95.25");
  assert.equal(edit.numbers.businessCash.text, "216");
  assert.equal(edit.costTerms, "partial");
  assert.ok(edit.revision > before.revision);
  assert.equal(reviewed(edit).plan.cash.state, "unknown");
  const quantityEdit = step(before, act("editOffer"), num("quantity", "3"), num("quantity", "2"));
  assert.equal(reviewed(quantityEdit).plan.cash.state, "unknown");
  assert.equal(quantityEdit.numbers.unitCost.text, "95.25");
});
test("unpaid/partial cannot be misrepresented and a changed handover cannot reuse a prior answer", () => {
  for (const payment of ["unpaid", "partial", "unknown"]) assert.equal(finish(filled(), payment).receipt.reason, "collectionOpen");
  const changed = step(working(filled()), act("handover", { value: "handedOver" }), act("payment", { value: "digital" }),
    act("handover", { value: "notHandedOver" }), act("payment", { value: "cash" }), act("reviewResult"));
  assert.equal(changed.receipt.payment, null);
  assert.equal(changed.receipt.reason, "handoverMissed");
});
test("private rejected text and numeric pasted values are never retained, displayed or sent", () => {
  const edit = step(finish(filled(), "cash"), act("editOffer"), text("offer", "Customer name: Fictional Sensitive Marker"));
  assert.equal(edit.fields.offer, "");
  assert.equal(edit.issue, "wording");
  assert.equal(edit.receipt, null);
  assert.doesNotMatch(JSON.stringify(edit), /Fictional Sensitive Marker/);
  assert.equal(run(edit, act("providerResponse", { reply: "Fictional Sensitive Marker" })), edit);
  const bad = step(filled(), num("unitCost", "private@example.invalid"), act("checkOffer"));
  assert.equal(bad.numbers.unitCost, null);
  assert.equal(bad.stage, "offer");
  assert.equal(run(bad, act("clear")).audience, "unconfirmed");
});

test("packet input is explicitly confirmed, allowlisted and versioned without resolving any place or sending private terms", () => {
  const places = { work: { state: "founderStated", label: "Town 1" }, sell: { state: "founderStated", label: "Town 2" },
    source: { state: "founderStated", label: "Town 3" }, deliver: { state: "notApplicable", label: "DO NOT COPY" } };
  const input = { caseRevision: 9, intent: "operate", offer: "बस्ता patch chestanu", unit: "bag", quantity: 2,
    places, asOf: "2028-02-29", cashChoice: "estimate", costTerms: "complete", skill: "DO NOT COPY", businessCash: "DO NOT COPY",
    evidence: ["DO NOT COPY"], token: "DO NOT COPY" };
  const built = buildFounderCase(input);
  assert.equal(built.ok, true);
  assert.deepEqual(built.packet, { version: "founder-local-case-v1", caseRevision: 9, purpose: "privatePracticeOnly",
    confirmation: "founderReviewedHere", intent: "operate", offer: "बस्ता patch chestanu",
    places: { ...places, deliver: { state: "notApplicable" } },
    requested: { state: "founderStated", count: 2, unit: "bag" },
    asOf: { state: "founderStated", localDay: "2028-02-29" },
    terms: { state: "founderAssumption", costTerms: "complete" }, evidence: "noneAdmitted" });
  assert.doesNotMatch(JSON.stringify(built), /DO NOT COPY/);
  assert.equal(buildFounderCase({ ...input, caseRevision: NaN }).ok, false);
  assert.equal(buildFounderCase({ ...input, intent: "unknown" }).ok, false);
  assert.equal(buildFounderCase({ ...input, quantity: -2 }).ok, false);
  assert.equal(buildFounderCase({ ...input, asOf: "2026-02-29" }).reason, "badDate");
  const privatePlace = { ...places, source: { state: "founderStated", label: "Address: Synthetic Private Marker" } };
  assert.deepEqual(buildFounderCase({ ...input, places: privatePlace }), { ok: false, reason: "badWording" });
  const unknown = buildFounderCase({ ...input, quantity: null, asOf: "", places: { ...places, source: { state: "unknown" } } }).packet;
  assert.deepEqual(unknown.requested, { state: "unknown", unit: "bag" });
  assert.deepEqual(unknown.places.source, { state: "unknown" });
  assert.deepEqual(unknown.places.deliver, { state: "notApplicable" });
  assert.deepEqual(unknown.asOf, { state: "unknown" });
});

test("date only scopes a founder scenario, not validity or a clock", () => {
  assert.deepEqual(checkCaseDay(""), { state: "unknown" });
  for (const day of ["1900-02-29", "2027-04-31", "0000-01-01", "2027-13-01", "2027-07-00", "2027-7-31", "2027-07-31T00:00:00+05:30", "2027-07-31\n"])
    assert.equal(checkCaseDay(day), "invalid", day);
  assert.deepEqual(checkCaseDay("2000-02-29"), { state: "founderStated", localDay: "2000-02-29" });
  const withInvalidDay = reviewed(step(filled(), act("asOf", { value: "2026-02-29" })));
  assert.equal(withInvalidDay.stage, "offer");
  assert.equal(withInvalidDay.issue, "asOf");
  const cleared = reviewed(step(withInvalidDay, act("asOf", { value: "" })));
  assert.equal(cleared.plan.packet.asOf.state, "unknown");
});

test("source/delivery edit→undo invalidates the packet and receipt, including delayed or unstamped commands", () => {
  const original = finish(filled({ mode: "operate" }), "cash");
  const old = original.receipt.caseRevision;
  assert.equal(original.receipt.planned.packet.caseRevision, old);
  const edited = step(original, act("editOffer"), text("source", "New source town"), text("source", ""),
    act("placeState", { role: "deliver", value: "notApplicable" }));
  assert.equal(edited.receipt, null);
  assert.equal(edited.plan, null);
  assert.equal(edited.fields.offer, original.fields.offer);
  assert.deepEqual(edited.places.work, original.places.work);
  assert.deepEqual(edited.places.sell, original.places.sell);
  assert.equal(edited.numbers.quantity.text, "2");
  assert.equal(edited.numbers.availableMinutes.text, "60");
  assert.equal(edited.numbers.businessCash.text, "216");
  assert.equal(advanceJourney(edited, act("checkOffer", { caseRevision: old })), edited);
  const resultingReview = reviewed(edited);
  assert.equal(resultingReview.plan.packet.places.source.state, "unknown");
  assert.equal(resultingReview.plan.packet.places.deliver.state, "notApplicable");
  assert.equal(resultingReview.plan.cash.state, "unknown");
  assert.equal(resultingReview.plan.capacity, 3);
  assert.equal(resultingReview.plan.packet.requested.count, 2);
  assert.equal(advanceJourney(resultingReview, act("beginPractice", { caseRevision: old })), resultingReview);
  const noSpend = step(resultingReview, act("switchToNoSpend"), act("checkOffer"));
  assert.equal(noSpend.plan.packet.terms.state, "noSpendRehearsal");
  assert.equal(advanceJourney(noSpend, act("beginPractice")), noSpend);
  assert.equal(advanceJourney(noSpend, act("beginPractice", { caseRevision: old })), noSpend);
  const rehearse = run(noSpend, act("beginPractice"));
  assert.equal(advanceJourney(rehearse, act("handover", { caseRevision: old, value: "handedOver" })), rehearse);
  assert.equal(advanceJourney(rehearse, act("modelProposal", { caseRevision: old, conclusion: "approved" })), rehearse);
  assert.equal(rehearse.handover, null);
});

test("an explicit operating practice cancellation is distinct from a missed or unknown handover and an unpaid delivery", () => {
  const ready = working(filled({ mode: "operate" }));
  assert.equal(ready.stage, "practice");
  assert.equal(advanceJourney(ready, act("handover", { caseRevision: ready.revision, value: "buyerCancelled" })), ready);
  const reported = run(ready, act("handover", { value: "buyerCancelled" }));
  for (const value of ["cash", "digital", "partial", "unpaid", "unknown"])
    assert.equal(run(reported, act("payment", { value })), reported);
  const decision = run(reported, act("reviewResult"));
  assert.equal(decision.receipt.kind, "practiceOnly");
  assert.equal(decision.receipt.handover, "buyerCancelled");
  assert.equal(decision.receipt.payment, null);
  assert.equal(decision.receipt.reason, "buyerCancelled");
  assert.equal(decision.receipt.suggested, "pause");
  assert.equal(decision.receipt.next, "afterBuyerCancelled");
  assert.equal(decision.receipt.planned, ready.plan);
  assert.equal(decision.numbers, ready.numbers);
  assert.equal(decision.receiptTiming, null);
  assert.equal(decision.alternative, null);
  for (const value of ["try", "keepRunning", "decline", "notYet"])
    assert.equal(run(decision, act("choice", { value })), decision);
  for (const value of ["pause", "revise"])
    assert.equal(run(decision, act("choice", { value })).receipt.chosen, value);
  for (const [value, reason] of [["notHandedOver", "handoverMissed"], ["unknown", "handoverUnknown"]])
    assert.equal(step(ready, act("handover", { value }), act("reviewResult")).receipt.reason, reason);
  assert.equal(step(ready, act("handover", { value: "handedOver" }), act("payment", { value: "unpaid" }), act("reviewResult")).receipt.reason, "collectionOpen");
});

test("free text cannot report a cancellation and other entry paths do not gain the operator outcome", () => {
  const draft = filled({ mode: "operate", offer: "The buyer cancelled before handover" });
  const ready = working(draft);
  assert.equal(ready.handover, null);
  assert.equal(run(ready, act("reviewResult")).issue, "chooseHandover");
  for (const mode of ["critique", "discover"]) {
    const other = working(filled({ mode }));
    assert.equal(other.stage, "practice");
    assert.equal(run(other, act("handover", { value: "buyerCancelled" })), other);
  }
});

test("retired outcome actions cannot apply to a later draft after cancellation then reselection", () => {
  const ready = working(filled({ mode: "operate" }));
  const reported = run(ready, act("handover", { value: "handedOver" }));
  const carried = type => ({ type, caseRevision: reported.revision,
    outcomeRevision: reported.outcomeRevision, displayRevision: reported.displayRevision });
  const staleCash = { ...carried("payment"), value: "cash" };
  const staleReview = carried("reviewResult");
  const staleMissed = { ...carried("handover"), value: "notHandedOver" };
  const cancelled = run(reported, act("handover", { value: "buyerCancelled" }));
  const reselected = run(cancelled, act("handover", { value: "handedOver" }));
  assert.equal(reselected.payment, null);
  for (const state of [cancelled, reselected]) {
    for (const command of [staleCash, staleReview, staleMissed]) assert.equal(advanceJourney(state, command), state);
  }
  const currentUnpaid = run(reselected, act("payment", { value: "unpaid" }));
  assert.equal(run(currentUnpaid, act("reviewResult")).receipt.reason, "collectionOpen");
});

test("an Edit stamped before cancellation cannot discard the new outcome, but a current Edit can", () => {
  const ready = working(filled({ mode: "operate" }));
  const handedOver = run(ready, act("handover", { value: "handedOver" }));
  const oldEdit = { type: "editOffer", caseRevision: handedOver.revision,
    displayRevision: handedOver.displayRevision, outcomeRevision: handedOver.outcomeRevision };
  const cancelled = run(handedOver, act("handover", { value: "buyerCancelled" }));
  assert.equal(advanceJourney(cancelled, oldEdit), cancelled);
  const receipt = run(cancelled, act("reviewResult"));
  assert.equal(receipt.receipt.reason, "buyerCancelled");
  assert.equal(advanceJourney(receipt, oldEdit), receipt);
  const edited = run(receipt, act("editOffer"));
  assert.equal(edited.stage, "offer");
  assert.equal(edited.receipt, null);
  assert.equal(edited.handover, null);
  assert.equal(edited.fields.offer, receipt.fields.offer);
});


test("the current receipt choice predicate and reducer reserve keepRunning for operators", () => {
  const standard = ["try", "revise", "decline", "notYet", "pause"];
  for (const mode of ["discover", "critique", "operate"]) {
    const ready = working(filled({ mode }));
    for (const [handover, payment, reason, suggestion] of [
      ["notHandedOver", null, "handoverMissed", "revise"],
      ["unknown", null, "handoverUnknown", "notYet"],
      ["handedOver", "unpaid", "collectionOpen", "notYet"],
      ["handedOver", "cash", "paidOnlyInPractice", mode === "operate" ? "keepRunning" : "try"],
    ]) {
      const initial = run(ready, act("handover", { value: handover }));
      const state = run(payment ? run(initial, act("payment", { value: payment })) : initial, act("reviewResult"));
      const label = mode + " / " + reason;
      assert.equal(state.receipt.mode, mode, label);
      assert.equal(state.receipt.reason, reason, label);
      assert.equal(state.receipt.suggested, suggestion, label);
      assert.equal(receiptAllowsChoice(state.receipt, "keepRunning"), mode === "operate", label);
      const chosen = run(state, act("choice", { value: "keepRunning" }));
      if (mode === "operate") assert.equal(chosen.receipt.chosen, "keepRunning", label);
      else assert.equal(chosen, state, label); // Reject even the exact current case/outcome/display stamp.
      for (const value of standard) {
        assert.equal(receiptAllowsChoice(state.receipt, value), true, label + " / " + value);
        assert.equal(run(state, act("choice", { value })).receipt.chosen, value, label);
      }
    }
  }
});
