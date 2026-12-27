import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, orders: vi.fn(), inventory: vi.fn(), actions: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Synthetic session required"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("No service authority in this suite");
  }]));
  return { ...original, apiClient: {
    ...blocked, listOrders: fx.orders, getDailyActions: fx.actions, listInventory: fx.inventory,
    listConsents: async () => ({ consents: [] }), getUdhaarSummary: async () => ({ entries: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.writes };
});
const noop = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-line-check-token", founderId: "synthetic-line-check-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false, ENABLE_UDHAAR: true, ENABLE_STOREFRONT: false },
    domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: noop, setTheme: noop, setSilentMode: noop, toggleSilentMode: noop, setSlowVoice: noop,
    toggleSlowVoice: noop, setPracticeMode: noop, togglePracticeMode: noop, setHideAmounts: noop, toggleHideAmounts: noop,
    lockNow: noop, unlockSession: noop, setSessionFromAuth: noop, setSessionFromQaReset: noop,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: noop, setInactivityTimeoutSec: noop, setSliceFlags: noop, ...overrides,
  };
}
const day = "2032-02-29", other = "2032-03-01";
function order(id: string, customer_label: string, scheduled_for: string | null = day, status = "confirmed",
  record_version = 1, items: unknown[] = [{ name: "Finished sample", unit: "pieces", qty: 5 }]) {
  return {
    id, customer_label, scheduled_for, status, record_version, unit_label: "spools",
    advance_paid_inr: "7.00", amount_paid_inr: "26.50", udhaar_due_inr: "8.25", total_amount_inr: "34.75",
    items,
  };
}
const fixtures = [
  order("same-day", "MATCHED_TODAY", day, "confirmed", 3, [
    { name: "Finished sample", unit: "pieces", qty: 5 },
    { name: "Finished sample", unit: "bundles", qty: 9 },
    { name: "Other line", unit: "pieces", qty: 11 },
  ]),
  order("second-order", "ANOTHER_ORDER_SAME_DAY", day, "confirmed", 2, [
    { name: "Finished sample", unit: "pieces", qty: 12 },
  ]),
  order("other-day", "MATCHED_OTHER_DAY", other, "confirmed", 4, [
    { name: "Finished sample", unit: "pieces", qty: 7 },
  ]),
  order("missing-day", "MISSING_DATE", null), order("invalid", "UNCLEAR_DATE", "2032-02-30"),
  order("broken", "UNCLEAR_VERSION", day, "confirmed", 0),
  order("dupe", "DUPLICATE_ONE"), order("dupe", "DUPLICATE_TWO"),
  order("cancelled", "CANCELLED", day, "cancelled"), order("draft", "DRAFT", day, "draft"),
];
const get = (key: string) => screen.getByTestId("f04-day-" + key);
const absent = (key: string) => expect(screen.queryByTestId("f04-day-" + key)).not.toBeInTheDocument();
const click = (key: string) => fireEvent.click(get(key));
const change = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
function handler(node: HTMLElement, name: "onChange" | "onClick"): (e?: unknown) => void {
  const key = Object.keys(node).find(part => part.startsWith("__reactProps$"));
  if (!key) throw Error("Unable to capture current render props");
  return (node as unknown as Record<string, Record<string,(e?: unknown)=>void>>)[key][name];
}
async function app(s: SessionContextValue = session()) {
  fx.session = s;
  history.replaceState(null, "", "/#/f04");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  await screen.findByTestId("f04-flow");
  return (next: SessionContextValue) => act(async () => {
    fx.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
async function selectDate(date = day) {
  fireEvent.click(await screen.findByTestId("f04-day-open"));
  change("date", date);
}
const choose = (index = 0) => fireEvent.click(screen.getAllByTestId("f04-day-stock-select")[index]);
const count = (value: string) => change("stock-count", value);
function review(value: string) {
  count(value); click("stock-attest"); click("stock-review");
}
beforeEach(() => {
  vi.clearAllMocks();
  fx.orders.mockReset().mockResolvedValue(fixtures);
  fx.inventory.mockReset().mockResolvedValue([]);
  fx.actions.mockReset().mockResolvedValue([]);
  vi.stubGlobal("fetch", fx.fetch);
});
afterEach(() => {
  try {
    expect(fx.unexpected).not.toHaveBeenCalled();
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.writes).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    fx.session = null;
  }
});


test.each([
  ["en", "3", "5", "2"],
  ["te", "౩", "౫", "౨"],
  ["hi", "३", "५", "२"],
] as const)("actual %s: 5 explicit pieces less 3 counted, no other line, unit or data read joins", async (language, entered, required, gap) => {
  await app(session({ language, effectiveLanguage: language }));
  await selectDate();
  absent("stock-check");
  expect(screen.getAllByTestId("f04-day-stock-select")).toHaveLength(4);
  const before = [fx.orders.mock.calls.length, fx.inventory.mock.calls.length, fx.actions.mock.calls.length];
  choose();
  expect(get("stock-item").textContent).toBe("Finished sample");
  expect(get("stock-needed").textContent).toBe(required);
  expect(get("stock-check")).toHaveTextContent("pieces");
  expect(get("stock-check")).not.toHaveTextContent(/bundles|spools|ANOTHER_ORDER_SAME_DAY|Other line/);
  expect(get("stock-check").querySelector("time")).toHaveAttribute("datetime", day);
  expect(get("stock-count")).toHaveValue("");
  absent("stock-result");
  review(entered);
  expect(get("stock-counted").textContent).toBe(entered);
  expect(get("stock-gap").textContent).toBe(gap);
  expect(get("stock-result")).toHaveTextContent("pieces");
  expect(allReadCounts()).toEqual(before);
  expect(get("time")).toBeVisible();
  expect(screen.getByTestId("f04-stock-check")).toBeVisible();
  expect(screen.getByTestId("udhaar-tracker-card")).toBeVisible();
});
function allReadCounts() {
  return [fx.orders.mock.calls.length, fx.inventory.mock.calls.length, fx.actions.mock.calls.length];
}

test("legacy/malformed lines never borrow the order unit, infer a name or coerce a quantity; manual Stock is available", async () => {
  fx.orders.mockResolvedValueOnce([order("legacy", "Mixed lines", day, "confirmed", 3, [
    { item: "legacy only", qty: 5 },
    { name: "unit missing", qty: 5 },
    { name: "text number", unit: "pieces", qty: "5" },
    { name: "localized text number", unit: "pieces", qty: "५" },
    { name: "fraction", unit: "pieces", qty: 5.5 },
    { name: "nonpositive", unit: "pieces", qty: 0 },
    { name: "malformed unit", unit: " ", qty: 5 },
    { name: "exact stock", unit: "pairs", qty: 5 },
  ])]);
  await app();
  await selectDate();
  expect(screen.getAllByTestId("f04-day-stock-manual")).toHaveLength(7);
  expect(screen.getAllByTestId("f04-day-stock-select")).toHaveLength(1);
  choose();
  expect(get("stock-item")).toHaveTextContent("exact stock");
  expect(get("stock-check")).toHaveTextContent("pairs");
  expect(get("stock-check")).not.toHaveTextContent(/spools|legacy only|text number/);
  expect(screen.getByTestId("f04-stock-check")).toBeVisible();
  expect(fx.orders).toHaveBeenCalledTimes(1);
});

test("blank is unknown, known zero is exact, and a changed or unconfirmed count retires the result", async () => {
  await app(); await selectDate(); choose();
  click("stock-attest"); click("stock-review");
  expect(get("stock-clarify")).toHaveAttribute("data-reason", "missing");
  absent("stock-result");
  count("0"); click("stock-review");
  expect(get("stock-clarify")).toHaveAttribute("data-reason", "scope");
  click("stock-attest"); click("stock-review");
  expect(get("stock-counted")).toHaveTextContent("0");
  expect(get("stock-gap")).toHaveTextContent("5");
  count("3.5"); click("stock-attest"); click("stock-review");
  expect(get("stock-clarify")).toHaveAttribute("data-reason", "invalid");
  absent("stock-result");
  review("7");
  expect(get("stock-gap")).toHaveTextContent("0");
  expect(get("stock-result")).toHaveTextContent("No shortfall for this line");
  expect(get("stock-result")).toHaveTextContent("It does not reserve or update stock, change an order or plan a purchase");
});

test("same-turn line and date switches retire old actions and never combine even same named lines", async () => {
  await app(); await selectDate(); choose();
  change("time-prep", "60");
  count("3"); click("stock-attest");
  const staleReview = handler(get("stock-review"), "onClick");
  const oldClose = handler(get("stock-close"), "onClick");
  const toBundles = handler(screen.getAllByTestId("f04-day-stock-select")[1], "onClick");
  act(() => { toBundles(); staleReview(); oldClose(); });
  expect(get("stock-count")).toHaveValue("");
  expect(get("stock-check")).toHaveTextContent("bundles");
  expect(get("stock-needed")).toHaveTextContent("9");
  expect(get("time-prep")).toHaveValue("60");
  absent("stock-result");
  choose(3);
  expect(get("stock-needed")).toHaveTextContent("12");
  expect(get("stock-check")).toHaveTextContent("pieces");
  review("3"); expect(get("stock-gap")).toHaveTextContent("9");
  const oldChoose = handler(screen.getAllByTestId("f04-day-stock-select")[0], "onClick");
  const oldReview = handler(get("stock-review"), "onClick");
  const dateChange = handler(get("date"), "onChange");
  act(() => { dateChange({ currentTarget: { value: other } }); oldChoose(); oldReview(); });
  absent("stock-check");
  choose();
  expect(get("stock-needed")).toHaveTextContent("7");
  expect(get("stock-count")).toHaveValue("");
  expect(get("stock-check").querySelector("time")).toHaveAttribute("datetime", other);
  expect(fx.orders).toHaveBeenCalledTimes(1);
});

test("refresh, Hide and new owner retire finished-line selection; current record versions still work", async () => {
  const update = await app();
  await selectDate(); choose(); review("3");
  const old = handler(get("stock-review"), "onClick");
  const refresh = handler(screen.getByRole("button", { name: "Refresh orders" }), "onClick");
  fx.orders.mockResolvedValueOnce([order("same-day", "NEW_VERSION", day, "confirmed", 4, [
    { name: "Finished sample", unit: "pieces", qty: 8 },
  ])]);
  await act(async () => { refresh(); old(); });
  absent("date"); absent("stock-result");
  await selectDate(); choose();
  expect(get("stock-needed")).toHaveTextContent("8");
  expect(get("stock-count")).toHaveValue("");
  review("3");
  const beforeHide = handler(get("stock-review"), "onClick");
  await update(session({ hideAmounts: true }));
  act(() => beforeHide());
  expect(screen.queryByTestId("f04-flow")).toBeNull();
  absent("stock-check"); absent("stock-result");
  expect(fx.orders).toHaveBeenCalledTimes(2);
  expect(document.body).not.toHaveTextContent(/NEW_VERSION|Finished sample/);
  fx.orders.mockResolvedValueOnce([order("same-day", "REVEALED_VERSION", day, "confirmed", 5, [
    { name: "Finished sample", unit: "pieces", qty: 6 },
  ])]);
  await update(session());
  await selectDate();
  absent("stock-check");
  choose();
  expect(get("stock-needed")).toHaveTextContent("6");
  expect(get("stock-count")).toHaveValue("");
  act(() => beforeHide());
  absent("stock-result");
  expect(fx.orders).toHaveBeenCalledTimes(3);
  fx.orders.mockResolvedValueOnce([order("owner-two", "OTHER_OWNER")]);
  await update(session({ generation: 2, founderId: "fixture-owner-two", authToken: "fixture-token-two" }));
  await selectDate();
  act(() => { old(); beforeHide(); });
  absent("stock-check");
  choose(); review("3");
  expect(get("stock-gap")).toHaveTextContent("2");
  expect(fx.orders.mock.calls).toEqual([["synthetic-line-check-token"], ["synthetic-line-check-token"], ["synthetic-line-check-token"], ["fixture-token-two"]]);
});

test("a retained reviewer rejects a changed exact line and repeating the same selection never silently clears a draft", async () => {
  const line = { name: "Finished sample", unit: "pieces", qty: 5 };
  fx.orders.mockResolvedValueOnce([order("one", "Fixture row", day, "confirmed", 5, [line])]);
  const update = await app();
  await selectDate(); choose();
  count("3"); click("stock-attest");
  choose();
  expect(get("stock-count")).toHaveValue("3");
  const retained = handler(get("stock-review"), "onClick");
  line.qty = 9;
  act(() => retained());
  absent("stock-result");
  await update(session());
  absent("stock-check");
  expect(fx.orders).toHaveBeenCalledTimes(1);
});

test("a guest never sees a recorded line selector or reads owner orders", async () => {
  await app(session({ phase: "guest", founderId: null, authToken: null }));
  absent("open"); absent("stock-select"); absent("stock-check");
  expect(fx.orders).not.toHaveBeenCalled();
});

const planNode=(id:string)=>screen.getByTestId("line-time-"+id);
function timeInput(id:string,value:string){fireEvent.change(planNode(id),{target:{value}});}
function reviewTime(spare:string,each:string,setup:string){
  timeInput("spare",spare);timeInput("each",each);timeInput("setup",setup);
  fireEvent.click(planNode("confirm"));fireEvent.click(planNode("review"));
}
test.each([
  ["en","2","37","10","8","2","1"],
  ["te","౨","౩౭","౧౦","౮","౨","౧"],
  ["hi","२","३७","१०","८","२","१"],
] as const)("signed-in %s: an exact finished line shortage becomes a bounded handover option, not a change to an order",async(language,stock,spare,each,setup,extra,left)=>{
  await app(session({language,effectiveLanguage:language}));
  await selectDate();choose();review(stock);
  const reads=[fx.orders.mock.calls.length,fx.actions.mock.calls.length,fx.inventory.mock.calls.length];
  reviewTime(spare,each,setup);
  expect(planNode("result")).toHaveAttribute("data-path","split");
  expect(planNode("extra")).toHaveTextContent(extra);expect(planNode("left")).toHaveTextContent(left);
  fireEvent.click(planNode("ask"));expect(planNode("next")).toBeVisible();
  fireEvent.click(planNode("keep"));expect(screen.queryByTestId("line-time-next")).toBeNull();
  expect(planNode("kept")).toBeVisible();expect(get("stock-needed")).toBeVisible();
  expect([fx.orders.mock.calls.length,fx.actions.mock.calls.length,fx.inventory.mock.calls.length]).toEqual(reads);
});
test("exact boundary fits, setup-only overrun with no stock gives later, missing/zero rate never creates an answer",async()=>{
  await app();await selectDate();choose();review("0");reviewTime("51","10","1");
  expect(planNode("result")).toHaveAttribute("data-path","fits");
  expect(planNode("extra")).toHaveTextContent("5");expect(planNode("left")).toHaveTextContent("0");
  timeInput("spare","0");fireEvent.click(planNode("review"));expect(planNode("unknown")).toBeVisible();
  expect(screen.queryByTestId("line-time-result")).toBeNull();
  fireEvent.click(planNode("confirm"));fireEvent.click(planNode("review"));
  expect(planNode("result")).toHaveAttribute("data-path","later");
  timeInput("each","0");fireEvent.click(planNode("confirm"));fireEvent.click(planNode("review"));expect(planNode("unknown")).toBeVisible();
  timeInput("each","0.5");fireEvent.click(planNode("confirm"));fireEvent.click(planNode("review"));expect(planNode("unknown")).toBeVisible();
});
test("time edit, parent re-review of same count, changed line and Hide each retire prior figures and choices",async()=>{
  const rerender=await app();await selectDate();choose();review("2");reviewTime("37","10","8");
  const staleAsk=handler(planNode("ask"),"onClick");timeInput("spare","38");
  act(()=>staleAsk());expect(screen.queryByTestId("line-time-next")).toBeNull();
  fireEvent.click(planNode("confirm"));fireEvent.click(planNode("review"));
  const sameReview=handler(planNode("review"),"onClick");click("stock-review");
  act(()=>sameReview());expect(planNode("spare")).toHaveValue("");expect(screen.queryByTestId("line-time-result")).toBeNull();
  choose(1);expect(screen.queryByTestId("f04-line-replan")).toBeNull();review("9");
  expect(screen.queryByTestId("f04-line-replan")).toBeNull();choose(0);review("2");reviewTime("37","10","8");
  const staleKeep=handler(planNode("keep"),"onClick");await rerender(session({hideAmounts:true}));
  act(()=>staleKeep());expect(screen.queryByTestId("f04-line-replan")).toBeNull();
});

const laterNode=(id:string)=>screen.getByTestId("line-later-"+id);
const laterChange=(id:string,value:string)=>fireEvent.change(laterNode(id),{target:{value}});
const laterClick=(id:string)=>fireEvent.click(laterNode(id));
test.each([["en","1","15","10","5","35","45","1","0"],["te","౧","౧౫","౧౦","౫","౩౫","౪౫","౧","౦"],
  ["hi","१","१५","१०","५","३५","४५","१","०"]] as const)("signed-in %s compares the same confirmed line against a proposed later date without adding the two time windows",async(language,stock,spare,each,setup,firstTotal,fitTotal,one,zero)=>{
  await app(session({language,effectiveLanguage:language}));await selectDate();choose();review(stock);reviewTime(spare,each,setup);
  const reads=[fx.orders.mock.calls.length,fx.actions.mock.calls.length,fx.inventory.mock.calls.length];
  fireEvent.click(planNode("dates"));expect(laterNode("date")).toHaveValue("");expect(laterNode("free")).toHaveValue("");
  laterChange("date",other);laterChange("free",firstTotal);laterClick("confirm");laterClick("review");
  expect(laterNode("result")).toHaveAttribute("data-comparison","less-short");expect(laterNode("left")).toHaveTextContent(one);
  expect(laterNode("result").querySelectorAll("time")[0]).toHaveAttribute("datetime",day);
  expect(laterNode("result").querySelectorAll("time")[1]).toHaveAttribute("datetime",other);
  laterChange("free",fitTotal);expect(screen.queryByTestId("line-later-result")).toBeNull();
  laterClick("confirm");laterClick("review");expect(laterNode("result")).toHaveAttribute("data-comparison","fits");
  expect(laterNode("left")).toHaveTextContent(zero);expect(get("stock-needed")).toBeVisible();
  expect([fx.orders.mock.calls.length,fx.actions.mock.calls.length,fx.inventory.mock.calls.length]).toEqual(reads);
});
test("earlier, same, missing, impossible or unconfirmed later facts never erase the original conditional decision",async()=>{
  await app();await selectDate();choose();review("1");reviewTime("15","10","5");fireEvent.click(planNode("dates"));
  for(const [date,total] of [[day,"50"],["2032-02-28","50"],[other,""],[other,"2881"],[other,"3.7"]]){
    laterChange("date",date);laterChange("free",total);if(!(laterNode("confirm") as HTMLInputElement).checked)laterClick("confirm");
    laterClick("review");expect(laterNode("unknown")).toBeVisible();expect(screen.queryByTestId("line-later-result")).toBeNull();
  }
  laterChange("free","0");laterClick("review");expect(laterNode("unknown")).toBeVisible();laterClick("confirm");laterClick("review");
  expect(laterNode("result")).toHaveAttribute("data-comparison","not-better");expect(laterNode("left")).toHaveTextContent("4");
  expect(planNode("left")).toHaveTextContent("3");
});
test("closing, count edit and fresh context never inherit a proposed date or a past comparison",async()=>{
  const rerender=await app();await selectDate();choose();review("1");reviewTime("15","10","5");fireEvent.click(planNode("dates"));
  laterChange("date",other);laterChange("free","45");laterClick("confirm");laterClick("review");
  const stale=handler(laterNode("review"),"onClick");fireEvent.click(planNode("keep"));fireEvent.click(planNode("dates"));act(()=>stale());
  expect(laterNode("date")).toHaveValue("");expect(screen.queryByTestId("line-later-result")).toBeNull();
  count("2");expect(screen.queryByTestId("line-later-plan")).toBeNull();
  await rerender(session({generation:2,founderId:"synthetic-other-owner"}));act(()=>stale());expect(screen.queryByTestId("line-later-plan")).toBeNull();
});
