import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DomainPackConfig } from "../../api/client";
import { getTranslations } from "../../i18n";
import { F03MoneyShell } from "./index";
import { advanceJourney, canPractise, emptyJourney, type CaseAction, type JourneyState } from "../founder_local_journey/model";

const outbound = vi.fn(() => Promise.reject(new Error("Guest preview must not use the network")));
beforeEach(() => {
  outbound.mockClear();
  vi.stubGlobal("fetch", outbound);
});
afterEach(() => {
  try { expect(outbound).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); }
});

function guest(economic_archetype: DomainPackConfig["economic_archetype"], hours: number | undefined, language: "en" | "te" | "hi" = "en", hideAmounts = false) {
  // Deliberately tempting sample values. None is a reviewed input or grounds for a projection.
  const domainPack: DomainPackConfig = {
    economic_archetype,
    business_category: economic_archetype === "service_time" ? "care_repair" : "retail_vending",
    unit_label: "sample", offer_card_type: "rate_card", requires_fssai: false,
    compliance_rule_ids: [], display_names: {}, unit_labels: { en: "sample" },
    default_offering_name: {}, input_cost_labels: {}, skill_chips: [], equipment_chips: [],
    default_economics: {
      selling_price_per_unit_inr: "90", direct_cost_per_unit_inr: "30", daily_units: 5,
      founder_hours_per_day: "4", fixed_daily_overhead_inr: "0", wastage_percent: "0",
    },
    sample_voice_utterance: "",
  };
  render(<F03MoneyShell t={getTranslations(language)} language={language} silentMode hideAmounts={hideAmounts}
    authToken={null} domainPack={domainPack} sliceFlags={{ ENABLE_TEACH_BACK: false }}
    businessLimitInr={1_000} dailyHours={hours as number} onCaptionUpdate={() => {}} />);
  expect(screen.getByTestId("f03-guest-note")).toHaveTextContent(hideAmounts
    ? getTranslations(language).home.summaryVoiceMasked : getTranslations(language).flows.f03.guestPreviewNote);
}
function noProjection() {
  for (const id of ["f03-actual-profit", "f03-cash-on-hand", "f03-hourly-pay", "f03-shock-profit", "f03-price-input",
    "f03-cost-input","f03-units-input","btn-zero-hours","btn-cancel-4-postshop","btn-cancel-4-preshop","f03-save-scenario-btn"]) {
    expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  }
  expect(screen.getByTestId("f03-flow")).not.toHaveTextContent(/(?:NaN|Infinity|₹\s*[0-9,.]+|sample)/u);
}

test.each([undefined, Number.NaN, Infinity, -1, 0, 1.5, 4])("guest legacy service hours %s never produce a profit, cash or capacity projection", hours => {
  guest("service_time", hours); noProjection();
});
test.each(["make_to_order", "buy_resell"] as const)("guest legacy %s also does not use sample unit/cost/demand values", archetype => {
  guest(archetype, 4); noProjection();
});
test.each(["te", "hi"] as const)("guest hold is localized in %s without a fake estimate", locale => {
  guest("service_time", undefined, locale); noProjection();
});
test("masked legacy guest contains no amount fields or sample budget", () => {
  guest("buy_resell", 4, "en", true); noProjection();
});

