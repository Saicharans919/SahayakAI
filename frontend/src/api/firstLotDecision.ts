import {API_BASE_URL} from "./client";
import {acceptReply,cleanPacket,type Packet,type Reply,type Lang} from "../features/f03_money/lotDecisionWire";
export class LotReviewChanged extends Error{}
const unavailable=()=>new Error("Optional batch comparison unavailable");
function json(s:string):unknown{
 const value:unknown=JSON.parse(s),stack:(Set<string>|null)[]=[];let last:string|undefined;
 for(const m of s.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\]:,]/g)){
  const t=m[0];if(t==="{")stack.push(new Set());else if(t==="[")stack.push(null);else if(t==="]"||t==="}")stack.pop();
  else if(t===":"&&last!==undefined){const keys=stack[stack.length-1];if(!keys||keys.has(last))throw unavailable();keys.add(last);}
  last=t.startsWith('"')?JSON.parse(t) as string:undefined;
 }
 return value;
}
export async function sendFirstLotDecision(input:Packet,token:string,external:AbortSignal,language:Lang):Promise<Reply>{
 if(!token||external.aborted||!["en","te","hi"].includes(language))throw unavailable();
 const packet=cleanPacket(input),ctrl=new AbortController(),stop=()=>ctrl.abort();
 external.addEventListener("abort",stop,{once:true});const timer=setTimeout(stop,10000);
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,done=false;
 const cancel=()=>{void reader?.cancel().catch(()=>{});};ctrl.signal.addEventListener("abort",cancel);
 try{
  const res=await fetch(API_BASE_URL+"/v1/finance/decision-context/preview",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",Authorization:"Bearer "+token,"Accept-Language":language},
   credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",body:JSON.stringify(packet),signal:ctrl.signal});
  if(ctrl.signal.aborted)throw unavailable();
  if(res.status===401)throw new LotReviewChanged("Account access needs review");
  if((res.status!==200&&res.status!==409)||!res.body||res.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")throw unavailable();
  reader=res.body.getReader();let bytes=0,body="";const decode=new TextDecoder("utf-8",{fatal:true});
  for(;;){const part=await reader.read();if(ctrl.signal.aborted)throw unavailable();if(part.done){done=true;body+=decode.decode();break;}bytes+=part.value.byteLength;if(bytes>16384)throw unavailable();body+=decode.decode(part.value,{stream:true});}
  const v=json(body);
  if(res.status===409){if(v&&typeof v==="object"&&"error" in v&&v.error&&typeof v.error==="object"&&"code" in v.error&&v.error.code==="DECISION_CONTEXT_REVIEW_REQUIRED")throw new LotReviewChanged("Review the changed plan or spending limit");throw unavailable();}
  return acceptReply(v,packet);
 }catch(e){if(e instanceof LotReviewChanged)throw e;throw unavailable();}
 finally{clearTimeout(timer);external.removeEventListener("abort",stop);ctrl.signal.removeEventListener("abort",cancel);if(!done)cancel();reader?.releaseLock();}
}
