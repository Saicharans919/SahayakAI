import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const previousUrl = window.location.href;
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const condition = () => get("decision-basis-condition");
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const check = (part: string) => screen.getByTestId("first-handover-" + part);
const handoverClick = (part: string) => fireEvent.click(check(part));
const handoverWrite = (part: string, value: string) => fireEvent.change(check(part), { target: { value } });
function retainedCycleReview() {
  const form = get("cycle-review").closest("form");
  if (!form) throw Error("Missing mounted cycle form");
  const key = Object.keys(form).find(k => k.startsWith("__reactProps$"));
  const callback = key && Reflect.get(form, key)?.onSubmit;
  if (typeof callback !== "function") throw Error("Missing committed cycle review callback");
  return () => callback({ preventDefault() {} });
}

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  window.history.replaceState(null, "", previousUrl);
});

async function setup(locale: "en" | "hi" | "te") {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetch = vi.fn().mockRejectedValue(Error("Offline only"));
  vi.stubGlobal("fetch", fetch);
  const writes = vi.spyOn(Storage.prototype, "setItem");
  window.history.replaceState(null, "", "/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App initialLanguage={locale} />);
  await screen.findByTestId("private-founder-start", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("private-founder-language-" + locale));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult"); click("mode-operate");
  write("offer", "Repair cloth bags"); write("unit", "bag"); write("quantity", "3");
  write("minutesPerUnit", "20"); write("availableMinutes", "70");
  write("work", "Example work area"); write("sell", "Example sales area"); write("asOf", "2031-05-04");
  click("cash-estimate"); write("unitCost", "30"); click("terms-noOther"); write("businessCash", "300");
  click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  return () => { expect(fetch).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled(); };
}
function itemized() {
  click("cycle-toggle");
  for (const field of ["namedPurchase", "otherInputs", "buyerSide", "otherUpfront"])
    fireEvent.change(get("cycle-" + field + "-basis"), { target: { value: "notApplicable" } });
  fireEvent.change(get("cycle-paidWork-basis"), { target: { value: "wholeCycle" } });
  write("cycle-paidWork-amount", "200.13");
}
function limits(cap: string, cash: string) {
  write("cycle-cap", cap); write("cycle-cash", cash); click("cycle-review");
}

test("current paid Review distinguishes the exact above-cap, above-confirmed-cash, combined and missing limits", async () => {
  const noIO = await setup("en");
  itemized();
  expect(condition()).toHaveAttribute("data-condition", "estimateReviewRequired");
  click("cycle-review");
  expect(condition()).toHaveAttribute("data-condition", "estimateIncomplete");
  click("cycle-coverage");
  limits("200.12", "200.13");
  expect(condition()).toHaveAttribute("data-condition", "overCap");
  expect(condition()).toHaveTextContent("spending limit");
  limits("200.13", "200.12");
  expect(condition()).toHaveAttribute("data-condition", "overCash");
  expect(condition()).toHaveTextContent("cash you confirmed");
  limits("200.12", "200.12");
  expect(condition()).toHaveAttribute("data-condition", "overBoth");
  expect(condition()).toHaveTextContent("both");
  limits("200.13", "");
  expect(condition()).toHaveAttribute("data-condition", "estimateLimitsUnknown");
  expect(get("decision-basis-section")).not.toHaveTextContent(/200\.1[23]|Example work area/);
  expect(find("begin-practice")).toBeNull();
  noIO();
});

test("fitting estimate cannot produce buyer or payment advice while 75 handover minutes exceed 70 in the current plan", async () => {
  const noIO = await setup("hi");
  itemized(); click("cycle-coverage"); limits("250", "300");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  expect(get("begin-practice")).toBeVisible();
  handoverClick("toggle"); handoverClick("delivery"); handoverClick("separate");
  handoverWrite("extraMinutes", "15"); handoverWrite("sameDayFreeMinutes", "70");
  handoverClick("confirm"); handoverClick("review");
  expect(check("gap")).toHaveTextContent("5");
  expect(condition()).toHaveAttribute("data-condition", "firstHandoverShort");
  expect(find("begin-practice")).toBeNull();
  handoverWrite("sameDayFreeMinutes", "75");
  expect(condition()).toHaveAttribute("data-condition", "firstHandoverPending");
  handoverClick("confirm"); handoverClick("review");
  expect(condition()).toHaveAttribute("data-condition", "buyerNeed");
  click("begin-practice"); click("handover-handedOver"); click("payment-cash"); click("next-receipt");
  expect(condition()).toHaveAttribute("data-condition", "payment");
  click("amounts-visibility"); click("amounts-visibility");
  expect(condition()).toHaveAttribute("data-condition", "firstHandoverPending");
  expect(find("choose-try")).toBeNull();
  expect(find("choose-keepRunning")).toBeNull();
  noIO();
});

test("changing the cost, hiding, and retained review cannot re-present an obsolete decision reason", async () => {
  const noIO = await setup("te");
  itemized(); click("cycle-coverage"); limits("100", "300");
  expect(condition()).toHaveAttribute("data-condition", "overCap");
  const oldReview = retainedCycleReview();
  write("cycle-cap", "300");
  act(oldReview);
  expect(condition()).toHaveAttribute("data-condition", "estimateReviewRequired");
  click("amounts-visibility");
  expect(find("decision-basis-section")).toBeNull();
  click("amounts-visibility");
  act(oldReview);
  expect(condition()).toHaveAttribute("data-condition", "estimateReviewRequired");
  expect(find("begin-practice")).toBeNull();
  click("no-spend"); click("review-offer");
  expect(get("decision-basis-cost")).toHaveAttribute("data-grade", "noSpend");
  expect(condition()).not.toHaveAttribute("data-condition", "estimateReviewRequired");
  expect(get("begin-practice")).toBeVisible();
  noIO();
});
