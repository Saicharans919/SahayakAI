import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const previousUrl = window.location.href;
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const grade = (part: string, value: string) => expect(get("decision-basis-" + part)).toHaveAttribute("data-grade", value);
type Locale = "en" | "te" | "hi";
type Intent = "critique" | "discover" | "operate";

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  history.replaceState(null, "", previousUrl);
});

async function visit(locale: Locale, mode: Intent) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetch = vi.fn().mockRejectedValue(Error("Offline App fixture"));
  const worker = vi.fn(), socket = vi.fn(), db = vi.fn();
  const writeStorage = vi.spyOn(Storage.prototype, "setItem"), readStorage = vi.spyOn(Storage.prototype, "getItem");
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => { throw Error("Offline App fixture"); });
  vi.stubGlobal("fetch", fetch); vi.stubGlobal("indexedDB", { open: db });
  vi.stubGlobal("Worker", worker); vi.stubGlobal("WebSocket", socket);
  history.replaceState(null, "", "/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App />);
  await screen.findByTestId("private-founder-start", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("private-founder-language-" + locale));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult"); click("mode-" + mode);
  return () => { for (const spy of [fetch, worker, socket, db, xhr, writeStorage, readStorage]) expect(spy).not.toHaveBeenCalled(); };
}

const matrix = (["en", "te", "hi"] as const).flatMap(locale =>
  (["discover", "critique", "operate"] as const).map(mode => [locale, mode] as const));

test.each(matrix)("%s / %s uses only current reviewed or fictional grades in the installed App", async (locale, mode) => {
  const noIO = await visit(locale, mode);
  expect(find("decision-basis-section")).toBeNull();
  write("offer", "zip ki मरम्मत చిన్న పని 731");
  write("unit", "stitched loop"); write("quantity", "3");
  write("minutesPerUnit", "20"); write("availableMinutes", "70");
  write("work", "Synthetic work area 583");
  click("cash-estimate"); write("unitCost", "37.21"); write("businessCash", "309.23"); click("terms-noOther");
  click("review-offer");
  grade("evidence", "noneAdmitted");
  grade("quantity", "founderReviewed");
  // Work area and itemized amounts are not a substitute for the missing selling area.
  grade("cost", "unknown");
  expect(get("decision-basis-condition")).toHaveAttribute("data-condition", "upfrontCost");
  expect(find("begin-practice")).toBeNull();
  click("edit"); write("sell", "Synthetic selling area 971"); write("asOf", "2032-02-29");
  click("terms-noOther"); click("review-offer");
  grade("evidence", "noneAdmitted");
  grade("cost", "assumption");
  expect(get("decision-basis-condition")).toHaveAttribute("data-condition", "buyerNeed");
  expect(find("decision-basis-outcome")).toBeNull();
  const clean = () => expect(get("decision-basis-section").outerHTML).not.toMatch(/731|583|971|2032-02-29|37\.21|309\.23|stitched loop|zip ki/);
  clean();

  if (mode === "discover") {
    click("edit"); click("cash-noSpend"); click("review-offer"); grade("cost", "noSpend");
  }
  click("begin-practice");
  expect(find("decision-basis-section")).toBeNull();
  click("handover-" + (mode === "operate" ? "buyerCancelled" : mode === "critique" ? "notHandedOver" : "unknown"));
  click("next-receipt");
  expect(get("decision-basis-section")).toHaveAttribute("data-phase", "receipt");
  grade("evidence", "noneAdmitted");
  const expected = mode === "operate" ? ["cancelled", "freshPractice", "notApplied"] :
    mode === "critique" ? ["missed", "handover", "assumption"] : ["unknownHandover", "handover", "noSpend"];
  grade("outcome", expected[0]); grade("cost", expected[2]);
  expect(get("decision-basis-condition")).toHaveAttribute("data-condition", expected[1]);
  clean();
  click("amounts-visibility"); expect(find("decision-basis-section")).toBeNull();
  click("amounts-visibility"); grade("outcome", expected[0]); clean();
  noIO();
});
