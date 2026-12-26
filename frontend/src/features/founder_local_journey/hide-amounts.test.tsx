import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "./index";
import { hideAmountsCopy } from "./hide-amounts-copy";
import type { CanvasLocale } from "../founder_canvas/model";

afterEach(cleanup);
const get = (key: string) => screen.getByTestId("local-founder-" + key);
const find = (key: string) => screen.queryByTestId("local-founder-" + key);
const click = (key: string) => fireEvent.click(get(key));
const write = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const hide = () => click("amounts-visibility");
const offers: Record<CanvasLocale, string> = {
  en: "Fictional repair ₹784.25",
  te: "నమూనా పని ₹౭౮౪.౨౫",
  hi: "अभ्यास की मरम्मत ₹७८४.२५",
};
const roleText = { work: "Work marker 326", sell: "Sell marker 487", deliver: "Delivery marker 593" };

function enterOffer(locale: CanvasLocale) {
  click("adult");
  click("mode-operate");
  write("offer", offers[locale]);
  write("unit", "Fictional unit 851");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  for (const [key, label] of Object.entries(roleText)) write(key, label);
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "95.25");
  write("fixedCost", "25.00");
  write("businessCash", "216.00");
  click("terms-complete");
}
function assertMasked(...privateBits: string[]) {
  const surface = get("route");
  for (const raw of privateBits) expect(surface.outerHTML).not.toContain(raw);
  expect(surface.querySelector("input, textarea, select")).toBeNull();
  expect(find("accepted")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
}
const localeCases: CanvasLocale[] = ["te", "hi", "en"];

test.each(localeCases)("%s: Hide removes inputs and authored/derived details, while a fresh explicit Review and show restores them", locale => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale={locale} onExit={exit} />);
  expect(find("amounts-visibility")).not.toBeInTheDocument();
  enterOffer(locale);
  const c = hideAmountsCopy[locale];
  const button = screen.getByRole("button", { name: c.hide });
  expect(button.tagName).toBe("BUTTON");
  expect(button).toHaveAccessibleDescription(c.scope);
  button.focus();
  expect(button).toHaveFocus();
  expect(get("businessCash")).toHaveValue("216.00");
  hide();
  const reviewShow = screen.getByRole("button", { name: c.reviewShow });
  expect(reviewShow).toHaveFocus();
  expect(reviewShow).toHaveAccessibleDescription(c.paused);
  expect(screen.getByRole("heading", { name: c.hidden })).toBeVisible();
  assertMasked(offers[locale], "95.25", "25.00", "216.00", roleText.work, roleText.sell, "Fictional unit 851", "₹");
  expect(find("review-offer")).not.toBeInTheDocument();
  hide();
  expect(get("offer")).toHaveValue(offers[locale]);
  expect(get("work")).toHaveValue(roleText.work);
  expect(get("sell")).toHaveValue(roleText.sell);
  expect(get("businessCash")).toHaveValue("216.00");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  const reviewedCash = get("scenario-cash").textContent ?? "";
  expect(reviewedCash).toContain("₹");
  hide();
  assertMasked(reviewedCash, offers[locale], "₹", roleText.sell);
  expect(find("begin-practice")).not.toBeInTheDocument();
  hide();
  expect(get("scenario-cash")).toHaveTextContent(reviewedCash);
  expect(get("authored-offer")).toHaveTextContent(offers[locale]);
  hide();
  click("exit");
  expect(exit).toHaveBeenCalledOnce();
  expect(find("amounts-visibility")).not.toBeInTheDocument();
  click("adult");
  click("mode-operate");
  expect(get("offer")).toHaveValue("");
});

