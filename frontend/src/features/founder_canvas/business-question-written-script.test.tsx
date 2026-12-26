import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { businessQuestionCopy } from "./business-question-copy";
import type { CanvasLocale } from "./model";

const noop = () => {};
const outbound = vi.fn(() => Promise.reject(new Error("Unexpected network in typed Canvas")));
const renderView = (locale: CanvasLocale, hideAmounts = false) =>
  <FounderCanvasView locale={locale} hideAmounts={hideAmounts} onExit={noop} />;
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
beforeEach(() => { outbound.mockClear(); vi.stubGlobal("fetch", outbound); });
afterEach(() => {
  try { expect(outbound).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); }
});

function openQuestion() {
  const panel = get("question-panel") as HTMLDetailsElement;
  panel.open = true;
  fireEvent(panel, new Event("toggle"));
}
function start(withIdea = true) {
  click("adult");
  click("begin");
  if (withIdea) type("idea", "Fictional paper repair practice");
  openQuestion();
}
function check(raw: string) {
  type("question-input", raw);
  click("question-check");
}
function noRoute() {
  expect(find("question-follow")).not.toBeInTheDocument();
  expect(find("question-add-idea")).not.toBeInTheDocument();
  expect(find("question-price-roles")).not.toBeInTheDocument();
  expect(find("trial")).not.toBeInTheDocument();
}

const baseline = [
  ["te", "  Naa FIRST-CUSTOMER gurinchi em cheyali?  "],
  ["hi", "Mere pehle customer ke baare mein kya karun?"],
  ["en", "నా first customer గురించి em cheyyali?"],
] as const;

test.each(baseline)("offers a neutral clarification in declared %s for %s", (locale, raw) => {
  render(renderView(locale));
  start();
  check(raw);
  expect(get("question-result")).toHaveAttribute("data-kind", "clarifyCustomer");
  expect(get("view")).toHaveAttribute("lang", locale);
  expect(get("question-input")).toHaveValue(raw);
  expect(get("question-accepted").textContent).toBe(raw);
  expect(get("question-result")).toHaveTextContent(businessQuestionCopy[locale].customerClarification);
  expect(get("question-result")).toHaveFocus();
  expect(within(get("question-result")).getAllByRole("button")).toEqual([get("question-edit-clarification")]);
  noRoute();
});

test.each([
  ["en", "AVNU"],
  ["te", "TLUSU, kaDHu."],
  ["hi", "nahi"],
] as const)("a terse %s response stays unknown, not an action: %s", (locale, raw) => {
  render(renderView(locale));
  start();
  check(raw);
  expect(get("question-result")).toHaveAttribute("data-kind", "cannotAnswerOffline");
  expect(get("question-result")).toHaveAttribute("data-reason", "unrecognized");
  expect(get("question-accepted").textContent).toBe(raw);
  noRoute();
});


const heldOut = [
  ["en", "Naa modati customer gurinchi ippudu em cheyyali?"],
  ["te", "Mere pehle grahak ke baare mein ab kya karu?"],
  ["hi", "Mana modhati konevaari gurunchi emi cheyyaali?"],
  ["hi", "मेरे first-buyer के baare में kya करूँ?"],
  ["te", "Mujhe pahle-khareedar ke bare me madad chahie."],
  ["en", "మన తొలి customer విషయంలో saayam kaavali."],
  // The canonical router supplies addIdea for these literal English customer/buyer tokens.
  ["te", "Maa first buyer gurinchi em cheyali?"],
  ["en", "నా first customer గురించి em cheyyali?"],
  ["hi", "मेरे first customer के बारे में अब kya karu?"],
] as const;
test.each(heldOut)("clarifies a new token combination in %s without requiring a prepared idea: %s", (locale, raw) => {
  render(renderView(locale));
  start(false);
  check(raw);
  expect(get("question-result")).toHaveAttribute("data-kind", "clarifyCustomer");
  expect(get("question-accepted").textContent).toBe(raw);
  expect(get("question-result")).toHaveTextContent(businessQuestionCopy[locale].customerClarification);
  noRoute();
});

