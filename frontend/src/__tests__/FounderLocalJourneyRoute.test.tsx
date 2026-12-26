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
    await screen.findByTestId(id("adult"), {}, { timeout: 10_000 });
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
}, 15_000);

test.each([
  { canvas: true, local: false, url: route },
  { canvas: false, local: true, url: route },
  { canvas: false, local: false, url: "/?VITE_ENABLE_FOUNDER_CANVAS=true&VITE_ENABLE_FOUNDER_LOCAL_JOURNEY=true#/founder-canvas" },
  { canvas: true, local: true, url: "/#/founder-canvas/" },
  { canvas: true, local: true, url: "/#/not-a-founder-route" },
])("route cannot acquire local founder authority from flags/hash $canvas $local $url", async args => {
  await launch(args);
  await waitFor(() => absent("route"));
  // The legacy Canvas can render after the shell on a cold module load.
  if (args.canvas && !args.local) expect(await screen.findByTestId("founder-canvas-adult", {}, { timeout: 3000 })).toBeVisible();
});

test("adult practice is explicit; declining keeps the signed-out local entry closed without any founder request", async () => {
  const app = await launch();
  await screen.findByTestId(id("not-adult"), {}, { timeout: 10_000 });
  click("not-adult");
  expect(get("offline-only")).toBeVisible();
  absent("mode-critique");
  absent("offer");
  absent("receipt");
  expect(app.fetcher).not.toHaveBeenCalled();
}, 15_000);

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

function openPartialTiming() {
  knownOffer();
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-partial");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
  absent("timing-section");
  click("timing-toggle");
}

function typePartialTiming() {
  write("timing-agreed", "300");
  click("timing-collection-received");
  write("timing-received", "100");
  write("timing-outstandingDueDay", "2028-07-21");
  click("timing-sameBatch");
  write("timing-nextSpendDay", "2028-07-20");
  click("timing-available-yes");
  click("timing-confirm-other");
  write("timing-other", "50");
}

