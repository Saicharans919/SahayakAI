import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import FounderLocalJourney from "./index";
import { sellingChannelCopy } from "./selling-channel-copy";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales: CanvasLocale[] = ["te", "hi", "en"];

function openDetails(part: string) {
  const details = get(part) as HTMLDetailsElement;
  if (!details.open) fireEvent.click(details.querySelector("summary")!);
}
function enterOffer(withEstimate = false, selling = true) {
  click("adult");
  click("mode-operate");
  write("offer", "Fictional backpack zip repair");
  write("unit", "repair");
  write("quantity", "2");
  write("availableMinutes", "90");
  write("minutesPerUnit", "30");
  openDetails("scope");
  write("work", "Town A");
  if (selling) write("sell", "Town B"); else click("sell-not-applicable");
  write("deliver", "Town C");
  write("source", "Town D");
  click(withEstimate ? "cash-estimate" : "cash-noSpend");
  if (withEstimate) {
    write("unitCost", "72");
    write("businessCash", "250");
  }
}

function retain(part: string): () => void {
  const node = get(part);
  const key = Object.keys(node).find(name => name.startsWith("__reactProps$"));
  const props = key && Reflect.get(node, key);
  if (typeof props?.onClick !== "function") throw new Error("Expected a mounted control: " + part);
  return props.onClick;
}

test.each(locales)("%s: stated marketplace plan is private and independent of the four reported places", locale => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enterOffer();
  const c = sellingChannelCopy[locale];
  expect(screen.getByRole("button", { name: c.choices.marketplace })).toBe(get("selling-channel-marketplace"));
  click("selling-channel-marketplace");
  expect(get("selling-channel-marketplace")).toHaveAttribute("aria-pressed", "true");
  expect(find("reviewed-selling-channel")).not.toBeInTheDocument();
  click("review-offer");
  expect(get("reviewed-selling-channel")).toHaveTextContent(c.choices.marketplace);
  expect(get("selling-channel-next")).toHaveTextContent(c.next.marketplace);
  expect(get("reviewed-work")).toHaveTextContent("Town A");
  expect(get("reviewed-sell")).toHaveTextContent("Town B");
  expect(get("reviewed-deliver")).toHaveTextContent("Town C");
  expect(get("reviewed-source")).toHaveTextContent("Town D");
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
  click("begin-practice");
  expect(get("reviewed-selling-channel")).toHaveTextContent(c.choices.marketplace);
  expect(find("selling-channel-next")).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});

test("edit and undo preserves offer and capacity but demands a current review and cost confirmation", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer(true);
  click("selling-channel-direct");
  click("terms-noOther");
  click("review-offer");
  const original = Number(get("accepted").getAttribute("data-case-revision"));
  const oldStart = retain("begin-practice");
  click("edit");
  openDetails("scope");
  const oldChoice = retain("selling-channel-unsure");
  const selectMarketplace = retain("selling-channel-marketplace");
  act(() => { selectMarketplace(); oldChoice(); });
  expect(get("selling-channel-marketplace")).toHaveAttribute("aria-pressed", "true");
  expect(get("offer")).toHaveValue("Fictional backpack zip repair");
  expect(get("sell")).toHaveValue("Town B");
  expect(get("unitCost")).toHaveValue("72");
  click("selling-channel-direct");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed", "true");
  click("review-offer");
  expect(Number(get("accepted").getAttribute("data-case-revision"))).toBeGreaterThan(original);
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  act(() => { oldStart(); oldChoice(); });
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("edit");
  click("terms-noOther");
  click("review-offer");
  click("begin-practice");
  expect(get("handover-handedOver")).toBeVisible();
});

test("unsure then Skip still permits no-spend practice without a selling area or channel", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer(false, false);
  click("selling-channel-unsure");
  click("review-offer");
  expect(get("reviewed-selling-channel")).toHaveTextContent(sellingChannelCopy.en.choices.unsure);
  click("edit");
  openDetails("scope");
  click("selling-channel-skip");
  click("review-offer");
  expect(find("reviewed-selling-channel")).not.toBeInTheDocument();
  expect(get("reviewed-sell")).toHaveAttribute("data-status", "notApplicable");
  click("begin-practice");
  expect(get("handover-handedOver")).toBeVisible();
});

test("Hide masks the selected channel and authored places; old channel or start controls stay inert after reveal", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer();
  click("selling-channel-marketplace");
  const oldChoice = retain("selling-channel-direct");
  click("review-offer");
  const oldStart = retain("begin-practice");
  click("amounts-visibility");
  act(() => { oldChoice(); oldStart(); });
  expect(find("reviewed-selling-channel")).not.toBeInTheDocument();
  expect(get("route").outerHTML).not.toContain(sellingChannelCopy.en.choices.marketplace);
  expect(get("route").outerHTML).not.toContain("Town B");
  click("amounts-visibility");
  act(() => { oldChoice(); oldStart(); });
  expect(get("reviewed-selling-channel")).toHaveTextContent(sellingChannelCopy.en.choices.marketplace);
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  click("begin-practice");
  expect(get("handover-handedOver")).toBeVisible();
});

test("old Direct cost controls cannot reassert fee terms in the Marketplace transition or after commit", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer(true);
  click("selling-channel-direct");
  click("terms-noOther");
  const oldTerms = retain("terms-noOther");
  const oldMode = retain("cash-noSpend");
  const previousCost = get("unitCost");
  const previousProps = Object.keys(previousCost).find(key => key.startsWith("__reactProps$"));
  const oldMoney = previousProps && Reflect.get(previousCost, previousProps).onChange;
  if (typeof oldMoney !== "function") throw new Error("Expected mounted unit-cost handler");
  const selectMarketplace = retain("selling-channel-marketplace");
  const useOldControls = () => { oldTerms(); oldMode(); oldMoney({ currentTarget: { value: "0" } }); };
  act(() => { selectMarketplace(); useOldControls(); });
  expect(get("terms-partial")).toHaveAttribute("aria-pressed", "true");
  act(useOldControls);
  expect(get("selling-channel-marketplace")).toHaveAttribute("aria-pressed", "true");
  expect(get("cash-estimate")).toHaveAttribute("aria-pressed", "true");
  expect(get("unitCost")).toHaveValue("72");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed", "true");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("edit");
  click("terms-complete");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("edit");
  write("fixedCost", "40.31");
  click("review-offer");
  expect(get("scenario-cash")).toHaveTextContent("₹184.31");
  click("begin-practice");
  expect(get("handover-handedOver")).toBeVisible();
});

test.each(locales)("%s: a rejected optional cost can be marked unknown without inventing a fee", locale => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enterOffer(true);
  click("terms-complete");
  write("fixedCost", "not known");
  expect(get("fixedCost")).toHaveAttribute("aria-invalid", "true");
  expect(get("fixedCost")).toHaveValue("");
  click("review-offer");
  expect(find("accepted")).not.toBeInTheDocument();
  click("fixedCost-unknown");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed", "true");
  expect(get("unitCost")).toHaveValue("72");
  expect(get("businessCash")).toHaveValue("250");
  click("review-offer");
  expect(get("accepted")).toBeInTheDocument();
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  expect(fetch).not.toHaveBeenCalled();
});
