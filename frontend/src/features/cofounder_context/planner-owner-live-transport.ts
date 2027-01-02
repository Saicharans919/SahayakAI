// Normal authenticated founder transport. Separate from local fixture and synthetic egress lanes.
import {API_BASE_URL, COOKIE_SESSION_SENTINEL, getActiveCsrfToken, getClientAudienceMode, isCookieSessionMode} from "../../api/client";
import {cashReviewDay} from "./cash-review-day";
import type {PlannerLocale} from "./planner-ui-contract";

export type OwnerHoldKind="retryable"|"budget"|"stale"|"authority"|"uncertain"|"consent"|"audience";
export class OwnerPlannerHold extends Error {
  constructor(readonly kind:OwnerHoldKind){super("Owner planner request held");this.name="OwnerPlannerHold";}
}
export function ownerObject(value:unknown):Record<string,unknown>|null {
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const proto=Object.getPrototypeOf(value);return proto===Object.prototype||proto===null?value as Record<string,unknown>:null;
}
export const ownerUUID=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
export const ownerToken=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v);
export const ownerPositive=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
export interface OwnerScope {
 ownerId:string;sessionGeneration:number;permissionEpoch?:number;authToken:string;
 locale:()=>PlannerLocale;isCurrent:()=>boolean;onOwnerMismatch:()=>void;
}
export function ownerLiveProfileEnabled():boolean {
 return import.meta.env.MODE==="authenticated-owner-planner"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE==="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST!=="true"&&
 import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE!=="true"&&import.meta.env.VITE_RENDER_AUTH_TEST!=="true"&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true";
}
export function ownerContractTestProfileEnabled():boolean{
 return import.meta.env.MODE==="owner-planner-contract-test"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST==="true"&&
 import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API!=="true"&&
 import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE!=="true"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE!=="true"&&import.meta.env.VITE_RENDER_AUTH_TEST!=="true"&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true";
}
function sameOrigin():boolean {
 if(typeof window==="undefined"||window.location.protocol!=="https:"&&!(window.location.protocol==="http:"&&window.location.hostname==="127.0.0.1"))return false;
 try {const u=new URL(API_BASE_URL||window.location.origin,window.location.origin);return u.origin===window.location.origin&&!u.username&&!u.password;}catch{return false;}
}
function admitHold(status:number,raw:unknown):OwnerHoldKind{
 const o=ownerObject(raw),error=ownerObject(o?.error);
 const code=error?.code??o?.error_code;
 if(status===403&&code==="PURPOSE_GRANT_REQUIRED")return "consent";
 if(status===403&&code==="AUDIENCE_NOT_ATTESTED")return "audience";
 if(status===409)return "stale";
 if(status===401||status===403||status===404)return "authority";
 if(status===429&&o?.state_mutated===false)return "budget";
 if((status===502||status===503||status===504)&&o?.status==="hold"&&o.state_mutated===false&&o.retryable===true)return "retryable";
 return "uncertain";
}
function createTransport(scope:OwnerScope,profile:"live"|"contract-test"){
 const mock=profile==="contract-test";
 if(!(mock?ownerContractTestProfileEnabled()&&window.location.protocol==="http:"&&window.location.hostname==="127.0.0.1":ownerLiveProfileEnabled())||!ownerUUID(scope.ownerId)||!ownerPositive(scope.sessionGeneration)||(scope.permissionEpoch!==undefined&&!ownerPositive(scope.permissionEpoch))||scope.authToken!==COOKIE_SESSION_SENTINEL||!sameOrigin()||!isCookieSessionMode()||getClientAudienceMode()!=="adult")return null;
 const day=cashReviewDay();let retired=false,busy=false,epoch=scope.permissionEpoch??null;
 const current=()=>!retired&&scope.isCurrent()&&sameOrigin()&&isCookieSessionMode()&&getClientAudienceMode()==="adult"&&cashReviewDay()===day;
 function fail(kind:OwnerHoldKind):never{throw new OwnerPlannerHold(kind)}
 function requireCurrent(signal:AbortSignal){if(!current()||signal.aborted)fail("authority");}
 function mismatch():never{retired=true;scope.onOwnerMismatch();return fail("authority")}
 async function json(path:string,signal:AbortSignal,body?:unknown,pinned?:string|null,locale=scope.locale()){
   requireCurrent(signal);
   const write=body!==undefined;
   const allowed=write?path==="/v1/consents"||path==="/v1/finance/scenario-estimate"||path==="/v1/cofounder/planner/turn"||/^\/v1\/cofounder\/planner\/ventures\/[0-9a-f-]{36}\/(?:resume|transition-to-management)$/iu.test(path)||/^\/v1\/cofounder\/planner\/cases\/[A-Za-z0-9][A-Za-z0-9._:-]{0,95}\/(?:edit|review-save)$/u.test(path):["/v1/auth/session","/v1/auth/me","/v1/cofounder/planner/status","/v1/cofounder/planner/saved-cases","/v1/consents"].includes(path)||/^\/v1\/venture-cases\/[0-9a-f-]{36}$/iu.test(path)||/^\/v1\/cofounder\/planner\/cases\/[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(path);
   if(!allowed||path.includes(".."))fail("authority");
   if(write&&(!pinned||getActiveCsrfToken()!==pinned))mismatch();
   const timeout=new AbortController(),cancel=()=>timeout.abort(),timer=setTimeout(cancel,45000);
   signal.addEventListener("abort",cancel,{once:true});
   let res:Response,raw:unknown;
   try {
    res=await fetch(path,{method:write?"POST":"GET",credentials:"same-origin",redirect:"error",cache:"no-store",signal:timeout.signal,
      headers:{"Accept-Language":locale,"X-Sahayak-Audience":"adult",...(write?{"Content-Type":"application/json","X-CSRF-Token":pinned!}:{})},
      ...(write?{body:JSON.stringify(body)}:{})});
    if(!/^application\/json(?:;|$)/i.test(res.headers.get("content-type")||""))fail("uncertain");
    const text=await res.text();if(text.length>512000)fail("uncertain");raw=JSON.parse(text);
   }catch(e){if(e instanceof OwnerPlannerHold)throw e;return fail("uncertain");}
   finally{clearTimeout(timer);signal.removeEventListener("abort",cancel)}
   requireCurrent(signal);
   if(!/\bno-store\b/iu.test(res.headers.get("cache-control")||""))fail("uncertain");
   if(!res.ok)fail(admitHold(res.status,raw));
   return raw;
 }
 async function owner(signal:AbortSignal){
   const identity=ownerObject(await json("/v1/auth/session",signal));
   if(!identity||identity.authenticated!==true||identity.auth_mode!=="cookie"||identity.founder_id!==scope.ownerId||!ownerPositive(identity.permission_epoch)||epoch!==null&&identity.permission_epoch!==epoch||!identity.csrf_token||identity.csrf_token!==getActiveCsrfToken())mismatch();
   epoch=identity.permission_epoch as number;
   const profile=ownerObject(await json("/v1/auth/me",signal));
   if(!profile||profile.id!==scope.ownerId||profile.practice_mode_enabled!==false)mismatch();
 }
 async function preflight(signal:AbortSignal,needConsent:boolean,needWrites:boolean,needModel:boolean){
   await owner(signal);
   const s=ownerObject(await json("/v1/cofounder/planner/status",signal));
   if(!s||s.planner_enabled!==true||typeof s.live_model_enabled!=="boolean"||mock&&s.live_model_enabled!==false||!mock&&needModel&&s.live_model_enabled!==true||s.real_founder_data_allowed!==!mock||mock&&s.real_calls_observed!==0||needModel&&s.emergency_stop_egress!==false||s.pinned_model!=="gemini-3.5-flash-lite"||needWrites&&s.emergency_stop_writes!==false)fail("authority");
   const list=ownerObject(await json("/v1/consents",signal));
   if(!list||!Array.isArray(list.consents)||list.consents.length>1000)fail("authority");
   // Server order newest first; equal timestamp decisions with different statuses are intentionally held.
   const active=(purpose:string)=>{
     const records=(list.consents as unknown[]).map(ownerObject).filter(x=>x?.purpose===purpose);
     if(!records.length)return false;
     const head=records[0];if(!head||head.status!=="granted"||head.withdrawn_at!==null)return false;
     return !records.slice(1).some(r=>r?.granted_at===head.granted_at&&r?.status!==head.status);
   };
   if(!active("adult_audience_attested"))fail("audience");
   if(needConsent&&!active("founder_planner_egress"))fail("consent");
   await owner(signal);
 }
 async function checked<T>(signal:AbortSignal,options:{consent:boolean;writes:boolean;model?:boolean},fn:(csrf:string,locale:PlannerLocale)=>Promise<T>):Promise<T>{
   requireCurrent(signal);if(busy)fail("authority");busy=true;
   const csrf=getActiveCsrfToken(),locale=scope.locale();
   try{
    if(!csrf)fail("authority");await preflight(signal,options.consent,options.writes,options.model??options.consent);
    if(getActiveCsrfToken()!==csrf)mismatch();
    const result=await fn(csrf,locale);
    await owner(signal);if(getActiveCsrfToken()!==csrf)mismatch();return result;
   }finally{busy=false;}
 }
 async function grantConsent(signal:AbortSignal):Promise<void>{
   if(mock)fail("authority");
   await checked(signal,{consent:false,writes:false},async(csrf,locale)=>{
     const result=ownerObject(await json("/v1/consents",signal,{purpose:"founder_planner_egress",policy_version:"2025-11-13",action:"grant"},csrf,locale));
     if(!result||result.purpose!=="founder_planner_egress"||result.policy_version!=="2025-11-13"||result.status!=="granted"||result.withdrawn_at!==null)fail("uncertain");
     await preflight(signal,true,false,false);
   });
 }
 return {day,current,retire:()=>{retired=true},json,checked,grantConsent};
}

export function createOwnerTransport(scope:OwnerScope){return createTransport(scope,"live")}
export function createOwnerContractTestTransport(scope:OwnerScope){return createTransport(scope,"contract-test")}
