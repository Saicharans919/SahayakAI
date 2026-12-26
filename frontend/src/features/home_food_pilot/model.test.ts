import { describe, expect, test } from "vitest";
import { foodLabelStatus, newFoodPilot, reviewFoodPilot, updateFoodPilot, type FoodPilotDraft } from "./model";

const yes = "confirmedByFounder" as const;
const direct: FoodPilotDraft = {
  ...newFoodPilot("en"), region: "telangana", area: "Fictional market area", menu: "Rice dumplings",
  interest: yes, home: yes, channel: "direct", foodRules: yes, handover: yes,
  portions: "3", batchCost: "10.00", sellingCost: "1.00", price: "5.00",
};
const app = { ...direct, channel: "swiggy", handover: "", buyerCoverage: yes, merchantOnboarding: yes } as const;
const run = (patch: Partial<FoodPilotDraft> = {}) => reviewFoodPilot({ ...direct, ...patch });

describe("bounded home food plan, no inferred area or authorization", () => {
  test("default is no exact geography and no inferred rates, but a generic local interest test remains possible", () => {
    expect(reviewFoodPilot(newFoodPilot("en"))).toEqual({ next: "chooseRegion", economics: { status: "notScoped" } });
    expect(run({ region: "outside" })).toEqual({ next: "outside", economics: { status: "notScoped" } });
    expect(run({ area: "" }).next).toBe("addArea");
    expect(run({ menu: "" }).next).toBe("addMenu");
    expect(run({ region: "andhra" }).next).toBe("preparePaidPilot");
  });
  test.each([
    ["interest", "checkInterest"], ["home", "checkHome"], ["foodRules", "checkFoodRules"], ["handover", "checkHandover"],
  ] as const)("one missing %s blocks paid planning without withholding known scenario arithmetic", (field, next) => {
    const result = run({ [field]: "" });
    expect(result.next).toBe(next);
    expect(result.economics.status).toBe("known");
    expect(run({ [field]: "notConfirmed" }).next).toBe(next);
  });
  test("states a missing channel and never interprets handover as either marketplace evidence", () => {
    expect(run({ channel: "" }).next).toBe("chooseChannel");
    expect(run({ channel: "zomato" }).next).toBe("checkBuyerCoverage");
    expect(reviewFoodPilot({ ...app, buyerCoverage: "" }).next).toBe("checkBuyerCoverage");
    expect(reviewFoodPilot({ ...app, merchantOnboarding: "" }).next).toBe("checkMerchantOnboarding");
    expect(reviewFoodPilot({ ...app, buyerCoverage: "notConfirmed", merchantOnboarding: yes }).next).toBe("checkBuyerCoverage");
    expect(reviewFoodPilot({ ...app, merchantOnboarding: "notConfirmed" }).next).toBe("checkMerchantOnboarding");
    expect(reviewFoodPilot(app).next).toBe("preparePaidPilot");
    expect(reviewFoodPilot({ ...app, foodRules: "" }).next).toBe("checkFoodRules");
  });
  test("changing a product or region revokes all prior proof/cost, and changing the named channel revokes its own proof", () => {
    for (const patch of [{ region: "andhra" }, { area: "Other fictional area" }, { menu: "Millet porridge" }] as const) {
      const next = updateFoodPilot(app, patch);
      expect(next).toMatchObject({ home: "", foodRules: "", handover: "", buyerCoverage: "", merchantOnboarding: "", sellingCost: "", portions: "", channel: "" });
      expect(reviewFoodPilot(next).next).not.toBe("preparePaidPilot");
    }
    expect(updateFoodPilot(app, { region: "andhra" }).area).toBe("");
    const changed = updateFoodPilot(app, { channel: "zomato" });
    expect(changed).toMatchObject({ interest: yes, home: yes, batchCost: "10.00", foodRules: "", buyerCoverage: "", merchantOnboarding: "", sellingCost: "", price: "" });
    expect(reviewFoodPilot(changed).next).toBe("checkFoodRules");
    expect(reviewFoodPilot({ ...changed, foodRules: yes }).next).toBe("checkBuyerCoverage");
  });
  test("exact paise, rounding batch-cost per sellable plate conservatively, never treats unknown as zero", () => {
    expect(run().economics).toEqual({ status: "known", minimumCostPaise: 434, proposedPricePaise: 500, differencePaise: 66, roundedUp: true });
    expect(run({ sellingCost: "0" }).economics).toMatchObject({ status: "known", minimumCostPaise: 334 });
    expect(run({ sellingCost: "" })).toEqual({ next: "checkEconomics", economics: { status: "missing", field: "sellingCost" } });
    expect(run({ batchCost: "0", sellingCost: "0" }).economics).toMatchObject({ status: "known", minimumCostPaise: 0, roundedUp: false });
    expect(run({ price: "4.34" }).next).toBe("reviseEconomics");
    expect(run({ price: "0" }).next).toBe("reviseEconomics");
    expect(run({ portions: "0" })).toEqual({ next: "checkEconomics", economics: { status: "invalid", field: "portions" } });
    expect(run({ sellingCost: "1.005" }).economics).toEqual({ status: "invalid", field: "sellingCost" });
    expect(run({ locale: "hi", portions: "३", batchCost: "१०.००", price: "५.००" }).economics).toMatchObject({ status: "known", minimumCostPaise: 434 });
    expect(run({ locale: "te", portions: "౩", batchCost: "౧౦.౦౦", price: "౫.౦౦" }).economics).toMatchObject({ status: "known", minimumCostPaise: 434 });
  });
  test.each(["somebody@example.invalid", "House 82", "ABCDEF 1234567890", "PAN ABCDE1234F", "raw\nstreet", "https://domain.invalid"])(
    "never accepts private-looking or unstructured area/dish %s", raw => {
      expect(foodLabelStatus(raw)).toBe("invalid");
      expect(run({ area: raw }).next).toBe("addArea");
      expect(run({ menu: raw }).next).toBe("addMenu");
    },
  );
});
