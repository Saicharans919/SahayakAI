/** PRIVATE synthetic voice only; no real mic, arbitrary audio, provider key,
 * public endpoint, legacy voice fallback or automatic planner send. */
import {getActiveCsrfToken,getClientAudienceMode,isCookieSessionMode} from "../../api/client";
import {privateSessionLocalOrigin,readPrivateSessionResponse} from "./planner-private-session-http";
import {PRIVATE_SESSION_PLAN,exactPrivateRow} from "./planner-private-session-contract";
import {PRIVATE_SESSION_HEADER,type PlannerPrivateSessionPort,type PrivateVoiceContext,type PrivateSessionView} from "./planner-private-session-port";
import {admitVoiceWav,checkedReplySafe,sameVoiceScope,voiceDraftSafe,type PlannerPrivateVoicePort,type PlannerVoiceScope,type PlannerVoiceRecognize,type PlannerVoiceListen} from "./planner-voice-review";

const clipId="kirana-opening-hi-01",asrModel="gemini-transcribe-1",ttsModel="gemini-3.8-flash-lite-tts";
const endpoint="/private-fixture/planner-voice/";
const integer=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
const positive=(x:unknown):x is number=>integer(x)&&x>0;
const usage=(x:unknown)=>x===null||exactPrivateRow(x,["input_tokens","output_tokens","total_tokens"])&&positive(x.input_tokens)&&positive(x.output_tokens)&&positive(x.total_tokens)&&x.total_tokens<=2_000_000&&x.total_tokens===x.input_tokens+x.output_tokens;
const current=(v:Record<string,unknown>,c:PrivateVoiceContext)=>v.synthetic_session_id===c.runId&&sameVoiceScope(c.scope,v.scope);
const failure=()=>{throw new Error("Private synthetic speech held")};
export function admitPrivateVoiceDraft(v:unknown,c:PrivateVoiceContext,sanitize:(s:string)=>string):unknown|null{
 if(!exactPrivateRow(v,["synthetic_session_id","scope","clip_id","status","transcript","confidence","requires_readback_confirmation","model","locale_hint","provider_reported_languages","duration_ms","usage","execution_mode"])||!current(v,c)||!c.openingAllowed||c.scope.case_ref!==null||v.clip_id!==clipId||v.status!=="review"||v.confidence!==null||v.requires_readback_confirmation!==true||v.model!==asrModel||v.locale_hint!=="hi-IN"||v.execution_mode!=="approved_synthetic"||!integer(v.duration_ms)||v.duration_ms<100||v.duration_ms>15000||!usage(v.usage)||!voiceDraftSafe(v.transcript,sanitize)||
  !Array.isArray(v.provider_reported_languages)||v.provider_reported_languages.length>16||new Set(v.provider_reported_languages).size!==v.provider_reported_languages.length||!v.provider_reported_languages.every(x=>typeof x==="string"&&/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/u.test(x)))return null;
 // The already-reviewed component owns the draft. Do not expose provider
 // annotations as a detected-language or confidence claim.
 return Object.freeze({scope:c.scope,clip_id:clipId,status:"review",transcript:v.transcript,confidence:null,requires_readback_confirmation:true});
}
export async function admitPrivateVoicePlayback(v:unknown,c:PrivateVoiceContext,sanitize:(s:string)=>string):Promise<unknown|null>{
 if(!exactPrivateRow(v,["synthetic_session_id","scope","text","status","model","locale_hint","duration_ms","sample_rate_hz","mime_type","usage","audio_base64","execution_mode"])||!current(v,c)||!c.scope.case_ref||v.text!==c.checkedReply||!checkedReplySafe(v.text,sanitize)||v.status!=="ready"||v.model!==ttsModel||v.locale_hint!=="hi-IN"||v.execution_mode!=="approved_synthetic"||v.sample_rate_hz!==24000||v.mime_type!=="audio/wav"||!integer(v.duration_ms)||v.duration_ms<100||v.duration_ms>20000||!usage(v.usage)||typeof v.audio_base64!=="string"||v.audio_base64.length>1280060||v.audio_base64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/u.test(v.audio_base64))return null;
 try{
  const encoded=v.audio_base64,data=atob(encoded);if(btoa(data)!==encoded)return null;
  const raw=new Uint8Array(data.length);for(let i=0;i<data.length;i++)raw[i]=data.charCodeAt(i);
  const audio=await admitVoiceWav(new Blob([raw],{type:"audio/wav"}));if(!audio||Math.ceil((audio.size-44)*1000/48000)!==v.duration_ms)return null;
  return Object.freeze({scope:c.scope,text:c.checkedReply,status:"ready",audio});
 }catch{return null}
}
export function admitPrivateVoiceRevoke(v:unknown,c:PrivateVoiceContext):boolean{
 return exactPrivateRow(v,["synthetic_session_id","scope","status"])&&current(v,c)&&v.status==="revoked";
}
/** One shared capability per mounted private run. Each immutable view gets a
 * stable child port. Purpose caps survive view changes; backend separately
 * enforces them across reload/tabs, no refunds on failure/cancel. */
