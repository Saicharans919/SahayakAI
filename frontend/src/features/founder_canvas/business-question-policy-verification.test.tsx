import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { policyVerificationCopy } from "./business-question-policy-verification";

afterEach(cleanup);
const get = (key: string) => screen.getByTestId("founder-canvas-" + key);
const find = (key: string) => screen.queryByTestId("founder-canvas-" + key);
const click = (key: string) => fireEvent.click(get(key));
const type = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const helper = "question-policy-verification-";
const noop = () => {};

function panel(open: boolean) {
  const el = get("question-panel") as HTMLDetailsElement;
  el.open = open;
  fireEvent(el, new Event("toggle"));
}
function start() {
  click("adult");
  click("begin");
  type("idea", "A fictional tea-cart sketch");
  panel(true);
}
function check(question: string) {
  type("question-input", question);
  click("question-check");
}
const prompts = [
  ["en", "  Does my tea cart need a permit?  "],
  ["te", "టీ బండి నడపడానికి లైసెన్స్ కావాలా?"],
  ["hi", "क्या सब्ज़ियाँ बेचने के लिए लाइसेंस चाहिए?"],
] as const;

test.each(prompts)("only deliberate opt-in shows the non-authoritative checklist in %s", (locale, question) => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  const outgoing = vi.spyOn(globalThis, "fetch");
  try {
    start();
    type("work", "Fictional Tram Yard");
    check(question);
    const copy = policyVerificationCopy[locale];
    expect(get("question-accepted").textContent).toBe(question);
    expect(get("question-result")).toHaveAttribute("data-reason", "evidence");
    expect(get(helper + "toggle")).toHaveAttribute("aria-expanded", "false");
    expect(find(helper + "topic")).not.toBeInTheDocument();
    expect(find(helper + "result")).not.toBeInTheDocument();
    click(helper + "toggle");
    expect(get(helper + "topic")).not.toBeChecked();
    expect(find(helper + "result")).not.toBeInTheDocument();
    click(helper + "topic");
    const result = get(helper + "result");
    expect(result).toHaveTextContent(copy.boundary);
    expect(within(result).getAllByRole("listitem").map(li => li.textContent)).toEqual([copy.activity, copy.place, copy.source]);
    expect(result).not.toHaveTextContent("Fictional Tram Yard");
    expect(result).not.toHaveTextContent(question.trim());
    expect(result.querySelector("a, input, textarea, button, [data-practice], [data-paise]")).toBeNull();
    for (const key of ["question-follow", "question-price-roles", "trial", "estimate-result", "written-quote-panel"]) {
      expect(find(key)).not.toBeInTheDocument();
    }

    click(helper + "topic");
    expect(find(helper + "result")).not.toBeInTheDocument();
    click(helper + "topic");
    click(helper + "toggle");
    expect(find(helper + "result")).not.toBeInTheDocument();
    click(helper + "toggle");
    expect(get(helper + "topic")).not.toBeChecked();
    expect(outgoing).not.toHaveBeenCalled();
  } finally {
    outgoing.mockRestore();
  }
});

test("broad policy terms are never labelled as permits; repeat Check, edits, panel close, mask and Reset discard the choice", () => {
  const mounted = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  for (const question of ["Can I print a legal-size sheet?", "Someone said, ‘I need a permit.’", "I am not asking about a permit."]) {
    check(question);
    expect(get("question-result")).toHaveAttribute("data-reason", "evidence");
    expect(get(helper + "toggle")).toHaveAttribute("aria-expanded", "false");
    expect(find(helper + "topic")).not.toBeInTheDocument();
    expect(find(helper + "result")).not.toBeInTheDocument();
  }
  const permit = "Do I need a permit for my tea cart?";
  check(permit);
  click(helper + "toggle");
  click(helper + "topic");
  click("question-check");
  expect(get(helper + "toggle")).toHaveAttribute("aria-expanded", "false");
  expect(find(helper + "result")).not.toBeInTheDocument();

  click(helper + "toggle");
  click(helper + "topic");
  panel(false);
  expect(find(helper + "view")).not.toBeInTheDocument();
  panel(true);
  expect(get(helper + "toggle")).toHaveAttribute("aria-expanded", "false");
  click(helper + "toggle");
  click(helper + "topic");
  type("work", "Another fictional area");
  expect(find(helper + "view")).not.toBeInTheDocument();

  check(permit);
  click(helper + "toggle");
  click(helper + "topic");
  mounted.rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
  expect(find(helper + "view")).not.toBeInTheDocument();
  mounted.rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  panel(true);
  expect(get("question-input")).toHaveValue("");
  expect(find(helper + "view")).not.toBeInTheDocument();
  check(permit);
  click(helper + "toggle");
  click(helper + "topic");
  click("reset");
  expect(find(helper + "view")).not.toBeInTheDocument();
  expect(get("adult")).not.toBeChecked();
});

test("funding, mixed, cancellation, private, price and ordinary unknown paths get no helper", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  for (const [question, kind, reason] of [
    ["What loan do I qualify for?", "cannotAnswerOffline", "evidence"],
    ["Do I need prescription advice?", "cannotAnswerOffline", "evidence"],
    ["Do I need a permit and what loan do I qualify for?", "cannotAnswerOffline", "mixed"],
    ["My first customer canceled their order. What should I do next?", "cannotAnswerOffline", "unrecognized"],
    ["Can the paper label bend inward?", "cannotAnswerOffline", "unrecognized"],
    ["What are current local prices for fresh corn?", "localPriceUnavailable", ""],
  ]) {
    check(question);
    const result = get("question-result");
    expect(result).toHaveAttribute("data-kind", kind);
    if (reason) expect(result).toHaveAttribute("data-reason", reason);
    expect(find(helper + "view")).not.toBeInTheDocument();
  }
  expect(get("question-price-buy")).not.toBeChecked();
  expect(get("question-price-sell")).not.toBeChecked();
  check("Do I need a permit? test@example.invalid");
  expect(get("question-input")).toHaveValue("");
  expect(get("question-error")).toHaveAttribute("data-issue", "private");
  expect(find(helper + "view")).not.toBeInTheDocument();
});
