import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import { formatPaise } from "../../i18n/localNumbers";
import FounderLocalJourney from "./index";
import { paymentDaysCopy } from "./two-payment-days-copy";

afterEach(cleanup);
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const second = (part: string) => "second-day-" + part;
const locales: CanvasLocale[] = ["te", "hi", "en"];
const firstDay = "2028-07-20", dueDay = "2028-07-22", laterDay = "2028-07-24";

function enterUnpaidTiming() {
  click("adult");
  click("mode-operate");
  write("offer", "Fictional paper practice");
  write("unit", "basket");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  for (const key of ["work", "sell", "deliver"]) write(key, "Fictional " + key + " area");
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "450");
  click("terms-noOther");
  write("businessCash", "1100");
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver");
  click("payment-unpaid");
  click("next-receipt");
  click("timing-toggle");
  write("timing-agreed", "700");
  click("timing-collection-none");
  write("timing-outstandingDueDay", dueDay);
  click("timing-sameBatch");
  write("timing-nextSpendDay", firstDay);
  click("timing-confirm-other");
  write("timing-other", "1100");
}

function fillSecond(opening = "1100", later = "450") {
  click(second("toggle"));
  write(second("opening"), opening);
  write(second("later"), later);
  write(second("laterDay"), laterDay);
  click(second("confirm"));
  click(second("review"));
}

test.each(locales)("%s: actual typed practice route checks the later gap without counting money owed", locale => {
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enterUnpaidTiming();
  expect(find(second("toggle"))).not.toBeInTheDocument();
  click("timing-review");
  const c = paymentDaysCopy[locale];
  expect(get("timing-gap")).toHaveTextContent(formatPaise(0, locale));
  expect(get("timing-result")).toHaveTextContent(dueDay);
  expect(screen.getByRole("button", { name: c.open })).toBe(get(second("toggle")));
  const native = { te: ["౧౧౦౦", "౪౫౦"], hi: ["११००", "४५०"], en: ["1100", "450"] }[locale];
  fillSecond(native[0], native[1]);
  expect(get(second("result"))).toHaveAttribute("data-state", "reviewed");
  expect(get(second("first-cost"))).toHaveTextContent(firstDay);
  expect(get(second("first-cost"))).toHaveTextContent(formatPaise(90_000, locale));
  expect(get(second("first-gap"))).toHaveTextContent(laterDay);
  expect(get(second("first-gap"))).toHaveTextContent(formatPaise(25_000, locale));
  expect(get(second("peak-gap"))).toHaveTextContent(formatPaise(25_000, locale));
  expect(get("timing-gap")).toHaveTextContent(formatPaise(0, locale));
  expect(within(get(second("form"))).getAllByRole("button")).toHaveLength(1);
});

test("editing, reopening and switching a parent date withdraw the distinct scenario output and attestation", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterUnpaidTiming();
  click("timing-review");
  fillSecond();
  write(second("laterDay"), firstDay);
  expect(find(second("result"))).not.toBeInTheDocument();
  expect(get(second("confirm"))).not.toBeChecked();
  click(second("review"));
  expect(get(second("laterDay"))).toHaveAttribute("aria-invalid", "true");
  expect(get(second("result"))).toHaveTextContent(paymentDaysCopy.en.invalid.order);
  expect(find(second("peak-gap"))).not.toBeInTheDocument();
  click(second("toggle"));
  expect(find(second("form"))).not.toBeInTheDocument();
  click(second("toggle"));
  expect(get(second("opening"))).toHaveValue("");
  write("timing-nextSpendDay", "2028-07-21");
  expect(find(second("toggle"))).not.toBeInTheDocument();
  click("timing-confirm-other");
  write("timing-other", "1100");
  click("timing-review");
  click(second("toggle"));
  expect(get(second("opening"))).toHaveValue("");
  expect(get(second("first-cost"))).toHaveTextContent("2028-07-21");
  expect(find(second("result"))).not.toBeInTheDocument();
  click("timing-edit-outcome");
  expect(find(second("toggle"))).not.toBeInTheDocument();
});

test("clearing on pagehide discards the sandbox scenario, not just its rendered result", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterUnpaidTiming();
  click("timing-review");
  fillSecond("1349.99", "450");
  expect(get(second("peak-gap"))).toHaveTextContent("₹0.01");
  fireEvent(window, new Event("pagehide"));
  expect(find(second("toggle"))).not.toBeInTheDocument();
  enterUnpaidTiming();
  click("timing-review");
  click(second("toggle"));
  expect(get(second("opening"))).toHaveValue("");
  expect(find(second("result"))).not.toBeInTheDocument();
});

