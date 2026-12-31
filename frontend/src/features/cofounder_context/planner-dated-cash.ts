/** Strict transport/readback only. Money projection belongs to the existing
 * /v1/finance/scenario-estimate deterministic server, never to this UI. */
import type { components } from "../../api/schema";
import type {PlannerCaseRef,PlannerLocale} from "./planner-ui-contract";
import {parseRupeesToPaise} from "../venture_cases/receiptReview";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
type Schema=components["schemas"];
type EventDTO=Schema["DatedCashEventInputDTO"];
export type PlannerCashRequest={dated_cash:NonNullable<Schema["ScenarioEstimateRequest-Input"]["dated_cash"]>&{events:EventDTO[];outflows_before_inflows:true}};
export type PlannerCashResult=Schema["DatedCashScheduleResultDTO"];
export type CashDueDraft={date:string;kind:"outflow"|"reserve_hold";amount:string;label:string};
export type ExpectedCashDraft={date:string;amount:string;label:string};
export type CashDraft={opening:string;rows:CashDueDraft[];expected?:ExpectedCashDraft[]};
export type PlannerScheduleInput=Schema["PlannerDatedCashScheduleInput"]&{outflows_before_inflows:true};
export type ConfirmedCashSchedule=Schema["ConfirmedDatedCashSchedule"];
export type CheckedCashProjection=Schema["CheckedDatedCashProjection"];
export type AttachedCash=Readonly<{schedule:ConfirmedCashSchedule;authoritative:CheckedCashProjection;expectedCount:number;expectedPaise:number;memo:CheckedCashProjection|null}>;

const DAY=86_400_000,MAX_ROWS=6,MAX_EXPECTED=3;
const dueLabels={en:{outflow:"Payment",reserve_hold:"Set money aside"},te:{outflow:"చెల్లింపు",reserve_hold:"పక్కన పెట్టాల్సిన డబ్బు"},hi:{outflow:"बाकी भुगतान",reserve_hold:"अलग रखना है"}} as const;
const expectedLabels={en:"Expected receipt",te:"రావచ్చని అనుకునే డబ్బు",hi:"मिलने की उम्मीद वाला पैसा"} as const;
export const cashExpectedLabel=(locale:PlannerLocale,index:number)=>expectedLabels[locale]+" "+(index+1);
export const cashEventLabel=(locale:PlannerLocale,kind:CashDueDraft["kind"],index:number)=>dueLabels[locale][kind]+" "+(index+1);
const exact=(o:unknown,keys:readonly string[]):o is Record<string,unknown>=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const nat=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const money=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v);
const asTime=(day:string)=>Date.parse(day+"T00:00:00.000Z");
export function cashOffset(base:string,day:string):number|null{
 if(!recordedCivilDay(base)||!recordedCivilDay(day))return null;
 const n=(asTime(day)-asTime(base))/DAY;return Number.isInteger(n)&&n>=0&&n<=366?n:null;
}
export function cashDate(base:string,index:number):string|null{
 if(!recordedCivilDay(base)||!nat(index)||index>366)return null;
 const d=new Date(asTime(base)+index*DAY);return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):null;
}
export type CashDraftCheck={ok:true;request:PlannerCashRequest;schedule:PlannerScheduleInput}|{ok:false;reason:"opening"|"dates"|"amount"|"label"|"rows"};
export function reviewCashDraft(draft:CashDraft,baseDay:string,sanitize:(s:string)=>string):CashDraftCheck{
 const opening=parseRupeesToPaise(draft.opening);
 if(opening===null)return {ok:false,reason:"opening"};
 if(!draft.rows.length||draft.rows.length>MAX_ROWS)return {ok:false,reason:"rows"};
 const events:EventDTO[]=[];
 for(const [i,row] of draft.rows.entries()){
  const offset=cashOffset(baseDay,row.date);if(offset===null)return {ok:false,reason:"dates"};
  const amount=parseRupeesToPaise(row.amount);if(amount===null||amount===0)return {ok:false,reason:"amount"};
  const label=row.label.trim();if(!label||Array.from(label).length>80||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(label)||sanitize(label)!==label)return {ok:false,reason:"label"};
  if(row.kind!=="outflow"&&row.kind!=="reserve_hold")return {ok:false,reason:"rows"};
  events.push({day_index:offset,label,kind:row.kind,amount_paise:amount,sequence:i});
 }
 const extra=draft.expected??[];if(extra.length>MAX_EXPECTED)return {ok:false,reason:"rows"};
 const scheduleEvents:Schema["PlannerDatedCashEventInput"][]=events.map(e=>({event_date:cashDate(baseDay,e.day_index)!,label:e.label,kind:e.kind,amount_paise:e.amount_paise,sequence:e.sequence??0,inflow_authority:null}));
 for(const [i,row] of extra.entries()){
  if(cashOffset(baseDay,row.date)===null)return {ok:false,reason:"dates"};
  const amount=parseRupeesToPaise(row.amount);if(amount===null||amount===0)return {ok:false,reason:"amount"};
  const label=row.label.trim();if(!validLabel(label,sanitize))return {ok:false,reason:"label"};
  scheduleEvents.push({event_date:row.date,label,kind:"inflow",amount_paise:amount,sequence:events.length+i,inflow_authority:"expected"});
 }
 return {ok:true,request:{dated_cash:{opening_cash_paise:opening,events,outflows_before_inflows:true}},schedule:{start_date:baseDay,opening_cash_paise:opening,outflows_before_inflows:true,events:scheduleEvents}};
}
export function admitCashRequest(raw:unknown,sanitize:(s:string)=>string,locale?:PlannerLocale):raw is PlannerCashRequest{
 if(!exact(raw,["dated_cash"])||!exact(raw.dated_cash,["opening_cash_paise","events","outflows_before_inflows"]))return false;
 const d=raw.dated_cash;if(!nat(d.opening_cash_paise)||d.outflows_before_inflows!==true||!Array.isArray(d.events)||d.events.length<1||d.events.length>MAX_ROWS)return false;
 return d.events.every((e,i)=>exact(e,["day_index","label","kind","amount_paise","sequence"])&&nat(e.day_index)&&e.day_index<=366&&typeof e.label==="string"&&e.label.trim()===e.label&&e.label.length>0&&Array.from(e.label).length<=80&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(e.label)&&sanitize(e.label)===e.label&&(e.kind==="outflow"||e.kind==="reserve_hold")&&nat(e.amount_paise)&&e.amount_paise>0&&e.sequence===i&&(!locale||e.label===cashEventLabel(locale,e.kind,i)));
}
/** Validate the server's closed response and exact event echo. Do NOT derive
 * projected balances locally: use only its returned checked rows and summary.
 * Compare reported row/summary consistency, not a second cash calculator. */
