import test from "node:test";
import assert from "node:assert/strict";
import { reviewTwoPaymentDays } from "./two-payment-days.ts";

const en = text => ({ text, locale: "en" });
const first = Object.freeze({ day: "2028-07-20", paise: 90_000 });
const laterDay = "2028-07-24";
const draft = Object.freeze({ opening: en("1100"), later: en("450"), laterDay, confirmed: true });
const review = (patch = {}, firstPatch = {}) => reviewTwoPaymentDays({ ...first, ...firstPatch }, { ...draft, ...patch });

test("first day is covered; later cost has a cumulative gap despite a tempting earlier promised receipt", () => {
  const result = review({ duePaise: 70_000, dueDay: "2028-07-22", futurePayment: { state: "promised", paise: 70_000 } });
  assert.deepEqual(result, { state: "reviewed", firstShortfall: { day: laterDay, paise: 25_000 }, peakShortfallPaise: 25_000 });
});

test("first gap and peak differ with zero opening cash, and no gap only when both dates are covered", () => {
  assert.deepEqual(review({ opening: en("0") }), {
    state: "reviewed", firstShortfall: { day: first.day, paise: 90_000 }, peakShortfallPaise: 135_000,
  });
  assert.deepEqual(review({ opening: en("1350") }), { state: "reviewed", firstShortfall: null, peakShortfallPaise: 0 });
});

test("missing facts and unconfirmed scope never yield numeric output", () => {
  for (const [patch, next] of [[{ opening: en("") }, "opening"], [{ later: en("") }, "later"],
    [{ laterDay: "" }, "laterDay"], [{ confirmed: false }, "confirm"], [{ confirmed: "yes" }, "confirm"]]) {
    assert.deepEqual(review(patch), { state: "needsCheck", next });
  }
});

test("requires a true later date, valid dates, safe inputs and a positive distinct later cost", () => {
  for (const [patch, firstPatch, field] of [
    [{ laterDay: first.day }, {}, "order"], [{ laterDay: "2028-07-19" }, {}, "order"],
    [{ laterDay: "2028-02-30" }, {}, "laterDay"], [{ laterDay: "2028-07-24T20:00" }, {}, "laterDay"],
    [{}, { day: "2028-02-30" }, "first"], [{}, { paise: Infinity }, "first"], [{}, { paise: -1 }, "first"],
    [{}, { paise: 0 }, "first"], [{ later: en("0") }, {}, "later"], [{ later: en("-20") }, {}, "later"],
    [{ later: en("20.001") }, {}, "later"], [{ opening: en("₹1100") }, {}, "opening"],
  ]) assert.deepEqual(review(patch, firstPatch), { state: "invalid", field });
});

test("uses exact native-script paise values; no mixed scripts or non-exact rounding", () => {
  for (const [locale, opening, later] of [["te", "౯౦౦.౦౧", "౦.౦౨"], ["hi", "९००.०१", "०.०२"]]) {
    assert.deepEqual(review({ opening: { text: opening, locale }, later: { text: later, locale } }), {
      state: "reviewed", firstShortfall: { day: laterDay, paise: 1 }, peakShortfallPaise: 1,
    });
  }
  assert.deepEqual(review({ opening: { text: "౯00", locale: "te" } }), { state: "invalid", field: "opening" });
});