test("Hide discards the second-day draft and gap and requires a new current review without changing the handover", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterUnpaidTiming();
  click("timing-review");
  fillSecond("1087.37", "453.31");
  expect(get(second("peak-gap"))).toHaveTextContent("₹265.94");
  const originalOutcome = get("rehearsal-outcome").textContent ?? "";
  const originalRevision = get("receipt").getAttribute("data-outcome-revision");
  click("amounts-visibility");
  const masked = get("route").outerHTML;
  for (const marker of ["1087.37", "453.31", "265.94", laterDay, "₹"]) expect(masked).not.toContain(marker);
  expect(get("route").querySelector("input, textarea, select")).toBeNull();
  expect(find(second("toggle"))).not.toBeInTheDocument();
  expect(get("masked-outcome")).toHaveTextContent(originalOutcome);
  click("amounts-visibility");
  expect(get("receipt")).toHaveAttribute("data-outcome-revision", originalRevision);
  expect(get("rehearsal-outcome")).toHaveTextContent(originalOutcome);
  expect(find(second("toggle"))).not.toBeInTheDocument();
  click("timing-review");
  click(second("toggle"));
  expect(get(second("opening"))).toHaveValue("");
  expect(get(second("later"))).toHaveValue("");
  expect(get(second("laterDay"))).toHaveValue("");
  expect(get(second("confirm"))).not.toBeChecked();
  expect(find(second("result"))).not.toBeInTheDocument();
});

test("explicit Clear or leaving the route cannot carry the second scenario into a new practice", () => {
  const mount = () => render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  const start = () => { enterUnpaidTiming(); click("timing-review"); };
  const mounted = mount();
  start();
  fillSecond();
  click("clear");
  expect(find(second("toggle"))).not.toBeInTheDocument();
  start();
  click(second("toggle"));
  expect(get(second("opening"))).toHaveValue("");
  expect(find(second("result"))).not.toBeInTheDocument();
  click(second("toggle"));
  fillSecond();
  mounted.unmount();
  mount();
  expect(find(second("toggle"))).not.toBeInTheDocument();
  start();
  click(second("toggle"));
  expect(get(second("opening"))).toHaveValue("");
  expect(get(second("later"))).toHaveValue("");
  expect(find(second("result"))).not.toBeInTheDocument();
});

// Capture callbacks from the rendered controls, rather than asking React to
// dispatch to the latest handler at the same DOM node.
function retain<T>(part: string, property: string): (event: T) => void {
  const node = get(second(part));
  const propsKey = Object.keys(node).find(candidate => candidate.startsWith("__reactProps$"));
  const props = propsKey && Reflect.get(node, propsKey);
  if (typeof props?.[property] !== "function") throw new Error("Expected mounted control: " + part + "." + property);
  return props[property];
}
const value = (text: string) => ({ currentTarget: { value: text } });
const attestation = (checked: boolean) => ({ currentTarget: { checked } });
const submitEvent = { preventDefault() {} };

test("callbacks from a previous draft cannot edit, attest, submit or reopen/close the current scenario", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterUnpaidTiming();
  click("timing-review");
  const oldOpen = retain("toggle", "onClick");
  fillSecond();
  const oldEdit = retain<ReturnType<typeof value>>("later", "onChange");
  const oldConfirm = retain<ReturnType<typeof attestation>>("confirm", "onChange");
  const oldSubmit = retain<typeof submitEvent>("form", "onSubmit");
  const oldClose = retain("toggle", "onClick");
  write(second("later"), "489.29");
  click(second("confirm"));
  act(() => {
    oldSubmit(submitEvent);
    oldEdit(value("900"));
    oldConfirm(attestation(false));
    oldClose(undefined);
    oldOpen(undefined);
  });
  expect(get(second("later"))).toHaveValue("489.29");
  expect(get(second("confirm"))).toBeChecked();
  expect(find(second("result"))).not.toBeInTheDocument();
  click(second("review"));
  expect(get(second("peak-gap"))).toHaveTextContent("₹289.29");
  click(second("toggle"));
  click(second("toggle"));
  act(() => { oldClose(undefined); oldOpen(undefined); oldSubmit(submitEvent); });
  expect(get(second("later"))).toHaveValue("");
  expect(find(second("result"))).not.toBeInTheDocument();
});

test("a first edit in one React batch retires queued controls from its pre-edit draft", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterUnpaidTiming();
  click("timing-review");
  fillSecond();
  const edit = retain<ReturnType<typeof value>>("later", "onChange");
  const date = retain<ReturnType<typeof value>>("laterDay", "onChange");
  const confirm = retain<ReturnType<typeof attestation>>("confirm", "onChange");
  const submit = retain<typeof submitEvent>("form", "onSubmit");
  const close = retain("toggle", "onClick");
  act(() => {
    edit(value("489.29"));
    date(value("2028-07-29"));
    confirm(attestation(true));
    submit(submitEvent);
    close(undefined);
  });
  expect(get(second("later"))).toHaveValue("489.29");
  expect(get(second("laterDay"))).toHaveValue(laterDay);
  expect(get(second("confirm"))).not.toBeChecked();
  expect(find(second("result"))).not.toBeInTheDocument();
  click(second("confirm"));
  click(second("review"));
  expect(get(second("peak-gap"))).toHaveTextContent("₹289.29");
});