test("masked receipt preserves the prior fictional handover, not amounts or stale timing/smaller approvals", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer("en");
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-partial");
  click("next-receipt");
  const actualPrior = get("rehearsal-outcome").textContent ?? "";
  const revision = get("receipt").getAttribute("data-outcome-revision");
  click("timing-toggle");
  write("timing-agreed", "300");
  click("timing-collection-received");
  write("timing-received", "100");
  write("timing-outstandingDueDay", "2028-07-21");
  click("timing-sameBatch");
  write("timing-nextSpendDay", "2028-07-20");
  click("timing-available-yes");
  click("timing-confirm-other");
  write("timing-other", "50");
  click("timing-review");
  expect(get("timing-gap")).toHaveTextContent("₹65.50");
  click("alternative-open");
  write("alternative-quantity", "1");
  write("alternative-availableMinutes", "40");
  write("alternative-minutesPerUnit", "20");
  write("alternative-lotUpfront", "139.75");
  click("alternative-confirmLotUpfront");
  click("alternative-confirmSameDaySpendable");
  click("alternative-review");
  expect(get("alternative-cost")).toHaveTextContent("₹139.75");
  expect(get("alternative-start")).toBeInTheDocument();
  hide();
  assertMasked(offers.en, "₹", "215.50", "216.00", "65.50", "139.75", "2028-07-20");
  expect(get("masked-outcome")).toHaveTextContent(actualPrior);
  expect(find("timing-section")).not.toBeInTheDocument();
  expect(find("alternative-start")).not.toBeInTheDocument();
  hide();
  expect(get("receipt")).toHaveAttribute("data-outcome-revision", revision);
  expect(get("rehearsal-outcome")).toHaveTextContent(actualPrior);
  expect(find("timing-result")).not.toBeInTheDocument();
  expect(get("timing-agreed")).toHaveValue("300");
  expect(find("alternative-start")).not.toBeInTheDocument();
  expect(find("choose-keepRunning")).not.toBeInTheDocument();
  expect(get("choose-pause")).toBeVisible();
  click("timing-review");
  expect(get("timing-gap")).toHaveTextContent("₹65.50");
  expect(get("alternative-lotUpfront")).toHaveValue("139.75");
  expect(get("alternative-confirmLotUpfront")).not.toBeChecked();
  expect(get("alternative-confirmSameDaySpendable")).not.toBeChecked();
  expect(find("alternative-start")).not.toBeInTheDocument();
  click("alternative-confirmLotUpfront");
  click("alternative-confirmSameDaySpendable");
  click("alternative-review");
  expect(get("alternative-start")).toBeVisible();
  hide();
  fireEvent(window, new Event("pagehide"));
  expect(find("amounts-visibility")).not.toBeInTheDocument();
  click("adult");
  click("mode-operate");
  expect(get("offer")).toHaveValue("");
});

// Exercise the same retained callbacks as independent QA, not merely selectors
// on the current DOM (which React updates with the latest callbacks).
function retainClick(key: string): () => void {
  const node = get(key);
  const propsKey = Object.keys(node).find(candidate => candidate.startsWith("__reactProps$"));
  const props = propsKey && Reflect.get(node, propsKey);
  if (typeof props?.onClick !== "function") throw new Error("Expected mounted React button handler: " + key);
  return props.onClick;
}

test("retired language and Exit callbacks cannot clear, switch, or leave while masked or after reveal", () => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  enterOffer("en");
  const previousLanguage = retainClick("language-hi");
  const previousExit = retainClick("exit");
  click("amounts-visibility");
  act(() => { previousLanguage(); previousExit(); });
  expect(exit).not.toHaveBeenCalled();
  expect(get("route")).toHaveAttribute("lang", "en");
  expect(find("offer")).not.toBeInTheDocument();
  expect(get("amounts-visibility")).toHaveTextContent(hideAmountsCopy.en.reviewShow);
  click("amounts-visibility");
  act(() => { previousLanguage(); previousExit(); });
  expect(exit).not.toHaveBeenCalled();
  expect(get("route")).toHaveAttribute("lang", "en");
  expect(get("offer")).toHaveValue(offers.en);
  click("language-hi");
  expect(get("route")).toHaveAttribute("lang", "en");
  expect(get("offer")).toHaveValue(offers.en);
  click("language-switch-clear");
  expect(get("route")).toHaveAttribute("lang", "hi");
  expect(get("adult")).toBeVisible();
  click("exit");
  expect(exit).toHaveBeenCalledOnce();
});

test("a pending Hide retires the old callbacks in the same React batch", () => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  enterOffer("en");
  const mask = retainClick("amounts-visibility");
  const previousLanguage = retainClick("language-hi");
  const previousExit = retainClick("exit");
  act(() => { mask(); previousLanguage(); previousExit(); });
  expect(exit).not.toHaveBeenCalled();
  expect(get("route")).toHaveAttribute("lang", "en");
  expect(find("offer")).not.toBeInTheDocument();
  expect(get("amounts-visibility")).toHaveTextContent(hideAmountsCopy.en.reviewShow);
  click("exit");
  expect(exit).toHaveBeenCalledOnce();
});

test("a retired Recovery Pause cannot move focus after reveal; the current Pause still works", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer("en");
  click("review-offer");
  click("begin-practice");
  click("handover-notHandedOver");
  click("next-receipt");
  click("recovery-toggle");
  click("recovery-timing");
  const previousPause = retainClick("recovery-pause");
  hide();
  hide();
  const visibility = get("amounts-visibility");
  visibility.focus();
  expect(visibility).toHaveFocus();
  expect(find("recovery-pause")).not.toBeInTheDocument();
  act(() => { previousPause(); });
  expect(visibility).toHaveFocus();
  expect(get("receipt")).not.toHaveAttribute("data-chosen", "pause");
  click("recovery-toggle");
  click("recovery-timing");
  click("recovery-pause");
  expect(get("receipt")).toHaveFocus();
  expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
});
