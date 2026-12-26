import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  shop: vi.fn(), actions: vi.fn(), other: vi.fn(),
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
    listOrders: async () => [], listInventory: async () => [], getUdhaarSummary: async () => ({ entries: [], total_owed_to_me_inr: "0" }),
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
  fx.session=owner; window.history.replaceState(null,"","/#/f04");
  const ui=render(<App initialLanguage={owner.effectiveLanguage ?? "en"} />);
  await screen.findByTestId("f04-flow");
  return (next: SessionContextValue)=>act(async()=>{fx.session=next;ui.rerender(<App initialLanguage={next.effectiveLanguage ?? "en"} />);});
}
const box=()=>within(screen.getByTestId("f04-order-paper"));
const paperInput=(field:string)=>box().getByTestId("f04-order-"+field);
const enter=(field:string,value:string)=>fireEvent.change(paperInput(field),{target:{value}});
const save=()=>fireEvent.click(paperInput("review"));
function fill() {
  enter("item-input","Sample blue trim"); enter("unit-input","coil");
  enter("qty-input","3"); enter("total-input","123.40"); enter("advance-kind","unknown");
}
function oldReview() {
  const n=paperInput("review"), key=Object.keys(n).find(k=>k.startsWith("__reactProps$"))!;
  return (n as unknown as Record<string,{onClick:()=>void}>)[key].onClick;
}
beforeEach(()=>{
  vi.clearAllMocks();fx.shop.mockResolvedValue({confirmed_meals:0,items:[],total_estimated_cost_inr:"0"});
  fx.actions.mockResolvedValue([]);vi.stubGlobal("fetch",fx.fetch);
  vi.spyOn(window,"scrollTo").mockImplementation(()=>{});
});
afterEach(()=>{
  try { expect(fx.other).not.toHaveBeenCalled(); expect(fx.fetch).not.toHaveBeenCalled(); }
  finally { cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();window.history.replaceState(null,"","/");fx.session=null; }
});

test("review is not a confirmed order; quantities, units and money come only from the founder",async()=>{
  await open(session()); await screen.findByTestId("f04-order-paper");
  for(const field of ["customer-input","item-input","unit-input","qty-input","total-input","advance-kind"])
    expect(paperInput(field)).toHaveValue("");
  expect(paperInput("review")).toBeDisabled();
  expect(screen.queryByTestId("f04-create-order-btn")).toBeNull();
  fill(); const before = [fx.actions.mock.calls.length,fx.shop.mock.calls.length];
  save(); expect(paperInput("readback")).toHaveTextContent("Sample blue trim: 3 coil");
  expect(paperInput("readback")).toHaveTextContent("₹123.40");expect(paperInput("readback")).toHaveTextContent("I don’t know yet");
  expect(paperInput("readback")).not.toHaveTextContent(/paid in full|owed|refund|confirmed order/i);
  enter("advance-kind","none");expect(box().queryByTestId("f04-order-readback")).toBeNull(); save();
  expect(paperInput("readback")).toHaveTextContent("No advance received");
  enter("advance-kind","received");expect(paperInput("review")).toBeDisabled();
  enter("amount-input","0");expect(paperInput("review")).toBeDisabled();enter("amount-input","7.05");
  save();expect(paperInput("readback")).toHaveTextContent("I received an advance: ₹7.05");
  expect([fx.actions.mock.calls.length,fx.shop.mock.calls.length]).toEqual(before);
});
test("blank, fractional counts, malformed amounts and retained controls never generate a review",async()=>{
  await open(session()); await screen.findByTestId("f04-order-paper");fill();
  const initial=oldReview();enter("qty-input","1.5");act(initial);
  expect(paperInput("review")).toBeDisabled(); expect(box().queryByTestId("f04-order-readback")).toBeNull();
  enter("qty-input","4");enter("total-input","1e3");expect(paperInput("review")).toBeDisabled();
  enter("total-input","1.004");expect(paperInput("review")).toBeDisabled();
  enter("total-input","0");save();expect(paperInput("readback")).toHaveTextContent("₹0.00");
  fireEvent.click(box().getByRole("button",{name:"Clear draft"}));
  expect(paperInput("total-input")).toHaveValue("");expect(box().queryByTestId("f04-order-readback")).toBeNull();
});
test("Hide, sign-out and owner replacement remove the private draft and its old controls",async()=>{
  const owner=session();const change=await open(owner);await screen.findByTestId("f04-order-paper");
  fill();const prior=oldReview();await change({...owner,hideAmounts:true});act(prior);
  expect(screen.queryByTestId("f04-order-paper")).toBeNull();expect(screen.queryByText(/Sample blue trim/)).toBeNull();
  await change(owner);await screen.findByTestId("f04-order-paper");expect(paperInput("item-input")).toHaveValue("");
  fill();const earlier=oldReview();await change(session({generation:2,founderId:"fictional-B",authToken:"synthetic-B"}));
  act(earlier);await screen.findByTestId("f04-order-paper");expect(paperInput("qty-input")).toHaveValue("");
  expect(box().queryByTestId("f04-order-readback")).toBeNull();
  await change(session({phase:"guest",generation:3,founderId:null,authToken:null}));act(earlier);
  expect(screen.queryByTestId("f04-order-paper")).toBeNull();
});
