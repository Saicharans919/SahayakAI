/** Unmounted, local private synthetic-session controller. It accepts an
 * explicitly injected transport, never fetches by itself or enables a provider.
 * Future App wiring must use the separate private compile/run gate and exact
 * same-origin cookie/CSRF transport; ordinary and mock ports stay unchanged. */
import {PRIVATE_SESSION_PLAN,admitSessionPreflight,admitSessionStatus,admitSessionTurn,admitSessionDetail,admitSessionRoadmap,admitCloseLease,exactPrivateRow,type PrivateSessionLease,type SessionStatus,type SessionTurn} from "./planner-private-session-contract";
import type {PlannerAction,PlannerCaseRef,PlannerRequest} from "./planner-ui-contract";
import type {PlannerRoadmap} from "./planner-roadmap";
import {admitCashPreview,type PlannerCashRequest} from "./planner-dated-cash";
import {admitPrivateCashRequest,privateCashHeaders,PRIVATE_CASH_PATH} from "./planner-private-cash-contract";
import type {PlannerVoiceScope} from "./planner-voice-review";
import {privateProviderUnavailable,PrivateSessionHold} from "./planner-local-api";
export {PrivateSessionHold} from "./planner-local-api";

const owner="a1000000-0000-4000-8000-000000000001";
const base="/v1/cofounder/planner",statusPath=base+"/synthetic-session-status",sessionPath=base+"/synthetic-session",turnPath=base+"/turn";
export const PRIVATE_SESSION_HEADER="X-Sahayak-Synthetic-Session-Id";
type CreateBody=Readonly<{scenario_id:typeof PRIVATE_SESSION_PLAN.scenario_id;ttl_seconds:number;max_attempts:number}>;
export type PrivateSessionHttpRequest=Readonly<{
 path:string;method:"GET"|"POST"|"DELETE";body?:CreateBody|PlannerRequest|PlannerCashRequest;
 headers:Readonly<Record<string,string>>;signal:AbortSignal;credentials:"same-origin";cache:"no-store";redirect:"error";maxResponseBytes:512000;timeoutMs:30000;
}>;
export type PrivateSessionHttpTransport=(request:PrivateSessionHttpRequest)=>Promise<unknown>;
/** Only an already-checked reply may become displayed. Raw status, details,
 * diagnostic payloads, authority tokens and unconfirmed facts are not returned. */
export type PrivateSessionChoice=Readonly<{runId:string;ref:PlannerCaseRef|null;action:PlannerAction}>;
export type PrivateSessionView=Readonly<{
 runId:string;turns:readonly SessionTurn[];choices:readonly PrivateSessionChoice[];
 roadmap:PlannerRoadmap|null;
 attemptsUsed:number;attemptsRemaining:number;totals:SessionStatus["totals"];blocked:SessionStatus["blocked"];
}>;
/** Immutable view-bound authority for the private synthetic voice bridge;
 * not an egress grant and never a general-purpose microphone route. */
