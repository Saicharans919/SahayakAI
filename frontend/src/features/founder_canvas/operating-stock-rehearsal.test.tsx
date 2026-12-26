import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import type { CanvasLocale } from "./model";
import { stockCopy } from "./operating-stock-rehearsal-copy";
import { reviewStock } from "./operating-stock-rehearsal-model";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const get = (k: string) => screen.getByTestId("founder-canvas-" + k);
const absent = (k: string) => expect(screen.queryByTestId("founder-canvas-" + k)).not.toBeInTheDocument();
const click = (k: string) => fireEvent.click(get(k));
const pick = (k: string, value: string) => fireEvent.change(get(k), { target: { value } });
const noop = () => {};
const fixture = {
  en: ["Try lamp repair", "Practise the repair steps", "Set out the lamp", "Check the switch", "Return the lamp"],
  te: ["దీపాలు బాగు చేయాలి", "పని ఎలా చేస్తానో చూసుకుంటాను", "దీపం సిద్ధం చేస్తాను", "స్విచ్ చూస్తాను", "దీపం తిరిగి ఇస్తాను"],
  hi: ["लैंप ठीक करने का काम", "काम के चरण आज़माऊँगा", "लैंप तैयार करूँगा", "स्विच जाँचूँगा", "लैंप वापस दूँगा"],
} as const;
function start(locale: CanvasLocale = "en") {
  const ui = render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  const data = fixture[locale];
  click("adult"); click("begin"); pick("idea", data[0]); click("next-trial");
  pick("trial", data[1]); click("next-operating");
  ["prepare", "do", "handover"].forEach((field, i) => pick("operating-" + field, data[i + 2]));
  absent("stock-entry"); click("operating-review"); click("order-close-entry");
  return ui;
}
function match(split = "mixed") {
  pick("order-close-stage", "handed"); pick("order-close-split", split);
  pick("order-close-count", split === "mixed" ? "4000" : "0"); click("order-close-check");
}
function fill(total = "8", reserved = "2", unusable = "1", piles = "separate") {
  pick("stock-total", total); pick("stock-reserved", reserved); pick("stock-unusable", unusable);
  pick("stock-piles", piles);
}
function reviewed() {
  match(); click("stock-entry"); fill(); click("stock-review"); expect(get("stock-available").textContent).toBe("5");
}
test.each(["en", "te", "hi"] as const)("a separate, optional, reviewable physical stock example in %s", locale => {
  const network = vi.spyOn(globalThis, "fetch").mockImplementation(() => { throw new Error("unexpected fetch"); });
  const writes = vi.spyOn(Storage.prototype, "setItem");
  start(locale); const c = stockCopy[locale]; absent("stock-entry");
  for (const stage of ["pending", "cancelled", "handed"]) {
    pick("order-close-stage", stage); click("order-close-check"); absent("stock-entry");
  }
  for (const [split, known] of [["mixed", "4000"], ["digital", "0"], ["unpaid", "0"]]) {
    pick("order-close-split", split); click("order-close-check"); absent("stock-entry");
    for (const mismatch of ["3500", "3999", "4001"]) {
      pick("order-close-count", mismatch); click("order-close-check"); absent("stock-entry");
    }
    pick("order-close-count", known); absent("stock-entry"); click("order-close-check"); absent("stock-panel");
    expect(get("stock-entry")).toHaveAccessibleName(c.entry);
    click("stock-entry"); const panel = within(get("stock-panel"));
    expect(panel.getByRole("heading", { name: c.title })).toHaveFocus();
    for (const k of ["total", "reserved", "unusable", "piles"] as const) {
      expect(get("stock-" + k)).toHaveAccessibleName(c[k]); expect(get("stock-" + k)).toHaveValue("");
    }
    for (const s of fixture[locale]) expect(get("stock-panel")).not.toHaveTextContent(s);
    expect(get("stock-panel").textContent).not.toContain("₹");
    expect(get("stock-panel").querySelector("input,textarea,a")).toBeNull();
    absent("stock-result"); click("stock-review"); absent("stock-available");
    expect(get("stock-result")).toHaveTextContent(c.missing);
    fill(); absent("stock-result"); click("stock-review");
    expect(panel.getByRole("heading", { name: c.result })).toHaveFocus();
    expect(get("stock-available").textContent).toBe("5");
    pick("stock-unusable", "8"); pick("stock-unusable", "1");
    expect(get("stock-piles")).toHaveValue(""); absent("stock-result");
    pick("stock-piles", "overlap"); click("stock-review"); expect(get("stock-result")).toHaveTextContent(c.double); absent("stock-available");
    fill("8", "8", "1"); click("stock-review"); expect(get("stock-result")).toHaveTextContent(c.overcount); absent("stock-available");
    fill("8", "8", "0"); click("stock-review"); expect(get("stock-available").textContent).toBe("0");
    fill("0", "0", "0"); click("stock-review"); expect(get("stock-available").textContent).toBe("0");
    for (const node of get("stock-panel").querySelectorAll("button,select")) expect(node).toHaveClass("min-h-[48px]", "min-w-[48px]");
    click("stock-close"); expect(get("stock-entry")).toHaveFocus(); absent("stock-panel");
    click("stock-entry"); expect(get("stock-total")).toHaveValue(""); absent("stock-result");
    click("stock-entry"); absent("stock-panel");
  }
  click("order-close-leave"); expect(get("operating-result-handover").textContent).toBe(fixture[locale][4]);
  expect(network).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled();
});
test("editing cash stage, split or count, even if undone, discards stock; rechecking allocates a fresh sample", () => {
  start(); reviewed();
  for (const [field, different, old] of [["count", "3999", "4000"], ["split", "unpaid", "mixed"], ["stage", "cancelled", "handed"]]) {
    pick("order-close-" + field, different); absent("stock-entry");
    pick("order-close-" + field, old); absent("stock-entry"); match(); absent("stock-panel");
    click("stock-entry"); expect(get("stock-total")).toHaveValue(""); absent("stock-result"); fill(); click("stock-review");
  }
  click("order-close-check"); absent("stock-panel"); click("stock-entry"); expect(get("stock-piles")).toHaveValue("");
  click("order-close-leave"); absent("stock-entry"); click("order-close-entry"); expect(get("order-close-stage")).toHaveValue("");
});
test("operating edits, Back and upstream role changes with undo do not restore the count", () => {
  start(); reviewed(); click("operating-edit"); absent("stock-entry");
  pick("operating-handover", "Give the lamp back"); pick("operating-handover", fixture.en[4]);
  click("operating-review"); click("order-close-entry"); absent("stock-entry"); reviewed();
  click("operating-back"); absent("stock-entry"); click("next-operating"); absent("stock-entry");
  click("order-close-entry"); reviewed(); click("operating-back"); click("edit-idea");
  pick("buyer", "Practice visitors"); pick("buyer", ""); click("next-trial"); click("next-operating");
  expect(get("operating-result-handover").textContent).toBe(fixture.en[4]); absent("stock-entry");
  click("order-close-entry"); match(); click("stock-entry"); expect(get("stock-total")).toHaveValue(""); absent("stock-result");
});
test.each(["mask", "reset", "pagehide", "unmount"] as const)("%s erases the stock rehearsal", action => {
  const ui = start(); reviewed();
  if (action === "mask") {
    ui.rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />); absent("stock-entry");
    ui.rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
    click("next-operating"); absent("operating-result");
  } else if (action === "reset") click("reset");
  else if (action === "pagehide") fireEvent(window, new Event("pagehide"));
  else { ui.unmount(); render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />); }
  absent("stock-entry"); absent("stock-available");
});
test("exact physical units, disjoint groups and missing versus counted zero", () => {
  expect(reviewStock(8, 2, 1, "separate")).toEqual({ kind: "available", available: 5 });
  for (const [t, r, u] of [[8, 8, 0], [8, 0, 8], [0, 0, 0]]) expect(reviewStock(t, r, u, "separate"))
    .toEqual({ kind: "available", available: 0 });
  for (const [t, r, u] of [[null, 0, 0], [0, null, 0], [0, 0, null]]) expect(reviewStock(t, r, u, "separate"))
    .toEqual({ kind: "missing" });
  expect(reviewStock(8, 0, 0, "")).toEqual({ kind: "missing" });
  expect(reviewStock(8, 2, 1, "overlap")).toEqual({ kind: "overlap" });
  for (const bad of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    for (const [t, r, u] of [[bad, 0, 0], [8, bad, 0], [8, 0, bad]]) expect(reviewStock(t, r, u, "separate"))
      .toEqual({ kind: "invalid" });
  }
  for (const [t, r, u] of [[0, 1, 0], [0, 0, 1], [8, 8, 1], [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 1]])
    expect(reviewStock(t, r, u, "separate")).toEqual({ kind: "overcount" });
  expect(reviewStock(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 2, 1, "separate")).toEqual({ kind: "available", available: 1 });
});
