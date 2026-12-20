import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { firstCustomerCopy } from "./customer-copy";
import { planReviewCopy } from "./plan-review-copy";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const get = (id: string) => screen.getByTestId("founder-canvas-" + id);
const find = (id: string) => screen.queryByTestId("founder-canvas-" + id);
const click = (id: string) => fireEvent.click(get(id));
const type = (id: string, value: string) => fireEvent.change(get(id), { target: { value } });
const noop = () => {};
const startTrial = () => {
  click("adult");
  click("begin");
  type("idea", "Rehearse a made-up binder repair");
  click("next-trial");
  type("trial", "Show a sample binder hinge");
};
function reviewCustomer() {
  click("next-customer");
  expect(find("customer-decision")).not.toBeInTheDocument();
  type("customer-buyer", "Fictional adult binder makers");
  type("customer-watch", "Where they pause at the hinge");
  type("customer-signal", "Someone describes where the hinge bends");
  click("customer-review");
}

test.each<CanvasLocale>(["te", "hi", "en"])("reviewed customer card has optional choices and honest focus in %s", locale => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  startTrial();
  click("next-cost");
  type("setup", "0");
  click("calculate");
  expect(get("estimate-result")).toHaveAttribute("data-status", "unknown");
  click("edit-trial"); // Existing Back clears the entered amount, not the progress label.
  reviewCustomer();
  expect(within(get("customer-result")).getByRole("heading", { level: 2 })).toHaveFocus();
  expect(screen.getAllByTestId("founder-canvas-customer-no-spend")).toHaveLength(1);
  expect(within(get("customer-no-spend")).getByRole("heading", { level: 3 })).toHaveTextContent(firstCustomerCopy[locale].noSpendTitle);
  expect(get("customer-decision-notSure")).toHaveAttribute("aria-pressed", "false");
  expect(get("customer-decision-pause")).toHaveAttribute("aria-pressed", "false");
  expect(find("customer-decision-result")).not.toBeInTheDocument();
  click("customer-back");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "watchSignal");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "incomplete");
  expect(get("plan-review-estimate")).toBeEnabled();
  click("plan-review-customer");
  click("customer-decision-notSure");
  expect(get("customer-decision-notSure")).toHaveAttribute("aria-pressed", "true");
  expect(get("customer-decision-result")).toHaveAttribute("data-decision", "notSure");
  expect(get("customer-decision-result")).toHaveFocus();
  const unsure = get("customer-decision-result").textContent;
  expect(unsure).toBeTruthy();
  click("customer-back");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "notSure");
  expect(get("plan-review-next")).toHaveTextContent(unsure ?? "");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "incomplete");
  expect(get("plan-review-estimate")).toBeEnabled();

  click("plan-review-customer");
  click("customer-decision-pause");
  expect(get("customer-decision-notSure")).toHaveAttribute("aria-pressed", "false");
  expect(get("customer-decision-result")).toHaveAttribute("data-decision", "pause");
  expect(get("customer-decision-result")).toHaveFocus();
  const paused = get("customer-decision-result").textContent;
  expect(paused).not.toBe(unsure);
  click("customer-back");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pause");
  expect(get("plan-review-next")).toHaveTextContent(paused ?? "");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "incomplete");
  expect(get("plan-review-estimate")).toBeEnabled();

  click("plan-review-customer");
  click("customer-edit");
  expect(find("customer-decision")).not.toBeInTheDocument();
  expect(get("customer-show")).toHaveFocus();
  expect(get("customer-show")).toHaveValue("Show a sample binder hinge");
  click("customer-review");
  expect(find("customer-decision-result")).not.toBeInTheDocument();
  expect(get("customer-decision-pause")).toHaveAttribute("aria-pressed", "false");
});

