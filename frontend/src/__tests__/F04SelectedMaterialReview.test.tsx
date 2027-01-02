import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  shop: vi.fn(), orders:vi.fn(), actions: vi.fn(), other: vi.fn(),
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
    reviewOrderMaterial:real.apiClient.reviewOrderMaterial, listOrders: fx.orders, getUdhaarSummary: async () => ({ entries: [], total_owed_to_me_inr: "0" }),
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


function delayed<T>() { let yes!: (v:T)=>void; let no!: (err:Error)=>void;
  const promise = new Promise<T>((ok,err) => { yes=ok; no=err; }); return {promise,yes,no}; }
async function open(owner: SessionContextValue) {
  fx.session = owner;
  window.history.replaceState(null, "", "/#/f04");
  const ui = render(<App initialLanguage={owner.language} />);
  await screen.findByTestId("f04-flow",{}, {timeout:5000});
  return (next: SessionContextValue) => act(async () => { fx.session = next; ui.rerender(<App initialLanguage={next.language} />); });
}
beforeEach(() => {
  vi.clearAllMocks(); fx.shop.mockReset(); fx.orders.mockReset(); fx.actions.mockReset();
  vi.stubGlobal("fetch",fx.fetch); vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  try { expect(fx.other).not.toHaveBeenCalled(); expect(fx.fetch).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null,"","/"); fx.session = null; }
});

import wire from "./fixtures/registered-order-material.synthetic.json";
import {materialOrderDays,materialOrders,materialRequest,materialResult} from "../features/f04_operate/material-line-review";
const q=wire.request, source=wire.fixture;
const picked={id:q.order_id,record_version:q.order_version,status:"confirmed",scheduled_for:q.work_day,customer_label:"Fictional A only",total_amount_inr:"0.00",advance_paid_inr:"0.00",items:source.selectedOrder.lines,unit_label:"meal"};
const stock={id:q.stock_id,record_version:q.stock_version,unit:"g",stock_on_hand:"90.000",ingredient_name:"Material"};
const put=(id:string,s:string)=>fireEvent.change(screen.getByTestId("material-order-"+id),{target:{value:s}});
async function start(l:"en"|"te"|"hi"="en"){
 fx.orders.mockResolvedValue([picked]);fx.shop.mockResolvedValue([stock]);fx.actions.mockResolvedValue([]);
 const owner=session({language:l,effectiveLanguage:l});const change=await open(owner);fireEvent.click(await screen.findByTestId("material-order-open"));
 const dates=screen.getByTestId("material-order-day") as HTMLSelectElement;expect(dates.value).toBe("");expect(Array.from(dates.options).map(x=>x.value)).toEqual(["",q.work_day]);expect(screen.queryByTestId("material-order-line")).toBeNull();put("day",q.work_day);
 const sel=screen.getByTestId("material-order-line") as HTMLSelectElement;expect(sel.options.length).toBe(2);expect(sel.options[1].textContent).toContain("0.750 kg");put("line",q.order_id+":1");put("stock",q.stock_id);
 return {change,owner};}
async function ready(l:"en"|"te"|"hi"="en"){const scope=await start(l);put("output-basis",l==="te"?"౧":l==="hi"?"१":"1");put("material-basis",l==="te"?"౨౦౦":l==="hi"?"२००":"200");
 expect(screen.getByTestId("material-order-review")).toBeDisabled();fireEvent.click(screen.getByTestId("material-order-attest"));return scope;}
function mockPull(body:string=wire.body){const pull=vi.fn(async(url:string,i:RequestInit)=>{expect(i.method).toBe("POST");expect(new URL(url).pathname).toBe("/v1/ops/shopping-list");expect(new URL(url).search).toBe("");
 expect(JSON.parse(String(i.body))).toEqual(q);expect(String(i.body)).not.toMatch(/customer_label|Local trial output|Fictional A/);
 expect(i.cache).toBe("no-store");return new Response(body,{headers:wire.headers,status:200})});vi.stubGlobal("fetch",pull);return pull;}
test.each(["en","te","hi"] as const)("%s real signed-in F04 compares 0.75kg to confirmed 200g/1kg, not per-meal/other line or actual stock",async l=>{const pull=mockPull();await ready(l);expect(pull).not.toHaveBeenCalled();fireEvent.click(screen.getByTestId("material-order-review"));
 expect(await screen.findByTestId("material-order-required")).toHaveTextContent("150 g");expect(screen.getByTestId("material-order-gap")).toHaveTextContent("60 g");expect(pull).toHaveBeenCalledTimes(1);});
