import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const noop = () => {};
const get = (suffix: string) => screen.getByTestId("founder-canvas-" + suffix);
const find = (suffix: string) => screen.queryByTestId("founder-canvas-" + suffix);
const click = (suffix: string) => fireEvent.click(get(suffix));
const type = (suffix: string, value: string) => fireEvent.change(get(suffix), { target: { value } });
function start() {
  click("adult");
  click("begin");
  type("idea", "Try a made-up reel repair");
  click("next-trial");
  type("trial", "Show one working example");
}
const note = "  One hand tool and a short morning window.\nNo helper this time.  ";

test.each<CanvasLocale>(["te", "hi", "en"])("uses one accepted note only to frame Prepare, and note edit/undo revokes review in %s", locale => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  start();
  expect(get("capacity-context")).not.toHaveAttribute("open");
  click("capacity-open");
  type("capacity-note", note);
  click("next-operating");
  expect(get("operating-capacity-note").textContent).toBe(note);
  expect(get("operating-capacity-note")).toHaveClass("whitespace-pre-wrap");
  expect(get("operating-capacity-prepare")).toBeVisible();
  expect(get("operating-prepare")).toHaveValue("");
  expect(find("operating-result")).not.toBeInTheDocument();
  type("operating-prepare", "Check whether a tool fits the reel first.");
  click("operating-review");
  expect(get("operating-result")).toHaveAttribute("data-status", "self_reviewed");
  expect(get("operating-capacity-note").textContent).toBe(note);

  click("operating-back");
  click("next-review");
  expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "self_reviewed");
  expect(get("plan-review-view")).not.toHaveTextContent("No helper this time.");
  click("plan-review-edit-trial");
  click("capacity-open");
  expect(get("capacity-note")).toHaveValue(note);
  type("capacity-note", "There is no tool yet.");
  type("capacity-note", note);

  click("next-review");
  expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "unchecked");
  click("plan-review-operating");
  expect(find("operating-result")).not.toBeInTheDocument();
  expect(get("operating-prepare")).toHaveValue("Check whether a tool fits the reel first.");
  expect(get("operating-capacity-note").textContent).toBe(note);
});

test("an omitted or rejected note does not block the trial, and neither an estimate nor Customer sees it", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  click("next-operating");
  expect(find("operating-capacity-note")).not.toBeInTheDocument();
  click("operating-back");
  click("capacity-open");
  type("capacity-note", "example@\nexample.invalid");
  expect(get("capacity-note")).toHaveValue("");
  expect(get("capacity-issue")).toHaveAttribute("data-reason", "private");
  expect(get("capacity-context")).not.toHaveTextContent("example.invalid");
  click("next-operating");
  expect(find("operating-capacity-note")).not.toBeInTheDocument();
  click("operating-back");

  click("capacity-open");
  type("capacity-note", note);
  type("qty", "3");
  click("next-cost");
  expect(screen.queryByText("No helper this time.")).not.toBeInTheDocument();
  type("setup", "0");
  type("perUnit", "5");
  click("calculate");
  expect(get("estimate-result")).toHaveTextContent("15.00");
  click("edit-trial");
  click("capacity-open");
  type("capacity-note", "Different sample constraint");
  click("next-review");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "entered");
  expect(screen.queryByText("Different sample constraint")).not.toBeInTheDocument();
  click("plan-review-customer");
  expect(screen.queryByText("Different sample constraint")).not.toBeInTheDocument();
});

test("Hide Amounts, idea change and reset clear the note rather than concealing stale words", () => {
  const { rerender } = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  click("capacity-open");
  type("capacity-note", note);
  click("next-operating");
  rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
  expect(find("capacity-note")).not.toBeInTheDocument();
  expect(find("operating-capacity-note")).not.toBeInTheDocument();
  expect(screen.queryByText("No helper this time.")).not.toBeInTheDocument();
  rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  click("capacity-open");
  expect(get("capacity-note")).toHaveValue("");
  type("capacity-note", note);
  click("edit-idea");
  type("idea", "A different invented service");
  click("idea-replacement-apply");
  click("next-trial");
  click("capacity-open");
  expect(get("capacity-note")).toHaveValue("");
  type("capacity-note", note);
  click("reset");
  expect(find("capacity-note")).not.toBeInTheDocument();
  start();
  click("capacity-open");
  expect(get("capacity-note")).toHaveValue("");
});
