import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "./index";
import { createFixtureQuotePort, localFixtureQuotePort, type FixtureQuoteRecord } from "./procurement-quote-port";
import { checkReviewedPurchase, confirmPurchase, type ConfirmedPurchase } from "./reviewed-cost-line";
import { formatPaise } from "../../i18n/localNumbers";

const day = "2031-05-04";
const scope = { item: "Fictional wrapping", spec: "Test grade C", unit: "carton", delivery: "Synthetic delivery area" };
const amount = (text: string) => ({ text, locale: "en" as const });
const record = (): FixtureQuoteRecord => ({
  state: "reviewed", permission: "approvedForReuse", role: "purchaseDelivery",
  sourceRef: "fixture-paper", releaseRef: "fixture-release", recordRevision: 4,
  asOf: day, reviewedOn: "2031-05-03", reviewBy: "2031-05-12",
  quoteScope: { ...scope, quantity: amount("3") },
  terms: { issued: "2031-05-01", validThrough: "2031-05-10", basis: "perUnit", price: amount("80"),
    tax: { mode: "additional", amount: amount("12") }, freight: { mode: "additional", amount: amount("8") } },
});
const req = () => confirmPurchase({ intent: "critique", caseRevision: 8, displayRevision: 0, asOf: day,
  reviewIdentity: {}, plannedQuantity: 2, capacity: 3, resourceHold: false,
  cash: { reportedPaise: 30000, assumedTotalPaise: null, noSpend: false } },
{ ...scope, quantity: "3" }, "en") as ConfirmedPurchase;

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test("fixture only: immutable scoped records, monotonic observed-day expiry, withdrawal, conflicts and forgery fail closed", () => {
  const authored = record();
  const port = createFixtureQuotePort([authored], day), watcher = vi.fn();
  const stop = port.subscribe(watcher);
  const request = req();
  expect(localFixtureQuotePort({ ...port })).toBeUndefined();
  const original = checkReviewedPurchase(request, port.read);
  expect(original).toMatchObject({ status: "comparable", landedPaise: 26000 });
  Object.assign(authored.terms.price, { text: "1" });
  expect(checkReviewedPurchase(request, port.read)).toEqual(original);
  expect(checkReviewedPurchase(req(), createFixtureQuotePort([record(), record()], day).read).status).toBe("unknown");
  expect(createFixtureQuotePort([record()], "2031-05-02").read(request)).toBeUndefined();
  expect(() => createFixtureQuotePort([{ ...record(), sourceRef: "real-unapproved" }], day)).toThrow();
  expect(port.advanceObservedDay("2031-05-10")).toBe(true);
  expect(checkReviewedPurchase(request, port.read).status).toBe("comparable");
  expect(port.advanceObservedDay("2031-05-11")).toBe(true);
  expect(checkReviewedPurchase(request, port.read).status).toBe("unknown");
  expect(port.advanceObservedDay(day)).toBe(false);
  expect(checkReviewedPurchase(request, port.read).status).toBe("unknown");
  expect(watcher).toHaveBeenCalledTimes(2);
  stop(); port.withdraw("fixture-paper");
  expect(watcher).toHaveBeenCalledTimes(2);
  const withdrawn = createFixtureQuotePort([record()], day);
  withdrawn.withdraw("fixture-paper");
  expect(withdrawn.read(request)).toBeUndefined();
  expect(checkReviewedPurchase(req(), withdrawn.read).status).toBe("unknown");
});

const get = (s: string) => screen.getByTestId("local-founder-" + s);
const find = (s: string) => screen.queryByTestId("local-founder-" + s);
const click = (s: string) => fireEvent.click(get(s));
const write = (s: string, value: string) => fireEvent.change(get(s), { target: { value } });
const choose = (field: string, value: string) => write("cycle-" + field + "-basis", value);

