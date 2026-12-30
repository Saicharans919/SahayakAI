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
    options: { date?: boolean; terms?: "complete" | "partial"; funds?: string; mode?: "critique" | "operate";
      capacity?: string; tool?: "available" | "unavailable"; quantity?: string } = {}) {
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
  click("mode-" + (options.mode ?? "critique"));
  write("offer", "Fictional output: packaged repairs");
  write("unit", "finished repair");
  fireEvent.click(get("scope").querySelector("summary")!);
  for (const [role, place] of Object.entries({ work: "Work area W", sell: "Selling area X", deliver: "Buyer delivery area Y" }))
    write(role, place);
  if (options.date !== false) write("asOf", scopedDate);
  write("quantity", options.quantity ?? "2");
  if (options.capacity !== "") write("availableMinutes", options.capacity ?? "60");
  write("minutesPerUnit", "20");
  if (options.tool) click("resource-" + options.tool);
  click("cash-estimate");
  write("unitCost", "95.25");
  write("fixedCost", "25");
  write("businessCash", options.funds ?? "216");
  if (options.terms !== "partial") click("terms-complete");
  click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  expect(get("accepted")).toHaveAttribute("data-intent", options.mode ?? "critique");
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
}, 15_000);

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
}, 15_000);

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


function cycleBasis(row: string, value: string) {
  fireEvent.change(get("cycle-" + row + "-basis"), { target: { value } });
}

function selectCharge(row: string, value: string) {
  fireEvent.change(get("cycle-" + row + "-charge"), { target: { value } });
}

function fullCycle(locale: Locale) {
  cycleBasis("namedPurchase", "wholeCycle");
  write("cycle-namedPurchase-amount", "200");
  cycleBasis("otherInputs", "perOutput");
  write("cycle-otherInputs-amount", native(locale, 1) + native(locale, 2) + "." + native(locale, 2) + native(locale, 5));
  cycleBasis("paidWork", "wholeCycle");
  write("cycle-paidWork-amount", "25");
  cycleBasis("buyerSide", "wholeCycle");
  write("cycle-buyerSide-amount", "10");
  cycleBasis("otherUpfront", "notApplicable");
  write("cycle-cap", "300");
  write("cycle-cash", "300");
}

test.each(locales)("%s actual App: five itemized rows, distinct cap and cash, no source or old-estimate substitution", async locale => {
  const noIO = await mount(locale);
  click("cycle-toggle");
  expect(get("cycle-cap")).toHaveValue("");
  expect(get("cycle-cash")).toHaveValue("");
  fill(locale);
  fullCycle(locale);
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-reason", "coverage");
  expect(find("cycle-total")).not.toBeInTheDocument();
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(25_950, locale));
  expect(get("cycle-next")).toHaveAttribute("data-next", "fitsThisCycle");
  expect(get("purchase-founder-estimate")).toHaveTextContent(formatPaise(21_550, locale));
  expect(get("purchase-reported-cash")).toHaveTextContent(formatPaise(21_600, locale));
  expect(find("cycle-replace-quote")).not.toBeInTheDocument();
  expect(get("purchase-verified-total")).toHaveAttribute("data-status", "unknown");
  write("cycle-cap", "0");
  write("cycle-cash", "");
  expect(find("cycle-total")).not.toBeInTheDocument();
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-cap", "above");
  expect(get("cycle-result")).toHaveAttribute("data-cash", "unknown");
  expect(get("cycle-next")).toHaveAttribute("data-next", "overCap");
  write("cycle-cap", "259.50");
  write("cycle-cash", "259.50");
  click("cycle-review");
  expect(get("cycle-next")).toHaveAttribute("data-next", "fitsThisCycle");
  write("cycle-cap", "-10");
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-reason", "invalidCap");
  expect(find("cycle-total")).not.toBeInTheDocument();
  write("cycle-cap", "259.50");
  cycleBasis("paidWork", "deferred");
  expect(find("cycle-total")).not.toBeInTheDocument();
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-reason", "deferredRow");
  expect(find("cycle-total")).not.toBeInTheDocument();
  noIO();
});

