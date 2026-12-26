import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  orders: vi.fn(), shop: vi.fn(), actions: vi.fn(), other: vi.fn(),
  fetch: vi.fn(() => Promise.reject(Error("No network in this test"))),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Missing test session"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const guarded = Object.fromEntries(Object.keys(real.apiClient).map(name => [name, async () => {
    fx.other(name); throw Error("Unpermitted API call: " + name);
  }]));
  return { ...real, apiClient: { ...guarded, getShoppingList: fx.shop, getDailyActions: fx.actions,
    listInventory: async () => [], // Read-only Stock mount; all mutation APIs remain guarded.
    listOrders: fx.orders, getUdhaarSummary: async () => ({ entries: [], total_owed_to_me_inr: "0" }),
  } };
});
vi.mock("../offline/syncWorker", () => ({
  getPendingOperationCount: async () => 0, setOfflineSyncOwner: () => {},
  enqueueOfflineOperation: async () => { throw Error("No writes"); }, flushPendingOperations: async () => { throw Error("No writes"); },
}));
vi.mock("../offline/db", async load => ({ ...await load<typeof import("../offline/db")>(),
  listLocalDrafts: async () => [], saveLocalDraft: async () => { throw Error("No drafts"); }, deleteLocalDraft: async () => { throw Error("No drafts"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real, loadCoFounderState: () => real.EMPTY_COFOUNDER_STATE, saveCoFounderState: () => {} };
});

function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  const idle = () => {};
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-session-not-a-token",
    founderId: "synthetic-owner-not-an-id", founderName: "Fictional founder", hasPin: true,
    inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en", theme: "light",
    silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: {
      ENABLE_OFFLINE_SYNC: false, enable_cash_close: true, enable_quotes: true,
      ENABLE_LEDGER_CASH_CLOSE_PREVIEW: true, ENABLE_CUSTOMER_OFFER_PREVIEW: true,
    },
    domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle,
    setSlowVoice: idle, toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle,
    setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
    setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {},
    refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle,
    ...overrides,
  };
}


async function open(owner: SessionContextValue) {
  fx.session = owner;
  window.history.replaceState(null, "", "/#/f04");
  const ui = render(<App initialLanguage="en" />);
  await screen.findByTestId("f04-flow");
  return (next: SessionContextValue) => act(async () => { fx.session = next; ui.rerender(<App initialLanguage="en" />); });
}
beforeEach(() => {
  vi.clearAllMocks(); fx.orders.mockReset(); fx.shop.mockReset(); fx.actions.mockReset();
  vi.stubGlobal("fetch",fx.fetch); vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  try { expect(fx.other).not.toHaveBeenCalled(); expect(fx.fetch).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null,"","/"); fx.session = null; }
});

const record = (overrides: Record<string,unknown>={}) => ({id:"test-order",record_version:1,status:"confirmed",customer_label:"Blue trial",scheduled_for:"2028-02-29",advance_paid_inr:"17.00",amount_paid_inr:"26.50",udhaar_due_inr:"8.25",total_amount_inr:"34.75",...overrides});
const entry=()=>screen.queryByRole("button",{name:"Review cancellation"}),review=()=>screen.queryByRole("region",{name:"Review cancellation"});
function callback(el:HTMLElement){const key=Object.keys(el).find(k=>k.startsWith("__reactProps$"))!;
  return (el as unknown as Record<string,{onClick:()=>void}>)[key].onClick;}
async function openLedger(){fx.shop.mockResolvedValue({confirmed_meals:0,items:[],total_estimated_cost_inr:"0"});fx.actions.mockResolvedValue([]);return open(session());}
async function refresh(){await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Refresh orders"}));});}
test("a confirmed order opens a read-only review with three distinct recorded amounts, recorded date and unresolved questions",async()=>{
  fx.orders.mockResolvedValue([record()]);await openLedger();fireEvent.click((await screen.findByRole("button",{name:"Review cancellation"})));
  const panel=review()!;expect(panel).toBeVisible();
  for(const [key,value] of [["Recorded advance","₹17.00"],["Recorded amount paid","₹26.50"],["Recorded amount owed","₹8.25"],["Scheduled for (as recorded)","2028-02-29"]]){
    expect(within(panel).getByText(key).nextElementSibling?.textContent).toBe(value);}
  expect(panel).toHaveTextContent("Which payment belongs to this order?");expect(panel).toHaveTextContent("any refund");expect(panel).toHaveTextContent("What stock");
  expect(within(panel).getAllByRole("button")).toHaveLength(1);const retained=callback(within(panel).getByRole("button",{name:"Close review"}));
  act(retained);fireEvent.click(entry()!);act(retained);expect(review()).toBeVisible();expect(fx.orders).toHaveBeenCalledTimes(1);
});
test("refresh or Hide retires old reviews and callbacks; completed rows and a new owner cannot inherit a cancellation",async()=>{
  fx.orders.mockResolvedValue([record()]);const change=await openLedger();const old=callback(await screen.findByRole("button",{name:"Review cancellation"}));act(old);
  await change(session({hideAmounts:true}));expect(review()).toBeNull();expect(entry()).toBeNull();act(old);await change(session());expect(review()).toBeNull();act(old);expect(review()).toBeNull();
  const previous=callback(entry()!);act(previous);
  fx.orders.mockResolvedValue([record({record_version:2,status:"draft",scheduled_for:"2027-02-29",amount_paid_inr:"bad",udhaar_due_inr:"0.00"})]);await refresh();
  act(previous);expect(review()).toBeNull();fireEvent.click(entry()!);
  expect(within(review()!).getByText("Recorded amount paid").nextElementSibling).toHaveTextContent("Not recorded clearly");
  expect(within(review()!).getByText("Recorded amount owed").nextElementSibling).toHaveTextContent("₹0.00");
  expect(within(review()!).getByText("Scheduled for (as recorded)").nextElementSibling).toHaveTextContent("Not recorded clearly");
  fx.orders.mockResolvedValue(["fulfilled","cancelled","refunded"].map((status,i)=>record({id:"completed"+i,status})));await refresh();
  expect(screen.getAllByTestId("f04-order-row")).toHaveLength(3);expect(entry()).toBeNull();expect(review()).toBeNull();act(previous);
  fx.orders.mockResolvedValue([record({id:"other-order",customer_label:"Second trial"})]);await change(session({generation:3,founderId:"owner-b",authToken:"auth-b"}));
  await screen.findByText(/Second trial/);act(old);expect(review()).toBeNull();expect(screen.queryByText(/Blue trial/)).toBeNull();
});
test("missing version, uncertain amount, and failed order reads cannot manufacture authority or a zero",async()=>{
 fx.orders.mockResolvedValue([record({record_version:0})]);await openLedger();await screen.findByText(/Blue trial/);expect(entry()).toBeNull();
 fx.orders.mockResolvedValue([record({amount_paid_inr:undefined,advance_paid_inr:null,udhaar_due_inr:" ",scheduled_for:null})]);await refresh();fireEvent.click(entry()!);
 expect(within(review()!).getAllByText("Not recorded clearly")).toHaveLength(4);
 fx.orders.mockRejectedValue(Error("offline"));await refresh();expect(review()).toBeNull();expect(entry()).toBeNull();
 expect(screen.getByTestId("f04-orders-card")).toHaveTextContent("Couldn’t load this information.");expect(screen.getByTestId("f04-orders-card")).not.toHaveTextContent("No orders yet");
});
