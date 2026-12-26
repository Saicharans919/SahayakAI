import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { businessQuestionCopy } from "./business-question-copy";
import type { CanvasLocale } from "./model";

const noop = () => {};
const outbound = vi.fn(() => Promise.reject(new Error("Unexpected network in the typed Canvas fixture")));
const canvas = (locale: CanvasLocale, hideAmounts = false) =>
  <FounderCanvasView locale={locale} hideAmounts={hideAmounts} onExit={noop} />;
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
function change(part: string, value: string) {
  fireEvent.change(get(part), { target: { value } });
}
function openQuestion() {
  const panel = get("question-panel") as HTMLDetailsElement;
  panel.open = true;
  fireEvent(panel, new Event("toggle"));
}
function start(locale: CanvasLocale, buyer = "", withIdea = true) {
  const ui = render(canvas(locale));
  click("adult");
  click("begin");
  if (withIdea) change("idea", "Fictional tea stall beside an arcade");
  if (buyer) change("buyer", buyer);
  openQuestion();
  return ui;
}
function check(raw: string) {
  change("question-input", raw);
  click("question-check");
}
function chooseFirstCustomer() {
  click("question-goal-open");
  click("question-goal-ownFirstBuyer");
}
function noAcquisition() {
  expect(find("question-follow")).not.toBeInTheDocument();
  expect(find("question-add-idea")).not.toBeInTheDocument();
  expect(find("question-edit-clarification")).not.toBeInTheDocument();
  expect(find("trial")).not.toBeInTheDocument();
}
beforeEach(() => { outbound.mockClear(); vi.stubGlobal("fetch", outbound); });
afterEach(() => {
  try { expect(outbound).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); }
});

const wrongOffers = [
  ["te", "Naa first customer order cancel chesadu. Ippudu em cheyali?"],
  ["hi", "Mere first customer ne order cancel kar diya. Ab kya karun?"],
  ["en", "First customer కోసం కాదు. నా ఆర్డర్ రద్దు అయింది."],
  ["hi", "First customer की बात नहीं है; मेरा ऑर्डर रद्द हो गया।"],
  ["te", "First customer nahi chahiye; jo order tha cancel ho gaya."],
  ["en", "Vallu ‘first customer’ ani annaru; nenu dani gurinchi adagaledu."],
  ["hi", "Unhone ‘first customer’ kaha; maine uske baare mein nahi poocha."],
  ["te", "First customer gurinchi kadhu; naa order cancel ayindi."],
  ["en", "First customer kosam kaadu; order gurinchi adugutunna."],
] as const;
test.each(wrongOffers.flatMap(([locale, raw]) =>
  ["", "Fictional visitors nearby"].map(buyer => ({ locale, raw, buyer })),
))("retains the exact $locale question without a first-customer action for buyer '$buyer': $raw", ({ locale, raw, buyer }) => {
  const storage = vi.spyOn(Storage.prototype, "setItem");
  start(locale, buyer);
  check(raw);
  const result = get("question-result");
  expect(result).toHaveAttribute("data-kind", "cannotAnswerOffline");
  expect(result).toHaveAttribute("data-reason", "otherDecision");
  expect(result).toHaveTextContent(businessQuestionCopy[locale].unknown);
  expect(get("view")).toHaveAttribute("lang", locale);
  expect(get("question-input")).toHaveValue(raw);
  expect(get("question-accepted").textContent).toBe(raw);
  expect(result).toHaveFocus();
  expect(within(result).queryByRole("button")).not.toBeInTheDocument();
  expect(find("question-price-roles")).not.toBeInTheDocument();
  noAcquisition();
  expect(storage).not.toHaveBeenCalled();
});

test("explicit acquisition without an idea can still focus the idea field without navigating", () => {
  start("hi", "", false);
  const raw = "First customer kaise milega?";
  check(raw);
  expect(get("question-result")).toHaveAttribute("data-kind", "addIdea");
  expect(get("question-accepted").textContent).toBe(raw);
  expect(find("question-follow")).not.toBeInTheDocument();
  click("question-add-idea");
  expect(get("idea")).toHaveFocus();
  expect(get("question-input")).toHaveValue(raw);
  expect(find("trial")).not.toBeInTheDocument();
});

