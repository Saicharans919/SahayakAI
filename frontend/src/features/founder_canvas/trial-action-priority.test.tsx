import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import { canvasCopy } from "./copy";
import { businessQuestionCopy } from "./business-question-copy";
import { planReviewCopy } from "./plan-review-copy";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const onExit = () => {};
const locales: CanvasLocale[] = ["te", "hi", "en"];

const labels = {
  te: "మీరు రాసిన ప్లాన్ చూడండి",
  hi: "अपनी छोटी कोशिश की योजना देखें",
  en: "Review this trial",
} as const;
const trials = {
  te: { idea: "గొడుగులు బాగు చేయడం", trial: "ఒక గొడుగు ఎలా బాగు చేస్తానో కాగితం మీద రాస్తాను" },
  hi: { idea: "छाते ठीक करना", trial: "एक छाता ठीक करने के कदम कागज़ पर लिखूँगा" },
  en: { idea: "Try repairing umbrellas", trial: "Sketch how to repair one umbrella on paper" },
} as const;
function openIdea(idea: string) {
  click("adult");
  click("begin");
  type("idea", idea);
}
function openTrial(locale: CanvasLocale) {
  openIdea(trials[locale].idea);
  click("next-trial");
}
function trialForm() {
  const form = get("trial").closest("form");
  if (!form) throw new Error("Expected the trial form");
  return form;
}
function noMoneyStep() {
  for (const part of ["setup", "perUnit", "estimate-result", "written-quote-panel", "quote-only"]) {
    expect(find(part)).not.toBeInTheDocument();
  }
}

test.each(locales)("%s: the default submit reviews the no-spend trial; costs are optional", locale => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={onExit} />);
  openTrial(locale);
  expect(get("trial")).toHaveValue("");
  expect(get("unit")).toHaveValue("");
  expect(get("qty")).toHaveValue("");
  type("trial", trials[locale].trial);

  const form = trialForm();
  const review = within(form).getByRole("button", { name: labels[locale] });
  expect(review).toBe(get("next-review"));
  expect(review).toHaveAttribute("type", "submit");
  expect(review).toHaveClass("bg-primarySoft");
  expect(within(form).getAllByRole("button").filter(button => button.getAttribute("type") === "submit")).toEqual([review]);
  const estimate = within(form).getByRole("button", { name: canvasCopy[locale].estimate });
  expect(estimate).toBe(get("next-cost"));
  expect(estimate).toHaveAttribute("type", "button");
  expect(estimate).not.toHaveClass("bg-primarySoft");
  expect(find("next-quote")).not.toBeInTheDocument();

  // Exercise the native form submit contract rather than assuming an estimate click.
  fireEvent.submit(form);
  expect(screen.getByRole("heading", { level: 1, name: planReviewCopy[locale].title })).toHaveFocus();
  expect(get("plan-review-trial")).toHaveTextContent(trials[locale].trial);
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
  expect(get("plan-review-cost-status")).toHaveTextContent(planReviewCopy[locale].notStarted);
  noMoneyStep();
});

test("the default submit still checks for a valid founder-authored trial", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={onExit} />);
  openTrial("en");
  type("trial", "   ");
  click("next-review");
  expect(get("trial")).toHaveFocus();
  expect(get("trial")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByRole("alert")).toHaveTextContent(canvasCopy.en.missing);
  expect(find("plan-review-view")).not.toBeInTheDocument();
  noMoneyStep();
});

test("an explicit estimate checks unit and quantity but neither blocks a trial review", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={onExit} />);
  openTrial("en");
  type("trial", trials.en.trial);
  type("unit", "placeholder@example.invalid");
  click("next-cost");
  expect(get("unit")).toHaveFocus();
  expect(get("unit")).toHaveValue("");
  expect(screen.getByRole("alert")).toHaveTextContent(canvasCopy.en.private);
  noMoneyStep();

  type("unit", "umbrella");
  type("qty", "1.5");
  click("next-cost");
  expect(get("qty")).toHaveFocus();
  expect(screen.getByRole("alert")).toHaveTextContent(canvasCopy.en.wholeError);
  noMoneyStep();

  click("next-review");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
  noMoneyStep();
  click("plan-review-edit-trial");
  expect(get("qty")).toHaveValue("1.5");
  type("qty", "2");
  click("next-cost");
  expect(screen.getByRole("heading", { name: canvasCopy.en.estimateHead })).toHaveFocus();
  expect(get("setup")).toHaveValue("");
  expect(get("perUnit")).toHaveValue("");
  expect(find("estimate-result")).not.toBeInTheDocument();
  expect(get("written-quote-panel")).not.toHaveAttribute("open");
});

test("an explicit estimate question keeps its cue and the optional estimate remains reachable", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={onExit} />);
  openIdea(trials.en.idea);
  click("question-open");
  type("question-input", "What are the setup costs?");
  click("question-check");
  expect(get("question-follow")).toHaveAttribute("data-practice", "assumptionEstimate");
  click("question-follow");
  expect(get("question-trial-cue")).toHaveTextContent(businessQuestionCopy.en.trialEstimate);
  expect(get("trial")).toHaveValue("");
  noMoneyStep();
  type("trial", trials.en.trial);
  click("next-cost");
  expect(get("setup")).toBeInTheDocument();
  expect(find("estimate-result")).not.toBeInTheDocument();
});

test("Hide Amounts preserves a primary review without offering costs or echoing draft text there", () => {
  render(<FounderCanvasView locale="en" hideAmounts onExit={onExit} />);
  openTrial("en");
  type("trial", trials.en.trial);
  expect(get("next-review")).toHaveAttribute("type", "submit");
  expect(get("next-review")).toHaveClass("bg-primarySoft");
  expect(find("next-cost")).not.toBeInTheDocument();
  expect(find("next-quote")).not.toBeInTheDocument();
  click("next-review");
  expect(get("plan-review-hidden")).toBeVisible();
  expect(find("plan-review-trial")).not.toBeInTheDocument();
  expect(find("plan-review-estimate")).not.toBeInTheDocument();
  noMoneyStep();
});
