import {prepareGoods,expectedGoods,type GoodsPacket,type GoodsResult} from "./goodsOpportunityContract";
import {prepareOpportunity,expectedOpportunity,type OpportunityPacket,type OpportunityResult} from "./earningOpportunityContract";
import {API_BASE_URL} from "./client";

import type {components} from "./schema";
export type DiscoveryPacket=components["schemas"]["DiscoveryCompareRequest"];
export type Comparison=components["schemas"]["DiscoveryCompareResponse"];
type Option=components["schemas"]["DiscoveryCompareOption"];
export type Topic=Option["requirements"][number];
export type Route=Option["route"];
const unavailable=()=>new Error("Reviewed discovery comparison unavailable");
const topics=["time","tools","person"] as const;
function validPacket(v:DiscoveryPacket){
  return v && Object.keys(v).length===7 && ["version","purpose","confirmed","language",...topics].every(k=>Object.hasOwn(v,k))
    && v.version==="discovery_compare_v1" && v.purpose==="compare_no_spend_trials" && v.confirmed===true
    && ["en","te","hi"].includes(v.language) && topics.every(k=>["yes","no","unknown"].includes(v[k]));
}
function matches(value:unknown,expected:unknown):boolean{
  if(expected===null||typeof expected!=="object")return value===expected;
  if(!value||typeof value!=="object"||Array.isArray(value)!==Array.isArray(expected))return false;
  const a=value as Record<string,unknown>,b=expected as Record<string,unknown>,ks=Object.keys(b);
  return Object.keys(a).length===ks.length&&ks.every(k=>Object.hasOwn(a,k)&&matches(a[k],b[k]));
}
function checked(raw:unknown,v:DiscoveryPacket):Comparison{
  function option(route:Route,requirements:Option["requirements"]):Option{
    const blocked_by=requirements.filter(k=>v[k]==="no"),unknowns=requirements.filter(k=>v[k]==="unknown");
    return {route,requirements,blocked_by,unknowns,status:blocked_by.length?"blocked":unknowns.length?"unknown":"ready"};
  }
  const options:Comparison["options"]=[option("sample",["time","tools"]),option("conversation",["time","person"])];
  const [sample,talk]=options.map(o=>o.status==="ready");
  const q=topics.find(k=>options.some(o=>o.status==="unknown"&&o.unknowns.includes(k)));
  const expected:Comparison={version:v.version,language:v.language,evidence:"founder_report_only",action_authorized:false,options,
    next:sample&&talk?"compare_both":sample?"plan_sample":talk?"plan_conversation":q?"clarify":"wait_no_spend",question:q?`ask_${q}`:null};
  if(!matches(raw,expected))throw unavailable();
  return raw as Comparison; // never substitute the locally expected object for a missing response
}
// Responses are bounded before parsing. Reject repeated member names (including escaped aliases)
// rather than allowing an overwritten route or authority field to be interpreted as a valid response.
function uniqueJSON(text:string):unknown {
  const value:unknown=JSON.parse(text);
  const scopes:(Set<string>|null)[]=[];let candidate:string|undefined;
  for(const m of text.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\]:,]/g)){
    const t=m[0];
    if(t==="{")scopes.push(new Set());else if(t==="[")scopes.push(null);
    else if(t==="}"||t==="]")scopes.pop();
    else if(t===":" && candidate!==undefined){const keys=scopes[scopes.length-1];
      if(!keys||keys.has(candidate))throw unavailable();keys.add(candidate);}
    candidate=t.startsWith('"')?JSON.parse(t) as string:undefined;
  }
  return value;
}
export async function sendDiscoveryComparison(input:DiscoveryPacket,token:string,external:AbortSignal):Promise<Comparison>{
  if(!validPacket(input)||!token||external.aborted)throw unavailable();
  // Serialize only owned primitive fields. Never serialize an injected object, custom toJSON or raw draft.
  const v:DiscoveryPacket=Object.freeze({version:"discovery_compare_v1",purpose:"compare_no_spend_trials",confirmed:true,
    language:input.language,time:input.time,tools:input.tools,person:input.person});
  if(!validPacket(v))throw unavailable();
  return checked(await postClosedPacket(v,token,external),v);
}
export async function sendReviewedOpportunity(input:OpportunityPacket,token:string,external:AbortSignal):Promise<OpportunityResult>{
  if(!token||external.aborted)throw unavailable();
  const v=prepareOpportunity(input);
  const raw=await postClosedPacket(v,token,external);
  if(!matches(raw,expectedOpportunity(v)))throw unavailable();
  return raw as OpportunityResult;
}
export async function sendReviewedGoods(input:GoodsPacket,token:string,external:AbortSignal):Promise<GoodsResult>{
  if(!token||external.aborted)throw unavailable();const v=prepareGoods(input);const raw=await postClosedPacket(v,token,external);
  if(!matches(raw,expectedGoods(v)))throw unavailable();return raw as GoodsResult;
}
async function postClosedPacket(v:DiscoveryPacket|OpportunityPacket|GoodsPacket,token:string,external:AbortSignal):Promise<unknown>{
  const c=new AbortController(),abort=()=>c.abort();external.addEventListener("abort",abort,{once:true});
  const timeout=setTimeout(abort,10_000);
  let r:ReadableStreamDefaultReader<Uint8Array>|undefined;let done=false;
  const cancel=()=>{void r?.cancel().catch(()=>{});};c.signal.addEventListener("abort",cancel);
  try{
    const resp=await fetch(API_BASE_URL+"/v1/cofounder/reviewed-discovery/compare",{method:"POST",headers:{
      "Content-Type":"application/json",Accept:"application/json",Authorization:"Bearer "+token,"Accept-Language":v.language},
      body:JSON.stringify(v),signal:c.signal,credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:"no-store"});
    if(c.signal.aborted||resp.status!==200||resp.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()!=="application/json"||!resp.body)throw unavailable();
    r=resp.body.getReader();const decoder=new TextDecoder("utf-8",{fatal:true});let body="",bytes=0;
    for(;;){const part=await r.read();if(c.signal.aborted)throw unavailable();if(part.done){done=true;body+=decoder.decode();break;}
      bytes+=part.value.byteLength;if(bytes>4096)throw unavailable();body+=decoder.decode(part.value,{stream:true});}
    return uniqueJSON(body);
  }catch{throw unavailable();}finally{
    clearTimeout(timeout);external.removeEventListener("abort",abort);c.signal.removeEventListener("abort",cancel);if(!done)cancel();r?.releaseLock();
  }
}
