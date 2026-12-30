import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { formatPaise } from "../founder_canvas/model";

const originalReviewDay = "2031-05-04";
const dayD = "2031-05-06";
const dayDPlus2 = "2031-05-08";
const oldAmount = 24_000;
const oldDatedCash = 26_000;
const freshAmount = 33_000;
const freshCash = 28_000;
const freshGap = 5_000;

const startUrl = window.location.href;
const appointment = {
  offer: "Repair cloth bags",
  unit: "bag",
  work: "Example work area",
  sell: "Example selling area",
  deliver: "Example delivery area",
};
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const amount = (paise: number) => formatPaise(paise, "en");
const futureAction = "draft-next-batch";

function retain(part: string, kind: "click" | "submit" = "click") {
  const input = get(part), node = kind === "submit" ? input.closest("form") : input;
  if (!node) throw Error("No original action " + part);
  const k = Object.keys(node).find(x => x.startsWith("__reactProps$"));
  const handler = k && Reflect.get(node, k)?.[kind === "submit" ? "onSubmit" : "onClick"];
  if (typeof handler !== "function") throw Error("No committed action " + part);
  return () => handler({ preventDefault() {} });
}

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  window.history.replaceState(null, "", startUrl);
});

async function owner() {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetch = vi.fn().mockRejectedValue(Error("Fixture must remain offline"));
  vi.stubGlobal("fetch", fetch);
  const writes = vi.spyOn(Storage.prototype, "setItem");
  window.history.replaceState(null, "", "/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App initialLanguage="en" />);
  await screen.findByTestId("private-founder-start", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("private-founder-language-en"));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult"); click("mode-operate");
  for (const [field, value] of Object.entries(appointment)) write(field, value);
  write("quantity", "3"); write("availableMinutes", "80"); write("minutesPerUnit", "20");
  write("asOf", originalReviewDay);
  click("cash-estimate"); write("unitCost", "65"); click("terms-noOther"); write("businessCash", "310");
  click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  return () => { expect(fetch).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled(); };
}

function completeCost(total: number, cap: string, cash: string, open = true) {
  if (open) click("cycle-toggle");
  for (const field of ["namedPurchase", "otherInputs", "buyerSide", "otherUpfront"])
    fireEvent.change(get("cycle-" + field + "-basis"), { target: { value: "notApplicable" } });
  fireEvent.change(get("cycle-paidWork-basis"), { target: { value: "wholeCycle" } });
  write("cycle-paidWork-amount", String(total / 100)); write("cycle-cap", cap);
  if (cash !== "") write("cycle-cash", cash);
  click("cycle-coverage"); click("cycle-review");
}

function finishPartial() {
  click("begin-practice"); click("handover-handedOver"); click("payment-partial"); click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
}

function reviewSameCost(onDay: string, heldPaise: number) {
  click("dated-cycle-toggle"); click("dated-cycle-same-cycle"); write("dated-cycle-day", onDay);
  click("dated-cycle-confirm-funds"); write("dated-cycle-funds", String(heldPaise / 100)); click("dated-cycle-review");
}

async function priorItemizedReceipt() {
  const noIO = await owner();
  // These current-cycle and older legacy balances deliberately differ from
  // the separate, date-D cash in the existing same-cost branch.
  completeCost(oldAmount, "300", "265");
  expect(get("cycle-total")).toHaveTextContent(amount(oldAmount));
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  finishPartial();
  return noIO;
}

test("baseline: the unchanged three-unit ₹240 cost uses only the explicit date-D ₹260, never practice payment", async () => {
  const noIO = await priorItemizedReceipt();
  const receipt = get("receipt"), caseRevision = receipt.getAttribute("data-case-revision"), outcome = receipt.getAttribute("data-outcome-revision");
  expect(find("timing-toggle")).toBeNull();
  reviewSameCost(dayD, oldDatedCash);
  expect(get("dated-cycle-required")).toHaveTextContent(amount(oldAmount));
  expect(get("dated-cycle-counted")).toHaveTextContent(amount(oldDatedCash));
  expect(get("dated-cycle-gap")).toHaveTextContent(amount(0));
  expect(get("dated-cycle-result")).toHaveAttribute("data-state", "cycleReviewed");
  expect(receipt).toHaveAttribute("data-case-revision", caseRevision);
  expect(receipt).toHaveAttribute("data-outcome-revision", outcome);
  expect(receipt).toHaveAttribute("data-reason", "collectionOpen");
  expect(get("dated-cycle-result")).not.toHaveTextContent(amount(26_500));
  noIO();
});

test("baseline: Hide retires a retained same-cost review and preserves only the fictional receipt, not its cash inputs", async () => {
  const noIO = await priorItemizedReceipt();
  reviewSameCost(dayD, oldDatedCash);
  const oldDateReview = retain("dated-cycle-review", "submit");
  const outcome = get("receipt").getAttribute("data-outcome-revision");
  click("amounts-visibility");
  expect(find("dated-cycle-result")).toBeNull();
  expect(get("route").innerHTML).not.toContain(dayD);
  click("amounts-visibility");
  act(oldDateReview);
  expect(find("dated-cycle-result")).toBeNull();
  expect(find("dated-cycle-toggle")).toBeNull();
  expect(get("receipt")).toHaveAttribute("data-outcome-revision", outcome);
  expect(get("rehearsal-outcome")).toBeVisible();
  noIO();
});

test.each(["cancelled", "paper", "legacy"] as const)("baseline: %s does not gain itemized next-batch authority", async lane => {
  const noIO = await owner();
  if (lane !== "legacy") completeCost(oldAmount, "300", "265");
  if (lane === "paper") {
    click("no-spend"); click("review-offer"); click("begin-practice");
    expect(get("cycle-paper-step")).toBeVisible();
    expect(find("receipt")).toBeNull();
  } else if (lane === "cancelled") {
    click("begin-practice"); click("handover-buyerCancelled"); click("next-receipt");
    expect(get("receipt")).toHaveAttribute("data-reason", "buyerCancelled");
  } else {
    finishPartial();
    expect(get("timing-toggle")).toBeVisible();
  }
  expect(find("dated-cycle-toggle")).toBeNull();
  expect(find(futureAction)).toBeNull();
  noIO();
});

// NEW CONTRACT. These two cases were skipped in the earlier test-only freeze.
// They execute against the actual private App here. The date and new lot
// must be founder-authored, without repricing or rolling old cash forward.
//
// Scope: current returning-owner case/display/estimate/outcome; preserve only
// deliberate offer/unit/role reuse. No copied sale/tender/outcome/stock/customer,
// old quotes, limits, cash, dated-timing result or spending authority. No new or
// changed receipt, real transaction, message, record or provider access.
test("explicit next batch is a new four-unit date-D+2 draft, ₹330 cost and unknown cash until fresh ₹280 gives ₹50 gap", async () => {
  const noIO = await priorItemizedReceipt();
  reviewSameCost(dayD, oldDatedCash);
  const oldReceipt = get("receipt"), oldCase = oldReceipt.getAttribute("data-case-revision"),
    oldOutcome = oldReceipt.getAttribute("data-outcome-revision");
  const oldDraftNextBatch = retain(futureAction);
  const oldDateReview = retain("dated-cycle-review", "submit");
  click(futureAction);
  expect(get("next-batch-scope")).toBeVisible();
  expect(get("receipt")).toBe(oldReceipt);
  expect(find("offer")).toBeNull();
  expect(get("next-batch-keep-offer")).not.toBeChecked();
  click("next-batch-keep-offer");
  click("next-batch-cancel");
  expect(get("receipt")).toBe(oldReceipt);
  expect(get("dated-cycle-counted")).toHaveTextContent(amount(oldDatedCash));
  click(futureAction);
  expect(get("next-batch-keep-offer")).not.toBeChecked();
  click("next-batch-keep-offer");
  click("next-batch-keep-work"); click("next-batch-keep-sell");
  const confirm = retain("next-batch-confirm"), oldContinue = retain("choose-try");
  act(() => { confirm(); oldContinue(); oldDateReview(); });

  expect(find("receipt")).toBeNull();
  expect(find("dated-cycle-result")).toBeNull();
  expect(find("handover-handedOver")).toBeNull();
  expect(find("payment-partial")).toBeNull();
  expect(oldReceipt).toHaveAttribute("data-outcome-revision", oldOutcome);
  expect(get("offer")).toHaveValue(appointment.offer);
  expect(get("unit")).toHaveValue(appointment.unit);
  expect(get("work")).toHaveValue(appointment.work);
  expect(get("sell")).toHaveValue(appointment.sell);
  expect(get("deliver")).toHaveValue("");
  expect(get("next-batch-history")).toHaveTextContent("Previous fictional practice only");
  expect(get("next-batch-history")).not.toHaveTextContent(dayD);
  expect(get("quantity")).toHaveValue("");
  expect(get("asOf")).toHaveValue("");
  expect(get("cash-unknown")).toHaveAttribute("aria-pressed", "true");
  expect(find("businessCash")).toBeNull();

  write("quantity", "4");
  click("review-offer");
  expect(find("accepted")).toBeNull();
  write("asOf", dayDPlus2);
  write("availableMinutes", "100"); write("minutesPerUnit", "20");
  act(() => { oldDraftNextBatch(); oldDateReview(); });
  expect(get("quantity")).toHaveValue("4");
  expect(get("asOf")).toHaveValue(dayDPlus2);
  click("review-offer");
  expect(get("accepted")).not.toHaveAttribute("data-case-revision", oldCase);
  expect(get("reviewed-day")).toHaveTextContent(dayDPlus2);

  click("cycle-toggle");
  expect(get("cycle-cash")).toHaveValue("");
  expect(get("cycle-cap")).toHaveValue("");
  expect(get("cycle-paidWork-basis")).toHaveValue("unknown");
  expect(get("recovery-unit-price")).toHaveValue("");
  expect(get("recovery-paid-units")).toHaveValue("");
  completeCost(freshAmount, "400", "", false);
  expect(get("cycle-total")).toHaveTextContent(amount(freshAmount));
  expect(get("cycle-authority")).toHaveAttribute("data-status", "needLimits");
  expect(find("cycle-cash-gap")).toBeNull();
  expect(find("begin-practice")).toBeNull();

  write("cycle-cash", String(freshCash / 100)); click("cycle-review");
  expect(get("cycle-cash-gap")).toHaveTextContent(amount(freshGap));
  expect(get("cycle-authority")).toHaveAttribute("data-status", "overCash");
  expect(find("begin-practice")).toBeNull();
  expect(find("receipt")).toBeNull();

  write("cycle-cash", "400"); click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "salesUnknown");
  expect(find("begin-practice")).toBeNull();
  write("recovery-unit-price", "100"); write("recovery-paid-units", "4"); click("cycle-review");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  expect(get("begin-practice")).toBeVisible();
  expect(find("receipt")).toBeNull();
  noIO();
});

test("an old next-batch action cannot create a draft across Hide/reveal or a new case", async () => {
  const noIO = await priorItemizedReceipt();
  const oldAction = retain(futureAction);
  click(futureAction); click("next-batch-keep-offer");
  const oldConfirm = retain("next-batch-confirm");
  const outcome = get("receipt").getAttribute("data-outcome-revision");
  click("amounts-visibility"); act(() => { oldAction(); oldConfirm(); });
  expect(find("offer")).toBeNull();
  click("amounts-visibility"); act(() => { oldAction(); oldConfirm(); });
  expect(get("receipt")).toHaveAttribute("data-outcome-revision", outcome);
  expect(find("offer")).toBeNull();
  click("edit"); write("quantity", "2"); write("offer", "Repair a canvas strap");
  act(() => { oldAction(); oldConfirm(); });
  expect(get("offer")).toHaveValue("Repair a canvas strap");
  expect(find("receipt")).toBeNull();
  noIO();
});
