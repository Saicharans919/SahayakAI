import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const id = (suffix: string) => "local-founder-" + suffix;
const get = (suffix: string) => screen.getByTestId(id(suffix));
const click = (suffix: string) => fireEvent.click(get(suffix));
const write = (suffix: string, value: string) => fireEvent.change(get(suffix), { target: { value } });
const absent = (suffix: string) => expect(screen.queryByTestId(id(suffix))).not.toBeInTheDocument();
const route = "/#/founder-canvas";
const startingUrl = window.location.href;

async function launch({ canvas = true, local = true, url = route, language = "en" as "en" | "te" | "hi" } = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", canvas ? "true" : "");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", local ? "true" : "");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetcher = vi.fn().mockRejectedValue(new Error("Synthetic test: no network"));
  vi.stubGlobal("fetch", fetcher);
  window.history.replaceState(null, "", url);
  const { App } = await import("../App");
  return { ...render(<App initialLanguage={language} />), fetcher };
}
async function start(mode: "critique" | "discover" | "operate") {
  await screen.findByTestId(id("adult"));
  click("adult");
  click("mode-" + mode);
}
function knownOffer() {
  write("offer", "Cycle brake adjust cheyyali");
  write("work", "Practice town A");
  write("sell", "Practice town B");
  write("unit", "repair");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  click("cash-estimate");
  write("unitCost", "95.25");
  write("fixedCost", "25.00");
  write("businessCash", "216.00");
  click("terms-complete");
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", startingUrl);
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("direct actual App path does not hydrate loaded owner state or invoke worker, microphone, network, storage, or providers", async () => {
  window.localStorage.setItem("sahayak_auth_token", "synthetic-existing-owner-token");
  window.localStorage.setItem("sahayak_session_locked", "1");
  const reads = vi.spyOn(Storage.prototype, "getItem");
  const saves = vi.spyOn(Storage.prototype, "setItem");
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
  const worker = vi.fn(), capture = vi.fn(), beacon = vi.fn(), db = vi.fn();
  const workerProp = Object.getOwnPropertyDescriptor(window.navigator, "serviceWorker");
  const audioProp = Object.getOwnPropertyDescriptor(window.navigator, "mediaDevices");
  const beaconProp = Object.getOwnPropertyDescriptor(window.navigator, "sendBeacon");
  Object.defineProperty(window.navigator, "serviceWorker", { configurable: true, value: { register: worker } });
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: capture } });
  Object.defineProperty(window.navigator, "sendBeacon", { configurable: true, value: beacon });
  vi.stubGlobal("indexedDB", { open: db });
  try {
    const app = await launch();
    await screen.findByTestId(id("adult"));
    absent("offer");
    click("adult");
    click("mode-critique");
    knownOffer();
    click("review-offer");
    expect(get("authored-offer").textContent).toBe("Cycle brake adjust cheyyali");
    expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
    expect(get("constraint")).toHaveAttribute("data-binding", "neither");
    expect(get("shortfall")).toHaveTextContent("₹0.00");
    expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
    expect(get("scenario-cash")).toHaveTextContent("₹215.50");
    click("begin-practice");
    click("handover-handedOver");
    click("payment-digital");
    click("next-receipt");
    expect(get("receipt")).toHaveAttribute("data-suggested", "try");
    expect(get("rehearsal-outcome")).toHaveTextContent("Paid digitally");
    click("choose-revise");
    expect(get("receipt")).toHaveAttribute("data-chosen", "revise");
    expect(app.fetcher).not.toHaveBeenCalled();
    expect(worker).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(db).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
    expect(reads).not.toHaveBeenCalled();
    expect(saves).not.toHaveBeenCalled();
    expect(screen.queryByTestId("open-founder-canvas")).not.toBeInTheDocument();
  } finally {
    for (const [property, descriptor] of [["serviceWorker", workerProp], ["mediaDevices", audioProp],
      ["sendBeacon", beaconProp]] as const) {
      if (descriptor) Object.defineProperty(window.navigator, property, descriptor);
      else Reflect.deleteProperty(window.navigator, property);
    }
  }
});

