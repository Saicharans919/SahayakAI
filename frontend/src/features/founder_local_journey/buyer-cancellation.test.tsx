import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import FounderLocalJourney from "./index";
import { journeyCopy } from "./copy";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const name = (part: string) => "local-founder-" + part;
const get = (part: string) => screen.getByTestId(name(part));
const find = (part: string) => screen.queryByTestId(name(part));
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales: CanvasLocale[] = ["te", "hi", "en"];

function enterPractice(mode = "operate", offer = "Adjust a fictional basket handle") {
  click("adult");
  click("mode-" + mode);
  write("offer", offer);
  write("unit", "basket");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  for (const part of ["work", "sell", "deliver"]) write(part, "Fictional " + part + " area");
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "51.33");
  write("businessCash", "142.71");
  click("terms-noOther");
  click("review-offer");
  click("begin-practice");
}

function retain(part: string): () => void {
  const node = get(part);
  const propsKey = Object.keys(node).find(key => key.startsWith("__reactProps$"));
  const props = propsKey && Reflect.get(node, propsKey);
  if (typeof props?.onClick !== "function") throw new Error("Expected mounted button " + part);
  return props.onClick;
}

test.each(locales)("%s: cancellation is an explicit no-write outcome, not an unpaid delivery or an estimate", locale => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enterPractice();
  const c = journeyCopy[locale];
  expect(screen.getByRole("button", { name: c.handovers.buyerCancelled })).toBe(get("handover-buyerCancelled"));
  expect(get("handover-buyerCancelled")).toHaveAttribute("aria-pressed", "false");
  click("next-receipt");
  expect(find("receipt")).not.toBeInTheDocument();
  click("handover-buyerCancelled");
  expect(get("handover-buyerCancelled")).toHaveAttribute("aria-pressed", "true");
  for (const method of ["cash", "digital", "partial", "unpaid", "unknown"])
    expect(find("payment-" + method)).not.toBeInTheDocument();
  click("next-receipt");
  const receipt = get("receipt");
  expect(receipt).toHaveAttribute("data-reason", "buyerCancelled");
  expect(receipt).toHaveAttribute("data-suggested", "pause");
  expect(get("rehearsal-outcome")).toHaveTextContent(c.handovers.buyerCancelled);
  expect(within(receipt).getByText(c.reasons.buyerCancelled, { exact: false })).toBeInTheDocument();
  expect(receipt).toHaveTextContent(c.steps.afterBuyerCancelled);
  for (const part of ["choose-try", "choose-keepRunning", "recovery-toggle", "timing-toggle", "second-day-toggle", "scenario-cash", "shortfall"])
    expect(find(part)).not.toBeInTheDocument();
  expect(receipt).not.toHaveTextContent(c.payments.unpaid);
  click("choose-pause");
  expect(receipt).toHaveAttribute("data-chosen", "pause");
  click("choose-revise");
  expect(receipt).toHaveAttribute("data-chosen", "revise");
  expect(fetch).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});

test.each([
  ["notHandedOver", "handoverMissed", null],
  ["unknown", "handoverUnknown", null],
  ["handedOver", "collectionOpen", "unpaid"],
])("an operating %s still produces %s rather than cancel", (handover, reason, payment) => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterPractice();
  click("handover-" + handover);
  if (payment) click("payment-" + payment);
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", reason);
  if (handover === "notHandedOver") expect(get("recovery-toggle")).toBeVisible();
  if (payment) expect(get("timing-toggle")).toBeVisible();
});

test("a retained tender, review and missed callback cannot change the outcome in the cancellation batch or after reselection", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterPractice();
  click("handover-handedOver");
  const previousCash = retain("payment-cash");
  const previousReview = retain("next-receipt");
  const previousMissed = retain("handover-notHandedOver");
  const currentCancel = retain("handover-buyerCancelled");
  act(() => { currentCancel(); previousCash(); previousReview(); previousMissed(); });
  expect(get("handover-buyerCancelled")).toHaveAttribute("aria-pressed", "true");
  expect(find("receipt")).not.toBeInTheDocument();
  click("handover-handedOver");
  act(() => { previousCash(); previousReview(); previousMissed(); });
  expect(get("payment-cash")).toHaveAttribute("aria-pressed", "false");
  expect(find("receipt")).not.toBeInTheDocument();
  click("next-receipt");
  expect(get("neutral-issue")).toHaveTextContent(journeyCopy.en.paymentError);
  click("payment-unpaid");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
});

test("Hide/reveal keeps only the fictional outcome while old choice and cancel controls cannot return after editing", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterPractice("operate", "Fictional pickup marker 739");
  const previousCancel = retain("handover-buyerCancelled");
  click("handover-buyerCancelled");
  click("next-receipt");
  const priorRevision = get("receipt").getAttribute("data-outcome-revision");
  const previousPause = retain("choose-pause");
  click("amounts-visibility");
  expect(get("masked-outcome")).toHaveTextContent(journeyCopy.en.handovers.buyerCancelled);
  expect(get("route").outerHTML).not.toContain("739");
  expect(find("choose-pause")).not.toBeInTheDocument();
  act(() => { previousCancel(); previousPause(); });
  click("amounts-visibility");
  expect(get("receipt")).toHaveAttribute("data-outcome-revision", priorRevision);
  act(() => { previousCancel(); previousPause(); });
  expect(get("receipt")).not.toHaveAttribute("data-chosen", "pause");
  click("choose-pause");
  expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
  click("edit");
  expect(get("offer")).toHaveValue("Fictional pickup marker 739");
  write("offer", "Different fictional pickup");
  write("offer", "Fictional pickup marker 739");
  click("cash-noSpend");
  click("review-offer");
  click("begin-practice");
  act(() => { previousCancel(); previousPause(); });
  expect(get("handover-buyerCancelled")).toHaveAttribute("aria-pressed", "false");
  expect(find("receipt")).not.toBeInTheDocument();
});

test("typing cancellation wording in a non-operator practice creates no operator choice or outcome", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterPractice("critique", "Buyer cancelled before handover");
  expect(find("handover-buyerCancelled")).not.toBeInTheDocument();
  click("next-receipt");
  expect(find("receipt")).not.toBeInTheDocument();
  expect(get("neutral-issue")).toHaveTextContent(journeyCopy.en.handoverError);
});

test("a same-batch pre-cancellation Edit cannot erase cancellation, while the current Edit still revises the offer", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterPractice();
  click("handover-handedOver");
  const previousEdit = retain("edit");
  const currentCancel = retain("handover-buyerCancelled");
  act(() => { currentCancel(); previousEdit(); });
  expect(find("offer")).not.toBeInTheDocument();
  expect(get("handover-buyerCancelled")).toHaveAttribute("aria-pressed", "true");
  expect(find("payment-cash")).not.toBeInTheDocument();
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "buyerCancelled");
  click("edit");
  expect(get("offer")).toHaveValue("Adjust a fictional basket handle");
  expect(find("receipt")).not.toBeInTheDocument();
});