export type PrivateVoiceContext=Readonly<{runId:string;scope:PlannerVoiceScope;view:PrivateSessionView;checkedReply:string|null;openingAllowed:boolean}>;
export interface PlannerPrivateSessionPort{
 readonly mode:"private_live_session";readonly owner_id:string;readonly session_generation:number;readonly snapshot_day:string;
 readonly opening:string;readonly locale:"hi";
 voiceContext:(expected:PrivateSessionView)=>PrivateVoiceContext|null;
 /** The deterministic preview is a separate one-use capability, not a planner turn. */
 cashCurrent:(expected:PrivateSessionView)=>boolean;
 canPreviewCash:(expected:PrivateSessionView)=>boolean;
 previewCash:(expected:PrivateSessionView,ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal)=>Promise<unknown>;
 withVoiceAuthority:<T>(expected:PrivateVoiceContext,signal:AbortSignal,work:(signal:AbortSignal)=>Promise<T>)=>Promise<T>;
 isCurrent:()=>boolean;
 /** Mount only an explicit Open action; no request or inference on creation. */
 open:(signal:AbortSignal)=>Promise<PrivateSessionView>;
 /** Caller must deliberately choose/send an immutable choice from the current view. */
 advance:(choice:PrivateSessionChoice,signal:AbortSignal)=>Promise<PrivateSessionView>;
 /** Explicit close, not inferred server logout or session revocation on hide. */
 close:(signal:AbortSignal)=>Promise<boolean>;
 retire:()=>void;
}
type Props=Readonly<{
 ownerId:string;sessionGeneration:number;locale:string;authMode:"cookie";snapshotDay:string;
 /** Trusted private entry owns the page-scoped one-use run latch. */
 claimRun:()=>boolean;isCurrent:()=>boolean;readCsrf:()=>string|null;dayNow:()=>string;
 /** Monotonic local clock, independently of server-provided expiry text. */
 monotonicNow:()=>number;onOwnerMismatch:()=>void;sanitize:(s:string)=>string;
 transport:PrivateSessionHttpTransport;
}>;
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function admitJson(r:unknown,status:number,cashOnly=false):unknown{
 if(!exactPrivateRow(r,["status","cacheControl","contentType","body"])||r.status!==status||typeof r.cacheControl!=="string"||typeof r.contentType!=="string")throw new PrivateSessionHold();
 const cache=r.cacheControl.toLowerCase().split(",").map(v=>v.trim());
 if((cashOnly?cache.length!==1||cache[0]!=="no-store":!cache.includes("private")||!cache.includes("no-store")||cache.includes("public"))||r.contentType.split(";")[0].trim().toLowerCase()!=="application/json")throw new PrivateSessionHold();
 return r.body;
}
const authKeys=["authenticated","founder_id","auth_mode","permission_epoch","csrf_token"] as const;
type Operation={abort:AbortController;cancel:()=>void;outer:AbortSignal};
export function createPrivateSessionPort(p:Props):PlannerPrivateSessionPort|null{
 if(p.ownerId!==owner||p.locale!=="hi"||p.authMode!=="cookie"||!positive(p.sessionGeneration)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(p.snapshotDay)||p.dayNow()!==p.snapshotDay||!p.isCurrent())return null;
 const date=new Date(p.snapshotDay+"T00:00:00Z");if(!Number.isFinite(date.valueOf())||date.toISOString().slice(0,10)!==p.snapshotDay)return null;
 let phase:"fresh"|"opening"|"active"|"advancing"|"held"|"closing"|"closed"|"retired"="fresh";
 let lease:PrivateSessionLease|null=null,accepted:SessionStatus|null=null,view:PrivateSessionView|null=null,history:readonly SessionTurn[]=Object.freeze([]);
 let voice:PrivateVoiceContext|null=null,roadmap:PlannerRoadmap|null=null,cashSpent=false;
 let capturedCsrf:string|null=null,epoch:number|null=null,deadline=Number.POSITIVE_INFINITY,lastNow=-1,operation:Operation|null=null;
 function localAuthority(){return p.isCurrent()&&p.dayNow()===p.snapshotDay&&(!capturedCsrf||p.readCsrf()===capturedCsrf)}
 function current(){
  // Fail closed on clock rewind or expiry, independently of server checks.
  // A rendering check cannot cancel an explicit exact-lease revoke,
  // including after the local planning deadline has expired.
  if(phase==="closed"||phase==="retired"||phase==="held"||phase==="closing")return false;
  const now=p.monotonicNow();
  if(!localAuthority()){retire();return false}
  if(!Number.isFinite(now)||now<0||now<lastNow||now>=deadline){phase="held";operation?.abort.abort();clear();return false}
  lastNow=now;return true;
 }
 function require(op:Operation,closing=false){
  if(operation!==op||op.abort.signal.aborted||op.outer.aborted||!(closing?phase==="closing"&&localAuthority():current()))throw new PrivateSessionHold();
 }
 function start(signal:AbortSignal):Operation{
  if(operation||signal.aborted)throw new PrivateSessionHold();
  const abort=new AbortController(),cancel=()=>abort.abort(),op={abort,cancel,outer:signal};
  signal.addEventListener("abort",cancel,{once:true});operation=op;return op;
 }
 function ownsOperation(op:Operation){return operation===op}
 function end(op:Operation){op.outer.removeEventListener("abort",op.cancel);if(operation===op)operation=null}
 function clear(){voice=null;view=null;accepted=null;roadmap=null;history=Object.freeze([])}
 function retire(){phase="retired";operation?.abort.abort();clear()}
 function fail(reason:PrivateSessionHold["reason"]="uncertain"):never{if(phase!=="retired"&&phase!=="closed"){phase="held";clear()}throw new PrivateSessionHold(reason)}
 function ownerMismatch(){retire();p.onOwnerMismatch();throw new PrivateSessionHold()}
 async function json(op:Operation,path:string,method:"GET"|"POST"|"DELETE",expected:number,body?:CreateBody|PlannerRequest,runId?:string,closing=false){
  require(op,closing);
  const headers:Record<string,string>={"Accept-Language":"hi","X-Sahayak-Audience":"adult"};
  if(method!=="GET"){if(!capturedCsrf)throw new PrivateSessionHold();headers["X-CSRF-Token"]=capturedCsrf}
  if(body)headers["Content-Type"]="application/json";
  if(runId)headers[PRIVATE_SESSION_HEADER]=runId;
  const r=await p.transport(Object.freeze({path,method,headers:Object.freeze(headers),signal:op.abort.signal,credentials:"same-origin",cache:"no-store",redirect:"error",maxResponseBytes:512000,timeoutMs:30000,...(body?{body}:{})}));
  require(op,closing);
  if(path===turnPath&&method==="POST"&&expected===200&&exactPrivateRow(r,["status","cacheControl","contentType","body"])&&r.status===503){
   if(privateProviderUnavailable(503,admitJson(r,503)))throw new PrivateSessionHold("provider_unavailable");
  }
  return admitJson(r,expected);
 }
 async function auth(op:Operation,closing=false){
  const me=await json(op,"/v1/auth/me","GET",200,undefined,undefined,closing);
  if(!me||typeof me!=="object"||(me as Record<string,unknown>).id!==owner||(me as Record<string,unknown>).practice_mode_enabled!==false)ownerMismatch();
  const s=await json(op,"/v1/auth/session","GET",200,undefined,undefined,closing);
  if(!exactPrivateRow(s,authKeys)||s.authenticated!==true||s.founder_id!==owner||s.auth_mode!=="cookie"||!positive(s.permission_epoch)||s.csrf_token!==capturedCsrf||epoch!==null&&epoch!==s.permission_epoch)ownerMismatch();
  epoch=(s as Record<string,unknown>).permission_epoch as number;
 }
 const status=(op:Operation,caseId?:string,runId?:string,closing=false)=>json(op,statusPath+(caseId?"?case_id="+encodeURIComponent(caseId):""),"GET",200,undefined,runId,closing);
 function remember(s:SessionStatus){lease=s.lease;deadline=Math.min(deadline,p.monotonicNow()+s.lease.remainingSeconds*1000);accepted=s}
 function install(s:SessionStatus):PrivateSessionView{
  remember(s);
  const ref=history.at(-1)?.turn.case_ref??null;
  const choices=Object.freeze(s.choices.map(action=>Object.freeze({runId:s.lease.id,ref,action})));
  view=Object.freeze({runId:s.lease.id,turns:history,choices,roadmap,attemptsUsed:s.lease.attemptsUsed,attemptsRemaining:s.lease.maxAttempts-s.lease.attemptsUsed,totals:s.totals,blocked:s.blocked});
  phase="active";
  const last=history.at(-1)?.turn??null;
  voice=epoch===null?null:Object.freeze({runId:s.lease.id,view,scope:Object.freeze({owner_id:owner,session_generation:p.sessionGeneration,approval_epoch:epoch,locale:"hi",case_ref:last?.case_ref??null,turn_id:last?.turn_id??null,question_id:last?.interaction.kind==="question"?last.interaction.id:null}),checkedReply:last?.reply??null,openingAllowed:!last&&choices.some(c=>c.action.kind==="start"&&c.action.text===PRIVATE_SESSION_PLAN.opening)});
  return view;
 }
 async function open(signal:AbortSignal):Promise<PrivateSessionView>{
  if(phase!=="fresh"||signal.aborted||!current()||!p.claimRun())throw new PrivateSessionHold();
  phase="opening";
  const op=start(signal);
  capturedCsrf=p.readCsrf();
  try{
   if(!capturedCsrf||p.sanitize(PRIVATE_SESSION_PLAN.opening)!==PRIVATE_SESSION_PLAN.opening)throw new PrivateSessionHold();
   await auth(op);if(epoch===null||!admitSessionPreflight(await status(op),epoch))throw new PrivateSessionHold();
   await auth(op);
   const created=await json(op,sessionPath,"POST",201,Object.freeze({scenario_id:PRIVATE_SESSION_PLAN.scenario_id,ttl_seconds:PRIVATE_SESSION_PLAN.ttl_seconds,max_attempts:PRIVATE_SESSION_PLAN.max_attempts}));
   const s=admitSessionStatus(created,{epoch,previous:null,history,sanitize:p.sanitize});
   if(!s||s.lease.attemptsUsed!==0||s.lease.status!=="active"||s.choices.length!==1||s.choices[0].kind!=="start")throw new PrivateSessionHold();
   remember(s);await auth(op);require(op);return install(s);
  }catch{return fail()}finally{end(op)}
 }
 async function advance(choice:PrivateSessionChoice,signal:AbortSignal):Promise<PrivateSessionView>{
  // Choice object is an ephemeral capability. A stale/copied callback, hidden
  // scope or double click cannot start a second operation.
  if(phase!=="active"||operation||signal.aborted||!current()||!lease||!accepted||!view||!view.choices.includes(choice)||choice.runId!==lease.id||!same(choice.ref,history.at(-1)?.turn.case_ref??null))throw new PrivateSessionHold();
  const prior=accepted,run=lease,action=choice.action,priorHistory=history;
  phase="advancing";voice=null;view=null;
  const op=start(signal);
  try{
   await auth(op);if(epoch===null)throw new PrivateSessionHold();
   const before=admitSessionStatus(await status(op,undefined,run.id),{epoch,previous:run,history:priorHistory,sanitize:p.sanitize});
   if(!before||before.lease.attemptsUsed!==prior.lease.attemptsUsed||!same(before.choices,prior.choices)||!before.choices.some(a=>same(a,action)))throw new PrivateSessionHold();
   remember(before);await auth(op);require(op);
   const body:PlannerRequest=Object.freeze({version:"founder-planner-ui-v1",locale:"hi",case_ref:choice.ref,action});
   const raw=await json(op,turnPath,"POST",200,body,run.id);
   const turn=admitSessionTurn(raw,p.snapshotDay,priorHistory,p.sanitize);if(!turn)throw new PrivateSessionHold();
   await auth(op);
   const detail=await json(op,base+"/cases/"+encodeURIComponent(turn.case_ref.case_id),"GET",200,undefined,run.id);
   const s=admitSessionStatus(await status(op,turn.case_ref.case_id,run.id),{epoch,previous:before.lease,history:priorHistory,candidate:{turn,action},sanitize:p.sanitize});
   if(!s||!s.usage||s.lease.attemptsUsed!==prior.lease.attemptsUsed+1)throw new PrivateSessionHold();
   const next=Object.freeze([...priorHistory,Object.freeze({turn,action,usage:s.usage})]);
   if(!admitSessionDetail(detail,next,p.snapshotDay,p.sanitize))throw new PrivateSessionHold();
   const nextRoadmap=admitSessionRoadmap(detail,next,p.sanitize);if(nextRoadmap===undefined)throw new PrivateSessionHold();
   remember(s);await auth(op);require(op);
   history=next;roadmap=nextRoadmap;return install(s);
  }catch(e){
   // No retry, re-dispatch, fallback or hidden output. Only a fresh successful
   // owner check can retain the closed provider-unavailable classification.
   let reason:PrivateSessionHold["reason"]="uncertain";
   if(ownsOperation(op)&&!op.abort.signal.aborted&&localAuthority()){
    try{await auth(op);require(op);if(e instanceof PrivateSessionHold)reason=e.reason}catch{/* terminal */}
   }
   return fail(reason);
  }finally{end(op)}
 }
 function voiceContext(expected:PrivateSessionView):PrivateVoiceContext|null{
  return phase==="active"&&current()&&view===expected&&voice?.view===expected?voice:null;
 }
 async function withVoiceAuthority<T>(expected:PrivateVoiceContext,signal:AbortSignal,work:(signal:AbortSignal)=>Promise<T>):Promise<T>{
  if(operation||signal.aborted||voiceContext(expected.view)!==expected||!accepted||!lease)throw new PrivateSessionHold();
  const prior=accepted,run=lease,priorHistory=history,op=start(signal);
  async function check(){
   await auth(op);if(epoch===null||voiceContext(expected.view)!==expected)throw new PrivateSessionHold();
   const s=admitSessionStatus(await status(op,undefined,run.id),{epoch,previous:lease??run,history:priorHistory,sanitize:p.sanitize});
   if(!s||s.lease.attemptsUsed!==prior.lease.attemptsUsed||!same(s.choices,prior.choices)||!same(s.totals,prior.totals)||voiceContext(expected.view)!==expected)throw new PrivateSessionHold();
   remember(s);await auth(op);require(op);
  }
  try{
   try{await check()}catch{if(op.abort.signal.aborted||op.outer.aborted)throw new PrivateSessionHold();return fail()}
   let result:T;try{result=await work(op.abort.signal)}catch(e){
    // Voice errors/cancel never automatically send or hold a valid typed
    // action. The next typed turn still requires its own exact preflight.
    if(!localAuthority())retire();throw e;
   }
   try{await check()}catch{if(op.abort.signal.aborted||op.outer.aborted)throw new PrivateSessionHold();return fail()}
   return result;
  }finally{end(op)}
 }
 function cashCurrent(expected:PrivateSessionView):boolean{
  return phase==="active"&&current()&&view===expected&&!!roadmap&&expected.roadmap===roadmap&&history.at(-1)?.turn.interaction.kind==="task";
 }
 const canPreviewCash=(expected:PrivateSessionView)=>cashCurrent(expected)&&!cashSpent;
 async function previewCash(expected:PrivateSessionView,ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal):Promise<unknown>{
  if(operation||signal.aborted||!canPreviewCash(expected)||!accepted||!lease||!admitPrivateCashRequest(body,p.sanitize))throw new PrivateSessionHold();
  const last=history.at(-1)?.turn;if(!last||!same(ref,last.case_ref))throw new PrivateSessionHold();
  const pinned=structuredClone(body),prior=accepted,run=lease,priorHistory=history,op=start(signal);
  async function check(){
   await auth(op);if(epoch===null||!cashCurrent(expected))throw new PrivateSessionHold();
   const statusRead=admitSessionStatus(await status(op,ref.case_id,run.id),{epoch,previous:lease??run,history:priorHistory,sanitize:p.sanitize});
   if(!statusRead||statusRead.lease.attemptsUsed!==prior.lease.attemptsUsed||!same(statusRead.choices,prior.choices)||!same(statusRead.totals,prior.totals))throw new PrivateSessionHold();
   const detail=await json(op,base+"/cases/"+encodeURIComponent(ref.case_id),"GET",200,undefined,run.id);
   if(!admitSessionDetail(detail,priorHistory,p.snapshotDay,p.sanitize)||!same(admitSessionRoadmap(detail,priorHistory,p.sanitize),expected.roadmap)||!cashCurrent(expected))throw new PrivateSessionHold();
   remember(statusRead);await auth(op);require(op);
  }
  try{
   try{await check()}catch{if(op.abort.signal.aborted||op.outer.aborted)throw new PrivateSessionHold();return fail()}
   // Consume before the one permitted deterministic dispatch. No refund/retry
   // on uncertain I/O, malformed output, cancellation or replacement scope.
   if(!cashCurrent(expected)||!capturedCsrf||cashSpent)throw new PrivateSessionHold();cashSpent=true;
   const headers=Object.freeze({"Accept-Language":"hi","X-Sahayak-Audience":"adult","X-CSRF-Token":capturedCsrf,"Content-Type":"application/json",[PRIVATE_SESSION_HEADER]:run.id,...privateCashHeaders(ref,last.turn_id)});
   let raw:unknown;
   try{
    raw=admitJson(await p.transport(Object.freeze({path:PRIVATE_CASH_PATH,method:"POST",headers,body:pinned,signal:op.abort.signal,credentials:"same-origin",cache:"no-store",redirect:"error",maxResponseBytes:512000,timeoutMs:30000})),200,true);
    require(op);if(!admitCashPreview(raw,pinned))throw new PrivateSessionHold();
   }catch(e){
    if(ownsOperation(op)&&!op.abort.signal.aborted&&localAuthority()){try{await auth(op)}catch{/* confirmed mismatch retires owner */}}
    if(!localAuthority())retire();throw e;
   }
   try{await check()}catch{if(op.abort.signal.aborted||op.outer.aborted)throw new PrivateSessionHold();return fail()}
   if(!cashCurrent(expected))throw new PrivateSessionHold();return raw;
  }finally{end(op)}
 }
 async function close(signal:AbortSignal):Promise<boolean>{
  if(!lease||!localAuthority()||operation||phase==="retired"||phase==="closing"||phase==="closed"||signal.aborted)return false;
  const known=lease;phase="closing";clear();const op=start(signal);
  try{
   await auth(op,true);if(epoch===null)throw new PrivateSessionHold();
   const l=admitCloseLease(await status(op,undefined,known.id,true),epoch,known,false);if(!l)throw new PrivateSessionHold();
   const closed=admitCloseLease(await json(op,sessionPath,"DELETE",200,undefined,l.id,true),epoch,l,true);
   if(!closed)throw new PrivateSessionHold();await auth(op,true);require(op,true);phase="closed";lease=null;return true;
  }catch{phase="retired";lease=null;return false}finally{end(op)}
 }
 return Object.freeze({mode:"private_live_session",owner_id:owner,session_generation:p.sessionGeneration,snapshot_day:p.snapshotDay,locale:"hi",opening:PRIVATE_SESSION_PLAN.opening,isCurrent:current,voiceContext,withVoiceAuthority,cashCurrent,canPreviewCash,previewCash,open,advance,close,retire});
}
