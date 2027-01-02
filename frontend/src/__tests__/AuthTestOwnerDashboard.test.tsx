import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, afterEach, afterAll, expect, test, vi } from "vitest";
import type {AuthTokenResponse, VentureCaseResponse} from "../api/client";

const B="a1000000-0000-4000-8000-000000000002";
const caseId="b2000000-0000-4000-8000-000000000002";
const saved:VentureCaseResponse={id:caseId,venture_id:caseId,label:"Test Bag Repair",authored_text:"Test Repair bags",entry_mode:"challenge_idea",
  business_category:"custom",work_place:"Test Kurnool",sell_place:"Test Kurnool",channel:"Test Direct",confirmed_facts:{founder_skill:"Test Sewing"},status:"active",case_revision:1,created_at:"2030-01-01T00:00:00Z",updated_at:"2030-01-01T00:00:00Z",withdrawn_dependencies:[]};
let BlueprintApp:typeof import("../BlueprintApp").BlueprintApp;
let api:typeof import("../api/client").apiClient;
beforeAll(async()=>{
  for(const [key,val] of Object.entries({
    VITE_RENDER_AUTH_TEST:"true", VITE_RENDER_READ_ONLY_STAGING:"false",VITE_USE_COOKIE_SESSION:"true",
    VITE_ENABLE_ORDER_LEDGER_UI:"true",VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API:"false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE:"false",VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION:"false",
    VITE_ENABLE_LOCAL_OPENING_VOICE:"false",VITE_ENABLE_LOCAL_DECISION_READ_ALOUD:"false",
  }))vi.stubEnv(key,val);
  ({BlueprintApp}=await import("../BlueprintApp"));
  ({apiClient:api}=await import("../api/client"));
  // Preload actual lazy owner screens. These tests inspect navigation and
  // privacy; cold-start/device timing belongs in the browser workflow.
  await import("../App");await import("../screens/MyBusinessView");
  await import("../features/venture_cases/OwnerVentureCasesPanel");
  await import("../features/order_ledger/OrderLedgerPanel");
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();history.replaceState(null,"","/");localStorage.clear()});
afterAll(()=>vi.unstubAllEnvs());
const get=(id:string)=>screen.getByTestId(id);
const click=(id:string)=>fireEvent.click(get(id));
const absent=(id:string)=>expect(screen.queryByTestId(id)).toBeNull();
const change=(id:string,value:string)=>fireEvent.change(get(id),{target:{value}});
function retain(id:string){const n=get(id),k=Object.keys(n).find(key=>key.startsWith("__reactProps$"))!;return (n as unknown as Record<string,{onClick:()=>void}>)[k].onClick;}
async function signedIn(locale:"en"|"hi"|"te",options:{cases?:VentureCaseResponse[];incomingOrder?:boolean;stayOnPlan?:boolean}={}) {
  const denied=vi.fn().mockRejectedValue(Error("No nonfixture network"));vi.stubGlobal("fetch",denied);
  const owner={id:B,display_name:"Test B",has_pin:false,inactivity_timeout_sec:300,preferred_language:locale,pin_failed_attempts:0,practice_mode_enabled:false};
  vi.spyOn(api,"getBootstrap").mockRejectedValue(Error("offline fixture"));
  const login=vi.spyOn(api,"login").mockResolvedValue({founder_id:B,display_name:"Test B",access_token:"synthetic-only",csrf_token:"synthetic-only",preferred_language:locale} as AuthTokenResponse);
  vi.spyOn(api,"getMe").mockResolvedValue(owner);
  const logout=vi.spyOn(api,"logout").mockResolvedValue({logged_out:true,purge_local_cache_required:true});
  vi.spyOn(api,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",offering_name:"",unit_label:"",daily_hours:"0",skills:[],equipment:[],status:"proposed",economic_archetype:"buy_resell",offer_card_type:"catalogue",requires_fssai:false,version:1});
  vi.spyOn(api,"getCapitalFirewall").mockRejectedValue(Error("not reviewed"));
  vi.spyOn(api,"listConsents").mockResolvedValue({consents:[],dpdp_notice:"Synthetic test"});
  vi.spyOn(api,"updatePreferences").mockResolvedValue(owner);
  const ventures=vi.spyOn(api,"listVentureCases").mockResolvedValue({cases:options.cases??[saved]});
  vi.spyOn(api,"listVentureQuotes").mockResolvedValue({quotes:[]});
  const orders=vi.spyOn(api,"listOrders").mockResolvedValue([]);
  const stocks=vi.spyOn(api,"listInventory").mockResolvedValue([]);
  vi.spyOn(api,"getDailyActions").mockResolvedValue([]);
  const resources=vi.spyOn(api,"listSupportResources").mockResolvedValue([]);
  vi.spyOn(api,"listReferrals").mockResolvedValue([]);
  const writes=[vi.spyOn(api,"createVentureCase").mockRejectedValue(Error("No write")),vi.spyOn(api,"createOrder").mockRejectedValue(Error("No write")),vi.spyOn(api,"upsertInventory").mockRejectedValue(Error("No write")),vi.spyOn(api,"recordOrderLedgerEvent").mockRejectedValue(Error("No write"))];
  render(<BlueprintApp/>);click("start-select-"+locale);
  if(options.incomingOrder){
    click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:20000});
    click("local-founder-mode-operate");click("local-founder-existing-owner-tasks-toggle");click("auth-task-orders");
  }else click("auth-test-sign-in");
  await screen.findByTestId("auth-screen",{}, {timeout:20000});
  change("auth-phone-input","0000000002");change("auth-password-input","offline-fixture-only");click("auth-submit-btn");
  if(options.incomingOrder){
    await screen.findByTestId("order-ledger-panel",{}, {timeout:20000});
    await waitFor(()=>expect(orders).toHaveBeenCalled());expect(ventures).not.toHaveBeenCalled();
    absent("auth-test-task-menu");
  }else{
    await screen.findByTestId("venture-cases-panel",{}, {timeout:20000});
    absent("auth-test-task-menu");await waitFor(()=>expect(ventures).toHaveBeenCalled());
    if(options.cases?.length!==0){await screen.findByTestId("venture-case-selected");expect(get("venture-case-authored-text")).toHaveTextContent("Test Repair bags");}
    expect(orders).not.toHaveBeenCalled();expect(stocks).not.toHaveBeenCalled();expect(resources).not.toHaveBeenCalled();
    if(!options.stayOnPlan)click("auth-task-back");
  }
  if(!options.stayOnPlan&&!options.incomingOrder){
    const home=await screen.findByTestId("auth-test-task-menu",{}, {timeout:20000});expect(home).toHaveAttribute("lang",locale);
  }
  expect(login).toHaveBeenCalledTimes(1);
  return {ventures,orders,stocks,resources,logout,safe:()=>{for(const write of writes)expect(write).not.toHaveBeenCalled();expect(denied).not.toHaveBeenCalled()}};
}
test.each(["en","te","hi"] as const)("actual signed-in Test B opens its saved plan first, then one task menu and actual signed-in views (%s)",async locale=>{
  const f=await signedIn(locale);
  expect(within(get("auth-owner-primary-actions")).getAllByRole("button").map(b=>b.dataset.testid)).toEqual(["auth-task-plan","auth-task-orders","auth-task-schemes"]);
  expect(within(get("auth-test-task-menu")).getByRole("heading",{level:1})).toHaveFocus();
  for(const id of ["auth-task-cash","auth-task-stock","auth-task-profit"])absent(id);
  click("auth-task-plan");
  await screen.findByTestId("venture-cases-panel",{}, {timeout:20000});
  await screen.findByTestId("venture-case-selected");
  expect(f.ventures).toHaveBeenCalled();expect(get("venture-case-authored-text")).toHaveTextContent("Test Repair bags");
  click("auth-task-back");
  await screen.findByTestId("auth-test-task-menu");expect(get("auth-task-plan")).toHaveTextContent({en:"Last opened",te:"చివరగా చూసిన పని",hi:"पिछली बार खोला"}[locale]);
  click("auth-task-orders");
  await screen.findByTestId("order-ledger-panel",{}, {timeout:20000});
  await waitFor(()=>expect(f.orders).toHaveBeenCalled());
  expect(get("my-business-view")).toBeVisible();absent("local-founder-route");
  click("auth-task-back");click("auth-owner-more-work");
  expect(get("auth-owner-more-work")).toHaveAttribute("aria-expanded","true");
  expect(get("auth-task-cash")).toBeVisible();expect(get("auth-task-profit")).toBeVisible();
  click("auth-task-stock");
  await screen.findByTestId("f04-stock-check",{}, {timeout:20000});
  click("auth-task-back");click("auth-task-schemes");await waitFor(()=>expect(document.getElementById("business-panel-schemes")).toBeVisible());
  click("auth-task-back");expect(get("auth-task-schemes")).toBeVisible();f.safe();
},60000);
test("closing the other-work disclosure or hiding money retires retained navigation, and a stale owner-home click after leaving cannot change views",async()=>{
  const f=await signedIn("en");
  click("auth-owner-more-work");const closed=retain("auth-task-stock");click("auth-owner-more-work");
  act(closed);expect(get("auth-test-task-menu")).toBeVisible();expect(f.stocks).not.toHaveBeenCalled();
  click("auth-owner-more-work");const beforeHide=retain("auth-task-stock");
  const hide=retain("header-privacy-toggle");act(()=>{hide();beforeHide()});
  expect(get("auth-owner-more-work")).toHaveAttribute("aria-expanded","false");
  absent("auth-task-stock");act(beforeHide);expect(f.stocks).not.toHaveBeenCalled();
  click("header-privacy-toggle");click("auth-owner-more-work");const beforeLeave=retain("auth-task-stock");click("auth-task-cash");
  await screen.findByTestId("order-ledger-panel");act(beforeLeave);expect(get("order-ledger-panel")).toBeVisible();absent("f04-stock-check");
  f.safe();
},60000);

