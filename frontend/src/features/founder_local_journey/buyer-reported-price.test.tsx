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
  if (typeof callback !== "function") throw Error("Missing current handler " + part);
  return () => callback();
}
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  window.history.replaceState(null, "", previousUrl);
});

async function setup(locale: Locale, opts: { noSellingArea?: boolean; noChannel?: boolean } = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetch = vi.fn().mockRejectedValue(Error("Offline only"));
  vi.stubGlobal("fetch", fetch);
  const writes = vi.spyOn(Storage.prototype, "setItem"), reads = vi.spyOn(Storage.prototype, "getItem");
  const db = vi.fn(), worker = vi.fn(), socket = vi.fn();
  vi.stubGlobal("indexedDB", { open: db }); vi.stubGlobal("Worker", worker); vi.stubGlobal("WebSocket", socket);
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => { throw Error("No external I/O"); });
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
  write("work", "Example work area"); write("deliver", "Example delivery area");
  if (!opts.noSellingArea) write("sell", "Example sales area");
  if (!opts.noChannel) click("selling-channel-direct");
  write("asOf", "2031-05-04");
  click("cash-estimate"); write("unitCost", "40"); click("terms-noOther"); write("businessCash", "300");
  click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  return () => { for (const spy of [fetch, writes, reads, db, worker, socket, xhr]) expect(spy).not.toHaveBeenCalled(); };
}

const locales = ["en", "te", "hi"] as const;
type Locale = typeof locales[number];
const digits = (locale: Locale, raw: string) => raw.replace(/[0-9]/g, d =>
  String.fromCharCode((locale === "te" ? 0x0c66 : locale === "hi" ? 0x0966 : 48) + Number(d)));
const amount = (key: string, paise: number, locale: Locale) => expect(get(key)).toHaveTextContent(formatPaise(paise, locale));
function choose(field: string, kind: string) { write("cycle-" + field + "-basis", kind); }
function cost(locale: Locale, mixed = false) {
  click("cycle-toggle");
  for (const field of ["namedPurchase","otherInputs","buyerSide"]) choose(field,"notApplicable");
  if (mixed) {
    choose("paidWork","laterCommitment");
    write("cycle-later-role","paidHelp");
    write("cycle-later-label","Later paid help");
    write("cycle-later-amount",digits(locale,"35")); click("cycle-later-confirm");
    choose("otherUpfront","wholeCycle");
    write("cycle-otherUpfront-charge","utilities"); write("cycle-otherUpfront-amount",digits(locale,"125"));
  } else {
    choose("paidWork","wholeCycle"); write("cycle-paidWork-amount",digits(locale,"160"));
    choose("otherUpfront","notApplicable");
  }
  write("cycle-cap",digits(locale,"150")); write("cycle-cash",digits(locale,"300"));
  click("cycle-coverage"); click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status","overCap");
}
function observation(locale: Locale, reported = true) {
  click("customer-open");
  click("customer-hypothesis-repeatNeed");
  write("customer-price",digits(locale,"80")); click("customer-review-question");
  click("customer-finding-observedNotAtPrice");
  if (reported) click("customer-reported-price-toggle");
}
function specify(locale: Locale, price: string, day = "2031-05-04", confirm = true) {
  write("customer-reported-price",digits(locale,price));
  write("customer-reported-day",day);
  if (confirm && !(get("customer-reported-confirm") as HTMLInputElement).checked) click("customer-reported-confirm");
  click("customer-review-finding");
}
const readback = () => get("customer-reported-result");

