import {describe,expect,it} from "vitest";
import {admitCashPreview,admitCashRequest,cashDate,cashEventLabel,cashOffset,reviewCashDraft,type CashDraft} from "./planner-dated-cash";
const base="2026-12-28",sanitize=(s:string)=>s;
const draft:CashDraft={opening:"1,100.00",rows:[{date:"2026-12-30",label:"Payment 1",kind:"outflow",amount:"900"},{date:"2027-01-02",label:"Set money aside 2",kind:"reserve_hold",amount:"450"}]};
const built=reviewCashDraft(draft,base,sanitize);if(!built.ok)throw Error("fixture");const request=built.request;
const raw={saved:false,cash_ceiling:null,bill_preview:null,sales_summary:null,moq_purchase:null,missing_facts:[],dated_cash:{opening_cash_paise:110000,ending_balance_paise:-25000,lowest_balance_paise:-25000,lowest_balance_day:5,has_shortfall:true,first_shortfall_day:5,first_shortfall_event_label:"Set money aside 2",first_shortfall_paise:25000,peak_shortfall_paise:25000,minimum_extra_cash_needed_paise:25000,steps:[{day_index:2,label:"Payment 1",kind:"outflow",delta_paise:-90000,balance_after_paise:20000,is_shortfall:false},{day_index:5,label:"Set money aside 2",kind:"reserve_hold",delta_paise:-45000,balance_after_paise:-25000,is_shortfall:true}]}};
describe("closed dated-cash preview",()=>{
 it("exact native digits, date arithmetic, explicit zero vs unknown",()=>{
  for(const opening of ["१,१००.००","౧,౧౦౦.౦౦","1,100.00"])expect(reviewCashDraft({...draft,opening},base,sanitize)).toEqual(built);
  expect(reviewCashDraft({...draft,opening:""},base,sanitize)).toEqual({ok:false,reason:"opening"});
  expect(reviewCashDraft({...draft,opening:"0"},base,sanitize)).toMatchObject({ok:true,request:{dated_cash:{opening_cash_paise:0}}});
  const p=reviewCashDraft({...draft,rows:[{...draft.rows[0],amount:"१.०५"}]},base,sanitize);expect(p).toMatchObject({ok:true,request:{dated_cash:{events:[{amount_paise:105}]}}});
  expect(cashOffset(base,"2027-01-02")).toBe(5);expect(cashDate(base,5)).toBe("2027-01-02");expect(cashOffset("2028-02-28","2028-03-01")).toBe(2);
 });
 it.each(["-1","NaN","1e3","1.001","1,00",""] )("invalid money %s held",amount=>expect(reviewCashDraft({...draft,rows:[{...draft.rows[0],amount}]},base,sanitize).ok).toBe(false));
 it.each(["2026-12-27","2027-12-31","2027-02-29","2026-12-28T00:00",""] )("invalid date %s held",date=>expect(reviewCashDraft({...draft,rows:[{...draft.rows[0],date}]},base,sanitize).ok).toBe(false));
 it("strict closed event label/only unpaid due outflow/reserve, not incoming receipts",()=>{
  expect(admitCashRequest(request,sanitize,"en")).toBe(true);
  expect(admitCashRequest({dated_cash:{...request.dated_cash,events:[{...request.dated_cash.events[0],kind:"inflow"}]}},sanitize,"en")).toBe(false);
  expect(admitCashRequest({dated_cash:{...request.dated_cash,events:[{...request.dated_cash.events[0],label:"Contact 12345"}]}},sanitize,"en")).toBe(false);
  expect(admitCashRequest({dated_cash:{...request.dated_cash,events:[{...request.dated_cash.events[0],label:cashEventLabel("te","outflow",0)}]}},sanitize,"te")).toBe(true);
  expect(admitCashRequest({...request,cash_ceiling:{}},sanitize,"en")).toBe(false);
 });
 it("only exact server returned validated readback is admitted",()=>{
  expect(admitCashPreview(raw,request)).toEqual(raw.dated_cash);
  for(const changed of [
   {...raw,saved:true}, {...raw,missing_facts:["cost"]}, {...raw,moq_purchase:{}},
   {...raw,dated_cash:{...raw.dated_cash,opening_cash_paise:110001}},
   {...raw,dated_cash:{...raw.dated_cash,first_shortfall_day:2}},
   {...raw,dated_cash:{...raw.dated_cash,steps:[raw.dated_cash.steps[0]]}},
   {...raw,dated_cash:{...raw.dated_cash,steps:[{...raw.dated_cash.steps[0],label:"Wrong"},raw.dated_cash.steps[1]]}},
   {...raw,dated_cash:{...raw.dated_cash,steps:[{...raw.dated_cash.steps[0],balance_after_paise:21000},raw.dated_cash.steps[1]]}},
   {...raw,dated_cash:{...raw.dated_cash,peak_shortfall_paise:1}},
  ]) expect(admitCashPreview(changed,request)).toBeNull();
 });
 it("same day sequence explicitly sorted without accepting misbound rows",()=>{
  const same=reviewCashDraft({...draft,rows:[{...draft.rows[0],date:base},{...draft.rows[1],date:base}]},base,sanitize);
  if(!same.ok)throw Error("fixture");
  const consistent={...raw,dated_cash:{...raw.dated_cash,lowest_balance_day:0,first_shortfall_day:0,steps:raw.dated_cash.steps.map(s=>({...s,day_index:0}))}};
  expect(admitCashPreview(consistent,same.request)).not.toBeNull();
  expect(admitCashPreview({...consistent,dated_cash:{...consistent.dated_cash,steps:[...consistent.dated_cash.steps].reverse()}},same.request)).toBeNull();
 });
});
import {admitAttachRequest,admitAttachedCash,cashExpectedLabel,sameCashSchedule} from "./planner-dated-cash";
const pin={case_id:"case1",snapshot_id:"snap5",revision:5,as_of:base};
const extraDraft={...draft,expected:[{date:"2027-01-03",label:cashExpectedLabel("en",0),amount:"900"}]};
const extra=reviewCashDraft(extraDraft,base,sanitize);if(!extra.ok)throw Error("fixture");
const schedule={...extra.schedule,schedule_revision:1,confirmed_at_case_revision:5,confirmed_as_of:base};
const [ev1,ev2,ev3]=schedule.events;
const steps=[{day_index:2,event_date:ev1.event_date,label:ev1.label,kind:ev1.kind,delta_paise:-90000,balance_after_paise:20000,is_shortfall:false,inflow_authority:null,counted_in_confirmed_balance:true},{day_index:5,event_date:ev2.event_date,label:ev2.label,kind:ev2.kind,delta_paise:-45000,balance_after_paise:-25000,is_shortfall:true,inflow_authority:null,counted_in_confirmed_balance:true}];
const projection={ending_balance_paise:-25000,lowest_balance_paise:-25000,lowest_balance_day:5,lowest_balance_date:ev2.event_date,has_cash_shortfall:true,first_shortfall_day:5,first_shortfall_date:ev2.event_date,first_shortfall_event_label:ev2.label,first_shortfall_paise:25000,peak_shortfall_paise:25000,minimum_extra_cash_needed_paise:25000,daily_steps:steps};
const memo={...projection,ending_balance_paise:65000,daily_steps:[...steps,{day_index:6,event_date:ev3.event_date,label:ev3.label,kind:ev3.kind,delta_paise:90000,balance_after_paise:65000,is_shortfall:false,inflow_authority:"expected",counted_in_confirmed_balance:false}]};
const summary={...projection,engine_source:"dated_cash",schedule_revision:1,confirmed_at_case_revision:5,inflow_authority_policy:"confirmed_only_authoritative",start_date:base,opening_cash_paise:110000,available_business_cash_paise:0,zero_capital_mode:false,expected_inflows_excluded_count:1,expected_inflows_excluded_paise:90000,projected_with_expected_inflows:memo,missing_facts:[],notes:[]};
it("keeps an expected receipt entirely out of baseline preview and only attaches a reviewed expected scenario",()=>{
 expect(extra.request).toEqual(request);expect(admitAttachRequest(extra.schedule,base,"en")).toBe(true);
 expect(sameCashSchedule(extra.schedule,schedule)).toBe(true);
 expect(admitAttachRequest({...extra.schedule,events:[ev1,ev2,{...ev3,inflow_authority:"confirmed"}]},base,"en")).toBe(false);
 expect(admitAttachRequest({...extra.schedule,events:[ev1,ev2,{...ev3,sequence:0}]},base,"en")).toBe(false);
 expect(admitAttachRequest(extra.schedule,"2026-12-29","en")).toBe(false);
});
it("admits exact pinned confirmed-only gap and keeps positive expected ending with earlier gap conditional",()=>{
 expect(admitAttachedCash(schedule,[summary],pin,sanitize)).toMatchObject({schedule,authoritative:projection,expectedPaise:90000,expectedCount:1,memo});
 expect(admitAttachedCash(schedule,[summary],{...pin,revision:6},sanitize)).toMatchObject({schedule});
 expect(admitAttachedCash(null,[],pin,sanitize)).toBeNull();
 // Cash is independently reconciled on the server, not set to opening cash.
 // This checked schedule still has the same shortfall even when headroom is unknown.
 for(const reconciled of [
  {...summary,available_business_cash_paise:null},
  {...summary,available_business_cash_paise:null,missing_facts:["remaining_commitments"]},
  {...summary,available_business_cash_paise:0,missing_facts:["remaining_commitments"]},
 ])expect(admitAttachedCash(schedule,[reconciled],pin,sanitize)).toMatchObject({authoritative:projection,memo});
 expect(admitAttachedCash(schedule,[summary],pin,sanitize)).not.toHaveProperty("available_business_cash_paise");
 for(const altered of [
  {...summary,available_business_cash_paise:110000},{...summary,available_business_cash_paise:1},{...summary,available_business_cash_paise:-1},{...summary,available_business_cash_paise:undefined},
  {...summary,missing_facts:["not_a_known_fact"]},{...summary,missing_facts:["remaining_commitments","remaining_commitments"]},
  {...summary,expected_inflows_excluded_count:0},{...summary,expected_inflows_excluded_paise:0},{...summary,confirmed_at_case_revision:4},{...summary,schedule_revision:2},{...summary,projected_with_expected_inflows:null},{...summary,first_shortfall_date:base},{...summary,peak_shortfall_paise:0},
  {...summary,daily_steps:[steps[0],{...steps[1],label:"Different"}]},
  {...summary,projected_with_expected_inflows:{...memo,daily_steps:[...steps,{...memo.daily_steps[2],counted_in_confirmed_balance:true}]}},
  {...summary,projected_with_expected_inflows:{...memo,first_shortfall_paise:null,has_cash_shortfall:false}},
 ])expect(admitAttachedCash(schedule,[altered],pin,sanitize)).toBeUndefined();
 expect(admitAttachedCash(schedule,[summary,summary],pin,sanitize)).toBeUndefined();
 expect(admitAttachedCash({...schedule,confirmed_at_case_revision:6},[summary],pin,sanitize)).toBeUndefined();
 expect(admitAttachedCash({...schedule,events:[ev1,ev2,{...ev3,inflow_authority:"confirmed"}]},[summary],pin,sanitize)).toBeUndefined();
});

