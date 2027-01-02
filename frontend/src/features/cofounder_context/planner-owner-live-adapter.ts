/** Unmounted, default-disabled integration seam for C1's future authenticated
 * owner planner. This is an adapter NORMALIZED transport contract, not a claim
 * of a new HTTP route or provider capability. Real endpoint mapping and mount
 * require independent review of the actual C1 OpenAPI and deployment profile.
 */
import {API_BASE_URL,COOKIE_SESSION_SENTINEL,getActiveCsrfToken,getClientAudienceMode,isCookieSessionMode} from "../../api/client";
import {cashReviewDay} from "./cash-review-day";
import {hasAmbiguousNumericToken} from "../../voice/amounts";
import {admitOwnerLivePlannerCase,admitPlannerSave,samePlannerRef,type OwnerLiveCaseProjection,type PlannerSave,type PlannerSaveProof} from "./planner-local-api";
import {admitPlannerTurn,plannerTurnDisplaySafe,type PlannerAction,type PlannerLocale,type PlannerRequest,type PlannerTurn} from "./planner-ui-contract";

type NormalizeAuthority=Readonly<{
 owner_id:string;permission_epoch:number;auth_mode:"cookie";audience:"adult";
 planner_enabled:true;live_model_enabled:true;real_founder_data_allowed:true;
 egress_consent_granted:true;emergency_stop_egress:false;writes_allowed:boolean;
 pinned_model:string;
}>;
/** The future reviewed wire mapping must obtain this authority atomically from
 * the authenticated server, not construct it from browser flags or user text.
 * readCase/advance/reviewSave must be same-owner cookie+CSRF routes; no mocks.
 * No endpoint URI, provider credential, or network client belongs here. */
export interface OwnerLiveTransport {
 inspect:(signal:AbortSignal)=>Promise<unknown>;
 advance:(body:PlannerRequest,signal:AbortSignal)=>Promise<unknown>;
 readCase:(plannerCaseId:string,signal:AbortSignal)=>Promise<unknown>;
 reviewSave?:(plannerCaseId:string,body:PlannerSave,signal:AbortSignal)=>Promise<unknown>;
}
export interface OwnerLiveScope {
 readonly ownerId:string;
 readonly sessionGeneration:number;
 readonly permissionEpoch:number;
 readonly authToken:string;
 readonly locale:PlannerLocale;
 readonly trustedDay:string;
 readonly approvedPlannerModel:string;
 /** False on owner replacement, logout, lock, hidden/private screen,
  * browser/route retirement, consent change, day rollover or profile change. */
 isCurrent:()=>boolean;
 sanitize:(text:string)=>string;
}
type Phase="idle"|"pending"|"ready"|"held"|"retired";
export type OwnerLiveConversationState=Readonly<{
 phase:Phase;case:OwnerLiveCaseProjection|null;saved:PlannerSaveProof|null;
}>;
export type OwnerSavedSelection=Readonly<{plannerCaseId:string;ventureId:string}>;
export interface OwnerLivePlannerAdapter {
 readonly mode:"owner_live_planner";
 getSnapshot:()=>OwnerLiveConversationState;
 subscribe:(listener:()=>void)=>()=>void;
 resume:(selection:OwnerSavedSelection,signal:AbortSignal)=>Promise<boolean>;
 submit:(action:PlannerAction,signal:AbortSignal)=>Promise<boolean>;
 saveReviewed:(confirmation:Readonly<{founderConfirmed:true;label:string;operationId:string;caseRef:PlannerTurn["case_ref"]}>,signal:AbortSignal)=>Promise<boolean>;
 retire:()=>void;
}
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(x);
const token=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(x);
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0;
const day=(x:unknown):x is string=>{
 if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(x))return false;
 const d=new Date(x+"T00:00:00.000Z");return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===x;
};
function exact(raw:unknown,keys:readonly string[]):raw is Record<string,unknown>{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return false;
 const proto=Object.getPrototypeOf(raw),d=Object.getOwnPropertyDescriptors(raw);
 return (proto===Object.prototype||proto===null)&&Reflect.ownKeys(d).length===keys.length&&keys.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],"value"));
}
const authKeys=["owner_id","permission_epoch","auth_mode","audience","planner_enabled","live_model_enabled","real_founder_data_allowed","egress_consent_granted","emergency_stop_egress","writes_allowed","pinned_model"] as const;
/** This decoder is for normalized authority ONLY. A mapping to C1's actual
 * authenticated response(s) is a separate, mandatory integration gate. */
