/** Compile-gated local transport for the private synthetic proof only. Never
 * sends a provider key, recording, real founder input or business operation. */
import {API_BASE_URL,getClientAudienceMode,isCookieSessionMode} from "../../api/client";
import {PRIVATE_SESSION_HEADER,PrivateSessionHold,type PrivateSessionHttpRequest,type PrivateSessionHttpTransport} from "./planner-private-session-port";
import {PRIVATE_SESSION_PLAN,exactPrivateRow} from "./planner-private-session-contract";
import {admitPrivateCashRequest,PRIVATE_CASH_HEADERS,PRIVATE_CASH_PATH} from "./planner-private-cash-contract";

const base="/v1/cofounder/planner",lease=/^synth-[a-f0-9]{16}$/u,token=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u;
export function privateSessionLocalOrigin(){
 if(typeof window==="undefined"||window.location.hostname!=="127.0.0.1"||window.location.protocol!=="http:"||window.location.pathname!=="/"||window.location.search||window.location.hash)return false;
 try{return new URL(API_BASE_URL||window.location.origin,window.location.origin).origin===window.location.origin}catch{return false}
}
const hold=()=>{throw new PrivateSessionHold()};
/** Validate JSON grammar and decoded object keys before native JSON.parse.
 * Duplicate keys (including escaped aliases), overflow, non-UTF8, malformed
 * escapes, unpaired surrogates or excessive nesting are never admitted. */