async function mount(port: ReturnType<typeof createFixtureQuotePort>, cap: string) {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(Error("Network forbidden in paper practice"));
  const writes = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale="en" adultConfirmed fixtureQuotes={port} onExit={() => {}} />);
  click("mode-operate");
  write("offer", "A fictional shoe repair");
  write("unit", "repair");
  fireEvent.click(get("scope").querySelector("summary")!);
  write("work", "Fictional workshop");
  write("sell", "Different market");
  write("asOf", day);
  write("quantity", "2"); write("availableMinutes", "60"); write("minutesPerUnit", "20");
  click("cash-estimate"); write("unitCost", "95"); write("fixedCost", "25"); write("businessCash", "400");
  click("terms-complete"); click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  click("purchase-toggle");
  for (const [k,v] of Object.entries(scope)) write("purchase-" + k, v);
  write("purchase-quantity", "3"); click("purchase-review");
  expect(get("purchase-line")).toHaveTextContent("Fictional local quote");
  click("purchase-use"); click("cycle-toggle"); click("cycle-replace-quote");
  for (const field of ["otherInputs", "paidWork", "buyerSide", "otherUpfront"]) choose(field, "notApplicable");
  // This unrelated, founder-entered fee survives source-driven retirement.
  choose("paidWork", "wholeCycle"); write("cycle-paidWork-charge", "paidHelp"); write("cycle-paidWork-amount", "25");
  write("cycle-cap", cap); write("cycle-cash", "400");
  click("cycle-coverage"); click("cycle-review");
  expect(get("cycle-total")).toHaveTextContent(formatPaise(28500, "en"));
  expect(get("decision-basis-source-status")).toHaveAttribute("data-status", "fixtureCurrent");
  expect(get("decision-basis-evidence")).toHaveAttribute("data-grade", "noneAdmitted");
  return () => { expect(fetch).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled(); };
}

test.each(["withdrawal", "expiry"] as const)("open over-cap quote-backed review retires on %s while independent rows and offer survive", async action => {
  const port = createFixtureQuotePort([record()], day);
  const noIO = await mount(port, "280");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "overCap");
  click("customer-open"); click("customer-hypothesis-repeatNeed"); write("customer-price", "90");
  click("customer-review-question"); click("customer-finding-observedNotAtPrice"); click("customer-review-finding");
  expect(get("customer-result")).toHaveAttribute("data-evidence", "noneAdmitted");
  act(() => { if (action === "withdrawal") port.withdraw("fixture-paper"); else port.advanceObservedDay("2031-05-11"); });
  expect(find("purchase-line")).not.toBeInTheDocument();
  expect(find("cycle-total")).not.toBeInTheDocument();
  expect(get("cycle-namedPurchase-basis")).toHaveValue("unknown");
  expect(get("cycle-paidWork-amount")).toHaveValue("25");
  expect(get("authored-offer")).toHaveTextContent("A fictional shoe repair");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(get("decision-basis-source-status")).toHaveAttribute("data-status", "fixtureRetired");
  expect(get("source-retired-buyer-note")).toHaveTextContent("Your earlier buyer note");
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("purchase-review");
  expect(find("purchase-line")).not.toBeInTheDocument();
  noIO();
});

test("owner entry requires the current explicit adult mode and cannot be reused after Clear", () => {
  const open = vi.fn();
  render(<FounderLocalJourney initialLocale="en" adultConfirmed onOpenOwner={open} onExit={() => {}} />);
  const button = screen.getByTestId("blueprint-owner-entry");
  const reactProps = Object.keys(button).find(k => k.startsWith("__reactProps$"))!;
  const old = Reflect.get(button, reactProps).onClick as () => void;
  fireEvent.click(get("clear"));
  expect(screen.queryByTestId("blueprint-owner-entry")).not.toBeInTheDocument();
  act(old);
  expect(open).not.toHaveBeenCalled();
  click("not-adult");
  expect(screen.queryByTestId("blueprint-owner-entry")).not.toBeInTheDocument();
});

test("receipt cost authority retires on withdrawal without inventing a new payment or clearing the offer", async () => {
  const port = createFixtureQuotePort([record()], day);
  const noIO = await mount(port, "300");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
  click("begin-practice"); click("handover-handedOver"); click("payment-unpaid"); click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "collectionOpen");
  expect(get("decision-basis-outcome")).toHaveAttribute("data-grade", "unsettled");
  act(() => port.withdraw("fixture-paper"));
  expect(get("decision-basis-source-status")).toHaveAttribute("data-status", "fixtureRetired");
  expect(get("decision-basis-outcome")).toHaveAttribute("data-grade", "unsettled");
  expect(get("receipt")).toHaveAttribute("data-suggested", "revise");
  expect(find("choose-keepRunning")).not.toBeInTheDocument();
  expect(find("dated-cycle-toggle")).not.toBeInTheDocument();
  expect(get("authored-offer")).toHaveTextContent("A fictional shoe repair");
  noIO();
});
