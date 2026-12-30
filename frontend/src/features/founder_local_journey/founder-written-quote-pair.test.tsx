import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { formatPaise } from "../../i18n/localNumbers";

const previousUrl = window.location.href;
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
function retain(part: string): () => void {
  const node = get(part);
  const key = Object.keys(node).find(k => k.startsWith("__reactProps$"));
  const callback = key && Reflect.get(node, key)?.onClick;
  if (typeof callback !== "function") throw Error("Missing committed " + part);
  return callback;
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
  const writes = vi.spyOn(Storage.prototype, "setItem"), reads = vi.spyOn(Storage.prototype, "getItem");
  const db = vi.fn(), worker = vi.fn(), socket = vi.fn();
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => { throw Error("No XHR"); });
  vi.stubGlobal("indexedDB", { open: db }); vi.stubGlobal("Worker", worker); vi.stubGlobal("WebSocket", socket);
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
  click("purchase-toggle");
  return () => { for (const spy of [fetch, writes, reads, db, worker, socket, xhr]) expect(spy).not.toHaveBeenCalled(); };
}

const locales = ["en","te","hi"] as const;
type Locale = typeof locales[number];
const digits = (locale: Locale, raw: string) => raw.replace(/[0-9]/g, n =>
  String.fromCharCode((locale === "te" ? 0x0c66 : locale === "hi" ? 0x0966 : 48) + Number(n)));
const money = (id: string, paise: number, locale: Locale) => expect(get(id)).toHaveTextContent(formatPaise(paise,locale));
const purchase = { item: "Packing material", spec: "Grade P", unit: "carton", delivery: "Supplier area A" };
function scope(locale: Locale) {
  for (const [field,value] of Object.entries(purchase)) write("purchase-" + field,value);
  write("purchase-quantity",digits(locale,"3"));
}
function form(locale: Locale, side: "a"|"b", opts: Record<string,string> = {}) {
  const key = "written-" + (side === "b" ? "b-" : "");
  const tier = side === "a" ? { basis:"perUnit", price:digits(locale,"83.40"), tax:"additional", taxAmount:digits(locale,"13"),
    freight:"additional", freightAmount:digits(locale,"8") }
    : { basis:"wholeLot", price:digits(locale,"260"), tax:"included", taxAmount:"", freight:"additional", freightAmount:digits(locale,"7.50") };
  for (const [field,value] of Object.entries({ issued:"2031-05-03", validThrough:"2031-05-04", ...tier, ...opts }))
    if (find(key + field)) write(key + field,value);
}
function review(side:"a"|"b", exact = true, due = true) {
  const key = "written-" + (side === "b" ? "b-" : "");
  if (exact && !(get(key+"exactMatch") as HTMLInputElement).checked) click(key+"exactMatch");
  if (due && !(get(key+"whollyDue") as HTMLInputElement).checked) click(key+"whollyDue");
  click(key+"review");
}
function cycle(locale: Locale) {
  click("cycle-toggle");
  for (const field of ["otherInputs","paidWork","buyerSide","otherUpfront"])
    write("cycle-" + field + "-basis","notApplicable");
  write("cycle-cap",digits(locale,"268"));
  write("cycle-cash",digits(locale,"300"));
}
function startPair(locale: Locale) {
  scope(locale); cycle(locale);
  click("written-toggle"); click("written-pair-toggle");
  form(locale,"a"); review("a");
}
test.each(locales)("actual %s: 271.20 and 267.50 for one lot; no winner and no estimate change before explicit Replace + Review", async locale => {
  const noIO = await setup(locale);
  startPair(locale);
  expect(get("written-scope")).toHaveTextContent(purchase.delivery);
  expect(get("written-check").querySelector("input[type=file]")).toBeNull();
  click("written-pair-compare");
  expect(get("written-pair-issue")).toBeVisible();
  expect(find("written-pair-total-a")).toBeNull();
  expect(find("written-landed")).toBeNull();
  form(locale,"b"); review("b");
  expect(find("written-pair-result")).toBeNull();
  click("written-pair-compare");
  expect(get("written-pair-result")).toHaveAttribute("data-source","founderEnteredQuote");
  money("written-pair-total-a",27120,locale); money("written-pair-total-b",26750,locale); money("written-pair-difference",370,locale);
  expect(get("written-pair-choose-a")).toHaveAttribute("aria-pressed","false");
  expect(get("written-pair-choose-b")).toHaveAttribute("aria-pressed","false");
  expect(find("cycle-replace-founder-quote")).toBeNull();
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  click("written-pair-choose-a");
  expect(get("written-pair-chosen")).toHaveAttribute("data-side","a");
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  expect(find("cycle-total")).toBeNull();
  click("cycle-replace-founder-quote");
  expect(get("cycle-namedPurchase-basis")).toHaveValue("founderQuote");
  expect(find("cycle-total")).toBeNull();
  expect(get("cycle-coverage")).not.toBeChecked();
  click("cycle-coverage"); click("cycle-review");
  money("cycle-total",27120,locale); money("cycle-cap-overage",320,locale);
  expect(get("cycle-priced-namedPurchase")).toHaveAttribute("data-source","founderEnteredQuote");
  expect(get("cycle-authority")).toHaveAttribute("data-status","overCap");
  click("written-pair-choose-b");
  expect(get("written-pair-chosen")).toHaveAttribute("data-side","b");
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  expect(find("cycle-total")).toBeNull();
  click("cycle-replace-founder-quote");
  click("cycle-coverage"); click("cycle-review");
  money("cycle-total",26750,locale);
  expect(get("cycle-authority")).toHaveAttribute("data-status","fitsThisCycle");
  expect(get("purchase-verified-total")).toHaveAttribute("data-status","unknown");
  noIO();
});

