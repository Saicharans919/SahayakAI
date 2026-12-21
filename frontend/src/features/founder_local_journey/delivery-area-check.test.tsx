import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import { deliveryAreaCopy } from "./delivery-area-check";
import FounderLocalJourney from "./index";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const openScope = () => fireEvent.click(get("scope").querySelector("summary")!);
const locales: CanvasLocale[] = ["en", "te", "hi"];

function enter(delivery: string | null = "Markapuram district", withEstimate = false) {
  click("adult");
  click("mode-operate");
  write("offer", "Fictional backpack repair");
  write("unit", "repair");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  openScope();
  write("work", "Hyderabad");
  write("sell", "Kurnool");
  write("source", "Warangal");
  if (delivery === null) click("deliver-not-applicable");
  else if (delivery) write("deliver", delivery);
  click("selling-channel-marketplace");
  click(withEstimate ? "cash-estimate" : "cash-noSpend");
  if (withEstimate) {
    write("unitCost", "12.39");
    write("businessCash", "50.13");
    click("terms-noOther");
  }
}
function retain(part: string): () => void {
  const node = get(part);
  const key = Object.keys(node).find(name => name.startsWith("__reactProps$"));
  const props = key && Reflect.get(node, key);
  if (typeof props?.onClick !== "function") throw new Error("Expected mounted click handler: " + part);
  return props.onClick;
}

test.each(locales)("%s: one paper question for the accepted deliver role preserves seller and figures", locale => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const stores = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enter("Markapuram district", true);
  expect(find("delivery-check-open")).not.toBeInTheDocument();
  click("review-offer");
  for (const [role, place] of Object.entries({ work: "Hyderabad", sell: "Kurnool", source: "Warangal", deliver: "Markapuram district" }))
    expect(get("reviewed-" + role)).toHaveTextContent(place);
  const accepted = get("accepted").getAttribute("data-case-revision");
  const cash = get("scenario-cash").textContent;
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
  const c = deliveryAreaCopy[locale];
  expect(screen.getByRole("button", { name: c.open })).toBe(get("delivery-check-open"));
  expect(get("delivery-check-open")).toHaveAttribute("aria-expanded", "false");
  click("delivery-check-open");
  const panel = get("delivery-check-panel");
  expect(panel).toHaveAttribute("data-status", "notVerified");
  expect(panel).toHaveAttribute("data-scope", "founderStated");
  expect(get("delivery-check-status")).toHaveTextContent(c.status);
  expect(get("delivery-check-status")).toHaveFocus();
  expect(get("delivery-check-question")).toHaveTextContent(c.question.founderStated);
  expect(within(panel).getAllByRole("button")).toEqual([get("delivery-check-close")]);
  expect(panel.querySelectorAll("a,input,textarea,form")).toHaveLength(0);
  expect(panel).not.toHaveTextContent(/Hyderabad|Kurnool|Warangal|Markapuram|12\.39|24\.78|₹/u);
  click("seller-check-open");
  expect(get("seller-check-panel")).toHaveAttribute("data-scope", "marketUnresolved");
  expect(get("seller-check-panel")).toHaveAttribute("data-status", "noVerifiedPrice");
  expect(get("delivery-check-panel")).toBeVisible();
  click("delivery-check-close");
  expect(get("delivery-check-open")).toHaveFocus();
  expect(get("seller-check-panel")).toBeVisible();
  expect(get("accepted")).toHaveAttribute("data-case-revision", accepted);
  expect(get("authored-offer")).toHaveTextContent("Fictional backpack repair");
  expect(get("scenario-cash").textContent).toBe(cash);
  click("begin-practice");
  expect(find("delivery-check-open")).not.toBeInTheDocument();
  expect(find("seller-check-panel")).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  expect(stores).not.toHaveBeenCalled();
});

