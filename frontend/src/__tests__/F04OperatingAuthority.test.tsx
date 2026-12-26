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
  return { ...real, apiClient: { ...guarded, listInventory: fx.shop, getDailyActions: fx.actions,
    listOrders: async () => [], getUdhaarSummary: async () => ({ entries: [], total_owed_to_me_inr: "0" }),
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


const guest = () => session({ phase: "guest", authToken: null, founderId: null });
const shopping = () => screen.getByTestId("f04-stock-check");
const plan = () => screen.getByTestId("plan-repair-card");
function delayed<T>() { let yes!: (v:T)=>void; let no!: (err:Error)=>void;
  const promise = new Promise<T>((ok,err) => { yes=ok; no=err; }); return {promise,yes,no}; }
async function open(owner: SessionContextValue) {
  fx.session = owner;
  window.history.replaceState(null, "", "/#/f04");
  const ui = render(<App initialLanguage={owner.language} />);
  await screen.findByTestId("f04-flow");
  return (next: SessionContextValue) => act(async () => { fx.session = next; ui.rerender(<App initialLanguage={next.language} />); });
}
beforeEach(() => {
  vi.clearAllMocks(); fx.shop.mockReset(); fx.actions.mockReset();
  vi.stubGlobal("fetch",fx.fetch); vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  try { expect(fx.other).not.toHaveBeenCalled(); expect(fx.fetch).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null,"","/"); fx.session = null; }
});
test("guest rehearsal stays local; its retained callback cannot replace the signed-in ledger",async () => {
  const change = await open(guest()); const old = screen.getByTestId("trigger-cancel-plan-repair");
  const props=Object.keys(old).find(k=>k.startsWith("__reactProps$"))!;
  const retained=(old as unknown as Record<string,{onClick:()=>void}>)[props].onClick;
  expect(plan()).toHaveTextContent("Practice only"); fireEvent.click(old);
  expect(fx.actions).not.toHaveBeenCalled(); expect(fx.shop).not.toHaveBeenCalled();
  fx.shop.mockResolvedValue([{id:"blue-material",record_version:1,ingredient_name:"Fictional blue thread",unit:"rolls",stock_on_hand:"3"}]);
  fx.actions.mockResolvedValue([{id:"test-action",rank:1,status:"pending",action_date:(new Date(Date.now()+19800000+86400000)).toISOString().slice(0,10),title_en:"Check the blue sample",title_te:"",title_hi:""}]);
  const owner=session({generation:2}); await change(owner);
  expect(await within(plan()).findByTestId("recorded-action-text")).toHaveTextContent("Check the original record");
  expect(plan()).not.toHaveTextContent("Check the blue sample");
  expect(screen.queryByTestId("trigger-cancel-plan-repair")).toBeNull();
  expect(within(shopping()).getByTestId("f04-stock-records")).toHaveTextContent("Fictional blue thread (rolls)"); expect(fx.shop.mock.calls).toEqual([[owner.authToken]]);
  act(retained); expect(plan()).toHaveTextContent("Check the original record"); expect(plan()).not.toHaveTextContent("Practice only");
  expect(fx.shop).toHaveBeenCalledTimes(1);
});
test("loading and failed reads never claim that the business has zero items or zero dated actions",async () => {
  const a=delayed<unknown>(),s=delayed<unknown>(); fx.shop.mockReturnValue(s.promise); fx.actions.mockReturnValue(a.promise);
  await open(session()); expect(shopping()).toHaveTextContent("Loading"); expect(plan()).toHaveTextContent("Loading");
  expect(within(shopping()).getByRole("heading")).not.toHaveTextContent(/\d/);
  await act(async()=>{a.no(Error("unavailable"));s.no(Error("unavailable"));});
  expect(shopping()).toHaveTextContent("Recorded materials are unavailable");expect(plan()).toHaveTextContent("Couldn’t load");
  expect(shopping()).not.toHaveTextContent("No shopping items");expect(plan()).not.toHaveTextContent("No dated actions");
});
test("a confirmed empty read is distinct from a prior account's late nonempty response",async () => {
  const a=delayed<unknown>(),s=delayed<unknown>();
  fx.shop.mockReturnValueOnce(s.promise).mockResolvedValue([]);
  fx.actions.mockReturnValueOnce(a.promise).mockResolvedValue([]);
  const change=await open(session()); await change(session({generation:2,founderId:"test-B",authToken:"test-B"}));
  expect(await within(shopping()).findByText("No materials with a clear name and unit were found.")).toBeVisible();
  expect(plan()).toHaveTextContent("No dated actions");expect(shopping()).not.toHaveTextContent("0 units");
  await act(async()=>{a.yes([{id:"old",rank:1,action_date:"2028-03-01",title_en:"Old owner task"}]);s.yes([{id:"previous-material",record_version:1,ingredient_name:"Previous synthetic material",unit:"pieces",stock_on_hand:"27"}]);});
  expect(plan()).not.toHaveTextContent("Old owner task");expect(shopping()).not.toHaveTextContent(/27|Previous synthetic material/);expect(fx.shop.mock.calls).toEqual([["synthetic-session-not-a-token"],["test-B"]]);
});

import dailyWire from "./fixtures/registered-historical-actions.synthetic.json";
test.each(["en","te","hi"] as const)("%s actual F04 reads registered synthetic history for the explicit India day, not current-profile facts",async l=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-02-08T19:01:00Z"));
 const real=await vi.importActual<typeof import("../api/client")>("../api/client");
 fx.shop.mockResolvedValue([]);
 const rows=JSON.parse(dailyWire.body) as Array<{title_en:string;title_te:string;title_hi:string;status:string}>;
 const pull=vi.fn(async(url:string,i:RequestInit)=>{expect(new URL(url).pathname+new URL(url).search).toBe(dailyWire.request);expect(i.method??"GET").toBe("GET");expect(i.cache).toBe("no-store");
  expect(new Headers(i.headers).get("Authorization")).toBe("Bearer synthetic-session-not-a-token");return new Response(dailyWire.body,{status:dailyWire.status,headers:dailyWire.headers})});
 vi.stubGlobal("fetch",pull);fx.actions.mockImplementation((token:string,day:string)=>real.apiClient.getDailyActions(token,day));
 try{
  await open(session({language:l,effectiveLanguage:l}));const panel=within(plan());await panel.findByTestId("recorded-action-basis");
  expect(panel.getByTestId("recorded-action-request-day")).toHaveTextContent("2026-02-10");const shown=panel.getAllByTestId("recorded-action");
  expect(shown.map(n=>n.dataset.source)).toEqual(["verified_trigger_and_rank","verified_trigger_and_rank","verified_trigger_and_rank"]);
  expect(shown.map(n=>n.dataset.status)).toEqual(rows.map(r=>r.status));expect(panel.getAllByTestId("recorded-action-text").map(n=>n.textContent)).toEqual(rows.map(r=>r["title_"+l as "title_en"|"title_hi"|"title_te"]));
  expect(pull).toHaveBeenCalledTimes(1);expect(fx.actions).toHaveBeenCalledTimes(1);expect(fx.other).not.toHaveBeenCalled();
 } finally {vi.useRealTimers()}
});
test.each(["old","public","no-private","wrong-marker","wrong-day","bad-rank","unknown-trigger","unseen-language","invented-words","wrong-rank-text"] as const)("legacy or ambiguous %s never turns unsupported stored figures/identity into a displayed task",async kind=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-02-09T10:00:00Z"));const real=await vi.importActual<typeof import("../api/client")>("../api/client");
 const row=JSON.parse(dailyWire.body)[0];const input={...row,title_en:"Call private customer and sell 4 boxes for ₹100",title_hi:kind==="unseen-language"?"????":"आज ४ डिब्बे बेचें",title_te:"PRIVATE"};
 if(kind==="invented-words")input.title_en="Your buyer cancelled seven orders and the entire stock was lost.";
 if(kind==="wrong-rank-text")input.title_en=JSON.parse(dailyWire.body)[1].title_en;
 if(kind==="wrong-day")input.action_date="2026-02-11";if(kind==="bad-rank")input.rank=0;if(kind==="unknown-trigger")input.trigger_event="private_source_not_scoped";
 const h=new Headers(dailyWire.headers);if(kind==="old")h.delete("X-Sahayak-Daily-Action-Basis");if(kind==="wrong-marker")h.set("X-Sahayak-Daily-Action-Basis","updating-current-profile");
 if(kind==="public")h.set("Cache-Control","public, no-store");if(kind==="no-private")h.set("Cache-Control","no-store");
 const get=vi.fn(async()=>new Response(JSON.stringify([input]),{headers:h}));vi.stubGlobal("fetch",get);fx.actions.mockImplementation((token:string,day:string)=>real.apiClient.getDailyActions(token,day));fx.shop.mockResolvedValue([]);
 try{
  const loc=kind==="unseen-language"?"hi":"en";await open(session({language:loc,effectiveLanguage:loc}));const r=within(plan());await r.findByTestId("recorded-action-basis");
  if(kind==="wrong-day"||kind==="bad-rank"){expect(r.getByTestId("recorded-action-hold")).toBeVisible();expect(r.queryByTestId("recorded-action")).toBeNull()}
  else expect(r.getByTestId("recorded-action")).toHaveAttribute("data-source","verify_original");
  expect(plan()).not.toHaveTextContent(/seven orders|entire stock|private customer|4 boxes|₹100|आज ४|PRIVATE|\?\?\?\?/u);expect(get).toHaveBeenCalledTimes(1);
 }finally{vi.useRealTimers()}
});
