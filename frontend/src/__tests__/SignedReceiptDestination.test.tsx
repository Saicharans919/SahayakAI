import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import type {ReactNode} from "react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {App} from "../App";
import {getTranslations} from "../i18n";
import {apiClient,type CoFounderTurnResponse} from "../api/client";
import {EMPTY_COFOUNDER_STATE,currentPlanSummary,loadCoFounderState,saveCoFounderState,approveLedgerRow,approvePricing,approveVenture,profitBelongsToPlan,type ApprovedBusinessPlan,type ApprovedProfitCheck} from "../app/coFounderStore";
import type {SessionContextValue} from "../app/SessionProvider";
const fx=vi.hoisted(()=>({apply:vi.fn(),stream:vi.fn(),fetch:vi.fn(),session:null as SessionContextValue|null}));
vi.mock("../app/SessionProvider",()=>({SessionProvider:({children}:{children:ReactNode})=>children,useSession:()=>fx.session!}));
vi.mock("../api/client",async load=>{const real=await load<typeof import("../api/client")>();const denied=Object.fromEntries(Object.keys(real.apiClient).map(k=>[k,async()=>{throw Error("offline mock: "+k);}]));
  return {...real,apiClient:{...denied,coFounderStream:fx.stream,coFounderApply:fx.apply,listConsents:async()=>({consents:[]}),listFinancialScenarios:async()=>[],listPilotExperiments:async()=>[]}};});
const g=(id:string)=>screen.getByTestId(id),q=(id:string)=>screen.queryByTestId(id),click=(id:string)=>fireEvent.click(g(id)),noop=()=>{};
const plan:ApprovedBusinessPlan={businessCategory:"food",offeringName:"Fixture bread",unitLabel:"loaf",startupCostInr:0,totalSavingsInr:0,householdReserveInr:0,businessLimitInr:0,expectedDailyProfitMinInr:0,expectedDailyProfitMaxInr:0,firstThreeSteps:[],schemes:[],approvedAt:"2030-01-02T00:00:00.000Z"};
function currentSession():SessionContextValue{return {phase:"authenticated",generation:1,authToken:"fixture-token",founderId:"fixture-receipt-owner",founderName:"Fixture",hasPin:true,inactivityTimeoutSec:300,language:"en",effectiveLanguage:"en",theme:"light",silentMode:true,slowVoice:false,practiceMode:false,hideAmounts:false,bootstrap:null,sliceFlags:{ENABLE_OFFLINE_SYNC:false},domainPacks:[],consents:[],capitalFirewall:null,hydrating:false,selectLanguage:noop,setTheme:noop,setSilentMode:noop,toggleSilentMode:noop,setSlowVoice:noop,toggleSlowVoice:noop,setPracticeMode:noop,togglePracticeMode:noop,setHideAmounts:noop,toggleHideAmounts:noop,lockNow:noop,unlockSession:noop,setSessionFromAuth:noop,setSessionFromQaReset:noop,refreshAccount:async()=>{},refreshCapitalFirewall:async()=>null,refreshConsents:async()=>{},logoutAndPurge:async()=>{},setHasPin:noop,setInactivityTimeoutSec:noop,setSliceFlags:noop} as SessionContextValue;}
beforeEach(()=>{fx.session=currentSession();vi.clearAllMocks();vi.stubGlobal("fetch",fx.fetch);window.history.replaceState(null,"","/");window.localStorage.clear();});
afterEach(()=>{try{expect(fx.fetch).not.toHaveBeenCalled();}finally{cleanup();vi.unstubAllGlobals();window.localStorage.clear();window.history.replaceState(null,"","/");}});
const turn:CoFounderTurnResponse={turn_id:"synthetic-receipt",assistant_reply:"Review this entry",spoken_reply:"Review this entry",language_code:"en",intent:"record_money",workflow_stage:"S5_DAILY_RUN",completed_stages:[],transcript:"",provider:"fixture",resolved_area_type:"metro",
  proposal:{proposal_id:"synthetic-sale",title:"Sale",summary:"Review",can_approve:true,intent:"record_money",money_drafts:[{action_id:"bread",action_type:"sale",amount_inr:"20.00",item:"Fixture loaf",localized_action_label:"Sale",note:"",counterparty_label:"",capital_reserve_warning:false,over_limit_by_inr:"0",expected_record_version:1,preview_hash:"a".repeat(64),expires_at:"2100-01-01T00:00:00Z"}]}};