test("reviewed practice timing changes the next same-batch advice and never counts due money", async () => {
  const app = await launch();
  await start("operate");
  openPartialTiming();
  typePartialTiming();
  absent("timing-gap");
  click("timing-review");
  expect(get("timing-result")).toHaveAttribute("data-state", "reviewed");
  expect(get("timing-received-result")).toHaveTextContent("₹100.00");
  expect(get("timing-due-result")).toHaveTextContent("₹200.00");
  expect(get("timing-required")).toHaveTextContent("₹215.50");
  expect(get("timing-spendable-payment")).toHaveTextContent("₹100.00");
  expect(get("timing-spendable-other")).toHaveTextContent("₹50.00");
  expect(get("timing-gap")).toHaveTextContent("₹65.50");
  expect(get("receipt")).toHaveAttribute("data-suggested", "revise");
  expect(get("receipt")).toHaveAttribute("data-reason", "nextBatchCashShort");
  absent("choose-try");
  expect(get("rehearsal-outcome")).toHaveTextContent("Paid only part");
  write("timing-outstandingDueDay", "2028-07-19");
  absent("timing-result");
  absent("choose-try");
  absent("choose-keepRunning");
  expect(get("receipt")).toHaveAttribute("data-reason", "cashTimingReviewRequired");
  click("timing-review");
  expect(get("timing-gap")).toHaveTextContent("₹65.50");
  click("timing-available-no");
  absent("timing-gap");
  click("timing-review");
  expect(get("timing-spendable-payment")).toHaveTextContent("₹0.00");
  expect(get("timing-gap")).toHaveTextContent("₹165.50");
  click("timing-available-unknown");
  click("timing-review");
  expect(get("timing-result")).toHaveAttribute("data-state", "needsCheck");
  absent("timing-gap");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("zero explicitly received and zero other money differ from blank; date changes require review anew", async () => {
  const app = await launch();
  await start("critique");
  knownOffer();
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  click("timing-toggle");
  write("timing-agreed", "250");
  click("timing-sameBatch");
  write("timing-nextSpendDay", "2028-07-20");
  click("timing-confirm-other");
  write("timing-other", "0");
  click("timing-review");
  expect(get("timing-result")).toHaveAttribute("data-state", "needsCheck");
  absent("timing-received-result");
  absent("timing-gap");
  click("timing-collection-none");
  click("timing-review");
  expect(get("timing-received-result")).toHaveTextContent("₹0.00");
  expect(get("timing-gap")).toHaveTextContent("₹215.50");
  write("timing-nextSpendDay", "2028-07-22");
  expect(get("timing-confirm-other")).not.toBeChecked();
  absent("timing-other");
  absent("timing-result");
  click("timing-review");
  expect(get("timing-result")).toHaveAttribute("data-state", "needsCheck");
  absent("timing-gap");
  click("timing-toggle");
  absent("timing-section");
  click("timing-toggle");
  expect(get("timing-agreed")).toHaveValue("");
  absent("timing-result");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("no-spend remains a normal journey and means unknown next cost, not fabricated zero", async () => {
  const app = await launch({ language: "te" });
  await start("operate");
  write("offer", "పాత బాగు ఎలా చేయాలో చూపుతాను");
  click("cash-noSpend");
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  absent("timing-section");
  click("timing-toggle");
  absent("timing-sameBatch");
  write("timing-agreed", "౨౫౦");
  click("timing-collection-none");
  click("timing-review");
  expect(get("timing-received-result")).toHaveTextContent("₹౦.౦౦");
  expect(get("timing-result")).toHaveAttribute("data-state", "needsCheck");
  absent("timing-required");
  absent("timing-gap");
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("stale timing actions captured on the actual route cannot review again after draft, tender or case changes", async () => {
  const actions: Array<(event: { type: "reviewTiming" | "closeTiming" }) => void> = [];
  const moduleName = "../features/founder_local_journey/receipt-cash-timing";
  vi.doMock("../features/founder_local_journey/receipt-cash-timing", async (original) => {
    const actual = await original<typeof import("../features/founder_local_journey/receipt-cash-timing")>();
    return {
      ...actual,
      ReceiptCashTiming: (props: Parameters<typeof actual.ReceiptCashTiming>[0]) => {
        actions.push(props.onAction);
        return <actual.ReceiptCashTiming {...props} />;
      },
    };
  });
  try {
    const app = await launch();
    await start("operate");
    openPartialTiming();
    typePartialTiming();
    const beforeDraftEdit = actions.at(-1)!;
    write("timing-other", "49.99");
    act(() => beforeDraftEdit({ type: "reviewTiming" }));
    absent("timing-result");
    click("timing-review");
    expect(get("timing-gap")).toHaveTextContent("₹65.51");
    const beforeOutcome = actions.at(-1)!;
    const oldOutcome = get("receipt").getAttribute("data-outcome-revision");
    click("timing-edit-outcome");
    absent("receipt");
    click("payment-unpaid");
    click("next-receipt");
    expect(get("receipt")).not.toHaveAttribute("data-outcome-revision", oldOutcome);
    click("timing-toggle");
    act(() => beforeOutcome({ type: "closeTiming" }));
    expect(get("timing-section")).toBeVisible();
    expect(get("timing-agreed")).toHaveValue("");
    const beforeCaseEdit = actions.at(-1)!;
    click("edit");
    expect(get("offer")).toHaveValue("Cycle brake adjust cheyyali");
    click("review-offer");
    click("begin-practice");
    click("handover-handedOver");
    click("payment-partial");
    click("next-receipt");
    click("timing-toggle");
    act(() => beforeCaseEdit({ type: "reviewTiming" }));
    absent("timing-result");
    expect(get("timing-agreed")).toHaveValue("");
    expect(app.fetcher).not.toHaveBeenCalled();
  } finally {
    vi.doUnmock(moduleName);
  }
});

test("timing details never reach storage or network and clear on document hide", async () => {
  const reads = vi.spyOn(Storage.prototype, "getItem");
  const saves = vi.spyOn(Storage.prototype, "setItem");
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
  const app = await launch();
  await start("operate");
  openPartialTiming();
  typePartialTiming();
  click("timing-review");
  expect(get("timing-gap")).toBeVisible();
  write("timing-agreed", "Private Contact Marker");
  expect(get("timing-agreed")).toHaveValue("");
  expect(get("timing-issue")).toBeVisible();
  expect(get("route")).not.toHaveTextContent("Private Contact Marker");
  absent("timing-result");
  expect(app.fetcher).not.toHaveBeenCalled();
  expect(xhr).not.toHaveBeenCalled();
  expect(reads).not.toHaveBeenCalled();
  expect(saves).not.toHaveBeenCalled();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  absent("timing-section");
  absent("receipt");
  expect(get("adult")).toBeVisible();
});

function openSmallerFromShortfall() {
  openPartialTiming();
  absent("alternative-open");
  typePartialTiming();
  click("timing-review");
  click("alternative-open");
}
function fillSmaller(cost = "139.75", funds = true, count = "1", available = "40", each = "20") {
  write("alternative-quantity", count);
  write("alternative-availableMinutes", available);
  write("alternative-minutesPerUnit", each);
  write("alternative-lotUpfront", cost);
  click("alternative-confirmLotUpfront");
  if (funds) click("alternative-confirmSameDaySpendable");
}

test("an intentionally reviewed exact smaller lot starts fresh without copying the old receipt or prorating", async () => {
  const app = await launch();
  await start("operate");
  openSmallerFromShortfall();
  const prior = get("receipt").getAttribute("data-case-revision");
  fillSmaller("139.75", false);
  click("alternative-review");
  expect(get("alternative-result")).toHaveAttribute("data-state", "needsCheck");
  absent("alternative-start");
  click("alternative-confirmSameDaySpendable");
  click("alternative-review");
  expect(get("alternative-result")).toHaveAttribute("data-binding", "neither");
  expect(get("alternative-cost")).toHaveTextContent("₹139.75");
  expect(get("alternative-capacity")).toHaveTextContent("2");
  expect(get("scenario-cash")).toHaveTextContent("₹215.50");
  expect(get("timing-due-result")).toHaveTextContent("₹200.00");
  click("alternative-start");
  absent("receipt");
  absent("timing-section");
  absent("alternative-section");
  absent("payment-partial");
  expect(get("accepted")).not.toHaveAttribute("data-case-revision", prior);
  expect(get("accepted-quantity")).toHaveTextContent("1 · repair");
  expect(get("scenario-cash")).toHaveTextContent("₹139.75");
  expect(get("scenario-cash")).not.toHaveTextContent("₹107.75");
  expect(get("authored-offer")).toHaveTextContent("Cycle brake adjust cheyyali");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  expect(get("receipt")).not.toHaveAttribute("data-case-revision", prior);
  expect(get("rehearsal-outcome")).toHaveTextContent("Still unpaid");
  expect(get("rehearsal-outcome")).not.toHaveTextContent("Paid only part");
  click("timing-toggle");
  expect(get("timing-agreed")).toHaveValue("");
  absent("timing-due-result");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("smaller-lot exact time and cash constraints, explicit zero vs unknown, and wait retain the original receipt", async () => {
  const app = await launch({ language: "hi" });
  await start("operate");
  openSmallerFromShortfall();
  const earlier = get("receipt").getAttribute("data-case-revision");
  fillSmaller("१५०.०१", true, "१", "०", "२०");
  click("alternative-review");
  expect(get("alternative-result")).toHaveAttribute("data-binding", "both");
  expect(get("alternative-gap")).toHaveTextContent("₹०.०१");
  absent("alternative-start");
  write("alternative-availableMinutes", "२०");
  click("alternative-review");
  expect(get("alternative-result")).toHaveAttribute("data-binding", "cash");
  write("alternative-lotUpfront", "");
  expect(get("alternative-confirmLotUpfront")).not.toBeChecked();
  click("alternative-review");
  expect(get("alternative-result")).toHaveAttribute("data-state", "needsCheck");
  absent("alternative-gap");
  write("alternative-lotUpfront", "०");
  click("alternative-confirmLotUpfront");
  click("alternative-confirmSameDaySpendable");
  click("alternative-review");
  expect(get("alternative-result")).toHaveAttribute("data-binding", "neither");
  expect(get("alternative-cost")).toHaveTextContent("₹०.००");
  absent("alternative-gap");
  click("alternative-wait");
  absent("alternative-section");
  expect(get("receipt")).toHaveAttribute("data-case-revision", earlier);
  expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
  expect(get("timing-due-result")).toHaveTextContent("₹२००.००");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("stale smaller-lot callbacks cannot restart an edited, cancelled or retimed receipt", async () => {
  const handlers: Array<(action: { type: "startAlternative" | "reviewAlternative" }) => void> = [];
  vi.doMock("../features/founder_local_journey/receipt-smaller-batch", async original => {
    const actual = await original<typeof import("../features/founder_local_journey/receipt-smaller-batch")>();
    return { ...actual, ReceiptSmallerBatch: (props: Parameters<typeof actual.ReceiptSmallerBatch>[0]) => {
      handlers.push(props.onAction);
      return <actual.ReceiptSmallerBatch {...props} />;
    } };
  });
  try {
    await launch();
    await start("operate");
    openSmallerFromShortfall();
    fillSmaller();
    click("alternative-review");
    const prior = handlers.at(-1)!;
    write("alternative-lotUpfront", "144");
    act(() => prior({ type: "startAlternative" }));
    absent("alternative-start");
    expect(get("receipt")).toBeVisible();
    click("alternative-cancel");
    click("alternative-open");
    expect(get("alternative-quantity")).toHaveValue("");
    act(() => prior({ type: "reviewAlternative" }));
    absent("alternative-result");
    fillSmaller();
    click("alternative-review");
    const afterNewReview = handlers.at(-1)!;
    write("timing-outstandingDueDay", "2028-07-19");
    absent("alternative-section");
    click("timing-review");
    click("alternative-open");
    act(() => afterNewReview({ type: "startAlternative" }));
    absent("alternative-start");
    expect(get("receipt")).toBeVisible();
    expect(get("alternative-quantity")).toHaveValue("");
  } finally {
    vi.doUnmock("../features/founder_local_journey/receipt-smaller-batch");
  }
});

test("a Telugu smaller-batch draft rejects private paste and is cleared with the session without sending or saving", async () => {
  const writes = vi.spyOn(Storage.prototype, "setItem");
  const app = await launch({ language: "te" });
  await start("operate");
  openSmallerFromShortfall();
  expect(get("alternative-section")).toHaveAccessibleName("ఇంకా తక్కువగా చేసి చూద్దాం");
  write("alternative-lotUpfront", "Hidden Private Marker");
  expect(get("alternative-lotUpfront")).toHaveValue("");
  expect(get("alternative-issue")).toBeVisible();
  expect(get("route")).not.toHaveTextContent("Hidden Private Marker");
  click("alternative-review");
  absent("alternative-result");
  expect(app.fetcher).not.toHaveBeenCalled();
  expect(writes).not.toHaveBeenCalled();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  absent("alternative-section");
  absent("receipt");
  expect(get("adult")).toBeVisible();
});

test("dated funds can justify one smaller rehearsal, but never become its undated balance or gap", async () => {
  const app = await launch();
  await start("operate");
  openPartialTiming();
  typePartialTiming();
  write("timing-nextSpendDay", "2034-07-08");
  click("timing-available-yes");
  click("timing-confirm-other");
  write("timing-other", "111");
  click("timing-review");
  expect(get("timing-gap")).toHaveTextContent("₹4.50");
  click("alternative-open");
  fillSmaller("209.00");
  click("alternative-review");
  expect(get("alternative-gap")).toHaveTextContent("₹0.00");
  click("alternative-start");
  expect(get("constraint")).toHaveTextContent("2034-07-08");
  expect(get("scenario-cash")).toHaveTextContent("₹209.00");
  expect(get("reviewed-day")).toHaveAttribute("data-status", "unknown");
  expect(get("cash-availability-unknown")).toBeVisible();
  expect(get("accepted")).not.toHaveTextContent("₹211.00");
  absent("shortfall");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  expect(get("constraint")).toHaveTextContent("2034-07-08");
  expect(get("accepted")).not.toHaveTextContent("₹211.00");
  absent("shortfall");
  click("timing-toggle");
  expect(get("timing-agreed")).toHaveValue("");
  absent("timing-gap");
  click("edit");
  click("review-offer");
  expect(get("constraint")).not.toHaveTextContent("2034-07-08");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  absent("shortfall");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("discovery with a blank offer can review a private unknown, hypothesis, or first-hand basis without acting", async () => {
  const app = await launch({ language: "te" });
  await start("discover");
  absent("buyer-panel");
  write("skill", "bag zip మార్చగలను");
  click("buyer-open");
  expect(get("buyer-panel")).toHaveAccessibleName("కొనేవాళ్లకు ఏం కావాలో చూడండి (కావాలంటే)");
  expect(get("buyer-panel").querySelectorAll("input,textarea")).toHaveLength(0);
  click("buyer-review");
  expect(get("buyer-result")).toHaveAttribute("data-check", "noticeOneRepeatedTask");
  expect(get("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
  click("buyer-hypothesis");
  absent("buyer-result");
  click("buyer-review");
  expect(get("buyer-result")).toHaveAttribute("data-check", "compareTwoUsesOfSameAbility");
  click("buyer-observed");
  expect(get("buyer-review")).toBeDisabled();
  absent("buyer-result");
  click("buyer-repeatedQuestion");
  click("buyer-review");
  expect(get("buyer-result")).toHaveAttribute("data-basis", "founderObserved");
  expect(get("buyer-result")).toHaveAttribute("data-check", "compareOneAbilityToRepeatedQuestion");
  expect(get("route")).toHaveTextContent("వాళ్లు కొంటారని దీంతో ఖాయం కాదు");
  expect(get("offer")).toHaveValue("");
  expect(get("skill")).toHaveValue("bag zip మార్చగలను");
  absent("receipt");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("optional reviewed buyer check enters the same exact case review without changing cost, capacity or later receipt", async () => {
  const app = await launch();
  await start("critique");
  knownOffer();
  click("buyer-open");
  click("buyer-observed");
  click("buyer-existingWorkaround");
  click("buyer-review");
  expect(get("buyer-result")).toHaveAttribute("data-check", "compareIdeaAgainstObservedWorkaround");
  click("review-offer");
  expect(get("buyer-result")).toHaveAttribute("data-basis", "founderObserved");
  expect(get("buyer-result")).toHaveTextContent("not proof that people will buy");
  expect(get("scenario-cash")).toHaveTextContent("₹215.50");
  expect(get("accepted-capacity")).toHaveAttribute("data-capacity", "3");
  expect(get("accepted")).toHaveAttribute("data-evidence", "noneAdmitted");
  click("begin-practice");
  absent("buyer-result");
  click("handover-handedOver");
  click("payment-partial");
  click("next-receipt");
  absent("buyer-result");
  expect(get("rehearsal-outcome")).toHaveTextContent("Paid only part");
  click("timing-toggle");
  expect(get("timing-agreed")).toHaveValue("");
  expect(get("scenario-cash")).toHaveTextContent("₹215.50");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("independent capacity edits retain only the unreviewed basis; activity, selling role and offer edit/undo retire it", async () => {
  await launch({ language: "hi" });
  await start("discover");
  knownOffer();
  write("skill", "repair kar sakta hoon");
  click("buyer-open");
  click("buyer-observed");
  click("buyer-directFeedback");
  click("buyer-review");
  expect(get("buyer-result")).toHaveAttribute("data-check", "compareOneAbilityToObservedConcern");
  write("availableMinutes", "61");
  absent("buyer-result");
  expect(get("buyer-directFeedback")).toHaveAttribute("aria-pressed", "true");
  click("buyer-review");
  expect(get("buyer-result")).toHaveAttribute("data-basis", "founderObserved");
  write("sell", "Practice town C");
  write("sell", "Practice town B");
  absent("buyer-result");
  absent("buyer-directFeedback");
  expect(get("buyer-unknown")).toHaveAttribute("aria-pressed", "true");
  expect(get("offer")).toHaveValue("Cycle brake adjust cheyyali");
  expect(get("work")).toHaveValue("Practice town A");
  expect(get("unitCost")).toHaveValue("95.25");
  expect(get("availableMinutes")).toHaveValue("61");
  click("buyer-hypothesis");
  click("buyer-review");
  write("skill", "motor repair");
  write("skill", "repair kar sakta hoon");
  absent("buyer-result");
  expect(get("buyer-unknown")).toHaveAttribute("aria-pressed", "true");
  click("buyer-hypothesis");
  click("buyer-review");
  write("offer", "Bike chain check");
  write("offer", "Cycle brake adjust cheyyali");
  absent("buyer-result");
  expect(get("buyer-unknown")).toHaveAttribute("aria-pressed", "true");
});

test("a stale buyer action after a scope edit cannot revive new output; close and hide clear the optional choice", async () => {
  const callbacks: Array<(action: { type: "reviewBuyer" }) => void> = [];
  vi.doMock("../features/founder_local_journey/buyer-basis-panel", async original => {
    const actual = await original<typeof import("../features/founder_local_journey/buyer-basis-panel")>();
    return { ...actual, BuyerBasisPanel: (props: Parameters<typeof actual.BuyerBasisPanel>[0]) => {
      callbacks.push(props.onAction);
      return <actual.BuyerBasisPanel {...props} />;
    } };
  });
  try {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const app = await launch();
    await start("operate");
    knownOffer();
    click("buyer-open");
    click("buyer-hypothesis");
    click("buyer-review");
    expect(get("buyer-result")).toHaveAttribute("data-check", "rehearseOneSmallChangePrivately");
    const old = callbacks.at(-1)!;
    write("sell", "Practice town C");
    write("sell", "Practice town B");
    act(() => old({ type: "reviewBuyer" }));
    absent("buyer-result");
    click("buyer-close");
    absent("buyer-panel");
    click("buyer-open");
    expect(get("buyer-unknown")).toHaveAttribute("aria-pressed", "true");
    click("buyer-review");
    expect(get("buyer-result")).toHaveAttribute("data-check", "replayMostRecentRelevantStep");
    expect(app.fetcher).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    absent("buyer-result");
    absent("buyer-panel");
    expect(get("adult")).toBeVisible();
  } finally {
    vi.doUnmock("../features/founder_local_journey/buyer-basis-panel");
  }
});

test("the optional seller check never resolves a named area or changes reviewed Buyer and cash", async () => {
  const app = await launch();
  await start("critique");
  knownOffer();
  absent("seller-check-open");
  click("buyer-open");
  click("buyer-hypothesis");
  click("buyer-review");
  click("review-offer");
  const rev = get("accepted").getAttribute("data-case-revision");
  absent("seller-check-panel");
  click("seller-check-open");
  expect(get("seller-check-panel")).toHaveAttribute("data-status", "noVerifiedPrice");
  expect(get("seller-check-panel")).toHaveAttribute("data-scope", "marketUnresolved");
  expect(get("seller-check-status")).toHaveFocus();
  expect(get("seller-check-question")).toHaveTextContent("exact market and trading day");
  expect(get("seller-check-basis")).toHaveTextContent("trading date, not the date it was posted");
  expect(get("seller-check-panel")).not.toHaveTextContent("Practice town B");
  expect(get("seller-check-panel")).not.toHaveTextContent(/₹|215.50/);
  expect(get("seller-check-panel").querySelectorAll("a,input,textarea")).toHaveLength(0);
  expect(get("buyer-result")).toHaveAttribute("data-basis", "founderHypothesis");
  expect(get("scenario-cash")).toHaveTextContent("₹215.50");
  expect(get("accepted")).toHaveAttribute("data-case-revision", rev);
  absent("seller-check-no-spend");
  click("seller-check-close");
  absent("seller-check-panel");
  expect(get("seller-check-open")).toHaveFocus();
  expect(get("accepted")).toHaveAttribute("data-case-revision", rev);
  click("begin-practice");
  absent("seller-check-open");
  expect(get("scenario-cash")).toHaveTextContent("₹215.50");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("Telugu checks the unknown selling area rather than all other roles and can choose no-spend", async () => {
  const app = await launch({ language: "te" });
  await start("operate");
  write("offer", "ఒక క్లిప్ ఎలా పనిచేస్తుందో చూపుతాను");
  fireEvent.click(get("scope").querySelector("summary")!);
  write("work", "Other work area");
  write("source", "Other source area");
  write("deliver", "Other delivery area");
  click("review-offer");
  click("seller-check-open");
  expect(get("seller-check-panel")).toHaveAttribute("data-scope", "areaUnknown");
  expect(get("seller-check-question")).toHaveTextContent("మీరు ఏ ప్రాంతంలో అమ్మాలనుకుంటున్నారు?");
  expect(get("seller-check-panel")).not.toHaveTextContent(/Other|₹/);
  absent("seller-check-basis");
  absent("no-spend");
  click("seller-check-no-spend");
  absent("seller-check-panel");
  expect(get("offer")).toHaveValue("ఒక క్లిప్ ఎలా పనిచేస్తుందో చూపుతాను");
  expect(get("cash-noSpend")).toHaveAttribute("aria-pressed", "true");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  expect(get("begin-practice")).toBeVisible();
  absent("seller-check-panel");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("Hindi seller eligibility distinguishes explicitly not applicable from an unresolved area", async () => {
  const app = await launch({ language: "hi" });
  await start("operate");
  write("offer", "साइकिल की घंटी ठीक करके दिखाऊँ");
  fireEvent.click(get("scope").querySelector("summary")!);
  write("work", "Workshop practice area");
  click("sell-not-applicable");
  click("review-offer");
  expect(get("reviewed-sell")).toHaveAttribute("data-status", "notApplicable");
  absent("seller-check-open");
  expect(get("no-spend")).toBeVisible();
  click("edit");
  fireEvent.click(get("scope").querySelector("summary")!);
  click("sell-reset");
  write("sell", "Selling practice area");
  click("review-offer");
  click("seller-check-open");
  expect(get("seller-check-status")).toHaveTextContent("यहाँ बेचने का कोई भाव पक्का नहीं है");
  expect(get("seller-check-basis")).toHaveTextContent("सौदे की तारीख देखें, रिपोर्ट डालने की नहीं");
  expect(get("seller-check-panel")).not.toHaveTextContent("Selling practice area");
  click("seller-check-close");
  absent("seller-check-panel");
  expect(app.fetcher).not.toHaveBeenCalled();
});

test("captured seller commands cannot act after cancel, back, edit/undo or a later review", async () => {
  const handlers: Array<(action: "closeSellerCheck" | "sellerCheckNoSpend") => void> = [];
  vi.doMock("../features/founder_local_journey/seller-evidence-check", async original => {
    const actual = await original<typeof import("../features/founder_local_journey/seller-evidence-check")>();
    return { ...actual, SellerEvidenceCheck: (props: Parameters<typeof actual.SellerEvidenceCheck>[0]) => {
      if (props.open) handlers.push(props.onAction);
      return <actual.SellerEvidenceCheck {...props} />;
    } };
  });
  try {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const app = await launch();
    await start("operate");
    write("offer", "Fictional bicycle bell correction");
    write("sell", "Practice area A");
    click("review-offer");
    click("seller-check-open");
    const old = handlers.at(-1)!;
    click("seller-check-close");
    click("seller-check-open");
    act(() => old("sellerCheckNoSpend"));
    act(() => old("closeSellerCheck"));
    expect(get("seller-check-panel")).toBeVisible();
    const back = handlers.at(-1)!;
    click("edit");
    write("sell", "Practice area B");
    write("sell", "Practice area A");
    click("review-offer");
    absent("seller-check-panel");
    click("seller-check-open");
    act(() => back("sellerCheckNoSpend"));
    expect(get("seller-check-panel")).toBeVisible();
    expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
    expect(app.fetcher).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    absent("seller-check-panel");
    expect(get("adult")).toBeVisible();
  } finally {
    vi.doUnmock("../features/founder_local_journey/seller-evidence-check");
  }
});
