import {plannerDisplayTextSafe,type PlannerCaseRef,type PlannerLocale} from "./planner-ui-contract";

/** Offline injected capability only. It is not a microphone, network or production
 * speech contract. A future adapter must separately admit the canonical server
 * authority, provider response and explicit purpose grant. */
export type PlannerVoiceScope=Readonly<{
 owner_id:string;session_generation:number;approval_epoch:number;locale:PlannerLocale;
 case_ref:PlannerCaseRef|null;turn_id:string|null;question_id:string|null;
}>;
export type ReviewedVoiceDraft=Readonly<{scope:PlannerVoiceScope;text:string}>;
export type PlannerVoiceRecognize=Readonly<{scope:PlannerVoiceScope;clip_id:string;purpose:"recognize_synthetic_clip";consent:true}>;
export type PlannerVoiceListen=Readonly<{scope:PlannerVoiceScope;text:string;purpose:"listen_checked_reply";consent:true}>;
export interface PlannerVoiceFixturePort {
 readonly mode:"synthetic_fixture";
 recognize:(request:PlannerVoiceRecognize,signal:AbortSignal)=>Promise<unknown>;
 synthesize:(request:PlannerVoiceListen,signal:AbortSignal)=>Promise<unknown>;
}
export interface PlannerPrivateVoicePort {
 readonly mode:"private_synthetic_voice";
 readonly runId:string;
 readonly clipId:"kirana-opening-hi-01";
 canRecognize:(scope:PlannerVoiceScope)=>boolean;
 canListen:(scope:PlannerVoiceScope,text:string)=>boolean;
 /** Exact current run may revoke all attempted speech, even after completion. */
 canRevoke:(scope:PlannerVoiceScope)=>boolean;
 matchesDraft:(scope:PlannerVoiceScope,text:string)=>boolean;
 recognize:(request:PlannerVoiceRecognize,signal:AbortSignal)=>Promise<unknown>;
 synthesize:(request:PlannerVoiceListen,signal:AbortSignal)=>Promise<unknown>;
 revoke:(scope:PlannerVoiceScope,signal:AbortSignal)=>Promise<Readonly<{requested:boolean;confirmed:boolean}>>;
}
export const plannerVoiceClips=Object.freeze({en:"planner-sample-en-01",te:"planner-sample-te-01",hi:"planner-sample-hi-01"} as const);
const token=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(x);
const integer=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=1;
function exact(x:unknown,keys:readonly string[]):Record<string,unknown>|null {
 if(!x||typeof x!=="object"||Array.isArray(x))return null;
 const proto=Object.getPrototypeOf(x),ds=Object.getOwnPropertyDescriptors(x);
 return (proto===Object.prototype||proto===null)&&Reflect.ownKeys(ds).length===keys.length&&keys.every(k=>Object.hasOwn(ds,k)&&Object.hasOwn(ds[k],"value"))?x as Record<string,unknown>:null;
}
function date(x:unknown):x is string{
 if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(x))return false;
 const t=new Date(x+"T00:00:00Z");return Number.isFinite(t.valueOf())&&t.toISOString().slice(0,10)===x;
}
export function admitVoiceScope(raw:unknown):PlannerVoiceScope|null{
 const r=exact(raw,["owner_id","session_generation","approval_epoch","locale","case_ref","turn_id","question_id"]);
 if(!r||!token(r.owner_id)||!integer(r.session_generation)||!integer(r.approval_epoch)||!(r.locale==="en"||r.locale==="te"||r.locale==="hi"))return null;
 let ref:PlannerCaseRef|null=null;
 if(r.case_ref!==null){
  const c=exact(r.case_ref,["case_id","snapshot_id","revision","as_of"]);
  if(!c||!token(c.case_id)||!token(c.snapshot_id)||!integer(c.revision)||!date(c.as_of)||!token(r.turn_id)||!(r.question_id===null||token(r.question_id)))return null;
  ref=Object.freeze({case_id:c.case_id,snapshot_id:c.snapshot_id,revision:c.revision,as_of:c.as_of});
 }else if(r.turn_id!==null||r.question_id!==null)return null;
 return Object.freeze({owner_id:r.owner_id,session_generation:r.session_generation,approval_epoch:r.approval_epoch,locale:r.locale,case_ref:ref,turn_id:r.turn_id as string|null,question_id:r.question_id as string|null});
}
export function sameVoiceScope(a:PlannerVoiceScope,b:unknown):boolean {
 const v=admitVoiceScope(b);return !!v&&JSON.stringify(admitVoiceScope(a))===JSON.stringify(v);
}
const bounded=(s:unknown,max:number):s is string=>typeof s==="string"&&s.trim()===s&&s.length>0&&Array.from(s).length<=max&&!/[\p{Cc}\p{Cs}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(s);
const noSpeech=new Set(["inaudible","unintelligible","silence","no speech","no audio","noise","music"]);
function meaningful(s:string){
 const marker=(s.toLowerCase().match(/[a-z]+/gu)??[]).join(" ");
 return /[\p{L}\p{N}]/u.test(s)&&!(!/\p{N}/u.test(s)&&![...s].some(c=>/\p{L}/u.test(c)&&c.codePointAt(0)!>127)&&noSpeech.has(marker));
}
export function voiceDraftSafe(s:unknown,sanitize:(s:string)=>string):s is string{
 // The planner composer is deliberately bounded to 300 characters; never
 // truncate a longer returned draft or convert a no-speech marker to a claim.
 return bounded(s,300)&&meaningful(s)&&sanitize(s)===s&&plannerDisplayTextSafe(s,sanitize);
}
export function checkedReplySafe(s:unknown,sanitize:(s:string)=>string):s is string{
 return bounded(s,500)&&meaningful(s)&&plannerDisplayTextSafe(s,sanitize);
}
export function admitRecognition(raw:unknown,request:PlannerVoiceRecognize,sanitize:(s:string)=>string,privateOpening=false):string|null {
 const scoped=admitVoiceScope(request.scope);
 if(!scoped||request.purpose!=="recognize_synthetic_clip"||request.consent!==true||request.clip_id!==(privateOpening?"kirana-opening-hi-01":plannerVoiceClips[scoped.locale])||(privateOpening&&(scoped.locale!=="hi"||scoped.case_ref!==null))||(scoped.case_ref&&scoped.question_id===null))return null;
 const r=exact(raw,["scope","clip_id","status","transcript","confidence","requires_readback_confirmation"]);
 return r&&sameVoiceScope(request.scope,r.scope)&&r.clip_id===request.clip_id&&r.status==="review"&&r.confidence===null&&r.requires_readback_confirmation===true&&voiceDraftSafe(r.transcript,sanitize)?r.transcript:null;
}
/** Admit only canonical bounded PCM16 mono WAV. No media-source sniff/fallback,
 * codec guess, URL or browser TTS. This checks format, not spoken semantics. */
export async function admitVoiceWav(blob:unknown):Promise<Blob|null>{
 if(!(blob instanceof Blob)||blob.type!=="audio/wav"||blob.size<44+4800||blob.size>44+24_000*2*20)return null;
 let b:ArrayBuffer;try{b=await blob.arrayBuffer()}catch{return null}if(!(b instanceof ArrayBuffer)||b.byteLength!==blob.size)return null;
 const v=new DataView(b),tag=(p:number)=>String.fromCharCode(...new Uint8Array(b,p,4));
 if(tag(0)!=="RIFF"||v.getUint32(4,true)!==b.byteLength-8||tag(8)!=="WAVE"||tag(12)!=="fmt "||
  v.getUint32(16,true)!==16||v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||tag(36)!=="data")return null;
 const rate=v.getUint32(24,true),size=v.getUint32(40,true);
 if(rate!==24000||v.getUint32(28,true)!==rate*2||v.getUint16(32,true)!==2||v.getUint16(34,true)!==16||
  size!==b.byteLength-44||size%2!==0||size<rate*2*.1||size>rate*2*20||!new Uint8Array(b,44).some(x=>x!==0))return null;
 // Reconstruct the playback Blob only from the exact bytes checked above.
 return new Blob([b],{type:"audio/wav"});
}
export async function admitListen(raw:unknown,request:PlannerVoiceListen):Promise<Blob|null>{
 const scoped=admitVoiceScope(request.scope);if(!scoped?.case_ref||request.purpose!=="listen_checked_reply"||request.consent!==true||!bounded(request.text,500))return null;
 const r=exact(raw,["scope","text","status","audio"]);
 return r&&sameVoiceScope(request.scope,r.scope)&&r.text===request.text&&r.status==="ready"?admitVoiceWav(r.audio):null;
}
