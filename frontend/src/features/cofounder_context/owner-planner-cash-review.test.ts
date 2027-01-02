import {describe,it,expect} from "vitest";
import type {OwnerLiveCaseProjection} from "./planner-owner-live-api";
import type {PlannerProposal} from "./planner-local-api";
import {buildOwnerCashEdit,ownerCashBodyAllowed,admitOwnerCashBasis,admitOwnerReviewedEdit} from "./owner-planner-cash-review";
const ref={case_id:"plan-cash",snapshot_id:"snap-4",revision:4,as_of:"2027-01-02"};
const cashInput={pool:"includes_household" as const,totalRupees:"5000",reserveRupees:"3000"};
const proposal:PlannerProposal={id:"draft-old-cap",field:"available_capital",action:"set",value:"Rs 2000.00",unknown:false,paise:200000,openingPaise:null,cashEvents:[],status:"unconfirmed_model_suggestion",revision:3,sourceTurnId:"turn-3"};
const unrelated={id:"fact-work",field:"work_place" as const,value:"Markapur",unknown:false,provenance:"founder_confirmed_edit" as const,paise:null};
const basis={pool:"includes_household" as const,totalPaise:500000,householdReservePaise:300000,upperBoundPaise:200000,commitmentsUnresolved:true,shortfall:false};
const before={ref,turn:{locale:"en",case_ref:ref,interaction:{kind:"question"}},status:"active",category:"food",entryMode:"challenge_idea",suggestedCategory:null,suggestedEntryMode:null,roadmap:null,facts:[unrelated],proposals:[proposal],savedVentureId:null,savedVentureRevision:null,savedPlanRevision:null,attachedCash:null} as unknown as OwnerLiveCaseProjection;
const canonical=()=>buildOwnerCashEdit(ref,"en",cashInput,"en",before.proposals)!;
const actualBasisRaw={checked_calculations:[{engine_source:"blueprint_cash",available_business_cash_paise:200000,zero_capital_mode:false,has_cash_shortfall:false,first_shortfall_paise:null,missing_facts:["remaining_commitments"]}]};
function updated(body=canonical()){
 const next={...ref,revision:5,snapshot_id:"snap-5"};
 return {...before,ref:next,turn:{locale:"en",case_ref:next,interaction:{kind:"task",task:{id:"recheck-5",status:"blocked"}}},facts:[unrelated,...body.updates!.map((p,i)=>({id:"cash-"+i,field:p.field,value:p.action==="mark_unknown"?"Unknown":p.value,unknown:p.action==="mark_unknown",provenance:"founder_confirmed_edit",paise:p.paise_value}))],proposals:[{...proposal,status:"rejected"}],ownerCashBasis:basis} as unknown as OwnerLiveCaseProjection;
}
describe("owner-only explicit cash facts",()=>{
 it("constructs exact atomic integer-paise three-field edit and rejects replaced pending cash guesses",()=>{
   const body=canonical();expect(body.updates).toEqual([
    {field:"available_capital",action:"set",value:"Rs 5000.00",paise_value:500000},
    {field:"cash_pool",action:"set",value:"includes_household",paise_value:null},
    {field:"household_reserve",action:"set",value:"Rs 3000.00",paise_value:300000},
   ]);expect(body.reject_draft_ids).toEqual(["draft-old-cap"]);expect(ownerCashBodyAllowed(body,before)).toBe(true);
   expect(ownerCashBodyAllowed({...body,reject_draft_ids:[]},before)).toBe(false);
   expect(ownerCashBodyAllowed({...body,clear_dated_cash:true},before)).toBe(false);
   expect(ownerCashBodyAllowed({...body,updates:[...body.updates!,{field:"financing_requested",action:"set",value:"yes"}]},before)).toBe(false);
 });
 it("rejects reserve greater than total, mixed-script or malformed decimal without coercion",()=>{
   for(const input of [{...cashInput,reserveRupees:"6000"},{...cashInput,totalRupees:"५0०0"},{...cashInput,totalRupees:"5000.001"},{...cashInput,totalRupees:"5,000"}])expect(buildOwnerCashEdit(ref,"en",input,"hi")).toBeNull();
   expect(buildOwnerCashEdit(ref,"en",{...cashInput,totalRupees:"౫౦౦౦",reserveRupees:"౩౦౦౦"},"te")?.updates?.[0]?.paise_value).toBe(500000);
 });
 it("records business-only without inventing household money and permits an explicit all-unknown correction",()=>{
   const separate=buildOwnerCashEdit(ref,"en",{pool:"business_only",totalRupees:"2000",reserveRupees:""},"en",before.proposals)!;
   expect(separate.updates?.[2]).toEqual({field:"household_reserve",action:"mark_unknown",value:null,paise_value:null});
   expect(ownerCashBodyAllowed(separate,before)).toBe(true);
   const unknown=buildOwnerCashEdit(ref,"en",{pool:"unknown",totalRupees:"",reserveRupees:""},"en",before.proposals)!;
   expect(unknown.updates?.every(p=>p.action==="mark_unknown"&&p.paise_value===null)).toBe(true);expect(ownerCashBodyAllowed(unknown,before)).toBe(true);
   expect(buildOwnerCashEdit(ref,"en",{pool:"unknown",totalRupees:"5000",reserveRupees:""})).toBeNull();
 });
 it("reads only the deterministic server upper bound with unresolved commitments, not a spend authority",()=>{
   const after=updated();expect(admitOwnerCashBasis(actualBasisRaw,after)).toEqual(basis);
   expect(admitOwnerCashBasis({checked_calculations:[{...actualBasisRaw.checked_calculations[0],available_business_cash_paise:250000}]},after)).toBeNull();
   expect(admitOwnerCashBasis({checked_calculations:[{...actualBasisRaw.checked_calculations[0],missing_facts:[]}]},after)).toBeNull();
   expect(admitOwnerCashBasis({checked_calculations:[]},after)).toBeNull();
 });
 it("admits exact reviewed readback only, preserving unrelated facts and rejecting stale guess revival",()=>{
   const body=canonical(),after=updated(body);expect(admitOwnerReviewedEdit(before,after,body)).toBe(true);
   expect(admitOwnerReviewedEdit(before,{...after,ownerCashBasis:null},body)).toBe(false);
   expect(admitOwnerReviewedEdit(before,{...after,ownerCashBasis:{...basis,upperBoundPaise:250000}},body)).toBe(false);
   expect(admitOwnerReviewedEdit(before,{...after,facts:after.facts.map(f=>f.field==="work_place"?{...f,value:"Other place"}:f)},body)).toBe(false);
   expect(admitOwnerReviewedEdit(before,{...after,proposals:[proposal]},body)).toBe(false);
 });
});