export function admitCashPreview(raw:unknown,request:PlannerCashRequest):PlannerCashResult|null{
 if(!exact(raw,["saved","cash_ceiling","bill_preview","sales_summary","dated_cash","moq_purchase","missing_facts"])||raw.saved!==false||raw.cash_ceiling!==null||raw.bill_preview!==null||raw.sales_summary!==null||raw.moq_purchase!==null||!Array.isArray(raw.missing_facts)||raw.missing_facts.length!==0)return null;
 const d=raw.dated_cash;if(!exact(d,["opening_cash_paise","ending_balance_paise","lowest_balance_paise","lowest_balance_day","has_shortfall","first_shortfall_day","first_shortfall_event_label","first_shortfall_paise","peak_shortfall_paise","minimum_extra_cash_needed_paise","steps"])||d.opening_cash_paise!==request.dated_cash.opening_cash_paise||!money(d.ending_balance_paise)||!money(d.lowest_balance_paise)||typeof d.has_shortfall!=="boolean"||!nat(d.first_shortfall_paise)||!nat(d.peak_shortfall_paise)||!nat(d.minimum_extra_cash_needed_paise)||!Array.isArray(d.steps))return null;
 const events=[...request.dated_cash.events].sort((a,b)=>a.day_index-b.day_index||(a.sequence??0)-(b.sequence??0));
 if(d.steps.length!==events.length)return null;
 let last=request.dated_cash.opening_cash_paise,lowest=last,lowestDay:number|null=null;
 let first:{day:number;label:string;shortfall:number}|null=null;
 const steps:PlannerCashResult["steps"]=[];
 for(const [i,x] of d.steps.entries()){
  const e=events[i];if(!exact(x,["day_index","label","kind","delta_paise","balance_after_paise","is_shortfall"])||x.day_index!==e.day_index||x.label!==e.label||x.kind!==e.kind||x.delta_paise!==-e.amount_paise||!money(x.balance_after_paise)||x.balance_after_paise>last||x.balance_after_paise!==last+x.delta_paise||x.is_shortfall!==(x.balance_after_paise<0))return null;
  // Verify exact readback integrity; no locally computed projection is displayed.
  last=x.balance_after_paise;
  if(last<lowest){lowest=last;lowestDay=e.day_index;}
  if(x.is_shortfall&&!first)first={day:e.day_index,label:e.label,shortfall:-last};
  steps.push(Object.freeze({...x}) as PlannerCashResult["steps"][number]);
 }
 if(d.ending_balance_paise!==last||d.lowest_balance_paise!==lowest||d.lowest_balance_day!==lowestDay||d.has_shortfall!==(first!==null)||d.first_shortfall_day!==(first?.day??null)||d.first_shortfall_event_label!==(first?.label??null)||d.first_shortfall_paise!==(first?.shortfall??0)||d.peak_shortfall_paise!==Math.max(0,-lowest)||d.minimum_extra_cash_needed_paise!==d.peak_shortfall_paise)return null;
 return Object.freeze({...d,steps:Object.freeze(steps)}) as unknown as PlannerCashResult;
}


