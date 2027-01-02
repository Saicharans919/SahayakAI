import {describe,it,expect} from "vitest";
import {admitOwnerSavedList,ownerActionAllowed,ownerReadContinuationAllowed,type OwnerLiveCaseProjection} from "./planner-owner-live-api";
const id="11111111-2222-4333-8444-555555555555";
const row={venture_id:id,label:"Home kitchen",status:"active",entry_mode:"challenge_idea",business_category:"food",venture_case_revision:2,saved_plan_revision:1,planner_case_ref:{case_id:"plan-123",snapshot_id:"snap-2",revision:2,as_of:"2027-01-02"},locale:"en",chosen_model_title:"Home pre-orders",next_task_title:"Ask five nearby buyers",work_place:"Markapur",sell_place:null,channel:"Zomato",plan_stale:true,management_transitioned:false,management_transitioned_at:null,created_at:"2027-01-02T05:00:00Z",updated_at:"2027-01-02T06:00:00Z"};
describe("ordinary owner saved list exact admission",()=>{
 it("preserves server venture and plan revisions; does not infer fresh advice",()=>expect(admitOwnerSavedList({cases:[row]})?.cases).toEqual([row]));
 it("holds duplicate, unrecognized schema, impossible revision or invalid reference",()=>{
 for(const bad of [{cases:[row,row]},{cases:[{...row,owner_id:"other"}]},{cases:[{...row,saved_plan_revision:3}]},{cases:[{...row,planner_case_ref:{...row.planner_case_ref,revision:0}}]},{cases:[{...row,management_transitioned:true}]}])expect(admitOwnerSavedList(bad)).toBeNull();
 });
});
describe("ordinary owner blocked task review",()=>{
 it("allows exact blocked post-edit task review in a newly selected UI locale without accepting a stale task",()=>{
 const ref={case_id:"plan-123",snapshot_id:"snap-2",revision:2,as_of:"2027-01-02"};
 const prior={status:"active",turn:{locale:"te",case_ref:ref,interaction:{kind:"task",task:{id:"task-checked",status:"blocked"}}}} as unknown as OwnerLiveCaseProjection;
 const body={version:"founder-planner-ui-v1" as const,locale:"en" as const,case_ref:ref,action:{kind:"review_task" as const,task_id:"task-checked"}};
 expect(ownerActionAllowed(body,prior)).toBe(true);
 expect(ownerActionAllowed({...body,action:{...body.action,task_id:"old"}},prior)).toBe(false);
 expect(ownerActionAllowed({...body,case_ref:{...ref,revision:1}},prior)).toBe(false);
 });
});
describe("ordinary owner same-case read continuity",()=>{
 it("holds external persisted venture or reviewed-plan revision changes instead of silently rebasing",()=>{
  const ref={case_id:"plan-123",snapshot_id:"snap-2",revision:2,as_of:"2027-01-02"};
  const before={ref,savedVentureId:id,savedVentureRevision:1,savedPlanRevision:1} as unknown as OwnerLiveCaseProjection;
  expect(ownerReadContinuationAllowed(before,{...before},ref.case_id)).toBe(true);
  expect(ownerReadContinuationAllowed(before,{...before,savedVentureRevision:2},ref.case_id)).toBe(false);
  expect(ownerReadContinuationAllowed(before,{...before,savedPlanRevision:2,savedVentureRevision:2},ref.case_id)).toBe(false);
  expect(ownerReadContinuationAllowed(before,{...before,ref:{...ref,snapshot_id:"another"}},ref.case_id)).toBe(false);
  const ownSave={...before,savedVentureRevision:2,savedPlanRevision:2};
  expect(ownerReadContinuationAllowed(ownSave,{...ownSave},ref.case_id)).toBe(true);
 });
});