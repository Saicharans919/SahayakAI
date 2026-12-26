import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import { WrittenQuotePractice } from "./written-quote";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const canvas = (id: string) => screen.getByTestId("founder-canvas-" + id);
const quote = (id: string) => canvas("written-quote-" + id);
const absent = (id: string) => expect(screen.queryByTestId("founder-canvas-written-quote-" + id)).not.toBeInTheDocument();
const type = (node: HTMLElement, value: string) => fireEvent.change(node, { target: { value } });
const pick = (step: string) => fireEvent.click(quote(step));
const date = "2032-02-29";
const scope = { item: "Fictional paper joint", spec: "Blue and reversible", unit: "pack", delivery: "Imaginary Paper Market" };
const noop = () => {};

function editor(stage: string, side: string) {
  expect(quote("form")).toHaveAttribute("data-stage", stage);
  expect(quote("form")).toHaveAttribute("data-side", side);
}
function openQuote() {
  const details = quote("panel") as HTMLDetailsElement;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  expect(quote("form")).toHaveAttribute("data-mode", "single");
}
function enterScope(section: "request" | "offer", quantity: string, delivery = scope.delivery) {
  for (const [key, value] of Object.entries({ ...scope, quantity, delivery })) type(quote(section + "-" + key), value);
  pick("continue");
}
function fillTerms(which: "perUnit" | "wholeLot", price: string, validThrough = date) {
  type(quote("terms-issued"), "2032-02-28");
  type(quote("terms-validThrough"), validThrough);
  type(quote("terms-basis"), which);
  type(quote("terms-price"), price);
}
function noneCalculated() {
  absent("result"); absent("pair-result"); absent("pair-total-a"); absent("pair-total-b");
}
const localized = [
  { locale: "te", qty: "౩", rate: "౧౦.౦౧", lot: "౩౦.౦౫", changed: "౩౦.౦౬", extra: "౦.౦౨", zero: "౦" },
  { locale: "hi", qty: "३", rate: "१०.०१", lot: "३०.०५", changed: "३०.०६", extra: "०.०२", zero: "०" },
  { locale: "en", qty: "3", rate: "10.01", lot: "30.05", changed: "30.06", extra: "0.02", zero: "0" },
] as const satisfies ReadonlyArray<{ locale: CanvasLocale; qty: string; rate: string; lot: string; changed: string; extra: string; zero: string }>;

test.each(localized)("fictional pair shares date and scope; blocks unknown/expired and compares exact whole lots in $locale", row => {
  render(<WrittenQuotePractice locale={row.locale} />);
  openQuote();
  type(quote("request-item"), "A prior single-quote draft");
  pick("pair-start");
  expect(quote("form")).toHaveAttribute("data-mode", "pair");
  expect(quote("request-item")).toHaveValue("");
  editor("request", "common");
  enterScope("request", row.qty);
  editor("offer", "a");
  enterScope("offer", row.qty);
  editor("terms", "a");
  type(quote("terms-asOf"), date);
  fillTerms("perUnit", row.rate);
  type(quote("terms-tax"), "included");
  type(quote("terms-freight"), "additional");
  type(quote("terms-freightAmount"), row.extra);
  pick("continue");
  editor("offer", "b");
  noneCalculated();

  enterScope("offer", row.qty, "Different Imaginary Market");
  expect(quote("next-check")).toHaveAttribute("data-side", "b");
  expect(quote("next-check")).toHaveAttribute("data-field", "delivery");
  expect(quote("next-check")).toHaveAttribute("data-reason", "mismatch");
  expect(quote("offer-delivery")).toHaveFocus();
  noneCalculated();
  type(quote("offer-delivery"), scope.delivery);
  pick("continue");
  editor("terms", "b");
  absent("terms-asOf");
  expect(quote("common-asOf")).toHaveTextContent(date);

  fillTerms("wholeLot", row.lot, "2032-02-28");
  type(quote("terms-tax"), "additional");
  type(quote("terms-taxAmount"), row.zero);
  pick("continue");
  expect(quote("next-check")).toHaveAttribute("data-reason", "expired");
  expect(quote("next-check")).toHaveAttribute("data-side", "b");
  noneCalculated();
  type(quote("terms-validThrough"), date);
  pick("continue");
  expect(quote("next-check")).toHaveAttribute("data-field", "freight");
  expect(quote("next-check")).toHaveAttribute("data-reason", "chargeNeeded");
  noneCalculated();
  type(quote("terms-freight"), "included");
  pick("continue");
  expect(quote("pair-result")).toHaveAttribute("data-equal", "true");
  expect(quote("pair-result")).toHaveFocus();
  expect(quote("pair-total-a")).toHaveAttribute("data-paise", "3005");
  expect(quote("pair-total-b")).toHaveAttribute("data-paise", "3005");
  absent("result");

  type(quote("terms-price"), row.changed);
  noneCalculated();
  pick("continue");
  expect(quote("pair-result")).toHaveAttribute("data-equal", "false");
  expect(quote("pair-total-b")).toHaveAttribute("data-paise", "3006");
  pick("back");
  editor("offer", "b");
  noneCalculated();
  pick("back");
  editor("terms", "a");
  expect(quote("terms-asOf")).toHaveValue(date);
  expect(quote("terms-price")).toHaveValue(row.rate);
  pick("clear");
  expect(quote("form")).toHaveAttribute("data-mode", "single");
  expect(quote("request-item")).toHaveValue("");
  noneCalculated();
});

