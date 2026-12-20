import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { NumberDraft } from "../../i18n/localNumbers.ts";
import FulfilmentReadiness, { readinessCopy } from "./index";
import { checkFulfilmentReadiness, readinessAmounts, type ReadinessDraft } from "./model";

const fakeFetch = vi.fn(() => Promise.reject(new Error("Network is not part of this practice")));
const id = (part: string) => "fulfilment-readiness-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const absent = (part: string) => expect(screen.queryByTestId(id(part))).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const choose = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const nums = (values: readonly string[]) => readinessAmounts.forEach((field, index) => choose(field, values[index]));
beforeEach(() => {
  vi.stubGlobal("fetch", fakeFetch);
  fakeFetch.mockClear();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  try { expect(fakeFetch).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); }
});

test.each(["en", "hi", "te"] as const)(
  "the %s entry is optional and gives an exact time shortfall or a narrow fit for a practice handover",
  locale => {
    const storage = vi.spyOn(Storage.prototype, "setItem");
    const copy = readinessCopy[locale];
    const zero = { en: 48, hi: 0x966, te: 0xc66 }[locale];
    const digits = (values: string[]) => values.map(x => x.replace(/\d/g, d => String.fromCharCode(zero + Number(d))));
    render(<FulfilmentReadiness locale={locale} />);
    absent("panel");
    expect(get("open")).toHaveAccessibleName(copy.entry);
    click("open");
    expect(within(get("panel")).getByRole("heading", { name: copy.title })).toHaveFocus();
    expect(get("preview")).toHaveAttribute("lang", locale);
    expect(get("panel")).toHaveTextContent(copy.overview);
    for (const field of readinessAmounts) {
      expect(within(get("panel")).getByRole("textbox", { name: copy.fields[field] })).toBe(get(field));
      expect(get(field)).toHaveValue("");
      expect(get(field)).toHaveAttribute("inputmode", "numeric");
    }
    click("review");
    expect(get("handover")).toHaveFocus();
    absent("result");
    choose("handover", "pickup");
    nums(digits(["12", "5", "", "72"]));
    click("review");
    expect(get("handoverMinutes")).toHaveFocus();
    absent("total");
    nums(digits(["12", "5", "0", "0"]));
    click("review");
    expect(get("result")).toHaveAttribute("data-status", "short");
    expect(get("total").textContent).toBe("60");
    expect(get("gap").textContent).toBe("60");
    choose("handover", "delivery");
    absent("result");
    nums(digits(["12", "5", "15", "72"]));
    click("review");
    expect(get("total").textContent).toBe("75");
    expect(get("gap").textContent).toBe("3");
    expect(within(get("result")).getByRole("heading", { name: copy.short })).toHaveFocus();
    expect(get("result")).toHaveTextContent(copy.next);
    choose("freeMinutes", digits(["75"])[0]);
    absent("result");
    click("review");
    expect(get("result")).toHaveAttribute("data-status", "fits");
    expect(get("total").textContent).toBe("75");
    absent("gap");
    expect(get("result")).toHaveTextContent(copy.note);
    expect(storage).not.toHaveBeenCalled();
  },
);

test("a new handover requires its own extra time, even after undo; a same-mode reselect is a no-op", () => {
  render(<FulfilmentReadiness locale="en" />);
  click("open");
  choose("handover", "pickup");
  nums(["3", "15", "0", "45"]);
  click("review");
  expect(get("result")).toHaveAttribute("data-status", "fits");

  choose("handover", "pickup");
  expect(get("handoverMinutes")).toHaveValue("0");
  expect(get("result")).toHaveAttribute("data-status", "fits");

  choose("handover", "delivery");
  expect(get("handoverMinutes")).toHaveValue("");
  expect(get("quantity")).toHaveValue("3");
  expect(get("minutesPerUnit")).toHaveValue("15");
  expect(get("freeMinutes")).toHaveValue("45");
  absent("result");
  click("review");
  expect(get("handoverMinutes")).toHaveFocus();
  expect(get("handoverMinutes")).toHaveAttribute("aria-invalid", "true");
  absent("total");

  choose("handover", "pickup");
  expect(get("handoverMinutes")).toHaveValue("");
  expect(get("handoverMinutes")).not.toHaveAttribute("aria-invalid");
  click("review");
  absent("result");

  choose("handover", "delivery");
  choose("handoverMinutes", "0");
  click("review");
  expect(get("result")).toHaveAttribute("data-status", "fits");
  expect(get("total").textContent).toBe("45");
});

test("changing mode clears a rejected extra-time entry but keeps an unrelated field error", () => {
  render(<FulfilmentReadiness locale="en" />);
  click("open");
  choose("handover", "pickup");
  nums(["3", "15", "0", "1441"]);
  click("review");
  expect(get("freeMinutes")).toHaveAttribute("aria-invalid", "true");

  choose("handover", "delivery");
  expect(get("handoverMinutes")).toHaveValue("");
  expect(get("freeMinutes")).toHaveValue("1441");
  expect(get("freeMinutes")).toHaveAttribute("aria-invalid", "true");

  choose("handoverMinutes", "unusable input");
  expect(get("handoverMinutes")).toHaveAttribute("aria-invalid", "true");
  choose("handover", "visit");
  expect(get("handoverMinutes")).toHaveValue("");
  expect(get("handoverMinutes")).not.toHaveAttribute("aria-invalid");
  expect(get("quantity")).toHaveValue("3");
  expect(get("minutesPerUnit")).toHaveValue("15");
  expect(get("freeMinutes")).toHaveValue("1441");
  absent("result");
});

