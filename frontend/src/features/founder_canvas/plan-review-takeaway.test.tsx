import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { fieldChecklistCopy } from "./plan-review-takeaway";
import { planReviewCopy } from "./plan-review-copy";
import type { CanvasLocale } from "./model";

let outbound: ReturnType<typeof vi.fn>;
beforeEach(() => {
  outbound = vi.fn().mockRejectedValue(new Error("No network in the local checklist"));
  vi.stubGlobal("fetch", outbound);
});
afterEach(() => {
  try { expect(outbound).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); }
});

const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const noop = () => {};
const idea = "Pretend hinge repair at the paper fair";
const trial = "Show how the paper hinge slides";
const buyer = "Fictional morning basket makers";
const oldArea = "Make-believe West Steps";
const watched = "Practise noticing the paper seam";
const signal = "Someone notices the ₹47 paper hinge";
const question = "How do I find my first customer?";
const locales: CanvasLocale[] = ["te", "hi", "en"];

function start(knownBuyer = true) {
  click("adult"); click("begin");
  type("idea", idea);
  if (knownBuyer) type("buyer", buyer);
  type("sell", oldArea);
  click("next-trial"); type("trial", trial); click("next-review");
}

function reviewCustomer(choice?: "pause" | "notSure") {
  click("plan-review-customer");
  type("customer-watch", watched);
  type("customer-signal", signal);
  click("customer-review");
  if (choice) click("customer-decision-" + choice);
  click("customer-back"); click("next-review");
}

function openChecklist() {
  const opener = get("field-checklist-toggle");
  expect(opener).toHaveAttribute("aria-expanded", "false");
  expect(find("field-checklist-items")).not.toBeInTheDocument();
  opener.focus();
  click("field-checklist-toggle");
  expect(opener).toHaveAttribute("aria-expanded", "true");
  expect(opener).toHaveFocus();
}

test.each(locales)("a reviewed %s trial has an optional local checklist with only fixed text", locale => {
  const props = { locale, onExit: noop };
  const canvas = render(<FounderCanvasView {...props} hideAmounts={false} />);
  start();
  expect(find("field-checklist")).not.toBeInTheDocument();
  expect(get("plan-review-next")).toHaveTextContent(planReviewCopy[locale].pickSignal);
  reviewCustomer();
  expect(get("plan-review-next")).toHaveAttribute("data-next", "watchSignal");
  expect(get("plan-review-signal-text").textContent).toBe(signal);
  expect(get("field-checklist-toggle")).toHaveTextContent(fieldChecklistCopy[locale].title);
  openChecklist();

  const card = get("field-checklist");
  expect(within(card).getAllByRole("listitem").map(item => item.textContent))
    .toEqual(fieldChecklistCopy[locale].steps.map(([label, prompt]) => label + ": " + prompt));
  expect(card.querySelector("a, input, textarea, select, output, [data-paise]")).toBeNull();
  expect(within(card).getAllByRole("button")).toHaveLength(1);
  expect(card).not.toHaveTextContent(/[₹\p{Nd}]/u);
  for (const privateField of [idea, trial, buyer, oldArea, watched, signal]) expect(card).not.toHaveTextContent(privateField);

  canvas.rerender(<FounderCanvasView {...props} hideAmounts />);
  expect(get("plan-review-hidden")).toBeVisible();
  expect(find("field-checklist")).not.toBeInTheDocument();
  canvas.rerender(<FounderCanvasView {...props} hideAmounts={false} />);
  expect(get("field-checklist-toggle")).toHaveAttribute("aria-expanded", "false");
  expect(find("field-checklist-items")).not.toBeInTheDocument();

  openChecklist(); click("reset");
  expect(find("field-checklist")).not.toBeInTheDocument();
  start(false);
  expect(get("plan-review-next")).toHaveTextContent(planReviewCopy[locale].pickBuyer);
  expect(find("field-checklist")).not.toBeInTheDocument();
});

test.each(["pause", "notSure"] as const)("explicit %s does not offer field practice", choice => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start(); reviewCustomer();
  openChecklist();
  click("plan-review-customer");
  click("customer-decision-" + choice);
  click("customer-back"); click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", choice);
  expect(find("field-checklist")).not.toBeInTheDocument();
});

test("questions neither unlock nor restore the open checklist, and selling-area edits require a new review", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  click("plan-review-edit-idea"); click("question-open");
  fireEvent(get("question-panel"), new Event("toggle"));
  type("question-input", question); click("question-check");
  click("question-goal-open"); click("question-goal-ownFirstBuyer"); click("question-follow");
  click("next-review");
  expect(find("field-checklist")).not.toBeInTheDocument();
  reviewCustomer(); openChecklist();

  click("plan-review-edit-idea");
  expect(find("field-checklist")).not.toBeInTheDocument();
  click("question-open"); type("question-input", "How can I find my first customer?");
  click("question-check");
  expect(find("field-checklist")).not.toBeInTheDocument();
  click("next-trial"); click("next-review");
  // Questions are independent of the still-current review, but never reopen the panel.
  expect(get("field-checklist-toggle")).toHaveAttribute("aria-expanded", "false");
  openChecklist();

  click("plan-review-edit-idea");
  type("sell", "Pretend Market Bridge");
  click("next-trial"); click("next-review");
  expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "review-again");
  expect(find("field-checklist")).not.toBeInTheDocument();
  click("plan-review-customer");
  expect(get("customer-signal")).toHaveValue(signal);
  click("customer-review"); click("customer-back"); click("next-review");
  expect(get("field-checklist-toggle")).toHaveAttribute("aria-expanded", "false");
});
