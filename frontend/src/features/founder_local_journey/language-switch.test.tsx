import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "./index";
import { languageSwitchCopy } from "./language-switch-copy";

const id = (name: string) => "local-founder-" + name;
const get = (name: string) => screen.getByTestId(id(name));
const find = (name: string) => screen.queryByTestId(id(name));
const click = (name: string) => fireEvent.click(get(name));
const write = (name: string, value: string) => fireEvent.change(get(name), { target: { value } });
const prompt = "language-switch";
const stay = "language-switch-stay";
const confirm = "language-switch-clear";

afterEach(cleanup);

function readProp(name: string, prop: "onClick" | "onChange") {
  const element = get(name);
  const key = Object.keys(element).find(name => name.startsWith("__reactProps$"));
  const callback = key && Reflect.get(element, key)?.[prop];
  if (typeof callback !== "function") throw Error("Missing " + prop + " for " + name);
  return callback;
}
const retain = (name: string): (() => void) => readProp(name, "onClick");
const retainEdit = (name: string): ((event: { currentTarget: { value: string } }) => void) => readProp(name, "onChange");
const enter = () => { click("adult"); click("mode-discover"); };
const lang = (locale: string) => expect(get("route")).toHaveAttribute("lang", locale);

test("unchanged language does nothing and no-work practice stays one tap", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={vi.fn()} />);
  click("language-en");
  lang("en");
  expect(find(prompt)).not.toBeInTheDocument();
  click("language-hi");
  lang("hi");
  expect(get("adult")).toBeVisible();
  enter();
  write("offer", "Brief paper trial");
  write("offer", "");
  click("language-te");
  lang("te");
  expect(get("adult")).toBeVisible();
  expect(find(prompt)).not.toBeInTheDocument();
});

const examples = [
  { from: "en", to: "hi", skill: "Nenu cycle bell repair chestanu", offer: "Paper strap trial Hyderabad", digits: "345.67" },
  { from: "te", to: "en", skill: "నేను సంచి కుట్టగలను", offer: "సంచి మరమ్మతు paper practice", digits: "౩౪౫.౬౭" },
  { from: "hi", to: "te", skill: "Main पुरानी थैली सिल सकती हूँ", offer: "बैग की ज़िप का अभ्यास", digits: "३४५.६७" },
] as const;

test.each(examples)("$from: Stay keeps literal data and real choices; consent clears without transfer", ({ from, to, skill, offer, digits }) => {
  render(<FounderLocalJourney initialLocale={from} onExit={vi.fn()} />);
  enter();
  const answers = { skill, offer, unit: "job", sell: "Warangal", asOf: "2031-04-06",
    quantity: "2", availableMinutes: "40", minutesPerUnit: "12" };
  for (const [field, answer] of Object.entries(answers)) write(field, answer);
  click("deliver-not-applicable");
  click("selling-channel-marketplace");
  click("resource-unsure");
  click("hypothesis-none");
  click("cash-estimate");
  click("terms-noOther");
  write("unitCost", digits);
  write("businessCash", digits);
  click("language-" + from);
  expect(find(prompt)).not.toBeInTheDocument();
  click("language-" + to);
  lang(from);
  const c = languageSwitchCopy[from];
  const decision = screen.getByRole("group", { name: c.title });
  expect(decision).toBe(get(prompt));
  expect(decision).toHaveAccessibleDescription(c.notice);
  expect(decision.querySelector("span")).toHaveAttribute("lang", to);
  expect(within(decision).getByRole("button", { name: c.stay })).toHaveFocus();
  for (const value of [offer, skill, digits]) expect(decision).not.toHaveTextContent(value);
  const obsoleteConfirm = retain(confirm);
  click(stay);
  lang(from);
  expect(get("language-" + to)).toHaveFocus();
  expect(find(prompt)).not.toBeInTheDocument();
  act(obsoleteConfirm);
  for (const [field, answer] of Object.entries(answers)) expect(get(field)).toHaveValue(answer);
  expect(get("unitCost")).toHaveValue(digits);
  expect(get("businessCash")).toHaveValue(digits);
  for (const answer of ["selling-channel-marketplace", "resource-unsure", "hypothesis-none", "cash-estimate", "terms-noOther"])
    expect(get(answer)).toHaveAttribute("aria-pressed", "true");
  expect(find("deliver")).not.toBeInTheDocument();
  expect(get("deliver-reset")).toBeInTheDocument();
  click("language-" + to);
  click(confirm);
  lang(to);
  expect(get("adult")).toBeVisible();
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  expect(find(prompt)).not.toBeInTheDocument();
  enter();
  for (const field of Object.keys(answers)) expect(get(field)).toHaveValue("");
  expect(get("cash-unknown")).toHaveAttribute("aria-pressed", "true");
  expect(find("unitCost")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
});

test("an opening sentence and pending route survive Stay and never seed another locale", () => {
  render(<FounderLocalJourney initialLocale="hi" onExit={vi.fn()} />);
  click("adult");
  const literal = "Loan vaddu; मेरी योजना अभी तय नहीं है";
  write("opening-line", literal);
  click("mode-discover");
  click("language-te");
  expect(get("opening-line")).toHaveValue(literal);
  expect(get("mode-discover")).toHaveAttribute("aria-pressed", "true");
  click(stay);
  expect(get("opening-line")).toHaveValue(literal);
  expect(get("opening-line-continue")).toBeVisible();
  click("language-te");
  click(confirm);
  lang("te");
  click("adult");
  expect(get("opening-line")).toHaveValue("");
  expect(find("opening-line-continue")).not.toBeInTheDocument();
});

test("retargeting and Stay retire older callbacks in one batch; only fresh confirm can clear", () => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  enter();
  write("offer", "Example bag strap");
  click("language-hi");
  const firstConfirm = retain(confirm), firstStay = retain(stay), retarget = retain("language-te");
  act(() => { retarget(); firstConfirm(); firstStay(); });
  lang("en");
  expect(get(prompt).querySelector("span")).toHaveAttribute("lang", "te");
  act(() => { retain(stay)(); retain(confirm)(); });
  expect(find(prompt)).not.toBeInTheDocument();
  lang("en");
  expect(get("offer")).toHaveValue("Example bag strap");
  click("language-te");
  const freshConfirm = retain(confirm), oldExit = retain("exit");
  act(() => { freshConfirm(); oldExit(); });
  lang("te");
  expect(exit).not.toHaveBeenCalled();
  expect(get("adult")).toBeVisible();
  click("exit");
  expect(exit).toHaveBeenCalledOnce();
});