test("malformed numbers do not produce a total or keep a rejected paste", () => {
  render(<FulfilmentReadiness locale="en" />);
  click("open");
  choose("handover", "visit");
  nums(["2", "20", "0", "40"]);
  click("review");
  expect(get("result")).toHaveAttribute("data-status", "fits");
  choose("freeMinutes", "example@fiction.invalid");
  expect(get("freeMinutes")).toHaveValue("");
  expect(get("panel")).not.toHaveTextContent("example@fiction.invalid");
  click("review");
  expect(get("freeMinutes")).toHaveAttribute("aria-invalid", "true");
  expect(get("freeMinutes")).toHaveFocus();
  absent("total");
  choose("freeMinutes", "1441");
  click("review");
  expect(get("freeMinutes")).toHaveAttribute("aria-invalid", "true");
  absent("result");
});

test.each(["close", "mask", "unmount", "locale", "background", "back", "pagehide", "restore"] as const)(
  "local rehearsal becomes blank after %s", event => {
    const ui = render(<FulfilmentReadiness locale="en" />);
    click("open");
    choose("handover", "pickup");
    nums(["2", "20", "0", "45"]);
    click("review");
    expect(get("result")).toBeVisible();
    if (event === "close") {
      click("close");
      expect(get("open")).toHaveFocus();
    } else if (event === "mask") {
      ui.rerender(<FulfilmentReadiness locale="en" masked />);
      absent("open");
      ui.rerender(<FulfilmentReadiness locale="en" />);
    } else if (event === "unmount") {
      ui.unmount();
      render(<FulfilmentReadiness locale="en" />);
    } else if (event === "locale") ui.rerender(<FulfilmentReadiness locale="te" />);
    else if (event === "background") {
      const visibility = vi.mocked(Object.getOwnPropertyDescriptor(document, "visibilityState")!.get!);
      visibility.mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
      absent("panel");
      click("open");
      absent("panel");
      visibility.mockReturnValue("visible");
    } else if (event === "back") fireEvent(window, new PopStateEvent("popstate"));
    else if (event === "pagehide") fireEvent(window, new Event("pagehide"));
    else if (event === "restore") fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    absent("panel");
    click("open");
    expect(get("handover")).toHaveValue("");
    readinessAmounts.forEach(field => expect(get(field)).toHaveValue(""));
    absent("result");
  },
);

const number = (text: string, locale: NumberDraft["locale"] = "en"): NumberDraft => ({ text, locale });
const sample = (changes: Partial<ReadinessDraft> = {}): ReadinessDraft => ({
  handover: "delivery", quantity: number("12"), minutesPerUnit: number("5"),
  handoverMinutes: number("15"), freeMinutes: number("72"), ...changes,
});
test.each([
  { quantity: number("0") }, { quantity: number("501") }, { quantity: number("1.5") },
  { minutesPerUnit: number("0") }, { minutesPerUnit: number("1e2") },
  { handoverMinutes: number("0.0") }, { handoverMinutes: number("0 ") },
  { freeMinutes: number("1,000") }, { freeMinutes: number("1441") },
  { freeMinutes: number("1९", "hi") }, { freeMinutes: number("999999999999999999") },
])("an invalid model value never yields partial output", change => {
  expect(checkFulfilmentReadiness(sample(change))).toStrictEqual({ status: "invalid", field: Object.keys(change)[0] });
});

test("quantity/work/mode must be explicit, own data; no getter or unknown default can approve a fit", () => {
  expect(checkFulfilmentReadiness(sample({ handover: "" }))).toStrictEqual({ status: "missing", field: "handover" });
  expect(checkFulfilmentReadiness(sample({ quantity: number("") }))).toStrictEqual({ status: "missing", field: "quantity" });
  expect(checkFulfilmentReadiness(sample({ freeMinutes: number("") }))).toStrictEqual({ status: "missing", field: "freeMinutes" });
  expect(checkFulfilmentReadiness(sample({ handoverMinutes: number("") })))
    .toStrictEqual({ status: "missing", field: "handoverMinutes" });
  const getValue = vi.fn(() => "12");
  const quantity = Object.defineProperty({ locale: "en" }, "text", { get: getValue }) as NumberDraft;
  expect(checkFulfilmentReadiness(sample({ quantity }))).toStrictEqual({ status: "invalid", field: "quantity" });
  expect(getValue).not.toHaveBeenCalled();
  expect(checkFulfilmentReadiness(Object.create(sample()) as ReadinessDraft))
    .toStrictEqual({ status: "missing", field: "handover" });
});

test("maximum bounded minutes, exact ties and one-minute shortages use exact arithmetic", () => {
  expect(checkFulfilmentReadiness(sample({ freeMinutes: number("74") })))
    .toStrictEqual({ status: "short", requiredMinutes: 75, shortfallMinutes: 1 });
  expect(checkFulfilmentReadiness(sample({ freeMinutes: number("75") })))
    .toStrictEqual({ status: "fits", requiredMinutes: 75, shortfallMinutes: 0 });
  const result = checkFulfilmentReadiness(sample({
    quantity: number("500"), minutesPerUnit: number("1440"), handoverMinutes: number("1440"), freeMinutes: number("0"),
  }));
  expect(result).toStrictEqual({ status: "short", requiredMinutes: 721440, shortfallMinutes: 721440 });
  expect(Object.isFrozen(result)).toBe(true);
});