const validLabel=(v:unknown,sanitize:(s:string)=>string):v is string=>typeof v==="string"&&v.length>0&&v.trim()===v&&Array.from(v).length<=120&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v)&&sanitize(v)===v;
const scheduleKeys=["start_date","opening_cash_paise","outflows_before_inflows","events"] as const;
const eventKeys=["event_date","label","kind","amount_paise","sequence","inflow_authority"] as const;
function validSchedule(raw:unknown,sanitize:(s:string)=>string):raw is PlannerScheduleInput{
 if(!exact(raw,scheduleKeys)||!recordedCivilDay(raw.start_date)||!nat(raw.opening_cash_paise)||raw.outflows_before_inflows!==true||!Array.isArray(raw.events)||!raw.events.length||raw.events.length>100)return false;
 const base=raw.start_date as string;
 return raw.events.every(e=>exact(e,eventKeys)&&typeof e.event_date==="string"&&cashOffset(base,e.event_date)!==null&&validLabel(e.label,sanitize)&&nat(e.amount_paise)&&e.amount_paise>0&&nat(e.sequence)&&e.sequence<=1000&&(e.kind==="inflow"?e.inflow_authority==="confirmed"||e.inflow_authority==="expected":(e.kind==="outflow"||e.kind==="reserve_hold")&&e.inflow_authority===null));
}
/** The current UI creates exact outgoing/reserve rows plus OPTIONAL expected-only
 * receipts. Never infer a confirmed inflow or silently rename user-reviewed labels. */
export function admitAttachRequest(raw:unknown,base:string,locale:PlannerLocale):raw is PlannerScheduleInput{
 if(!validSchedule(raw,s=>s)||raw.start_date!==base)return false;
 let dues=0,expected=0;
 for(const [i,e] of raw.events.entries()){
  if(e.sequence!==i)return false;
  if(e.kind==="inflow"){if(e.inflow_authority!=="expected"||e.label!==cashExpectedLabel(locale,expected++)||expected>MAX_EXPECTED)return false;}
  else {if(expected||e.label!==cashEventLabel(locale,e.kind,dues++)||dues>MAX_ROWS)return false}
 }
 return dues>0;
}
export function sameCashSchedule(a:PlannerScheduleInput,b:PlannerScheduleInput|ConfirmedCashSchedule):boolean{
 return a.start_date===b.start_date&&a.opening_cash_paise===b.opening_cash_paise&&a.outflows_before_inflows===b.outflows_before_inflows&&a.events.length===b.events.length&&a.events.every((e,i)=>eventKeys.every(k=>e[k]===b.events[i][k]));
}
const projectionKeys=["ending_balance_paise","lowest_balance_paise","lowest_balance_day","lowest_balance_date","has_cash_shortfall","first_shortfall_day","first_shortfall_date","first_shortfall_event_label","first_shortfall_paise","peak_shortfall_paise","minimum_extra_cash_needed_paise","daily_steps"] as const;
const stepKeys=["day_index","event_date","label","kind","delta_paise","balance_after_paise","is_shortfall","inflow_authority","counted_in_confirmed_balance"] as const;
function checkedProjection(raw:unknown,schedule:PlannerScheduleInput,memo:boolean):CheckedCashProjection|null{
 if(!exact(raw,projectionKeys)||!money(raw.ending_balance_paise)||!money(raw.lowest_balance_paise)||typeof raw.has_cash_shortfall!=="boolean"||!nat(raw.minimum_extra_cash_needed_paise)||!Array.isArray(raw.daily_steps))return null;
 // Match the actual server's stable ordering; explicit zero sequence uses
 // original index fallback exactly as its projection adapter specifies.
 const rows=schedule.events.map((e,i)=>({e,day:cashOffset(schedule.start_date,e.event_date)!,seq:e.sequence||i,i})).filter(r=>memo||r.e.inflow_authority!=="expected").sort((a,b)=>a.day-b.day||Number(a.e.kind==="inflow")-Number(b.e.kind==="inflow")||a.seq-b.seq||a.i-b.i);
 if(rows.length!==raw.daily_steps.length)return null;
 let last=schedule.opening_cash_paise,lowest=last,lowestDay:number|null=null,first:{day:number;label:string;paise:number}|null=null;
 const steps:Schema["CheckedDatedCashStep"][]=[];
 for(const [i,v] of raw.daily_steps.entries()){
  const {e,day}=rows[i],delta=e.kind==="inflow"?e.amount_paise:-e.amount_paise;
  if(!exact(v,stepKeys)||v.day_index!==day||v.event_date!==e.event_date||v.label!==e.label||v.kind!==e.kind||v.inflow_authority!==e.inflow_authority||v.counted_in_confirmed_balance!==(e.inflow_authority!=="expected")||v.delta_paise!==delta||!money(v.balance_after_paise)||v.balance_after_paise!==last+delta||v.is_shortfall!==(v.balance_after_paise<0))return null;
  last=v.balance_after_paise;if(last<lowest){lowest=last;lowestDay=day}if(last<0&&!first)first={day,label:e.label,paise:-last};
  steps.push(Object.freeze({...v}) as Schema["CheckedDatedCashStep"]);
 }
 if(raw.ending_balance_paise!==last||raw.lowest_balance_paise!==lowest||raw.lowest_balance_day!==lowestDay||raw.lowest_balance_date!==(lowestDay===null?null:cashDate(schedule.start_date,lowestDay))||raw.has_cash_shortfall!==(first!==null)||raw.first_shortfall_day!==(first?.day??null)||raw.first_shortfall_date!==(first?cashDate(schedule.start_date,first.day):null)||raw.first_shortfall_event_label!==(first?.label??null)||raw.first_shortfall_paise!==(first?.paise??null)||raw.peak_shortfall_paise!==(first?Math.max(0,-lowest):null)||raw.minimum_extra_cash_needed_paise!==Math.max(0,-lowest))return null;
 return Object.freeze({...raw,daily_steps:Object.freeze(steps)}) as unknown as CheckedCashProjection;
}
/** Admit exactly one returned schedule and its deterministic summary, or hold
 * the entire companion detail. null = absent; undefined = malformed. */