test("default single-quote calculation remains available without entering a second quote", () => {
  render(<WrittenQuotePractice locale="en" />);
  openQuote();
  enterScope("request", "3");
  enterScope("offer", "3");
  type(quote("terms-asOf"), date);
  fillTerms("wholeLot", "0");
  type(quote("terms-tax"), "included");
  type(quote("terms-freight"), "included");
  pick("continue");
  expect(quote("total")).toHaveAttribute("data-paise", "0");
  absent("pair-result");
});

test("the Canvas estimate stays independent; Trial edits, mask and reset remove the pair", () => {
  const { rerender } = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  fireEvent.click(canvas("adult"));
  fireEvent.click(canvas("begin"));
  type(canvas("idea"), "Try a made-up folding aid");
  fireEvent.click(canvas("next-trial"));
  type(canvas("trial"), "Show a small paper sample");
  type(canvas("qty"), "2");
  fireEvent.click(canvas("next-cost"));
  type(canvas("setup"), "1.01");
  type(canvas("perUnit"), "3");
  fireEvent.click(canvas("calculate"));
  expect(canvas("estimate-result")).toHaveTextContent("7.01");
  openQuote();
  pick("pair-start");
  enterScope("request", "2");
  enterScope("offer", "2");
  type(quote("terms-asOf"), date);
  fillTerms("perUnit", "4");
  type(quote("terms-tax"), "included");
  type(quote("terms-freight"), "included");
  pick("continue");
  enterScope("offer", "2");
  fillTerms("wholeLot", "8");
  type(quote("terms-tax"), "included");
  type(quote("terms-freight"), "included");
  pick("continue");
  expect(quote("pair-total-a")).toHaveAttribute("data-paise", "800");
  expect(canvas("estimate-result")).toHaveTextContent("7.01");
  expect(canvas("setup")).toHaveValue("1.01");
  expect(canvas("perUnit")).toHaveValue("3");

  fireEvent.click(canvas("edit-trial"));
  absent("panel");
  type(canvas("trial"), "Show a different made-up sample");
  fireEvent.click(canvas("next-cost"));
  openQuote();
  expect(quote("request-item")).toHaveValue("");
  pick("pair-start");
  type(quote("request-item"), "Another practice item");
  rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
  absent("panel");
  rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  fireEvent.click(canvas("next-cost"));
  openQuote();
  expect(quote("request-item")).toHaveValue("");
  pick("pair-start");
  fireEvent.click(canvas("reset"));
  absent("panel");
  expect(canvas("adult")).not.toBeChecked();
});