test.each(["unknown","mismatch","tampered-maths","old-server"] as const)("selected line response %s does not invent stock or accept unrelated values",async k=>{const obj=JSON.parse(wire.body);if(k==="mismatch")obj.stock_version=83;if(k==="tampered-maths")obj.required_material="120";const body=k==="unknown"?wire.unknownStock.body:k==="old-server"?'{"confirmed_meals":10,"items":[]}':JSON.stringify(obj);mockPull(body);await ready();fireEvent.click(screen.getByTestId("material-order-review"));if(k==="unknown"){expect(await screen.findByTestId("material-order-result")).toHaveTextContent("Recorded stock is unknown");}else{expect(await screen.findByText("Check the chosen records and recipe again. There is no reliable shopping total.")).toBeVisible();expect(screen.queryByTestId("material-order-result")).toBeNull()}expect(screen.queryByTestId("material-order-gap")).toBeNull();});
test("editing while the request is pending retires the earlier ratio and an old Submit cannot revive it",async()=>{const wait=delayed<Response>();const grab=vi.fn(async()=>wait.promise);vi.stubGlobal("fetch",grab);await ready();const node=screen.getByTestId("material-order-review");const props=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;const old=(node as unknown as Record<string,{onClick:()=>void}>)[props].onClick;fireEvent.click(node);put("material-basis","201");act(old);await act(async()=>wait.yes(new Response(wire.body,{headers:wire.headers})));expect(grab).toHaveBeenCalledTimes(1);expect(screen.queryByTestId("material-order-result")).toBeNull();expect(screen.getByTestId("material-order-attest")).not.toBeChecked();});
test("changing owner during read cannot show the previous owner's plan or cause a second POST",async()=>{const wait=delayed<Response>();const get=vi.fn(async()=>wait.promise);vi.stubGlobal("fetch",get);const {change}=await ready();fireEvent.click(screen.getByTestId("material-order-review"));fx.orders.mockResolvedValue([]);fx.shop.mockResolvedValue([]);await change(session({generation:2,founderId:"scope-B",authToken:"scope-B"}));await act(async()=>wait.yes(new Response(wire.body,{headers:wire.headers})));expect(screen.queryByTestId("material-order-result")).toBeNull();expect(screen.queryByTestId("material-order-panel")).toBeNull();expect(get).toHaveBeenCalledTimes(1);});
test("missing quantity, default order-level unit, different date or duplicate ID never yields 1/10 or a selected line",()=>{
 type Row=Parameters<typeof materialOrders>[0][number];const basis=picked as unknown as Row;expect(materialOrders([basis],q.work_day)).toHaveLength(1);expect(materialOrders([basis,basis],q.work_day)).toHaveLength(0);expect(materialOrders([basis],"2026-12-22")).toHaveLength(0);expect(materialOrders([{...basis,items:[{name:"Tile",qty:1}]} as unknown as Row],q.work_day)).toHaveLength(0);
 const l=materialOrders([basis],q.work_day)[0],s={id:q.stock_id,name:"Material",unit:"g",recorded:90000,version:7};
 expect(materialRequest(l,s,"1","",true)).toBeNull();expect(materialRequest(l,s,"0","200",true)).toBeNull();expect(materialRequest(l,s,"1","200",false)).toBeNull();expect(materialResult({...JSON.parse(wire.body),scope_origin:"same_venture"},materialRequest(l,s,"1","200",true)!,l,s)).toBeNull();});


