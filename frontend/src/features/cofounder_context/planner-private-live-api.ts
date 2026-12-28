// Private one-shot synthetic diagnostic only. The ordinary/mock planner port is
// deliberately unchanged. This module is reachable only from the private build.
import {API_BASE_URL,COOKIE_SESSION_SENTINEL,getActiveCsrfToken,getClientAudienceMode,isCookieSessionMode} from "../../api/client";
import {cashReviewDay} from "./cash-review-day";
import {admitPlannerTurn,plannerDisplayTextSafe,plannerTurnDisplaySafe,type PlannerTurn,type PlannerRequest} from "./planner-ui-contract";
import {samePlannerRef} from "./planner-local-api";

export const PRIVATE_MODEL="gemini-3.5-flash-lite";
export const PRIVATE_SCENARIO="kirana_hi_hinglish";
export const PRIVATE_OPENING="mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai.";
const privateOwner="a1000000-0000-4000-8000-000000000001";
const statusPath="/v1/cofounder/planner/synthetic-session-status";
const scenarioIds=["tailor_te_roman","kirana_hi_hinglish","dairy_en_operating","zero_capital_hi"];
type Row=Record<string,unknown>;
const row=(v:unknown):Row|null=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:null;
const exact=(v:unknown,keys:readonly string[]):v is Row=>!!row(v)&&Object.keys(v as Row).length===keys.length&&keys.every(k=>Object.hasOwn(v as Row,k));
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const positive=(v:unknown):v is number=>integer(v)&&v>0;
const token=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const statusKeys=["auth_mode","permission_epoch","pinned_model","active_model_route","live_model_enabled","real_founder_data_allowed","synthetic_only_enforced","adult_audience_verified","egress_consent_granted","approved_synthetic_scenario_ids","case_bound","case_ref","synthetic_approved","synthetic_scenario_id","turns_recorded","live_gemini_turns","mock_injected_turns","actual_live_gemini_verified","total_input_tokens","total_output_tokens","total_thoughts_tokens","total_tokens","last_turn"] as const;
const usageKeys=["turn_id","requested_model_id","actual_model_id","execution_mode","finish_reason","attempts","input_tokens","output_tokens","thoughts_tokens","total_tokens","latency_ms","final_text_thought_signature_present","validation_passed"] as const;
const telemetryKeys=["turn_id","requested_model_id","actual_model_id","execution_mode","finish_reason","attempts","input_tokens","output_tokens","latency_ms","validation_passed","repair_attempted"] as const;
const numericUsage=["input_tokens","output_tokens","thoughts_tokens","total_tokens","latency_ms"] as const;
type Usage=Readonly<{input:number;output:number;thoughts:number;total:number;latencyMs:number}>;
export type VerifiedPrivateTurn=Readonly<{turn:PlannerTurn;usage:Usage}>;
export interface PlannerPrivateLivePort {
 readonly mode:"private_live_one_shot";readonly opening:string;readonly owner_id:string;readonly session_generation:number;readonly snapshot_day:string;
 isCurrent:()=>boolean;
 run:(signal:AbortSignal,sanitize:(s:string)=>string)=>Promise<VerifiedPrivateTurn>;
}
export class PrivateLiveHold extends Error {constructor(){super("Private synthetic diagnostic held");this.name="PrivateLiveHold"}}

