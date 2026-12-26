import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { assessSupply, readCount, reviewRequirement, type Count, type StockDraft } from "./model";
import { UsableSupplyCheck, type UsableSupplyProps } from "./UsableSupplyCheck";
import { supplyCopy } from "./copy";
import type { CanvasLocale } from "../founder_canvas/model";
const en = (text: string): Count => ({ text, locale: "en" });
const requirement = { item: "Canvas thread", unit: "spools", needed: 5 };
const base: StockDraft = { onHand: en("10"), reserved: en("4"), unusable: en("3"), same: true, piles: "separate" };
const props = (locale: CanvasLocale = "en"): UsableSupplyProps => ({ reviewIdentity: {}, caseRevision: 2, currentRevision: 2,
  displayRevision: 1, estimateRevision: 0, locale });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (l: string, value: string) => fireEvent.change(screen.getByLabelText(l), { target: { value } });
const digits = (n: number, l: CanvasLocale) => new Intl.NumberFormat(l, { useGrouping: false,
  numberingSystem: l === "te" ? "telu" : l === "hi" ? "deva" : "latn" }).format(n);
function enter(l: CanvasLocale) {
  const c = supplyCopy[l];
  click(c.open);
  fill(c.item, requirement.item); fill(c.unit, requirement.unit); fill(c.needed, digits(5, l)); click(c.accept);
  fill(c.counts.onHand, digits(10, l)); fill(c.counts.reserved, digits(4, l)); fill(c.counts.unusable, digits(3, l));
  fireEvent.click(screen.getByLabelText(c.same)); fill(c.piles, "separate"); click(c.review);
}
afterEach(cleanup);
it.each(["en", "te", "hi"] as const)("compares only a confirmed input and never assumes another unit (%s)", l => {
  const c = supplyCopy[l];
  render(<UsableSupplyCheck {...props(l)} />);
  expect(screen.queryByRole("textbox")).toBeNull();
  enter(l);
  expect(screen.getByText(c.shortBy(digits(2, l), "spools"))).toBeVisible();
  expect(screen.getByText(c.available(digits(3, l), "spools"))).toBeVisible();
  fill(c.counts.onHand, digits(12, l));
  expect(screen.queryByRole("status")).toBeNull();
  click(c.review); expect(screen.getByText(c.status.different)).toBeVisible();
  fireEvent.click(screen.getByLabelText(c.same)); fill(c.piles, "separate"); click(c.review);
  expect(screen.getByText(c.status.fits)).toBeVisible();
  click(c.edit); expect(screen.queryByText(c.status.fits)).toBeNull();
  fill(c.unit, "boxes"); click(c.accept);
  expect(screen.getByLabelText(c.counts.onHand)).toHaveValue("");
});
it("does not convert or round quantities or compare overlapping or missing groups", () => {
  expect(readCount({ locale: "hi", text: "१०" })).toBe(10);
  expect(readCount({ locale: "te", text: "౦౦" })).toBe(0);
  expect(readCount(en(""))).toBe("missing");
  for (const raw of ["1.5", "1 kg", "1,000", "-1", "1e4", " 0", "000000000"]) expect(readCount(en(raw))).toBe("invalid");
  expect(readCount({ locale: "te", text: "౧0" })).toBe("invalid");
  expect(reviewRequirement("", "spools", en("2"))).toBeNull();
  expect(reviewRequirement("thread", "", en("2"))).toBeNull();
  expect(reviewRequirement("thread", "spools", en("0"))).toBeNull();
  for (const [patch, kind] of [
    [{ piles: "overlap" }, "overlap"], [{ piles: "" }, "missing"], [{ same: false }, "different"],
    [{ reserved: en("5"), unusable: en("6") }, "overcount"], [{ onHand: en("0"), reserved: en("") }, "missing"],
  ] as const) expect(assessSupply(requirement, { ...base, ...patch })).toEqual({ kind });
  expect(assessSupply(requirement, { ...base, onHand: en("0"), reserved: en("0"), unusable: en("0") }))
    .toEqual({ kind: "short", available: 0, shortage: 5 });
});
it("drops the report for estimate/case/display changes, invalid scope, and a fresh identity", () => {
  for (const changed of [{ estimateRevision: 1 }, { caseRevision: 3, currentRevision: 3 }, { displayRevision: 2 }, { reviewIdentity: {} }]) {
    const p = props(), v = render(<UsableSupplyCheck {...p} />); enter("en");
    v.rerender(<UsableSupplyCheck {...p} {...changed} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: supplyCopy.en.open })).toHaveAttribute("aria-expanded", "false");
    v.rerender(<UsableSupplyCheck {...p} displayRevision={Number.NaN} />);
    expect(screen.queryByRole("button")).toBeNull(); v.unmount();
  }
});