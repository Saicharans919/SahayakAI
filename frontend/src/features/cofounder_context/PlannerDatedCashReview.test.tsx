import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {PlannerDatedCashReview} from "./PlannerDatedCashReview";
import type {PlannerCashRequest} from "./planner-dated-cash";
const day="2026-12-28",ref={case_id:"c1",snapshot_id:"s1",revision:1,as_of:day},sanitize=(s:string)=>s;
const result={saved:false,cash_ceiling:null,bill_preview:null,sales_summary:null,moq_purchase:null,missing_facts:[],dated_cash:{opening_cash_paise:110000,ending_balance_paise:-25000,lowest_balance_paise:-25000,lowest_balance_day:5,has_shortfall:true,first_shortfall_day:5,first_shortfall_event_label:"Payment 2",first_shortfall_paise:25000,peak_shortfall_paise:25000,minimum_extra_cash_needed_paise:25000,steps:[{day_index:2,label:"Payment 1",kind:"outflow",delta_paise:-90000,balance_after_paise:20000,is_shortfall:false},{day_index:5,label:"Payment 2",kind:"outflow",delta_paise:-45000,balance_after_paise:-25000,is_shortfall:true}]}};
const input=(id:string,value:string)=>fireEvent.change(screen.getByTestId(id),{target:{value}});
const click=(id:string)=>fireEvent.click(screen.getByTestId(id));
const oldHandler=(id:string)=>{const el=screen.getByTestId(id);const key=Object.keys(el).find(k=>k.startsWith("__reactProps$"))!;return (el as unknown as Record<string,{onClick:()=>void;onChange:(e:unknown)=>void}>)[key]};
function open(){const d=screen.getByTestId("planner-cash-tool") as HTMLDetailsElement;d.open=true;fireEvent(d,new Event("toggle"));return d}
beforeEach(()=>{vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date(day+"T12:00:00Z"))});
afterEach(()=>{cleanup();vi.useRealTimers()});
function review(){open();input("planner-cash-opening","1100");input("planner-cash-date-0","2026-12-30");input("planner-cash-amount-0","900");click("planner-cash-add");input("planner-cash-date-1","2027-01-02");input("planner-cash-amount-1","450");click("planner-cash-review")}
it("exact explicit review; unchecking retires old confirm callback, checked result not saved; edit clears preview",async()=>{
 const preview=vi.fn().mockResolvedValue(result);
 render(<PlannerDatedCashReview caseRef={ref} locale="en" detailsName="tool" sanitize={sanitize} isCurrent={()=>true} preview={preview}/>);
 review();expect(screen.getByTestId("planner-cash-check")).toBeDisabled();expect(screen.getByTestId("planner-cash-reviewed-events")).toHaveTextContent("2027-01-02");
 const oldConfirm=oldHandler("planner-cash-confirm").onChange;click("planner-cash-confirm");const stale=oldHandler("planner-cash-check").onClick;click("planner-cash-confirm");stale();expect(preview).not.toHaveBeenCalled();
 click("planner-cash-confirm");const consumed=oldHandler("planner-cash-check").onClick;click("planner-cash-check");await screen.findByTestId("planner-cash-result");expect(screen.getByTestId("planner-cash-first-gap")).toHaveTextContent("₹250.00");consumed();expect(preview).toHaveBeenCalledTimes(1);
 const body=preview.mock.calls[0][1] as PlannerCashRequest;expect(body.dated_cash.opening_cash_paise).toBe(110000);expect(body.dated_cash.events.map(x=>x.day_index)).toEqual([2,5]);expect(body.dated_cash.events.every(x=>x.kind!=="inflow")).toBe(true);
 expect(screen.getByTestId("planner-cash-result")).toHaveTextContent("Not saved into your business plan");click("planner-cash-correct");expect(screen.queryByTestId("planner-cash-result")).toBeNull();input("planner-cash-date-1","2027-01-03");click("planner-cash-review");oldConfirm({target:{checked:true}});expect(screen.getByTestId("planner-cash-check")).toBeDisabled();
});
it("old row callback cannot edit a reindexed payment; late result after close or scope change is retired",async()=>{
 let resolve:(x:unknown)=>void=()=>{};const preview=vi.fn((_a,_b,_s)=>new Promise(r=>resolve=r));
 const app=render(<PlannerDatedCashReview caseRef={ref} locale="en" detailsName="tool" sanitize={sanitize} isCurrent={()=>true} preview={preview}/>);
 open();input("planner-cash-opening","1100");input("planner-cash-date-0","2026-12-30");input("planner-cash-amount-0","900");click("planner-cash-add");input("planner-cash-date-1","2027-01-02");input("planner-cash-amount-1","450");const old=oldHandler("planner-cash-amount-0").onChange;click("planner-cash-remove-0");old({target:{value:"999"}});expect(screen.getByTestId("planner-cash-amount-0")).toHaveValue("450");
 click("planner-cash-review");click("planner-cash-confirm");click("planner-cash-check");expect(preview).toHaveBeenCalledOnce();
 const d=screen.getByTestId("planner-cash-tool") as HTMLDetailsElement;d.open=false;fireEvent(d,new Event("toggle"));expect(preview.mock.calls[0][2].aborted).toBe(true);
 await act(async()=>resolve(result));expect(screen.queryByTestId("planner-cash-result")).toBeNull();
 app.rerender(<PlannerDatedCashReview caseRef={{...ref,snapshot_id:"s2",revision:2}} locale="en" detailsName="tool" sanitize={sanitize} isCurrent={()=>true} preview={preview}/>);open();expect(screen.getByTestId("planner-cash-opening")).toHaveValue("");
});
it("expected receipt is not in preview; attachment requires a second current one-use explicit approval",async()=>{
 const preview=vi.fn().mockResolvedValue(result),attach=vi.fn();
 render(<PlannerDatedCashReview caseRef={ref} locale="en" detailsName="tool" sanitize={sanitize} isCurrent={()=>true} preview={preview} attach={attach}/>);
 review();click("planner-cash-correct");click("planner-cash-add-expected");input("planner-cash-expected-date-0","2027-01-03");input("planner-cash-expected-amount-0","900");click("planner-cash-review");
 click("planner-cash-confirm");click("planner-cash-check");await screen.findByTestId("planner-cash-result");
 expect(preview.mock.calls[0][1].dated_cash.events).toHaveLength(2);expect(attach).not.toHaveBeenCalled();
 expect(screen.getByTestId("planner-cash-attach")).toBeDisabled();const oldConsent=oldHandler("planner-cash-attach-confirm").onChange;
 click("planner-cash-attach-confirm");const oldClick=oldHandler("planner-cash-attach").onClick;click("planner-cash-attach-confirm");oldClick();expect(attach).not.toHaveBeenCalled();
 click("planner-cash-attach-confirm");const consumed=oldHandler("planner-cash-attach").onClick;click("planner-cash-attach");consumed();expect(attach).toHaveBeenCalledOnce();
 expect(attach.mock.calls[0][0]).toMatchObject({start_date:day,events:[{kind:"outflow",inflow_authority:null},{kind:"outflow",inflow_authority:null},{kind:"inflow",event_date:"2027-01-03",amount_paise:90000,inflow_authority:"expected"}]});
 click("planner-cash-correct");input("planner-cash-expected-amount-0","800");click("planner-cash-review");click("planner-cash-confirm");click("planner-cash-check");await screen.findByTestId("planner-cash-result");oldConsent({target:{checked:true}});oldClick();expect(screen.getByTestId("planner-cash-attach")).toBeDisabled();expect(attach).toHaveBeenCalledOnce();
});
import {AttachedCashSummary} from "./PlannerDatedCashReview";
import type {AttachedCash} from "./planner-dated-cash";
it("attached current summary retires its current amount after IST-day rollover and retains dated history",()=>{
 const projection={ending_balance_paise:-25000,lowest_balance_paise:-25000,lowest_balance_day:5,lowest_balance_date:"2027-01-02",has_cash_shortfall:true,first_shortfall_day:5,first_shortfall_date:"2027-01-02",first_shortfall_event_label:"Payment 2",first_shortfall_paise:25000,peak_shortfall_paise:25000,minimum_extra_cash_needed_paise:25000,daily_steps:[]};
 const attached:AttachedCash={schedule:{start_date:day,opening_cash_paise:110000,outflows_before_inflows:true,events:[{event_date:"2027-01-02",label:"Payment 2",kind:"outflow",amount_paise:135000,sequence:0,inflow_authority:null}],schedule_revision:1,confirmed_at_case_revision:1,confirmed_as_of:day},authoritative:projection,expectedCount:0,expectedPaise:0,memo:null};
 render(<AttachedCashSummary attached={attached} caseRef={ref} locale="en"/>);expect(screen.getByTestId("planner-attached-first-gap")).toBeVisible();
 vi.setSystemTime(new Date(day+"T18:35:00Z"));fireEvent(window,new Event("focus"));expect(screen.getByTestId("planner-attached-cash-stale")).toBeVisible();expect(screen.queryByTestId("planner-attached-first-gap")).toBeNull();
});