test("same-batch edits outrank old pristine Switch and old destructive Confirm", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={vi.fn()} />);
  enter();
  const oldPristine = retain("language-hi"), firstEdit = retainEdit("offer");
  act(() => { firstEdit({ currentTarget: { value: "First paper option" } }); oldPristine(); });
  expect(get("offer")).toHaveValue("First paper option");
  expect(find(prompt)).not.toBeInTheDocument();
  lang("en");
  click("language-hi");
  const oldConfirm = retain(confirm), edit = retainEdit("offer");
  act(() => { edit({ currentTarget: { value: "Updated paper option" } }); oldConfirm(); });
  expect(get("offer")).toHaveValue("Updated paper option");
  expect(find(prompt)).not.toBeInTheDocument();
  lang("en");
  click("language-hi");
  click(confirm);
  lang("hi");
});

test("Hide invalidates consent; generic masked decision discloses no draft and Stay never reveals", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={vi.fn()} />);
  enter();
  write("offer", "Private strap rehearsal");
  click("cash-estimate");
  write("unitCost", "763.42");
  click("language-hi");
  const obsoleteConfirm = retain(confirm), oldStay = retain(stay), hide = retain("amounts-visibility");
  act(() => { hide(); obsoleteConfirm(); oldStay(); });
  lang("en");
  expect(find(prompt)).not.toBeInTheDocument();
  expect(find("offer")).not.toBeInTheDocument();
  click("language-hi");
  expect(get(prompt)).toBeVisible();
  expect(get("route").outerHTML).not.toMatch(/Private strap rehearsal|763\.42/u);
  click(stay);
  expect(find("offer")).not.toBeInTheDocument();
  click("language-hi");
  const maskedConfirm = retain(confirm);
  act(() => { retain("amounts-visibility")(); maskedConfirm(); });
  lang("en");
  expect(find(prompt)).not.toBeInTheDocument();
  expect(get("offer")).toHaveValue("Private strap rehearsal");
  expect(get("unitCost")).toHaveValue("763.42");
  act(obsoleteConfirm);
  lang("en");
  click("amounts-visibility");
  click("language-hi");
  click(confirm);
  lang("hi");
  expect(get("adult")).toBeVisible();
  enter();
  expect(get("offer")).toHaveValue("");
});

test.each(["clear", "exit", "pagehide"] as const)("%s defeats a retained old confirmation in the same batch", operation => {
  const exit = vi.fn();
  const view = render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  enter();
  write("offer", "Fictional zip repair");
  click("language-hi");
  const obsolete = retain(confirm);
  const invalidate = operation === "pagehide" ? () => fireEvent(window, new Event("pagehide")) : retain(operation);
  act(() => { invalidate(); obsolete(); });
  lang("en");
  expect(get("adult")).toBeVisible();
  expect(find(prompt)).not.toBeInTheDocument();
  expect(exit).toHaveBeenCalledTimes(operation === "exit" ? 1 : 0);
  view.unmount();
  act(obsolete);
  expect(exit).toHaveBeenCalledTimes(operation === "exit" ? 1 : 0);
});

test("Stay preserves nested day-two practice work, and a newer local-only edit voids the old decision", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={vi.fn()} />);
  click("adult");
  click("mode-operate");
  write("offer", "Fictional paper basket");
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
  write("timing-outstandingDueDay", "2028-07-22");
  click("timing-sameBatch");
  write("timing-nextSpendDay", "2028-07-20");
  click("timing-confirm-other");
  write("timing-other", "1100");
  click("timing-review");
  click("second-day-toggle");
  write("second-day-opening", "1100");
  write("second-day-later", "450");
  write("second-day-laterDay", "2028-07-24");
  click("second-day-confirm");
  click("second-day-review");
  const observed = get("second-day-result").textContent;
  click("language-hi");
  click(stay);
  expect(get("second-day-opening")).toHaveValue("1100");
  expect(get("second-day-later")).toHaveValue("450");
  expect(get("second-day-laterDay")).toHaveValue("2028-07-24");
  expect(get("second-day-confirm")).toBeChecked();
  expect(get("second-day-result").textContent).toBe(observed);
  click("language-hi");
  const obsolete = retain(confirm);
  act(() => { write("second-day-later", "489.29"); obsolete(); });
  lang("en");
  expect(find(prompt)).not.toBeInTheDocument();
  expect(get("second-day-later")).toHaveValue("489.29");
  expect(get("second-day-confirm")).not.toBeChecked();
  click("language-hi");
  click(confirm);
  lang("hi");
  expect(get("adult")).toBeVisible();
  expect(find("second-day-later")).not.toBeInTheDocument();
});
