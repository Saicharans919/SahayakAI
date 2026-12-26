import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {useState,type ComponentProps} from "react";
import {apiClient} from "../api/client";
import {getTranslations} from "../i18n";
import {CoFounderWorkspace,type CoFounderTurnEntry} from "../screens/CoFounderWorkspace";
import {EMPTY_COFOUNDER_STATE,approvePricing,mergeCoFounderTurnContext,type ApprovedBusinessPlan,type ApprovedProfitCheck} from "../app/coFounderStore";
import {reportedHours,reviewedState} from "../features/cofounder_context/personal-context";
const noop=()=>{},q=(id:string)=>screen.queryByTestId(id),g=(id:string)=>screen.getByTestId(id),click=(id:string)=>fireEvent.click(g(id)),field=(id:string,value:string)=>fireEvent.change(g(id),{target:{value}});
const plan:ApprovedBusinessPlan={businessCategory:"care_repair",offeringName:"Mend handles",unitLabel:"handle",startupCostInr:70,totalSavingsInr:200,householdReserveInr:110,businessLimitInr:90,expectedDailyProfitMinInr:1,expectedDailyProfitMaxInr:2,firstThreeSteps:[],schemes:[],approvedAt:"2030-01-03T02:00:00.000Z"};
const check:ApprovedProfitCheck={id:"fake-check",scenarioName:"A private practice",businessTitle:plan.offeringName,approvedAt:"2030-01-05T12:00:00.000Z",sellingPriceInr:31,unitCostInr:6,unitsPerDay:2,actualProfitInr:50};
type Props=Partial<ComponentProps<typeof CoFounderWorkspace>>;
function Host(props:Props){const [turns,set]=useState<CoFounderTurnEntry[]>([]);return <CoFounderWorkspace language="en" t={getTranslations("en")} silentMode slowVoice={false} hideAmounts={false} authToken="fake-owner-a" practiceMode={false} authenticated
 businessCategory="custom" offeringName="Unapproved input" dailyHours={null} fallbackBusinessLimitInr={9999} fallbackHouseholdReserveInr={199} capitalFirewall={{hydrated:true,businessLimitInr:9999,totalSavingsInr:10000,householdReserveInr:1,spentSoFarInr:0,remainingLimitInr:9999,exceedsBusinessLimit:false}} savedState={EMPTY_COFOUNDER_STATE}
 turns={turns} onTurnsChange={set} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop} {...props}/>;}
