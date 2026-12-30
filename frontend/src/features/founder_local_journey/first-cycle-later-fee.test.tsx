import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { formatPaise } from "../../i18n/localNumbers";

const previousUrl = window.location.href;
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const condition = () => get("decision-basis-condition");
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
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
test.each(locales)("actual %s cash before first payment and all-commitment cap each use their own basis", async locale => {
  const noIO = await setup(locale);
  form(locale); click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-cash","within");
  expect(get("cycle-result")).toHaveAttribute("data-cap","above");
  amount("cycle-total",8000,locale); amount("cycle-later-fee",3500,locale); amount("cycle-all-committed",11500,locale);
  amount("cycle-cap-overage",1500,locale); amount("cycle-cash-gap",0,locale);
  expect(get("cycle-later-funding")).toBeVisible();
  expect(condition()).toHaveAttribute("data-condition","overCap");
  expect(find("begin-practice")).toBeNull();
  noIO();
});

test("hypothetical ₹100 is ₹15 short on total commitments; even sufficient recovery still holds for later funds", async () => {
  const noIO = await setup("en");
  form("en","130");
  click("recovery-select"); write("recovery-unit-price","50"); write("recovery-paid-units","2");
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-cap","within");
  expect(get("cycle-result")).toHaveAttribute("data-cash","within");
  amount("recovery-all-paid",10000,"en"); amount("recovery-all-gap",1500,"en");
  expect(get("cycle-authority")).toHaveAttribute("data-status","fullCannotCover");
  expect(find("begin-practice")).toBeNull();
  write("recovery-unit-price","60"); click("cycle-review");
  expect(get("recovery-result")).toHaveAttribute("data-status","coversProjected");
  expect(get("cycle-authority")).toHaveAttribute("data-status","laterCashNeeded");
  expect(condition()).toHaveAttribute("data-condition","laterCashNeeded");
  expect(condition()).toHaveTextContent("do not confirm");
  expect(get("recovery-boundary")).toHaveTextContent("Not verified demand");
  expect(find("begin-practice")).toBeNull();
  noIO();
});

test("changing the fee and retained Review, Hide/restore, and unsettled Deferred all deny a payable continuation; paper remains", async () => {
  const noIO = await setup("te");
  form("te","130"); click("cycle-review");
  expect(condition()).toHaveAttribute("data-condition","laterCashNeeded");
  const old = retainedCycleReview();
  act(() => { write("cycle-later-amount",digits("te","36")); old(); });
  expect(find("cycle-all-committed")).toBeNull();
  expect(condition()).toHaveAttribute("data-condition","estimateReviewRequired");
  click("amounts-visibility");
  expect(find("cycle-later-fee")).toBeNull();
  click("amounts-visibility"); act(old);
  expect(find("cycle-later-funding")).toBeNull();
  expect(find("begin-practice")).toBeNull();
  if (!find("cycle-paidWork-basis")) click("cycle-toggle");
  switches("paidWork","deferred");
  click("cycle-review");
  expect(find("cycle-all-committed")).toBeNull();
  expect(find("begin-practice")).toBeNull();
  click("no-spend"); click("review-offer");
  expect(get("decision-basis-cost")).toHaveAttribute("data-grade","noSpend");
  click("begin-practice");
  expect(get("cycle-paper-step")).toBeVisible();
  expect(find("choose-try")).toBeNull();
  noIO();
});
