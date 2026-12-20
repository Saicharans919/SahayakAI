/* One fictional order and its physical cash count, using built-in samples
 * only. The count is an observation in the scenario, never a receipt,
 * proof, ledger entry, authorisation or input to another business action.
 * Outside this model: advances, expenses, refunds, change and other orders.
 */
(function install(root, make) {
  const api = make();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessFirstOrderClose = api;
})(globalThis, function makeFirstOrderClose() {
  "use strict";

  const freeze = Object.freeze;
  const max = Number.MAX_SAFE_INTEGER; // Same exact JSON paise limit as blueprint_cash.
  const money = (value) => Number.isSafeInteger(value) && value >= 0;
  const split = (cashPaise, digitalPaise, unpaidPaise) => freeze({ cashPaise, digitalPaise, unpaidPaise });
  const sample = (fulfillment, payment, quantity, orderTotalPaise, openingCashPaise, countedCashPaise, tender = null) =>
    freeze({ fulfillment, payment, sampleTerms: freeze({ quantity, orderTotalPaise }), openingCashPaise, countedCashPaise, tender });
  const cash = (count, order = 4500, opening = 1250) =>
    sample("fulfilled", "cash_received", 1, order, opening, count, split(order, 0, 0));
  const nonCash = (payment, opening, count) =>
    sample("fulfilled", payment, 1, 4500, opening, count,
      payment === "digital_received" ? split(0, 4500, 0) : split(0, 0, 4500));
  const partial = (count, tender = split(4000, 3000, 3000)) =>
    sample("fulfilled", "split", 10, 10000, 0, count, tender);

  const catalog = freeze({
    pending_unpaid: sample("pending", "unpaid", 10, 10000, 1250, 1250),
    cancelled_unpaid: sample("cancelled", "unpaid", 10, 10000, 1250, 1250),
    split_count_unknown: partial(null),
    split_count_zero: partial(0),
    split_count_short: partial(3500),
    split_count_matches: partial(4000),
    split_terms_mismatch: partial(4000, split(4000, 3000, 2900)),
    cash_matches: cash(5750),
    cash_short: cash(5500),
    cash_over: cash(5800),
    digital_only: nonCash("digital_received", 1250, 1250),
    fulfilled_unpaid: nonCash("unpaid", 1250, 1250),
    payment_unknown: sample("fulfilled", "unknown", 1, 4500, 1250, 5750),
    count_not_taken: cash(null),
    empty_count: cash(0),
    known_zero: nonCash("digital_received", 0, 0),
    opening_cash_unknown: nonCash("unpaid", null, 0),
    cash_at_limit: cash(max, 1, max - 1),
    cash_sum_out_of_range: cash(max, 1, max),
  });
  const fixtureIds = freeze(Object.keys(catalog));
  const allowed = ["fictional", "selected", "fixtureId"];

  function ownSelection(raw) {
    if (raw === null || typeof raw !== "object") return null;
    try {
      if (Array.isArray(raw)) return null;
      const data = Object.create(null);
      for (const key of Reflect.ownKeys(raw)) {
        if (!allowed.includes(key)) return null;
        const prop = Object.getOwnPropertyDescriptor(raw, key);
        if (!prop || !Object.hasOwn(prop, "value")) return null;
        data[key] = prop.value;
      }
      return data;
    } catch {
      return null;
    }
  }

  const answer = (status, reason, nextCheck = null, props = {}) => freeze({
    fictional: true, evidenceState: "not_verified", fixtureId: null, status, reason, nextCheck,
    fulfillment: null, payment: null, sampleTerms: null, tender: null,
    openingCashPaise: null, expectedCashPaise: null, countedCashPaise: null, differencePaise: null,
    ...props,
  });

  function reconcile(input) {
    const selection = ownSelection(input);
    if (selection === null) return answer("unavailable", "unsupported_input");
    if (selection.fictional !== true || selection.selected !== true) {
      return answer("unavailable", "explicit_fictional_selection_required");
    }
    const fixtureId = selection.fixtureId;
    if (!fixtureIds.includes(fixtureId)) return answer("unavailable", "fixture_not_available");
    const { fulfillment, payment, sampleTerms, openingCashPaise, countedCashPaise, tender } = catalog[fixtureId];
    const props = { fixtureId, fulfillment, payment, sampleTerms, openingCashPaise, countedCashPaise };
    if (fulfillment !== "fulfilled") {
      return answer("unknown", fulfillment === "pending" ? "order_still_pending" : "order_cancelled",
        "leave_unrecorded", { ...props, expectedCashPaise: openingCashPaise });
    }
    if (tender === null) return answer("unknown", "payment_not_confirmed", "check_payment_mode", props);
    const { cashPaise, digitalPaise, unpaidPaise } = tender;
    // Use remaining-balance comparisons, not overflowing sums or quantity x
    // the whole-order amount. A cash count cannot fill in a missing tender.
    const total = sampleTerms.orderTotalPaise;
    if (![total, cashPaise, digitalPaise, unpaidPaise].every(money) || cashPaise > total
        || digitalPaise > total - cashPaise || unpaidPaise !== total - cashPaise - digitalPaise) {
      return answer("unknown", "tender_does_not_match_order", "review_fictional_tender", props);
    }
    const withTender = { ...props, tender };
    if (!money(openingCashPaise)) {
      return answer("unknown", "opening_cash_unknown", "check_opening_cash", withTender);
    }
    if (openingCashPaise > max - cashPaise) {
      return answer("unknown", "cash_out_of_range", "leave_difference_unknown", withTender);
    }
    const expectedCashPaise = openingCashPaise + cashPaise;
    const expected = { ...withTender, expectedCashPaise };
    if (!money(countedCashPaise)) {
      return answer("unknown", "cash_not_counted", "count_physical_cash", expected);
    }
    const differencePaise = countedCashPaise - expectedCashPaise;
    const amounts = { ...expected, differencePaise };
    if (differencePaise === 0) return answer("match", "physical_cash_matches", null, amounts);
    return answer("discrepancy", differencePaise < 0 ? "physical_cash_short" : "physical_cash_over",
      "recount_physical_cash", amounts);
  }

  return freeze({ fixtureIds, review: reconcile });
});