export function admitOwnerLiveAuthority(raw:unknown,scope:OwnerLiveScope):NormalizeAuthority|null{
 if(!exact(raw,authKeys)||raw.owner_id!==scope.ownerId||raw.permission_epoch!==scope.permissionEpoch||
    raw.auth_mode!=="cookie"||raw.audience!=="adult"||raw.planner_enabled!==true||raw.live_model_enabled!==true||
    raw.real_founder_data_allowed!==true||raw.egress_consent_granted!==true||raw.emergency_stop_egress!==false||
    typeof raw.writes_allowed!=="boolean"||raw.pinned_model!==scope.approvedPlannerModel)return null;
 return Object.freeze({...raw}) as NormalizeAuthority;
}
function sameOwnerOrigin(){
 if(typeof window==="undefined")return false;
 const here=window.location;
 if(here.protocol!=="https:"&&!(here.protocol==="http:"&&here.hostname==="127.0.0.1"))return false;
 try{const api=new URL(API_BASE_URL||here.origin,here.origin);return api.origin===here.origin&&!api.username&&!api.password}catch{return false}
}
const initial=Object.freeze({phase:"idle",case:null,saved:null}) as OwnerLiveConversationState;
const retired=Object.freeze({phase:"retired",case:null,saved:null}) as OwnerLiveConversationState;
const held=Object.freeze({phase:"held",case:null,saved:null}) as OwnerLiveConversationState;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const safeInput=(s:unknown,max:number,sanitize:(s:string)=>string):s is string=>typeof s==="string"&&s.trim()===s&&s.length>0&&Array.from(s).length<=max&&
 !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s)&&sanitize(s)===s;
function admittedAction(raw:unknown,previous:PlannerTurn|null,sanitize:(v:string)=>string):PlannerAction|null{
 if(exact(raw,["kind","text"])&&raw.kind==="start"&&!previous&&safeInput(raw.text,600,sanitize)&&!hasAmbiguousNumericToken(raw.text))
  return Object.freeze({kind:"start",text:raw.text});
 const i=previous?.interaction;
 if(i?.kind==="question"&&exact(raw,["kind","question_id","text"])&&raw.kind==="answer"&&raw.question_id===i.id&&safeInput(raw.text,600,sanitize)&&!hasAmbiguousNumericToken(raw.text))
  return Object.freeze({kind:"answer",question_id:i.id,text:raw.text});
 if(i?.kind==="options"&&exact(raw,["kind","hypothesis_id"])&&raw.kind==="consider"&&token(raw.hypothesis_id)&&i.options.some(o=>o.id===raw.hypothesis_id))
  return Object.freeze({kind:"consider",hypothesis_id:raw.hypothesis_id});
 if(i?.kind==="task"&&i.task.status==="ready_to_review"&&exact(raw,["kind","task_id"])&&raw.kind==="review_task"&&raw.task_id===i.task.id)
  return Object.freeze({kind:"review_task",task_id:i.task.id});
 return null;
}
function unchangedConfirmed(previous:OwnerLiveCaseProjection|null,next:OwnerLiveCaseProjection){
 const confirmed=(p:OwnerLiveCaseProjection|null)=>p?.view.facts.filter(f=>f.provenance==="founder_confirmed_edit")??[];
 const reviewed=(p:OwnerLiveCaseProjection|null)=>p?.view.proposals.filter(f=>f.status==="confirmed"||f.status==="rejected")??[];
 return same(confirmed(previous),confirmed(next))&&same(reviewed(previous),reviewed(next))&&same(previous?.view.attachedCash??null,next.view.attachedCash)&&
  (previous?.view.savedVentureId??null)===next.view.savedVentureId&&(!previous||(
   previous.view.category===next.view.category&&previous.view.entryMode===next.view.entryMode));
}

/** The ordinary render and fixed synthetic operator builds cannot opt in.
 * This module is intentionally not mounted anywhere pending C1's actual
 * route/schema mapping, owner consent review and independent acceptance. */
