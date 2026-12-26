import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "./index";
import { formatPaise } from "../../i18n/localNumbers";

const id = (part: string) => "local-founder-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const find = (part: string) => screen.queryByTestId(id(part));
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales = ["en", "te", "hi"] as const;
type Locale = typeof locales[number];
afterEach(cleanup);

function receipt() {
  click("adult");
  click("mode-operate");
  write("offer", "Fictional repair rehearsal");
  write("unit", "basket");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  for (const field of ["work", "sell", "deliver"]) write(field, "Fictional " + field + " area");
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "450");
  write("businessCash", "1100");
  click("terms-noOther");
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  click("timing-toggle");
}
function timing(locale: Locale, other: string) {
  write("timing-agreed", "700");
  click("timing-collection-none");
  write("timing-outstandingDueDay", "2028-07-22");
  click("timing-sameBatch");
  write("timing-nextSpendDay", "2028-07-20");
  click("timing-confirm-other");
  write("timing-other", native(locale, other));
}
function native(locale: Locale, value: string) {
  const zero = locale === "te" ? 0x0c66 : locale === "hi" ? 0x0966 : 48;
  return value.replace(/[0-9]/gu, digit => String.fromCharCode(zero + Number(digit)));
}
function retain(part: string): () => void {
  const submit = part === "timing-review";
  const node = submit ? get(part).closest("form")! : get(part);
  const key = Object.keys(node).find(value => value.startsWith("__reactProps$"));
  const callback = key && Reflect.get(node, key)?.[submit ? "onSubmit" : "onClick"];
  if (typeof callback !== "function") throw new Error("Expected a mounted control " + part);
  return submit ? () => callback({ preventDefault: vi.fn() }) : callback;
}
function held(reason: string) {
  expect(get("receipt")).toHaveAttribute("data-reason", reason);
  expect(find("choose-try")).not.toBeInTheDocument();
  expect(find("choose-keepRunning")).not.toBeInTheDocument();
  expect(get("choose-pause")).toBeVisible();
  expect(get("choose-revise")).toBeVisible();
}

test.each(locales.flatMap(locale => (["close", "edit"] as const).map(operation => ({ locale, operation }))))(
  "$locale / $operation: a reviewed next-batch gap cannot be dismissed into permission to repeat", ({ locale, operation }) => {
    render(<FounderLocalJourney initialLocale={locale} onExit={vi.fn()} />);
    receipt();
    const original = get("receipt");
    const outcome = get("rehearsal-outcome").textContent;
    const revision = original.getAttribute("data-outcome-revision");
    const cash = get("scenario-cash").textContent;
    timing(locale, "650");
    const preGapTry = retain("choose-try"), preGapKeep = retain("choose-keepRunning");
    act(() => { retain("timing-review")(); preGapTry(); preGapKeep(); });
    expect(get("timing-gap")).toHaveTextContent(formatPaise(25_000, locale));
    expect(original).not.toHaveAttribute("data-chosen");
    held("nextBatchCashShort");
    const previousReview = retain("timing-review");
    if (operation === "close") click("timing-toggle");
    else write("timing-other", native(locale, "900"));
    expect(find("timing-result")).not.toBeInTheDocument();
    act(() => { previousReview(); preGapKeep(); });
    held("cashTimingReviewRequired");
    expect(get("receipt")).toBe(original);
    expect(original).toHaveAttribute("data-outcome-revision", revision);
    expect(get("rehearsal-outcome").textContent).toBe(outcome);
    expect(get("scenario-cash").textContent).toBe(cash);
    click("choose-pause");
    expect(original).toHaveAttribute("data-chosen", "pause");
    click("choose-revise");
    expect(original).toHaveAttribute("data-chosen", "revise");

    if (operation === "close") {
      click("timing-toggle");
      click("timing-review");
      expect(get("timing-result")).toHaveAttribute("data-state", "needsCheck");
      held("cashTimingReviewRequired");
      timing(locale, "900");
    }
    write("timing-agreed", "0");
    click("timing-review");
    expect(get("timing-result")).toHaveAttribute("data-state", "invalid");
    held("cashTimingReviewRequired");
    write("timing-agreed", "700");
    expect(get("timing-other")).toHaveValue(native(locale, "900"));
    held("cashTimingReviewRequired");

    click("timing-review");
    expect(get("timing-gap")).toHaveTextContent(formatPaise(0, locale));
    expect(original).toHaveAttribute("data-reason", "collectionOpen");
    expect(get("rehearsal-outcome").textContent).toBe(outcome);
    click("choose-try");
    expect(original).toHaveAttribute("data-chosen", "try");
    click("choose-keepRunning");
    expect(original).toHaveAttribute("data-chosen", "keepRunning");
  }
);

