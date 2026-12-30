import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { formatPaise } from "../../i18n/localNumbers";

const previousUrl = window.location.href;
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
function retainedStart() {
  const button = get("begin-practice");
  const key = Object.keys(button).find(k => k.startsWith("__reactProps$"));
  const callback = key && Reflect.get(button, key)?.onClick;
  if (typeof callback !== "function") throw Error("Missing mounted start handler");
  return () => callback();
}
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
  write("offer", "Repair cloth bags"); write("unit", "bag"); write("quantity", "2");
  write("minutesPerUnit", "20"); write("availableMinutes", "70");
  write("work", "Example work area"); write("sell", "Example sales area"); write("asOf", "2031-05-04");
  click("cash-estimate"); write("unitCost", "40"); click("terms-noOther"); write("businessCash", "300");
  click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  return () => { expect(fetch).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled(); };
}

const locales = ["en", "te", "hi"] as const;
type Locale = typeof locales[number];
const digits = (locale: Locale, raw: string) => raw.replace(/[0-9]/g, d =>
  String.fromCharCode((locale === "te" ? 0x0c66 : locale === "hi" ? 0x0966 : 48) + Number(d)));
const amount = (key: string, paise: number, locale: Locale) => expect(get(key)).toHaveTextContent(formatPaise(paise, locale));
function switches(field: string, kind: string) { write("cycle-" + field + "-basis", kind); }
function form(locale: Locale, cap = "100") {
  click("cycle-toggle");
  for (const field of ["namedPurchase","otherInputs","buyerSide"]) switches(field,"notApplicable");
  switches("paidWork","laterCommitment");
  write("cycle-later-role","paidHelp");
  write("cycle-later-label","Finishing help");
  write("cycle-later-amount",digits(locale,"35"));
  click("cycle-later-confirm");
  switches("otherUpfront","wholeCycle");
  write("cycle-otherUpfront-charge","utilities");
  write("cycle-otherUpfront-amount",digits(locale,"80"));
  write("cycle-cap",digits(locale,cap)); write("cycle-cash",digits(locale,"80"));
  click("cycle-coverage");
}
const funding = () => get("cycle-later-funding");
function dates(firstDay = "2031-05-04", laterDay = "2031-05-06") {
  write("cycle-funding-first-day", firstDay);
  write("cycle-funding-later-day", laterDay);
}
test.each(locales)("actual %s: one held pool covers both dates only at ₹115; never uses hypothetical pay", async locale => {
  const noIO = await setup(locale);
  form(locale, "115");
  click("recovery-select"); write("recovery-unit-price", digits(locale,"60")); write("recovery-paid-units", digits(locale,"2"));
  dates(); click("cycle-funding-confirm"); click("cycle-review");
  expect(get("recovery-result")).toHaveAttribute("data-status","coversProjected");
  expect(funding()).toHaveAttribute("data-status","short");
  expect(get("cycle-funding-first-gap").querySelector("time")).toHaveAttribute("datetime","2031-05-04");
  expect(get("cycle-funding-later-gap").querySelector("time")).toHaveAttribute("datetime","2031-05-06");
  amount("cycle-funding-first-gap",0,locale); amount("cycle-funding-later-gap",3500,locale);
  expect(get("cycle-authority")).toHaveAttribute("data-status","laterCashNeeded");
  expect(find("begin-practice")).toBeNull();
  write("cycle-cash", digits(locale,"115"));
  expect(get("cycle-funding-confirm")).not.toBeChecked();
  click("cycle-review");
  expect(funding()).toHaveAttribute("data-reason","reserved");
  expect(find("cycle-funding-later-gap")).toBeNull();
  expect(find("begin-practice")).toBeNull();
  click("cycle-funding-confirm"); click("cycle-review");
  expect(funding()).toHaveAttribute("data-status","covered");
  amount("cycle-funding-later-gap",0,locale);
  expect(get("cycle-authority")).toHaveAttribute("data-status","fitsThisCycle");
  expect(get("begin-practice")).toBeVisible();
  click("begin-practice"); click("handover-handedOver"); click("payment-cash"); click("next-receipt");
  expect(get("receipt")).toBeVisible();
  expect(find("draft-next-batch")).toBeNull();
  expect(find("dated-cycle-toggle")).toBeNull();
  expect(get("cycle-timing-unavailable")).toBeVisible();
  noIO();
});

test("missing, equal and prior dates cannot authorize, and coverage never overrides the cap or recovery", async () => {
  const noIO = await setup("en");
  form("en","100");
  write("cycle-cash","115");
  click("cycle-review");
  expect(funding()).toHaveAttribute("data-reason","firstDay");
  dates("2031-05-03","2031-05-06"); click("cycle-funding-confirm"); click("cycle-review");
  expect(funding()).toHaveAttribute("data-reason","invalidDates");
  dates("2031-05-06","2031-05-06"); click("cycle-funding-confirm"); click("cycle-review");
  expect(funding()).toHaveAttribute("data-reason","invalidDates");
  dates(); click("cycle-funding-confirm"); click("cycle-review");
  expect(funding()).toHaveAttribute("data-status","covered");
  expect(get("cycle-authority")).toHaveAttribute("data-status","overCap");
  amount("cycle-cap-overage",1500,"en");
  expect(find("begin-practice")).toBeNull();
  write("cycle-cap","130");
  click("recovery-select"); write("recovery-unit-price","50"); write("recovery-paid-units","2");
  click("cycle-funding-confirm"); click("cycle-review");
  expect(funding()).toHaveAttribute("data-status","covered");
  expect(get("cycle-authority")).toHaveAttribute("data-status","fullCannotCover");
  amount("recovery-all-gap",1500,"en");
  expect(find("begin-practice")).toBeNull();
  noIO();
});

test("retained Review/Start are inert after dates edit, close, fresh lot or Hide; paper no-spend still works", async () => {
  const noIO = await setup("te");
  form("te","130"); write("cycle-cash",digits("te","115"));
  dates(); click("cycle-funding-confirm"); click("cycle-review");
  const oldStart = retainedStart(), oldReview = retainedCycleReview();
  act(() => { write("cycle-funding-later-day","2031-05-07"); oldReview(); oldStart(); });
  expect(find("cycle-later-funding")).toBeNull();
  expect(get("cycle-funding-confirm")).not.toBeChecked();
  expect(find("handover-handedOver")).toBeNull();
  expect(find("begin-practice")).toBeNull();
  click("cycle-funding-confirm"); click("cycle-review");
  expect(get("begin-practice")).toBeVisible();
  click("cycle-toggle"); click("cycle-toggle"); act(oldReview);
  expect(get("cycle-funding-first-day")).toHaveValue("");
  expect(get("cycle-funding-later-day")).toHaveValue("");
  expect(find("begin-practice")).toBeNull();
  dates(); click("cycle-funding-confirm"); click("cycle-review");
  click("amounts-visibility");
  expect(find("cycle-funding-confirm")).toBeNull();
  click("amounts-visibility"); act(oldReview); act(oldStart);
  expect(find("begin-practice")).toBeNull();
  click("edit"); write("quantity","3"); click("review-offer");
  act(oldReview); act(oldStart);
  expect(find("begin-practice")).toBeNull();
  click("no-spend"); click("review-offer"); click("begin-practice");
  expect(get("cycle-paper-step")).toBeVisible();
  expect(find("handover-handedOver")).toBeNull();
  noIO();
});
