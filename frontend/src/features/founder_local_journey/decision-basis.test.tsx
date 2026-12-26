import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import FounderLocalJourney from "./index";
import { decisionBasisCopy } from "./decision-basis-view";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const basis = (part: string) => get("decision-basis-" + part);
const hiddenBasis = () => find("decision-basis-section");
const locales: CanvasLocale[] = ["te", "hi", "en"];

function review({ tool = false, minutes = "60" } = {}) {
  click("adult");
  click("mode-operate");
  write("offer", "Fictional quote marker 731 for strap repair");
  write("unit", "strap");
  write("quantity", "2");
  write("availableMinutes", minutes);
  write("minutesPerUnit", "20");
  for (const part of ["work", "sell", "deliver"]) write(part, "Fictional " + part + " marker 583");
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "95.25");
  write("fixedCost", "25.00");
  write("businessCash", "216.43");
  click("terms-complete");
  if (tool) {
    fireEvent.click(get("resource-section").querySelector("summary")!);
    click("resource-unavailable");
  }
  click("review-offer");
}
function finish(handover: "handedOver" | "notHandedOver" | "buyerCancelled", payment?: "unpaid" | "partial") {
  click("handover-" + handover);
  if (payment) click("payment-" + payment);
  click("next-receipt");
}

test.each(locales)("%s: reported quantity and assumed costs stay separate from the fictional unpaid outcome", locale => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  review();
  const c = decisionBasisCopy[locale];
  expect(basis("section")).toHaveAccessibleName(c.title);
  expect(basis("section")).toHaveAttribute("data-phase", "review");
  expect(basis("quantity")).toHaveAttribute("data-grade", "founderReviewed");
  expect(basis("cost")).toHaveAttribute("data-grade", "assumption");
  expect(basis("evidence")).toHaveTextContent(c.evidence);
  expect(find("decision-basis-outcome")).not.toBeInTheDocument();
  expect(basis("section").outerHTML).not.toMatch(/731|583|95\.25|216\.43/);
  click("begin-practice");
  expect(hiddenBasis()).not.toBeInTheDocument();
  finish("handedOver", "unpaid");
  expect(basis("section")).toHaveAttribute("data-phase", "receipt");
  expect(basis("cost")).toHaveTextContent(c.cost.assumption);
  expect(basis("outcome")).toHaveTextContent(c.outcomes.unsettled);
  expect(basis("evidence")).toHaveAttribute("data-grade", "noneAdmitted");
  expect(basis("condition")).toHaveTextContent(c.conditions.payment);
  const paperWord = { en: "paper rehearsal", te: "కాగితం మీద", hi: "कागज़ पर" }[locale];
  expect(basis("condition")).toHaveTextContent(paperWord);
  expect(basis("condition").querySelector("a,button,input,form")).toBeNull();
  expect(basis("section").outerHTML).not.toMatch(/731|583|95\.25|216\.43/);
  expect(fetch).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});

test("cancellation does not carry the cost, and Hide and edit/undo cannot resurrect the old outcome", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  review();
  click("begin-practice");
  finish("buyerCancelled");
  const older = get("receipt").getAttribute("data-case-revision");
  expect(basis("outcome")).toHaveAttribute("data-grade", "cancelled");
  expect(basis("cost")).toHaveAttribute("data-grade", "notApplied");
  expect(find("scenario-cash")).not.toBeInTheDocument();
  click("amounts-visibility");
  expect(hiddenBasis()).not.toBeInTheDocument();
  expect(get("masked-outcome")).toHaveTextContent("cancelled");
  expect(get("route").outerHTML).not.toMatch(/731|583|95\.25|216\.43/);
  click("amounts-visibility");
  expect(basis("outcome")).toHaveAttribute("data-grade", "cancelled");
  click("edit");
  expect(hiddenBasis()).not.toBeInTheDocument();
  write("quantity", "3");
  write("quantity", "2");
  click("review-offer");
  expect(get("accepted").getAttribute("data-case-revision")).not.toBe(older);
  expect(basis("section")).toHaveAttribute("data-phase", "review");
  expect(find("decision-basis-outcome")).not.toBeInTheDocument();
});

test("blocked resources, explicit decline without a handover, and a new recovery do not gain an outcome from an earlier plan", () => {
  const temporary = render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  review({ tool: true });
  expect(basis("condition")).toHaveTextContent(decisionBasisCopy.en.conditions.resource);
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
  temporary.unmount();

  const declined = render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  review({ minutes: "5" });
  click("decline-review");
  expect(get("receipt")).toBeVisible();
  expect(hiddenBasis()).not.toBeInTheDocument();
  declined.unmount();

  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  review();
  click("begin-practice");
  finish("notHandedOver");
  expect(basis("outcome")).toHaveAttribute("data-grade", "missed");
  click("recovery-toggle");
  click("recovery-timing");
  click("recovery-start");
  expect(hiddenBasis()).not.toBeInTheDocument();
  finish("handedOver", "unpaid");
  expect(basis("outcome")).toHaveAttribute("data-grade", "unsettled");
  expect(basis("cost")).toHaveAttribute("data-grade", "noSpend");
});

test("an exact smaller rehearsal shows its own new outcome and never keeps the former timing condition", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  review();
  click("begin-practice");
  finish("handedOver", "partial");
  const earlier = get("receipt").getAttribute("data-case-revision");
  click("timing-toggle");
  write("timing-agreed", "300");
  click("timing-collection-received");
  write("timing-received", "100");
  click("timing-sameBatch");
  write("timing-nextSpendDay", "2028-07-20");
  click("timing-available-yes");
  click("timing-confirm-other");
  write("timing-other", "50");
  click("timing-review");
  expect(basis("condition")).toHaveTextContent(decisionBasisCopy.en.conditions.nextSpendDay);
  click("alternative-open");
  write("alternative-quantity", "1");
  write("alternative-availableMinutes", "40");
  write("alternative-minutesPerUnit", "20");
  write("alternative-lotUpfront", "139.75");
  click("alternative-confirmLotUpfront");
  click("alternative-confirmSameDaySpendable");
  click("alternative-review");
  click("alternative-start");
  expect(hiddenBasis()).not.toBeInTheDocument();
  finish("handedOver", "unpaid");
  expect(get("receipt").getAttribute("data-case-revision")).not.toBe(earlier);
  expect(basis("condition")).toHaveTextContent(decisionBasisCopy.en.conditions.payment);
  expect(basis("condition")).not.toHaveTextContent(decisionBasisCopy.en.conditions.nextSpendDay);
  expect(basis("cost")).toHaveAttribute("data-grade", "assumption");
  expect(basis("evidence")).toHaveAttribute("data-grade", "noneAdmitted");
});