test.each(locales)("%s actual App: explicitly replacing the matching named lot changes a real estimate, not the old scenario", async locale => {
  const reader = vi.fn(snapshot);
  const noIO = await mount(locale, reader);
  fill(locale);
  click("cycle-toggle");
  fullCycle(locale);
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(25_950, locale));
  click("purchase-review");
  click("purchase-use");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(25_950, locale));
  expect(get("cycle-namedPurchase-amount")).toHaveValue("200");
  expect(reader).toHaveBeenCalledTimes(2);
  click("cycle-replace-quote");
  expect(reader).toHaveBeenCalledTimes(3);
  expect(get("cycle-namedPurchase-basis")).toHaveValue("quote");
  expect(find("cycle-namedPurchase-amount")).not.toBeInTheDocument();
  expect(find("cycle-total")).not.toBeInTheDocument();
  expect(get("cycle-coverage")).not.toBeChecked();
  selectCharge("otherInputs", "additionalGoods");
  write("cycle-separate-item", "Paper sleeves");
  write("cycle-separate-spec", "Flat grade F");
  selectCharge("paidWork", "paidHelp");
  selectCharge("buyerSide", "buyerDelivery");
  expect(get("cycle-paidWork-amount")).toHaveValue("");
  write("cycle-otherInputs-amount", native(locale, 1) + native(locale, 2) + "." + native(locale, 2) + native(locale, 5));
  write("cycle-paidWork-amount", "25");
  write("cycle-buyerSide-amount", "10");
  click("cycle-coverage");
  click("cycle-review");
  expect(reader).toHaveBeenCalledTimes(4);
  expect(get("cycle-priced-namedPurchase")).toHaveAttribute("data-source", "oneReviewedQuote");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(31_950, locale));
  expect(get("cycle-next")).toHaveAttribute("data-next", "overBoth");
  expect(get("purchase-founder-estimate")).toHaveTextContent(formatPaise(21_550, locale));
  expect(get("purchase-verified-total")).toHaveAttribute("data-status", "unknown");
  expect(find("receipt")).not.toBeInTheDocument();
  noIO();
}, 15_000);

test("same-batch row edit disables a retained Review and purchase change or Hide retires its quote replacement", async () => {
  const reader = vi.fn(snapshot);
  const noIO = await mount("en", reader);
  fill("en");
  click("purchase-review");
  click("purchase-use");
  click("cycle-toggle");
  fullCycle("en");
  click("cycle-coverage");
  const button = get("cycle-review");
  const form = button.closest("form")!;
  const props = Object.keys(form).find(key => key.startsWith("__reactProps$"))!;
  const oldReview = Reflect.get(form, props).onSubmit as (e: { preventDefault: () => void }) => void;
  act(() => {
    write("cycle-buyerSide-amount", "11");
    oldReview({ preventDefault: () => {} });
  });
  expect(find("cycle-total")).not.toBeInTheDocument();
  expect(get("cycle-coverage")).not.toBeChecked();
  const replace = retain("cycle-replace-quote");
  act(() => { write("purchase-item", "Different synthetic purchase"); replace(); });
  expect(reader).toHaveBeenCalledTimes(2);
  expect(find("cycle-replace-quote")).not.toBeInTheDocument();
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  click("amounts-visibility");
  expect(find("cycle-check")).not.toBeInTheDocument();
  click("amounts-visibility");
  click("purchase-toggle");
  click("cycle-toggle");
  act(() => replace());
  expect(get("cycle-cap")).toHaveValue("");
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  expect(find("cycle-total")).not.toBeInTheDocument();
  noIO();
});

test("a withdrawn checked quote with an already selected row cannot produce a whole-cycle total when reviewed", async () => {
  let withdrawn = false;
  const reader = vi.fn((request: ConfirmedPurchase) => withdrawn ? { ...snapshot(request), state: "withdrawn" } : snapshot(request));
  const noIO = await mount("en", reader);
  fill("en");
  click("purchase-review");
  click("purchase-use");
  click("cycle-toggle");
  fullCycle("en");
  click("cycle-replace-quote");
  click("cycle-coverage");
  withdrawn = true;
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-reason", "quoteChanged");
  expect(find("cycle-total")).not.toBeInTheDocument();
  expect(find("purchase-line")).not.toBeInTheDocument();
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  expect(reader).toHaveBeenCalledTimes(4);
  noIO();
});


test("a service with no named purchase can itemize paid help without opening the quote form", async () => {
  const noIO = await mount("en");
  click("purchase-toggle");
  expect(find("purchase-item")).not.toBeInTheDocument();
  click("cycle-toggle");
  for (const field of ["namedPurchase", "otherInputs", "buyerSide", "otherUpfront"])
    cycleBasis(field, "notApplicable");
  cycleBasis("paidWork", "wholeCycle");
  write("cycle-paidWork-amount", "12");
  write("cycle-cap", "12");
  write("cycle-cash", "12");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(1200, "en"));
  expect(get("cycle-next")).toHaveAttribute("data-next", "fitsThisCycle");
  expect(find("purchase-item")).not.toBeInTheDocument();
  noIO();
});


