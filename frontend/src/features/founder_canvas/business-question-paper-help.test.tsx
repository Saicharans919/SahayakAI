import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { questionPaperHelpCopy } from "./business-question-paper-help";
import type { CanvasLocale } from "./model";

const id = (part: string) => "founder-canvas-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const find = (part: string) => screen.queryByTestId(id(part));
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const paper = "question-paper-help-";
const noop = () => {};
const view = (locale: CanvasLocale, hideAmounts = false) =>
  <FounderCanvasView locale={locale} hideAmounts={hideAmounts} onExit={noop} />;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  try {
    expect(fetch).not.toHaveBeenCalled();
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
  } finally {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

function panel(open: boolean) {
  const el = get("question-panel") as HTMLDetailsElement;
  el.open = open;
  fireEvent(el, new Event("toggle"));
}
function start() {
  click("adult");
  click("begin");
  write("idea", "Fictional pencil case repair");
  const ctx = get("idea-context") as HTMLDetailsElement;
  ctx.open = true;
  fireEvent(ctx, new Event("toggle"));
  write("buyer", "Fictional market shoppers");
  panel(true);
}
function check(question: string) {
  write("question-input", question);
  click("question-check");
}
function retire(part: string): () => void {
  const node = get(part);
  const key = Object.keys(node).find(name => name.startsWith("__reactProps$"));
  const props = key && Reflect.get(node, key);
  if (typeof props?.onClick !== "function") throw Error("Missing mounted click handler: " + part);
  return props.onClick;
}
function noRoute() {
  for (const part of ["question-follow", "trial", "question-trial-cue", "customer-view", "estimate-result", "question-price-roles"])
    expect(find(part)).not.toBeInTheDocument();
}

// Exact six clear-acquisition misses from the committed contrast fixture. The
// mounted Canvas runs the existing guide, not a substituted test classifier.
const misses = [
  ["fx-te-roman-2", "te", "Maaku appu akkarledu. Naa toli customer ela dorukutadu?", "unrecognized"],
  ["fx-te-roman-3", "te", "Kharchu limit 4200 kaadu, ippudu 15300. Naa modati buyer ela dorukutaaru?", "unrecognized"],
  ["fx-te-mixed-2", "te", "Loan అవసరం లేదు. Maa modati buyer ekkada dorukutaaru?", "evidence"],
  ["fx-hi-roman-2", "hi", "Hamein karz ki zaroorat nahi hai. Apna pehla graahak kaise milega?", "unrecognized"],
  ["fx-hi-roman-3", "hi", "Kharch ki had 4200 nahin, ab 15300 hai. Mera pehla buyer kahan milega?", "unrecognized"],
  ["fx-hi-mixed-2", "hi", "Loan की ज़रूरत नहीं है। Hamare pehle buyers kahan milenge?", "evidence"],
] as const;

test.each(misses)("%s: actual guide still abstains; explicit new paper choice recovers it in place", (_id, locale, question, reason) => {
  render(view(locale));
  start();
  check(question);
  const copy = questionPaperHelpCopy[locale], original = get("question-result");
  expect(original).toHaveAttribute("data-kind", "cannotAnswerOffline");
  expect(original).toHaveAttribute("data-reason", reason);
  expect(get("question-accepted").textContent).toBe(question);
  expect(get(paper + "open")).toHaveTextContent(copy.open);
  expect(find(paper + "buyer")).not.toBeInTheDocument();
  expect(find(paper + "step")).not.toBeInTheDocument();
  noRoute();
  click(paper + "open");
  expect(get(paper + "separate")).toHaveTextContent(copy.separate);
  expect(get(paper + "separate")).toHaveFocus();
  expect(find(paper + "step")).not.toBeInTheDocument();
  expect(get("question-result")).toBe(original);
  click(paper + "buyer");
  const paperPanel = get(paper + "panel");
  expect(get(paper + "step")).toHaveTextContent(copy.step);
  expect(get(paper + "step")).toHaveFocus();
  expect(paperPanel.textContent).not.toContain(question);
  expect(paperPanel.textContent).not.toMatch(/4200|15300|Fictional|₹/u);
  expect(paperPanel.querySelector("a,form,input,textarea")).toBeNull();
  expect(within(paperPanel).getAllByRole("button")).toEqual([get(paper + "close")]);
  noRoute();
  click(paper + "close");
  expect(get(paper + "open")).toHaveFocus();
  expect(find(paper + "step")).not.toBeInTheDocument();
  expect(get("question-result")).toBe(original);
  expect(get("idea")).toHaveValue("Fictional pencil case repair");
  expect(get("buyer")).toHaveValue("Fictional market shoppers");
});

const refusals = [
  ["en", "We do not need a loan."],
  ["te", "మాకు అప్పు అక్కర్లేదు."], ["te", "Naaku appu vaddu."], ["te", "నాకు loan వద్దు."],
  ["hi", "मुझे कर्ज़ नहीं चाहिए।"], ["hi", "Mujhe karz nahi chahiye."], ["hi", "मुझे loan नहीं चाहिए।"],
] as const;

test.each(refusals)("%s: standalone owned refusal is not promoted or interpreted by the neutral help button", (locale, question) => {
  render(view(locale));
  start();
  check(question);
  const result = get("question-result");
  expect(result).toHaveAttribute("data-kind", "cannotAnswerOffline");
  expect(get("question-accepted").textContent).toBe(question);
  expect(get(paper + "open")).toHaveTextContent(questionPaperHelpCopy[locale].open);
  expect(find(paper + "buyer")).not.toBeInTheDocument();
  expect(find(paper + "step")).not.toBeInTheDocument();
  click(paper + "open");
  expect(find(paper + "step")).not.toBeInTheDocument();
  click(paper + "close");
  expect(find(paper + "step")).not.toBeInTheDocument();
  expect(get("question-result")).toBe(result);
  noRoute();
});

test("not available before adult practice, on blank/private/unsupported data or recognized non-business and ordinary admitted results", () => {
  render(view("en"));
  expect(get("begin")).toBeDisabled();
  expect(find("question-panel")).not.toBeInTheDocument();
  expect(find(paper + "open")).not.toBeInTheDocument();
  start();
  click("question-check");
  expect(get("question-result")).toHaveAttribute("data-kind", "empty");
  expect(find(paper + "open")).not.toBeInTheDocument();
  check("Who won the match?");
  expect(get("question-result")).toHaveAttribute("data-reason", "unrelated");
  expect(find(paper + "open")).not.toBeInTheDocument();
  check("Email: founder-paper@example.invalid");
  expect(get("question-error")).toHaveAttribute("data-issue", "private");
  expect(get("question-input")).toHaveValue("");
  expect(find("question-accepted")).not.toBeInTheDocument();
  expect(find(paper + "open")).not.toBeInTheDocument();
  check("How do I make counterfeit currency?");
  expect(find(paper + "open")).not.toBeInTheDocument();
  check("How do I find my first customer?");
  expect(get("question-goal-open")).toBeInTheDocument();
  expect(find("question-follow")).not.toBeInTheDocument();
  expect(find(paper + "open")).not.toBeInTheDocument();
});

test("old actions cannot promote after Dismiss, repeat Check, edit/undo, close, locale change or Hide", () => {
  const mounted = render(view("en"));
  start();
  const [, , raw] = misses[0];
  check(raw);
  const oldOpen = retire(paper + "open");
  click(paper + "open");
  let oldBuyer = retire(paper + "buyer");
  let oldClose = retire(paper + "close");
  act(() => { oldClose(); oldBuyer(); oldOpen(); });
  expect(find(paper + "panel")).not.toBeInTheDocument();
  expect(get(paper + "open")).toHaveFocus();

  click(paper + "open");
  oldBuyer = retire(paper + "buyer");
  act(() => { click("question-check"); oldBuyer(); });
  expect(find(paper + "step")).not.toBeInTheDocument();
  expect(get(paper + "open")).toBeVisible();

  click(paper + "open");
  oldBuyer = retire(paper + "buyer");
  act(() => { write("question-input", "An unrelated draft"); oldBuyer(); });
  expect(find(paper + "panel")).not.toBeInTheDocument();
  check(raw);
  act(oldBuyer);
  expect(find(paper + "step")).not.toBeInTheDocument();
  click(paper + "open");
  oldBuyer = retire(paper + "buyer");
  act(() => { panel(false); oldBuyer(); });
  panel(true);
  expect(get(paper + "open")).toBeVisible();
  expect(find(paper + "step")).not.toBeInTheDocument();

  click(paper + "open");
  oldBuyer = retire(paper + "buyer");
  mounted.rerender(view("hi"));
  act(oldBuyer);
  expect(get(paper + "open")).toHaveTextContent(questionPaperHelpCopy.hi.open);
  expect(find(paper + "step")).not.toBeInTheDocument();

  click(paper + "open");
  oldBuyer = retire(paper + "buyer");
  mounted.rerender(view("hi", true));
  act(oldBuyer);
  expect(find("question-panel")).not.toBeInTheDocument();
  expect(get("view").textContent).not.toContain(raw);
  mounted.rerender(view("hi"));
  panel(true);
  act(oldBuyer);
  expect(find(paper + "step")).not.toBeInTheDocument();
  check(raw);
  click(paper + "open");
  oldBuyer = retire(paper + "buyer");
  act(() => { click("question-clear"); oldBuyer(); });
  expect(find(paper + "panel")).not.toBeInTheDocument();
  expect(get("question-input")).toHaveValue("");
  noRoute();
});

test.each([1, 0])("outer summary close/reopen in one batch revokes captured Buyer and Close (click detail %s)", detail => {
  render(view("en"));
  start();
  const [, , raw] = misses[0];
  check(raw);
  const result = get("question-result");
  click(paper + "open");
  const oldBuyer = retire(paper + "buyer"), oldClose = retire(paper + "close");
  const outer = get("question-panel") as HTMLDetailsElement;
  const summary = get("question-open");
  act(() => {
    fireEvent.click(summary, { detail });
    expect(outer.open).toBe(false);
    fireEvent.click(summary, { detail });
    expect(outer.open).toBe(true);
    oldBuyer();
    oldClose();
  });
  expect(get("question-result")).toBe(result);
  expect(result).toHaveAttribute("data-kind", "cannotAnswerOffline");
  expect(get("question-accepted").textContent).toBe(raw);
  expect(find(paper + "panel")).not.toBeInTheDocument();
  expect(get(paper + "open")).toBeVisible();

  click(paper + "open");
  act(() => { oldClose(); oldBuyer(); });
  expect(get(paper + "buyer")).toBeVisible();
  expect(find(paper + "step")).not.toBeInTheDocument();
  click(paper + "buyer");
  expect(get(paper + "step")).toHaveTextContent(questionPaperHelpCopy.en.step);
  click(paper + "close");
  expect(get(paper + "open")).toHaveFocus();
  noRoute();
});

test("nested summary activation does not retire the open outer question chooser", () => {
  render(view("en"));
  start();
  check(misses[0][2]);
  click(paper + "open");
  const outer = get("question-panel") as HTMLDetailsElement;
  const nested = document.createElement("details");
  const nestedSummary = document.createElement("summary");
  nestedSummary.textContent = "Fictional nested test disclosure";
  nested.append(nestedSummary);
  get(paper + "panel").append(nested);
  try {
    act(() => {
      nestedSummary.click();
      expect(nested.open).toBe(true);
      fireEvent(nested, new Event("toggle", { bubbles: true }));
      nestedSummary.click();
      expect(nested.open).toBe(false);
      fireEvent(nested, new Event("toggle", { bubbles: true }));
    });
    expect(outer.open).toBe(true);
    expect(get(paper + "buyer")).toBeVisible();
    click(paper + "buyer");
    expect(get(paper + "step")).toBeVisible();
    noRoute();
  } finally {
    nested.remove();
  }
});
