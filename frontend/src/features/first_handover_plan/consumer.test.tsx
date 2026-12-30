import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const priorUrl = window.location.href;
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const check = (part: string) => screen.getByTestId("first-handover-" + part);
const findCheck = (part: string) => screen.queryByTestId("first-handover-" + part);
const press = (part: string) => fireEvent.click(check(part));
const fill = (part: string, value: string) => fireEvent.change(check(part), { target: { value } });
function retain(node: HTMLElement) {
  const key = Object.keys(node).find(key => key.startsWith("__reactProps$"));
  if (!key) throw new Error("Missing mounted button");
  return Reflect.get(node, key).onClick as () => void;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); window.history.replaceState(null, "", priorUrl); });
async function setup() {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetch = vi.fn().mockRejectedValue(Error("Offline only"));
  vi.stubGlobal("fetch", fetch);
  const writes = vi.spyOn(Storage.prototype, "setItem");
  window.history.replaceState(null, "", "/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App initialLanguage="en" />);
  await screen.findByTestId("private-founder-start", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("private-founder-language-en"));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult"); click("mode-operate");
  write("offer", "Repair one bag strap");
  write("unit", "bag");
  write("quantity", "3"); write("minutesPerUnit", "20"); write("availableMinutes", "70");
  write("work", "Example work area"); write("sell", "Example seller area"); write("asOf", "2031-05-04");
  click("cash-estimate"); write("unitCost", "30"); click("terms-noOther"); write("businessCash", "300");
  click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  return () => { expect(fetch).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled(); };
}
function shortOrFit(free: string) {
  press("toggle"); press("delivery"); press("separate"); fill("extraMinutes", "15"); fill("sameDayFreeMinutes", free);
  press("confirm"); press("review");
}
function costs() {
  click("cycle-toggle");
  for (const field of ["namedPurchase", "otherInputs", "buyerSide", "otherUpfront"])
    fireEvent.change(get("cycle-" + field + "-basis"), { target: { value: "notApplicable" } });
  fireEvent.change(get("cycle-paidWork-basis"), { target: { value: "wholeCycle" } });
  write("cycle-paidWork-amount", "200"); write("cycle-cap", "250"); write("cycle-cash", "300");
  click("cycle-coverage"); click("cycle-review");
}

test("actual private App: exact former Start cannot bypass the opt-in and separate fitting costs cannot override a 5-minute shortfall", async () => {
  const noIO = await setup();
  costs();
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  expect(get("begin-practice")).toBeVisible();
  const oldStart = retain(get("begin-practice")), optIn = retain(check("toggle"));
  act(() => { optIn(); oldStart(); });
  expect(get("first-handover-hold")).toHaveAttribute("data-state", "pending");
  expect(find("begin-practice")).toBeNull();
  press("delivery"); press("separate"); fill("extraMinutes", "15"); fill("sameDayFreeMinutes", "70");
  press("confirm"); press("review");
  expect(check("result")).toHaveAttribute("data-state", "short");
  expect(check("gap")).toHaveTextContent("5");
  expect(get("first-handover-hold")).toHaveAttribute("data-state", "short");
  expect(get("cycle-authority")).toHaveTextContent("Check first handover time separately");
  expect(find("begin-practice")).toBeNull();
  expect(get("no-spend")).toBeVisible(); expect(get("edit")).toBeVisible();
  press("toggle");
  expect(get("first-handover-hold")).toHaveAttribute("data-state", "pending");
  expect(find("begin-practice")).toBeNull();
  shortOrFit("75");
  expect(check("result")).toHaveAttribute("data-state", "fits");
  act(oldStart);
  expect(get("begin-practice")).toBeVisible();
  click("begin-practice");
  expect(findCheck("panel")).toBeNull();
  expect(get("handover-handedOver")).toBeVisible();
  noIO();
});

test("actual private App: Edit and Hide retire exact prior fit; explicit no-spend continues and retained review cannot act", async () => {
  const noIO = await setup();
  shortOrFit("75");
  const oldReview = retain(check("review")), oldStart = retain(get("begin-practice"));
  click("edit");
  write("quantity", "2"); click("terms-noOther"); click("review-offer");
  act(() => { oldReview(); oldStart(); });
  expect(get("first-handover-hold")).toHaveAttribute("data-state", "pending");
  expect(find("begin-practice")).toBeNull();
  click("amounts-visibility");
  expect(findCheck("root")).toBeNull();
  click("amounts-visibility");
  act(oldReview);
  expect(get("first-handover-hold")).toHaveAttribute("data-state", "pending");
  expect(find("begin-practice")).toBeNull();
  click("no-spend"); click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  expect(find("first-handover-hold")).toBeNull(); expect(findCheck("root")).toBeNull();
  click("begin-practice");
  expect(get("handover-unknown")).toBeVisible();
  noIO();
});

test("ordinary paid rehearsal can continue without opting in; a previously opted receipt cannot fall back after Hide", async () => {
  const noIO = await setup();
  expect(get("begin-practice")).toBeVisible();
  expect(find("first-handover-hold")).toBeNull();
  shortOrFit("75");
  click("begin-practice"); click("handover-handedOver"); click("payment-cash"); click("next-receipt");
  expect(get("choose-keepRunning")).toBeVisible();
  const oldKeep = retain(get("choose-keepRunning"));
  click("choose-keepRunning");
  expect(get("receipt")).toHaveAttribute("data-chosen", "keepRunning");
  click("amounts-visibility"); click("amounts-visibility");
  act(oldKeep);
  expect(get("receipt")).toHaveAttribute("data-reason", "firstHandoverReviewRequired");
  expect(get("receipt")).toHaveAttribute("data-suggested", "revise");
  expect(get("receipt")).not.toHaveAttribute("data-chosen");
  expect(find("choose-keepRunning")).toBeNull(); expect(find("choose-try")).toBeNull();
  expect(get("choose-pause")).toBeVisible(); expect(get("choose-revise")).toBeVisible();
  noIO();
});
