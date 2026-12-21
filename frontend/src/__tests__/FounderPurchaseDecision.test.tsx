import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { formatPaise } from "../i18n/localNumbers";
import type { ConfirmedPurchase, StewardedQuoteSnapshot } from "../features/founder_local_journey/reviewed-cost-line";
import { trialCostCopy } from "../features/founder_local_journey/trial-cost-copy";

const locales = ["en", "te", "hi"] as const;
type Locale = typeof locales[number];
const url = window.location.href;
const get = (name: string) => screen.getByTestId("local-founder-" + name);
const find = (name: string) => screen.queryByTestId("local-founder-" + name);
const click = (name: string) => fireEvent.click(get(name));
const write = (name: string, value: string) => fireEvent.change(get(name), { target: { value } });
const scopedDate = "2031-05-04";
const purchase = { item: "Fictional packing material", spec: "Reinforced grade C", unit: "carton", delivery: "Supplier delivery area A" };
const draft = (text: string) => ({ text, locale: "en" } as const);
const snapshot = (request: ConfirmedPurchase): StewardedQuoteSnapshot => ({
  state: "reviewed", permission: "approvedForReuse", request, role: "purchaseDelivery",
  sourceRef: "fixture-quote-three", releaseRef: "fixture-release", recordRevision: 2,
  asOf: scopedDate, reviewedOn: "2031-05-03", reviewBy: "2031-06-01",
  quoteScope: { ...purchase, quantity: draft("3") },
  terms: { issued: "2031-05-01", validThrough: "2031-05-10", basis: "perUnit", price: draft("80"),
    tax: { mode: "additional", amount: draft("12") }, freight: { mode: "additional", amount: draft("8") } },
});
const native = (locale: Locale, value: number) => String.fromCharCode((locale === "te" ? 0x0c66 : locale === "hi" ? 0x0966 : 48) + value);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.doUnmock("../features/founder_local_journey/procurement-quote-port");
  window.history.replaceState(null, "", url);
});

async function mount(locale: Locale, reader?: (request: ConfirmedPurchase) => unknown,
    options: { date?: boolean; terms?: "complete" | "partial"; funds?: string } = {}) {
  vi.resetModules();
  if (reader) vi.doMock("../features/founder_local_journey/procurement-quote-port", () => ({ currentProcurementQuoteReader: reader }));
  else vi.doUnmock("../features/founder_local_journey/procurement-quote-port");
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetch = vi.fn().mockRejectedValue(Error("External I/O forbidden"));
  const db = vi.fn(), worker = vi.fn(), socket = vi.fn();
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => { throw Error("XHR forbidden"); });
  const writes = vi.spyOn(Storage.prototype, "setItem"), reads = vi.spyOn(Storage.prototype, "getItem");
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("indexedDB", { open: db });
  vi.stubGlobal("Worker", worker);
  vi.stubGlobal("WebSocket", socket);
  window.history.replaceState(null, "", "/#/founder-canvas");
  const { App } = await import("../App");
  render(<App initialLanguage={locale} />);
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult");
  click("mode-critique");
  write("offer", "Fictional output: packaged repairs");
  write("unit", "finished repair");
  fireEvent.click(get("scope").querySelector("summary")!);
  for (const [role, place] of Object.entries({ work: "Work area W", sell: "Selling area X", deliver: "Buyer delivery area Y" }))
    write(role, place);
  if (options.date !== false) write("asOf", scopedDate);
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  click("cash-estimate");
  write("unitCost", "95.25");
  write("fixedCost", "25");
  write("businessCash", options.funds ?? "216");
  if (options.terms !== "partial") click("terms-complete");
  click("review-offer");
  expect(get("accepted")).toHaveAttribute("data-intent", "critique");
  click("purchase-toggle");
  return () => {
    for (const spy of [fetch, db, worker, socket, xhr, writes, reads]) expect(spy).not.toHaveBeenCalled();
  };
}

function fill(locale: Locale, quantity = 3) {
  for (const [field, value] of Object.entries(purchase)) write("purchase-" + field, value);
  write("purchase-quantity", native(locale, quantity));
}
function retain(button: string): () => void {
  const node = get(button);
  const key = Object.keys(node).find(key => key.startsWith("__reactProps$"));
  const callback = key && Reflect.get(node, key)?.onClick;
  if (typeof callback !== "function") throw Error("Expected committed control " + button);
  return callback;
}

