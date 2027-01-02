import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useState } from "react";
import type { OwnerPlannerPort } from "../features/cofounder_context/planner-owner-live-api";
import type { AuthTokenResponse, VentureCaseResponse } from "../api/client";

const A="a1000000-0000-4000-8000-000000000001", B="a1000000-0000-4000-8000-000000000002";
const PLAN="11111111-1111-4111-8111-111111111111", OTHER="22222222-2222-4222-8222-222222222222";
const row=(id:string,label:string,rev:number):VentureCaseResponse=>({
  id,venture_id:id,label,entry_mode:"challenge_idea",business_category:"custom",status:"active",case_revision:rev,
  work_place:"Test work",sell_place:"Test sell",channel:"Test pickup",authored_text:"Test idea",confirmed_facts:{},withdrawn_dependencies:[],
  created_at:"2027-01-02T00:00:00Z",updated_at:"2027-01-02T00:00:00Z",
});
const noop=()=>{};
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();document.cookie="sahayak_csrf=;Max-Age=0;path=/";});
async function setup({ focused = true, separatePlan = false, listFailure = false, ordinaryOwner = false, canonicalOwner = false, legacyEntry=false, linkedLegacy=false, cachedLinked=false } = {}){
  vi.resetModules();
  vi.stubEnv("VITE_RENDER_AUTH_TEST",ordinaryOwner?"false":"true");vi.stubEnv("VITE_USE_COOKIE_SESSION","true");vi.stubEnv("VITE_ENABLE_ORDER_LEDGER_UI","false");
  vi.stubGlobal("fetch",vi.fn(()=>Promise.reject(Error("No network"))));
  // Test actual tab containment and the case panel, not independent stock/finance UI internals.
  vi.doMock("../app/lazyScreens",async()=>({
    F01UnderstandShell:()=>null,F02StartShell:()=>null,F03MoneyShell:()=>null,
    F04OperateShell:({stockOnly}:{stockOnly:boolean})=><div data-testid="test-stock-route">{String(stockOnly)}</div>,
    F05SupportShell:(await import("../features/f05_support")).F05SupportShell,
  }));
  const {apiClient}=await import("../api/client");
  const {SessionProvider,useSession}=await import("../app/SessionProvider");
  const {MyBusinessView}=await import("../screens/MyBusinessView");
  const {FALLBACK_DOMAIN_PACKS}=await import("../i18n/domainPacksFallback");
  const {getTranslations}=await import("../i18n");
  const {EMPTY_COFOUNDER_STATE}=await import("../app/coFounderStore");
  let owner=A,revision=1;
  document.cookie="sahayak_csrf=workspace-test;path=/";
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(Error("offline"));
  vi.spyOn(apiClient,"getMe").mockImplementation(async()=>({id:owner,display_name:"Test founder",has_pin:false,
    inactivity_timeout_sec:300,preferred_language:"en-IN",pin_failed_attempts:0,practice_mode_enabled:false}));
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"retail_vending",entry_mode:"already_running",
    offering_name:"Test profile",unit_label:"pack",daily_hours:"2",skills:[],equipment:[],status:"confirmed",economic_archetype:"make_to_order",
    offer_card_type:"menu",requires_fssai:false,version:1});
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(Error("offline"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({consents:[],dpdp_notice:"Test"});
  const listCases=vi.spyOn(apiClient,"listVentureCases").mockImplementation(async()=>{if(listFailure)throw Error("offline");return {cases:owner===A?[row(OTHER,"Test second business",1),row(PLAN,"Test primary business",revision)]:[]};});
  vi.spyOn(apiClient,"listVentureQuotes").mockResolvedValue({quotes:[]});
  const writes=vi.spyOn(apiClient,"createVentureCase");
  const link=vi.spyOn(apiClient,"linkExistingVentureOrder").mockRejectedValue(Error("G2 cannot link an order"));
  const workspaceRead=vi.spyOn(apiClient,"getVentureOrderWorkspace").mockRejectedValue(Error("G2 cannot read the link workspace"));
  const caseEdit=vi.spyOn(apiClient,"updateVentureCase").mockRejectedValue(Error("G2 cannot update case details"));
  const pack=FALLBACK_DOMAIN_PACKS[0]!;
  const ask=vi.fn();
  const testOwnerPort={mode:"owner_live_api",owner_id:A,session_generation:2,isCurrent:()=>true} as unknown as OwnerPlannerPort;
  function Host(){
    const s=useSession();
    const [portReady,setPortReady]=useState(false),[,setPing]=useState(0);
    const login=(id:string)=>{owner=id;s.setSessionFromAuth({founder_id:id,display_name:"Test founder",access_token:"synthetic",csrf_token:"workspace-test",preferred_language:"en-IN"} as AuthTokenResponse)};
    return <><button onClick={()=>login(A)}>Login A</button><button onClick={()=>login(B)}>Login B</button>{ordinaryOwner&&<><button onClick={()=>setPortReady(true)}>Verified port arrives</button><button onClick={()=>setPing(v=>v+1)}>Rerender host</button></>}
      {s.phase==="authenticated"&&<MyBusinessView canonicalOwnerProfile={canonicalOwner} legacyDurableCaseProfile={legacyEntry||linkedLegacy} legacyRecordEntry={legacyEntry} ownerPlannerSelectedId={linkedLegacy?PLAN:undefined} ownerPlannerPort={ordinaryOwner&&portReady&&s.founderId===A?testOwnerPort:undefined} t={getTranslations(s.effectiveLanguage)} language={s.effectiveLanguage} authToken={s.authToken}
        hideAmounts={s.hideAmounts} silentMode practiceMode={s.practiceMode} founderName={s.founderName} domainPacks={[pack]} activePack={pack} sliceFlags={s.sliceFlags}
        onboarding={{businessCategory:"retail_vending",entryMode:"already_running",offeringName:"Test profile",unitLabel:"pack",skills:[],dailyHours:2,equipment:[],totalSavingsInr:0,householdReserveInr:0,businessLimitInr:0,confirmed:false}}
        capitalFirewall={s.capitalFirewall} effectiveBusinessLimit={0} savedState={separatePlan?{...EMPTY_COFOUNDER_STATE,approvedPlan:{businessCategory:"retail_vending",offeringName:"Separate test operating plan",unitLabel:"pack",startupCostInr:0,totalSavingsInr:1000,householdReserveInr:500,businessLimitInr:500,expectedDailyProfitMinInr:20,expectedDailyProfitMaxInr:40,firstThreeSteps:[],schemes:[],approvedAt:"2027-01-02T00:00:00.000Z",...(linkedLegacy||cachedLinked?{ventureId:PLAN}:{})}}:EMPTY_COFOUNDER_STATE} initialTab="plan" focusedTask={focused?"plan":undefined}
        onUpdateOnboarding={noop} onSelectCategory={noop} onStartPractice100={noop} onOpenMoneySafety={noop} onPendingSyncChange={noop} onAskCoFounder={ask} onCaptionUpdate={noop}/>}
    </>;
  }
  render(<SessionProvider initialLanguage="en" requireFreshAuth><Host/></SessionProvider>);
  fireEvent.click(screen.getByRole("button",{name:"Login A"}));
  await act(async()=>{await vi.dynamicImportSettled();});
  if(ordinaryOwner){await screen.findByTestId("biz-venture-cases-toggle");}
  else{if(!focused)fireEvent.click(await screen.findByTestId("biz-venture-cases-toggle"));
  if(listFailure)await screen.findByTestId("venture-cases-error");else await screen.findByTestId("venture-case-item-"+PLAN);}
  return {writes,link,workspaceRead,caseEdit,ask,listCases,advanceRevision:()=>{revision=4;}};
}
test("owner chooses an exact saved case, returns to refreshed revision after stock, and retires case context at account replacement",async()=>{
 const f=await setup();
 // Two already-saved cases: don't infer the current business.
 expect(screen.queryByTestId("venture-case-selected")).toBeNull();
 expect(screen.queryByTestId("venture-case-create-form")).toBeNull();
 fireEvent.click(screen.getByTestId("venture-case-item-"+PLAN));
 await screen.findByTestId("venture-current-next-check");
 // The actual signed-in auth-test case can navigate its account-wide tasks,
 // but association and case detail changes belong to the ordinary owner profile.
 expect(screen.queryByTestId("venture-order-links-open")).toBeNull();
 expect(screen.queryByTestId("venture-workspace-edit")).toBeNull();
 fireEvent.click(screen.getByTestId("venture-workspace-task-stock"));
 expect(await screen.findByTestId("venture-operating-origin")).toHaveTextContent("Test primary business");
 expect(await screen.findByTestId("test-stock-route")).toHaveTextContent("true");
 f.advanceRevision();fireEvent.click(screen.getByTestId("venture-operating-return"));
 await waitFor(()=>expect(screen.getByTestId("venture-case-selected")).toHaveTextContent("Version 4"));
 expect(screen.getByTestId("venture-case-selected")).toHaveTextContent("Test primary business");
 expect(screen.getByTestId("venture-case-selected")).not.toHaveTextContent("Test second business");
 expect(screen.queryByTestId("venture-case-create-form")).toBeNull();
 fireEvent.click(screen.getByTestId("venture-workspace-task-schemes"));
 expect(await screen.findByTestId("official-source-case-label")).toHaveTextContent("Test primary business");
 expect(screen.getByTestId("official-source-case-work-area")).toHaveTextContent("Test work");
 expect(screen.queryByTestId("official-source-topic-directory")).toBeNull();
 fireEvent.click(screen.getByTestId("official-source-case-confirm"));
 expect(await screen.findByTestId("official-source-case-confirmed")).toBeVisible();
 expect(screen.getByTestId("official-source-topic-directory")).toBeVisible();
 // A made-up or ambiguous work label does not become an official area choice.
 expect(screen.getByTestId("regional-public-area")).toHaveValue("");
 expect(screen.queryByTestId("regional-public-link")).toBeNull();
 fireEvent.click(screen.getByTestId("venture-operating-return"));
 await waitFor(()=>expect(screen.getByTestId("venture-case-selected")).toHaveTextContent("Version 4"));
 fireEvent.click(screen.getByTestId("venture-workspace-task-stock"));
 await screen.findByTestId("venture-operating-origin");
 fireEvent.click(screen.getByRole("button",{name:"Login B"}));
 await waitFor(()=>expect(screen.queryByTestId("venture-operating-origin")).toBeNull());
 expect(f.writes).not.toHaveBeenCalled();expect(f.link).not.toHaveBeenCalled();
 expect(f.workspaceRead).not.toHaveBeenCalled();expect(f.caseEdit).not.toHaveBeenCalled();
},60000);

test("ordinary business page puts canonical saved plans first and distinguishes a separate operating plan",async()=>{
 const f=await setup({focused:false});
 const legacy=screen.getByTestId("separate-operating-plan-section");
 const saved=screen.getByTestId("venture-case-item-"+PLAN);
 expect(saved.compareDocumentPosition(legacy)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(legacy).toHaveTextContent("No separate operating plan has been approved");
 expect(screen.queryByText(/No business plan saved yet/)).toBeNull();
 fireEvent.click(saved);
 expect(await screen.findByTestId("venture-case-selected")).toHaveTextContent("Test primary business");
 fireEvent.click(screen.getByRole("button",{name:"Login B"}));
 await screen.findByText("No plan saved yet. Add a plan to check it.");
 expect(screen.queryByText("Test primary business")).toBeNull();
 expect(f.writes).not.toHaveBeenCalled();
},60000);
test("a separately approved operating plan is shown without asserting a link to the saved business",async()=>{
 await setup({focused:false,separatePlan:true});
 const legacy=screen.getByTestId("separate-operating-plan-section");
 expect(legacy).toHaveTextContent("Separate approved operating plan");
 expect(legacy).toHaveTextContent("Separate test operating plan");
 expect(legacy).toHaveTextContent("not automatically linked");
 expect(screen.getByTestId("venture-case-item-"+PLAN)).toHaveTextContent("Test primary business");
},60000);
test("an unreadable owner list is not called empty",async()=>{
 await setup({focused:false,listFailure:true});
 expect(screen.getByTestId("venture-cases-error")).toBeVisible();
 expect(screen.queryByText("No plan saved yet. Add a plan to check it.")).toBeNull();
},60000);

test("verified ordinary owner's saved businesses open once when port hydration arrives, without auto-selecting or reopening after manual close",async()=>{
 const f=await setup({focused:false,ordinaryOwner:true});
 expect(screen.queryByTestId("venture-case-item-"+PLAN)).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Verified port arrives"}));
 expect(await screen.findByTestId("venture-case-item-"+PLAN)).toBeVisible();
 expect(screen.queryByTestId("venture-case-selected")).toBeNull();
 fireEvent.click(screen.getByTestId("biz-venture-cases-toggle"));
 await waitFor(()=>expect(screen.queryByTestId("venture-case-item-"+PLAN)).toBeNull());
 fireEvent.click(screen.getByRole("button",{name:"Rerender host"}));
 expect(screen.getByTestId("biz-venture-cases-toggle")).toHaveAttribute("aria-expanded","false");
 expect(f.writes).not.toHaveBeenCalled();
},60000);
test("canonical owner keeps old worksheet separate and sends deliberate planning action to primary route without creating a case",async()=>{
 const f=await setup({focused:false,ordinaryOwner:true,canonicalOwner:true,separatePlan:true});
 fireEvent.click(screen.getByRole("button",{name:"Verified port arrives"}));
 expect(await screen.findByTestId("venture-case-item-"+PLAN)).toBeVisible();
 expect(screen.queryByTestId("separate-operating-plan-section")).toBeNull();
 expect(screen.queryByTestId("approved-business-plan-card")).toBeNull();
 expect(screen.getByTestId("canonical-legacy-worksheet-note")).toHaveTextContent("Older worksheet on this device (not linked)");
 expect(screen.getByTestId("canonical-legacy-worksheet-note")).not.toHaveTextContent("Separate test operating plan");
 fireEvent.click(screen.getByTestId("canonical-owner-open-planning"));
 expect(f.ask).toHaveBeenCalledTimes(1);
 expect(f.writes).not.toHaveBeenCalled();
},60000);

 test("legacy direct records entry after fresh auth opens owned list without selecting an unrelated case",async()=>{
 const f=await setup({focused:false,ordinaryOwner:true,legacyEntry:true});
 expect(await screen.findByTestId("venture-case-item-"+PLAN)).toBeVisible();
 expect(screen.getByTestId("venture-case-item-"+OTHER)).toBeVisible();
 expect(screen.queryByTestId("venture-case-selected")).toBeNull();
 expect(screen.queryByTestId("separate-operating-plan-section")).toBeNull();
 expect(screen.getByTestId("biz-manual-edit-plan")).toBeVisible();
 expect(f.writes).not.toHaveBeenCalled();
 },60000);
 test("legacy approved receipt selects exact durable case and does not display duplicate local worksheet",async()=>{
 const f=await setup({focused:false,ordinaryOwner:true,linkedLegacy:true,separatePlan:true});
 expect(await screen.findByTestId("venture-case-selected")).toHaveTextContent("Test primary business");
 expect(screen.queryByTestId("approved-business-plan-card")).toBeNull();
 expect(screen.queryByTestId("canonical-legacy-worksheet-note")).toBeNull();
 expect(f.writes).not.toHaveBeenCalled();
 },60000);

 test("generic legacy business visit with a cached linked ID never auto-fetches cases; manual checks remain",async()=>{
 const f=await setup({focused:false,ordinaryOwner:true,separatePlan:true,cachedLinked:true});
 expect(f.listCases).not.toHaveBeenCalled();
 expect(screen.getByTestId("biz-manual-edit-plan")).toBeVisible();
 expect(screen.queryByTestId("approved-business-plan-card")).toBeNull();
 fireEvent.click(screen.getByTestId("biz-venture-cases-toggle"));
 expect(await screen.findByTestId("venture-case-item-"+PLAN)).toBeVisible();
 expect(f.listCases).toHaveBeenCalled();expect(f.writes).not.toHaveBeenCalled();
 },60000);
