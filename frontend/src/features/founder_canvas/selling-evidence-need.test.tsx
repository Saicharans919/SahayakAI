import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

type Locale = "en" | "te" | "hi";
const originalUrl = window.location.href;
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
const app = (part: string) => screen.getByTestId("founder-canvas-" + part);
const q = (part: string) => app("question-" + part);
const s = (part: string) => q("selling-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-question-" + part);
const sellFind = (part: string) => find("selling-" + part);
const click = (part: string) => fireEvent.click(s(part));
const fill = (field: string, text: string) => fireEvent.change(s("field-" + field), { target: { value: text } });
const queries = {
  en: "What are current wholesale prices for dry maize per quintal at the market?",
  te: "  ఈ మండీలో ఇవాళ ఎండిన మొక్కజొన్న గింజల కిలోకి ఎంత చెల్లిస్తున్నారు?  ",
  hi: "  आज का भाव क्या है, मंडी में मक्का थोक में?  ",
} as const;
const market = "  Fictional मंडी సంత  ";
const reportFields = { dayKind: "trading", tradeDay: "2032-02-29", asOfDay: "2032-02-29", asOfStatus: "confirmed", market, commodity: "Fictional dry maize",
  form: "dried", grade: "Grade 2", unit: "quintal", statistic: "modal", sameRow: "same" };
const buyerFields = { sellingArea: "Fictional western area", offer: "Fictional dry maize", unit: "basket",
  payment: "atHandover", deductions: "deductionsStated", collection: "buyerPickup" };

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers();
  if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
  history.replaceState(null, "", originalUrl);
});

function callback(node: HTMLElement, event: "onClick" | "onChange"): (argument?: unknown) => void {
  const key = Object.keys(node).find(k => k.startsWith("__reactProps$"));
  const cb = key && Reflect.get(node, key)?.[event];
  if (typeof cb !== "function") throw Error("Missing current " + event);
  return cb;
}
function openQuestion(locale: Locale) {
  if (!(q("panel") as HTMLDetailsElement).open) fireEvent.click(q("open"));
  fireEvent.change(q("input"), { target: { value: queries[locale] } });
  fireEvent.click(q("check"));
  expect(q("result")).toHaveAttribute("data-kind", "localPriceUnavailable");
}
async function chooseSell() {
  fireEvent.click(q("price-sell"));
  return screen.findByTestId("founder-canvas-question-selling-panel");
}
function check(fields: Record<string,string>) {
  for (const [field, value] of Object.entries(fields)) fill(field, value);
  click("review");
}
function next(field: string, issue: string) {
  expect(s("next-question")).toHaveAttribute("data-field", field);
  expect(s("next-question")).toHaveAttribute("data-issue", issue);
  expect(sellFind("readback")).toBeNull();
}
function readback(claim: string) {
  expect(s("readback")).toHaveAttribute("data-claim", claim);
  expect(s("readback")).toHaveAttribute("data-evidence", "noneAdmitted");
  expect(s("readback").querySelector("a, [data-paise], [data-practice]")).toBeNull();
  expect(s("readback")).not.toHaveTextContent("₹");
  expect(find("follow")).toBeNull();
}
async function begin(locale: Locale) {
  fireEvent.click(await screen.findByTestId("open-founder-canvas", {}, { timeout: 7000 }));
  fireEvent.click(await screen.findByTestId("founder-canvas-adult", {}, { timeout: 7000 }));
  fireEvent.click(app("begin"));
  // Keep Buy's normal follow action usable as the control without copying this.
  fireEvent.change(app("idea"), { target: { value: "Fictional produce stall" } });
  openQuestion(locale);
}
async function actual(locale: Locale) {
  vi.resetModules();
  vi.setSystemTime(new Date(2032, 1, 29, 12));
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "false");
  const fetch = vi.fn().mockRejectedValue(Error("No actual network"));
  const conn = vi.fn().mockImplementation(() => { throw Error("No actual IO"); });
  const clipboard = vi.fn();
  vi.stubGlobal("fetch", fetch); vi.stubGlobal("indexedDB", { open: conn });
  vi.stubGlobal("Worker", conn); vi.stubGlobal("WebSocket", conn);
  vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(conn);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });
  const writes = vi.spyOn(Storage.prototype, "setItem");
  const { App } = await import("../../App");
  history.replaceState(null, "", "/");
  render(<App initialLanguage={locale} />);
  await begin(locale);
  const baseline = [fetch, conn, writes].map(spy => spy.mock.calls.length);
  return () => {
    expect(baseline).toEqual([fetch, conn, writes].map(spy => spy.mock.calls.length));
    expect(clipboard).not.toHaveBeenCalled();
  };
}

