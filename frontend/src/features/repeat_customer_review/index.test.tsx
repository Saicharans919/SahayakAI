import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import RepeatCustomerReview from "./index";
import { repeatCopy } from "./copy";
import type { RepeatLocale } from "./model";

const id = (part: string) => "repeat-customer-review-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const absent = (part: string) => expect(screen.queryByTestId(id(part))).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const fill = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const enter = (days = "14", first = "12", repeat = "3") => {
  for (const [k, v] of Object.entries({ month: "2028-02", days, firstBuyers: first, repeatBuyers: repeat })) fill(k, v);
};
const empty = () => {
  for (const n of ["month", "days", "firstBuyers", "repeatBuyers"]) expect(get(n)).toHaveValue("");
  expect(get("complete")).not.toBeChecked();
  absent("result");
};
const noFetch = vi.fn();
const noClipboard = vi.fn();
let oldClipboard: PropertyDescriptor | undefined;
beforeEach(() => {
  noFetch.mockClear();
  noClipboard.mockClear();
  vi.stubGlobal("fetch", noFetch);
  vi.spyOn(Storage.prototype, "setItem");
  vi.spyOn(window, "open").mockImplementation(() => null);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  oldClipboard = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: noClipboard } });
});
afterEach(() => {
  try {
    expect(noFetch).not.toHaveBeenCalled();
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    expect(noClipboard).not.toHaveBeenCalled();
  } finally {
    cleanup();
    if (oldClipboard) Object.defineProperty(window.navigator, "clipboard", oldClipboard);
    else Reflect.deleteProperty(window.navigator, "clipboard");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

test.each([
  ["en", "14", "12", "3"],
  ["te", "౧౪", "౧౨", "౩"],
  ["hi", "१४", "१२", "३"],
] as const)("shows exact distinct counts in %s only after full coverage is explicitly confirmed", (locale: RepeatLocale, days, first, repeat) => {
  const c = repeatCopy[locale];
  render(<RepeatCustomerReview locale={locale} hideAmounts={false} />);
  expect(get("preview")).toHaveAttribute("lang", locale);
  absent("panel");
  click("entry");
  const panel = within(get("panel"));
  expect(panel.getByRole("heading", { name: c.title })).toHaveFocus();
  expect(panel.getByText(c.equalTime)).toBeVisible();
  expect(panel.getByText(c.boundary)).toBeVisible();
  empty();
  enter(days, first, repeat);
  click("review");
  expect(get("complete")).toHaveFocus();
  absent("result");
  click("complete");
  absent("result");
  click("review");
  expect(panel.getByRole("heading", { name: c.result })).toHaveFocus();
  expect(get("summary").textContent).toBe(c.summary.replace("{first}", first).replace("{repeat}", repeat));
  expect(get("reviewed-month")).toHaveAttribute("datetime", "2028-02");
  expect(get("reviewed-days").textContent).toBe(days);
  expect(panel.getByText(c.next)).toBeVisible();
  expect(panel.queryByRole("link")).not.toBeInTheDocument();
  expect(panel.getAllByRole("button").map(button => button.textContent)).toEqual([c.review, c.close]);
});

test("unknown, zero eligible, and more repeats than first-time buyers never produce a count result", () => {
  const c = repeatCopy.en;
  render(<RepeatCustomerReview locale="en" hideAmounts={false} />);
  click("entry");
  enter("14", "12", "");
  click("complete");
  click("review");
  expect(get("repeatBuyers")).toHaveFocus();
  expect(get("repeatBuyers-issue").textContent).toBe(c.errors.missing);
  absent("result");
  fill("firstBuyers", "0");
  fill("repeatBuyers", "0");
  click("complete");
  click("review");
  expect(get("firstBuyers-issue").textContent).toBe(c.errors.noEligible);
  absent("result");
  fill("firstBuyers", "12");
  fill("repeatBuyers", "13");
  click("complete");
  click("review");
  expect(get("repeatBuyers-issue").textContent).toBe(c.errors.tooManyRepeats);
  absent("result");
  fill("repeatBuyers", "0");
  expect(get("complete")).not.toBeChecked();
  click("complete");
  click("review");
  expect(get("summary").textContent).toBe("0 of 12 first-time buyers completed another order.");
});

test("editing the cohort or window clears both aggregate counts; impossible paste is discarded", () => {
  render(<RepeatCustomerReview locale="en" hideAmounts={false} />);
  click("entry");
  enter();
  click("complete");
  click("review");
  expect(get("result")).toBeVisible();
  fill("days", "21");
  absent("result");
  expect(get("firstBuyers")).toHaveValue("");
  expect(get("repeatBuyers")).toHaveValue("");
  expect(get("complete")).not.toBeChecked();
  fill("month", "2028-03 sample@example.invalid");
  expect(get("month")).toHaveValue("");
  expect(get("panel")).not.toHaveTextContent("sample@example.invalid");
  expect(get("month-issue")).toBeVisible();
  fill("firstBuyers", "9876543210");
  expect(get("firstBuyers")).toHaveValue("");
  expect(get("panel")).not.toHaveTextContent("9876543210");
  click("review");
  expect(get("month")).toHaveFocus();
  absent("result");
});

test.each(["close", "escape", "mask", "locale", "background", "pagehide", "bfcache", "popstate", "hashchange", "unmount"] as const)(
  "%s clears the cohort and private counts", event => {
    const ui = render(<RepeatCustomerReview locale="en" hideAmounts={false} />);
    click("entry");
    enter();
    click("complete");
    click("review");
    expect(get("result")).toBeVisible();
    if (event === "close") click("close");
    else if (event === "escape") fireEvent.keyDown(get("month"), { key: "Escape" });
    else if (event === "mask") {
      ui.rerender(<RepeatCustomerReview locale="en" hideAmounts />);
      absent("preview");
      ui.rerender(<RepeatCustomerReview locale="en" hideAmounts={false} />);
    } else if (event === "locale") ui.rerender(<RepeatCustomerReview locale="hi" hideAmounts={false} />);
    else if (event === "background") {
      const visibility = vi.mocked(Object.getOwnPropertyDescriptor(document, "visibilityState")!.get!);
      visibility.mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
      click("entry");
      absent("panel");
      visibility.mockReturnValue("visible");
    } else if (event === "bfcache") fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    else if (event === "unmount") { ui.unmount(); render(<RepeatCustomerReview locale="en" hideAmounts={false} />); }
    else fireEvent(window, new Event(event));
    absent("panel");
    absent("result");
    expect(get("entry")).toHaveAttribute("aria-expanded", "false");
    if (event === "close" || event === "escape") expect(get("entry")).toHaveFocus();
    click("entry");
    empty();
  },
);