async function draft(){
  fx.stream.mockImplementation(async()=>({turn,proposals:[],error:null,founder_case:null})); render(<App initialLanguage="en"/>);
  fireEvent.click(await screen.findByTestId("starter-prompt-1",{},{timeout:10000}));
  fireEvent.change(g("personal-context-state"),{target:{value:"Andhra Pradesh"}});fireEvent.change(g("personal-context-hours"),{target:{value:"2"}});click("personal-context-confirm");click("cofounder-send-btn");
  fireEvent.click(await screen.findByTestId("proposal-approve-btn",{}, {timeout:8000}));
}
it("a verified signed sale opens Ledger exactly once; revisiting normally opens Plan without writing again",async()=>{
  fx.apply.mockImplementation(async(body:Parameters<typeof apiClient.coFounderApply>[0])=>({applied:true,apply_type:"money_entry",persisted_remotely:true,message:"Saved",transaction_id:"synthetic-accepted",capital_reserve_warning:false,over_limit_by_inr:"0",money_receipt:{operation_id:body.money_entry!.operation_id,action_type:"sale",amount_inr:"20.00"}}));
  await draft();fireEvent.click(await screen.findByTestId("proposal-view-business-btn"));await waitFor(()=>expect(g("biz-tab-ledger")).toHaveAttribute("aria-selected","true"));
  expect(await screen.findByTestId("approved-ledger-entry",{},{timeout:8000})).toHaveTextContent("20");click("nav-cofounder");await screen.findByTestId("cofounder-workspace");click("nav-business");
  await waitFor(()=>expect(g("biz-tab-plan")).toHaveAttribute("aria-selected","true"));expect(fx.apply).toHaveBeenCalledTimes(1);
},20000);
it("an unknown result opens a read-only Ledger: no save, entry form, retry, or claimed receipt",async()=>{
  fx.apply.mockRejectedValue(new Error("lost offline fixture reply"));await draft();
  const status=await screen.findByTestId("proposal-save-unknown");fireEvent.click(within(status).getByRole("button",{name:getTranslations("en").cofounder.viewInBusiness}));
  await screen.findByTestId("receipt-readonly");expect(g("biz-tab-ledger")).toHaveAttribute("aria-selected","true");
  expect(q("open-money-safety")).toBeNull();expect(q("biz-tab-profit")).toBeNull();expect(q("approved-ledger-entry")).toBeNull();expect(fx.apply).toHaveBeenCalledTimes(1);
},20000);
it("never associates standalone, same-title prior approval, wrong title, or malformed legacy date to current venture milestones",()=>{
  const check:ApprovedProfitCheck={id:"f",scenarioName:"Fixture estimate",businessTitle:plan.offeringName,sellingPriceInr:20,unitCostInr:7,unitsPerDay:2,actualProfitInr:26,approvedAt:plan.approvedAt};
  const row={id:"fixture",actionType:"udhaar_sale" as const,localizedActionLabel:"Sale",amountInr:12,item:"Fixture",note:"",approvedAt:plan.approvedAt,persistedRemotely:true};
  const alone=approveLedgerRow(approvePricing(EMPTY_COFOUNDER_STATE,check,"remote",null,false),row,null,false);
  expect(alone.completedStages).toEqual([]);expect(alone.entries).toHaveLength(1);expect(alone.profitChecks).toHaveLength(1);
  const current=approveVenture(alone,plan,"remote",false);const priced=approvePricing(current,check,"remote",plan.approvedAt,false);
  const renewal=approveVenture(priced,{...plan,approvedAt:"2030-03-03T00:00:00.000Z"},"remote",false);
  expect(renewal.completedStages).toEqual(["S1_IDEA_SETUP"]);expect(profitBelongsToPlan(priced.profitChecks[0]!,renewal.approvedPlan)).toBe(false);
  expect(profitBelongsToPlan({...check,ventureAtApproval:plan.approvedAt,businessTitle:"Other"},plan)).toBe(false);
  for(const stamp of ["","old", "2030-02-31T00:00:00.000Z"])expect(profitBelongsToPlan({...check,ventureAtApproval:stamp},{...plan,approvedAt:stamp})).toBe(false);
});

