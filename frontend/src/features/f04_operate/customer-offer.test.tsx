import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import CustomerOfferPreview from "./customer-offer";
import { customerOfferCopy, type CustomerOfferLocale } from "./customer-offer-copy";

const testId = (x: string) => "customer-offer-" + x;
const get = (x: string) => screen.getByTestId(testId(x));
const absent = (x: string) => expect(screen.queryByTestId(testId(x))).not.toBeInTheDocument();
const open = () => fireEvent.click(get("entry"));
const review = () => fireEvent.click(get("review"));
const put = (field: string, value: string) => fireEvent.change(get(field), { target: { value } });
const fields = ["item", "quantity", "unit", "unitPrice", "validThrough"] as const;
const empty = () => fields.forEach(field => expect(get(field)).toHaveValue(""));
const digitStart = { en: 0x30, te: 0xc66, hi: 0x966 };
const digits = (text: string, locale: CustomerOfferLocale) =>
  text.replace(/[0-9]/g, number => String.fromCodePoint(digitStart[locale] + Number(number)));
const fill = (locale: CustomerOfferLocale = "en", values: Partial<Record<typeof fields[number], string>> = {}) => {
  const sample = {
    item: "Bicycle fitting", unit: "visit", quantity: digits("12", locale),
    unitPrice: digits("19.95", locale), validThrough: "2028-02-29", ...values,
  };
  fields.forEach(field => put(field, sample[field]));
};
const noFetch = vi.fn();
const noClipboard = vi.fn();
let setItem: MockInstance<Storage["setItem"]>;
let openWindow: MockInstance<typeof window.open>;
let priorClipboard: PropertyDescriptor | undefined;
const noSideEffects = () => {
  expect(noFetch).not.toHaveBeenCalled();
  expect(noClipboard).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
  expect(openWindow).not.toHaveBeenCalled();
};

beforeEach(() => {
  noFetch.mockClear();
  noClipboard.mockClear();
  vi.stubGlobal("fetch", noFetch);
  setItem = vi.spyOn(Storage.prototype, "setItem");
  openWindow = vi.spyOn(window, "open").mockImplementation(() => null);
  priorClipboard = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: noClipboard } });
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});

