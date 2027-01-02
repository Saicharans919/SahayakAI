import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";

const get = (id: string) => screen.getByTestId("local-founder-"+id);
const click = (id: string) => fireEvent.click(get(id));
const write = (id: string, value: string) => fireEvent.change(get(id), {target:{value}});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test("guided tea-stall review makes the exact 50-cup cost/location hold actionable, then requires fresh cost confirmation", () => {
  const fetcher=vi.fn().mockRejectedValue(new Error("Private practice must not fetch"));
  vi.stubGlobal("fetch",fetcher);
  const storage=vi.spyOn(Storage.prototype,"setItem");
  render(<FounderLocalJourney initialLocale="en" adultConfirmed presentation="guided" onExit={()=>{}}/>);
  click("mode-critique");
  write("offer","Tea stall");
  click("step-next");
  write("unit","cup");
  write("quantity","50");
  expect(get("availableMinutes")).toHaveValue("");
  click("available-hours-4");
  expect(get("availableMinutes")).toHaveValue("240");
  expect(get("available-hours-4")).toHaveAttribute("aria-pressed","true");
  write("minutesPerUnit","2");
  click("step-next");
  expect(get("scope")).not.toHaveAttribute("open");
  click("cash-estimate");
  write("unitCost","4");write("fixedCost","1500");write("businessCash","5000");
  click("terms-complete");
  click("review-offer");
  expect(get("guided-decision")).toHaveTextContent("120");
  expect(get("guided-decision")).toHaveTextContent("50");
  expect(get("guided-decision")).not.toHaveTextContent("₹1700.00");
  expect(get("review-costs")).toBeVisible();
  expect(get("review-details").closest("details")).not.toHaveAttribute("open");
  click("review-costs");
  expect(get("scope")).toHaveAttribute("open");
  expect(get("unitCost")).toHaveValue("4");expect(get("fixedCost")).toHaveValue("1500");
  expect(get("businessCash")).toHaveValue("5000");
  write("work","Kurnool");write("sell","Kurnool");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed","true");
  expect(get("cost-terms-review")).toBeVisible();
  click("review-offer");
  expect(get("guided-decision")).not.toHaveTextContent("₹1700.00");
  expect(get("review-costs")).toBeVisible();
  click("review-costs");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed","true");
  click("terms-complete");
  click("review-offer");
  expect(get("guided-decision")).toHaveTextContent("₹1700.00");
  expect(get("guided-decision")).toHaveTextContent("₹5000.00");
  expect(get("guided-decision")).toHaveTextContent("120");
  expect(get("review-details").closest("details")).not.toHaveAttribute("open");
  click("review-details");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state","assumption");
  expect(get("scenario-cash")).toHaveTextContent("₹1700.00");
  expect(fetcher).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
});

test.each([
  ["en","Sell tea at a small stall"],
  ["te","చిన్న టీ దుకాణం పెట్టాలి"],
  ["hi","चाय की छोटी दुकान खोलनी है"],
] as const)("%s a typed opening has a primary reviewed reuse action, not primary discard", (locale, words) => {
  render(<FounderLocalJourney initialLocale={locale} adultConfirmed presentation="guided" onExit={()=>{}}/>);
  write("opening-line",words);
  click("mode-critique");
  expect(get("opening-reuse-offer")).toHaveClass("trial-primary");
  expect(get("opening-line-continue")).not.toHaveClass("trial-primary");
  expect(get("route")).toHaveAttribute("data-stage","mode");
  click("opening-reuse-offer");
  expect(get("opening-reuse-literal")).toHaveTextContent(words);
  expect(get("opening-reuse-confirm")).toHaveClass("trial-primary");
  click("opening-reuse-confirm");
  expect(get("offer")).toHaveValue(words);
});