export function createOwnerLivePlannerAdapter(scope:OwnerLiveScope,transport:OwnerLiveTransport):OwnerLivePlannerAdapter|null{
 if(import.meta.env.MODE!=="authenticated-owner-planner"||import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE!=="true"||
  import.meta.env.VITE_RENDER_AUTH_TEST==="true"||import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true"||
  import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION==="true"||import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE==="true"||
  import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API==="true"||import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE==="true"||
  import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE==="true"||!uuid(scope.ownerId)||!positive(scope.sessionGeneration)||
  !positive(scope.permissionEpoch)||scope.authToken!==COOKIE_SESSION_SENTINEL||!["en","hi","te"].includes(scope.locale)||
  !day(scope.trustedDay)||scope.trustedDay!==cashReviewDay()||!token(scope.approvedPlannerModel)||!scope.isCurrent()||
  !sameOwnerOrigin()||!isCookieSessionMode()||getClientAudienceMode()!=="adult")return null;
 const csrf=getActiveCsrfToken();if(!csrf)return null;
 // Pin primitive identity against mutation/reuse of caller-provided objects.
 const s=Object.freeze({...scope});
 let state:OwnerLiveConversationState=initial,busy:AbortController|null=null,closed=false;
 const listeners=new Set<()=>void>(),seen=new Set<string>();
 const current=()=>!closed&&s.isCurrent()&&sameOwnerOrigin()&&isCookieSessionMode()&&getClientAudienceMode()==="adult"&&getActiveCsrfToken()===csrf&&cashReviewDay()===s.trustedDay;
 const publish=(next:OwnerLiveConversationState)=>{state=Object.freeze(next);for(const listener of listeners){try{listener()}catch{/* Subscriber errors cannot grant or retain authority. */}}};
 function retire(){if(closed)return;closed=true;busy?.abort();busy=null;seen.clear();publish(retired);listeners.clear()}
 async function run(signal:AbortSignal,fn:(c:AbortController)=>Promise<OwnerLiveConversationState>):Promise<boolean>{
  if(!current()||busy||signal.aborted||state.phase==="held")return false;
  const c=new AbortController();busy=c;
  const abort=()=>c.abort();signal.addEventListener("abort",abort,{once:true});
  // Hide the previously displayed case during uncertain mutation/readback.
  publish({phase:"pending",case:null,saved:null});
  try{
   const next=await fn(c);
   if(!current()||busy!==c||c.signal.aborted){retire();return false}
   publish(next);return true;
  }catch{
   if(!current()||c.signal.aborted){retire();return false}
   if(busy===c)publish(held);
   return false;
  }finally{signal.removeEventListener("abort",abort);if(busy===c)busy=null}
 }
 const check=(c:AbortController)=>{if(!current()||busy!==c||c.signal.aborted)throw Error("Owner planner scope retired")};
 async function authority(c:AbortController,write=false){
  check(c);const a=admitOwnerLiveAuthority(await transport.inspect(c.signal),s);check(c);
  if(!a||write&&!a.writes_allowed)throw Error("Owner planner held");
  return a;
 }
 const mark=(turn:PlannerTurn)=>{seen.add(turn.turn_id);seen.add("snapshot:"+turn.case_ref.snapshot_id)};
 async function resume(selection:OwnerSavedSelection,signal:AbortSignal){
  if(state.phase!=="idle"||!exact(selection,["plannerCaseId","ventureId"])||!token(selection.plannerCaseId)||!uuid(selection.ventureId))return false;
  const pinned={...selection};
  return run(signal,async c=>{
   await authority(c);
   const raw=await transport.readCase(pinned.plannerCaseId,c.signal);check(c);
   // The stored case may legitimately predate today; it is not a fresh model
   // response. Never pass historical as_of as the current trusted day.
   const rawRef=raw&&typeof raw==="object"?(raw as {case_ref?:unknown}).case_ref:null;
   const asOf=rawRef&&typeof rawRef==="object"?(rawRef as {as_of?:unknown}).as_of:null;
   if(!day(asOf)||asOf>s.trustedDay)throw Error("Held");
   const admitted=admitOwnerLivePlannerCase(raw,s.locale,asOf,s.sanitize,s.approvedPlannerModel);
   if(!admitted||admitted.view.status==="revoked"||admitted.view.ref.case_id!==pinned.plannerCaseId||
      admitted.view.savedVentureId!==pinned.ventureId)throw Error("Held");
   await authority(c);mark(admitted.view.turn);
   return {phase:"ready",case:admitted,saved:null};
  });
 }
 async function submit(action:PlannerAction,signal:AbortSignal){
  if(!["idle","ready"].includes(state.phase)||!current())return false;
  const before=state.case,previous=before?.view.turn??null;
  if(before&&before.view.status!=="active")return false;
  const admitted=admittedAction(action,previous,s.sanitize);if(!admitted)return false;
  const body=Object.freeze({version:"founder-planner-ui-v1",locale:s.locale,case_ref:previous?.case_ref??null,action:admitted}) satisfies PlannerRequest;
  return run(signal,async c=>{
   await authority(c);
   const raw=await transport.advance(body,c.signal);check(c);
   const next=admitPlannerTurn(raw,s.locale,previous,seen,s.trustedDay);
   if(!next||!plannerTurnDisplaySafe(next,s.sanitize)||next.case_ref.revision!==(previous?previous.case_ref.revision+1:1))throw Error("Held");
   const detail=admitOwnerLivePlannerCase(await transport.readCase(next.case_ref.case_id,c.signal),s.locale,s.trustedDay,s.sanitize,s.approvedPlannerModel,next);
   check(c);
   if(!detail||detail.view.status!=="active"||detail.latestModelId!==s.approvedPlannerModel||!unchangedConfirmed(before,detail))throw Error("Held");
   await authority(c);mark(next);
   return {phase:"ready",case:detail,saved:null};
  });
 }
 async function saveReviewed(confirmation:Readonly<{founderConfirmed:true;label:string;operationId:string;caseRef:PlannerTurn["case_ref"]}>,signal:AbortSignal){
  const before=state.case;
  if(state.phase!=="ready"||!before||before.view.status!=="active"||before.view.savedVentureId||!transport.reviewSave||
     !exact(confirmation,["founderConfirmed","label","operationId","caseRef"])||confirmation.founderConfirmed!==true||
     !safeInput(confirmation.label,80,s.sanitize)||!token(confirmation.operationId)||confirmation.operationId.length<4||
     confirmation.operationId.length>80||!samePlannerRef(confirmation.caseRef,before.view.ref)||before.view.ref.as_of!==s.trustedDay||
     before.view.turn.interaction.kind!=="task"||before.view.turn.interaction.task.status!=="ready_to_review"||
     !before.view.roadmap||before.view.roadmap.stale)return false;
  const request:PlannerSave=Object.freeze({expected_revision:before.view.ref.revision,expected_snapshot_id:before.view.ref.snapshot_id,
   expected_as_of:before.view.ref.as_of,founder_confirmed:true,plan_label:confirmation.label,operation_id:confirmation.operationId,link_existing_venture_id:null});
  const save=transport.reviewSave;
  return run(signal,async c=>{
   await authority(c,true);
   const receipt=admitPlannerSave(await save(before.view.ref.case_id,request,c.signal),before.view.ref);check(c);
   if(!receipt)throw Error("Held");
   const detail=admitOwnerLivePlannerCase(await transport.readCase(before.view.ref.case_id,c.signal),s.locale,s.trustedDay,s.sanitize,s.approvedPlannerModel);
   check(c);
   if(!detail||detail.view.status!=="active"||!samePlannerRef(detail.view.ref,before.view.ref)||
     detail.view.savedVentureId!==receipt.ventureId||!same(detail.view.turn,before.view.turn)||
     !same(detail.view.facts,before.view.facts)||!same(detail.view.proposals,before.view.proposals)||
     !same(detail.view.roadmap,before.view.roadmap)||detail.view.category!==before.view.category||detail.view.entryMode!==before.view.entryMode||
     detail.view.suggestedCategory!==before.view.suggestedCategory||detail.view.suggestedEntryMode!==before.view.suggestedEntryMode||
     !same(detail.view.attachedCash,before.view.attachedCash))throw Error("Held");
   await authority(c,true);return {phase:"ready",case:detail,saved:receipt};
  });
 }
 return Object.freeze({mode:"owner_live_planner",getSnapshot:()=>current()?state:retired,
  subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},resume,submit,saveReviewed,retire});
}