afterEach(() => {
  cleanup();
  if (priorClipboard) Object.defineProperty(window.navigator, "clipboard", priorClipboard);
  else Reflect.deleteProperty(window.navigator, "clipboard");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test.each(["en", "te", "hi"] as const)("opens a blank local %s offer and reviews explicitly entered terms", locale => {
  const copy = customerOfferCopy[locale];
  render(<CustomerOfferPreview locale={locale} hideAmounts={false} />);
  expect(get("preview")).toHaveAttribute("lang", locale);
  expect(get("entry")).toHaveAccessibleName(copy.entry);
  absent("panel");
  open();
  expect(get("entry")).toHaveAttribute("aria-expanded", "true");
  const panel = within(get("panel"));
  expect(panel.getByRole("heading", { name: copy.title })).toHaveFocus();
  expect(panel.getByText(copy.localOnly)).toBeVisible();
  for (const field of fields) expect(panel.getByLabelText(copy.fields[field])).toHaveValue("");
  fill(locale);
  absent("result");
  review();
  expect(panel.getByRole("heading", { name: copy.reviewed })).toHaveFocus();
  expect(get("reviewed-item")).toHaveTextContent("Bicycle fitting");
  expect(get("reviewed-quantity")).toHaveTextContent(digits("12", locale) + " visit");
  expect(get("reviewed-price")).toHaveTextContent("₹" + digits("19.95", locale));
  expect(get("reviewed-total")).toHaveTextContent("₹" + digits("239.40", locale));
  expect(get("reviewed-valid-through")).toHaveAttribute("datetime", "2028-02-29");
  expect(get("reviewed-valid-through")).toHaveTextContent("2028-02-29");
  expect(panel.getByText(copy.enteredLastDay)).toBeVisible();
  expect(get("date-note").textContent).toBe(copy.dateNotChecked);
  expect(panel.getAllByRole("button").map(el => el.textContent)).toEqual([copy.review, { en:"Check what this offer could recover", te:"ఈ ఆఫర్‌తో ఖర్చు ఎంత తిరిగి వస్తుందో చూడు", hi:"देखें इस भाव से लागत कितनी निकल सकती है" }[locale], copy.close]);
  expect(panel.queryByRole("link")).not.toBeInTheDocument();
  expect(get("panel").querySelectorAll("input")).toHaveLength(fields.length);
  noSideEffects();
});

test.each([
  ["te", "Cycle బ్రేక్ fitting"],
  ["hi", "Cycle ब्रेक fitting"],
] as const)("keeps authored mixed-script product text exactly in the %s preview", (locale, item) => {
  render(<CustomerOfferPreview locale={locale} hideAmounts={false} />);
  open();
  fill(locale, { item });
  review();
  expect(get("reviewed-item").textContent).toBe(item);
  expect(get("preview")).toHaveAttribute("lang", locale);
  noSideEffects();
});

test("withholds unknown and malformed terms; an explicit zero remains zero, and editing never silently recomputes", () => {
  const copy = customerOfferCopy.en;
  render(<CustomerOfferPreview locale="en" hideAmounts={false} />);
  open();
  review();
  expect(get("item")).toHaveFocus();
  expect(get("item-issue")).toHaveTextContent(copy.missing);
  fill("en", { validThrough: "" });
  review();
  expect(get("validThrough")).toHaveFocus();
  expect(get("validThrough-issue")).toHaveTextContent(copy.missing);
  absent("result");
  put("validThrough", "2027-02-29");
  review();
  expect(get("validThrough-issue")).toHaveTextContent(copy.invalid);
  absent("result");
  put("validThrough", "2028-02-29");
  put("unitPrice", "");
  review();
  expect(get("unitPrice-issue")).toHaveTextContent(copy.missing);
  put("unitPrice", "0");
  review();
  expect(get("reviewed-total")).toHaveTextContent("₹0.00");
  put("unitPrice", "19.95");
  absent("result");
  put("quantity", "13");
  absent("reviewed-price");
  review();
  expect(get("reviewed-total")).toHaveTextContent("₹259.35");
  noSideEffects();
});

test("unsafe detail or nonnumeric paste is discarded, not echoed or accepted as zero", () => {
  render(<CustomerOfferPreview locale="en" hideAmounts={false} />);
  open();
  fill();
  review();
  for (const [field, rejected] of [
    ["item", "fixture@example.invalid"], ["unit", "9876543210"], ["item", "PAN ABCDE1234F"],
    ["item", "https://example.invalid"], ["quantity", "12 order"], ["unitPrice", "₹19.95"], ["validThrough", "2028-02-29 call"],
  ] as const) {
    put(field, rejected);
    expect(get(field)).toHaveValue("");
    expect(get(field + "-issue")).not.toHaveTextContent(rejected);
    absent("result");
    review();
    expect(get(field)).toHaveFocus();
    expect(get(field)).toHaveAttribute("aria-invalid", "true");
    absent("reviewed-total");
    fill();
    review();
    expect(get("reviewed-total")).toHaveTextContent("₹239.40");
  }
  noSideEffects();
});

test.each([
  ["te", "item", "కస్టమర్ పేరు: నమూనా వ్యక్తి"],
  ["te", "unit", "చిరునామా: ఊహా వీధి"],
  ["hi", "unit", "पता: काल्पनिक गली"],
  ["en", "unit", "ID: TEST-0001"],
  ["en", "item", "Customer: Sample Person"],
] as const)("discards labeled personal text and only gives a generic %s %s error", (locale, field, text) => {
  const copy = customerOfferCopy[locale];
  render(<CustomerOfferPreview locale={locale} hideAmounts={false} />);
  open();
  fill(locale);
  review();
  expect(get("reviewed-total")).toBeVisible();
  put(field, text);
  expect(get(field)).toHaveValue("");
  expect(get(field + "-issue").textContent).toBe(copy.invalid);
  expect(get("panel")).not.toHaveTextContent(text);
  absent("result");
  review();
  expect(get(field)).toHaveFocus();
  expect(get(field + "-issue").textContent).toBe(copy.invalid);
  absent("reviewed-total");
  put(field, field === "item" ? "ID-card holder" : "visit");
  review();
  expect(get("reviewed-item").textContent).toBe(field === "item" ? "ID-card holder" : "Bicycle fitting");
  noSideEffects();
});

test("states what dated input was entered without claiming the date still applies", () => {
  const c = customerOfferCopy.en;
  render(<CustomerOfferPreview locale="en" hideAmounts={false} />);
  open();
  fill("en", { validThrough: "2000-02-29" });
  review();
  const result = within(get("result"));
  expect(result.getByText(c.enteredLastDay)).toBeVisible();
  expect(get("reviewed-valid-through").textContent).toBe("2000-02-29");
  expect(get("date-note").textContent).toBe(c.dateNotChecked);
  expect(c.dateNotChecked).toBe("This preview does not check whether the date has passed.");
  noSideEffects();
});


test.each(["close", "toggle", "escape", "mask", "locale", "hidden", "pagehide", "bfcache", "history", "hash", "unmount"] as const)(
  "%s discards all entered terms and the reviewed result", event => {
    const ui = render(<CustomerOfferPreview locale="en" hideAmounts={false} />);
    open();
    fill();
    review();
    expect(get("reviewed-total")).toBeVisible();
    if (event === "close") fireEvent.click(get("close"));
    else if (event === "toggle") fireEvent.click(get("entry"));
    else if (event === "escape") fireEvent.keyDown(get("item"), { key: "Escape" });
    else if (event === "mask") {
      ui.rerender(<CustomerOfferPreview locale="en" hideAmounts />);
      absent("preview");
      ui.rerender(<CustomerOfferPreview locale="en" hideAmounts={false} />);
    } else if (event === "locale") ui.rerender(<CustomerOfferPreview locale="hi" hideAmounts={false} />);
    else if (event === "hidden") {
      const visibility = vi.mocked(Object.getOwnPropertyDescriptor(document, "visibilityState")!.get!);
      visibility.mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
      open();
      absent("panel");
      visibility.mockReturnValue("visible");
    } else if (event === "pagehide") fireEvent(window, new Event("pagehide"));
    else if (event === "bfcache") fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    else if (event === "history") fireEvent(window, new PopStateEvent("popstate"));
    else if (event === "hash") fireEvent(window, new Event("hashchange"));
    else { ui.unmount(); render(<CustomerOfferPreview locale="en" hideAmounts={false} />); }

    absent("reviewed-total");
    absent("panel");
    expect(get("entry")).toHaveAttribute("aria-expanded", "false");
    if (event === "close" || event === "escape") expect(get("entry")).toHaveFocus();
    open();
    empty();
    absent("result");
    noSideEffects();
  },
);
