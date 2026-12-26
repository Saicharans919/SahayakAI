import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import type { CanvasLocale } from "./model";

const fixtureIdea = "Fictional scrap-paper repairs";
const noop = () => {};
const view = (locale: CanvasLocale, hideAmounts = false) => <FounderCanvasView locale={locale} hideAmounts={hideAmounts} onExit={noop} />;
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const outbound = vi.fn(() => Promise.reject(new Error("Unexpected network in typed Canvas")));
beforeEach(() => {
  outbound.mockClear();
  vi.stubGlobal("fetch", outbound);
  vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  try {
    expect(outbound).not.toHaveBeenCalled();
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
  } finally { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); }
});
function openQuestion() {
  const panel = get("question-panel") as HTMLDetailsElement;
  panel.open = true;
  fireEvent(panel, new Event("toggle"));
}
function start(withIdea: boolean, withBuyer = false) {
  click("adult");
  click("begin");
  if (withIdea) type("idea", fixtureIdea);
  if (withBuyer) type("buyer", "Fictional local buyers");
  openQuestion();
}
function chooseFirstCustomer() {
  click("question-goal-open");
  click("question-goal-ownFirstBuyer");
}
function check(question: string) {
  type("question-input", question);
  click("question-check");
}
function noAutomaticStep() {
  expect(find("trial")).not.toBeInTheDocument();
  expect(find("customer-view")).not.toBeInTheDocument();
  expect(find("estimate-result")).not.toBeInTheDocument();
}

test.each([
  ["te", "  Naa modati customer ela dorukutadu?  "],
  ["hi", "Pehla grahak kaise milega?"],
  ["en", "Maa tholi buyer ekkada dorukutaaru?"],
] as const)("admits direct authored words in declared %s only as optional first-customer practice", (locale, question) => {
  render(view(locale));
  start(true, true);
  check(question);
  expect(get("view")).toHaveAttribute("lang", locale);
  expect(get("question-input")).toHaveValue(question);
  expect(get("question-accepted").textContent).toBe(question);
  expect(get("question-result")).toHaveFocus();
  expect(get("question-goal-open")).toBeInTheDocument();
  expect(find("question-follow")).not.toBeInTheDocument();
  chooseFirstCustomer();
  expect(get("question-follow")).toHaveAttribute("data-practice", "firstCustomer");
  expect(find("question-add-idea")).not.toBeInTheDocument();
  expect(find("question-price-roles")).not.toBeInTheDocument();
  expect(find("question-policy-verification")).not.toBeInTheDocument();
  noAutomaticStep();

  click("question-follow");
  expect(get("question-trial-cue")).toHaveAttribute("data-practice", "firstCustomer");
  expect(get("trial")).toHaveValue("");
  expect(find("customer-view")).not.toBeInTheDocument();
  type("trial", "Show an invented paper hinge");
  click("next-customer");
  expect(get("customer-buyer")).toHaveValue("Fictional local buyers");
  expect(find("customer-result")).not.toBeInTheDocument();
});

test("a direct Roman question without an idea needs explicit Add Idea, recheck, then Follow", () => {
  render(view("en"));
  start(false);
  const question = "Apna pehla kharidar kaise dhoondhun?";
  check(question);
  expect(get("question-result")).toHaveAttribute("data-kind", "addIdea");
  expect(get("question-accepted").textContent).toBe(question);
  expect(find("question-follow")).not.toBeInTheDocument();
  noAutomaticStep();
  click("question-add-idea");
  expect(get("idea")).toHaveFocus();
  type("idea", fixtureIdea);
  type("buyer", "Fictional local buyers");
  expect(find("question-result")).not.toBeInTheDocument();
  expect(get("question-input")).toHaveValue(question);
  click("question-check");
  chooseFirstCustomer();
  expect(get("question-follow")).toHaveAttribute("data-practice", "firstCustomer");
  noAutomaticStep();
  click("question-follow");
  expect(get("trial")).toHaveValue("");
});

test("active UI locale, short replies, ambiguous mile, cancellation and privacy do not cause another route", () => {
  const { rerender } = render(view("hi"));
  start(true, true);
  const question = "Mera pahla customer kahan milega?";
  check(question);
  rerender(view("te"));
  expect(get("view")).toHaveAttribute("lang", "te");
  expect(get("question-accepted").textContent).toBe(question);
  expect(get("question-goal-open")).toBeInTheDocument();
  expect(find("question-follow")).not.toBeInTheDocument();
  chooseFirstCustomer();
  expect(get("question-follow")).toBeEnabled();
  noAutomaticStep();
  for (const text of ["avnu", "Pehle grahak kaise mile?", "Naa first customer order cancel chesadu. Ippudu em cheyali?", "First customer nahi chahiye; jo order tha cancel ho gaya."]) {
    check(text);
    expect(find("question-follow")).not.toBeInTheDocument();
    expect(get("question-accepted").textContent).toBe(text);
    noAutomaticStep();
  }
  check(question + " fixture@example.invalid");
  expect(get("question-error")).toHaveAttribute("data-issue", "private");
  expect(get("question-input")).toHaveValue("");
  expect(get("question-input")).toHaveFocus();
  expect(find("question-result")).not.toBeInTheDocument();
  noAutomaticStep();
});