export function admitAttachedCash(raw:unknown,calculations:unknown,ref:PlannerCaseRef,sanitize:(s:string)=>string):AttachedCash|null|undefined{
 if(!Array.isArray(calculations)||calculations.length>50)return undefined;
 const dated=calculations.filter(c=>c&&typeof c==="object"&&(c as {engine_source?:unknown}).engine_source==="dated_cash");
 if(raw===null)return dated.length===0?null:undefined;
 if(!exact(raw,[...scheduleKeys,"schedule_revision","confirmed_at_case_revision","confirmed_as_of"])||!nat(raw.schedule_revision)||raw.schedule_revision<1||!nat(raw.confirmed_at_case_revision)||raw.confirmed_at_case_revision<1||raw.confirmed_at_case_revision>ref.revision||!recordedCivilDay(raw.confirmed_as_of)||String(raw.confirmed_as_of)>ref.as_of||raw.start_date!==raw.confirmed_as_of||dated.length!==1)return undefined;
 const scheduleInput=Object.fromEntries(scheduleKeys.map(k=>[k,raw[k]]));
 if(!validSchedule(scheduleInput,sanitize))return undefined;
 const c=dated[0] as Record<string,unknown>;
 if(c.schedule_revision!==raw.schedule_revision||c.confirmed_at_case_revision!==raw.confirmed_at_case_revision||c.inflow_authority_policy!=="confirmed_only_authoritative"||c.start_date!==raw.start_date||c.opening_cash_paise!==raw.opening_cash_paise||c.zero_capital_mode!==(raw.opening_cash_paise===0)||!Array.isArray(c.missing_facts)||!(c.missing_facts.length===0||c.missing_facts.length===1&&c.missing_facts[0]==="remaining_commitments"))return undefined;
 const authoritative=checkedProjection(Object.fromEntries(projectionKeys.map(k=>[k,c[k]])),scheduleInput,false);
 if(!authoritative)return undefined;
 // Opening cash is a projection input, NOT spendable headroom. The server
 // may reconcile it downward or leave it unknown because of other limits.
 // Admit only bounded or null values; never project this field into UI
 // spend authority. Every authoritative and memo row is still independently
 // verified below/above against the exact founder-reviewed schedule.
 const headroom=c.available_business_cash_paise;
 if(headroom!==null&&(!nat(headroom)||headroom>Math.max(0,authoritative.lowest_balance_paise)||c.missing_facts.length>0&&headroom!==0))return undefined;
 const expected=scheduleInput.events.filter(e=>e.inflow_authority==="expected"),total=expected.reduce((n,e)=>n+e.amount_paise,0);
 if(!nat(total)||c.expected_inflows_excluded_count!==expected.length||c.expected_inflows_excluded_paise!==total)return undefined;
 const memo=expected.length?checkedProjection(c.projected_with_expected_inflows,scheduleInput,true):null;
 if(expected.length?!memo:c.projected_with_expected_inflows!==null)return undefined;
 const schedule=Object.freeze({...raw,events:Object.freeze(scheduleInput.events.map(e=>Object.freeze({...e})))}) as unknown as ConfirmedCashSchedule;
 return Object.freeze({schedule,authoritative,expectedCount:expected.length,expectedPaise:total,memo});
}