test.each(locales)("%s: unknown delivery prompts without borrowing the seller; not applicable has no control", locale => {
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enter("");
  click("review-offer");
  expect(get("reviewed-deliver")).toHaveAttribute("data-status", "unknown");
  click("delivery-check-open");
  expect(get("delivery-check-panel")).toHaveAttribute("data-scope", "unknown");
  expect(get("delivery-check-question")).toHaveTextContent(deliveryAreaCopy[locale].question.unknown);
  expect(get("delivery-check-panel")).not.toHaveTextContent(/Kurnool|Hyderabad|Warangal/u);
  click("edit");
  openScope();
  click("deliver-not-applicable");
  click("review-offer");
  expect(get("reviewed-deliver")).toHaveAttribute("data-status", "notApplicable");
  expect(find("delivery-check-open")).not.toBeInTheDocument();
  expect(find("delivery-check-panel")).not.toBeInTheDocument();
  expect(get("seller-check-open")).toBeVisible();
  click("edit");
  openScope();
  click("deliver-reset");
  click("review-offer");
  click("delivery-check-open");
  expect(get("delivery-check-panel")).toHaveAttribute("data-scope", "unknown");
});

test("fresh delivery opens after edit/undo; retired open and close callbacks do not move focus or change the new review", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enter();
  click("review-offer");
  const oldOpen = retain("delivery-check-open");
  click("delivery-check-open");
  const oldClose = retain("delivery-check-close"), edit = retain("edit");
  act(() => { edit(); oldClose(); oldOpen(); });
  expect(get("offer")).toHaveValue("Fictional backpack repair");
  expect(find("delivery-check-panel")).not.toBeInTheDocument();
  openScope();
  write("deliver", "Vijayawada");
  click("review-offer");
  expect(get("reviewed-deliver")).toHaveTextContent("Vijayawada");
  expect(get("reviewed-sell")).toHaveTextContent("Kurnool");
  get("delivery-check-open").focus();
  act(oldOpen);
  expect(find("delivery-check-panel")).not.toBeInTheDocument();
  expect(get("delivery-check-open")).toHaveFocus();
  click("edit");
  openScope();
  write("deliver", "Markapuram district");
  click("review-offer");
  const currentOpen = retain("delivery-check-open");
  act(() => { currentOpen(); oldOpen(); oldClose(); });
  expect(get("delivery-check-status")).toHaveFocus();
  expect(get("reviewed-deliver")).toHaveTextContent("Markapuram district");
  expect(get("delivery-check-panel")).toHaveAttribute("data-scope", "founderStated");
  click("delivery-check-close");
  expect(get("delivery-check-open")).toHaveFocus();
});

test("Hide, reveal and pagehide leave obsolete delivery actions inert and never expose the review in the mask", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enter();
  click("review-offer");
  const oldOpen = retain("delivery-check-open");
  click("delivery-check-open");
  const oldClose = retain("delivery-check-close"), hide = retain("amounts-visibility");
  act(() => { hide(); oldOpen(); oldClose(); });
  expect(find("delivery-check-open")).not.toBeInTheDocument();
  expect(find("delivery-check-panel")).not.toBeInTheDocument();
  expect(get("route").outerHTML).not.toMatch(/Markapuram district|Hyderabad|Warangal|Kurnool|Fictional backpack repair/u);
  click("amounts-visibility");
  act(oldOpen);
  expect(find("delivery-check-panel")).not.toBeInTheDocument();
  click("delivery-check-open");
  act(oldClose);
  expect(get("delivery-check-status")).toHaveFocus();
  const newClose = retain("delivery-check-close");
  act(() => { window.dispatchEvent(new Event("pagehide")); newClose(); });
  expect(find("delivery-check-panel")).not.toBeInTheDocument();
  expect(get("adult")).toBeVisible();
  enter(null);
  click("review-offer");
  act(oldOpen);
  expect(find("delivery-check-open")).not.toBeInTheDocument();
  expect(find("delivery-check-panel")).not.toBeInTheDocument();
});
