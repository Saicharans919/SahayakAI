import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderLocalJourney from "./index";
import { resourceReadinessCopy } from "./resource-readiness-copy";
import type { CanvasLocale } from "../founder_canvas/model";

afterEach(cleanup);
const noop = () => {};
const locales: CanvasLocale[] = ["te", "hi", "en"];
const get = (key: string) => screen.getByTestId("local-founder-" + key);
const find = (key: string) => screen.queryByTestId("local-founder-" + key);
const click = (key: string) => fireEvent.click(get(key));
const type = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const sampleOffer = "Rehearse a fictional bag repair";
function disclosure(key: string) {
  const summary = get(key).querySelector("summary");
  if (!summary) throw new Error("Expected disclosure");
  fireEvent.click(summary);
}
function enterOffer() {
  click("adult");
  click("mode-operate");
  type("offer", sampleOffer);
  type("unit", "repair");
  type("quantity", "2");
  type("availableMinutes", "60");
  type("minutesPerUnit", "20");
  disclosure("scope");
  type("work", "Fictional work area");
  type("sell", "Fictional sales area");
  type("deliver", "Fictional delivery area");
  click("source-not-applicable");
  click("cash-estimate");
  type("unitCost", "5");
  click("terms-noOther");
  type("businessCash", "30");
}
test.each(locales)("%s: lost resource requires a new review and does not become money or a new handover", locale => {
  render(<FounderLocalJourney initialLocale={locale} onExit={noop} />);
  const c = resourceReadinessCopy[locale];
  enterOffer();
  expect(get("resource-section")).not.toHaveAttribute("open");
  disclosure("resource-section");
  expect(within(get("resource-section")).getByRole("button", { name: c.choices.available })).toBe(get("resource-available"));
  click("resource-available");
  expect(find("reviewed-resource")).not.toBeInTheDocument();
  click("review-offer");
  expect(get("reviewed-resource")).toHaveAttribute("data-status", "available");
  expect(get("begin-practice")).toBeVisible();
  const deliberatelyNotZero = get("scenario-cash").textContent;
  const before = get("accepted").getAttribute("data-case-revision");

  click("edit");
  expect(get("offer")).toHaveValue(sampleOffer);
  expect(get("quantity")).toHaveValue("2");
  expect(get("unitCost")).toHaveValue("5");
  disclosure("scope");
  expect(get("sell")).toHaveValue("Fictional sales area");
  expect(get("deliver")).toHaveValue("Fictional delivery area");
  disclosure("resource-section");
  expect(get("resource-available")).toHaveAttribute("aria-pressed", "true");
  click("resource-unavailable");
  expect(find("rehearsal-outcome")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("review-offer");
  expect(get("accepted")).not.toHaveAttribute("data-case-revision", before);
  expect(get("reviewed-resource")).toHaveAttribute("data-status", "unavailable");
  expect(get("resource-next")).toHaveTextContent(c.unavailableNext);
  expect(get("scenario-cash").textContent).toBe(deliberatelyNotZero);
  for (const key of ["begin-practice", "no-spend", "receipt", "handover-unknown", "payment-cash"])
    expect(find(key)).not.toBeInTheDocument();

  click("edit");
  disclosure("resource-section");
  click("resource-available");
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("review-offer");
  expect(get("begin-practice")).toBeVisible();
  expect(find("resource-next")).not.toBeInTheDocument();
  click("begin-practice");
  expect(get("handover-unknown")).toHaveAttribute("aria-pressed", "false");
  expect(find("receipt")).not.toBeInTheDocument();
});

test("explicit unsure differs from optional skip, works without prices, and clear forgets the answer", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={noop} />);
  enterOffer();
  click("cash-noSpend");
  type("availableMinutes", "");
  disclosure("resource-section");
  click("resource-unsure");
  click("review-offer");
  expect(get("reviewed-resource")).toHaveAttribute("data-status", "unsure");
  expect(get("resource-next")).toHaveTextContent(resourceReadinessCopy.en.unsureNext);
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  expect(get("constraint")).toHaveAttribute("data-binding", "unknown");
  expect(get("constraint")).toHaveTextContent(resourceReadinessCopy.en.figuresUnknown);
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("decline-review")).not.toBeInTheDocument();

  click("edit");
  disclosure("resource-section");
  click("resource-skip");
  expect(get("resource-unsure")).toHaveAttribute("aria-pressed", "false");
  click("review-offer");
  expect(find("reviewed-resource")).not.toBeInTheDocument();
  expect(find("resource-next")).not.toBeInTheDocument();
  expect(get("begin-practice")).toBeVisible();
  click("clear");
  enterOffer();
  disclosure("resource-section");
  for (const key of ["available", "unavailable", "unsure"]) expect(get("resource-" + key)).toHaveAttribute("aria-pressed", "false");
});

test("unsure tool plus time and cash shortage can pause without a receipt; explicit skip preserves legacy decline", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={noop} />);
  enterOffer();
  type("availableMinutes", "20");
  type("businessCash", "7");
  disclosure("resource-section");
  click("resource-unsure");
  click("review-offer");

  expect(get("reviewed-resource")).toHaveAttribute("data-status", "unsure");
  expect(get("resource-next")).toHaveTextContent(resourceReadinessCopy.en.unsureNext);
  expect(get("constraint")).toHaveAttribute("data-binding", "both");
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "1");
  const cost = get("scenario-cash").textContent;
  const shortfall = get("shortfall").textContent;
  for (const key of ["decline-review", "begin-practice", "reduce", "no-spend", "receipt", "rehearsal-outcome"])
    expect(find(key)).not.toBeInTheDocument();
  expect(get("edit")).toBeVisible();

  click("edit");
  expect(get("offer")).toHaveValue(sampleOffer);
  expect(get("availableMinutes")).toHaveValue("20");
  expect(get("businessCash")).toHaveValue("7");
  disclosure("resource-section");
  click("resource-skip");
  click("review-offer");
  expect(find("reviewed-resource")).not.toBeInTheDocument();
  expect(find("resource-next")).not.toBeInTheDocument();
  expect(get("constraint")).toHaveAttribute("data-binding", "both");
  expect(get("scenario-cash").textContent).toBe(cost);
  expect(get("shortfall").textContent).toBe(shortfall);
  expect(get("decline-review")).toBeVisible();
  click("decline-review");
  expect(get("receipt")).toBeVisible();
  expect(get("rehearsal-outcome")).toHaveTextContent("Nothing was handed over or paid");
  expect(find("payment-cash")).not.toBeInTheDocument();
});
