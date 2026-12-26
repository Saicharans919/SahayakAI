import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import type { CanvasLocale } from "./model";

const exit = () => {};
const view = (locale: CanvasLocale, hideAmounts = false) => <FounderCanvasView locale={locale} hideAmounts={hideAmounts} onExit={exit} />;
const noFetch = vi.fn(() => Promise.reject(new Error("Offline rehearsal fixture only")));
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const readiness = (part: string) => screen.getByTestId("fulfilment-readiness-" + part);
const absent = (part: string) => expect(screen.queryByTestId("fulfilment-readiness-" + part)).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const open = () => fireEvent.click(readiness("open"));
const check = () => fireEvent.click(readiness("review"));
const type = (target: HTMLElement, value: string) => fireEvent.change(target, { target: { value } });
const inputs = ["quantity", "minutesPerUnit", "handoverMinutes", "freeMinutes"] as const;
const blank = () => {
  expect(readiness("handover")).toHaveValue("");
  inputs.forEach(k => expect(readiness(k)).toHaveValue(""));
  absent("result");
};

beforeEach(() => {
  noFetch.mockClear();
  vi.stubGlobal("fetch", noFetch);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  try { expect(noFetch).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); }
});

const fixture = {
  en: ["Repair a workshop lamp as a trial", "Sketch a lamp repair without buying anything"],
  te: ["చిన్న టీ బండి ప్రయత్నం", "డబ్బు ఖర్చు లేకుండా కాగితం మీద ఊహా పని"],
  hi: ["एक साइकिल मरम्मत का अभ्यास", "बिना खर्च किए काम का छोटा उदाहरण बनाऊँ"],
} as const;
function entry(locale: CanvasLocale = "en") {
  click("adult");
  click("begin");
  type(get("idea"), fixture[locale][0]);
  absent("preview");
  click("next-trial");
  type(get("trial"), fixture[locale][1]);
  absent("preview");
}
function enter() {
  click("next-operating");
  expect(get("operating-view")).toBeVisible();
  expect(readiness("open")).toBeVisible();
  absent("panel");
}
function compare() {
  open();
  type(readiness("handover"), "pickup");
  for (const [key, value] of [["quantity", "3"], ["minutesPerUnit", "15"], ["handoverMinutes", "0"], ["freeMinutes", "45"]] as const) {
    type(readiness(key), value);
  }
  check();
  expect(readiness("result")).toHaveAttribute("data-status", "fits");
}

test.each(["en", "te", "hi"] as const)("readiness is optional inside pre-review %s Operating Plan, not a second form submit", locale => {
  const writes = vi.spyOn(Storage.prototype, "setItem");
  render(view(locale));
  absent("preview");
  entry(locale);
  enter();
  const sibling = readiness("preview");
  expect(sibling).toHaveAttribute("lang", locale);
  expect(sibling.closest("form")).toBeNull(); // Never nest the two forms.
  expect(get("operating-review")).toBeEnabled();
  expect(get("operating-skip")).toBeEnabled();
  open();
  blank();
  expect(readiness("panel")).not.toHaveTextContent(fixture[locale][0]);
  expect(readiness("panel")).not.toHaveTextContent(fixture[locale][1]);
  type(readiness("handover"), "pickup");
  type(readiness("quantity"), "3");
  type(readiness("minutesPerUnit"), "15");
  type(readiness("freeMinutes"), "45");
  check();
  expect(readiness("handoverMinutes")).toHaveFocus();
  expect(readiness("handoverMinutes")).toHaveAttribute("aria-invalid", "true");
  absent("total");
  const zero = { en: "0", te: "౦", hi: "०" }[locale];
  type(readiness("handoverMinutes"), zero);
  check();
  expect(readiness("result")).toHaveAttribute("data-status", "fits");
  expect(readiness("total")).toHaveTextContent("45");
  expect(find("operating-result")).not.toBeInTheDocument();
  expect(find("order-close-entry")).not.toBeInTheDocument();
  expect(find("estimate-result")).not.toBeInTheDocument();
  expect(writes).not.toHaveBeenCalled();
});

test("no-spend review, first-customer Pause, and cost are independent of readiness", () => {
  render(view("en"));
  entry();
  click("next-customer");
  expect(get("customer-no-spend")).toBeVisible();
  absent("preview");
  type(get("customer-buyer"), "Fictional repair visitors");
  type(get("customer-watch"), "Where viewers stop at the bench");
  type(get("customer-signal"), "A viewer points to the hinge");
  click("customer-review");
  click("customer-decision-pause");
  expect(get("customer-decision-result")).toHaveAttribute("data-decision", "pause");
  absent("preview");
  click("customer-back");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pause");
  absent("preview");
  click("plan-review-estimate");
  expect(get("setup")).toBeVisible();
  absent("preview");
  click("edit-trial");
  enter();
  // Leaving early doesn't force opening or entering any readiness numbers.
  click("operating-skip");
  expect(get("trial")).toBeVisible();
  absent("preview");
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pause");
  absent("preview");
});

test("reviewed Operating Plan and its existing post-handover practice never retain an earlier readiness draft", () => {
  render(view("en"));
  entry();
  enter();
  compare();
  type(get("operating-prepare"), "Lay out the pretend lamp parts");
  type(get("operating-do"), "Rehearse checking the pretend switch");
  type(get("operating-handover"), "Show an empty box to practise handover");
  click("operating-review");
  expect(get("operating-result")).toHaveAttribute("data-status", "self_reviewed");
  absent("preview");
  expect(get("order-close-entry")).toBeVisible();
  expect(find("order-close-panel")).not.toBeInTheDocument();
  click("order-close-entry");
  expect(get("order-close-panel")).toBeVisible();
  absent("preview");
  click("operating-edit");
  expect(get("operating-prepare")).toHaveFocus();
  expect(get("operating-prepare")).toHaveValue("Lay out the pretend lamp parts");
  expect(find("order-close-panel")).not.toBeInTheDocument();
  absent("panel");
  open();
  blank();
});

test.each(["back", "skip", "mask", "restart"] as const)(
  "%s clears a filled readiness draft before any fresh operating entry", how => {
    const ui = render(view("en"));
    entry();
    enter();
    compare();
    if (how === "mask") {
      ui.rerender(view("en", true));
      expect(find("operating-view")).not.toBeInTheDocument();
      absent("preview");
      expect(find("next-operating")).not.toBeInTheDocument();
      ui.rerender(view("en"));
    } else if (how === "restart") {
      click("reset");
      expect(find("operating-view")).not.toBeInTheDocument();
      absent("preview");
      entry();
    } else click("operating-" + how);
    expect(get("trial")).toBeVisible();
    absent("preview");
    enter();
    open();
    blank();
    expect(within(readiness("panel")).queryByRole("link")).not.toBeInTheDocument();
  },
);
