import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import type { CanvasLocale } from "./model";
import { postTestLearningCopy } from "./plan-review-learning";

afterEach(cleanup);
const get = (key: string) => screen.getByTestId("founder-canvas-" + key);
const find = (key: string) => screen.queryByTestId("founder-canvas-" + key);
const click = (key: string) => fireEvent.click(get(key));
const type = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const noop = () => {};
const locales: CanvasLocale[] = ["te", "hi", "en"];
const seeds = {
  te: { idea: "కూరగాయల చిన్న బుట్ట అమ్మాలి", trial: "చిన్న బుట్ట ఎలా ఉంటుందో కాగితం మీద గీస్తాను" },
  hi: { idea: "पुराने छातों के हत्थे ठीक करने हैं", trial: "एक हत्थे की मरम्मत कागज़ पर दिखाऊँ" },
  en: { idea: "Try a jacket button repair service", trial: "Show one illustrated button repair on scrap paper" },
} as const;
const planNote = "Unique fictional wording, not an observation";
function trial(locale: CanvasLocale) {
  click("adult");
  click("begin");
  type("idea", seeds[locale].idea);
  type("buyer", "Fictional adult visitors");
  type("sell", "Fictional Green Market");
  click("next-trial");
  type("trial", seeds[locale].trial);
}
function reviewTrial() {
  click("next-customer");
  type("customer-watch", "Where someone pauses in the drawing");
  type("customer-signal", planNote);
  click("customer-review");
  expect(get("customer-result-signal")).toHaveTextContent(planNote);
  click("customer-back");
  click("next-review");
}
function observeStore(store: Storage) {
  return vi.spyOn(Object.hasOwn(store, "setItem") ? store : Object.getPrototypeOf(store) as Storage, "setItem");
}

test.each(locales)("asks what was learned outside practice without recording evidence or routing elsewhere (%s)", locale => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  trial(locale);
  click("next-review");
  expect(find("learning")).not.toBeInTheDocument();
  click("plan-review-edit-trial");
  reviewTrial();
  const checkout = get("learning");
  const copy = postTestLearningCopy[locale];
  expect(get("field-checklist-toggle")).toHaveAttribute("aria-expanded", "false");
  expect(get("learning-toggle")).toHaveAttribute("aria-expanded", "false");
  expect(find("learning-oneChange")).not.toBeInTheDocument();
  expect(find("learning-next")).not.toBeInTheDocument();

  const local = observeStore(window.localStorage);
  const session = observeStore(window.sessionStorage);
  const outbound = vi.spyOn(globalThis, "fetch");
  try {
    click("learning-toggle");
    expect(get("learning-toggle")).toHaveAttribute("aria-expanded", "true");
    expect(get("field-checklist-toggle")).toHaveAttribute("aria-expanded", "false");
    expect(within(checkout).getByRole("group", { name: copy.prompt })).toHaveTextContent(copy.boundary);
    expect(checkout).not.toHaveTextContent(planNote);
    expect(checkout.querySelector("textarea, input:not([type=radio]), a, form, [data-practice], [data-paise]")).toBeNull();
    expect(get("learning-oneChange")).not.toBeChecked();
    expect(get("learning-notEnough")).not.toBeChecked();
    expect(find("learning-next")).not.toBeInTheDocument();

    click("learning-oneChange");
    expect(get("learning-oneChange")).toBeChecked();
    expect(get("learning-next")).toHaveTextContent(copy.changeSketch);
    expect(get("learning-next").parentElement).toHaveAttribute("aria-live", "polite");
    expect(get("plan-review-next")).toHaveAttribute("data-next", "watchSignal");
    expect(get("plan-review-signal-text")).toHaveTextContent(planNote);
    expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");

    click("learning-notEnough");
    expect(get("learning-oneChange")).not.toBeChecked();
    expect(get("learning-notEnough")).toBeChecked();
    expect(get("learning-next")).toHaveTextContent(copy.chooseOneSignal);
    expect(get("learning-next")).not.toHaveTextContent(copy.changeSketch);
    expect(find("customer-decision-result")).not.toBeInTheDocument();
    for (const item of ["setup", "estimate-result", "written-quote-panel", "trial"]) expect(find(item)).not.toBeInTheDocument();

    click("learning-toggle");
    expect(find("learning-next")).not.toBeInTheDocument();
    click("learning-toggle");
    expect(get("learning-oneChange")).not.toBeChecked();
    expect(get("learning-notEnough")).not.toBeChecked();
    expect(outbound).not.toHaveBeenCalled();
    expect(local).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
  } finally {
    outbound.mockRestore();
    session.mockRestore();
    local.mockRestore();
  }
});

test("mask, same-trial navigation, accepted scope changes and Reset do not retain a choice", () => {
  const mounted = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  trial("en");
  reviewTrial();
  click("learning-toggle");
  click("learning-oneChange");
  mounted.rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
  expect(find("learning")).not.toBeInTheDocument();
  mounted.rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  expect(get("learning-toggle")).toHaveAttribute("aria-expanded", "false");

  click("learning-toggle");
  click("learning-notEnough");
  click("plan-review-edit-trial");
  click("next-review");
  expect(get("learning-toggle")).toHaveAttribute("aria-expanded", "false");
  expect(find("learning-next")).not.toBeInTheDocument();

  click("plan-review-edit-idea");
  type("sell", "Fictional Hill Market");
  click("next-trial");
  click("next-review");
  expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "review-again");
  expect(find("learning")).not.toBeInTheDocument();
  click("plan-review-customer");
  click("customer-review");
  click("customer-back");
  click("next-review");
  expect(get("learning-toggle")).toHaveAttribute("aria-expanded", "false");
  click("learning-toggle");
  expect(get("learning-oneChange")).not.toBeChecked();
  expect(get("learning-notEnough")).not.toBeChecked();

  click("learning-oneChange");
  click("reset");
  expect(find("learning")).not.toBeInTheDocument();
  expect(get("adult")).not.toBeChecked();
});

test.each(["pause", "notSure"] as const)("does not override an existing %s decision", decision => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  trial("en");
  reviewTrial();
  click("learning-toggle");
  click("learning-oneChange");
  click("plan-review-customer");
  click("customer-decision-" + decision);
  click("customer-back");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", decision);
  expect(find("learning")).not.toBeInTheDocument();
});