test.each(locales)("actual %s: same-lot 3×50 upper ₹150 falls ₹10 short; 3×55 could cover, not authority", async locale => {
  const noIO = await setup(locale); cost(locale); observation(locale);
  expect(get("customer-reported-day")).toHaveValue("");
  specify(locale,"50");
  expect(readback()).toHaveAttribute("data-status","shortEvenAllPaid");
  amount("customer-reported-upper",15000,locale); amount("customer-reported-cost",16000,locale);
  amount("customer-reported-gap",1000,locale);
  expect(find("begin-practice")).toBeNull();
  specify(locale,"55");
  expect(readback()).toHaveAttribute("data-status","couldCover");
  amount("customer-reported-upper",16500,locale);
  expect(find("customer-reported-gap")).toBeNull();
  expect(get("customer-result")).toHaveAttribute("data-evidence","noneAdmitted");
  expect(get("cycle-authority")).toHaveAttribute("data-status","overCap");
  expect(find("begin-practice")).toBeNull(); expect(find("receipt")).toBeNull();
  click("customer-use-reported-price");
  expect(get("customer-revision-price")).toHaveValue(digits(locale,"55"));
  expect(get("customer-revision-offer")).toHaveValue(""); expect(get("customer-revision-quantity")).toHaveValue("");
  click("customer-revision-create");
  expect(find("customer-revision-issue")).not.toBeNull(); expect(find("receipt")).toBeNull();
  write("customer-revision-offer","Revised repairs"); write("customer-revision-quantity",digits(locale,"3"));
  click("customer-revision-create");
  expect(get("offer")).toHaveValue("Revised repairs");
  expect(get("revised-trial-price")).toHaveTextContent(digits(locale,"55"));
  expect(get("asOf")).toHaveValue("");
  expect(find("cycle-authority")).toBeNull(); expect(find("customer-reported-result")).toBeNull();
  expect(find("begin-practice")).toBeNull();
  noIO();
});

test("blunt objection/no number remains reviewable and a different observation date or unconfirmed scope never produces a delta", async () => {
  const noIO = await setup("en"); cost("en"); observation("en",false);
  click("customer-review-finding");
  expect(get("customer-result")).toHaveAttribute("data-next","revisePrice");
  expect(find("customer-reported-result")).toBeNull();
  click("customer-reported-price-toggle");
  specify("en","55","2031-05-05");
  expect(readback()).toHaveAttribute("data-reason","day");
  expect(find("customer-reported-upper")).toBeNull();
  specify("en","55","2031-05-04",false);
  expect(readback()).toHaveAttribute("data-reason","scope");
  expect(find("customer-use-reported-price")).toBeNull();
  click("customer-reported-price-toggle"); click("customer-review-finding");
  expect(get("customer-result")).toHaveAttribute("data-next","revisePrice");
  click("customer-next"); expect(get("customer-revision-price")).toHaveValue("");
  noIO();
});

test.each([
  ["sell","scope"],["channel","scope"],["mixed","cost"],
] as const)("actual App missing/mismatched %s authority cannot use non-comparable costs", async (kind, reason) => {
  const noIO = await setup("en",{ noSellingArea:kind==="sell",noChannel:kind==="channel" });
  cost("en",kind==="mixed"); observation("en"); specify("en","55");
  expect(readback()).toHaveAttribute("data-status","check");
  expect(readback()).toHaveAttribute("data-reason",reason);
  expect(find("customer-reported-upper")).toBeNull();
  expect(find("customer-reported-gap")).toBeNull();
  expect(find("customer-use-reported-price")).toBeNull();
  expect(find("begin-practice")).toBeNull();
  noIO();
});

test("retained use/review cannot fill a revised trial after amount/date edit, Hide, or a new finding; paper fallback remains", async () => {
  const noIO = await setup("te"); cost("te"); observation("te"); specify("te","55");
  const staleUse=retain("customer-use-reported-price"), staleReview=retain("customer-review-finding");
  act(() => { write("customer-reported-day","2031-05-05"); staleUse(); staleReview(); });
  expect(find("customer-revision")).toBeNull(); expect(find("customer-reported-result")).toBeNull();
  specify("te","55"); expect(readback()).toHaveAttribute("data-status","couldCover");
  click("customer-finding-hypothetical"); act(staleUse);
  expect(find("customer-reported-price-toggle")).toBeNull();
  click("customer-finding-observedNotAtPrice"); click("customer-reported-price-toggle"); specify("te","55");
  const maskedUse=retain("customer-use-reported-price");
  click("amounts-visibility");
  expect(find("customer-reported-result")).toBeNull();
  click("amounts-visibility"); act(maskedUse);
  expect(find("customer-revision")).toBeNull(); expect(find("customer-reported-result")).toBeNull();
  click("no-spend"); click("review-offer"); click("begin-practice");
  expect(get("cycle-paper-step")).toBeVisible();
  expect(find("customer-reported-result")).toBeNull();
  noIO();
});