test("actual Review with ₹20 supplier freight rejects duplicate unclassified Other and permits separately scoped ₹20", async () => {
  const reader = vi.fn((request: ConfirmedPurchase): StewardedQuoteSnapshot => {
    const s = snapshot(request);
    return { ...s, terms: { ...s.terms,
      tax: { mode: "additional", amount: draft("20") }, freight: { mode: "additional", amount: draft("20") } } };
  });
  const noIO = await mount("en", reader);
  fill("en");
  click("purchase-review");
  expect(get("purchase-landed")).toHaveTextContent(formatPaise(28_000, "en"));
  click("purchase-use");
  click("cycle-toggle");
  for (const field of ["otherInputs", "buyerSide", "otherUpfront"]) cycleBasis(field, "notApplicable");
  cycleBasis("paidWork", "wholeCycle");
  write("cycle-paidWork-amount", "20");
  write("cycle-cap", "300");
  write("cycle-cash", "290");
  click("cycle-replace-quote");
  selectCharge("paidWork", "paidHelp");
  write("cycle-paidWork-amount", "20");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(30_000, "en"));
  expect(get("cycle-cap-overage")).toHaveTextContent(formatPaise(0, "en"));
  expect(get("cycle-cash-gap")).toHaveTextContent(formatPaise(1000, "en"));

  cycleBasis("otherUpfront", "wholeCycle");
  write("cycle-otherUpfront-amount", "20");
  expect(get("cycle-otherUpfront-charge")).toHaveValue("");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-reason", "chargeScope");
  expect(get("cycle-result")).toHaveAttribute("data-row", "otherUpfront");
  expect(find("cycle-total")).not.toBeInTheDocument();
  expect(find("cycle-cap-overage")).not.toBeInTheDocument();
  expect(find("cycle-cash-gap")).not.toBeInTheDocument();

  selectCharge("otherUpfront", "utilities");
  expect(get("cycle-coverage")).not.toBeChecked();
  expect(get("cycle-otherUpfront-amount")).toHaveValue("");
  write("cycle-otherUpfront-amount", "20");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(32_000, "en"));
  expect(get("cycle-priced-otherUpfront")).toHaveAttribute("data-charge-role", "utilities");
  expect(get("cycle-cap-overage")).toHaveTextContent(formatPaise(2000, "en"));
  expect(get("cycle-cash-gap")).toHaveTextContent(formatPaise(3000, "en"));
  expect(get("cycle-next")).toHaveAttribute("data-next", "overBoth");
  expect(get("purchase-verified-total")).toHaveAttribute("data-status", "unknown");
  noIO();
});

function serviceCycle(cap: string, cash: string, disposition = "wholeCycle") {
  click("cycle-toggle");
  for (const field of ["namedPurchase", "otherInputs", "buyerSide", "otherUpfront"])
    cycleBasis(field, "notApplicable");
  cycleBasis("paidWork", disposition);
  if (disposition === "wholeCycle") write("cycle-paidWork-amount", "259.50");
  write("cycle-cap", cap);
  write("cycle-cash", cash);
  click("cycle-coverage");
  click("cycle-review");
}

function payInPractice() {
  click("handover-handedOver");
  click("payment-cash");
  click("next-receipt");
}

test.each([
  ["overCap", "250", "300", "wholeCycle"],
  ["overCash", "300", "250", "wholeCycle"],
  ["overBoth", "0", "0", "wholeCycle"],
  ["needLimits", "", "", "wholeCycle"],
  ["incomplete", "300", "300", "unknown"],
  ["incomplete", "300", "300", "deferred"],
] as const)("itemized %s (%s / %s, %s) overrides a legacy fit and survives closing, editing and Hide", async (status, cap, cash, disposition) => {
  const noIO = await mount("en", undefined, { mode: "operate" });
  expect(get("constraint")).toHaveAttribute("data-binding", "neither");
  const oldStart = retain("begin-practice"), open = retain("cycle-toggle");
  act(() => { open(); oldStart(); });
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  click("cycle-toggle"); // close empty panel; cannot restore legacy
  serviceCycle(cap, cash, disposition);
  expect(get("cycle-authority")).toHaveAttribute("data-status", status);
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("decline-review")).not.toBeInTheDocument();
  click("cycle-toggle");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  click("amounts-visibility");
  expect(find("cycle-authority")).not.toBeInTheDocument();
  click("amounts-visibility");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  const pauseOrRevise = get("edit");
  expect(pauseOrRevise).toBeInTheDocument();
  click("edit");
  write("quantity", "1");
  click("review-offer");
  expect(get("accepted-quantity")).toHaveTextContent("1");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
  noIO();
}, 15_000);