test("an explicit acquisition question still asks for an idea before suggesting practice", () => {
  render(renderView("te"));
  start(false);
  const raw = "How can I find my first customer?";
  check(raw);
  expect(get("question-result")).toHaveAttribute("data-kind", "addIdea");
  expect(get("question-accepted").textContent).toBe(raw);
  expect(get("question-add-idea")).toBeVisible();
  expect(find("question-edit-clarification")).not.toBeInTheDocument();
  expect(find("question-follow")).not.toBeInTheDocument();
  click("question-add-idea");
  expect(get("idea")).toHaveFocus();
  expect(get("question-input")).toHaveValue(raw);
  expect(find("trial")).not.toBeInTheDocument();
});

test("locale switching, edit and Hide keep author text exact and do not advance", () => {
  const { rerender } = render(renderView("te"));
  start();
  const raw = baseline[2][1];
  check(raw);
  rerender(renderView("hi"));
  expect(get("question-result")).toHaveTextContent(businessQuestionCopy.hi.customerClarification);
  expect(get("question-accepted").textContent).toBe(raw);
  click("question-edit-clarification");
  expect(get("question-input")).toHaveFocus();
  expect(get("question-input")).toHaveValue(raw);
  const acquisition = "How can I find my first customer?";
  type("question-input", acquisition);
  expect(find("question-result")).not.toBeInTheDocument();
  click("question-check");
  expect(get("question-goal-open")).toBeInTheDocument();
  expect(find("question-follow")).not.toBeInTheDocument();
  expect(find("trial")).not.toBeInTheDocument();
  rerender(renderView("hi", true));
  expect(find("question-panel")).not.toBeInTheDocument();
  rerender(renderView("hi"));
  openQuestion();
  expect(get("question-input")).toHaveValue("");
  expect(find("question-result")).not.toBeInTheDocument();
});

test.each([
  "Telusu", "tlusu", "Kadu", "kadhu", "Avunu", "avnu", "NAHI",
])("standalone knowledge, denial and affirmation stay outside the new proof: %s", raw => {
  render(renderView("en"));
  start();
  check(raw);
  expect(get("question-result")).toHaveAttribute("data-reason", "unrecognized");
  noRoute();
});

test.each([
  "Naa first customer order cancel chesadu. Ippudu em cheyali?",
  "Mere first customer ne order cancel kar diya. Ab kya karun?",
  "First customer కోసం కాదు. నా ఆర్డర్ రద్దు అయింది.",
  "First customer की बात नहीं है; मेरा ऑर्डर रद्द हो गया।",
  "“Naa first customer gurinchi em cheyali?”",
  "Naa first customer gurinchi em cheyali? What loan do I qualify for?",
  "Mere pehle customer ke baare mein kya karun? Which license do I need?",
  "What are the local prices for a sample pack?",
  "Naa first customer gurinchi telusu.",
  "இது என் முதல் customer பற்றி.",
])("does not add customer-clarification capture for quoted, cancelled, denied, known, evidence or inactive-language input: %s", raw => {
  render(renderView("en"));
  start();
  check(raw);
  expect(get("question-result")).not.toHaveAttribute("data-kind", "clarifyCustomer");
  expect(get("question-accepted").textContent).toBe(raw);
});

test("privacy retirement wins over a recognizable Romanized question", () => {
  render(renderView("te"));
  start();
  check(baseline[0][1]);
  expect(get("question-result")).toHaveAttribute("data-kind", "clarifyCustomer");
  check("Naa first customer gurinchi em cheyali? fixture@script-audit.invalid");
  expect(get("question-error")).toHaveAttribute("data-issue", "private");
  expect(get("question-input")).toHaveValue("");
  expect(get("question-input")).toHaveFocus();
  expect(find("question-result")).not.toBeInTheDocument();
  expect(get("view")).not.toHaveTextContent("script-audit.invalid");
  noRoute();
});