function confirm(hours:string,state="Andhra Pradesh"){if(!q("personal-context-state"))click("personal-context-open");field("personal-context-state",state);field("personal-context-hours",hours);click("personal-context-confirm");}
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it("keeps unknown, zero, valid local digits, and unsupported/unknown state distinct",()=>{
 for(const raw of [undefined,null,"",true,NaN,"-1","17",{},Infinity])expect(reportedHours(raw)).toBeNull();expect(reportedHours("०")).toBe(0);expect(reportedHours("౨.౫")).toBe(2.5);
 expect(reviewedState("Kurnool")).toBeNull();expect(reviewedState("other")).toBeNull();expect(reviewedState("Telangana")).toBe("Telangana");
});
it("a typed question survives the hold; no request for unknown, zero, other state, or an unconfirmed edit; sends exactly reviewed facts on a later Send",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));const storage=vi.spyOn(Storage.prototype,"setItem");
 render(<Host savedState={{...EMPTY_COFOUNDER_STATE,state:"Telangana",pincode:"500001",areaType:"metro"}}/>);
 field("cofounder-text-input","Can I test handle repair?");click("cofounder-send-btn");expect(sender).not.toHaveBeenCalled();expect(g("cofounder-text-input")).toHaveValue("Can I test handle repair?");expect(g("personal-context-state")).toHaveValue("");expect(g("personal-context-hours")).toHaveValue("");
 field("personal-context-hours","०");field("personal-context-state","Andhra Pradesh");expect(g("personal-context-confirm")).toBeDisabled();expect(g("personal-context-zero")).toBeVisible();field("personal-context-hours","౨.౫");field("personal-context-state","other");expect(g("personal-context-confirm")).toBeDisabled();field("personal-context-state","Andhra Pradesh");click("personal-context-confirm");expect(sender).not.toHaveBeenCalled();
 click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(1));const body=sender.mock.calls[0]![0];expect(body.founder_context).toMatchObject({daily_hours:"2.5",state:"Andhra Pradesh",pincode:null,area_type:null});expect(body.active_business).toMatchObject({title:null,business_key:null,business_category:null,startup_budget_inr:null,total_savings_inr:null,pricing_snapshot:null});expect(storage).not.toHaveBeenCalled();
});
it("a retained Send cannot send a replaced question, replay after a failed send, or undo a fresh correction",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));render(<Host/>);confirm("3");
 const take=()=>{const form=g("cofounder-text-input").closest("form")!;return Reflect.get(form,Object.keys(form).find(k=>k.startsWith("__reactProps$"))!).onSubmit;};
 const run=(cb:(e:{preventDefault:()=>void})=>void)=>act(()=>cb({preventDefault:noop}));
 field("cofounder-text-input","First question");const old=take();field("cofounder-text-input","Corrected question");run(old);expect(sender).not.toHaveBeenCalled();
 const sent=take();run(sent);await waitFor(()=>expect(g("cofounder-text-input")).toHaveValue("Corrected question"));run(sent);expect(sender).toHaveBeenCalledTimes(1);
 field("cofounder-text-input","New question");run(old);run(sent);click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(2));expect(sender.mock.calls.map(x=>x[0].message)).toEqual(["Corrected question","New question"]);
});
it("a resolver or curated office describes its lookup, never a confirmed or durable founder location",()=>{
 const result={intent:"clarify",workflow_stage:"S1_IDEA_SETUP",resolved_pincode:"500020",resolved_state:"Telangana",resolved_area_type:"metro",proposal:{office_locator:{source:"curated_verified",pincode:"500020",area_type:"metro"}}} as Parameters<typeof mergeCoFounderTurnContext>[1];
 expect(mergeCoFounderTurnContext(EMPTY_COFOUNDER_STATE,result)).toMatchObject({pincode:null,state:null,areaType:null});
 render(<Host savedState={{...EMPTY_COFOUNDER_STATE,pincode:"500020",state:"Telangana",areaType:"metro"}}/>);
 expect(document.querySelector(".cf-location")).toBeNull();expect(document.body).not.toHaveTextContent("500020");
});
it("an account budget never approves a venture; the same name and a later date cannot associate a different venture’s profit",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));const earlier={...check,ventureAtApproval:"2030-01-02T01:00:00.000Z"};
 const state={...EMPTY_COFOUNDER_STATE,approvedPlan:plan,profitChecks:[earlier,check]};const {rerender}=render(<Host savedState={state}/>);confirm("3","Telangana");field("cofounder-text-input","Check the approved plan");click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(1));
 expect(sender.mock.calls[0]![0].active_business).toMatchObject({title:plan.offeringName,business_key:null,business_category:"care_repair",startup_budget_inr:"90",pricing_snapshot:null});
 await waitFor(()=>expect(g("cofounder-send-btn")).toBeEnabled());rerender(<Host savedState={approvePricing(state,check,"remote",plan.approvedAt,false)}/>);click("cofounder-send-btn");
 await waitFor(()=>expect(sender).toHaveBeenCalledTimes(2));expect(sender.mock.calls[1]![0].active_business?.pricing_snapshot).toMatchObject({selling_price_per_unit_inr:31,daily_profit_inr:50});
});
it("editing and removing a location, owner replacement, and hiding retire the prior personal request; no queued automatic send",()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));const {rerender}=render(<Host/>);confirm("2");field("cofounder-text-input","Only this question");
 const form=g("cofounder-text-input").closest("form")!,key=Object.keys(form).find(k=>k.startsWith("__reactProps$"))!,retained=Reflect.get(form,key).onSubmit;
 click("personal-context-open");field("personal-context-state","Telangana");field("personal-context-state","Andhra Pradesh");act(()=>retained({preventDefault:noop}));expect(sender).not.toHaveBeenCalled();
 click("personal-context-confirm");rerender(<Host authToken="fake-owner-b"/>);expect(q("personal-context-confirmed")).toBeNull();expect(g("cofounder-text-input")).toHaveValue("");
 act(()=>retained({preventDefault:noop}));expect(g("cofounder-text-input")).toHaveValue("");rerender(<Host hideAmounts/>);expect(q("personal-context")).toBeNull();expect(sender).not.toHaveBeenCalled();
});