test.each(locales)("%s actual App: exact itemized fit supersedes an over-cash earlier assumption; current receipt choices only", async locale => {
  const noIO = await mount(locale, undefined, { funds: "50", mode: "operate" });
  expect(get("constraint")).toHaveAttribute("data-binding", "cash");
  expect(find("begin-practice")).not.toBeInTheDocument();
  serviceCycle("259.50", "259.50");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(25_950, locale));
  expect(get("earlier-cash-basis")).toBeInTheDocument();
  expect(find("constraint")).not.toBeInTheDocument();
  expect(find("reduce")).not.toBeInTheDocument();
  const startFit = retain("begin-practice");
  act(() => { write("cycle-cash", "20"); startFit(); });
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "overCash");
  write("cycle-cash", "259.50");
  click("cycle-review");
  act(startFit);
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  click("begin-practice");
  payInPractice();
  expect(get("receipt")).toHaveAttribute("data-suggested", "keepRunning");
  expect(find("cycle-timing-unavailable")).not.toBeInTheDocument();
  expect(find("timing-toggle")).not.toBeInTheDocument();
  click("dated-cycle-toggle");
  expect(get("dated-cycle-required")).toHaveTextContent(formatPaise(25_950, locale));
  click("dated-cycle-same-cycle");
  write("dated-cycle-day", "2031-05-05");
  click("dated-cycle-confirm-funds");
  click("dated-cycle-review");
  expect(get("dated-cycle-result")).toHaveAttribute("data-state", "cycleNeedsCheck");
  write("dated-cycle-funds", "200");
  click("dated-cycle-review");
  expect(get("dated-cycle-gap")).toHaveTextContent(formatPaise(5_950, locale));
  expect(find("choose-keepRunning")).not.toBeInTheDocument();
  write("dated-cycle-funds", "259.50");
  click("dated-cycle-review");
  expect(get("dated-cycle-gap")).toHaveTextContent(formatPaise(0, locale));
  const oldKeep = retain("choose-keepRunning");
  click("choose-keepRunning");
  expect(get("receipt")).toHaveAttribute("data-chosen", "keepRunning");
  click("amounts-visibility");
  click("amounts-visibility");
  act(oldKeep);
  expect(get("receipt")).toHaveAttribute("data-reason", "firstCycleReviewRequired");
  expect(get("receipt")).toHaveAttribute("data-suggested", "revise");
  expect(get("receipt")).not.toHaveAttribute("data-chosen");
  expect(get("rehearsal-outcome")).toBeInTheDocument();
  expect(find("choose-keepRunning")).not.toBeInTheDocument();
  expect(find("choose-try")).not.toBeInTheDocument();
  click("choose-pause");
  expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
  click("choose-revise");
  expect(get("receipt")).toHaveAttribute("data-chosen", "revise");
  noIO();
});

test("ordinary no-opt-in operator retains the legacy rehearsal and next-batch timing controls", async () => {
  const noIO = await mount("en", undefined, { mode: "operate" });
  expect(find("cycle-authority")).not.toBeInTheDocument();
  click("begin-practice");
  payInPractice();
  expect(get("receipt")).toHaveAttribute("data-suggested", "keepRunning");
  expect(get("timing-toggle")).toBeInTheDocument();
  expect(find("cycle-timing-unavailable")).not.toBeInTheDocument();
  noIO();
});

test("explicit no-spend from a held paid cycle reaches a paper step, never a settlement or receipt", async () => {
  const noIO = await mount("hi");
  serviceCycle("250", "300");
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("no-spend");
  expect(get("cash-noSpend")).toHaveAttribute("aria-pressed", "true");
  expect(find("unitCost")).not.toBeInTheDocument();
  click("review-offer");
  click("begin-practice");
  expect(get("cycle-paper-step")).toBeInTheDocument();
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  expect(find("next-receipt")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
  click("cycle-paper-pause");
  expect(find("cycle-paper-pause")).not.toBeInTheDocument();
  click("edit");
  click("cash-estimate");
  write("unitCost", "100");
  write("businessCash", "500");
  click("terms-noOther");
  click("review-offer");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(find("begin-practice")).not.toBeInTheDocument();
  noIO();
});

test.each([
  ["checkTime", { capacity: "" }],
  ["reduceForTime", { capacity: "20" }],
  ["checkResource", { tool: "unavailable" }],
] as const)("money fit is not sufficient when %s", async (status, options) => {
  const noIO = await mount("te", undefined, options);
  serviceCycle("300", "300");
  expect(get("cycle-authority")).toHaveAttribute("data-status", status);
  expect(find("begin-practice")).not.toBeInTheDocument();
  noIO();
});

test.each(["start", "receipt", "repeat"] as const)("withdrawal of source after a quoted fit blocks current %s", async at => {
  let approved = true;
  const reader = vi.fn((request: ConfirmedPurchase) => approved ? snapshot(request) : { ...snapshot(request), state: "withdrawn" });
  const noIO = await mount("en", reader);
  fill("en");
  click("purchase-review");
  click("purchase-use");
  click("cycle-toggle");
  for (const field of ["otherInputs", "paidWork", "buyerSide", "otherUpfront"]) cycleBasis(field, "notApplicable");
  write("cycle-cap", "260");
  write("cycle-cash", "260");
  click("cycle-replace-quote");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  expect(reader).toHaveBeenCalledTimes(4);
  if (at === "start") {
    approved = false;
    click("begin-practice");
    expect(find("handover-handedOver")).not.toBeInTheDocument();
    expect(find("begin-practice")).not.toBeInTheDocument();
    expect(find("cycle-total")).not.toBeInTheDocument();
  } else if (at === "receipt") {
    click("begin-practice");
    click("handover-handedOver");
    click("payment-cash");
    approved = false;
    click("next-receipt");
    expect(find("receipt")).not.toBeInTheDocument();
    expect(find("next-receipt")).not.toBeInTheDocument();
  } else {
    click("begin-practice");
    payInPractice();
    approved = false;
    click("choose-try");
    expect(get("receipt")).toHaveAttribute("data-suggested", "revise");
    expect(get("receipt")).not.toHaveAttribute("data-chosen");
    expect(find("choose-try")).not.toBeInTheDocument();
  }
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(reader).toHaveBeenCalledTimes(at === "start" ? 5 : at === "receipt" ? 6 : 7);
  noIO();
});


test("the smaller batch needs its own rows and time review; nothing is prorated or copied", async () => {
  const noIO = await mount("en");
  serviceCycle("200", "210");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "overBoth");
  click("edit");
  write("quantity", "1");
  click("review-offer");
  click("cycle-toggle");
  expect(get("cycle-paidWork-basis")).toHaveValue("unknown");
  expect(get("cycle-cap")).toHaveValue("");
  expect(find("begin-practice")).not.toBeInTheDocument();
  for (const field of ["namedPurchase", "buyerSide", "otherUpfront"]) cycleBasis(field, "notApplicable");
  cycleBasis("otherInputs", "perOutput");
  write("cycle-otherInputs-amount", "12.25");
  cycleBasis("paidWork", "wholeCycle");
  write("cycle-paidWork-amount", "120");
  write("cycle-cap", "132.25");
  write("cycle-cash", "132.25");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(13_225, "en"));
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  const oldStart = retain("begin-practice");
  click("clear");
  click("adult");
  click("mode-critique");
  act(oldStart);
  expect(get("offer")).toHaveValue("");
  expect(find("cycle-authority")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
  noIO();
}, 15_000);

