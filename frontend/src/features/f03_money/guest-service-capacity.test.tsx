import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DomainPackConfig } from "../../api/client";
import { getTranslations } from "../../i18n";
import { F03MoneyShell } from "./index";

const t = getTranslations("en");
const outbound = vi.fn(() => Promise.reject(new Error("Guest preview must not use the network")));
beforeEach(() => {
  outbound.mockClear();
  vi.stubGlobal("fetch", outbound);
});
afterEach(() => {
  try { expect(outbound).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); }
});

function guest(economic_archetype: DomainPackConfig["economic_archetype"], hours: number | undefined) {
  // Fixed test arithmetic only, not a price, quote, booked job, or market estimate.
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
  // The normal shell requires and supplies a number. Also exercise that malformed boundary once.
  render(<F03MoneyShell t={t} language="en" silentMode hideAmounts={false}
    authToken={null} domainPack={domainPack} sliceFlags={{ ENABLE_TEACH_BACK: false }}
    businessLimitInr={1_000} dailyHours={hours as number} onCaptionUpdate={() => {}} />);
  expect(screen.getByTestId("f03-guest-note")).toBeVisible();
}
function displayed(sales: number, cost: number, profit: string, cash: string) {
  const profitValue = screen.getByTestId("f03-actual-profit");
  expect(profitValue.nextElementSibling?.textContent).toBe(`Sales ₹${sales} − Cost ₹${cost} (₹30/sample)`);
  expect(profitValue.textContent).toBe(profit);
  expect(screen.getByTestId("f03-cash-on-hand").textContent).toBe(cash);
}
const click = (id: string) => fireEvent.click(screen.getByTestId(id));

test("service capacity falls to zero and returns to its prior positive limit", () => {
  guest("service_time", 1.5);
  displayed(270, 90, "₹180", "₹230");
  expect(screen.getByTestId("f03-hourly-pay")).toHaveTextContent("₹120");
  click("btn-zero-hours");
  displayed(0, 0, "₹0", "₹50");
  expect(screen.getByTestId("f03-hourly-pay")).toHaveTextContent(t.flows.f03.zeroHours);
  click("btn-zero-hours");
  displayed(270, 90, "₹180", "₹230");
});

test("zero service capacity does not erase already committed expenses or cash movements", () => {
  guest("service_time", 0);
  displayed(0, 0, "₹0", "₹50");
  click("btn-cancel-4-postshop");
  displayed(0, 150, "-₹150", "-₹100");
  click("btn-cancel-4-preshop");
  displayed(0, 0, "₹0", "₹50");
});

test("unavailable time is not interpreted as a founder choosing zero hours", () => {
  guest("service_time", undefined);
  displayed(450, 150, "₹300", "₹350");
  click("btn-zero-hours");
  displayed(0, 0, "₹0", "₹50");
});

test.each(["make_to_order", "buy_resell"] as const)("hours do not cap non-service demand (%s)", archetype => {
  guest(archetype, 1.5);
  displayed(450, 150, "₹300", "₹350");
  click("btn-zero-hours");
  displayed(450, 150, "₹300", "₹350");
  if (archetype === "buy_resell") {
    fireEvent.click(screen.getByRole("button", { name: t.flows.f03.supplierCreditAdd }));
    displayed(450, 150, "₹300", "₹850");
  }
});
