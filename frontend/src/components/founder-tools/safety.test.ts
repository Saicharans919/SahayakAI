import { describe, expect, it } from "vitest";
import { allowedBusiness, checkedDraft, positivePrice, safeText } from "./safety";

describe("founder tool data safety", () => {
  it("preserves decimal prices without float math", () => {
    expect(positivePrice("0.50")).toBe("0.50");
    expect(positivePrice("१२.५")).toBe("12.50");
    expect(positivePrice("౫౦.౨౫")).toBe("50.25");
    for (const invalid of ["0", "0.00", "4,500", "1e3", "50abc", "-50", "12.555", "123456789", "49 50"])
      expect(positivePrice(invalid)).toBeNull();
  });

  it("cleans synthetic IDs before poster/share or rehearsal", () => {
    expect(safeText("Food ABCDE1234X १२३४ ५६७८ ९०१२")).toBe("Food");
    expect(safeText("A ₹12.50 price")).toBe("A ₹12.50 price");
    expect(allowedBusiness("home_tuition")).toBe("home_tuition");
    expect(allowedBusiness("not_in_demo")).toBeNull();
  });

  it("cannot market an education draft as published retail", () => {
    const base = { mode: "sandbox", operation: "ondc_catalog_draft", status: "draft", payload: {
      business_key: "home_tuition", name: "Home tuition", track: "education_local",
      draft: { private: "must not export" }, missing: [], published: false, validated: false,
    }} as const;
    const request = {...base, payload: {...base.payload, missing: []}};
    const approved = checkedDraft(request, "home_tuition", "100.55");
    expect(approved?.download).toMatchObject({mode: "sandbox", validated: false, published: false,
      draft: {course: {price: {value: "100.55", currency: "INR"}}}});
    expect(JSON.stringify(approved?.download)).not.toContain("must not export");
    expect(checkedDraft({...request, mode: "live"}, "home_tuition", "100.55")).toBeNull();
    expect(checkedDraft({...request, payload: {...request.payload, track: "retail"}},
      "home_tuition", "100.55")).toBeNull();
  });
});