test.each([
  ["en", "Please help me find a ‘first customer’ for my tea stall."],
  ["hi", "Nahi, first customer kaise milega?"],
  ["te", "Naa first customer order cancel chesadu. How do I find another first customer?"],
] as const)("an affirmative acquisition request in %s still requires explicit Follow: %s", (locale, raw) => {
  start(locale, "Fictional tea buyers");
  check(raw);
  expect(get("question-accepted").textContent).toBe(raw);
  expect(find("question-follow")).not.toBeInTheDocument();
  chooseFirstCustomer();
  expect(get("question-follow")).toHaveAttribute("data-practice", "firstCustomer");
  expect(find("trial")).not.toBeInTheDocument();
  click("question-follow");
  expect(get("trial")).toBeVisible();
  expect(get("question-trial-cue")).toHaveAttribute("data-practice", "firstCustomer");
});

test.each([
  "Mere first customer ne order cancel kar diya?",
  "Agar mere first customer ne order cancel kar diya, ab kya karun?",
  "Naa first customer order cancel cheyaledu. Ippudu em cheyali?",
])("does not treat earlier routing as a validated cancellation for %s", raw => {
  start("en", "Fictional tea buyers");
  check(raw);
  expect(get("question-accepted").textContent).toBe(raw);
  chooseFirstCustomer();
  expect(get("question-follow")).toHaveAttribute("data-practice", "firstCustomer");
  expect(find("trial")).not.toBeInTheDocument();
});

test.each(["avunu", "kadhu", "nahi", "tlusu"])("a bare reply doesn't authorize any next action: %s", raw => {
  start("te");
  check(raw);
  expect(get("question-result")).toHaveAttribute("data-reason", "unrecognized");
  expect(get("question-accepted").textContent).toBe(raw);
  noAcquisition();
});

test("editing away from an accepted acquisition clears its route, and hiding retires the neutral response", () => {
  const { rerender } = start("te", "Fictional tea buyers");
  check("How can I find my first customer?");
  chooseFirstCustomer();
  const old = get("question-follow");
  const denied = wrongOffers[0][1];
  change("question-input", denied);
  expect(old.isConnected).toBe(false);
  expect(find("question-result")).not.toBeInTheDocument();
  fireEvent.click(old);
  expect(find("trial")).not.toBeInTheDocument();
  click("question-check");
  expect(get("question-result")).toHaveAttribute("data-reason", "otherDecision");
  noAcquisition();
  rerender(canvas("te", true));
  expect(find("question-panel")).not.toBeInTheDocument();
  rerender(canvas("te"));
  openQuestion();
  expect(get("question-input")).toHaveValue("");
  expect(find("question-result")).not.toBeInTheDocument();
});

test("local price, mixed finance, permit evidence and private text keep their existing boundaries", () => {
  start("hi", "Fictional viewers");
  check("What is the current local price for maize?");
  expect(get("question-result")).toHaveAttribute("data-kind", "localPriceUnavailable");
  expect(get("question-price-roles")).toBeVisible();
  for (const radio of within(get("question-price-roles")).getAllByRole("radio")) {
    expect(radio).not.toBeChecked();
  }
  noAcquisition();
  for (const raw of [
    "First customer nahi chahiye, how do I apply for a loan?",
    "First customer కోసం కాదు. What is the current local price?",
  ]) {
    check(raw);
    expect(get("question-result")).toHaveAttribute("data-reason", "mixed");
    expect(get("question-accepted").textContent).toBe(raw);
    expect(find("question-price-roles")).not.toBeInTheDocument();
    noAcquisition();
  }
  check("Do I need a business permit?");
  expect(get("question-result")).toHaveAttribute("data-reason", "evidence");
  noAcquisition();
  check("First customer nahi chahiye. fixture@local.invalid");
  expect(get("question-error")).toHaveAttribute("data-issue", "private");
  expect(get("question-input")).toHaveValue("");
  expect(find("question-accepted")).not.toBeInTheDocument();
  expect(get("view")).not.toHaveTextContent("fixture@local.invalid");
  noAcquisition();
});
