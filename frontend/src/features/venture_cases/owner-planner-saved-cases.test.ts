import {describe,expect,it} from "vitest";
import type {components} from "../../api/schema";
import type {VentureCaseResponse} from "../../api/client";
import {admitSavedCaseList,admitManagementReceipt,type SavedWire} from "./owner-planner-saved-cases";
const id="22222222-2222-4222-8222-222222222222";
const venture={id,venture_id:id,case_revision:2,status:"active",entry_mode:"challenge_idea",business_category:"food",label:"Cloud kitchen",work_place:"Vijayawada",sell_place:null,channel:null} as VentureCaseResponse;
const row:SavedWire={venture_id:id,venture_case_revision:2,saved_plan_revision:2,status:"active",entry_mode:"challenge_idea",business_category:"food",label:"Cloud kitchen",locale:"en",work_place:"Vijayawada",sell_place:null,channel:null,created_at:"2027-01-02T00:00:00Z",updated_at:"2027-01-02T00:00:00Z",plan_stale:false,management_transitioned:false,chosen_model_title:"Home meals",next_task_title:"Ask buyers about lunch",planner_case_ref:{case_id:"case-1",snapshot_id:"snap-2",revision:2,as_of:"2027-01-02"}};
const receipt:components["schemas"]["FounderManagementTransitionResponse"]={transitioned:true,already_transitioned:false,venture_id:id,venture_case_revision:2,saved_plan_revision:2,status:"active",entry_mode:"challenge_idea",business_category:"food",label:row.label,locale:"en",work_place:"Vijayawada",sell_place:null,channel:null,confirmed_facts:{skills:"Cooking"},chosen_model_title:row.chosen_model_title,next_practical_action:row.next_task_title,open_unknowns:[],management_routes:{venture_case:"/v1/venture-cases/"+id,reviewed_plan:"/v1/venture-cases/"+id+"/reviewed-plan",resume_planner:"/v1/cofounder/planner/ventures/"+id+"/resume",transition_to_management:"/v1/cofounder/planner/ventures/"+id+"/transition-to-management",decision_receipt:"/v1/venture-cases/"+id+"/decision-receipt",quotes:"/v1/venture-cases/"+id+"/quotes",orders:"/v1/ops/orders",scenario_estimate:"/v1/finance/scenario-estimate"},financial_records_created:0,committed_money_or_order:false,requires_separate_approval:true};
describe("owner saved planner contract boundary",()=>{
 it("admits only the exact current owner case; revision staleness stays explicit",()=>{
   const m=admitSavedCaseList({cases:[row]},[venture],"2027-01-02");expect(m?.get(id)?.saved_plan_revision).toBe(2);
   expect(admitSavedCaseList({cases:[row]},[],"2027-01-02")).toBeNull();
   expect(admitSavedCaseList({cases:[row,row]},[venture],"2027-01-02")).toBeNull();
   expect(admitSavedCaseList({cases:[{...row,saved_plan_revision:1}]},[venture],"2027-01-02")).toBeNull();
   expect(admitSavedCaseList({cases:[{...row,saved_plan_revision:1,plan_stale:true}]},[venture],"2027-01-02")?.get(id)?.plan_stale).toBe(true);
 });
 it("receipt must reference the exact saved plan and no financial effects; routes are allowlisted",()=>{
  const admitted=admitManagementReceipt(receipt,row,"en",true);
  expect(admitted?.confirmedFacts).toEqual(["Skills: Cooking"]);expect(admitted?.financialRecordsCreated).toBe(0);
  expect(admitted?.availableRoutes.find(x=>x.key==="orders")?.actionable).toBe(true);
  expect(admitManagementReceipt({...receipt,saved_plan_revision:1},row,"en",true)).toBeNull();
  expect(admitManagementReceipt({...receipt,management_routes:{...receipt.management_routes,orders:"https://evil.example"}},row,"en",true)).toBeNull();
  expect(admitManagementReceipt({...receipt,financial_records_created:1} as unknown as typeof receipt,row,"en",true)).toBeNull();
 });
});
