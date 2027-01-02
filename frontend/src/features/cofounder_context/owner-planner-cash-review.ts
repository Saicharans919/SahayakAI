// Ordinary authenticated owner only: exact founder-reviewed cash facts. Never a
// payment, available-to-spend promise, ledger entry, or automatic model proposal.
import {exactNumber,numberLimits} from "../../i18n/localNumbers";
import {admitsReviewedEdit,samePlannerRef,type PlannerEdit,type PlannerProposal,type PlannerCaseView,type PlannerFactField} from "./planner-local-api";
import type {PlannerCaseRef,PlannerLocale} from "./planner-ui-contract";
import type {OwnerLiveCaseProjection} from "./planner-owner-live-api";
import {ownerObject} from "./planner-owner-live-transport";

type Pool="includes_household"|"business_only"|"unknown";
export type OwnerCashInput=Readonly<{pool:Pool;totalRupees:string;reserveRupees:string}>;
export type OwnerCashBasis=Readonly<{pool:Pool;totalPaise:number|null;householdReservePaise:number|null;upperBoundPaise:number|null;commitmentsUnresolved:boolean;shortfall:boolean}>;
const cashFields=new Set<PlannerFactField>(["available_capital","cash_pool","household_reserve"]);
type CashPatch=NonNullable<PlannerEdit["updates"]>[number];
const exact=(value:unknown,keys:readonly string[])=>{const v=ownerObject(value);return !!v&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const paise=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=numberLimits.maxPaise;
const amountText=(n:number)=>"Rs "+(BigInt(n)/100n).toString()+"."+(BigInt(n)%100n).toString().padStart(2,"0");
const unknown=(field:PlannerFactField):CashPatch=>({field,action:"mark_unknown",value:null,paise_value:null});
const amount=(field:PlannerFactField,n:number):CashPatch=>({field,action:"set",value:amountText(n),paise_value:n});
const poolPatch=(pool:Exclude<Pool,"unknown">):CashPatch=>({field:"cash_pool",action:"set",value:pool,paise_value:null});
const pendingCashIds=(proposals:readonly PlannerProposal[])=>proposals.filter(p=>p.status==="unconfirmed_model_suggestion"&&cashFields.has(p.field)).map(p=>p.id);
export function touchesOwnerCash(body:PlannerEdit):boolean{return (body.updates??[]).some(p=>cashFields.has(p.field))}

// The display locale determines raw numeric grammar; the wire locale belongs
// to the exact current case turn. No normalization before same-script admission.
export function buildOwnerCashEdit(ref:PlannerCaseRef,wireLocale:PlannerLocale,input:OwnerCashInput,numberLocale:PlannerLocale=wireLocale,priorProposals:readonly PlannerProposal[]=[]):PlannerEdit|null{
 if(!exact(input,["pool","totalRupees","reserveRupees"])||typeof input.totalRupees!=="string"||typeof input.reserveRupees!=="string")return null;
 let updates:CashPatch[];
 if(input.pool==="unknown"){
   if(input.totalRupees!==""||input.reserveRupees!=="")return null;
   updates=[unknown("available_capital"),unknown("cash_pool"),unknown("household_reserve")];
 }else if(input.pool==="business_only"||input.pool==="includes_household"){
   const total=exactNumber({text:input.totalRupees,locale:numberLocale},"rupees");
   if(total.status!=="ok")return null;
   const reserve=exactNumber({text:input.reserveRupees,locale:numberLocale},"rupees");
   if(input.pool==="includes_household"){
     if(reserve.status!=="ok"||reserve.value>total.value)return null;
     updates=[amount("available_capital",total.value),poolPatch(input.pool),amount("household_reserve",reserve.value)];
   }else{
     if(input.reserveRupees!=="")return null;
     updates=[amount("available_capital",total.value),poolPatch(input.pool),unknown("household_reserve")];
   }
 }else return null;
 return {expected_revision:ref.revision,expected_snapshot_id:ref.snapshot_id,expected_as_of:ref.as_of,locale:wireLocale,updates,reject_draft_ids:pendingCashIds(priorProposals),withdraw_chosen_plan:false,clear_dated_cash:false};
}
const cashBodyKeys=["expected_revision","expected_snapshot_id","expected_as_of","locale","updates","reject_draft_ids","withdraw_chosen_plan","clear_dated_cash"];
const patchKeys=["field","action","value","paise_value"];
const unknownPatch=(p:CashPatch)=>p.action==="mark_unknown"&&p.value===null&&p.paise_value===null;
const amountPatch=(p:CashPatch)=>p.action==="set"&&paise(p.paise_value)&&p.value===amountText(p.paise_value);
export function ownerCashBodyAllowed(body:PlannerEdit,before:PlannerCaseView):boolean{
 if(!exact(body,cashBodyKeys)||body.expected_revision!==before.ref.revision||body.expected_snapshot_id!==before.ref.snapshot_id||body.expected_as_of!==before.ref.as_of||body.locale!==before.turn.locale||body.withdraw_chosen_plan!==false||body.clear_dated_cash!==false||!same(body.reject_draft_ids,pendingCashIds(before.proposals))||!Array.isArray(body.updates)||body.updates.length!==3)return false;
 const [total,pool,reserve]=body.updates;
 if(!total||!pool||!reserve||![total,pool,reserve].every(p=>exact(p,patchKeys))||total.field!=="available_capital"||pool.field!=="cash_pool"||reserve.field!=="household_reserve")return false;
 if(unknownPatch(pool))return unknownPatch(total)&&unknownPatch(reserve);
 if(!amountPatch(total)||pool.action!=="set"||pool.paise_value!==null)return false;
 if(pool.value==="business_only")return unknownPatch(reserve);
 return pool.value==="includes_household"&&amountPatch(reserve)&&paise(total.paise_value)&&paise(reserve.paise_value)&&reserve.paise_value<=total.paise_value;
}
function currentFact(view:PlannerCaseView,field:PlannerFactField){return view.facts.find(f=>f.field===field&&f.provenance==="founder_confirmed_edit")}
function currentAmount(view:PlannerCaseView,field:PlannerFactField){const f=currentFact(view,field);return f&&!f.unknown&&paise(f.paise)?f.paise:null}
function expectedBasis(view:PlannerCaseView):OwnerCashBasis|null{
 const total=currentFact(view,"available_capital"),pool=currentFact(view,"cash_pool"),reserve=currentFact(view,"household_reserve");
 if(!total&&!pool&&!reserve)return null;
 const totalPaise=currentAmount(view,"available_capital"),householdReservePaise=currentAmount(view,"household_reserve");
 const source:Pool=pool&&!pool.unknown&&pool.paise===null&&(pool.value==="includes_household"||pool.value==="business_only")?pool.value:"unknown";
 let upperBoundPaise:number|null=null,shortfall=false;
 if(totalPaise===0)upperBoundPaise=0;
 else if(totalPaise!==null&&source==="business_only")upperBoundPaise=totalPaise;
 else if(totalPaise!==null&&source==="includes_household"&&householdReservePaise!==null){
   upperBoundPaise=Math.max(0,totalPaise-householdReservePaise);shortfall=householdReservePaise>totalPaise;
 }
 return {pool:source,totalPaise,householdReservePaise,upperBoundPaise,commitmentsUnresolved:totalPaise!==0,shortfall};
}
// Only the canonical server blueprint_cash calculation is allowed to supply
// the displayed bound. Independently check exact arithmetic and provisional
// missing-facts metadata, never derive a spend-authority flag in the UI.
export function admitOwnerCashBasis(raw:unknown,view:PlannerCaseView):OwnerCashBasis|null{
 const basis=expectedBasis(view),d=ownerObject(raw);if(!basis||!d||!Array.isArray(d.checked_calculations))return null;
 const rows=d.checked_calculations.map(ownerObject).filter(r=>r?.engine_source==="blueprint_cash");
 if(basis.totalPaise===null)return rows.length===0?Object.freeze(basis):null;
 if(rows.length!==1||!rows[0])return null;
 const row=rows[0],expectedMissing=basis.totalPaise===0?[]:[
   ...(basis.pool==="unknown"?["pool"]:[]),
   ...(basis.pool==="includes_household"&&basis.householdReservePaise===null?["reserve_paise"]:[]),
   "remaining_commitments",
 ];
 if(row.available_business_cash_paise!==basis.upperBoundPaise||row.zero_capital_mode!==(basis.upperBoundPaise===0)||row.has_cash_shortfall!==basis.shortfall||!Array.isArray(row.missing_facts)||!same([...row.missing_facts].sort(),[...expectedMissing].sort()))return null;
 const shortfallPaise=basis.shortfall?basis.householdReservePaise!-basis.totalPaise:0;
 if(shortfallPaise>0?row.first_shortfall_paise!==shortfallPaise:row.first_shortfall_paise!==null&&row.first_shortfall_paise!==0)return null;
 return Object.freeze({...basis,upperBoundPaise:row.available_business_cash_paise as number|null});
}
export function admitOwnerReviewedEdit(before:OwnerLiveCaseProjection,after:OwnerLiveCaseProjection,body:PlannerEdit):boolean{
 if(!touchesOwnerCash(body))return admitsReviewedEdit(before,after,body);
 if(!ownerCashBodyAllowed(body,before)||before.status!=="active"||after.status!=="active"||before.savedVentureId!==after.savedVentureId||before.savedVentureRevision!==after.savedVentureRevision||before.savedPlanRevision!==after.savedPlanRevision||before.ref.case_id!==after.ref.case_id||before.ref.as_of!==after.ref.as_of||after.ref.revision!==before.ref.revision+1||after.ref.snapshot_id===before.ref.snapshot_id||after.turn.locale!==body.locale||!samePlannerRef(after.ref,after.turn.case_ref)||after.turn.interaction.kind!=="task"||after.turn.interaction.task.status!=="blocked"||after.turn.interaction.task.id!=="recheck-"+after.ref.revision||before.category!==after.category||before.entryMode!==after.entryMode||before.suggestedCategory!==after.suggestedCategory||before.suggestedEntryMode!==after.suggestedEntryMode||before.roadmap&&!after.roadmap?.stale)return false;
 if(!same(before.facts.filter(f=>!cashFields.has(f.field)),after.facts.filter(f=>!cashFields.has(f.field))))return false;
 const updates=body.updates!,reject=new Set(body.reject_draft_ids);
 if(after.proposals.length!==before.proposals.length||before.proposals.some((p,i)=>!same(after.proposals[i],reject.has(p.id)?{...p,status:"rejected"}:p)))return false;
 for(const patch of updates){
   const f=currentFact(after,patch.field);
   if(!f||after.facts.filter(x=>x.field===patch.field).length!==1)return false;
   if(unknownPatch(patch)?!f.unknown||f.value!=="Unknown"||f.paise!==null:f.unknown||f.value!==patch.value||f.paise!==patch.paise_value)return false;
 }
 // Editing the balance to unknown explicitly revokes dated-cash authority;
 // otherwise preserve the exact user-confirmed schedule, while server checks
 // may legitimately recompute its projections against the new cash ceiling.
 if(unknownPatch(updates[0]!)?after.attachedCash!==null:!same(before.attachedCash?.schedule??null,after.attachedCash?.schedule??null))return false;
 const expected=expectedBasis(after);
 return !!expected&&!!after.ownerCashBasis&&same(after.ownerCashBasis,expected);
}