test.each(["en", "te", "hi"] as const)("actual %s Canvas: one exact wholesale-report need, not a price or route", async locale => {
  const noExtraIO = await actual(locale);
  expect(sellFind("panel")).toBeNull();
  await chooseSell();
  expect(sellFind("field-market")).toBeNull();
  click("mode-wholesale");
  expect(s("field-dayKind")).toHaveValue("");
  expect(s("field-asOfDay")).toHaveValue("");
  expect(s("field-asOfStatus")).toHaveValue("");
  expect(s("field-market")).toHaveValue("");
  expect(s("field-statistic")).toHaveValue("");
  click("review"); next("dayKind", "missing");
  check({ ...reportFields, dayKind: "posted" }); next("dayKind", "conflict");
  fill("dayKind", "trading"); expect(sellFind("next-question")).toBeNull();
  fill("asOfDay", ""); click("review"); next("asOfDay", "missing");
  fill("asOfDay", "2032-02-28"); expect(s("field-asOfStatus")).toHaveValue("");
  click("review"); next("asOfStatus", "missing");
  fill("asOfStatus", "confirmed"); click("review"); next("tradeDay", "conflict");
  expect(s("next-question")).toHaveAttribute("data-reason", "tradeAfterAsOf");
  fill("tradeDay", "2032-03-01"); fill("asOfDay", "2032-03-02");
  fill("asOfStatus", "confirmed"); click("review"); next("asOfDay", "conflict");
  expect(s("next-question")).toHaveAttribute("data-reason", "asOfInFuture");
  fill("tradeDay", "2032-02-29"); fill("asOfDay", "2032-02-29"); fill("asOfStatus", "confirmed");
  fill("sameRow", "different"); click("review"); next("sameRow", "conflict");
  fill("sameRow", "same"); click("review"); readback("historicalWholesaleReport");
  expect(s("read-market").textContent).toBe(market);
  expect(s("read-tradeDay")).toHaveTextContent("2032-02-29");
  expect(s("read-asOfDay")).toHaveTextContent("2032-02-29");
  expect(s("read-unit")).toHaveTextContent("quintal");
  if (locale === "en") {
    // Check has no fallback to a UTC or invented day if the local clock is unavailable.
    const clock = vi.spyOn(Date.prototype, "getFullYear").mockReturnValueOnce(Number.NaN);
    click("review"); next("asOfDay", "missing");
    expect(s("next-question")).toHaveAttribute("data-reason", "checkingDayUnavailable");
    clock.mockRestore();
    click("review"); readback("historicalWholesaleReport");
    const oldReview = callback(s("review"), "onClick");
    act(() => { fill("asOfDay", "2032-02-28"); oldReview(); });
    expect(sellFind("readback")).toBeNull();
    expect(s("field-asOfStatus")).toHaveValue("");
  }
  expect(sellFind("read-offer")).toBeNull();
  expect(q("input")).toHaveValue(queries[locale]);
  expect(fireEvent.keyDown(s("field-market"), { key: "Enter" })).toBe(false);
  expect(screen.queryByTestId("founder-canvas-trial")).toBeNull();
  if (locale === "te") {
    // This nearby wording still abstains in the unchanged legacy guide.
    fireEvent.change(q("input"), { target: { value: "  ఈ వారం మా దగ్గర మొక్కజొన్న టోకు ధరలు ఎలా ఉన్నాయో చెప్పగలరా?  " } });
    fireEvent.click(q("check"));
    expect(q("result")).toHaveAttribute("data-kind", "cannotAnswerOffline");
    expect(sellFind("panel")).toBeNull();
  }
  noExtraIO();
});