test("quote B expired/mismatched or not wholly due cannot reveal a pair; true ties show neither a difference nor a chosen side", async () => {
  const noIO = await setup("en"); startPair("en");
  form("en","b",{validThrough:"2031-05-03"}); review("b",false);
  expect(get("written-b-issue")).toHaveAttribute("data-issue","exactMatch");
  click("written-b-exactMatch");
  fireEvent.click(get("written-b-whollyDue"));
  review("b",true,false);
  expect(get("written-b-issue")).toHaveAttribute("data-issue","whollyDue");
  review("b");
  expect(get("written-b-issue")).toHaveAttribute("data-issue","date");
  click("written-pair-compare");
  expect(find("written-pair-result")).toBeNull();
  form("en","b",{basis:"perUnit",price:"83.40",tax:"additional",taxAmount:"13",freight:"additional",freightAmount:"8"});
  review("b"); click("written-pair-compare");
  expect(get("written-pair-result")).toHaveAttribute("data-equal","true");
  expect(get("written-pair-tie")).toBeVisible();
  expect(find("written-pair-difference")).toBeNull();
  expect(find("written-pair-chosen")).toBeNull();
  expect(find("cycle-replace-founder-quote")).toBeNull();
  noIO();
});

test("editing the unselected quote retires both the comparison and selected cost authority; Hide and scope reject old actions", async () => {
  const noIO = await setup("en"); startPair("en");
  form("en","b"); review("b"); click("written-pair-compare");
  const oldCompare=retain("written-pair-compare"), oldPick=retain("written-pair-choose-a");
  click("written-pair-choose-b");
  const oldReplace=retain("cycle-replace-founder-quote");
  click("cycle-replace-founder-quote"); click("cycle-coverage"); click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status","fitsThisCycle");
  const oldStart=retain("begin-practice");
  act(() => { write("written-price","84.40"); oldCompare(); oldPick(); oldReplace(); oldStart(); });
  expect(find("written-pair-result")).toBeNull();
  expect(find("written-pair-chosen")).toBeNull();
  expect(find("cycle-total")).toBeNull();
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  expect(find("handover-handedOver")).toBeNull();
  review("a"); click("written-pair-compare"); expect(get("written-pair-result")).toBeVisible();
  write("purchase-unit","spool"); act(oldCompare); act(oldPick);
  expect(find("written-pair-result")).toBeNull();
  expect(get("written-price")).toHaveValue(""); expect(get("written-b-price")).toHaveValue("");
  click("amounts-visibility");
  expect(find("written-check")).toBeNull();
  click("amounts-visibility"); act(oldCompare); act(oldPick); act(oldReplace); act(oldStart);
  expect(find("written-pair-result")).toBeNull();
  expect(find("begin-practice")).toBeNull();
  noIO();
});

test("entering and leaving a pair never revive single-quote authority; a fresh single review still works", async () => {
  const noIO = await setup("en");
  scope("en"); cycle("en");
  click("written-toggle"); form("en","a"); review("a");
  money("written-landed",27120,"en");
  const oldSingle=retain("cycle-replace-founder-quote");
  click("written-pair-toggle"); act(oldSingle);
  expect(find("cycle-replace-founder-quote")).toBeNull();
  click("written-pair-toggle"); act(oldSingle);
  expect(find("written-preview")).toBeNull();
  expect(get("written-exactMatch")).not.toBeChecked();
  expect(find("cycle-replace-founder-quote")).toBeNull();
  expect(get("written-price")).toHaveValue("83.40");
  review("a"); money("written-landed",27120,"en");
  expect(get("cycle-replace-founder-quote")).toBeVisible();
  click("no-spend"); click("review-offer"); click("begin-practice");
  expect(get("cycle-paper-step")).toBeVisible();
  expect(find("written-pair-result")).toBeNull();
  noIO();
});