function written(locale: Locale, options: Partial<Record<"issued" | "validThrough" | "basis" | "price" | "tax" | "taxAmount" | "freight" | "freightAmount", string>> = {}) {
  const number = (value: string) => value.replace(/[0-9]/g, digit => native(locale, Number(digit)));
  for (const [key, value] of Object.entries({
    issued: "2031-05-01", validThrough: "2031-05-04", basis: "perUnit", price: number("80"),
    tax: "additional", taxAmount: number("12"), freight: "additional", freightAmount: number("8"), ...options,
  })) {
    if (find("written-" + key)) write("written-" + key, value);
  }
}
function reviewWritten(match = true, whollyDue = true) {
  if (match && !(get("written-exactMatch") as HTMLInputElement).checked) click("written-exactMatch");
  if (whollyDue && !(get("written-whollyDue") as HTMLInputElement).checked) click("written-whollyDue");
  click("written-review");
}
function manualNamedLot() {
  click("cycle-toggle");
  for (const field of ["otherInputs", "paidWork", "buyerSide", "otherUpfront"]) cycleBasis(field, "notApplicable");
  cycleBasis("namedPurchase", "wholeCycle");
  write("cycle-namedPurchase-amount", "200");
  write("cycle-cap", "250");
  write("cycle-cash", "300");
  click("cycle-coverage");
  click("cycle-review");
}

test.each(locales)("%s ordinary App: founder-entered quote stays unverified, and replaces one line to flip the decision", async locale => {
  const noIO = await mount(locale);
  fill(locale);
  manualNamedLot();
  expect(get("cycle-total")).toHaveTextContent(formatPaise(20_000, locale));
  expect(get("cycle-priced-namedPurchase")).toHaveAttribute("data-source", "founderAssumption");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  click("written-toggle");
  expect(get("written-scope")).toHaveTextContent(purchase.item);
  expect(get("written-scope")).toHaveTextContent(purchase.spec);
  expect(get("written-scope")).toHaveTextContent(purchase.unit);
  expect(get("written-scope")).toHaveTextContent(purchase.delivery);
  expect(get("written-scope")).not.toHaveTextContent("Buyer delivery area Y");
  expect(get("written-check").querySelector("input[type=file]")).toBeNull();
  written(locale);
  reviewWritten();
  expect(get("written-preview")).toHaveAttribute("data-source", "founderEnteredQuote");
  expect(get("written-landed")).toHaveTextContent(formatPaise(26_000, locale));
  expect(get("cycle-total")).toHaveTextContent(formatPaise(20_000, locale));
  expect(get("cycle-namedPurchase-amount")).toHaveValue("200");
  expect(get("purchase-evidence")).toHaveAttribute("data-status", "unknown");
  expect(find("purchase-line")).not.toBeInTheDocument();
  const replace = retain("cycle-replace-founder-quote"), start = retain("begin-practice");
  act(() => { replace(); start(); });
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(get("cycle-namedPurchase-basis")).toHaveValue("founderQuote");
  expect(find("cycle-namedPurchase-amount")).not.toBeInTheDocument();
  expect(get("cycle-coverage")).not.toBeChecked();
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(26_000, locale));
  expect(get("cycle-priced-namedPurchase")).toHaveAttribute("data-source", "founderEnteredQuote");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "overCap");
  expect(get("cycle-cap-overage")).toHaveTextContent(formatPaise(1000, locale));
  expect(get("cycle-cash-gap")).toHaveTextContent(formatPaise(0, locale));
  expect(get("purchase-verified-total")).toHaveAttribute("data-status", "unknown");
  expect(find("receipt")).not.toBeInTheDocument();
  noIO();
}, 15_000);

