import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { businessQuestionCopy } from "./business-question-copy";
import type { CanvasLocale } from "./model";

const fixture = [
  "  avunu, but budget ledu  ",
  "nahi, abhi loan nahi chahiye",
  "How do I find my first customer? Kadhu, I mean the customer who already ordered.",
] as const;
const noFetch = vi.fn(() => Promise.reject(new Error("No network in typed Founder Canvas")));
const noop = () => {};
const id = (x: string) => "founder-canvas-" + x;
const get = (x: string) => screen.getByTestId(id(x));
const absent = (x: string) => expect(screen.queryByTestId(id(x))).not.toBeInTheDocument();
const click = (x: string) => fireEvent.click(get(x));
const type = (x: string, value: string) => fireEvent.change(get(x), { target: { value } });
const check = (question: string) => { type("question-input", question); click("question-check"); };
const noStep = () => ["trial", "customer-view", "question-trial-cue", "estimate-result", "question-policy-verification", "question-price-roles"].forEach(absent);

beforeEach(() => {
  vi.stubGlobal("fetch", noFetch);
  vi.spyOn(Storage.prototype, "setItem");
  noFetch.mockClear();
});
afterEach(() => {
  try {
    expect(noFetch).not.toHaveBeenCalled();
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
  } finally { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); }
});

test.each(["en", "te", "hi"] as const)("keeps correction text in the %s view with no guessed route", (locale: CanvasLocale) => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  click("adult");
  click("begin");
  const questionPanel = get("question-panel") as HTMLDetailsElement;
  questionPanel.open = true;
  fireEvent(questionPanel, new Event("toggle"));
  for (const withIdea of [false, true]) {
    if (withIdea) type("idea", "Fictional bicycle repair");
    for (const text of fixture) {
      check(text);
      expect(get("view")).toHaveAttribute("lang", locale);
      expect(get("question-input")).toHaveValue(text);
      expect(get("question-accepted").textContent).toBe(text);
      const result = get("question-result");
      expect(result).toHaveFocus();
      expect(result).toHaveAttribute("data-kind", "cannotAnswerOffline");
      expect(result).toHaveAttribute("data-reason", "otherDecision");
      expect(result).toHaveTextContent(businessQuestionCopy[locale].unknown);
      absent("question-follow");
      absent("question-add-idea");
      noStep();
    }
  }

  check("How do I apply for a loan for this business?");
  expect(get("question-result")).toHaveAttribute("data-reason", "evidence");
  absent("question-follow");
  check("Avunu, but budget ledu. What are the startup costs?");
  expect(get("question-follow")).toHaveAttribute("data-practice", "assumptionEstimate");
  noStep();
  check("Naa modati customer ela dorukutadu?");
  expect(get("question-goal-open")).toBeInTheDocument();
  absent("question-follow");
  noStep();
});
