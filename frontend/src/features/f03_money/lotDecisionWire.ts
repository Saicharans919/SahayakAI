import type {components} from "../../api/schema";
type ApiRequest=components["schemas"]["LotDecisionRequestV2"];type ApiReply=components["schemas"]["LotDecisionPreviewV2"];
import type {LotBase, LotFacts} from "./lotDecisionFacts";
export type Lang="en"|"te"|"hi";
export const goals=["compare","reduce_upfront","keep_original_if_possible","avoid_spend"] as const;
export type Goal=typeof goals[number];
export type Basis={profile_id:string;version:number};
type Conditions=components["schemas"]["LotEstimateConstraints"];
const bare=():Conditions=>({capacity:null,margin:null});
export function makeLotPacket(f:LotFacts,mode:LotBase["mode"],basis:Basis,goal:Goal,conditions:Conditions=bare()) {
 const o=f.original,a=f.alternative,c=f.setAside;
 return {version:"lot_decision_v2" as const,purpose:"compare_reviewed_batch" as const,confirmed:true as const,expected_profile_basis:{profile_id:basis.profile_id,version:basis.version},goal,
  original:{mode,source:o.source,paise:o.paise,due:o.due},alternative:a?{units:a.units,original_units:a.originalUnits,paise:a.paise,due:a.due,same_scope:true as const,fresh_quote:true as const}:null,
  set_aside:c?{paise:c.paise,on:c.on,for_original:c.forOriginal,for_smaller:c.forSmaller,affirmed:true as const,mutually_exclusive:true as const}:null,cash_basis:f.cashBasis,
  constraints:{original:{capacity:conditions.capacity?{required_minutes:conditions.capacity.required_minutes,available_minutes:conditions.capacity.available_minutes}:null,margin:conditions.margin?{projected_gross_paise:conditions.margin.projected_gross_paise,stated_direct_cost_paise:conditions.margin.stated_direct_cost_paise}:null},alternative:null}} satisfies ApiRequest;
}
export type Packet=ReturnType<typeof makeLotPacket>;
export const options={
 review_paid_record:["paid_report_not_receipt","paid_record_review"],
 seek_current_terms:["estimate_not_due_quote","original_quote_due"],
 check_smaller_quote:["lower_cost_not_affordability","smaller_quote"],
 verify_original_cash:["ceiling_not_cash","original_due_date","original_set_aside"],
 verify_smaller_cash:["ceiling_not_cash","smaller_due_date","smaller_set_aside"],
 review_original_quote:["reported_cash_not_approval","original_capacity","original_margin","market_evidence"],
 review_smaller_quote:["lower_cost_not_affordability","smaller_due_date","smaller_set_aside","smaller_capacity","smaller_margin","market_evidence"],
 seek_terms_or_pause:["excess_or_gap_not_loan_request","smaller_quote","next_reduced_terms"],
 check_capacity_or_margin:["cash_not_viability","rework_constraints"],pause_no_spend:["no_verified_demand","market_evidence"]
} as const;
export type Next=keyof typeof options;export type Caution=typeof options[Next][0];export type Question=Exclude<typeof options[Next][number],Caution>;
export type Choice={next_check:Next;counterargument:Caution;question:Question};
export type Projection=components["schemas"]["LotOriginalProjection"]|components["schemas"]["LotSmallerProjection"];
export type Reply=ApiReply;
const err=()=>{throw Error("This comparison could not be verified")};
const obj=(v:unknown,ks:string):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===ks.split(" ").length&&ks.split(" ").every(k=>Object.hasOwn(v,k));
const uuid=(v:unknown)=>typeof v==="string"&&/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(v);
const natural=(v:unknown,min=0,max=99999999):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const day=(s:unknown):boolean=>{if(typeof s!=="string"||!/^(?:[1-9]\d{3})-\d\d-\d\d$/.test(s))return false;const d=new Date(s+"T00:00:00.000Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;};
const allowedDay=(s:unknown)=>s===null||day(s);
// Re-project checked primitives into new data objects. No caller-owned JSON hooks, text, contacts or arbitrary fields travel.
export function cleanPacket(p:Packet):Packet {
 if(!obj(p,"version purpose confirmed expected_profile_basis goal original alternative set_aside cash_basis constraints")||p.version!=="lot_decision_v2"||p.purpose!=="compare_reviewed_batch"||p.confirmed!==true||
  !goals.includes(p.goal)||!obj(p.expected_profile_basis,"profile_id version")||!uuid(p.expected_profile_basis.profile_id)||!natural(p.expected_profile_basis.version,1,Number.MAX_SAFE_INTEGER))return err();
 const o=p.original,a=p.alternative,c=p.set_aside;
 if(!obj(o,"mode source paise due")||!["actual","hypothetical"].includes(o.mode)||!["quote_not_paid","already_paid","estimate_only","unsure"].includes(o.source)||!natural(o.paise)||!allowedDay(o.due)||
  (o.mode==="hypothetical"&&o.source!=="estimate_only")||(o.source!=="quote_not_paid"&&o.due!==null))return err();
 if(a!==null&&(!obj(a,"units original_units paise due same_scope fresh_quote")||!natural(a.units,1,500)||!natural(a.original_units,a.units+1,500)||a.same_scope!==true||a.fresh_quote!==true||
  !natural(a.paise)||a.paise>=o.paise||!allowedDay(a.due)||o.source==="already_paid"))return err();
 if(!["not_confirmed","different_or_unknown_day","matched"].includes(p.cash_basis)||((p.cash_basis==="matched")!==(c!==null)))return err();
 if(c!==null&&(!obj(c,"paise on for_original for_smaller affirmed mutually_exclusive")||!natural(c.paise)||!day(c.on)||typeof c.for_original!=="boolean"||typeof c.for_smaller!=="boolean"||
  c.affirmed!==true||c.mutually_exclusive!==true||(!c.for_original&&!c.for_smaller)||(c.for_original&&(o.source!=="quote_not_paid"||c.on!==o.due))||(c.for_smaller&&(a===null||c.on!==a.due))))return err();
 const k=p.constraints;
 if(!obj(k,"original alternative")||!obj(k.original,"capacity margin")||k.alternative!==null)return err();
 const time=k.original.capacity,margin=k.original.margin;
 if(time!==null&&(!obj(time,"required_minutes available_minutes")||!natural(time.required_minutes,1,720000)||!natural(time.available_minutes,0,720000)))return err();
 if(margin!==null&&(!obj(margin,"projected_gross_paise stated_direct_cost_paise")||!natural(margin.projected_gross_paise,0,Number.MAX_SAFE_INTEGER)||!natural(margin.stated_direct_cost_paise,0,Number.MAX_SAFE_INTEGER)))return err();
 if(o.source==="already_paid"&&(time!==null||margin!==null))return err();
 return makeLotPacket({kind:"reviewed",original:{source:o.source,paise:o.paise,due:o.due},alternative:a&&{units:a.units,originalUnits:a.original_units,paise:a.paise,due:a.due},
  setAside:c&&{paise:c.paise,on:c.on,forOriginal:c.for_original,forSmaller:c.for_smaller},cashBasis:p.cash_basis},o.mode,p.expected_profile_basis,p.goal,k.original);
}
export function acceptReply(v:unknown,p:Packet):Reply {
 if(!obj(v,"version profile_basis ceiling_basis goal original alternative comparison_basis venture_headroom verified_market_evidence evidence action_authorized recommendation alternatives unknowns reasoning")||
  v.version!==p.version||v.goal!==p.goal||!obj(v.profile_basis,"profile_id version")||v.profile_basis.profile_id!==p.expected_profile_basis.profile_id||v.profile_basis.version!==p.expected_profile_basis.version||
  !obj(v.ceiling_basis,"review_ref version")||typeof v.ceiling_basis.review_ref!=="string"||!/^ceiling_[a-f0-9]{32}$/.test(v.ceiling_basis.review_ref)||!natural(v.ceiling_basis.version,1,Number.MAX_SAFE_INTEGER)||
  v.comparison_basis!=="owner_business_spending_ceiling_before_expenses_or_allocation"||v.venture_headroom!=="unknown_no_venture_attribution"||v.verified_market_evidence!=="none_admitted"||
  v.evidence!=="founder_report_only"||v.action_authorized!==false||!["safe_deterministic","injected_candidate"].includes(String(v.reasoning)))return err();
 const projected=(r:unknown,alt:boolean):boolean=>{
  const original=p.original,a=p.alternative,src=alt?a:original;if(!src||!obj(r,"source paise due ceiling_relation excess_above_ceiling_paise cash_relation cash_gap_paise time_relation margin_relation"+(alt?" units original_units":"")))return false;
  if(r.source!==(alt?"new_smaller_quote":original.source)||src.paise!==r.paise||src.due!==r.due||alt&&(r.units!==a?.units||r.original_units!==a?.original_units))return false;
  const conditions=alt?null:p.constraints.original,time=conditions?.capacity,margin=conditions?.margin;
  const expectedTime=time?(time.required_minutes>time.available_minutes?"short_reported_estimate":"fits_reported_estimate"):"unknown",
   expectedMargin=margin?(margin.projected_gross_paise<margin.stated_direct_cost_paise?"negative_reported_estimate":"nonnegative_reported_estimate"):"unknown";
  if(r.time_relation!==expectedTime||r.margin_relation!==expectedMargin)return false;
  const paid=!alt&&original.source==="already_paid",isQuote=alt||original.source==="quote_not_paid",funds=p.set_aside,matched=!!funds&&(alt?funds.for_smaller:funds.for_original);
  if(paid?r.ceiling_relation!=="not_applicable_paid":!["above_owner_ceiling","not_above_owner_ceiling_only"].includes(String(r.ceiling_relation)))return false;
  if(r.ceiling_relation==="above_owner_ceiling"?!natural(r.excess_above_ceiling_paise,1,src.paise):r.excess_above_ceiling_paise!==null)return false;
  const gap=matched?Math.max(0,src.paise-funds!.paise):null,relation=paid?"not_due_reported_paid":!isQuote?"not_a_due_quote":gap===null?"unknown":gap>0?"short_by_reported_set_aside":"covered_by_reported_set_aside_only";
  return r.cash_relation===relation&&r.cash_gap_paise===gap;
 };
 if(!projected(v.original,false)||(p.alternative?!projected(v.alternative,true):v.alternative!==null))return err();
 const r=v as unknown as Reply,a=r.alternative,o=r.original;
 if(a){const cap=o.ceiling_relation==="above_owner_ceiling"?o.paise-o.excess_above_ceiling_paise!:null,expected=cap===null?0:Math.max(0,a.paise-cap);
  if(a.ceiling_relation!==(expected>0?"above_owner_ceiling":"not_above_owner_ceiling_only")||a.excess_above_ceiling_paise!==(expected||null))return err();}
 const questions=new Set<string>(Object.values(options).flatMap(v=>v.slice(1)));
 if(!Array.isArray(r.unknowns)||r.unknowns.length>questions.size||new Set(r.unknowns).size!==r.unknowns.length||!r.unknowns.includes("market_evidence")||
  !r.unknowns.every(k=>questions.has(k))||!Array.isArray(r.alternatives)||r.alternatives.length>6)return err();
 // Admitted unknowns must belong to this option and still be unresolved. No ranking logic here.
 const costHold=(x:Projection)=>x.cash_relation==="short_by_reported_set_aside"||x.ceiling_relation==="above_owner_ceiling";
 const constraintHold=(x:Projection)=>x.time_relation==="short_reported_estimate"||x.margin_relation==="negative_reported_estimate";
 const needed=new Set<Question>(["market_evidence"]),paid=o.source==="already_paid";
 if(paid)needed.add("paid_record_review");
 else{
  if(o.source!=="quote_not_paid")needed.add("original_quote_due");else if(!o.due)needed.add("original_due_date");else if(o.cash_relation==="unknown")needed.add("original_set_aside");
  if(o.time_relation==="unknown")needed.add("original_capacity");if(o.margin_relation==="unknown")needed.add("original_margin");
  if(!a)needed.add("smaller_quote");else{
   if(!a.due)needed.add("smaller_due_date");else if(a.cash_relation==="unknown")needed.add("smaller_set_aside");
   needed.add("smaller_capacity");needed.add("smaller_margin");
   if(costHold(o)||costHold(a))needed.add("next_reduced_terms");
  }
  if(constraintHold(o))needed.add("rework_constraints");
 }
 if(needed.size!==r.unknowns.length||!r.unknowns.every(x=>needed.has(x)))return err();
 const permissible=(n:Next)=>{
  if(n==="pause_no_spend")return true;if(paid)return n==="review_paid_record";
  switch(n){
   case "review_paid_record":return false;
   case "check_capacity_or_margin":return constraintHold(o);
   case "seek_current_terms":return o.source!=="quote_not_paid";
   case "check_smaller_quote":return !a;
   case "verify_original_cash":return o.source==="quote_not_paid"&&!costHold(o)&&!constraintHold(o)&&o.cash_relation==="unknown";
   case "verify_smaller_cash":return !!a&&!costHold(a)&&a.cash_relation==="unknown";
   case "review_original_quote":return o.source==="quote_not_paid"&&!costHold(o)&&!constraintHold(o)&&o.cash_relation==="covered_by_reported_set_aside_only";
   case "review_smaller_quote":return !!a&&!costHold(a);
   case "seek_terms_or_pause":return costHold(o)||!!a&&costHold(a);
  }
 };
 const all=[r.recommendation,...r.alternatives],seen=new Set<string>();
 for(const c of all){
  if(!obj(c,"next_check counterargument question")||!Object.hasOwn(options,c.next_check)||seen.has(c.next_check))return err();
  seen.add(c.next_check);const [why,...qs]=options[c.next_check];
  if(!permissible(c.next_check)||why!==c.counterargument||!(qs as readonly string[]).includes(c.question)||!r.unknowns.includes(c.question)||
   (["review_smaller_quote","verify_smaller_cash"].includes(c.next_check)&&!a)||
   (c.next_check==="review_paid_record"&&o.source!=="already_paid")||
   (c.next_check==="verify_original_cash"&&o.source!=="quote_not_paid"))return err();
 }
 if(p.goal==="avoid_spend"&&r.recommendation.next_check!=="pause_no_spend")return err();
 return r;
}