test.each(locales)("%s actual App, no fixture: a complete founder estimate is not a backed quote or price", async locale => {
  const noIO = await mount(locale);
  const copy = trialCostCopy[locale];
  expect(get("purchase-item")).toHaveValue("");
  expect(get("purchase-quantity")).toHaveValue("");
  expect(get("purchase-delivery")).toHaveValue("");
  expect(get("purchase-next")).toHaveTextContent(copy.next.needQuote);
  fill(locale);
  click("purchase-review");
  expect(get("purchase-evidence")).toHaveAttribute("data-status", "unknown");
  expect(get("purchase-verified-total")).toHaveTextContent(copy.totalUnverified);
  expect(get("purchase-founder-estimate")).toHaveTextContent(formatPaise(21_550, locale));
  expect(get("purchase-reported-cash")).toHaveTextContent(formatPaise(21_600, locale));
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
  expect(find("purchase-line")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
  noIO();
});

test.each(locales)("%s injected exact scoped quote supplies only one explicitly accepted cost line", async locale => {
  const reader = vi.fn(snapshot);
  const noIO = await mount(locale, reader);
  expect(reader).not.toHaveBeenCalled();
  fill(locale);
  click("purchase-review");
  expect(reader).toHaveBeenCalledOnce();
  const expected = reader.mock.calls[0]![0];
  expect(expected).toMatchObject({ role: "purchaseDelivery", intent: "critique", asOf: scopedDate,
    scope: { ...purchase, quantity: { text: native(locale, 3), locale } } });
  expect(JSON.stringify(expected)).not.toMatch(/finished repair|Work area|Selling area|Buyer delivery|216|95\.25/);
  expect(get("purchase-line")).toHaveAttribute("data-status", "preview");
  expect(get("purchase-landed")).toHaveTextContent(formatPaise(26_000, locale));
  expect(get("purchase-next")).toHaveAttribute("data-next", "needQuote");
  click("purchase-use");
  expect(reader).toHaveBeenCalledTimes(2);
  expect(reader.mock.calls[1]![0]).toBe(expected);
  expect(get("purchase-line")).toHaveAttribute("data-status", "accepted");
  expect(get("purchase-next")).toHaveAttribute("data-next", "lineExceedsCash");
  expect(get("purchase-founder-estimate")).toHaveTextContent(formatPaise(21_550, locale));
  expect(get("scenario-cash")).toHaveTextContent(formatPaise(21_550, locale));
  expect(get("purchase-verified-total")).toHaveAttribute("data-status", "unknown");
  expect(find("receipt")).not.toBeInTheDocument();
  noIO();
});

test("dated and purchase scope are explicit; no-spend uses the existing authoring transition", async () => {
  const noIO = await mount("en", undefined, { date: false, terms: "partial" });
  expect(get("purchase-founder-estimate")).toHaveAttribute("data-status", "unknown");
  expect(get("purchase-reported-cash")).toHaveTextContent(formatPaise(21_600, "en"));
  expect(get("purchase-next")).toHaveAttribute("data-next", "needPurchaseScope");
  expect(find("purchase-review")).not.toBeInTheDocument();
  click("purchase-no-spend");
  expect(find("purchase-check")).not.toBeInTheDocument();
  expect(get("cash-noSpend")).toHaveAttribute("aria-pressed", "true");
  click("review-offer");
  click("purchase-toggle");
  expect(get("purchase-next")).toHaveAttribute("data-next", "noSpend");
  expect(find("purchase-review")).not.toBeInTheDocument();
  noIO();
});

test("draft edit and Hide retire old quote selections, without copying quote or supplier text", async () => {
  const reader = vi.fn(snapshot);
  const noIO = await mount("en", reader);
  fill("en");
  click("purchase-review");
  const first = retain("purchase-use");
  write("purchase-spec", "Different grade");
  act(first);
  expect(find("purchase-line")).not.toBeInTheDocument();
  expect(reader).toHaveBeenCalledOnce();
  click("purchase-review");
  expect(get("purchase-evidence")).toHaveAttribute("data-status", "unknown");
  write("purchase-spec", purchase.spec);
  click("purchase-review");
  const oldUse = retain("purchase-use"), hide = retain("amounts-visibility");
  act(() => { hide(); oldUse(); });
  expect(find("purchase-check")).not.toBeInTheDocument();
  expect(get("route").outerHTML).not.toMatch(/fixture-quote-three|Supplier delivery area A/);
  click("amounts-visibility");
  click("purchase-toggle");
  act(oldUse);
  expect(get("purchase-item")).toHaveValue("");
  expect(find("purchase-line")).not.toBeInTheDocument();
  expect(reader).toHaveBeenCalledTimes(3);
  noIO();
});

test.each(["withdrawn", "revised"] as const)("%s between preview and Use cannot apply an old price", async change => {
  let current = true;
  const reader = vi.fn((request: ConfirmedPurchase) => {
    const record = snapshot(request);
    return current ? record : change === "withdrawn" ? { ...record, state: "withdrawn" } : { ...record, recordRevision: 3 };
  });
  const noIO = await mount("en", reader);
  fill("en");
  click("purchase-review");
  current = false;
  click("purchase-use");
  expect(reader).toHaveBeenCalledTimes(2);
  expect(find("purchase-line")).not.toBeInTheDocument();
  expect(get("purchase-evidence")).toHaveAttribute("data-status", "unknown");
  expect(get("purchase-next")).toHaveAttribute("data-next", "needQuote");
  noIO();
});


test("a retained quote choice cannot act when the existing Edit command has retired the reviewed case", async () => {
  const reader = vi.fn(snapshot);
  const noIO = await mount("en", reader);
  fill("en");
  click("purchase-review");
  const oldUse = retain("purchase-use"), edit = retain("edit");
  act(() => { edit(); oldUse(); });
  expect(reader).toHaveBeenCalledOnce();
  expect(find("purchase-check")).not.toBeInTheDocument();
  expect(get("offer")).toHaveValue("Fictional output: packaged repairs");
  click("review-offer");
  click("purchase-toggle");
  act(oldUse);
  expect(get("purchase-item")).toHaveValue("");
  expect(find("purchase-line")).not.toBeInTheDocument();
  expect(reader).toHaveBeenCalledOnce();
  noIO();
});
