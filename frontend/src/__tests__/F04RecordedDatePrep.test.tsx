import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  inventory: vi.fn(async () => []), orders: vi.fn(), shop: vi.fn(), actions: vi.fn(), other: vi.fn(),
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
    listInventory: fx.inventory, listOrders: fx.orders, getUdhaarSummary: async () => ({ entries: [], total_owed_to_me_inr: "0" }),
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

const day1="2028-02-29",day2="2028-03-01";
const row=(label:string,d:string|null,status="confirmed",extra:Record<string,unknown>={})=>({id:label,record_version:2,customer_label:label,status,scheduled_for:d,unit_label:"piece",items:[{name:"spool",qty:2}],advance_paid_inr:"0.00",amount_paid_inr:"0.00",udhaar_due_inr:"0.00",total_amount_inr:"0.00",...extra});
const openPrep=()=>screen.getByRole("button",{name:"Prepare orders by recorded date"});
const panel=()=>screen.getByRole("region",{name:"Prepare orders by recorded date"});
const date=()=>within(panel()).getByLabelText("Choose a recorded date");
const day=(v:string)=>fireEvent.change(date(),{target:{value:v}});
function retained(el:HTMLElement,name:string){const k=Object.keys(el).find(k=>k.startsWith("__reactProps$"))!;return (el as unknown as Record<string,Record<string,(arg?:unknown)=>void>>)[k][name];}
async function owner(){fx.shop.mockResolvedValue({confirmed_meals:0,items:[],total_estimated_cost_inr:"0"});fx.actions.mockResolvedValue([]);return open(session());}
test("two recorded days project only confirmed orders, keep specific item units separate, and cannot promote a defaulted date to a booking",async()=>{
  fx.orders.mockResolvedValue([row("First",day1,"confirmed",{unit_label:"piece",items:[{name:"Cotton",qty:4,unit:"spools"},{name:"Cloth",qty:3,unit:"metres"}]}),
    row("Second",day2),row("Draft",day1,"draft"),row("Fulfilled",day1,"fulfilled"),row("Cancelled",day1,"cancelled"),row("Refunded",day1,"refunded"),
    row("Impossible","2027-02-29"),row("Undated",null),row("Timestamp","2028-02-29T23:00:00Z")]);
  await owner();await screen.findByText(/First.*₹/);expect(screen.getAllByTestId("f04-order-row")).toHaveLength(9);fireEvent.click(openPrep());
  expect(panel()).not.toHaveTextContent("Confirmed orders with this recorded date:");expect(panel()).toHaveTextContent("not a booking");
  day(day1);expect(panel()).toHaveTextContent("Confirmed orders with this recorded date: 1");expect(panel()).toHaveTextContent("Confirmed orders with no usable recorded date: 3");
  expect(panel()).toHaveTextContent("Cotton: 4 · spools");expect(panel()).toHaveTextContent("Cloth: 3 · metres");expect(panel()).not.toHaveTextContent("Second");
  day(day2);expect(panel()).toHaveTextContent("Second");expect(panel()).not.toHaveTextContent("First");expect(panel()).toHaveTextContent("spool: 2 · Item unit not recorded");expect(panel()).toHaveTextContent("Recorded order unit: piece");
  expect(screen.getAllByTestId("f04-order-row")).toHaveLength(9);expect(fx.orders).toHaveBeenCalledTimes(1);expect(fx.inventory).toHaveBeenCalledTimes(1);
});
test("missing, fractional, negative and text quantities remain unknown and ambiguous rows don't add orders",async()=>{
 fx.orders.mockResolvedValue([row("Parts",day1,"confirmed",{items:[{name:"A",qty:"3",unit:"box"},{name:"B",qty:-2},{name:"C",qty:0.5},{name:"D"},{qty:8}]}),row("UnknownUnit",day1,"confirmed",{unit_label:null,items:[]}),row("Duplicate",day1),row("Duplicate",day1),row("Unversioned",day1,"confirmed",{record_version:0})]);
 await owner();await screen.findByText(/Parts.*₹/);fireEvent.click(openPrep());day(day1);
 expect(panel()).toHaveTextContent("Confirmed orders with this recorded date: 2");expect(panel()).toHaveTextContent("identity or version check: 3");
 expect(within(panel()).getAllByText(/Item quantity needs checking/)).toHaveLength(5);expect(panel()).toHaveTextContent("No item details were recorded clearly.");expect(panel()).not.toHaveTextContent("Duplicate");
 day("2028-03-05");expect(panel()).toHaveTextContent("Confirmed orders with this recorded date: 0");expect(fx.orders).toHaveBeenCalledTimes(1);expect(fx.inventory).toHaveBeenCalledTimes(1);
});
test("date choice retires on Hide, refresh and account switch; old date controls cannot change a new view",async()=>{
 fx.orders.mockResolvedValue([row("Old owner example",day1)]);const change=await owner();await screen.findByText(/Old owner example.*₹/);fireEvent.click(openPrep());day(day1);const old=retained(date(),"onChange");
 await change(session({hideAmounts:true}));expect(screen.queryByTestId("f04-flow")).toBeNull();expect(screen.queryByRole("region",{name:"Prepare orders by recorded date"})).toBeNull();expect(screen.queryByRole("button",{name:"Prepare orders by recorded date"})).toBeNull();
 expect(document.body).not.toHaveTextContent("Old owner example");expect(fx.orders).toHaveBeenCalledTimes(1);
 fx.orders.mockResolvedValue([row("Fresh revealed order",day1)]);
 await change(session());await screen.findByText(/Fresh revealed order/);fireEvent.click(openPrep());act(()=>old({currentTarget:{value:day2}}));expect(date()).toHaveValue("");day(day1);
 expect(panel()).toHaveTextContent("Fresh revealed order");expect(panel()).not.toHaveTextContent("Old owner example");expect(fx.orders).toHaveBeenCalledTimes(2);
 fx.orders.mockResolvedValue([row("New version",day2)]);await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Refresh orders"}));});
 expect(screen.queryByRole("region",{name:"Prepare orders by recorded date"})).toBeNull();fireEvent.click(openPrep());expect(date()).toHaveValue("");day(day2);expect(panel()).toHaveTextContent("New version");
 fx.orders.mockResolvedValue([row("Second account",day1)]);await change(session({generation:2,founderId:"new-example",authToken:"example-two"}));await screen.findByText(/Second account.*₹/);
 fireEvent.click(openPrep());act(()=>old({currentTarget:{value:day2}}));expect(date()).toHaveValue("");day(day1);expect(panel()).toHaveTextContent("Second account");expect(panel()).not.toHaveTextContent("Old owner example");expect(fx.orders.mock.calls).toEqual([["synthetic-session-not-a-token"],["synthetic-session-not-a-token"],["synthetic-session-not-a-token"],["example-two"]]);expect(fx.inventory).toHaveBeenCalledTimes(3);
});