it("admits a safe reconciled bound below a positive checked lowest balance but not more than it",()=>{
 const noGapSchedule={...schedule,opening_cash_paise:200000};
 const safeSteps=[{...steps[0],balance_after_paise:110000},{...steps[1],balance_after_paise:65000,is_shortfall:false}];
 const safeProjection={...projection,ending_balance_paise:65000,lowest_balance_paise:65000,has_cash_shortfall:false,first_shortfall_day:null,first_shortfall_date:null,first_shortfall_event_label:null,first_shortfall_paise:null,peak_shortfall_paise:null,minimum_extra_cash_needed_paise:0,daily_steps:safeSteps};
 const safeMemo={...safeProjection,ending_balance_paise:155000,daily_steps:[...safeSteps,{...memo.daily_steps[2],balance_after_paise:155000}]};
 const safeSummary={...summary,...safeProjection,opening_cash_paise:200000,available_business_cash_paise:1000,projected_with_expected_inflows:safeMemo};
 expect(admitAttachedCash(noGapSchedule,[safeSummary],pin,sanitize)).toMatchObject({authoritative:safeProjection,memo:safeMemo});
 expect(admitAttachedCash(noGapSchedule,[{...safeSummary,available_business_cash_paise:65000}],pin,sanitize)).not.toBeUndefined();
 expect(admitAttachedCash(noGapSchedule,[{...safeSummary,available_business_cash_paise:65001}],pin,sanitize)).toBeUndefined();
 expect(admitAttachedCash(noGapSchedule,[{...safeSummary,available_business_cash_paise:1000,missing_facts:["remaining_commitments"]}],pin,sanitize)).toBeUndefined();
 expect(admitAttachedCash(noGapSchedule,[{...safeSummary,available_business_cash_paise:null,missing_facts:["remaining_commitments"]}],pin,sanitize)).not.toBeUndefined();
});