function savedPlan(){return approveVenture(EMPTY_COFOUNDER_STATE,plan,"device",false);}
it("only a source-backed exact current approval can identify a returning founder's plan",()=>{
  const saved=savedPlan(),owner="synthetic-legacy-scope";expect(currentPlanSummary(saved)).toEqual({title:plan.offeringName,unit:"loaf",approval:plan.approvedAt});
  for(const state of [EMPTY_COFOUNDER_STATE,{...saved,milestoneEvidence:{}},{...saved,milestoneVentureApproval:null},{...saved,milestoneVentureApproval:"2031-01-02T00:00:00.000Z"},{...saved,approvedPlan:{...plan,approvedAt:"2031-01-02T00:00:00.000Z"}},approveVenture(EMPTY_COFOUNDER_STATE,plan,"device",true)])expect(currentPlanSummary(state)).toBeNull();
  for(const title of ["","OTP: 1234","ID: 123456","Bank account 123456","unsafe@example.com", "<secret>"])expect(currentPlanSummary({...saved,approvedPlan:{...plan,offeringName:title}})).toBeNull();
  expect(currentPlanSummary({...saved,approvedPlan:{...plan,unitLabel:"OTP: 1234"}})?.unit).toBeNull();
  localStorage.setItem("sahayak_cofounder_state:"+owner,JSON.stringify({...saved,milestoneVentureApproval:"2029-01-02T00:00:00.000Z"}));
  const loaded=loadCoFounderState(owner);expect(loaded.approvedPlan?.offeringName).toBe(plan.offeringName);expect(currentPlanSummary(loaded)).toBeNull();expect(loaded.completedStages).not.toContain("S1_IDEA_SETUP");
});
it.each(["en","te","hi","kn","ta","ml"] as const)("%s returning owner can inspect their own plan, draft their own problem, or choose existing records without a new transaction",async(language)=>{
  const owner=fx.session!.founderId!;fx.session={...fx.session!,language,effectiveLanguage:language};saveCoFounderState(savedPlan(),owner);
  const storage=vi.spyOn(Storage.prototype,"setItem");render(<App initialLanguage={language}/>);
  const start=await screen.findByTestId("returning-owner-start",{},{timeout:9000});expect(start).toHaveTextContent(plan.offeringName);
  expect(q("starter-prompt-0")).toBeNull();click("returning-owner-other");expect(g("starter-prompt-0")).toBeVisible();click("returning-owner-other");expect(q("starter-prompt-0")).toBeNull();
  click("returning-owner-plan");const summary=g("returning-owner-summary");expect(summary).toHaveTextContent("loaf");expect(summary).not.toHaveTextContent(/₹|2030/);
  fireEvent.change(g("cofounder-text-input"),{target:{value:"Which buyer should I ask first?"}});click("returning-owner-question");expect(g("cofounder-text-input")).toHaveValue("Which buyer should I ask first?");
  const before=storage.mock.calls.filter(([k])=>k==="sahayak_cofounder_state:"+owner).length;click("returning-owner-records");await waitFor(()=>expect(g("biz-tab-ledger")).toHaveAttribute("aria-selected","true"),{timeout:9000});
  expect(q("approved-ledger-entry")).toBeNull();expect(q("receipt-readonly")).toBeNull();expect(fx.apply).not.toHaveBeenCalled();expect(fx.stream).not.toHaveBeenCalled();expect(storage.mock.calls.filter(([k])=>k==="sahayak_cofounder_state:"+owner)).toHaveLength(before);
  click("nav-cofounder");await screen.findByTestId("returning-owner-start");click("nav-business");await waitFor(()=>expect(g("biz-tab-plan")).toHaveAttribute("aria-selected","true"));storage.mockRestore();
},20000);
it("a different owner with no current approval still sees normal discovery; an old record-list control cannot open their records",async()=>{
  saveCoFounderState(savedPlan(),fx.session!.founderId);const {rerender}=render(<App initialLanguage="en"/>);
  const records=await screen.findByTestId("returning-owner-records",{},{timeout:8000});const old=Reflect.get(records,Object.keys(records).find(k=>k.startsWith("__reactProps$"))!).onClick;
  fx.session={...fx.session!,founderId:"synthetic-second-owner",authToken:"fake-b",generation:2};rerender(<App initialLanguage="en"/>);await screen.findByTestId("starter-prompt-0");expect(q("returning-owner-start")).toBeNull();old();expect(q("biz-tab-ledger")).toBeNull();expect(fx.apply).not.toHaveBeenCalled();expect(fx.stream).not.toHaveBeenCalled();
});
