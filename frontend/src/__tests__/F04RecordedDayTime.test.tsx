import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, orders: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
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
    ...blocked, listOrders: fx.orders, getDailyActions: async () => [], listInventory: async () => [],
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
    phase: "authenticated", generation: 1, authToken: "synthetic-day-time-token", founderId: "synthetic-day-time-owner",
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
function order(id: string, customer_label: string, scheduled_for: string | null = day, status = "confirmed", record_version = 1) {
  return {
    id, customer_label, scheduled_for, status, record_version, unit_label: "spools",
    advance_paid_inr: "7.00", amount_paid_inr: "26.50", udhaar_due_inr: "8.25", total_amount_inr: "34.75",
    items: [{ name: "Authored item", unit: "spools", qty: 67 }],
  };
}
const fixtures = [
  order("same-day", "MATCHED_TODAY"), order("other-day", "MATCHED_OTHER_DAY", other),
  order("missing-day", "MISSING_DATE", null), order("broken-day", "UNCLEAR_DATE", "2032-02-30"),
  order("bad-version", "UNCLEAR_VERSION", day, "confirmed", 0), order("duplicate", "DUPLICATE_A"),
  order("duplicate", "DUPLICATE_B"), order("cancelled", "CANCELLED_RECORD", day, "cancelled"),
  order("draft", "DRAFT_RECORD", day, "draft"),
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
const numbers = (prep: string, available: string, extra?: string) => {
  change("time-prep", prep);
  change("time-packing", extra === undefined ? "included" : "separate");
  if (extra !== undefined) change("time-extra", extra);
  change("time-available", available);
};
beforeEach(() => {
  vi.clearAllMocks();
  fx.orders.mockReset().mockResolvedValue(fixtures);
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
  ["en", "60", "15", "70", "75", "5"],
  ["te", "౬౦", "౧౫", "౭౦", "౭౫", "౫"],
  ["hi", "६०", "१५", "७०", "७५", "५"],
] as const)("actual %s checks only matching confirmed records and exact disjoint time", async (language, prep, extra, free, total, gap) => {
  await app(session({ language, effectiveLanguage: language }));
  await selectDate();
  const dated = get("date").closest("section")!;
  expect(within(dated).getByText(/MATCHED_TODAY/)).toBeVisible();
  expect(dated).not.toHaveTextContent(/MATCHED_OTHER_DAY|MISSING_DATE|UNCLEAR_VERSION|DUPLICATE_|CANCELLED_RECORD|DRAFT_RECORD/u);
  expect(get("time-prep")).toHaveValue("");
  expect(get("time-available")).toHaveValue("");
  expect(get("time-packing")).toHaveValue("");
  expect(screen.getByTestId("f04-stock-check")).toBeVisible();
  expect(screen.getByTestId("udhaar-tracker-card")).toBeVisible();
  numbers(prep, free, extra);
  absent("time-result");
  click("time-review");
  expect(get("time-needed").textContent).toBe(total);
  expect(get("time-gap").textContent).toBe(gap);
  expect(get("time-result").querySelector("time")).toHaveAttribute("datetime", day);
  expect(fx.orders.mock.calls).toEqual([["synthetic-day-time-token"]]);
});

test("blank or overlapping time withholds arithmetic, explicit zero and included overhead stay distinct", async () => {
  await app();
  await selectDate();
  change("time-packing", "unknown");
  change("time-prep", "60");
  change("time-available", "70");
  click("time-review");
  expect(get("time-clarify")).toHaveAttribute("data-reason", "overlap");
  absent("time-result");
  change("time-packing", "separate");
  expect(get("time-extra")).toHaveValue("");
  click("time-review");
  expect(get("time-clarify")).toHaveAttribute("data-reason", "missing");
  change("time-extra", "1.5");
  click("time-review");
  expect(get("time-clarify")).toHaveAttribute("data-reason", "invalid");
  change("time-extra", "0");
  click("time-review");
  expect(get("time-gap")).toHaveTextContent("0");
  expect(get("time-needed")).toHaveTextContent("60");
  change("time-extra", "15");
  change("time-packing", "included");
  absent("time-extra");
  absent("time-result");
  click("time-review");
  expect(get("time-needed")).toHaveTextContent("60");
  change("time-packing", "separate");
  expect(get("time-extra")).toHaveValue("");
  numbers("0", "0");
  click("time-review");
  expect(get("time-needed")).toHaveTextContent("0");
  expect(get("time-result")).toHaveTextContent("not a schedule, booking or promise");
  change("date", "2032-03-03");
  absent("time");
  absent("time-result");
  expect(get("date").closest("section")).toHaveTextContent("Confirmed orders with no usable recorded date: 2");
});

test("same-batch date, close and newer order read retire kept time actions", async () => {
  await app();
  await selectDate();
  numbers("60", "70", "15");
  const old = handler(get("time-review"), "onClick");
  const olderDate = handler(get("date"), "onChange");
  act(() => { olderDate({ currentTarget: { value: other } }); old(); });
  absent("time-result");
  expect(get("time-prep")).toHaveValue("");
  numbers("60", "75", "15");
  click("time-review");
  expect(get("time-gap")).toHaveTextContent("0");
  const close = handler(get("close"), "onClick");
  const priorClose = handler(get("time-review"), "onClick");
  act(() => { close(); priorClose(); });
  absent("date");
  await selectDate();
  numbers("60", "70", "15");
  const priorOrder = handler(get("time-review"), "onClick");
  const refresh = handler(screen.getByRole("button", { name: "Refresh orders" }), "onClick");
  fx.orders.mockResolvedValueOnce([order("same-day", "NEW_VERSION", day, "confirmed", 2)]);
  await act(async () => { refresh(); priorOrder(); });
  absent("time-result");
  absent("date");
  await selectDate();
  expect(get("time-prep")).toHaveValue("");
  expect(get("date").closest("section")).toHaveTextContent("NEW_VERSION");
  expect(get("date").closest("section")).not.toHaveTextContent(/MATCHED_TODAY/u);
  expect(fx.orders).toHaveBeenCalledTimes(2);
});

test("Hide and owner replacement retire results without disturbing ordinary cancellation review", async () => {
  const update = await app();
  await selectDate();
  numbers("60", "70", "15");
  click("time-review");
  expect(get("time-gap")).toHaveTextContent("5");
  const old = handler(get("time-review"), "onClick");
  await update(session({ hideAmounts: true }));
  act(() => old());
  absent("date");
  absent("time-result");
  await update(session());
  expect(get("open")).toBeVisible();
  await selectDate();
  expect(get("time-prep")).toHaveValue("");
  fx.orders.mockResolvedValueOnce([order("new-owner-order", "CURRENT_FOUNDER")]);
  await update(session({ generation: 2, founderId: "owner-two", authToken: "token-two" }));
  await selectDate();
  act(() => old());
  absent("time-result");
  expect(get("date").closest("section")).toHaveTextContent("CURRENT_FOUNDER");
  fireEvent.click(screen.getByRole("button", { name: "Review cancellation" }));
  expect(screen.getByRole("region", { name: "Review cancellation" })).toHaveTextContent("Recorded amount owed");
  expect(fx.orders).toHaveBeenLastCalledWith("token-two");
});

test.each([
  ["en","90","60","15","65","45","0"],
  ["te","౯౦","౬౦","౧౫","౬౫","౪౫","౦"],
  ["hi","९०","६०","१५","६५","४५","०"],
] as const)("actual %s overload recovery compares only the explicitly selected recorded order scenario",async(language,prep,free,extra,revised,fits,zero)=>{
  fx.orders.mockResolvedValueOnce([order("one","FIRST_LISTED"),order("two","SECOND_LISTED"),...fixtures.slice(1)]);
  await app(session({language,effectiveLanguage:language})); await selectDate();
  absent("recovery-open");
  numbers(prep,free,extra); click("time-review");
  // Baseline is 105-60=45, unchanged by private recovery.
  expect(get("time-gap")).toHaveTextContent(fits);
  click("recovery-open");
  const options=[...(get("recovery-order") as HTMLSelectElement).options];
  expect(options.map(o=>o.value)).toEqual(["","0","1"]);
  expect(options[1]).toHaveTextContent("FIRST_LISTED");expect(options[2]).toHaveTextContent("SECOND_LISTED");
  expect(get("recovery-order")).toHaveValue("");absent("recovery-minutes");
  change("recovery-order","1");expect(get("recovery-minutes")).toHaveValue("");
  change("recovery-minutes",revised);click("recovery-review");
  expect(get("recovery-hold")).toBeVisible();absent("recovery-result");
  click("recovery-attest");click("recovery-review");
  expect(get("recovery-result")).toHaveAttribute("data-outcome","better");
  expect(get("recovery-before")).toHaveTextContent(fits);
  expect(get("recovery-after")).toHaveTextContent(language==="te"?"౫":language==="hi"?"५":"5");
  change("recovery-minutes",fits);absent("recovery-result");expect(get("recovery-attest")).not.toBeChecked();
  click("recovery-attest");click("recovery-review");
  expect(get("recovery-result")).toHaveAttribute("data-outcome","fits");
  expect(get("recovery-after")).toHaveTextContent(zero);
  expect(get("time-gap")).toHaveTextContent(fits);
  const old=handler(get("recovery-review"),"onClick");
  change("recovery-order","0");act(()=>old());
  absent("recovery-result");expect(get("recovery-minutes")).toHaveValue("");expect(get("recovery-attest")).not.toBeChecked();
  click("recovery-close");absent("recovery-panel");click("recovery-open");expect(get("recovery-order")).toHaveValue("");
  expect(fx.orders).toHaveBeenCalledTimes(1);
});

test("changed or unknown original basis retires the second estimate; invalid values are held, zero is explicit",async()=>{
  await app();await selectDate();
  numbers("75","60");click("time-review");click("recovery-open");change("recovery-order","0");
  for(const invalid of ["","1.5","-1","2881","2 0","20m","1౨"]){
    change("recovery-minutes",invalid);click("recovery-attest");click("recovery-review");
    expect(get("recovery-hold")).toBeVisible();absent("recovery-result");
  }
  change("recovery-minutes","75");click("recovery-attest");click("recovery-review");
  expect(get("recovery-result")).toHaveAttribute("data-outcome","notBetter");
  expect(get("recovery-after")).toHaveTextContent("15");
  change("recovery-minutes","2880");click("recovery-attest");click("recovery-review");
  expect(get("recovery-after")).toHaveTextContent("2820");
  change("recovery-minutes","0");click("recovery-attest");click("recovery-review");
  expect(get("recovery-result")).toHaveAttribute("data-outcome","fits");
  expect(get("recovery-after")).toHaveTextContent("0");
  const stale=handler(get("recovery-review"),"onClick");
  // Parent edit retires child immediately, even before React renders.
  const editBasis=handler(get("time-available"),"onChange");
  act(()=>{editBasis({currentTarget:{value:"80"}});stale();});
  absent("recovery-panel");absent("time-result");click("time-review");absent("recovery-open");
  numbers("75","60");click("time-review");click("recovery-open");change("recovery-order","0");
  expect(get("recovery-minutes")).toHaveValue("");
  change("time-packing","unknown");click("time-review");
  absent("recovery-open");expect(get("time-clarify")).toHaveAttribute("data-reason","overlap");
});

test("private recovery closes on page hide and cannot cross read or owner boundaries",async()=>{
  const update=await app();await selectDate();numbers("75","60");click("time-review");
  click("recovery-open");change("recovery-order","0");change("recovery-minutes","25");click("recovery-attest");click("recovery-review");
  const stale=handler(get("recovery-review"),"onClick");
  act(()=>window.dispatchEvent(new Event("pagehide")));act(()=>stale());absent("recovery-panel");
  click("recovery-open");expect(get("recovery-order")).toHaveValue("");
  change("recovery-order","0");change("recovery-minutes","25");click("recovery-attest");click("recovery-review");
  act(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));absent("recovery-panel");
  click("recovery-open");expect(get("recovery-order")).toHaveValue("");
  change("recovery-order","0");change("recovery-minutes","25");click("recovery-attest");click("recovery-review");
  await update(session({hideAmounts:true}));act(()=>stale());absent("recovery-panel");
  await update(session());await selectDate();numbers("75","60");click("time-review");click("recovery-open");
  change("recovery-order","0");expect(get("recovery-minutes")).toHaveValue("");
  const retained=handler(get("recovery-review"),"onClick");
  const refresh=handler(screen.getByRole("button",{name:"Refresh orders"}),"onClick");
  fx.orders.mockResolvedValueOnce([order("same-day","UPDATED_SCOPE",day,"confirmed",2)]);
  await act(async()=>{refresh();retained();});absent("recovery-panel");absent("date");
  await selectDate();numbers("75","60");click("time-review");click("recovery-open");
  change("recovery-order","0");expect(get("recovery-minutes")).toHaveValue("");
  fx.orders.mockResolvedValueOnce([order("new-owner","OTHER_OWNER")]);
  await update(session({generation:2,founderId:"other-owner",authToken:"other-token"}));
  act(()=>retained());absent("recovery-panel");
  expect(fx.orders).toHaveBeenLastCalledWith("other-token");
});