test("no earlier gap: an open draft and a reviewed zero leave repeat controls available after close", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={vi.fn()} />);
  receipt();
  click("timing-toggle");
  expect(get("choose-try")).toBeVisible();
  click("timing-toggle");
  timing("en", "900");
  click("timing-review");
  expect(get("timing-gap")).toHaveTextContent(formatPaise(0, "en"));
  click("timing-toggle");
  expect(get("choose-keepRunning")).toBeVisible();
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
});


test.each(locales.flatMap(locale => (["direct", "close/reopen"] as const).map(entry => ({ locale, entry }))))(
  "$locale / $entry: reviewing the unchanged handover cannot dismiss a confirmed cash gap", ({ locale, entry }) => {
    render(<FounderLocalJourney initialLocale={locale} onExit={vi.fn()} />);
    receipt();
    const outcome = get("rehearsal-outcome").textContent;
    const original = get("receipt");
    const planRev = original.getAttribute("data-case-revision");
    const outcomeRev = original.getAttribute("data-outcome-revision");
    timing(locale, "650");
    const oldKeepRunning = retain("choose-keepRunning");
    click("timing-review");
    held("nextBatchCashShort");
    if (entry === "close/reopen") {
      click("timing-toggle");
      click("timing-toggle");
    }
    const oldTimingEdit = retain("timing-edit-outcome");
    act(oldTimingEdit);
    expect(find("receipt")).not.toBeInTheDocument();
    expect(get("handover-handedOver")).toHaveAttribute("aria-pressed", "true");
    expect(get("payment-unpaid")).toHaveAttribute("aria-pressed", "true");
    click("next-receipt");
    expect(get("receipt")).toHaveAttribute("data-case-revision", planRev);
    expect(get("receipt")).not.toHaveAttribute("data-outcome-revision", outcomeRev);
    expect(get("rehearsal-outcome").textContent).toBe(outcome);
    expect(find("timing-gap")).not.toBeInTheDocument();
    act(() => { oldTimingEdit(); oldKeepRunning(); });
    held("cashTimingReviewRequired");
    click("choose-pause");
    expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
    click("choose-revise");
    expect(get("receipt")).toHaveAttribute("data-chosen", "revise");
    click("timing-toggle");
    timing(locale, "900");
    held("cashTimingReviewRequired");
    click("timing-review");
    expect(get("timing-gap")).toHaveTextContent(formatPaise(0, locale));
    expect(get("choose-try")).toBeVisible();
    expect(get("choose-keepRunning")).toBeVisible();
  }
);

test("deliberately changing the handover can close as cancelled without inheriting the old cash hold", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={vi.fn()} />);
  receipt();
  timing("en", "650");
  click("timing-review");
  held("nextBatchCashShort");
  click("timing-edit-outcome");
  click("handover-buyerCancelled");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "buyerCancelled");
  expect(find("timing-toggle")).not.toBeInTheDocument();
  expect(find("choose-try")).not.toBeInTheDocument();
  expect(find("choose-keepRunning")).not.toBeInTheDocument();
  click("choose-pause");
  expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
});