test("the written quote needs exact scope, a current written date and full first-cycle payment terms", async () => {
  const noIO = await mount("en");
  fill("en");
  click("written-toggle");
  written("en");
  reviewWritten(false);
  expect(get("written-issue")).toHaveAttribute("data-issue", "exactMatch");
  click("written-whollyDue");
  reviewWritten(true, false);
  expect(get("written-issue")).toHaveAttribute("data-issue", "whollyDue");
  expect(find("written-preview")).not.toBeInTheDocument();
  write("written-validThrough", "2031-05-03");
  reviewWritten();
  expect(get("written-issue")).toHaveAttribute("data-issue", "date");
  written("en", { issued: "2031-05-05", validThrough: "2031-05-06" });
  reviewWritten();
  expect(get("written-issue")).toHaveAttribute("data-issue", "date");
  written("en", { tax: "unknown" });
  reviewWritten();
  expect(get("written-issue")).toHaveAttribute("data-issue", "tax");
  write("written-tax", "included");
  write("written-freightAmount", "");
  reviewWritten();
  expect(get("written-issue")).toHaveAttribute("data-issue", "freight");
  write("written-freightAmount", "0");
  reviewWritten();
  expect(get("written-landed")).toHaveTextContent(formatPaise(24_000, "en"));
  expect(find("written-taxAmount")).not.toBeInTheDocument();
  write("written-price", "Supplier: 9898989898");
  expect(get("written-price")).toHaveValue("");
  expect(find("written-preview")).not.toBeInTheDocument();
  noIO();
});

test("selected quote terms, purchase changes and Hide retire the named line and retained Replace/Start", async () => {
  const noIO = await mount("en");
  fill("en");
  manualNamedLot();
  click("written-toggle");
  written("en", { price: "60" });
  reviewWritten();
  const oldReplace = retain("cycle-replace-founder-quote");
  click("cycle-replace-founder-quote");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(20_000, "en"));
  const oldStart = retain("begin-practice");
  act(() => { write("written-price", "61"); oldReplace(); oldStart(); });
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  expect(find("cycle-total")).not.toBeInTheDocument();
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  reviewWritten();
  expect(get("written-landed")).toHaveTextContent(formatPaise(20_300, "en"));
  for (const [field, value] of Object.entries({ ...purchase, quantity: "3" })) {
    write("purchase-" + field, field === "quantity" ? "4" : value + " changed");
    expect(find("written-preview")).not.toBeInTheDocument();
    expect(find("cycle-replace-founder-quote")).not.toBeInTheDocument();
    expect(get("written-price")).toHaveValue("");
    expect(get("written-exactMatch")).not.toBeChecked();
    write("purchase-" + field, value);
    written("en");
    reviewWritten();
    expect(get("written-preview")).toBeInTheDocument();
  }
  const restored = retain("cycle-replace-founder-quote");
  click("amounts-visibility");
  expect(find("written-check")).not.toBeInTheDocument();
  click("amounts-visibility");
  click("purchase-toggle");
  click("written-toggle");
  act(restored);
  expect(get("written-price")).toHaveValue("");
  expect(find("written-preview")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  noIO();
});

test("entered supplier delivery cannot be counted again; independent same-amount charge remains valid", async () => {
  const noIO = await mount("en");
  fill("en");
  click("written-toggle");
  written("en");
  reviewWritten();
  manualNamedLot();
  click("cycle-replace-founder-quote");
  write("cycle-cap", "300");
  cycleBasis("otherUpfront", "wholeCycle");
  write("cycle-otherUpfront-amount", "8");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-result")).toHaveAttribute("data-reason", "chargeScope");
  expect(find("cycle-total")).not.toBeInTheDocument();
  selectCharge("otherUpfront", "utilities");
  write("cycle-otherUpfront-amount", "8");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(26_800, "en"));
  expect(get("cycle-priced-namedPurchase")).toHaveAttribute("data-source", "founderEnteredQuote");
  expect(get("cycle-priced-otherUpfront")).toHaveAttribute("data-source", "founderAssumption");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  click("begin-practice");
  payInPractice();
  expect(get("receipt")).toHaveAttribute("data-suggested", "try");
  expect(find("timing-toggle")).not.toBeInTheDocument();
  noIO();
});