function statusBase(v:unknown,epoch:number):v is Row {
 return exact(v,statusKeys)&&positive(epoch)&&v.auth_mode==="cookie"&&v.permission_epoch===epoch&&
 v.pinned_model===PRIVATE_MODEL&&v.active_model_route==="live_gemini_synthetic_only"&&v.live_model_enabled===true&&
 v.real_founder_data_allowed===false&&v.synthetic_only_enforced===true&&v.adult_audience_verified===true&&v.egress_consent_granted===true&&
 Array.isArray(v.approved_synthetic_scenario_ids)&&v.approved_synthetic_scenario_ids.length===scenarioIds.length&&new Set(v.approved_synthetic_scenario_ids).size===scenarioIds.length&&scenarioIds.every(id=>(v.approved_synthetic_scenario_ids as unknown[]).includes(id));
}
export function admitPrivatePreflight(v:unknown,epoch:number):boolean {
 return statusBase(v,epoch)&&v.case_bound===false&&v.case_ref===null&&v.synthetic_approved===null&&v.synthetic_scenario_id===null&&
 v.turns_recorded===0&&v.live_gemini_turns===0&&v.mock_injected_turns===0&&v.actual_live_gemini_verified===false&&v.total_input_tokens===0&&v.total_output_tokens===0&&v.total_thoughts_tokens===0&&v.total_tokens===0&&v.last_turn===null;
}
export function admitPrivateUsage(v:unknown,epoch:number,turn:PlannerTurn,telemetry:unknown):Usage|null {
 if(!statusBase(v,epoch)||v.case_bound!==true||!samePlannerRef(v.case_ref,turn.case_ref)||v.synthetic_approved!==true||v.synthetic_scenario_id!==PRIVATE_SCENARIO||v.turns_recorded!==1||v.live_gemini_turns!==1||v.mock_injected_turns!==0||v.actual_live_gemini_verified!==true)return null;
 const u=v.last_turn;
 if(!exact(u,usageKeys)||u.turn_id!==turn.turn_id||u.requested_model_id!==PRIVATE_MODEL||u.actual_model_id!==PRIVATE_MODEL||u.execution_mode!=="live_gemini"||u.finish_reason!=="STOP"||u.attempts!==1||u.validation_passed!==true||typeof u.final_text_thought_signature_present!=="boolean"||!numericUsage.every(k=>integer(u[k])))return null;
 const input=u.input_tokens as number,output=u.output_tokens as number,thoughts=u.thoughts_tokens as number,total=u.total_tokens as number,latencyMs=u.latency_ms as number;
 if(!positive(input)||input>65536||!positive(output)||output>4096||thoughts>16384||!positive(total)||total>86016||!Number.isSafeInteger(input+output+thoughts)||input+output+thoughts!==total||
 v.total_input_tokens!==input||v.total_output_tokens!==output||v.total_thoughts_tokens!==thoughts||v.total_tokens!==total)return null;
 if(!Array.isArray(telemetry)||telemetry.length!==1||!exact(telemetry[0],telemetryKeys))return null;
 const t=telemetry[0];
 if(t.repair_attempted!==false||telemetryKeys.some(k=>k!=="repair_attempted"&&t[k]!==u[k]))return null;
 return Object.freeze({input,output,thoughts,total,latencyMs});
}
const caseKeys=["case_ref","entry_mode","business_category","suggested_entry_mode","suggested_category","locale","stage","status","persisted_venture_id","founder_statements","proposed_fact_extractions","model_hypotheses","verified_evidence","confirmed_dated_cash_schedule","checked_calculations","establishment_roadmap","decision_receipt","latest_turn","telemetry"] as const;
const draftKeys=["draft_id","field","action","value","is_unknown","paise_value","dated_cash_opening_paise","dated_cash_events","status","proposed_at_revision","source_turn_id"] as const;
const factKeys=["fact_id","field","value","status","provenance","is_unknown","reported_at_revision","paise_value"] as const;
const fields=new Set(["skills","education","experience","work_place","sell_place","channel","resources_equipment","help_available","available_time","available_capital","cash_pool","household_reserve","potential_customers","buyer_observations","business_idea","premises","sourcing_notes","pricing_notes","financing_requested","dated_cash_event","constraint","other"]);
const cashClass=(v:string)=>{const n=v.normalize("NFKC").trim();return /(?:^|[^a-z])(?:business_only|includes_household)(?:$|[^a-z])/iu.test(n)||/^(?:business[ -]only|includes[ -]household)$/iu.test(n)};
const plain=(v:unknown,sanitize:(s:string)=>string):v is string=>typeof v==="string"&&v.trim()===v&&Array.from(v).length<=240&&plannerDisplayTextSafe(v,sanitize)&&!/^[-+\u2212]?(?:nan|inf(?:inity)?)$/iu.test(v.normalize("NFKC"));
/** Companion is read-only in this single fixed opening. Reject scope drift or
 * any confirmation/persistence; do not render model extraction drafts. */
