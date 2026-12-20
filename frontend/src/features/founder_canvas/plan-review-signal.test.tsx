import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { firstCustomerCopy } from "./customer-copy";
import { planReviewCopy } from "./plan-review-copy";
import { planReviewSignalCopy } from "./plan-review-signal-copy";

afterEach(cleanup);
const get = (key: string) => screen.getByTestId("founder-canvas-" + key);
const find = (key: string) => screen.queryByTestId("founder-canvas-" + key);
const click = (key: string) => fireEvent.click(get(key));
const type = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const noop = () => {};
const signal = "One fictional visitor points at the ₹47 sketch";
function start() {
  click("adult");
  click("begin");
  type("idea", "A fictional trial for a bag handle repair");
  type("buyer", "Imaginary weekday visitors");
  type("sell", "Fictional West Steps");
  click("next-trial");
  type("trial", "Sketch how the handle attaches");
  click("next-review");
}
function makeStale(choice: "pause" | "notSure" | null) {
  click("plan-review-customer");
  type("customer-watch", "Whether they understand where to pick up");
  type("customer-signal", signal);
  click("customer-review");
  if (choice) click("customer-decision-" + choice);
  click("customer-back");
  click("next-review");
  expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "reviewed");
  expect(get("plan-review-signal-text").textContent).toBe(signal);
  click("plan-review-edit-idea");
  type("sell", "Fictional Market Bridge");
  click("next-trial");
  click("next-review");
}

test.each([["te", "pause"], ["hi", null], ["en", "notSure"]] as const)(
  "Plan Review distinguishes absent, retained for review and reviewed (%s)", (locale, choice) => {
    render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      start();
      expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "not-reviewed");
      expect(get("plan-review-signal")).toHaveTextContent(planReviewCopy[locale].noSignal);
      makeStale(choice);
      const pending = planReviewSignalCopy[locale];
      expect(get("plan-review-view")).toHaveTextContent(pending.label);
      expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "review-again");
      expect(get("plan-review-signal")).toHaveTextContent(pending.status);
      expect(get("plan-review-signal")).not.toHaveTextContent(planReviewCopy[locale].noSignal);
      expect(get("plan-review-view")).not.toHaveTextContent("₹47");
      expect(find("plan-review-signal-text")).not.toBeInTheDocument();
      expect(get("plan-review-next")).not.toHaveTextContent(planReviewCopy[locale].watchSignal);
      if (choice) {
        expect(get("plan-review-next")).toHaveAttribute("data-next", choice);
        expect(get("plan-review-next")).toHaveTextContent(firstCustomerCopy[locale][choice + "Next" as "pauseNext" | "notSureNext"]);
        expect(get("plan-review-next")).not.toHaveTextContent(pending.next);
      } else {
        expect(get("plan-review-next")).toHaveTextContent(pending.next);
        expect(get("plan-review-next")).not.toHaveTextContent(planReviewCopy[locale].pickSignal);
      }
      expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");

      click("plan-review-customer");
      expect(get("customer-signal")).toHaveValue(signal);
      expect(find("customer-result")).not.toBeInTheDocument();
      click("customer-review");
      click("customer-back");
      click("next-review");
      expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "reviewed");
      expect(get("plan-review-signal-text").textContent).toBe(signal);
      expect(get("plan-review-next")).toHaveAttribute("data-next", choice ?? "watchSignal");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  },
);

test("Hide Amounts does not reveal saved wording, pending readiness, or Pause", () => {
  const mounted = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  makeStale("pause");
  expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "review-again");
  mounted.rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
  expect(get("plan-review-hidden")).toBeVisible();
  expect(get("plan-review-signal")).not.toHaveAttribute("data-signal-state", "review-again");
  expect(get("plan-review-view")).not.toHaveTextContent("₹47");
  expect(get("plan-review-view")).not.toHaveTextContent(planReviewSignalCopy.en.status);
  expect(get("plan-review-next")).not.toHaveAttribute("data-next", "pause");
  mounted.rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  expect(get("plan-review-signal")).toHaveAttribute("data-signal-state", "review-again");
  expect(get("plan-review-next")).not.toHaveAttribute("data-next", "pause");
});