test.each(["clear", "language"] as const)("private written terms and retained commands are cleared on %s", async boundary => {
  const noIO = await mount("en");
  fill("en");
  manualNamedLot();
  click("written-toggle");
  written("en");
  click("written-exactMatch");
  click("written-whollyDue");
  const oldForm = get("written-review").closest("form")!;
  const reactKey = Object.keys(oldForm).find(key => key.startsWith("__reactProps$"))!;
  const oldReview = Reflect.get(oldForm, reactKey).onSubmit as (event: { preventDefault: () => void }) => void;
  act(() => {
    write("written-freightAmount", "9");
    oldReview({ preventDefault: () => {} });
  });
  expect(find("written-preview")).not.toBeInTheDocument();
  reviewWritten();
  const oldReplace = retain("cycle-replace-founder-quote");
  if (boundary === "clear") click("clear");
  else {
    click("language-hi");
    click("language-switch-clear");
  }
  act(() => { oldReview({ preventDefault: () => {} }); oldReplace(); });
  expect(find("written-preview")).not.toBeInTheDocument();
  expect(find("written-check")).not.toBeInTheDocument();
  expect(find("cycle-authority")).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(purchase.item);
  noIO();
});

function quoteCycleForThree(locale: Locale) {
  fill(locale);
  click("written-toggle");
  written(locale);
  reviewWritten();
  click("cycle-toggle");
  for (const field of ["otherInputs", "paidWork", "buyerSide", "otherUpfront"]) cycleBasis(field, "notApplicable");
  click("cycle-replace-founder-quote");
  write("cycle-cap", "300");
  write("cycle-cash", "300");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(26_000, locale));
  expect(get("cycle-result")).toHaveAttribute("data-cash", "within");
  expect(get("cycle-result")).toHaveAttribute("data-cap", "within");
}
const recoveryInput = (locale: Locale, price: string, paid: string) => {
  const digits = (text: string) => text.replace(/[0-9]/g, digit => native(locale, Number(digit)));
  write("recovery-unit-price", digits(price));
  write("recovery-paid-units", digits(paid));
  click("cycle-review");
};
test.each(locales)("%s fully paid cannot cover the founder-entered quote despite a cash and limit fit", async locale => {
  const noIO = await mount(locale, undefined, { quantity: "3", funds: "350", mode: "operate" });
  quoteCycleForThree(locale);
  expect(find("recovery-check")).not.toBeInTheDocument();
  const beforeOptional = retain("begin-practice"), select = retain("recovery-select");
  act(() => { select(); beforeOptional(); });
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(get("recovery-scope")).toHaveTextContent("finished repair");
  expect(get("recovery-scope")).not.toHaveTextContent("carton");
  recoveryInput(locale, "80", "3");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fullCannotCover");
  expect(get("cycle-result")).toHaveAttribute("data-cash", "within");
  expect(get("cycle-result")).toHaveAttribute("data-cap", "within");
  expect(get("recovery-result")).toHaveAttribute("data-source", "founderScenario");
  expect(get("recovery-all-paid")).toHaveTextContent(formatPaise(24_000, locale));
  expect(get("recovery-projected-paid")).toHaveTextContent(formatPaise(24_000, locale));
  expect(get("recovery-all-gap")).toHaveTextContent(formatPaise(2_000, locale));
  expect(find("recovery-required")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("cycle-next")).not.toBeInTheDocument();
  expect(find("choose-keepRunning")).not.toBeInTheDocument();
  expect(get("edit")).toBeInTheDocument();
  expect(get("no-spend")).toBeInTheDocument();
  noIO();
});

test("one hypothetical paid unit leaves a scenario shortfall; three at the same price can cover without creating cash", async () => {
  const noIO = await mount("en", undefined, { quantity: "3", mode: "operate", funds: "350" });
  quoteCycleForThree("en");
  click("recovery-select");
  recoveryInput("en", "100", "1");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "paidUnitsShort");
  expect(get("recovery-all-paid")).toHaveTextContent(formatPaise(30_000, "en"));
  expect(get("recovery-projected-paid")).toHaveTextContent(formatPaise(10_000, "en"));
  expect(get("recovery-required")).toHaveTextContent("3");
  expect(get("recovery-paid-gap")).toHaveTextContent(formatPaise(16_000, "en"));
  expect(get("cycle-cash")).toHaveValue("300");
  expect(find("recovery-all-gap")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  recoveryInput("en", "100", "3");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  expect(get("recovery-surplus")).toHaveTextContent(formatPaise(4_000, "en"));
  write("cycle-cash", "250");
  click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "overCash");
  expect(get("cycle-cash-gap")).toHaveTextContent(formatPaise(1_000, "en"));
  expect(find("begin-practice")).not.toBeInTheDocument();
  write("cycle-cash", "300");
  click("cycle-review");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
  expect(find("recovery-result")).not.toBeInTheDocument();
  expect(find("timing-toggle")).not.toBeInTheDocument();
  noIO();
});