export function parsePrivateSessionJson(text:string,maxChars=512000):unknown {
 let i=0;const number=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/uy;const ws=()=>{while(i<text.length&&/[ \t\r\n]/u.test(text[i]))i++};
 const take=(s:string)=>{if(text[i]!==s)hold();i++};
 function string():string{
  const start=i;take('"');
  while(i<text.length){
   const c=text[i++];
   if(c==='"'){
    let v:unknown;try{v=JSON.parse(text.slice(start,i))}catch{hold()}
    if(typeof v!=="string"||/\p{Cs}/u.test(v))hold();return v as string;
   }
   if(c==="\\"){if(i>=text.length)hold();i++}
  }
  throw new PrivateSessionHold();
 }
 function value(depth:number){
  if(depth>40)hold();ws();
  if(text[i]==="{"){
   i++;ws();const keys=new Set<string>();if(text[i]==="}"){i++;return}
   for(;;){ws();const key=string();if(keys.has(key))hold();keys.add(key);ws();take(":");value(depth+1);ws();if(text[i]==="}"){i++;return}take(",")}
  }
  if(text[i]==="["){
   i++;ws();if(text[i]==="]"){i++;return}
   for(;;){value(depth+1);ws();if(text[i]==="]"){i++;return}take(",")}
  }
  if(text[i]==='"'){string();return}
  for(const literal of ["true","false","null"])if(text.startsWith(literal,i)){i+=literal.length;return}
  number.lastIndex=i;const n=number.exec(text);
  if(!n||!Number.isFinite(Number(n[0])))hold();i+=n![0].length;
 }
 if(typeof text!=="string"||!text||text.length>maxChars||!Number.isSafeInteger(maxChars)||maxChars<1||maxChars>1400000)hold();
 value(0);ws();if(i!==text.length)hold();
 try{return JSON.parse(text)}catch{throw new PrivateSessionHold()}
}
export function admitPrivateHttpRequest(r:PrivateSessionHttpRequest):boolean{
 if(r.credentials!=="same-origin"||r.cache!=="no-store"||r.redirect!=="error"||r.maxResponseBytes!==512000||r.timeoutMs!==30000||r.headers["Accept-Language"]!=="hi"||r.headers["X-Sahayak-Audience"]!=="adult")return false;
 const h=r.headers,id=h[PRIVATE_SESSION_HEADER],csrf=h["X-CSRF-Token"],body:unknown=r.body;
 if(id!==undefined&&!lease.test(id))return false;
 // The cash path is a separate exact no-write synthetic capability, never
 // a generic finance transport. Every header and reviewed body is fixed.
 if(r.path===PRIVATE_CASH_PATH){
  if(r.method!=="POST"||!id||!csrf||/[\r\n]/u.test(csrf)||h["Content-Type"]!=="application/json"||!exactPrivateRow(h,["Accept-Language","X-Sahayak-Audience",PRIVATE_SESSION_HEADER,"X-CSRF-Token","Content-Type",...PRIVATE_CASH_HEADERS]))return false;
  const [caseId,snapshot,revision,day,turnId,confirmed]=PRIVATE_CASH_HEADERS.map(k=>h[k]);
  if(typeof caseId!=="string"||typeof snapshot!=="string"||typeof turnId!=="string"||typeof revision!=="string"||typeof day!=="string"||!token.test(caseId)||!token.test(snapshot)||!token.test(turnId)||!/^\d+$/u.test(revision)||!Number.isSafeInteger(Number(revision))||Number(revision)<1||String(Number(revision))!==revision||!/^\d{4}-\d{2}-\d{2}$/u.test(day)||confirmed!=="true")return false;
  const date=new Date(day+"T00:00:00Z");return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===day&&admitPrivateCashRequest(body,v=>v);
 }
 const keys=["Accept-Language","X-Sahayak-Audience",...(id?[PRIVATE_SESSION_HEADER]:[]),...(r.method!=="GET"?["X-CSRF-Token"]:[]),...(body?["Content-Type"]:[])];
 if(!exactPrivateRow(h,keys)||r.method!=="GET"&&(!csrf||/[\r\n]/u.test(csrf))||body&&h["Content-Type"]!=="application/json")return false;
 if(r.method==="GET"){
  if(body!==undefined)return false;
  if(r.path==="/v1/auth/me"||r.path==="/v1/auth/session")return !id;
  if(r.path===base+"/synthetic-session-status")return true;
  const prefix=r.path.startsWith(base+"/cases/")?base+"/cases/":r.path.startsWith(base+"/synthetic-session-status?case_id=")?base+"/synthetic-session-status?case_id=":null;
  if(!prefix||!id)return false;
  try{const suffix=r.path.slice(prefix.length),decoded=decodeURIComponent(suffix);return token.test(decoded)&&encodeURIComponent(decoded)===suffix}catch{return false}
 }
 if(r.method==="DELETE")return r.path===base+"/synthetic-session"&&!!id&&body===undefined;
 if(r.method!=="POST"||!body)return false;
 if(r.path===base+"/synthetic-session")return !id&&exactPrivateRow(body,["scenario_id","ttl_seconds","max_attempts"])&&body.scenario_id===PRIVATE_SESSION_PLAN.scenario_id&&body.ttl_seconds===900&&body.max_attempts===3;
 if(r.path!==base+"/turn"||!id||!exactPrivateRow(body,["version","locale","case_ref","action"])||body.version!=="founder-planner-ui-v1"||body.locale!=="hi")return false;
 const a=body.action;
 if(exactPrivateRow(a,["kind","text"])&&a.kind==="start")return body.case_ref===null&&a.text===PRIVATE_SESSION_PLAN.opening;
 const ref=body.case_ref;
 if(!exactPrivateRow(ref,["case_id","snapshot_id","revision","as_of"])||typeof ref.case_id!=="string"||!token.test(ref.case_id)||typeof ref.snapshot_id!=="string"||!token.test(ref.snapshot_id)||typeof ref.revision!=="number"||!Number.isSafeInteger(ref.revision)||ref.revision<1||typeof ref.as_of!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(ref.as_of))return false;
 return exactPrivateRow(a,["kind","question_id","text"])&&a.kind==="answer"&&typeof a.question_id==="string"&&token.test(a.question_id)&&typeof a.text==="string"&&PRIVATE_SESSION_PLAN.followups.includes(a.text)||
  exactPrivateRow(a,["kind","hypothesis_id"])&&a.kind==="consider"&&typeof a.hypothesis_id==="string"&&token.test(a.hypothesis_id)||
  exactPrivateRow(a,["kind","task_id"])&&a.kind==="review_task"&&typeof a.task_id==="string"&&token.test(a.task_id);
}
export async function readPrivateSessionResponse(r:Response,maxBytes=512000,cashOnly=false):Promise<unknown>{
 const contentType=r.headers.get("content-type")??"",cacheControl=r.headers.get("cache-control")??"",cache=cacheControl.toLowerCase().split(",").map(s=>s.trim());
 if(contentType.split(";")[0].trim().toLowerCase()!=="application/json"||(cashOnly?cache.length!==1||cache[0]!=="no-store":!cache.includes("private")||!cache.includes("no-store")||cache.includes("public"))||!r.body)hold();
 const declared=r.headers.get("content-length");if(declared!==null&&(!/^\d+$/u.test(declared)||Number(declared)>maxBytes))hold();
 const reader=r.body!.getReader(),decode=new TextDecoder("utf-8",{fatal:true});let bytes=0,text="";
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;if(!ArrayBuffer.isView(value)||Object.prototype.toString.call(value)!=="[object Uint8Array]")hold();bytes+=value.length;if(bytes>maxBytes)hold();text+=decode.decode(value,{stream:true})}
  text+=decode.decode();return {status:r.status,cacheControl,contentType,body:parsePrivateSessionJson(text,maxBytes)};
 }catch{throw new PrivateSessionHold()}finally{try{await reader.cancel()}catch{/* already closed */}reader.releaseLock()}
}
export function createPrivateSessionHttpTransport():PrivateSessionHttpTransport|null {
 const available=()=>import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION==="true"&&privateSessionLocalOrigin()&&isCookieSessionMode()&&getClientAudienceMode()==="adult";
 if(!available())return null;
 return async r=>{
  if(!available()||!admitPrivateHttpRequest(r)||r.signal.aborted)throw new PrivateSessionHold();
  const controller=new AbortController(),cancel=()=>controller.abort(),timer=window.setTimeout(cancel,r.timeoutMs);
  r.signal.addEventListener("abort",cancel,{once:true});
  try{
   const response=await fetch(r.path,{method:r.method,headers:r.headers,signal:controller.signal,credentials:"same-origin",cache:"no-store",redirect:"error",...(r.body?{body:JSON.stringify(r.body)}:{})});
   if(!available()||r.signal.aborted||controller.signal.aborted)hold();
   const result=await readPrivateSessionResponse(response,r.maxResponseBytes,r.path===PRIVATE_CASH_PATH);
   if(!available()||r.signal.aborted||controller.signal.aborted)hold();return result;
  }catch{throw new PrivateSessionHold()}finally{window.clearTimeout(timer);r.signal.removeEventListener("abort",cancel)}
 };
}
