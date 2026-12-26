import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import WeeklySalesReview from "./index";
import { weeklyCopy } from "./copy";
import type { WeeklyLocale } from "./model";

const id = (key: string) => "weekly-sales-review-" + key;
const get = (key: string) => screen.getByTestId(id(key));
const absent = (key: string) => expect(screen.queryByTestId(id(key))).not.toBeInTheDocument();
const click = (key: string) => fireEvent.click(get(key));
const fill = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const fixture = { earlierEnd: "2028-02-29", laterEnd: "2028-03-07", earlierCount: "12", laterCount: "9" };
const flags = ["earlierComplete", "laterComplete", "sameMetric"] as const;
const confirm = () => flags.forEach(click);
const fillWith = (earlierCount = "12", laterCount = "9") =>
  Object.entries({ ...fixture, earlierCount, laterCount }).forEach(([field, value]) => fill(field, value));
const blank = () => {
  for (const field of Object.keys(fixture)) expect(get(field)).toHaveValue("");
  for (const flag of flags) expect(get(flag)).not.toBeChecked();
  absent("result");
};
const mockFetch = vi.fn();
const clipboard = vi.fn();
let priorClipboard: PropertyDescriptor | undefined;
beforeEach(() => {
  mockFetch.mockClear();
  clipboard.mockClear();
  vi.stubGlobal("fetch", mockFetch);
  vi.spyOn(Storage.prototype, "setItem");
  vi.spyOn(window, "open").mockImplementation(() => null);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  priorClipboard = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });
});
afterEach(() => {
  try {
    expect(mockFetch).not.toHaveBeenCalled();
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    expect(clipboard).not.toHaveBeenCalled();
  } finally {
    cleanup();
    if (priorClipboard) Object.defineProperty(window.navigator, "clipboard", priorClipboard);
    else Reflect.deleteProperty(window.navigator, "clipboard");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

test.each([
  ["en", "12", "9", "3"],
  ["te", "౧౨", "౯", "౩"],
  ["hi", "१२", "९", "३"],
] as const)("starts blank, checks two explicitly completed periods and only reports the difference in %s", (locale: WeeklyLocale, earlier, later, delta) => {
  const c = weeklyCopy[locale];
  render(<WeeklySalesReview locale={locale} hideAmounts={false} />);
  expect(get("preview")).toHaveAttribute("lang", locale);
  absent("panel");
  click("entry");
  const panel = within(get("panel"));
  expect(panel.getByRole("heading", { name: c.title })).toHaveFocus();
  expect(panel.getByText(c.localOnly)).toBeVisible();
  blank();
  fillWith(earlier, later);
  click("compare");
  expect(get("earlierComplete")).toHaveFocus();
  absent("result");
  click("earlierComplete");
  click("compare");
  expect(get("laterComplete")).toHaveFocus();
  absent("result");
  click("laterComplete");
  click("compare");
  expect(get("sameMetric")).toHaveFocus();
  absent("result");
  click("sameMetric");
  absent("result");
  click("compare");
  expect(panel.getByRole("heading", { name: c.result })).toHaveFocus();
  expect(get("summary")).toHaveTextContent(c.lower.replace("{n}", delta));
  expect(get("earlier-range").querySelectorAll("time")[0]).toHaveAttribute("datetime", "2028-02-23");
  expect(get("later-range").querySelectorAll("time")[0]).toHaveAttribute("datetime", "2028-03-01");
  expect(get("later-range").querySelectorAll("time")[1]).toHaveAttribute("datetime", "2028-03-07");
  expect(get("earlier-count").textContent).toBe(earlier);
  expect(get("later-count").textContent).toBe(later);
  expect(get("next-check")).toHaveTextContent(c.next.lower);
  expect(panel.getByText(c.enteredOnly)).toBeVisible();
  expect(panel.queryByRole("link")).not.toBeInTheDocument();
});

test("blank isn't zero, edits revoke prior completeness, and partial/overlapping windows never compare", () => {
  render(<WeeklySalesReview locale="en" hideAmounts={false} />);
  click("entry");
  fillWith("", "0");
  click("compare");
  expect(get("earlierCount")).toHaveFocus();
  absent("result");
  fill("earlierCount", "0");
  confirm();
  click("compare");
  expect(get("result")).toHaveAttribute("data-change", "unchanged");
  expect(get("earlier-count")).toHaveTextContent("0");
  fill("laterEnd", "2028-03-06");
  absent("result");
  expect(get("earlierComplete")).toBeChecked();
  expect(get("laterComplete")).not.toBeChecked();
  expect(get("sameMetric")).not.toBeChecked();
  expect(get("earlierCount")).toHaveValue("0");
  expect(get("laterCount")).toHaveValue("");
  click("compare");
  expect(get("laterEnd")).toHaveFocus();
  expect(get("laterEnd-issue")).toHaveTextContent(weeklyCopy.en.issue.overlap);
  fill("laterEnd", "2028-03-09");
  fill("laterCount", "1");
  click("compare");
  expect(get("laterComplete")).toHaveFocus();
  absent("result");
  click("laterComplete");
  click("sameMetric");
  click("compare");
  expect(get("summary")).toHaveTextContent("1 more completed order");
  fill("laterCount", "3");
  expect(get("laterComplete")).not.toBeChecked();
  absent("result");
});

test("an invalid pasted date or count is cleared without echo or numerical substitution", () => {
  render(<WeeklySalesReview locale="en" hideAmounts={false} />);
  click("entry");
  fillWith();
  confirm();
  click("compare");
  expect(get("result")).toBeVisible();
  fill("laterCount", "sample@example.invalid");
  expect(get("laterCount")).toHaveValue("");
  expect(get("panel")).not.toHaveTextContent("sample@example.invalid");
  absent("result");
  click("compare");
  expect(get("laterCount")).toHaveFocus();
  expect(get("laterCount-issue")).toHaveTextContent(weeklyCopy.en.issue.invalid);
  fill("laterEnd", "2028-03-07 9876543210");
  click("compare");
  expect(get("laterEnd")).toHaveValue("");
  expect(get("laterEnd")).toHaveFocus();
  expect(get("panel")).not.toHaveTextContent("9876543210");
  absent("result");
});

test.each(["close", "escape", "mask", "locale", "background", "pagehide", "bfcache", "popstate", "hashchange", "unmount"] as const)(
  "%s clears both periods and their confirmations", event => {
    const ui = render(<WeeklySalesReview locale="en" hideAmounts={false} />);
    click("entry");
    fillWith();
    confirm();
    click("compare");
    expect(get("result")).toBeVisible();
    if (event === "close") click("close");
    else if (event === "escape") fireEvent.keyDown(get("earlierCount"), { key: "Escape" });
    else if (event === "mask") {
      ui.rerender(<WeeklySalesReview locale="en" hideAmounts />);
      absent("preview");
      ui.rerender(<WeeklySalesReview locale="en" hideAmounts={false} />);
    } else if (event === "locale") ui.rerender(<WeeklySalesReview locale="hi" hideAmounts={false} />);
    else if (event === "background") {
      const visibility = vi.mocked(Object.getOwnPropertyDescriptor(document, "visibilityState")!.get!);
      visibility.mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
      click("entry");
      absent("panel");
      visibility.mockReturnValue("visible");
    } else if (event === "bfcache") fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    else if (event === "unmount") { ui.unmount(); render(<WeeklySalesReview locale="en" hideAmounts={false} />); }
    else fireEvent(window, new Event(event));
    absent("panel");
    absent("result");
    expect(get("entry")).toHaveAttribute("aria-expanded", "false");
    if (event === "close" || event === "escape") expect(get("entry")).toHaveFocus();
    click("entry");
    blank();
  },
);

const day = (suffix: string) => "day-" + suffix;
const weeklyEqual = () => {
  fillWith("10", "10");
  confirm();
  click("compare");
};
function checkDay(earlier: string, later: string, weekday = "tue") {
  click(day("entry"));
  fill(day("weekday"), weekday);
  fill(day("earlierDayCount"), earlier);
  fill(day("laterDayCount"), later);
  click(day("sameCompletedDay"));
  click(day("compare"));
}

test("only one explicitly chosen weekday compares, and accepts zero but not a missing count or a count above its week", () => {
  render(<WeeklySalesReview locale="en" hideAmounts={false} />);
  click("entry");
  absent(day("entry"));
  weeklyEqual();
  expect(get("result")).toHaveAttribute("data-change", "unchanged");
  absent(day("panel"));
  click(day("entry"));
  expect(get(day("weekday"))).toHaveFocus();
  expect(get(day("weekday"))).toHaveValue("");
  absent(day("earlierDayCount"));
  click(day("compare"));
  expect(get(day("weekday-issue"))).toBeVisible();
  fill(day("weekday"), "tue");
  expect(get(day("earlier-date"))).toHaveAttribute("datetime", "2028-02-29");
  expect(get(day("later-date"))).toHaveAttribute("datetime", "2028-03-07");
  fill(day("laterDayCount"), "0");
  click(day("sameCompletedDay"));
  click(day("compare"));
  expect(get(day("earlierDayCount-issue"))).toHaveTextContent(weeklyCopy.en.issue.missing);
  absent(day("result"));
  fill(day("earlierDayCount"), "11");
  click(day("sameCompletedDay"));
  click(day("compare"));
  expect(get(day("earlierDayCount-issue"))).toHaveTextContent(weeklyCopy.en.weekday.overWeek);
  absent(day("result"));
  fill(day("earlierDayCount"), "0");
  expect(get(day("sameCompletedDay"))).not.toBeChecked();
  click(day("compare"));
  expect(get(day("sameCompletedDay-issue"))).toHaveTextContent(weeklyCopy.en.issue.unconfirmed);
  click(day("sameCompletedDay"));
  click(day("compare"));
  expect(get(day("delta"))).toHaveTextContent(/^0$/);
  fill(day("laterDayCount"), "2");
  absent(day("result"));
  click(day("sameCompletedDay"));
  click(day("compare"));
  expect(get(day("delta"))).toHaveTextContent(/^\+2$/);
  fill(day("weekday"), "wed");
  expect(get(day("earlierDayCount"))).toHaveValue("");
  expect(get(day("laterDayCount"))).toHaveValue("");
  expect(get(day("sameCompletedDay"))).not.toBeChecked();
  absent(day("result"));
  click(day("close"));
  expect(get("result")).toBeVisible();
  absent(day("panel"));
});

type TestSubmit = (event: { preventDefault: () => void }) => void;
function retainedSubmit(submitButton: HTMLButtonElement): TestSubmit {
  const form = submitButton.form!;
  const props = Object.keys(form).find(key => key.startsWith("__reactProps$"))!;
  return (form as unknown as Record<string, { onSubmit: TestSubmit }>)[props].onSubmit;
}

test("retained weekday checks cannot review edited drafts, revised periods or a reopened visit", () => {
  render(<WeeklySalesReview locale="en" hideAmounts={false} />);
  click("entry");
  weeklyEqual();
  checkDay("3", "1");
  const oldSubmit = retainedSubmit(get(day("compare")) as HTMLButtonElement);
  const oldWeekSubmit = retainedSubmit(get("compare") as HTMLButtonElement);
  const event = { preventDefault: vi.fn() };
  act(() => {
    fill(day("earlierDayCount"), "2");
    oldSubmit(event);
  });
  absent(day("result"));
  expect(get(day("earlierDayCount"))).toHaveValue("2");
  click(day("sameCompletedDay"));
  click(day("compare"));
  expect(get(day("delta"))).toHaveTextContent("−1");
  const oldCurrentDaySubmit = retainedSubmit(get(day("compare")) as HTMLButtonElement);
  act(() => {
    fill("laterEnd", "2028-03-08");
    oldWeekSubmit(event);
    oldCurrentDaySubmit(event);
  });
  absent("result");
  absent(day("panel"));
  click("entry");
  click("entry");
  weeklyEqual();
  click(day("entry"));
  act(() => oldCurrentDaySubmit(event));
  expect(get(day("weekday"))).toHaveValue("");
  absent(day("result"));
});

test.each(["close", "hide", "route", "background"] as const)("weekday result clears at %s", boundary => {
  const ui = render(<WeeklySalesReview locale="en" hideAmounts={false} />);
  click("entry");
  weeklyEqual();
  checkDay("3", "1");
  expect(get(day("delta"))).toHaveTextContent("−2");
  if (boundary === "close") {
    act(() => { click("entry"); click("entry"); });
    expect(get("panel")).toBeVisible();
    blank();
  } else {
    if (boundary === "hide") {
      ui.rerender(<WeeklySalesReview locale="en" hideAmounts />);
      absent("preview");
      ui.rerender(<WeeklySalesReview locale="en" hideAmounts={false} />);
    } else if (boundary === "route") {
      fireEvent(window, new HashChangeEvent("hashchange"));
    } else {
      const state = vi.mocked(Object.getOwnPropertyDescriptor(document, "visibilityState")!.get!);
      state.mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
      state.mockReturnValue("visible");
    }
    absent("panel");
    click("entry");
    blank();
  }
  absent(day("panel"));
  absent(day("result"));
});
