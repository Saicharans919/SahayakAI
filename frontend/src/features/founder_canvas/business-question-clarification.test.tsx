import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { businessQuestionCopy } from "./business-question-copy";

afterEach(cleanup);
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const noop = () => {};

const prompts = [
  ["en", "  What should I do about my first customer?  ", "How can I find my first customer?"],
  ["te", "నా మొదటి కస్టమర్ విషయంలో ఏం చేయాలి?", "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?"],
  ["hi", "मेरे पहले ग्राहक के बारे में क्या करूँ?", "पहला ग्राहक कैसे मिलेगा?"],
  ["en", "What should I do next about my first customer?", "How should I find my very first customer?"],
  ["en", "Please help me with my first customer.", "How can I find my first customer?"],
  ["en", "What should I do about my very first customer?", "How can I find my first customer?"],
  ["te", "నా మొదటి కస్టమర్ గురించి ఇప్పుడు ఏం చేయాలి?", "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?"],
  ["te", "మన మొదటి కస్టమర్ గురించి ఏం చేయాలి?", "మొదటి కస్టమర్ నాకు ఎలా దొరుకుతారు?"],
] as const;

test.each(prompts)("ambiguity clarifies in %s without choosing a route: %s", (locale, ambiguous, direct) => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  const outbound = vi.spyOn(globalThis, "fetch");
  try {
    click("adult");
    click("begin");
    type("idea", "An imaginary on-the-spot zipper repair");
    type("buyer", "Fictional visitors carrying bags");
    const panel = get("question-panel") as HTMLDetailsElement;
    panel.open = true;
    fireEvent(panel, new Event("toggle"));
    type("question-input", ambiguous);
    expect(find("question-result")).not.toBeInTheDocument();
    click("question-check");

    const result = get("question-result");
    const copy = businessQuestionCopy[locale];
    expect(result).toHaveAttribute("data-kind", "clarifyCustomer");
    expect(result).toHaveFocus();
    expect(get("question-input")).toHaveValue(ambiguous);
    expect(get("question-accepted").textContent).toBe(ambiguous);
    expect(result).toHaveTextContent(copy.customerClarification);
    expect(within(result).getAllByRole("button")).toEqual([get("question-edit-clarification")]);
    expect(result.querySelector("a, [data-practice], [data-paise]")).toBeNull();
    expect(find("question-follow")).not.toBeInTheDocument();
    expect(find("question-add-idea")).not.toBeInTheDocument();
    expect(find("trial")).not.toBeInTheDocument();

    click("question-edit-clarification");
    expect(get("question-input")).toHaveFocus();
    expect(get("question-input")).toHaveValue(ambiguous);
    expect(find("trial")).not.toBeInTheDocument();

    type("question-input", direct);
    expect(find("question-result")).not.toBeInTheDocument();
    click("question-check");
    expect(get("question-result")).toHaveAttribute("data-kind", "practice");
    expect(find("question-follow")).not.toBeInTheDocument();
    click("question-goal-open");
    click("question-goal-ownFirstBuyer");
    expect(get("question-follow")).toHaveAttribute("data-practice", "firstCustomer");
    expect(find("trial")).not.toBeInTheDocument();
    click("question-follow");
    expect(get("question-trial-cue")).toHaveAttribute("data-practice", "firstCustomer");
    expect(get("trial")).toHaveValue("");
    expect(outbound).not.toHaveBeenCalled();
  } finally {
    outbound.mockRestore();
  }
});

test("a standalone vague question does not require an idea; private rephrasing still clears normally", () => {
  const view = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  click("adult");
  click("begin");
  const panel = get("question-panel") as HTMLDetailsElement;
  panel.open = true;
  fireEvent(panel, new Event("toggle"));
  type("question-input", "Help with my first buyer.");
  click("question-check");
  expect(get("question-result")).toHaveAttribute("data-kind", "clarifyCustomer");
  expect(find("question-prerequisite")).not.toBeInTheDocument();
  expect(find("question-add-idea")).not.toBeInTheDocument();
  expect(find("question-follow")).not.toBeInTheDocument();
  type("question-input", "Help with my first buyer. test@example.invalid");
  click("question-check");
  expect(get("question-error")).toHaveAttribute("data-issue", "private");
  expect(get("question-input")).toHaveValue("");
  expect(find("question-result")).not.toBeInTheDocument();
  type("question-input", "Help with my first buyer.");
  click("question-check");
  view.rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
  expect(find("question-result")).not.toBeInTheDocument();
  view.rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  expect(get("question-input")).toHaveValue("");
  expect(find("question-result")).not.toBeInTheDocument();
});