export function admitPrivateDetail(raw:unknown,turn:PlannerTurn,day:string,sanitize:(s:string)=>string):readonly unknown[]|null {
 if(!exact(raw,caseKeys)||raw.status!=="active"||raw.locale!=="hi"||raw.stage!==turn.stage||raw.entry_mode!=="discover_skill"||raw.business_category!=="custom"||!samePlannerRef(raw.case_ref,turn.case_ref)||turn.case_ref.revision!==1||
 raw.persisted_venture_id!==null||raw.confirmed_dated_cash_schedule!==null||raw.establishment_roadmap!==null||row(raw.decision_receipt)?.approval_required!==true||row(raw.decision_receipt)?.language_code!=="hi"||row(raw.decision_receipt)?.verdict!=="needs_more_facts"||!Array.isArray(row(raw.decision_receipt)?.calculations)||(row(raw.decision_receipt)!.calculations as unknown[]).length!==0||!Array.isArray(row(raw.decision_receipt)?.confirmed_facts)||(row(raw.decision_receipt)!.confirmed_facts as unknown[]).length!==0||
 !Array.isArray(raw.founder_statements)||raw.founder_statements.length!==1||!Array.isArray(raw.proposed_fact_extractions)||raw.proposed_fact_extractions.length>32||!Array.isArray(raw.model_hypotheses)||raw.model_hypotheses.length>2||!Array.isArray(raw.verified_evidence)||!Array.isArray(raw.checked_calculations)||raw.checked_calculations.length!==0)return null;
 const companion=admitPlannerTurn(raw.latest_turn,"hi",null,new Set(),day);
 if(!companion||!same(companion,turn)||!plannerTurnDisplaySafe(companion,sanitize))return null;
 const f=raw.founder_statements[0];
 if(!exact(f,factKeys)||!token(f.fact_id)||f.field!=="authored_utterance"||f.value!==PRIVATE_OPENING||f.status!=="current"||f.provenance!=="founder_verbatim"||f.is_unknown!==false||f.reported_at_revision!==1||f.paise_value!==null)return null;
 const ids=new Set<unknown>(),activeFields=new Set<unknown>();
 for(const d of raw.proposed_fact_extractions){
  if(!exact(d,draftKeys)||!token(d.draft_id)||ids.has(d.draft_id)||typeof d.field!=="string"||!fields.has(d.field)||!["set","withdraw","mark_unknown"].includes(String(d.action))||!plain(d.value,sanitize)||typeof d.is_unknown!=="boolean"||!(d.paise_value===null||integer(d.paise_value)&&d.paise_value<=100_000_000_000)||d.dated_cash_opening_paise!==null||!Array.isArray(d.dated_cash_events)||d.dated_cash_events.length!==0||
   !["unconfirmed_model_suggestion","superseded"].includes(String(d.status))||d.proposed_at_revision!==1||d.source_turn_id!==turn.turn_id)return null;
  if(d.action==="set"&&(!d.value||d.is_unknown!==false)||d.action==="mark_unknown"&&(d.is_unknown!==true||d.paise_value!==null))return null;
  if(d.field==="cash_pool"&&(d.paise_value!==null||d.action==="set"&&!["business_only","includes_household"].includes(d.value)||d.action!=="set"&&/\p{Nd}|[₹$]/u.test(d.value)))return null;
  if((d.field==="available_capital"||d.field==="household_reserve")&&cashClass(d.value))return null;
  if(!["available_capital","household_reserve"].includes(d.field)&&d.paise_value!==null)return null;
  if(d.status==="unconfirmed_model_suggestion"){if(activeFields.has(d.field))return null;activeFields.add(d.field);}
  ids.add(d.draft_id);
 }
 return Array.isArray(raw.telemetry)?raw.telemetry:null;
}
const localOrigin=()=>typeof window!=="undefined"&&window.location.hostname==="127.0.0.1"&&window.location.protocol==="http:"&&window.location.pathname==="/"&&!window.location.search&&!window.location.hash&&(()=>{try{return new URL(API_BASE_URL||window.location.origin,window.location.origin).origin===window.location.origin}catch{return false}})();
let attempted=false; // survives remount/owner exit within this page; server fixture enforces cap across reloads/tabs.
export function createPrivateLivePort({ownerId,sessionGeneration,authToken,locale,isCurrent,onOwnerMismatch}:{ownerId:string;sessionGeneration:number;authToken:string;locale:string;isCurrent:()=>boolean;onOwnerMismatch:()=>void}):PlannerPrivateLivePort|null {
 if(attempted||import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE!=="true"||!localOrigin()||ownerId!==privateOwner||locale!=="hi"||!positive(sessionGeneration)||authToken!==COOKIE_SESSION_SENTINEL||!isCookieSessionMode()||getClientAudienceMode()!=="adult")return null;
 const day=cashReviewDay();let retired=false,capturedCsrf:string|null=null;
 const current=()=>!retired&&isCurrent()&&localOrigin()&&isCookieSessionMode()&&getClientAudienceMode()==="adult"&&cashReviewDay()===day&&(!capturedCsrf||getActiveCsrfToken()===capturedCsrf);
 const requireCurrent=(signal:AbortSignal)=>{if(!current()||signal.aborted)throw new PrivateLiveHold()};
 const mismatch=()=>{retired=true;onOwnerMismatch();throw new PrivateLiveHold()};
 async function json(path:string,signal:AbortSignal,body?:PlannerRequest){
  requireCurrent(signal);const timerController=new AbortController(),cancel=()=>timerController.abort(),timer=setTimeout(cancel,30000);
  signal.addEventListener("abort",cancel,{once:true});
  try{
   const r=await fetch(path,{method:body?"POST":"GET",credentials:"same-origin",redirect:"error",cache:"no-store",signal:timerController.signal,headers:{"Accept-Language":"hi","X-Sahayak-Audience":"adult",...(body?{"Content-Type":"application/json","X-CSRF-Token":capturedCsrf!}:{})},...(body?{body:JSON.stringify(body)}:{})});
   requireCurrent(signal);
   const cache=(r.headers.get("cache-control")??"").toLowerCase().split(",").map(v=>v.trim());
   if(r.status!==200||!cache.includes("private")||!cache.includes("no-store")||(r.headers.get("content-type")??"").split(";")[0].trim().toLowerCase()!=="application/json")throw new PrivateLiveHold();
   const text=await r.text();if(text.length>512000)throw new PrivateLiveHold();
   const value:unknown=JSON.parse(text);requireCurrent(signal);return value;
  }catch{throw new PrivateLiveHold()}finally{clearTimeout(timer);signal.removeEventListener("abort",cancel)}
 }
 async function auth(signal:AbortSignal,epoch?:number){
  const me=row(await json("/v1/auth/me",signal));
  if(me?.id!==ownerId||me.practice_mode_enabled!==false)mismatch();
  const s=await json("/v1/auth/session",signal);
  if(!exact(s,["authenticated","founder_id","auth_mode","permission_epoch","csrf_token"])||s.authenticated!==true||s.auth_mode!=="cookie"||s.founder_id!==ownerId||!positive(s.permission_epoch)||s.csrf_token!==capturedCsrf||epoch!==undefined&&s.permission_epoch!==epoch)mismatch();
  return (s as Row).permission_epoch as number;
 }
 async function run(signal:AbortSignal,sanitize:(s:string)=>string):Promise<VerifiedPrivateTurn>{
  requireCurrent(signal);if(attempted)throw new PrivateLiveHold();attempted=true;
  capturedCsrf=getActiveCsrfToken();if(!capturedCsrf||sanitize(PRIVATE_OPENING)!==PRIVATE_OPENING)throw new PrivateLiveHold();
  try{
   const epoch=await auth(signal);
   if(!admitPrivatePreflight(await json(statusPath,signal),epoch))throw new PrivateLiveHold();
   await auth(signal,epoch);requireCurrent(signal);
   const body:PlannerRequest={version:"founder-planner-ui-v1",locale:"hi",case_ref:null,action:{kind:"start",text:PRIVATE_OPENING}};
   const turn=admitPlannerTurn(await json("/v1/cofounder/planner/turn",signal,body),"hi",null,new Set(),day);
   if(!turn||turn.case_ref.revision!==1||!plannerTurnDisplaySafe(turn,sanitize))throw new PrivateLiveHold();
   await auth(signal,epoch);
   const id=encodeURIComponent(turn.case_ref.case_id);
   const detail=await json("/v1/cofounder/planner/cases/"+id,signal);
   const telemetry=admitPrivateDetail(detail,turn,day,sanitize);
   if(!telemetry)throw new PrivateLiveHold();
   const usage=admitPrivateUsage(await json(statusPath+"?case_id="+id,signal),epoch,turn,telemetry);
   if(!usage)throw new PrivateLiveHold();
   await auth(signal,epoch);requireCurrent(signal);
   return Object.freeze({turn,usage});
  }catch{
   // Never re-dispatch. Check identity once after a hold while still current.
   if(current()&&!signal.aborted){try{await auth(signal)}catch{/* original hold stays terminal */}}
   throw new PrivateLiveHold();
  }
 }
 return Object.freeze({mode:"private_live_one_shot",opening:PRIVATE_OPENING,owner_id:ownerId,session_generation:sessionGeneration,snapshot_day:day,isCurrent:current,run});
}