test.each([
  { canvas: true, local: false, url: route },
  { canvas: false, local: true, url: route },
  { canvas: false, local: false, url: "/?VITE_ENABLE_FOUNDER_CANVAS=true&VITE_ENABLE_FOUNDER_LOCAL_JOURNEY=true#/founder-canvas" },
  { canvas: true, local: true, url: "/#/founder-canvas/" },
  { canvas: true, local: true, url: "/#/not-a-founder-route" },
])("route cannot acquire local founder authority from flags/hash $canvas $local $url", async args => {
  await launch(args);
  await waitFor(() => absent("route"));
  if (args.canvas && !args.local) expect(await screen.findByTestId("founder-canvas-adult")).toBeVisible();
});

test("adult practice is explicit; declining keeps the signed-out local entry closed without any founder request", async () => {
  const app = await launch();
  await screen.findByTestId(id("not-adult"));
  click("not-adult");
  expect(get("offline-only")).toBeVisible();
  absent("mode-critique");
  absent("offer");
  absent("receipt");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("discover from exact words with both options declined: no budget, no inferred zero, no actual records", async () => {
  const app = await launch({ language: "hi" });
  await start("discover");
  write("skill", "fan guard repair chesta");
  expect(get("hypotheses")).toHaveTextContent("fan guard repair chesta");
  expect(get("hypothesis-showResult")).toBeVisible();
  expect(get("hypothesis-showMethod")).toBeVisible();
  click("hypothesis-none");
  expect(get("offer")).toHaveValue("");
  write("offer", "एक पुराना गार्ड दिखाकर पूछूँ");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  expect(get("scenario-cash")).not.toHaveTextContent("₹0");
  expect(get("constraint")).toHaveAttribute("data-binding", "unknown");
  absent("begin-practice");
  click("no-spend");
  expect(get("quantity")).toHaveValue("");
  expect(get("availableMinutes")).toHaveValue("");
  absent("businessCash");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "unknown");
  click("begin-practice");
  click("handover-unknown");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-suggested", "notYet");
  click("choose-pause");
  expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("existing operator bypasses discovery and may explicitly decline an infeasible rehearsal", async () => {
  const app = await launch({ language: "te" });
  await start("operate");
  absent("skill");
  write("offer", "ఒక సైకిల్ బ్రేక్ చూడాలి");
  write("unit", "బ్రేకు");
  write("quantity", "౨");
  write("availableMinutes", "౦");
  write("minutesPerUnit", "౨౦");
  click("cash-noSpend");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "0");
  expect(get("constraint")).toHaveAttribute("data-binding", "time");
  absent("begin-practice");
  absent("reduce");
  click("decline-review");
  expect(get("receipt")).toHaveAttribute("data-suggested", "decline");
  expect(get("receipt")).toHaveAttribute("data-chosen", "decline");
  expect(get("rehearsal-outcome")).toHaveTextContent("ఏదీ ఇవ్వలేదు, డబ్బు రాలేదు");
  absent("choose-try");
  absent("payment-unpaid");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("selling area edit/undo retires scoped cash and receipt, not unrelated drafts; reload never restores inputs", async () => {
  const app = await launch();
  await start("critique");
  knownOffer();
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-cash");
  click("next-receipt");
  click("edit");
  write("sell", "Practice town C");
  write("sell", "Practice town B");
  expect(get("offer")).toHaveValue("Cycle brake adjust cheyyali");
  expect(get("work")).toHaveValue("Practice town A");
  absent("receipt");
  expect(get("unitCost")).toHaveValue("95.25");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed", "true");
  expect(get("availableMinutes")).toHaveValue("60");
  expect(get("quantity")).toHaveValue("2");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  app.unmount();
  await launch();
  await start("critique");
  expect(get("offer")).toHaveValue("");
  expect(get("work")).toHaveValue("");
});

test("synthetic private marker is rejected without echo; hidden document and pagehide retire prior session context", async () => {
  const app = await launch();
  await start("critique");
  knownOffer();
  write("offer", "Customer name: Fictional Private Standard Marker");
  expect(get("offer")).toHaveValue("");
  expect(get("neutral-issue")).not.toHaveTextContent("Fictional Private Standard Marker");
  expect(get("route")).not.toHaveTextContent("Fictional Private Standard Marker");
  click("review-offer");
  absent("accepted");
  knowAgain();
  function knowAgain() { write("offer", "Unfamiliar paper clip repair"); }
  click("review-offer");
  expect(get("accepted")).toBeVisible();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  absent("accepted");
  await start("critique");
  expect(get("offer")).toHaveValue("");
  write("offer", "A second local test");
  act(() => { window.dispatchEvent(new Event("pagehide")); });
  await start("operate");
  expect(get("offer")).toHaveValue("");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("actual Home entry enters isolated practice and explicit Exit cannot retain the temporary case", async () => {
  const app = await launch({ url: "/" });
  fireEvent.click(await screen.findByTestId("open-founder-canvas"));
  await start("operate");
  write("offer", "Sample fan check");
  expect(get("quantity")).toHaveValue("");
  click("cash-noSpend");
  click("review-offer");
  expect(get("authored-offer")).toHaveTextContent("Sample fan check");
  expect(window.location.hash).toBe("#/founder-canvas");
  const beforeExit = app.fetcher.mock.calls.length;
  click("exit");
  await screen.findByTestId("open-founder-canvas");
  absent("accepted");
  expect(window.location.hash).toBe("");
  // Ordinary Home shell may perform its own mocked bootstrap on entering Home.
  expect(app.fetcher.mock.calls.length).toBeGreaterThanOrEqual(beforeExit);
  fireEvent.click(screen.getByTestId("open-founder-canvas"));
  await start("operate");
  expect(get("offer")).toHaveValue("");
  absent("receipt");
});

test("rehearses only the re-reviewed smaller first batch when both time and cash bind; unpaid is not cash", async () => {
  const app = await launch();
  await start("operate");
  absent("skill");
  knownOffer();
  write("quantity", "7");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  write("unitCost", "13.50");
  write("fixedCost", "25");
  write("businessCash", "62");
  click("terms-complete");
  click("review-offer");
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
  expect(get("scenario-cash")).toHaveTextContent("₹119.50");
  expect(get("shortfall")).toHaveTextContent("₹57.50");
  expect(get("constraint")).toHaveAttribute("data-binding", "both");
  expect(get("reduce")).toHaveTextContent("2 · repair");
  absent("begin-practice");
  click("reduce");
  expect(get("quantity")).toHaveValue("2");
  expect(get("work")).toHaveValue("Practice town A");
  expect(get("unitCost")).toHaveValue("13.50");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed", "true");
  absent("accepted");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  absent("shortfall");
  absent("begin-practice");
  click("edit");
  click("terms-complete");
  click("review-offer");
  expect(get("scenario-cash")).toHaveTextContent("₹52.00");
  expect(get("shortfall")).toHaveTextContent("₹0.00");
  expect(get("constraint")).toHaveAttribute("data-binding", "neither");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-suggested", "notYet");
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
  expect(get("accepted-quantity")).toHaveTextContent("2 · repair");
  expect(get("rehearsal-outcome")).toHaveTextContent("Still unpaid");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("known zero business cash is not a missing balance; exact one-paise shortfall then new explicit cash review", async () => {
  const app = await launch({ language: "hi" });
  await start("critique");
  write("offer", "बस्ता repair, first check");
  write("work", "Practice town A");
  write("sell", "Practice town B");
  write("unit", "बस्ता");
  write("quantity", "१");
  write("availableMinutes", "२०");
  write("minutesPerUnit", "२०");
  click("cash-estimate");
  write("unitCost", "०.०१");
  click("terms-noOther");
  absent("fixedCost");
  write("businessCash", "");
  click("review-offer");
  expect(get("scenario-cash")).toHaveTextContent("₹०.०१");
  absent("shortfall");
  expect(get("cash-availability-unknown")).toBeVisible();
  absent("begin-practice");
  click("edit");
  write("businessCash", "०");
  click("review-offer");
  expect(get("shortfall")).toHaveTextContent("₹०.०१");
  expect(get("constraint")).toHaveAttribute("data-binding", "cash");
  absent("begin-practice");
  click("edit");
  write("businessCash", "०.०१");
  click("review-offer");
  expect(get("shortfall")).toHaveTextContent("₹०.००");
  expect(get("constraint")).toHaveAttribute("data-binding", "neither");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-cash");
  click("next-receipt");
  expect(get("authored-offer")).toHaveTextContent("बस्ता repair, first check");
  expect(get("receipt")).toHaveAttribute("data-suggested", "try");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("the actual app keeps four role slots distinct and reviewable with no resolved geography", async () => {
  const app = await launch();
  await start("operate");
  knownOffer();
  fireEvent.click(get("scope").querySelector("summary")!);
  write("source", "Supply town C");
  write("deliver", "Handover town D");
  write("asOf", "2028-02-29");
  click("terms-complete");
  click("review-offer");
  expect(get("accepted")).toHaveAttribute("data-case-version", "founder-local-case-v1");
  expect(get("accepted")).toHaveAttribute("data-evidence", "noneAdmitted");
  expect(get("accepted")).toHaveAttribute("data-intent", "operate");
  const oldRev = get("accepted").getAttribute("data-case-revision");
  fireEvent.click(get("reviewed-scope").querySelector("summary")!);
  for (const [role, label] of [["work","Practice town A"],["sell","Practice town B"],["source","Supply town C"],["deliver","Handover town D"]]) {
    expect(get("reviewed-" + role)).toHaveAttribute("data-status", "founderStated");
    expect(get("reviewed-" + role)).toHaveTextContent(label);
  }
  expect(get("reviewed-day")).toHaveTextContent("2028-02-29");
  expect(get("scenario-cash")).toHaveTextContent("₹215.50");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-digital");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-case-revision", oldRev);
  click("edit");
  fireEvent.click(get("scope").querySelector("summary")!);
  write("source", "Supply town E");
  write("source", "Supply town C");
  click("deliver-not-applicable");
  write("asOf", "");
  expect(get("offer")).toHaveValue("Cycle brake adjust cheyyali");
  expect(get("availableMinutes")).toHaveValue("60");
  expect(get("quantity")).toHaveValue("2");
  expect(get("work")).toHaveValue("Practice town A");
  expect(get("sell")).toHaveValue("Practice town B");
  expect(get("source")).toHaveValue("Supply town C");
  expect(get("unitCost")).toHaveValue("95.25");
  expect(get("businessCash")).toHaveValue("216.00");
  expect(get("terms-partial")).toHaveAttribute("aria-pressed", "true");
  absent("receipt");
  click("review-offer");
  expect(get("accepted")).not.toHaveAttribute("data-case-revision", oldRev);
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
  expect(get("accepted-quantity")).toHaveTextContent("2 · repair");
  expect(get("reviewed-source")).toHaveTextContent("Supply town C");
  expect(get("reviewed-deliver")).toHaveAttribute("data-status", "notApplicable");
  expect(get("reviewed-day")).toHaveAttribute("data-status", "unknown");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  expect(get("scenario-cash")).not.toHaveTextContent("₹215.50");
  absent("begin-practice");
  click("no-spend");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  expect(get("reviewed-deliver")).toHaveAttribute("data-status", "notApplicable");
  expect(get("reviewed-work")).toHaveTextContent("Practice town A");
  click("begin-practice");
  click("handover-unknown");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "handoverUnknown");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("a route-only unknown role is not the same as N/A, and bad labelled text never enters a case", async () => {
  const app = await launch({ language: "te" });
  await start("discover");
  write("skill", "Tool repair chestanu");
  write("offer", "ఒక క్లిప్ ఎలా పనిచేస్తుందో చూపుతాను");
  fireEvent.click(get("scope").querySelector("summary")!);
  write("source", "Address: Fictional Private Source Marker");
  expect(get("source")).toHaveValue("");
  expect(get("route")).not.toHaveTextContent("Fictional Private Source Marker");
  click("review-offer");
  absent("accepted");
  write("source", "ప్రాంతం సి");
  click("deliver-not-applicable");
  absent("deliver");
  click("deliver-reset");
  expect(get("deliver")).toHaveValue("");
  click("cash-noSpend");
  click("review-offer");
  expect(get("reviewed-work")).toHaveAttribute("data-status", "unknown");
  expect(get("reviewed-deliver")).toHaveAttribute("data-status", "unknown");
  expect(get("reviewed-source")).toHaveTextContent("ప్రాంతం సి");
  expect(get("reviewed-day")).toHaveAttribute("data-status", "unknown");
  expect(get("accepted")).toHaveAttribute("data-evidence", "noneAdmitted");
  expect(get("accepted")).not.toHaveTextContent("Tool repair chestanu");
  expect(get("begin-practice")).toBeVisible();
  expect(app.fetcher).not.toHaveBeenCalled();
});