// Quantitative limits belong to the explicit FounderLocalJourney authoring/review
// path. These inputs are founder-stated scenario facts, not a booked sale,
// confirmed revenue, paid expense, bank balance, or market-default capacity.
function step(state: JourneyState, ...actions: (CaseAction | { type: "adult" })[]): JourneyState {
  return actions.reduce((current, action) => action.type === "adult"
    ? advanceJourney(current, action)
    : advanceJourney(current, { ...action, caseRevision: current.revision, displayRevision: current.displayRevision,
      outcomeRevision: current.outcomeRevision }), state);
}
function authored(availableMinutes: string, businessCash: string) {
  return step(emptyJourney(), { type: "adult" }, { type: "mode", mode: "critique" },
    { type: "text", field: "offer", value: "Repair a sample desk hinge" },
    { type: "text", field: "unit", value: "one hinge" },
    { type: "text", field: "work", value: "Fictional work locality" },
    { type: "text", field: "sell", value: "Fictional customer locality" },
    { type: "number", field: "quantity", value: { text: "5", locale: "en" } },
    { type: "number", field: "availableMinutes", value: { text: availableMinutes, locale: "en" } },
    { type: "number", field: "minutesPerUnit", value: { text: "30", locale: "en" } },
    { type: "cash", value: "estimate" },
    { type: "number", field: "unitCost", value: { text: "30", locale: "en" } },
    { type: "number", field: "fixedCost", value: { text: "0", locale: "en" } },
    { type: "number", field: "businessCash", value: { text: businessCash, locale: "en" } },
    { type: "terms", value: "complete" },
  );
}
const review = (state: JourneyState) => step(state, { type: "checkOffer" });
test("five explicitly reviewed units, 90 free minutes and 30 minutes per unit yield three-unit capacity, not sales or cash", () => {
  const state = review(authored("90", "150"));
  expect(state.plan).toMatchObject({ capacity: 3, binding: "time", reducedQuantity: 3, cash: { paise: 15000, shortfall: 0 } });
  expect(state.plan?.packet.requested).toMatchObject({ count: 5 });
  expect(state.receipt).toBeNull();
  expect(canPractise(state.plan!)).toBe(false);
  expect(step(state, { type: "beginPractice" })).toBe(state);
  const reduced = step(state, { type: "reduce" });
  expect(reduced.numbers.quantity?.text).toBe("3");
  expect(reduced.plan).toBeNull(); expect(reduced.costTerms).toBe("partial");
  expect(canPractise(review(reduced).plan!)).toBe(false);
});
test("time zero, known cash gap, and blank time are distinct; no committed expense or income is inferred", () => {
  const zero = review(authored("0", "0"));
  expect(zero.plan).toMatchObject({ capacity: 0, binding: "both", reducedQuantity: null, cash: { paise: 15000, businessCash: 0, shortfall: 15000 } });
  expect(canPractise(zero.plan!)).toBe(false);
  const unknown = review(authored("", "150"));
  expect(unknown.plan).toMatchObject({ capacity: null, binding: "unknown", cash: { paise: 15000, shortfall: 0 } });
  expect(canPractise(unknown.plan!)).toBe(false);
  expect(unknown.receipt).toBeNull();
  expect(unknown.plan).not.toHaveProperty("profit");
  expect(unknown.plan?.cash).not.toHaveProperty("revenue");
});
test.each(["-1", "Infinity", "NaN", "0.5"])("malformed or fractional available minutes %s are rejected", time => {
  const state = review(authored(time, "150"));
  // The minute input grammar discards this malformed token before review.
  expect(state.numbers.availableMinutes).toBeNull();
  expect(state.plan).toMatchObject({ capacity: null, binding: "unknown" });
  expect(canPractise(state.plan!)).toBe(false);
  expect(state.receipt).toBeNull();
});
test("exact time and cost equality permits only a rehearsal; one paisa below does not", () => {
  const fits = review(authored("150", "150"));
  expect(fits.plan).toMatchObject({ capacity: 5, binding: "neither", cash: { paise: 15000, shortfall: 0 } });
  expect(canPractise(fits.plan!)).toBe(true);
  const thin = review(authored("150", "149.99"));
  expect(thin.plan).toMatchObject({ capacity: 5, binding: "cash", cash: { paise: 15000, shortfall: 1 } });
  expect(canPractise(thin.plan!)).toBe(false);
  expect(thin.receipt).toBeNull();
  const unknownCash = review(authored("150", ""));
  expect(unknownCash.plan).toMatchObject({ capacity: 5, binding: "unknown", cash: { paise: 15000, shortfall: null } });
  expect(canPractise(unknownCash.plan!)).toBe(false);
});