test("actual buyer terms are distinct, no missing or contact-shaped field silently checks, and Pause/Buy/Unsure stay explicit", async () => {
  const noExtraIO = await actual("en");
  await chooseSell(); click("mode-wholesale"); check(reportFields); readback("historicalWholesaleReport");
  const legacyReview = callback(s("review"), "onClick");
  click("mode-buyerTerms");
  act(legacyReview);
  expect(sellFind("readback")).toBeNull();
  expect(sellFind("field-market")).toBeNull();
  expect(sellFind("field-asOfDay")).toBeNull();
  expect(s("field-unit")).toHaveValue("");
  check({ ...buyerFields, payment: "unsure" }); next("payment", "missing");
  fill("payment", "atHandover"); fill("collection", "unsure"); click("review"); next("collection", "missing");
  fill("collection", "buyerPickup");
  fill("sellingArea", "Synthetic +00 000-777-1234");
  expect(s("field-sellingArea")).toHaveValue("");
  click("review"); next("sellingArea", "withheld");
  fill("sellingArea", buyerFields.sellingArea); click("review"); readback("prospectiveBuyerTerms");
  expect(sellFind("read-statistic")).toBeNull();
  expect(s("paper-brief")).toHaveTextContent("not a market price or commitment");
  const old = callback(s("review"), "onClick");
  act(() => { callback(s("pause"), "onClick")(); old(); });
  expect(sellFind("readback")).toBeNull();
  expect(sellFind("field-sellingArea")).toBeNull();
  click("mode-buyerTerms");
  expect(s("field-sellingArea")).toHaveValue("");
  fireEvent.click(q("price-buy"));
  expect(sellFind("panel")).toBeNull();
  expect(q("follow")).toHaveAttribute("data-practice", "writtenQuoteTerms");
  fireEvent.click(q("price-unsure"));
  expect(find("price-unsure-note")).toBeVisible();
  expect(sellFind("panel")).toBeNull();
  expect(find("follow")).toBeNull();
  noExtraIO();
});

test("actual parent edit, coalesced close/reopen, Hide and Exit retire old drafts and clicks", async () => {
  const noExtraIO = await actual("hi");
  await chooseSell(); click("mode-wholesale"); check(reportFields);
  const review = callback(s("review"), "onClick"), mode = callback(s("mode-buyerTerms"), "onClick");
  const change = callback(s("field-market"), "onChange");
  act(() => {
    fireEvent.click(q("open")); fireEvent.click(q("open"));
    review(); mode(); change({ target: { value: "Other stale market" } });
  });
  expect(sellFind("panel")).toBeNull();
  expect(q("panel")).toHaveAttribute("open");
  await chooseSell(); expect(sellFind("readback")).toBeNull();
  click("mode-wholesale"); expect(s("field-market")).toHaveValue("");
  check(reportFields); readback("historicalWholesaleReport");
  act(() => { fireEvent.change(q("input"), { target: { value: queries.hi + " " } }); review(); });
  expect(sellFind("panel")).toBeNull();
  openQuestion("hi"); await chooseSell(); click("mode-wholesale"); check(reportFields);
  const postMask = callback(s("review"), "onClick");
  fireEvent.click(screen.getByTestId("header-privacy-toggle"));
  expect(find("panel")).toBeNull();
  act(postMask);
  fireEvent.click(screen.getByTestId("header-privacy-toggle"));
  await waitFor(() => expect(q("input")).toHaveValue(""));
  expect(sellFind("panel")).toBeNull();
  openQuestion("hi"); await chooseSell(); click("mode-wholesale"); check(reportFields);
  const postExit = callback(s("review"), "onClick");
  fireEvent.click(app("exit"));
  act(postExit);
  expect(sellFind("panel")).toBeNull();
  await begin("hi"); await chooseSell(); click("mode-wholesale");
  expect(s("field-market")).toHaveValue("");
  noExtraIO();
});