export interface PrivateVoiceBridge {
 forView:(view:PrivateSessionView)=>Readonly<{context:PrivateVoiceContext;port:PlannerPrivateVoicePort}>|null;
}
type VoiceRequest=PlannerVoiceRecognize|PlannerVoiceListen|Readonly<{scope:PlannerVoiceScope;purpose:"revoke_voice";confirmed:true}>;
export type PrivateVoiceHttp=(kind:"transcribe"|"listen"|"revoke",body:VoiceRequest,c:PrivateVoiceContext,signal:AbortSignal)=>Promise<unknown>;
/** Test seam only: accepts a locally supplied fake transport, never creates
 * network access. Actual path construction below stays compile-gated. */
export function createPrivateVoiceBridgeForTransport(planner:PlannerPrivateSessionPort,sanitize:(s:string)=>string,http:PrivateVoiceHttp):PrivateVoiceBridge{
 const cache=new WeakMap<PrivateSessionView,Readonly<{context:PrivateVoiceContext;port:PlannerPrivateVoicePort}>>();
 const spent=new Set<"transcribe"|"listen">();let revoked=false,pending:Promise<unknown>|null=null,recognized:PrivateVoiceContext|null=null;
 function forView(view:PrivateSessionView){
  const found=planner.voiceContext(view);if(!found)return null;const c:PrivateVoiceContext=found;const old=cache.get(view);if(old&&old.context===c)return old;
  const valid=(s:PlannerVoiceScope)=>planner.voiceContext(view)===c&&sameVoiceScope(c.scope,s);
  const canRecognize=(s:PlannerVoiceScope)=>valid(s)&&c.openingAllowed&&!s.case_ref&&!revoked&&!spent.has("transcribe")&&!pending;
  const canListen=(s:PlannerVoiceScope,t:string)=>valid(s)&&!!s.case_ref&&t===c.checkedReply&&checkedReplySafe(t,sanitize)&&!revoked&&!spent.has("listen")&&!pending;
  async function call(kind:"transcribe"|"listen",r:PlannerVoiceRecognize|PlannerVoiceListen,signal:AbortSignal){
   if(signal.aborted||revoked||pending)return failure();
   if(kind==="transcribe"){
    const t=r as PlannerVoiceRecognize;if(!canRecognize(t.scope)||t.clip_id!==clipId||t.purpose!=="recognize_synthetic_clip"||t.consent!==true)return failure();
   }else{
    const t=r as PlannerVoiceListen;if(!canListen(t.scope,t.text)||t.purpose!=="listen_checked_reply"||t.consent!==true)return failure();
   }
   spent.add(kind);
   const req=planner.withVoiceAuthority(c,signal,async inner=>{
    const raw=await http(kind,r,c,inner);
    const admitted=kind==="transcribe"?admitPrivateVoiceDraft(raw,c,sanitize):await admitPrivateVoicePlayback(raw,c,sanitize);
    if(!admitted||inner.aborted||revoked||!valid(r.scope))return failure();return admitted;
   });
   pending=req;
   try{const result=await req;if(signal.aborted||revoked||!valid(r.scope))return failure();if(kind==="transcribe")recognized=c;return result}
   finally{if(pending===req)pending=null}
  }
  const canRevoke=(s:PlannerVoiceScope)=>valid(s)&&!revoked&&spent.size>0;
  async function revoke(s:PlannerVoiceScope,signal:AbortSignal){
   if(!canRevoke(s)||signal.aborted)return Object.freeze({requested:false,confirmed:false});
   revoked=true;recognized=null;
   // Caller has synchronously aborted recognition/playback before this action.
   // Let that browser operation release its lock, then revoke the exact lease.
   const inFlight=pending;if(inFlight){try{await inFlight}catch{/* never retry */}}
   if(!valid(s)||signal.aborted)return Object.freeze({requested:true,confirmed:false});
   try{
    const confirmed=await planner.withVoiceAuthority(c,signal,async inner=>admitPrivateVoiceRevoke(await http("revoke",Object.freeze({scope:s,purpose:"revoke_voice",confirmed:true}),c,inner),c));
    return Object.freeze({requested:true,confirmed:confirmed===true&&!signal.aborted&&valid(s)});
   }catch{return Object.freeze({requested:true,confirmed:false})}
  }
  const port:PlannerPrivateVoicePort=Object.freeze({mode:"private_synthetic_voice",runId:c.runId,clipId,canRecognize,canListen,canRevoke,matchesDraft:(s:PlannerVoiceScope,t:string)=>valid(s)&&recognized===c&&c.openingAllowed&&t===PRIVATE_SESSION_PLAN.opening&&!revoked,recognize:(r:PlannerVoiceRecognize,signal:AbortSignal)=>call("transcribe",r,signal),synthesize:(r:PlannerVoiceListen,signal:AbortSignal)=>call("listen",r,signal),revoke});
  const v=Object.freeze({context:c,port});cache.set(view,v);return v;
 }
 return Object.freeze({forView});
}
export function createPrivateVoiceBridge(planner:PlannerPrivateSessionPort,sanitize:(s:string)=>string):PrivateVoiceBridge|null{
 const csrf=getActiveCsrfToken();
 const enabled=()=>import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE==="true"&&privateSessionLocalOrigin()&&isCookieSessionMode()&&getClientAudienceMode()==="adult"&&!!csrf&&getActiveCsrfToken()===csrf;
 if(!enabled())return null;
 const http:PrivateVoiceHttp=async(kind,body,c,signal)=>{
  if(!enabled()||signal.aborted||planner.voiceContext(c.view)!==c||!sameVoiceScope(c.scope,body.scope))return failure();
  const controller=new AbortController(),cancel=()=>controller.abort(),timer=window.setTimeout(cancel,45000);
  signal.addEventListener("abort",cancel,{once:true});
  try{
   const response=await fetch(endpoint+kind,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal,headers:{"Accept-Language":"hi","X-Sahayak-Audience":"adult","X-CSRF-Token":csrf!,"Content-Type":"application/json",[PRIVATE_SESSION_HEADER]:c.runId},body:JSON.stringify(body)});
   if(!enabled()||signal.aborted||controller.signal.aborted||response.status!==200)return failure();
   const checked=await readPrivateSessionResponse(response,kind==="listen"?1400000:16000);
   if(!enabled()||signal.aborted||controller.signal.aborted||!exactPrivateRow(checked,["status","contentType","cacheControl","body"])||checked.status!==200)return failure();return checked.body;
  }catch{return failure()}finally{window.clearTimeout(timer);signal.removeEventListener("abort",cancel)}
 };
 return createPrivateVoiceBridgeForTransport(planner,sanitize,http);
}
