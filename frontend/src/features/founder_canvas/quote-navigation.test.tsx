import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const noop = () => {};
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const trials = [
  { locale: "te", question: "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?", malformed: "౩3" },
  { locale: "hi", question: "आज का भाव क्या है?", malformed: "३3" },
  { locale: "en", question: "What are the local prices for a bundle of reed strips?", malformed: "two bundles" },
] as const satisfies ReadonlyArray<{ locale: CanvasLocale; question: string; malformed: string }>;

function start() {
  click("adult");
  click("begin");
  type("idea", "Make removable reed clips for fictional puppet sets");
}
function followPriceQuestion(question: string) {
  const disclosure = get("question-panel") as HTMLDetailsElement;
  disclosure.open = true;
  fireEvent(disclosure, new Event("toggle"));
  type("question-input", question);
  click("question-check");
  expect(get("question-result")).toHaveAttribute("data-kind", "localPriceUnavailable");
  expect(find("question-follow")).not.toBeInTheDocument();
  click("question-price-buy");
  expect(get("question-follow")).toHaveAttribute("data-practice", "writtenQuoteTerms");
  click("question-follow");
}
function fillQuoteScope(side: "request" | "offer", qty: string) {
  for (const [field, value] of Object.entries({
    item: "Imaginary reel joint", spec: "Paper and removable", unit: "piece", quantity: qty, delivery: "Sample Market",
  })) type("written-quote-" + side + "-" + field, value);
  click("written-quote-continue");
}

test.each(trials)("a buying quote avoids the estimate quantity gate without copying scope or changing estimate state ($locale)", row => {
  render(<FounderCanvasView locale={row.locale} hideAmounts={false} onExit={noop} />);
  start();
  followPriceQuestion(row.question);
  expect(get("question-trial-cue")).toHaveAttribute("data-practice", "writtenQuoteTerms");

  // The guided shortcut still requires authored trial wording.
  click("next-quote");
  expect(get("trial")).toHaveFocus();
  expect(find("written-quote-form")).not.toBeInTheDocument();
  type("trial", "Clip one spare reed to a cardboard stage");
  type("unit", "Puppet bundles");
  type("qty", row.malformed);
  click("next-cost");
  expect(get("qty")).toHaveValue(row.malformed);
  expect(get("qty")).toHaveAttribute("aria-invalid", "true");
  expect(get("qty")).toHaveFocus();
  expect(find("written-quote-form")).not.toBeInTheDocument();

  click("next-quote");
  expect(get("quote-only")).toBeVisible();
  const form = get("written-quote-form");
  expect(form).toHaveAttribute("data-stage", "request");
  expect(form.parentElement?.closest("form")).toBeNull();
  for (const field of ["item", "spec", "unit", "quantity", "delivery"]) {
    expect(get("written-quote-request-" + field)).toHaveValue("");
  }
  expect(find("estimate-result")).not.toBeInTheDocument();

  fillQuoteScope("request", "3");
  fillQuoteScope("offer", "3");
  type("written-quote-terms-asOf", "2032-02-29");
  type("written-quote-terms-issued", "2032-02-28");
  type("written-quote-terms-validThrough", "2032-02-29");
  type("written-quote-terms-basis", "wholeLot");
  type("written-quote-terms-price", "9.01");
  type("written-quote-terms-tax", "included");
  type("written-quote-terms-freight", "additional");
  type("written-quote-terms-freightAmount", "0");
  click("written-quote-continue");
  expect(get("written-quote-total")).toHaveAttribute("data-paise", "901");
  click("quote-only-back");
  expect(find("written-quote-form")).not.toBeInTheDocument();
  expect(get("qty")).toHaveValue(row.malformed);
  expect(get("unit")).toHaveValue("Puppet bundles");
  click("next-cost");
  expect(get("qty")).toHaveAttribute("aria-invalid", "true");
  click("next-review");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
  expect(get("plan-review-view")).not.toHaveTextContent("9.01");
});

test("manual Trial still reaches the existing collapsed quote via Costs, not an extra default action", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  click("next-trial");
  type("trial", "Draw a sample clip");
  expect(find("next-quote")).not.toBeInTheDocument();
  click("next-cost");
  expect(get("written-quote-panel")).not.toHaveAttribute("open");
  expect(find("written-quote-form")).not.toBeInTheDocument();
  const panel = get("written-quote-panel") as HTMLDetailsElement;
  panel.open = true;
  fireEvent(panel, new Event("toggle"));
  expect(get("written-quote-form")).toHaveAttribute("data-stage", "request");
});

test("masking retires the quote-only form and its choice; the next independently opened quote starts blank", () => {
  const { rerender } = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  followPriceQuestion(trials[2].question);
  type("trial", "Draw a sample clip");
  click("next-quote");
  type("written-quote-request-item", "Old fictional scope");
  rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
  expect(find("written-quote-form")).not.toBeInTheDocument();
  rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  expect(get("trial")).toHaveValue("Draw a sample clip");
  expect(find("next-quote")).not.toBeInTheDocument();
  click("edit-idea");
  followPriceQuestion(trials[2].question);
  click("next-quote");
  expect(get("written-quote-request-item")).toHaveValue("");
});