test("only distinct dates of exact current confirmed usable order lines are offered; no date auto-selected",()=>{
 type Row=Parameters<typeof materialOrders>[0][number];const basis=picked as unknown as Row;
 const future={...basis,id:"12345678-1234-4234-8234-123456789abc",scheduled_for:"2026-12-29"};
 const sameDate={...basis,id:"12345678-1234-4234-8234-123456789abd"};
 const invalid={...basis,id:"12345678-1234-4234-8234-123456789abe",scheduled_for:"2026-02-30"};
 const cancelled={...basis,id:"12345678-1234-4234-8234-123456789abf",scheduled_for:"2026-12-30",status:"fulfilled"};
 expect(materialOrderDays([future,basis,sameDate,invalid,cancelled as Row])).toEqual([q.work_day,"2026-12-29"].sort());
 expect(materialOrderDays([basis,basis,invalid,cancelled as Row])).toEqual([]);
 expect(materialOrderDays([{...basis,items:[{name:"Tile",qty:1}]} as Row])).toEqual([]);
});
test("empty or unreviewable records show a next action and no guessed dates",async()=>{
 fx.orders.mockResolvedValue([{...picked,status:"fulfilled"}]);fx.shop.mockResolvedValue([stock]);fx.actions.mockResolvedValue([]);
 await open(session());fireEvent.click(await screen.findByTestId("material-order-open"));
 expect(screen.getByTestId("material-order-no-dates")).toHaveTextContent("Open orders and payments");
 expect(screen.queryByTestId("material-order-day")).toBeNull();
 expect(screen.queryByTestId("material-order-line")).toBeNull();
});
test("switching among actual dates clears selected line, recipe and review result",async()=>{
 fx.orders.mockResolvedValue([picked,{...picked,id:"12345678-1234-4234-8234-123456789abc",scheduled_for:"2026-12-29"}]);fx.shop.mockResolvedValue([stock]);fx.actions.mockResolvedValue([]);
 await open(session());fireEvent.click(await screen.findByTestId("material-order-open"));put("day",q.work_day);
 put("line",q.order_id+":1");put("stock",q.stock_id);put("output-basis","1");put("material-basis","200");fireEvent.click(screen.getByTestId("material-order-attest"));
 expect(screen.getByTestId("material-order-review")).toBeEnabled();put("day","2026-12-29");
 expect(screen.getByTestId("material-order-line")).toHaveValue("");
 expect(screen.queryByTestId("material-order-review")).toBeNull();
 expect(screen.queryByTestId("material-order-result")).toBeNull();
});

test("hiding amounts retires the admitted dates and pending recipe before displaying a result",async()=>{
 const wait=delayed<Response>();const pull=vi.fn(async()=>wait.promise);vi.stubGlobal("fetch",pull);
 const {owner,change}=await ready();fireEvent.click(screen.getByTestId("material-order-review"));
 await change({...owner,hideAmounts:true});await act(async()=>wait.yes(new Response(wire.body,{headers:wire.headers})));
 expect(screen.queryByTestId("material-order-day")).toBeNull();expect(screen.queryByTestId("material-order-result")).toBeNull();expect(pull).toHaveBeenCalledTimes(1);
 await change(owner);fireEvent.click(await screen.findByTestId("material-order-open"));
 expect(screen.getByTestId("material-order-day")).toHaveValue("");expect(screen.queryByTestId("material-order-line")).toBeNull();
});


test.each([["en","2०0","200"],["te","౨0౦","౨౦౦"],["hi","२०౦","२००"]] as const)("mixed recipe digits are held visibly in %s until corrected and re-confirmed",async (locale,mixed,corrected)=>{
 const pull=mockPull();await ready(locale);
 put("material-basis",mixed);expect(screen.getByTestId("material-order-material-basis")).toHaveAttribute("aria-invalid","true");
 expect(screen.getByTestId("material-order-mixed-digits")).toBeVisible();
 fireEvent.click(screen.getByTestId("material-order-attest"));
 expect(screen.getByTestId("material-order-review")).toBeDisabled();
 fireEvent.click(screen.getByTestId("material-order-review"));expect(pull).not.toHaveBeenCalled();
 put("material-basis",corrected);expect(screen.queryByTestId("material-order-mixed-digits")).toBeNull();
 expect(screen.getByTestId("material-order-review")).toBeDisabled();
 fireEvent.click(screen.getByTestId("material-order-attest"));expect(screen.getByTestId("material-order-review")).toBeEnabled();
 fireEvent.click(screen.getByTestId("material-order-review"));
 expect(await screen.findByTestId("material-order-required")).toHaveTextContent("150 g");expect(pull).toHaveBeenCalledTimes(1);
});
test("mixed digits never produce a request in either recipe field, including fractional measures",()=>{
 type Row=Parameters<typeof materialOrders>[0][number];
 const l=materialOrders([picked as unknown as Row],q.work_day)[0],s={id:q.stock_id,name:"Material",unit:"g",recorded:90000,version:7};
 for(const mixed of ["1०","౧0","१౦","1.౫","१.5","౧.५"]){
  expect(materialRequest(l,s,mixed,"200",true)).toBeNull();
  expect(materialRequest(l,s,"1",mixed,true)).toBeNull();
 }
 for(const [out,material] of [["1","200"],["౧","౨౦౦"],["१","२००"]]){
  const r=materialRequest(l,s,out,material,true);
  expect(r?.recipe.output_quantity).toBe("1");expect(r?.recipe.material_quantity).toBe("200");
 }
});