test("paise boundaries, explicit zero, and unknown price, paid count or purchase cost are distinct", async () => {
  const noIO = await mount("te", undefined, { quantity: "3", funds: "350" });
  quoteCycleForThree("te");
  click("recovery-select");
  recoveryInput("te", "86.66", "3");
  expect(get("recovery-all-gap")).toHaveTextContent(formatPaise(2, "te"));
  expect(find("begin-practice")).not.toBeInTheDocument();
  recoveryInput("te", "86.67", "3");
  expect(get("recovery-surplus")).toHaveTextContent(formatPaise(1, "te"));
  expect(get("begin-practice")).toBeInTheDocument();
  recoveryInput("te", "0", "3");
  expect(get("recovery-all-paid")).toHaveTextContent(formatPaise(0, "te"));
  expect(get("recovery-all-gap")).toHaveTextContent(formatPaise(26_000, "te"));
  recoveryInput("te", "100", "0");
  expect(get("recovery-projected-paid")).toHaveTextContent(formatPaise(0, "te"));
  expect(get("cycle-authority")).toHaveAttribute("data-status", "paidUnitsShort");
  for (const [price, count, issue] of [["", "3", "unitPrice"], ["100", "", "paidUnits"], ["100", "4", "aboveLot"], ["100", "2.2", "paidUnits"]]) {
    recoveryInput("te", price!, count!);
    expect(get("recovery-result")).toHaveAttribute("data-issue", issue);
    expect(find("recovery-all-paid")).not.toBeInTheDocument();
    expect(find("recovery-projected-paid")).not.toBeInTheDocument();
    expect(find("begin-practice")).not.toBeInTheDocument();
  }
  recoveryInput("te", "100", "3");
  cycleBasis("otherUpfront", "unknown");
  click("cycle-coverage");
  click("cycle-review");
  expect(get("recovery-result")).toHaveAttribute("data-issue", "cost");
  expect(find("recovery-all-paid")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  noIO();
});

test("retained Start and a prior sales fit cannot survive changed paid count, Hide, or review of a new lot", async () => {
  const noIO = await mount("hi", undefined, { quantity: "3", funds: "350" });
  quoteCycleForThree("hi");
  click("recovery-select");
  recoveryInput("hi", "100", "3");
  const oldStart = retain("begin-practice");
  act(() => { write("recovery-paid-units", "1"); oldStart(); });
  expect(find("recovery-result")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "paidUnitsShort");
  click("cycle-toggle");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  click("amounts-visibility");
  expect(find("recovery-check")).not.toBeInTheDocument();
  click("amounts-visibility");
  click("cycle-toggle");
  expect(get("recovery-unit-price")).toHaveValue("");
  expect(get("recovery-paid-units")).toHaveValue("");
  click("edit");
  write("quantity", "2");
  click("review-offer");
  click("cycle-toggle");
  expect(get("recovery-unit-price")).toHaveValue("");
  expect(get("recovery-paid-units")).toHaveValue("");
  act(oldStart);
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("no-spend");
  click("review-offer");
  click("begin-practice");
  expect(get("cycle-paper-step")).toBeInTheDocument();
  expect(find("next-receipt")).not.toBeInTheDocument();
  noIO();
});


test("a projected recovery does not rescue an independently reviewed cost withdrawn before Start", async () => {
  let current = true;
  const reader = vi.fn((request: ConfirmedPurchase) => current ? snapshot(request) : { ...snapshot(request), state: "withdrawn" });
  const noIO = await mount("en", reader, { quantity: "3", funds: "350" });
  fill("en");
  click("purchase-review");
  click("purchase-use");
  click("cycle-toggle");
  for (const field of ["otherInputs", "paidWork", "buyerSide", "otherUpfront"]) cycleBasis(field, "notApplicable");
  click("cycle-replace-quote");
  write("cycle-cap", "300");
  write("cycle-cash", "300");
  click("cycle-coverage");
  click("recovery-select");
  recoveryInput("en", "100", "3");
  expect(get("recovery-result")).toHaveAttribute("data-status", "coversProjected");
  expect(get("cycle-priced-namedPurchase")).toHaveAttribute("data-source", "oneReviewedQuote");
  expect(reader).toHaveBeenCalledTimes(4);
  current = false;
  click("begin-practice");
  expect(reader).toHaveBeenCalledTimes(5);
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("recovery-result")).not.toBeInTheDocument();
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(find("handover-handedOver")).not.toBeInTheDocument();
  noIO();
});
