import type {components} from "../../api/schema";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
type Schema=components["schemas"];
export type EstimateRequest=Schema["WhatIfRequest"];
export type EstimateResult=Schema["WhatIfPreviewResponse"];
export type Constraints=Schema["LotEstimateConstraints"];
type Capacity=NonNullable<Constraints["capacity"]>;
type Margin=NonNullable<Constraints["margin"]>;
type Basis=Schema["ProfileBasisReference"];
export type CurrentLease=Readonly<{identity:object;isCurrent:()=>boolean}>;
export type CurrentEstimate=Readonly<{request:EstimateRequest;result:EstimateResult;lease:CurrentLease}>;
export type OriginalEstimateScope=Readonly<{
 leg:"original";basis:Basis;unitLabel:string;intendedUnits:number;workDay:string;
 originalSource:"quote_not_paid"|"estimate_only"|"unsure"|"already_paid";
 alternativeOriginalUnits:number|null;
 lease:CurrentLease;
}>;
export type ConstraintOffer=Readonly<{
 unitLabel:string;intendedUnits:number;workDay:string;
 capacity:Readonly<Capacity>|null;margin:Readonly<Margin>|null;
 capacityHold:null|"duration_not_exact";
 marginHold:null|"full_target_not_estimated"|"incomplete_or_inconsistent_costs";
}>;
export type ConstraintConfirmation=Readonly<{
 offer:ConstraintOffer;
 lease:CurrentLease; // exact founder confirmation revision, not a long-lived account ID
 sameItemUnitQuantityAndWorkDay:boolean;
 confirmTimeIncludingSetup:boolean; // all production, setup and handover required for this estimate's unit(s)
 confirmCompleteDistinctDirectCosts:boolean;
 confirmOtherOverheadNotDirect:boolean; // never pass fixed/non-direct overhead as if it were a direct cost
}>;
export type ReviewedEstimateConstraints=Readonly<{
 // Call this before consent or Send; a stale selection is not permission to silently downgrade a reviewed packet.
 isCurrent:(sourceLease:CurrentLease,originalLease:CurrentLease,confirmationLease:CurrentLease)=>boolean;
 read:(sourceLease:CurrentLease,originalLease:CurrentLease,confirmationLease:CurrentLease)=>Constraints;
}>;
export type EstimateTransfer=Readonly<{
 offer:ConstraintOffer;
 review:(confirmation:ConstraintConfirmation)=>ReviewedEstimateConstraints|null;
}>;
const unknown=():Constraints=>({capacity:null,margin:null});
function active(l:CurrentLease):boolean{
 try{return l!==null&&typeof l==="object"&&typeof l.identity==="object"&&l.identity!==null&&l.isCurrent()===true;}catch{return false;}
}
const sameLease=(a:CurrentLease,b:CurrentLease)=>a===b&&active(a);
const validCount=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=1&&v<=500;
const validVersion=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
function basisEqual(a:Basis|null|undefined,b:Basis):boolean{
 return !!a&&!!b&&typeof a.profile_id==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(a.profile_id)&&
  validVersion(a.version)&&a.profile_id===b.profile_id&&a.version===b.version;
}
function explicitZero(v:unknown):boolean{return v==="0"||v==="0.00"||v===0;}
// The recorded-unit editor emits nonnegative decimal strings with exactly two decimal digits.
// Beyond safe integer precision, nothing is recovered from JS numbers or rounded into existence.
function hundredths(v:unknown,maxLength=15):number|null{
 if(typeof v!=="string"||v.length>maxLength||!/^(?:0|[1-9]\d*)\.\d{2}$/.test(v))return null;
 const [a,b]=v.split("."),n=BigInt(a)*100n+BigInt(b);
 return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null;
}
const checkedAmount=(n:bigint):number|null=>n>=0n&&n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null;
const safeLiteral=(s:unknown):s is string=>typeof s==="string"&&s.trim()!==""&&Array.from(s).length<=40&&!/[\u0000-\u001f\u007f]/u.test(s);
const validArchetype=(s:unknown)=>s==="make_to_order"||s==="buy_resell"||s==="service_time";
const validCategory=(s:unknown)=>["food","tailoring","retail_vending","care_repair","tuition","crafts","custom"].includes(String(s));
// These checks deliberately mirror the exact recorded-unit estimate contract, not the demo/default what-if path.
function scopeMatches(source:CurrentEstimate,scope:OriginalEstimateScope):boolean{
 const q=source.request,r=source.result;
 if(!active(source.lease)||!active(scope.lease)||scope.leg!=="original"||
    !["quote_not_paid","estimate_only","unsure"].includes(scope.originalSource)||
    !recordedCivilDay(scope.workDay)||!basisEqual(q.expected_profile_basis,scope.basis)||
    !safeLiteral(scope.unitLabel)||q.unit_label!==scope.unitLabel||r.unit_label!==scope.unitLabel||
    !validCount(scope.intendedUnits)||q.daily_meals!==scope.intendedUnits||
    (scope.alternativeOriginalUnits!==null&&scope.alternativeOriginalUnits!==scope.intendedUnits)||
    !validArchetype(q.economic_archetype)||r.economic_archetype!==q.economic_archetype||
    !validCategory(q.business_category)||r.business_category!==q.business_category||
    r.saved!==false||"scenario_id" in r||typeof r.review_key!=="string"||!/^[0-9a-f]{64}$/.test(r.review_key)||
    q.scenario_type!=="what_if"||q.cancelled_orders!==0||q.ingredients_already_purchased!==false)return false;
 return [q.ingredient_cost_shock_percent,q.customer_advances_inr,q.credit_sales_unpaid_inr,q.supplier_credit_payable_inr,
         q.owner_draw_inr,q.proposed_monthly_emi_inr,q.recoverable_ingredient_value_inr].every(explicitZero);
}
function project(source:CurrentEstimate,scope:OriginalEstimateScope):ConstraintOffer|null{
 if(!scopeMatches(source,scope))return null;
 const q=source.request,r=source.result,units=BigInt(scope.intendedUnits);
 const perUnit=hundredths(q.hours_per_unit),available=hundredths(q.founder_hours_per_day);
 let capacity:Capacity|null=null;
 if(perUnit!==null&&perUnit>0&&perUnit<=2400&&available!==null&&available<=2400){
  const need=BigInt(perUnit)*units*60n,free=BigInt(available)*60n;
  if(need%100n===0n&&free%100n===0n&&need/100n<=720000n)
   capacity={required_minutes:Number(need/100n),available_minutes:Number(free/100n)};
 }
 // The target is founder-authored planned units, not demand, fulfilled units,
 // or a promise to deliver. A partial estimate cannot establish full-lot margin.
 const full=r.fulfilled_units===scope.intendedUnits&&r.fulfilled_meals===scope.intendedUnits;
 let margin:Margin|null=null;
 if(full){
  const perPrice=hundredths(q.selling_price_per_meal_inr),perCost=hundredths(q.ingredient_cost_per_meal_inr),
   wastePct=hundredths(q.wastage_percent),overhead=hundredths(q.fixed_daily_overhead_inr),
   gross=hundredths(r.revenue_inr),material=hundredths(r.ingredient_cost_inr),waste=hundredths(r.wastage_cost_inr),
   operating=hundredths(r.total_operating_cost_inr),cancelLoss=hundredths(r.committed_cancellation_loss_inr);
  if(r.cancellation_mode==="none"&&perPrice!==null&&perPrice>0&&perCost!==null&&wastePct!==null&&wastePct<=10000&&overhead!==null&&
     gross!==null&&material!==null&&waste!==null&&operating!==null&&cancelLoss===0){
   const expectedDirect=BigInt(perCost)*units;
   // Existing deterministic finances round the wastage monetary charge to nearest paise.
   // Compare exact server-produced values; never manufacture a replacement estimate.
   const expectedWaste=(expectedDirect*BigInt(wastePct)+5000n)/10000n;
   const exactGross=checkedAmount(BigInt(perPrice)*units),direct=checkedAmount(BigInt(material)+BigInt(waste));
   if(exactGross===gross&&checkedAmount(expectedDirect)===material&&checkedAmount(expectedWaste)===waste&&
      direct!==null&&checkedAmount(BigInt(direct)+BigInt(overhead))===operating)
     margin={projected_gross_paise:gross,stated_direct_cost_paise:direct};
  }
 }
 return Object.freeze({unitLabel:scope.unitLabel,intendedUnits:scope.intendedUnits,workDay:scope.workDay,
  capacity:capacity&&Object.freeze(capacity),margin:margin&&Object.freeze(margin),
  capacityHold:capacity?null:"duration_not_exact",marginHold:margin?null:full?"incomplete_or_inconsistent_costs":"full_target_not_estimated"});
}
function identical(a:ConstraintOffer,b:ConstraintOffer):boolean{
 return a.unitLabel===b.unitLabel&&a.intendedUnits===b.intendedUnits&&a.workDay===b.workDay&&a.capacityHold===b.capacityHold&&a.marginHold===b.marginHold&&
  a.capacity?.required_minutes===b.capacity?.required_minutes&&a.capacity?.available_minutes===b.capacity?.available_minutes&&
  a.margin?.projected_gross_paise===b.margin?.projected_gross_paise&&a.margin?.stated_direct_cost_paise===b.margin?.stated_direct_cost_paise;
}
// Build one visit-local offer, not a wire packet. The work day comes ONLY from the
// explicit original plan scope. Confirmation must bind that day to this existing
// reviewed estimate, not confuse a supplier payment date with founder work time.
// Surrounding UI owns the source and selection revisions and must retire old callbacks.
export function prepareOriginalEstimateTransfer(source:CurrentEstimate,scope:OriginalEstimateScope):EstimateTransfer|null{
 const offer=project(source,scope);if(!offer)return null;
 const sourceLease=source.lease,originalLease=scope.lease,sourceIdentity=sourceLease.identity,originalIdentity=originalLease.identity,request=source.request,response=source.result,reviewKey=response.review_key,
  basis=Object.freeze({...scope.basis}),originalSource=scope.originalSource,alternativeOriginalUnits=scope.alternativeOriginalUnits;
 const stillCurrent=()=>source.request===request&&source.result===response&&sameLease(source.lease,sourceLease)&&sameLease(scope.lease,originalLease)&&
  sourceLease.identity===sourceIdentity&&originalLease.identity===originalIdentity&&response.review_key===reviewKey&&basisEqual(scope.basis,basis)&&scope.originalSource===originalSource&&scope.alternativeOriginalUnits===alternativeOriginalUnits&&
  (()=>{const current=project(source,scope);return !!current&&identical(offer,current);})();
 return Object.freeze({offer,review:(c:ConstraintConfirmation):ReviewedEstimateConstraints|null=>{
  if(!c||c.offer!==offer||c.sameItemUnitQuantityAndWorkDay!==true||!active(c.lease)||!stillCurrent())return null;
  const confirmLease=c.lease,confirmIdentity=confirmLease.identity,time=c.confirmTimeIncludingSetup===true&&offer.capacity?offer.capacity:null,
   margin=c.confirmCompleteDistinctDirectCosts===true&&c.confirmOtherOverheadNotDirect===true&&offer.margin?offer.margin:null;
  const approvals={same:c.sameItemUnitQuantityAndWorkDay,time:c.confirmTimeIncludingSetup,direct:c.confirmCompleteDistinctDirectCosts,overhead:c.confirmOtherOverheadNotDirect};
  const isCurrent=(s:CurrentLease,o:CurrentLease,review:CurrentLease):boolean=>
   sameLease(s,sourceLease)&&sameLease(o,originalLease)&&sameLease(review,confirmLease)&&stillCurrent()&&
   c.offer===offer&&c.lease===confirmLease&&confirmLease.identity===confirmIdentity&&c.sameItemUnitQuantityAndWorkDay===approvals.same&&c.confirmTimeIncludingSetup===approvals.time&&
   c.confirmCompleteDistinctDirectCosts===approvals.direct&&c.confirmOtherOverheadNotDirect===approvals.overhead;
  // Read again at explicit packet review and Send. No smaller-lot projection or dates/labels/IDs are returned.
  return Object.freeze({isCurrent,read:(s:CurrentLease,o:CurrentLease,review:CurrentLease):Constraints=>{
   if(!isCurrent(s,o,review))return unknown();
   return {capacity:time&&{...time},margin:margin&&{...margin}};
  }});
 }});
}