test("mask actively drops the choice and a selling-area edit/undo preserves the plan without reviving it", () => {
  const { rerender } = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  startTrial();
  click("edit-idea");
  type("sell", "Fictional Paper Market");
  click("next-trial");
  reviewCustomer();
  click("customer-decision-pause");
  rerender(<FounderCanvasView locale="en" hideAmounts={true} onExit={noop} />);
  expect(find("customer-decision")).not.toBeInTheDocument();
  expect(find("customer-decision-result")).not.toBeInTheDocument();
  rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  expect(find("customer-decision-result")).not.toBeInTheDocument();
  expect(get("customer-decision-pause")).toHaveAttribute("aria-pressed", "false");

  click("customer-decision-notSure");
  click("customer-back");
  click("edit-idea");
  type("sell", "Another fictional market");
  type("sell", "Fictional Paper Market");
  click("next-trial");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "watchSignal");
  expect(get("plan-review-signal-text")).toHaveTextContent("Someone describes where the hinge bends");
  expect(get("plan-review-view")).not.toHaveTextContent("Fictional Paper Market");
  click("plan-review-customer");
  expect(find("customer-decision-result")).not.toBeInTheDocument();
});

test("reset and unmount discard the transient choice", () => {
  const onExit = vi.fn();
  const { unmount } = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={onExit} />);
  startTrial();
  reviewCustomer();
  click("customer-decision-pause");
  click("reset");
  expect(get("adult")).not.toBeChecked();
  expect(find("customer-decision-result")).not.toBeInTheDocument();
  startTrial();
  reviewCustomer();
  click("customer-decision-notSure");
  click("exit");
  expect(onExit).toHaveBeenCalledOnce();
  unmount();
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  startTrial();
  reviewCustomer();
  expect(find("customer-decision-result")).not.toBeInTheDocument();
});

test("pause leaves the already-entered progress accessible without retaining literal amounts across Costs Back", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  startTrial();
  type("qty", "2");
  click("next-cost");
  type("setup", "0");
  type("perUnit", "7.53");
  click("calculate");
  expect(get("estimate-result")).toHaveAttribute("data-status", "complete");
  expect(get("estimate-result")).toHaveTextContent("15.06");
  click("edit-trial");
  reviewCustomer();
  click("customer-decision-pause");
  click("customer-back");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pause");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "entered");
  expect(get("plan-review-view")).not.toHaveTextContent("15.06");
  click("plan-review-estimate");
  expect(get("setup")).toHaveValue("");
  expect(get("perUnit")).toHaveValue("");
});

test.each<CanvasLocale>(["te", "hi", "en"])("an incomplete estimate never interrupts the founder's next action in %s", locale => {
  const c = planReviewCopy[locale];
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  startTrial();
  click("next-cost");
  type("setup", "0");
  click("calculate");
  click("edit-trial");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pickBuyer");
  expect(get("plan-review-next")).toHaveTextContent(c.pickBuyer);
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "incomplete");
  expect(get("plan-review-estimate")).toBeEnabled();

  click("plan-review-edit-idea");
  type("buyer", "Fictional adult binder makers");
  click("next-trial");
  // Confirming the edited trial may reset the cost status. Make it incomplete again.
  type("trial", "Show a sample binder hinge");
  click("next-cost");
  click("calculate");
  click("edit-trial");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pickSignal");
  expect(get("plan-review-next")).toHaveTextContent(c.pickSignal);
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "incomplete");
  click("plan-review-skip");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "skipped");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pickSignal");
  click("plan-review-estimate");
  expect(get("setup")).toHaveValue("");
});

test.each<CanvasLocale>(["te", "hi", "en"])("solo rehearsal is available before a buyer is known in %s", locale => {
  const c = firstCustomerCopy[locale];
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  startTrial();
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pickBuyer");
  click("plan-review-customer");
  const buyer = get("customer-buyer");
  expect(buyer).toHaveValue("");
  expect(buyer).toHaveAttribute("aria-required", "true");
  expect(screen.getAllByTestId("founder-canvas-customer-no-spend")).toHaveLength(1);
  expect(within(get("customer-no-spend")).getByRole("heading", { level: 2 })).toHaveTextContent(c.noSpendTitle);
  expect(get("customer-no-spend")).toHaveTextContent(c.noSpend);
  expect(find("customer-result")).not.toBeInTheDocument();
  expect(find("customer-decision")).not.toBeInTheDocument();

  click("customer-review"); // The actual reviewed plan still needs a buyer.
  expect(buyer).toHaveFocus();
  expect(buyer).toHaveAttribute("aria-invalid", "true");
  expect(find("customer-result")).not.toBeInTheDocument();
  expect(get("customer-no-spend")).toBeVisible();
  click("customer-back");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pickBuyer");
  expect(get("plan-review-signal")).toHaveAttribute("data-status", "not-reviewed");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
});
