import test from "node:test";
import assert from "node:assert/strict";
import { reviewReportedBuyerPrice } from "./buyer-basis.ts";

const day = "2031-05-04";
const scope = { day, unit: "bag", quantity: 3, channel: "direct", sellingAreaKnown: true };
const cost = { unit: scope.unit, channel: scope.channel, metrics: { day, quantity: 3, totalPaise: 16000, capPaise: 15000,
  cashPaise: 30000, origin: "founderEstimate" } };
const heard = (text, locale = "en") => ({ price: { text, locale }, priceRejected: false, observedOn: day, sameScope: true });
const review = (text, locale = "en", current = scope, costs = cost) => reviewReportedBuyerPrice(heard(text,locale),current,costs);

test("one exact same-lot upper bound for the reported amount, not an observed sale or spending decision", () => {
  assert.deepEqual(review("50"), { state: "reviewed", outcome: "shortEvenAllPaid", unitPricePaise: 5000,
    reviewedCostPaise: 16000, allPaidUpperPaise: 15000, shortfallPaise: 1000 });
  assert.deepEqual(review("55"), { state: "reviewed", outcome: "couldCover", unitPricePaise: 5500,
    reviewedCostPaise: 16000, allPaidUpperPaise: 16500, shortfallPaise: 0 });
  const cap = review("55", "en", scope, { ...cost, metrics: { ...cost.metrics, capPaise: 0, cashPaise: 0 } });
  assert.equal(cap.outcome, "couldCover"); // This amount review cannot lift either hold.
  for (const key of ["paidUnits","cashPaise","demand","authority","payment","buyer","canStart","priceToUse"])
    assert.equal(Object.hasOwn(cap, key), false, key);
});

test("native digits and paise boundaries are exact; blank, mixed or impossible input is not zero", () => {
  for (const [locale, low, high] of [["te","౫౩.౩౩","౫౩.౩౪"],["hi","५३.३३","५३.३४"]]) {
    assert.equal(review(low,locale).shortfallPaise,1);
    assert.equal(review(high,locale).allPaidUpperPaise,16002);
    assert.equal(review(high,locale).outcome,"couldCover");
  }
  for (const value of ["", "50.001", "₹50", "-5", "5०.1", "ask me"])
    assert.deepEqual(review(value,"hi"),{state:"check",reason:"amount"});
  assert.equal(review("0").shortfallPaise,16000);
  assert.deepEqual(review("55","kn"),{state:"check",reason:"amount"});
});

test("wrong observation day or scope, unknown or noncomparable cost, and a changed lot never yield a numerical result", () => {
  for (const [input, current, option, reason] of [
    [{...heard("55"),observedOn:""},scope,cost,"day"],
    [{...heard("55"),observedOn:"2031-05-05"},scope,cost,"day"],
    [{...heard("55"),observedOn:"2031-02-29"},scope,cost,"day"],
    [heard("55"),{...scope,day:null},cost,"day"],
    [{...heard("55"),sameScope:false},scope,cost,"scope"],
    [heard("55"),{...scope,sellingAreaKnown:false},cost,"scope"],
    [heard("55"),{...scope,channel:null},cost,"scope"],
    [heard("55"),scope,null,"cost"],
    [heard("55"),{...scope,unit:"carton"},cost,"cost"],
    [heard("55"),{...scope,channel:"marketplace"},cost,"cost"],
    [heard("55"),{...scope,quantity:2},cost,"cost"],
    [heard("55"),scope,{...cost,metrics:{...cost.metrics,day:"2031-05-05"}},"cost"],
    [heard("55"),scope,{...cost,metrics:{...cost.metrics,origin:"mixedLaterFees"}},"cost"],
    [heard("55"),scope,{...cost,metrics:{...cost.metrics,totalPaise:NaN}},"cost"],
  ]) assert.deepEqual(reviewReportedBuyerPrice(input,current,option),{state:"check",reason});
});
