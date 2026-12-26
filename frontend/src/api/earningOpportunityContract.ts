import type {components} from "./schema";
export type Shape="service_task"|"outside"|"unknown";export type Loc="en"|"te"|"hi";
export type Tri="yes"|"no"|"unknown";export type Reach="requested_help"|"reachable_not_asked"|"no_one_reachable"|"unknown";
export const deliver=["can_deliver","delivery_time","delivery_assets","buyer_reach"] as const;
export const guide=["can_guide","guidance_time","guidance_assets","learner_reach"] as const;
export type Fact=typeof deliver[number]|typeof guide[number];
export type Route="deliver_task"|"guide_one_step";
export type OpportunityPacket=components["schemas"]["DiscoveryOfferRequest"];
type Option=components["schemas"]["DiscoveryOfferOption"];
type GeneratedResult=components["schemas"]["DiscoveryOfferResponse"];
// The generated empty-array alternative is unknown[]. Only expose the exact 0-or-2 option array after runtime validation.
export type OpportunityResult=Omit<GeneratedResult,"options"> & {options:[]|[Option,Option]};
type Assert<T extends true>=T; export type CheckedResultMatchesGenerated=Assert<OpportunityResult extends GeneratedResult?true:false>;
const facts=[...deliver,...guide] as const;
export const isReach=(k:Fact)=>k==="buyer_reach"||k==="learner_reach";
const triValues=["yes","no","unknown"],reaches=["requested_help","reachable_not_asked","no_one_reachable","unknown"];
export function prepareOpportunity(input:OpportunityPacket):OpportunityPacket{
  const fields=["version","purpose","confirmed","language","task_shape",...facts] as const;
  if(!input||Object.keys(input).length!==fields.length||!fields.every(k=>Object.hasOwn(input,k)))throw new Error("Invalid reviewed fields");
  const clean=Object.fromEntries(fields.map(k=>[k,input[k]])) as OpportunityPacket;
  if(clean.version!=="discovery_offer_v2"||clean.purpose!=="compare_service_offer_hypotheses"||clean.confirmed!==true||
    !["en","te","hi"].includes(clean.language)||!["service_task","outside","unknown"].includes(clean.task_shape)||
    !facts.every(k=>(isReach(k)?reaches:triValues).includes(clean[k]))||
    (clean.task_shape!=="service_task"&&facts.some(k=>clean[k]!=="unknown"))) throw new Error("Invalid reviewed fields");
  return Object.freeze(clean);
}
export function expectedOpportunity(p:OpportunityPacket):OpportunityResult {
  const base={version:p.version,language:p.language,evidence:"founder_report_only",action_authorized:false} as const;
  if(p.task_shape!=="service_task")return {...base,options:[],next:p.task_shape==="outside"?"outside_scope":"clarify_shape",question:p.task_shape==="unknown"?"task_shape":null};
  const one=(route:Route,fields:readonly Fact[]):Option=>{
    const blocked_by=fields.filter(k=>p[k]==="no"||p[k]==="no_one_reachable"),unknowns=fields.filter(k=>p[k]==="unknown");
    const reach=route==="deliver_task"?p.buyer_reach:p.learner_reach;
    const state=blocked_by.length?"blocked":unknowns.length?"unknown":reach==="requested_help"?"scope_offer":"ask_interest";
    const next_test=state==="scope_offer"?(route==="deliver_task"?"scope_one_deliverable":"scope_one_guided_step"):
      state==="ask_interest"?(route==="deliver_task"?"ask_if_task_help_wanted":"ask_if_guidance_wanted"):null;
    return {route,state,blocked_by,unknowns,next_test};
  };
  const options:[Option,Option]=[one("deliver_task",deliver),one("guide_one_step",guide)];
  const available=options.filter(o=>o.next_test!==null);
  const u=options.filter(o=>o.state==="unknown").sort((a,b)=>a.unknowns.length-b.unknowns.length);
  return {...base,options,next:available.length===2?"compare_offers":available[0]?.route==="deliver_task"?"test_delivery":available.length?"test_guidance":u.length?"clarify_constraints":"neither_now",question:u[0]?.unknowns[0]??null};
}