test("signing out removes the home and its last-opened marker; a retained prior owner's button cannot reopen records",async()=>{
  const f=await signedIn("en");
  click("auth-task-orders");await screen.findByTestId("order-ledger-panel");
  click("auth-task-back");expect(get("auth-task-orders")).toHaveTextContent("Last opened");
  const stale=retain("auth-task-orders");click("header-settings-btn");
  await screen.findByTestId("privacy-logout-purge");click("privacy-logout-purge");
  await waitFor(()=>expect(screen.queryByTestId("auth-test-task-menu")).toBeNull());
  await waitFor(()=>expect(f.logout).toHaveBeenCalledTimes(1));
  act(stale);absent("order-ledger-panel");absent("auth-test-task-menu");
  f.safe();
},60000);

test("a new signed-in owner with an empty case list starts on the genuine plan creation entry, not a guessed existing business",async()=>{
  const f=await signedIn("en",{cases:[],stayOnPlan:true});
  absent("venture-case-selected");expect(get("venture-cases-panel")).toBeVisible();
  // The actual case panel can expose a create-entry button or its form; no
  // placeholder saved plan or invented case is displayed.
  expect(screen.queryByTestId("venture-case-create-form")??get("venture-create-toggle")).toBeVisible();
  absent("auth-test-task-menu");expect(f.orders).not.toHaveBeenCalled();f.safe();
},60000);
test("an explicitly chosen existing-business order task stays the first actual signed-in destination",async()=>{
  const f=await signedIn("en",{incomingOrder:true});
  expect(get("order-ledger-panel")).toBeVisible();expect(f.ventures).not.toHaveBeenCalled();f.safe();
},60000);
